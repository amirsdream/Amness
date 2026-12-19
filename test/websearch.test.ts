import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLAUDE_SEARCH_TOOL, anthropic, createCodeAgent, fromAnthropic, fromResponse, openai, servedSearches, servedWebCalls, toAnthropic, type Event, type ToolSpec } from "../src/index.ts";
import { providerSearch, webLabel, type Config } from "../cli/config.ts";

const resp = (content: any[], extra: object = {}) => ({ content, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 10, output_tokens: 5 }, ...extra });
/** Fake SDK client: records every request, replies from a queue; a reply that is an Error is thrown. */
const fakeClient = (...replies: any[]) => {
  const reqs: { via: "beta" | "plain"; req: any }[] = [];
  const mk = (via: "beta" | "plain") => ({ stream: (req: any) => (reqs.push({ via, req: structuredClone(req) }), { finalMessage: async () => { const r = replies.shift(); if (r instanceof Error) throw r; return r; } }) });
  return { client: { messages: mk("plain"), beta: { messages: mk("beta") } }, reqs };
};
const spec = (name: string): ToolSpec => ({ name, description: name, parameters: { type: "object", properties: { query: { type: "string" } } } });
const SEARCH_BLOCKS = [
  { type: "text", text: "Let me look." },
  { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: { query: "node 26 release date" } },
  { type: "web_search_tool_result", tool_use_id: "srvtoolu_1", content: [
    { type: "web_search_result", url: "https://nodejs.org/en/blog", title: "Node.js blog", encrypted_content: "ENC", page_age: "May 1, 2026" },
    { type: "web_search_result", url: "https://example.com/n", title: "Example", encrypted_content: "ENC2" }] },
  { type: "text", text: "It came out in April.", citations: [{ type: "web_search_result_location", url: "https://nodejs.org/en/blog", title: "Node.js blog", encrypted_index: "X", cited_text: "Node.js 26 was released in April" }] },
];

test("Claude: an offered web_search tool is sent as Claude's own search; other tools stay ours; nothing is sent when it is not offered", async () => {
  let f = fakeClient(resp([{ type: "text", text: "a" }]));
  await anthropic({ client: f.client })([{ role: "user", content: "U" }], [spec("read_file"), spec("web_search")]);
  const tools = f.reqs[0].req.tools;
  assert.deepEqual(tools[1], CLAUDE_SEARCH_TOOL); assert.deepEqual(tools[1], { type: "web_search_20250305", name: "web_search" });
  assert.equal(tools[0].name, "read_file"); assert.ok(tools[0].input_schema);
  assert.equal(tools.filter((t: any) => t.name === "web_search").length, 1, "never both");
  // turned off in /tools: the harness does not offer web_search, so no search tool of any kind is sent
  f = fakeClient(resp([{ type: "text", text: "a" }]));
  await anthropic({ client: f.client })([{ role: "user", content: "U" }], [spec("read_file")]);
  assert.ok(!f.reqs[0].req.tools.some((t: any) => t.name === "web_search" || String(t.type ?? "").startsWith("web_search")));
  // webSearch: false (an engine chosen in the settings): our own tool is sent as a normal tool
  f = fakeClient(resp([{ type: "text", text: "a" }]));
  await anthropic({ client: f.client, webSearch: false })([{ role: "user", content: "U" }], [spec("web_search")]);
  assert.equal(f.reqs[0].req.tools[0].type, undefined); assert.ok(f.reqs[0].req.tools[0].input_schema);
});

