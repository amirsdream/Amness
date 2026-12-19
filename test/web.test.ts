import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCodeAgent, searchProvider } from "../src/index.ts";
import { KEY, plain, rig } from "./helpers/apprig.ts";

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

test("DuckDuckGo blocked and the open sources down: a clear error that says not to retry and names the settings (a 'no results' made the model retry forever)", async () => {
  const was = globalThis.fetch; globalThis.fetch = (async () => new Response("<html>anomaly-modal</html>", { status: 202 })) as typeof fetch;
  try { await assert.rejects(searchProvider({ keys: noEnv })("q", 3), /not working.*blocking automated searches.*Do not retry.*Tavily, Brave or Exa key or a SearXNG server.*\/web/); } finally { globalThis.fetch = was; }
});

/** DuckDuckGo blocked (202 bot check); the official keyless APIs answer like the real ones (Stack Exchange titles HTML-escaped, Wikipedia snippets with markup). `down` makes those hosts fail. */
function openFetch(o: { down?: string[]; ddg?: "blocked" | "empty" | "ok" } = {}) {
  const seen: string[] = [];
  const f = async (input: string | URL, init?: RequestInit) => {
    const url = String(input), host = new URL(url).hostname; seen.push(host);
    if (o.down?.some((h) => host.includes(h))) return new Response("busy", { status: 503 });
    if (host.includes("duckduckgo")) return o.ddg === "ok" ? new Response(DDG, { status: 200 }) : o.ddg === "empty" ? new Response("<html>no results</html>", { status: 200 }) : new Response("<html>anomaly-modal</html>", { status: 202 });
    if (host === "api.stackexchange.com") { assert.match(url, /site=stackoverflow/); return Response.json({ items: [{ title: "How to use &quot;fetch&quot; &amp; timeouts?", link: "https://stackoverflow.com/q/1", is_answered: true, answer_count: 2, score: 5, tags: ["node"] }, { title: "Second", link: "https://stackoverflow.com/q/2" }] }); }
    if (host === "en.wikipedia.org") return Response.json({ query: { search: [{ title: "Fetch API", snippet: "The <span class=\"searchmatch\">Fetch</span> API &amp; more" }] } });
    if (host === "api.github.com") { assert.ok((init?.headers as Record<string, string>)["user-agent"], "GitHub needs a user-agent"); return Response.json({ items: [{ full_name: "node/undici", html_url: "https://github.com/nodejs/undici", description: "HTTP <b>client</b>", stargazers_count: 7 }] }); }
    throw new Error("unexpected " + url);
  };
  return { f, seen };
}

test("DuckDuckGo blocked: Stack Overflow, Wikipedia and GitHub answer instead, interleaved, HTML stripped, each labelled, and the first line says so", async () => {
  const fx = openFetch();
  await withFetch(fx, async () => {
    const p = searchProvider({ keys: noEnv }); assert.equal(p.engine, "duckduckgo");
    const hits = await p("fetch timeout", 6);
    assert.equal(hits[0].title, "(DuckDuckGo is blocking automated searches; these results are from Stack Overflow, Wikipedia and GitHub)"); assert.equal(hits[0].url, "");
    assert.deepEqual(hits.slice(1).map((h) => h.title), ['[Stack Overflow] How to use "fetch" & timeouts?', "[Wikipedia] Fetch API", "[GitHub] node/undici", "[Stack Overflow] Second"]);
    assert.equal(hits[2].url, "https://en.wikipedia.org/wiki/Fetch_API"); assert.equal(hits[2].snippet, "The Fetch API & more"); assert.equal(hits[3].snippet, "HTTP client · 7 stars");
    assert.match(hits[1].snippet, /answered, 2 answer\(s\).*node/);
  });
});

