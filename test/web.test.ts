import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCodeAgent, searchProvider } from "../src/index.ts";

const DDG = `<a class="result__a" href="https://example.org/a">Example A</a> x <a class="result__snippet" href="#">from duck</a>`;
/** Answer each engine's URL like the real service does; `fail` makes that host return HTTP 429. */
function fakeFetch(fail: string[] = []) {
  const seen: string[] = [];
  const f = async (input: string | URL, init?: RequestInit) => {
    const url = String(input), host = new URL(url).hostname; seen.push(host);
    if (fail.some((h) => host.includes(h))) return new Response("quota", { status: 429 });
    if (host.includes("duckduckgo")) return new Response(DDG, { status: 200 });
    if (host.includes("brave")) { assert.equal((init?.headers as Record<string, string>)["x-subscription-token"], "BK"); return Response.json({ web: { results: [{ title: "B <b>one</b>", url: "https://b.example", description: "brave hit" }] } }); }
    if (host.includes("exa")) return Response.json({ results: [{ title: "E", url: "https://e.example", text: "exa  hit" }] });
    if (host === "192.168.1.56") { assert.match(url, /^http:\/\/192\.168\.1\.56:8080\/search\?q=q&format=json$/); return Response.json({ results: [{ title: "S", url: "https://s.example", content: "searx  hit" }, { title: "S2", url: "https://s2.example", content: "" }] }); }
    if (host === "10.0.0.9") return new Response("forbidden", { status: 403 });
    if (host.includes("tavily")) return Response.json({ results: [{ title: "T", url: "https://t.example", content: "tavily hit" }] });
    throw new Error("unexpected " + url);
  };
  return { f, seen };
}
const withFetch = async (fx: ReturnType<typeof fakeFetch>, body: () => Promise<void>) => { const was = globalThis.fetch; globalThis.fetch = fx.f as typeof fetch; try { await body(); } finally { globalThis.fetch = was; } };
const noEnv = { tavily: "", brave: "", exa: "", searxng: "" };

test("auto picks the first engine with a key (Tavily, Brave, Exa), else keyless DuckDuckGo", () => {
  assert.equal(searchProvider({ keys: noEnv }).engine, "duckduckgo");
  assert.equal(searchProvider({ keys: { ...noEnv, exa: "E" } }).engine, "exa");
  assert.equal(searchProvider({ keys: { ...noEnv, brave: "B", exa: "E" } }).engine, "brave");
  assert.equal(searchProvider({ keys: { tavily: "T", brave: "B", exa: "E" } }).engine, "tavily");
  assert.equal(searchProvider({ engine: "exa", keys: { tavily: "T", brave: "", exa: "E" } }).engine, "exa", "a chosen engine wins over auto");
  assert.equal(searchProvider({ engine: "brave", keys: noEnv }).engine, "duckduckgo", "chosen without a key: DuckDuckGo instead of failing every call");
});

test("Brave and Exa results are read into title, url and snippet", async () => {
  const fx = fakeFetch();
  await withFetch(fx, async () => {
    assert.deepEqual(await searchProvider({ engine: "brave", keys: { ...noEnv, brave: "BK" } })("q", 3), [{ title: "B one", url: "https://b.example", snippet: "brave hit" }]);
    assert.deepEqual(await searchProvider({ engine: "exa", keys: { ...noEnv, exa: "EK" } })("q", 3), [{ title: "E", url: "https://e.example", snippet: "exa hit" }]);
  });
});

test("a keyed engine that fails falls back to DuckDuckGo for that call, and the result says so", async () => {
  const fx = fakeFetch(["brave"]);
  await withFetch(fx, async () => {
    const hits = await searchProvider({ keys: { ...noEnv, brave: "BK" } })("q", 3);
    assert.match(hits[0].title, /brave failed: brave HTTP 429.*DuckDuckGo/);
    assert.equal(hits[1].url, "https://example.org/a");
    assert.deepEqual(fx.seen, ["api.search.brave.com", "html.duckduckgo.com"]);
  });
});

test("the chat agent offers web_search and fetch_url by default; web: false leaves them out", () => {
  const model = (async () => ({ role: "assistant", content: "ok" })) as never;
  const names = (web?: false) => [...createCodeAgent({ model, cwd: mkdtempSync(join(tmpdir(), "amness-w-")), chat: true, index: false, memory: false, web } as never).registry.tools.keys()];
  assert.ok(names().includes("web_search") && names().includes("fetch_url"));
  assert.ok(!names(false).includes("web_search") && !names(false).includes("fetch_url"));
});

test("DuckDuckGo's bot check is reported as a block, not as 'no results' (which made the model retry forever)", async () => {
  const was = globalThis.fetch; globalThis.fetch = (async () => new Response("<html>anomaly-modal</html>", { status: 202 })) as typeof fetch;
  try { await assert.rejects(searchProvider({ keys: noEnv })("q", 3), /blocking automated searches.*Tavily, Brave or Exa key/); } finally { globalThis.fetch = was; }
});

test("SearXNG: your own server comes first in auto, its JSON results are read, and a server without JSON enabled says how to fix it", async () => {
  assert.equal(searchProvider({ keys: { tavily: "T", brave: "B", exa: "E", searxng: "http://192.168.1.56:8080" } }).engine, "searxng");
  assert.equal(searchProvider({ engine: "searxng", keys: noEnv }).engine, "duckduckgo", "chosen without an address");
  const fx = fakeFetch();
  await withFetch(fx, async () => {
    assert.deepEqual(await searchProvider({ keys: { ...noEnv, searxng: "http://192.168.1.56:8080/" } })("q", 1), [{ title: "S", url: "https://s.example", snippet: "searx hit" }]);
    const hits = await searchProvider({ keys: { ...noEnv, searxng: "http://10.0.0.9" } })("q", 3);
    assert.match(hits[0].title, /searxng failed: .*formats: \[html, json\]/);
  });
});