test("Claude: searches in a reply become served calls (query, numbered hits, cited text); the native blocks are kept and sent back unchanged", () => {
  const m = fromAnthropic(resp(SEARCH_BLOCKS));
  assert.equal(m.tool_calls, undefined, "a server search is never run by us");
  assert.equal(m.served!.length, 1); const s = m.served![0];
  assert.equal(s.id, "srvtoolu_1"); assert.equal(s.name, "web_search"); assert.deepEqual(s.args, { query: "node 26 release date" });
  assert.match(s.result, /^1\. Node\.js blog\n {3}https:\/\/nodejs\.org\/en\/blog \(May 1, 2026\)\n2\. Example/);
  assert.match(s.seen!, /released in April/);
  assert.equal(m.content, "Let me look.It came out in April.");
  const { messages } = toAnthropic([{ role: "user", content: "q" }, { role: "assistant", content: m.content, raw: m.raw }, { role: "user", content: "more" }]);
  assert.deepEqual(messages[1].content, SEARCH_BLOCKS, "encrypted_content and citations go back byte for byte");
  const err = servedSearches([{ type: "web_search_tool_result", tool_use_id: "s2", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } }]);
  assert.match(err[0].result, /^ERROR: web search failed \(max_uses_exceeded\)/); assert.deepEqual(err[0].args, {});
  assert.equal(servedSearches([{ type: "web_search_tool_result", tool_use_id: "s3", content: [] }])[0].result, "no results");
  // cut off by max_tokens: a search call that has no result yet is dropped with the client tool calls
  const cut = fromAnthropic(resp([{ type: "text", text: "x" }, { type: "server_tool_use", id: "s4", name: "web_search", input: {} }], { stop_reason: "max_tokens" }));
  assert.ok(!(cut.raw as any[]).some((b) => b.type === "server_tool_use"));
});

test("Claude: an organization with web search turned off (400) falls back to our own tool, once and for good", async () => {
  const refused = Object.assign(new Error("400 web search is not enabled for this organization"), { status: 400 });
  const f = fakeClient(refused, resp([{ type: "text", text: "a" }]), resp([{ type: "text", text: "b" }]));
  const model = anthropic({ client: f.client });
  const m = await model([{ role: "user", content: "U" }], [spec("web_search")]);
  assert.equal(m.content, "a"); assert.equal(f.reqs.length, 2);
  assert.deepEqual(f.reqs[0].req.tools[0], CLAUDE_SEARCH_TOOL); assert.ok(f.reqs[1].req.tools[0].input_schema);
  await model([{ role: "user", content: "U" }], [spec("web_search")]);
  assert.ok(f.reqs[2].req.tools[0].input_schema, "remembered");
  // any other 400 is not swallowed
  const g = fakeClient(Object.assign(new Error("400 max_tokens too large"), { status: 400 }));
  await assert.rejects(anthropic({ client: g.client })([{ role: "user", content: "U" }], [spec("web_search")]), /max_tokens/);
});

test("Claude context editing: off by default; when set, clear_tool_uses goes out with its beta; what the API cleared comes back", async () => {
  let f = fakeClient(resp([{ type: "text", text: "a" }]));
  await anthropic({ client: f.client })([{ role: "user", content: "U" }], [spec("read_file")]);
  assert.equal(f.reqs[0].req.context_management, undefined); assert.ok(!f.reqs[0].req.betas?.includes("context-management-2025-06-27"));
  f = fakeClient(resp([{ type: "text", text: "a" }], { context_management: { applied_edits: [{ type: "clear_tool_uses_20250919", cleared_tool_uses: 8, cleared_input_tokens: 50000 }] } }));
  const m = await anthropic({ client: f.client, clearToolUses: { at: 100_000 } })([{ role: "user", content: "U" }], [spec("read_file")]);
  const { via, req } = f.reqs[0];
  assert.equal(via, "beta"); assert.ok(req.betas.includes("context-management-2025-06-27"));
  assert.deepEqual(req.context_management, { edits: [{ type: "clear_tool_uses_20250919", trigger: { type: "input_tokens", value: 100000 }, keep: { type: "tool_uses", value: 4 }, clear_at_least: { type: "input_tokens", value: 20000 } }] });
  assert.deepEqual(m.cleared, { uses: 8, tokens: 50000 });
  // the plain endpoint is never used with it, even on a model without other betas
  f = fakeClient(resp([{ type: "text", text: "a" }]));
  await anthropic({ client: f.client, model: "claude-haiku-4-5", clearToolUses: { at: 40_000, keep: 2 } })([{ role: "user", content: "U" }], []);
  assert.equal(f.reqs[0].via, "beta"); assert.deepEqual(f.reqs[0].req.betas, ["context-management-2025-06-27"]);
  assert.equal(f.reqs[0].req.context_management.edits[0].clear_at_least.value, 10000); assert.equal(f.reqs[0].req.context_management.edits[0].keep.value, 2);
});