test("the open sources: one source down still gives results; DuckDuckGo with nothing found says that instead; a working DuckDuckGo is used alone", async () => {
  await withFetch(openFetch({ down: ["wikipedia", "github"] }), async () => {
    const hits = await searchProvider({ keys: noEnv })("q", 3);
    assert.deepEqual(hits.slice(1).map((h) => h.title), ['[Stack Overflow] How to use "fetch" & timeouts?', "[Stack Overflow] Second"]);
  });
  await withFetch(openFetch({ ddg: "empty" }), async () => assert.match((await searchProvider({ keys: noEnv })("q", 3))[0].title, /^\(DuckDuckGo found nothing; these results are from Stack Overflow/));
  const fx = openFetch({ ddg: "ok" });
  await withFetch(fx, async () => { assert.deepEqual(await searchProvider({ keys: noEnv })("q", 3), [{ title: "Example A", url: "https://example.org/a", snippet: "from duck" }]); assert.deepEqual(fx.seen, ["html.duckduckgo.com"]); });
});

test("the explicit open engine asks only the official APIs, needs no key, and fails clearly when all are down", async () => {
  const fx = openFetch();
  await withFetch(fx, async () => {
    const p = searchProvider({ engine: "open", keys: noEnv }); assert.equal(p.engine, "open");
    const hits = await p("q", 2);
    assert.deepEqual(hits.map((h) => h.title), ['[Stack Overflow] How to use "fetch" & timeouts?', "[Wikipedia] Fetch API"], "no note line, at most n hits");
    assert.ok(!fx.seen.includes("html.duckduckgo.com"));
  });
  await withFetch(openFetch({ down: ["stackexchange", "wikipedia", "github"] }), async () =>
    assert.rejects(searchProvider({ engine: "open", keys: noEnv })("q", 3), /not working.*Stack Overflow HTTP 503.*Do not retry/));
});

test("a keyed engine that fails while DuckDuckGo is blocked: the open sources answer and the note names both", async () => {
  await withFetch(openFetch({ down: ["brave"] }), async () => {
    const hits = await searchProvider({ keys: { ...noEnv, brave: "BK" } })("q", 3);
    assert.match(hits[0].title, /^\(brave failed: brave HTTP 503; DuckDuckGo is blocking automated searches; these results are from Stack Overflow, Wikipedia and GitHub\)$/);
    assert.equal(hits.length, 4);
  });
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

/** Search hosts answer from `openFetch`; everything else (the App probing its model server) goes to the real fetch. */
const searchOnly = (fx: ReturnType<typeof openFetch>, real: typeof fetch) => (async (input: string | URL, init?: RequestInit) => (/duckduckgo|stackexchange|wikipedia|github/.test(String(input)) ? fx.f(input, init) : real(input, init))) as typeof fetch;

test("/web in the terminal: the engine, the tool states, how to get better search; /web test runs one search", async () => {
  const t = rig([], { cols: 120, rows: 50, cfg: { tools: { off: ["fetch_url"] } } }); await t.start();
  await t.submit("/web");
  assert.ok(await t.until(() => /braveKey/.test(plain(t.text()))));
  const out = plain(t.text());
  assert.match(out, /engine\s+DuckDuckGo \(no key; Stack Overflow, Wikipedia and GitHub when it blocks\)/);
  assert.match(out, /web_search\s+on/); assert.match(out, /fetch_url\s+off/);
  assert.match(out, /api-dashboard\.search\.brave\.com/); assert.match(out, /tavily\.com/); assert.match(out, /\/set searxngUrl/);
  const was = globalThis.fetch; globalThis.fetch = searchOnly(openFetch(), was);
  try {
    await t.key(KEY.esc); await t.submit("/web test fetch timeout");
    assert.ok(await t.until(() => /\[Wikipedia\] Fetch API/.test(plain(t.text()))));
    assert.match(plain(t.text()), /DuckDuckGo is blocking automated searches/);
  } finally { globalThis.fetch = was; }
  await t.key(KEY.ctrlD);
});