test("the agent shows the provider's searches as web_search tool calls and the server's clearing as a trim; /tools off sends no search tool", async () => {
  const d = mkdtempSync(join(tmpdir(), "amness-ws-")); writeFileSync(join(d, "a.txt"), "x\n");
  const search = Object.assign(async () => [], { engine: "duckduckgo" });
  const f = fakeClient(resp(SEARCH_BLOCKS, { context_management: { applied_edits: [{ type: "clear_tool_uses_20250919", cleared_tool_uses: 2, cleared_input_tokens: 9000 }] } }), resp([{ type: "text", text: "Node 26 came out in April." }]), resp([{ type: "text", text: "Done." }]));
  const events: Event[] = [];
  await createCodeAgent({ model: anthropic({ client: f.client }), cwd: d, chat: true, web: search, memory: false, guidance: false, index: false, onEvent: (e) => events.push(e), permissions: { mode: () => "yolo" } }).run("when did node 26 come out?");
  assert.ok(f.reqs[0].req.tools.some((t: any) => t.type === "web_search_20250305"));
  const start = events.find((e) => e.kind === "toolstart") as any, done = events.find((e) => e.kind === "tool") as any;
  assert.equal(start.name, "web_search"); assert.equal(start.id, "srvtoolu_1"); assert.deepEqual(JSON.parse(start.args), { query: "node 26 release date" });
  assert.equal(done.id, "srvtoolu_1"); assert.match(done.result, /Node\.js blog/);
  assert.ok(events.some((e) => e.kind === "trim" && /provider cleared 2 more old tool results/.test(e.what)));
  const g = fakeClient(resp([{ type: "text", text: "ok" }]), resp([{ type: "text", text: "ok" }]));
  await createCodeAgent({ model: anthropic({ client: g.client }), cwd: d, chat: true, web: search, memory: false, guidance: false, index: false, toolPicks: () => ({ off: ["web_search"] }), permissions: { mode: () => "yolo" } }).run("hi there, search something");
  assert.ok(!g.reqs[0].req.tools.some((t: any) => t.name === "web_search"), "turned off in /tools: neither ours nor Claude's");
  assert.ok(g.reqs[0].req.tools.some((t: any) => t.name === "fetch_url"));
});

test("Claude context editing: the API reports the whole clearing again on every request, so only growth shows as a trim", async () => {
  const d = mkdtempSync(join(tmpdir(), "amness-ce-")); writeFileSync(join(d, "a.txt"), "x\n");
  const cleared = (uses: number, tokens: number) => ({ context_management: { applied_edits: [{ type: "clear_tool_uses_20250919", cleared_tool_uses: uses, cleared_input_tokens: tokens }] } });
  const read = (id: string) => ({ type: "tool_use", id, name: "read_file", input: { path: "a.txt" } });
  const f = fakeClient(resp([read("t1")], cleared(3, 6000)), resp([read("t2")], cleared(3, 6000)), resp([read("t3")], cleared(5, 9000)), resp([{ type: "text", text: "Done." }], cleared(5, 9000)), resp([{ type: "text", text: "Done." }]));
  const events: Event[] = [];
  await createCodeAgent({ model: anthropic({ client: f.client, clearToolUses: { at: 10_000 } }), cwd: d, chat: true, web: false, memory: false, guidance: false, index: false, onEvent: (e) => events.push(e), permissions: { mode: () => "yolo" } }).run("read a.txt three times");
  const trims = events.filter((e) => e.kind === "trim" && /provider cleared/.test((e as any).what)) as any[];
  assert.equal(trims.length, 2, "3 cleared, then the same 3 again (no event), then 5 (2 more)");
  assert.match(trims[0].what, /cleared 3 more old tool results .*~6000 tokens; 3 cleared in all/); assert.equal(trims[0].saved, 24000);
  assert.match(trims[1].what, /cleared 2 more old tool results .*~3000 tokens; 5 cleared in all/); assert.equal(trims[1].saved, 12000);
});

test("Claude context editing refused (400, a gateway without the beta): said once, sent without it from then on; other 400s are not swallowed", async () => {
  const refused = Object.assign(new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"context_management: Extra inputs are not permitted"}}'), { status: 400 });
  const f = fakeClient(refused, resp([{ type: "text", text: "a" }]), resp([{ type: "text", text: "b" }]));
  const model = anthropic({ client: f.client, model: "claude-haiku-4-5", clearToolUses: { at: 10_000 } });
  assert.equal((await model([{ role: "user", content: "U" }], [spec("read_file")])).content, "a");
  assert.ok(f.reqs[0].req.context_management); assert.equal(f.reqs[1].req.context_management, undefined); assert.equal(f.reqs[1].via, "plain", "no beta left to send");
  await model([{ role: "user", content: "U" }], [spec("read_file")]);
  assert.equal(f.reqs[2].req.context_management, undefined, "remembered");
  // a bad tool version: the search fallback catches it, context editing stays on
  const badTool = Object.assign(new Error("400 tools.1: Input tag 'web_search_20250305' found using 'type' does not match any of the expected tags"), { status: 400 });
  const g = fakeClient(badTool, resp([{ type: "text", text: "ok" }]));
  await anthropic({ client: g.client, clearToolUses: { at: 10_000 } })([{ role: "user", content: "U" }], [spec("web_search")]);
  assert.ok(g.reqs[1].req.tools[0].input_schema); assert.ok(g.reqs[1].req.context_management);
  const h = fakeClient(Object.assign(new Error("400 messages: roles must alternate"), { status: 400 }));
  await assert.rejects(anthropic({ client: h.client, clearToolUses: { at: 10_000 } })([{ role: "user", content: "U" }], []), /alternate/);
});

// ------------------------------------------------------------------ OpenAI Responses
const usage = { input_tokens: 100, output_tokens: 20, total_tokens: 120 };
async function withFetch(replies: ((body: any) => Response)[], run: (seen: { url: string; body: any }[]) => Promise<void>) {
  const real = globalThis.fetch, seen: { url: string; body: any }[] = [];
  globalThis.fetch = (async (url: any, init: any) => { const body = JSON.parse(init.body); seen.push({ url: String(url), body }); return replies.shift()!(body); }) as typeof fetch;
  try { await run(seen); } finally { globalThis.fetch = real; }
}
const ok = (obj: object) => () => new Response(JSON.stringify(obj), { status: 200, headers: { "content-type": "application/json" } });
const bad = (status: number, message: string) => () => new Response(JSON.stringify({ error: { message } }), { status, headers: { "content-type": "application/json" } });
const WS_RESP = { id: "resp_1", status: "completed", usage, output: [
  { id: "ws_1", type: "web_search_call", status: "completed", action: { type: "search", query: "latest node release", sources: [{ type: "url", url: "https://nodejs.org/en/blog" }] } },
  { id: "msg_1", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "Node 26.", annotations: [] }] }] };

test("OpenAI Responses: web_search goes out as OpenAI's own search with sources included; the call shows as a served call and is replayed", async () => {
  await withFetch([ok(WS_RESP), ok(WS_RESP)], async (seen) => {
    const model = openai({ apiKey: "k", baseUrl: "https://api.openai.com/v1", model: "gpt-6.1-sol", api: "responses", retries: 1 });
    const m = await model([{ role: "user", content: "q" }], [spec("read_file"), spec("web_search")]);
    const b = seen[0].body;
    assert.deepEqual(b.tools[1], { type: "web_search" }); assert.equal(b.tools[0].type, "function");
    assert.ok(b.include.includes("web_search_call.action.sources")); assert.ok(b.include.includes("reasoning.encrypted_content"));
    assert.equal(m.served!.length, 1); assert.deepEqual(m.served![0].args, { query: "latest node release" }); assert.equal(m.served![0].result, "1. https://nodejs.org/en/blog");
    await model([{ role: "user", content: "q" }, { role: "assistant", content: m.content, raw: m.raw }, { role: "user", content: "and?" }], [spec("web_search")]);
    assert.equal(seen[1].body.input[1].type, "web_search_call", "the search item goes back as it came");
  });
});

test("OpenAI: Chat Completions, other servers, /tools off and webSearch:false keep our own tool (or none); a refused tool falls back once", async () => {
  await withFetch([ok({ choices: [{ message: { role: "assistant", content: "x" } }], usage: {} })], async (seen) => {
    await openai({ apiKey: "k", baseUrl: "https://api.openai.com/v1", model: "gpt-4.1", api: "chat", retries: 1 })([{ role: "user", content: "q" }], [spec("web_search")]);
    assert.equal(seen[0].body.tools[0].type, "function"); assert.equal(seen[0].body.tools[0].function.name, "web_search");
  });
  await withFetch([ok(WS_RESP)], async (seen) => {
    await openai({ baseUrl: "https://gateway.example.com/v1", model: "gpt-6.1-sol", api: "responses", retries: 1 })([{ role: "user", content: "q" }], [spec("web_search")]);
    assert.equal(seen[0].body.tools[0].type, "function", "not api.openai.com: the server may not have the tool");
  });
  await withFetch([ok(WS_RESP), ok(WS_RESP)], async (seen) => {
    await openai({ apiKey: "k", model: "gpt-6.1-sol", api: "responses", retries: 1 })([{ role: "user", content: "q" }], [spec("read_file")]);
    assert.ok(!seen[0].body.tools.some((t: any) => t.type === "web_search" || t.name === "web_search")); assert.ok(!(seen[0].body.include ?? []).includes("web_search_call.action.sources"));
    await openai({ apiKey: "k", model: "gpt-6.1-sol", api: "responses", retries: 1, webSearch: false })([{ role: "user", content: "q" }], [spec("web_search")]);
    assert.equal(seen[1].body.tools[0].type, "function");
  });
  await withFetch([bad(400, "Tool 'web_search' is not supported with gpt-6.1-nano."), ok(WS_RESP), ok(WS_RESP)], async (seen) => {
    const model = openai({ apiKey: "k", model: "gpt-6.1-nano", api: "responses", retries: 1 });
    await model([{ role: "user", content: "q" }], [spec("web_search")]);
    assert.deepEqual(seen[0].body.tools[0], { type: "web_search" }); assert.equal(seen[1].body.tools[0].type, "function");
    await model([{ role: "user", content: "q" }], [spec("web_search")]);
    assert.equal(seen[2].body.tools[0].type, "function", "remembered");
  });
});

test("servedWebCalls: page opens, failures and missing sources read sensibly", () => {
  const s = servedWebCalls([
    { id: "a", type: "web_search_call", status: "completed", action: { type: "open_page", url: "https://x.dev/p" } },
    { id: "b", type: "web_search_call", status: "failed", action: { type: "search", query: "q" } },
    { id: "c", type: "web_search_call", status: "completed", action: { type: "search", queries: ["one", "two"] } }]);
  assert.deepEqual(s[0].args, { url: "https://x.dev/p" }); assert.equal(s[0].result, "open page https://x.dev/p");
  assert.match(s[1].result, /^ERROR/); assert.deepEqual(s[2].args, { query: "one; two" }); assert.match(s[2].result, /sources not listed/);
  assert.equal(fromResponse({ output: [], usage }, "m").served, undefined);
});

test("settings: auto and provider use the model's own search on Claude and OpenAI Responses; engines, quarantine and other servers do not", () => {
  const base = { maxTokens: 1, baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5" } as Config;
  assert.equal(providerSearch({ ...base, provider: "anthropic" }), "anthropic");
  assert.equal(providerSearch({ ...base, provider: "anthropic", webSearch: "provider" }), "anthropic");
  assert.equal(providerSearch({ ...base, provider: "anthropic", webSearch: "tavily" }), null);
  assert.equal(providerSearch({ ...base, provider: "anthropic", quarantine: true }), null, "the separate reader could not read the provider's results");
  assert.equal(providerSearch({ ...base, provider: "anthropic", braveKey: "B" }), null, "in auto, a key the user set up wins: they chose it, and the provider bills each search");
  assert.equal(providerSearch({ ...base, provider: "anthropic", searxngUrl: "http://192.168.1.56:8080" }), null);
  assert.equal(providerSearch({ ...base, provider: "anthropic", braveKey: "B", webSearch: "provider" }), "anthropic", "provider still forces it");
  const oa = { ...base, provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-6.1-sol" } as Config;
  assert.equal(providerSearch(oa), "openai"); assert.equal(providerSearch({ ...oa, api: "chat" }), null);
  assert.equal(providerSearch({ ...oa, model: "gpt-4.1" }), null, "auto mode keeps non-reasoning models on Chat Completions");
  assert.equal(providerSearch({ ...oa, model: "gpt-4.1", api: "responses" }), "openai");
  assert.equal(providerSearch({ ...oa, provider: "ollama", baseUrl: "http://localhost:11434/v1", model: "qwen3" } as Config), null);
  assert.equal(webLabel({ ...base, provider: "anthropic" }), "provider:anthropic");
  assert.doesNotMatch(webLabel({ ...base, provider: "ollama", webSearch: "provider" } as Config), /^provider/, "provider on a model without search: the engine chain, as auto");
});
