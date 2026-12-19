import type { Message, Model, ServedCall, ToolCall, ToolSpec } from "./harness.ts";
import { adapterNote } from "./openai.ts";

/**
 * Claude backend via the official Anthropic SDK (an optional dependency, installed with the package: `npm i @anthropic-ai/sdk` if it is missing).
 * Defaults follow Anthropic's guidance for agent loops: adaptive thinking, auto prompt caching, streaming,
 * server-side refusal fallbacks. Credentials: `apiKey`, ANTHROPIC_API_KEY, or an `ant auth login` profile.
 */
export type AnthropicOptions = {
  /** Advisory token budget for each agentic turn (Claude's `task_budget`, beta): the model sees a running countdown and wraps up gracefully. At least 20000; only sent to models that support it. Set once; it is not changed between requests (that would break the prompt cache). */
  taskBudget?: number;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  maxTokens?: number;
  /** Re-run a safety-declined request on Anthropic's recommended fallback model. Default: on where the model supports it. */
  fallbacks?: boolean;
  /** Adaptive thinking. Default: on for models that support it. */
  thinking?: boolean;
  /** Inject a client (tests, proxies, Bedrock/Vertex clients). */
  client?: any;
  /**
   * Anthropic's advisor tool (beta `advisor-tool-2026-03-01`): this model (the executor) can consult a stronger Claude model inside the same request.
   * The advisor must be at least as capable as the executor; an invalid pair is a 400 from the API, shown as it is.
   * `maxUses` caps consultations per request (the API's `max_uses`); `cap` per conversation (enforced here with a note, never by changing the tool list,
   * which would break the cache and the thinking blocks); `maxTokens` bounds each advice; `caching` caches the advisor's own prompt.
   */
  advisor?: { model: string; maxUses?: number; maxTokens?: number; caching?: "5m" | "1h"; cap?: number };
  /**
   * Claude's own web search (server tool `web_search_20250305`, $10 per 1,000 searches plus the result tokens): when the harness offers a `web_search` tool,
   * that tool is sent as Claude's search instead, so no search key is needed. If the tool is not offered (turned off in /tools, or `web: false`), nothing is sent.
   * Default on. If the organization has web search turned off (a 400), the adapter says so once and sends the harness's own tool from then on.
   */
  webSearch?: boolean;
  /**
   * Context editing (beta `context-management-2025-06-27`): once the prompt passes `at` input tokens, the API clears the oldest tool results on its side
   * (`clear_tool_uses_20250919`), keeping the newest `keep` (default 4). Our transcript is never edited, so it stays append-only. Each clearing costs one cache write
   * from the cleared point, so it clears at least `atLeast` tokens at a time (default a quarter of `at`, at most 20000). Off by default: not yet measured.
   */
  clearToolUses?: { at: number; keep?: number; atLeast?: number };
};

export const DEFAULT_CLAUDE = "claude-opus-5-5";
const ADAPTIVE = /^claude-(opus-(4-[6-8]|5)|sonnet-(4-6|5)|fable|mythos|haiku-5)/;
const FALLBACK_OK = /^claude-(opus-5|fable-|sonnet-5-5|mythos-)/;
const isError = (s: string | null) => /^(ERROR|DENIED|REJECTED)/.test(s ?? "");
const parse = (s: string) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };

/** Our transcript -> Anthropic `system` + `messages`. Parallel tool results are merged into ONE user message, as the API wants. */
export function toAnthropic(msgs: Message[]): { system?: string; messages: any[] } {
  let system: string | undefined;
  const out: { role: "user" | "assistant"; content: any[] }[] = [];
  const push = (role: "user" | "assistant", blocks: any[]) => {
    const last = out.at(-1);
    if (last?.role === role) last.content.push(...blocks); else out.push({ role, content: blocks });
  };
  for (const m of msgs) {
    if (m.role === "system") system = (system ? system + "\n\n" : "") + (m.content ?? "");
    else if (m.role === "user") push("user", [...(m.images ?? []).map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.data } })), { type: "text", text: m.content || "(continue)" }]);
    else if (m.role === "tool") push("user", [{ type: "tool_result", tool_use_id: m.tool_call_id, content: m.content ?? "", ...(isError(m.content) && { is_error: true }) }]);
    else {
      const blocks = Array.isArray(m.raw) ? m.raw : [
        ...(m.content ? [{ type: "text", text: m.content }] : []),
        ...(m.tool_calls ?? []).map((c) => ({ type: "tool_use", id: c.id, name: c.function.name, input: parse(c.function.arguments) })),
      ];
      push("assistant", blocks.length ? blocks : [{ type: "text", text: "(no output)" }]);
    }
  }
  return { system, messages: out };
}

/** How many advisor consultations a transcript already holds (its advisor_tool_result blocks, kept verbatim in `raw`). */
export function advisorCalls(msgs: Message[]): number {
  let n = 0; for (const m of msgs) if (m.role === "assistant" && Array.isArray(m.raw)) n += (m.raw as any[]).filter((b) => b?.type === "advisor_tool_result").length;
  return n;
}
const ADVISOR_CAP_NOTE = (cap: number) => `(note from the harness: the advisor has been consulted ${cap} times in this conversation, the most allowed. Do not call it again; decide on your own.)`;
/**
 * The note for a conversation that reached its advisor cap, placed in the user turn right after the assistant turn that made the cap-th call.
 * It is derived from the history, so every later request renders the same bytes there (an appended-then-removed note would change the prefix).
 */
function withAdvisorCap(msgs: any[], cap: number): any[] {
  let seen = 0;
  for (let i = 0; i < msgs.length; i++) {
    if (msgs[i].role !== "assistant") continue;
    seen += msgs[i].content.filter((b: any) => b?.type === "advisor_tool_result").length;
    if (seen >= cap) {
      const next = msgs[i + 1]; if (!next || next.role !== "user") return msgs;
      return [...msgs.slice(0, i + 1), { ...next, content: [...next.content, { type: "text", text: ADVISOR_CAP_NOTE(cap) }] }, ...msgs.slice(i + 2)];
    }
  }
  return msgs;
}

/** Claude's own web search, the basic version: every Claude model and platform has it, and it needs no code-execution container between requests. */
export const CLAUDE_SEARCH_TOOL = { type: "web_search_20250305", name: "web_search" };

/** The searches Claude ran inside a reply, for the UI: the query, then the hits as numbered lines (titles and addresses; the page text itself is encrypted). */
export function servedSearches(blocks: any[]): ServedCall[] {
  const uses = new Map<string, any>(blocks.filter((b) => b?.type === "server_tool_use" && b.name === "web_search").map((b) => [b.id, b]));
  const seen = blocks.flatMap((b) => (b?.type === "text" && Array.isArray(b.citations) ? b.citations : [])).filter((c: any) => c?.type === "web_search_result_location").map((c: any) => `${c.title ?? ""} ${c.cited_text ?? ""}`).join(" ");
  return blocks.filter((b) => b?.type === "web_search_tool_result").map((b) => {
    const c = b.content, query = uses.get(b.tool_use_id)?.input?.query;
    const result = Array.isArray(c) ? (c.length ? c.map((h: any, i: number) => `${i + 1}. ${h.title ?? h.url}\n   ${h.url ?? ""}${h.page_age ? ` (${h.page_age})` : ""}`).join("\n") : "no results") : `ERROR: web search failed (${c?.error_code ?? "unknown"})`;
    return { id: String(b.tool_use_id), name: "web_search", args: query === undefined ? {} : { query }, result, ...(seen && { seen }) };
  });
}

/** Anthropic response -> our Message, keeping the native blocks (thinking!) in `raw`. */
export function fromAnthropic(r: any): Message {
  const blocks: any[] = r.content ?? [];
  const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("");
  let calls: ToolCall[] = blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
  let content: string | null = text || null, raw = blocks;
  if (r.stop_reason === "refusal" && !calls.length) content = `[model declined: ${r.stop_details?.category ?? "policy"}] ${text}`.trim();
  if (r.stop_reason === "max_tokens") raw = raw.filter((b) => !(b.type === "server_tool_use" && !blocks.some((x) => x.tool_use_id === b.id)));   // a search call cut off before its result would be refused when sent back
  if (r.stop_reason === "max_tokens" && calls.length) {
    // A tool call cut off mid-JSON must never run. Drop it and nudge the model to go smaller (the "I'll" trips the harness nudge).
    calls = []; raw = raw.filter((b) => b.type !== "tool_use");
    content = `${text}\n[output hit the max_tokens limit; I'll redo that in smaller steps]`.trim();
  }
  const u = r.usage ?? {}, input = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  // Work done by another model inside this request (the advisor) is listed in usage.iterations, not in the top-level counts: charge it to that model.
  const side = ((u.iterations ?? []) as any[]).filter((it) => it && typeof it.type === "string" && /advisor/.test(it.type))
    .map((it) => ({ model: String(it.model ?? "advisor"), prompt: (it.input_tokens ?? 0) + (it.cache_read_input_tokens ?? 0) + (it.cache_creation_input_tokens ?? 0), completion: it.output_tokens ?? 0, cached: it.cache_read_input_tokens ?? 0 }));
  const served = servedSearches(blocks);
  const edits = ((r.context_management?.applied_edits ?? []) as any[]).filter((e) => e?.type === "clear_tool_uses_20250919");
  const cleared = edits.length ? { uses: edits.reduce((n, e) => n + (e.cleared_tool_uses ?? 0), 0), tokens: edits.reduce((n, e) => n + (e.cleared_input_tokens ?? 0), 0) } : undefined;
  return {
    role: "assistant", content, raw, ...(calls.length && { tool_calls: calls }), ...(served.length && { served }), ...(cleared?.uses && { cleared }),
    usage: { prompt_tokens: input, completion_tokens: u.output_tokens ?? 0, total_tokens: input + (u.output_tokens ?? 0), cached_tokens: u.cache_read_input_tokens ?? 0, ...(side.length && { side }) },
  };
}

const toTool = (t: ToolSpec) => ({
  name: t.name, ...(t.description && { description: t.description }),
  input_schema: t.parameters.type === "object" ? t.parameters : { type: "object", properties: {} },
});

/** Models that accept `task_budget` (beta). Not Sonnet 5, Opus 4.6, Sonnet 4.6 or Haiku 4.5. */
const TASK_BUDGET_OK = /claude-(fable|mythos|opus-(4-7|4-8|5)|sonnet-5-5|haiku-5-5)/;
export function anthropic(o: AnthropicOptions = {}): Model {
  const model = o.model ?? process.env.AMNESS_MODEL ?? DEFAULT_CLAUDE;
  const fallbacks = o.fallbacks ?? FALLBACK_OK.test(model);
  const thinking = o.thinking ?? ADAPTIVE.test(model);
  const taskBudget = o.taskBudget && o.taskBudget >= 20_000 && TASK_BUDGET_OK.test(model) ? o.taskBudget : undefined;
  let client: any = o.client;
  const adv = o.advisor;
  // Built once and never changed: changing or removing the advisor tool mid-conversation edits `tools`, which breaks the cache and the thinking blocks.
  let search = o.webSearch ?? true, clearing = o.clearToolUses && o.clearToolUses.at > 0 ? o.clearToolUses : undefined;
  const clearEdit = () => clearing && { type: "clear_tool_uses_20250919", trigger: { type: "input_tokens", value: clearing.at }, keep: { type: "tool_uses", value: clearing.keep ?? 4 }, clear_at_least: { type: "input_tokens", value: clearing.atLeast ?? Math.min(20_000, Math.floor(clearing.at / 4)) } };
  const advisorTool = adv ? { type: "advisor_20260301", name: "advisor", model: adv.model, ...(adv.maxUses && { max_uses: adv.maxUses }), ...(adv.maxTokens && { max_tokens: adv.maxTokens }), ...(adv.caching && { caching: { type: "ephemeral", ttl: adv.caching } }) } : undefined;

  const call: Model = async (messages, tools, opts) => {
    client ??= await import("@anthropic-ai/sdk").then(
      (m) => new m.default({ ...(o.apiKey && { apiKey: o.apiKey }), ...(o.baseUrl && { baseURL: o.baseUrl }) }),
      () => { throw new Error("Claude support needs the SDK: npm install @anthropic-ai/sdk"); });
    const { system, messages: built } = toAnthropic(messages);
    const msgs = adv?.cap ? withAdvisorCap(built, adv.cap) : built;
    const searching = search && tools.some((t) => t.name === "web_search"), edit = clearEdit();
    const req = {
      model, max_tokens: opts?.maxTokens ?? o.maxTokens ?? 32_000, ...(system && { system }), messages: msgs,
      ...((tools.length || advisorTool) && { tools: [...tools.map((t) => (searching && t.name === "web_search" ? CLAUDE_SEARCH_TOOL : toTool(t))), ...(advisorTool ? [advisorTool] : [])], ...(tools.length && opts?.toolChoice === "required" && !thinking && { tool_choice: { type: "any" } }) }),   // Claude does not allow forced tool use while thinking
      ...((thinking || taskBudget) && { ...(thinking && { thinking: { type: "adaptive" } }), output_config: { ...(thinking && { effort: o.effort ?? "high" }), ...(taskBudget && { task_budget: { type: "tokens", total: taskBudget } }) } }),
      ...(edit && { context_management: { edits: [edit] } }),
      cache_control: { type: "ephemeral" }, // the transcript is append-only, so each turn reads the previous one from cache
    };
    // Streaming avoids HTTP timeouts on long outputs; we only need the assembled message.
    const betas = [...(fallbacks ? ["server-side-fallback-2026-07-01"] : []), ...(taskBudget ? ["task-budgets-2026-03-13"] : []), ...(advisorTool ? ["advisor-tool-2026-03-01"] : []), ...(edit ? ["context-management-2025-06-27"] : [])];
    const send = (body: typeof req) => {
      opts?.onWire?.({ url: "https://api.anthropic.com/v1/messages", body: betas.length ? { ...body, betas, ...(fallbacks && { fallbacks: "default" }) } : body });
      const stream = betas.length
        ? client.beta.messages.stream({ ...body, betas, ...(fallbacks && { fallbacks: "default" }) }, { signal: opts?.signal })
        : client.messages.stream(body, { signal: opts?.signal });
      if (opts?.onText) stream.on?.("text", (delta: string) => opts.onText!(delta));
      return stream.finalMessage();
    };
    let r: any;
    try { r = await send(req); }
    catch (e) {
      // Refused by this organization or endpoint (web search turned off in the Console, a gateway without context editing): say so once and go on without it.
      const st = (e as any)?.status, msg = String((e as Error)?.message ?? "");
      if (st === 400 && searching && /web.?search/i.test(msg)) { search = false; adapterNote(`Claude's own web search was refused (${msg.slice(0, 160)}); using the web_search engine of Amness instead`); return call(messages, tools, opts); }
      if (st === 400 && edit && /context.?management|clear_tool_uses/i.test(msg)) { clearing = undefined; adapterNote(`context editing was refused (${msg.slice(0, 160)}); old tool results stay as they are`); return call(messages, tools, opts); }
      throw e;
    }
    // pause_turn: the server's own loop (an advisor call) paused. Send the assistant turn back unchanged, with the same tools, and it resumes; the pieces form one turn.
    for (let i = 0; r?.stop_reason === "pause_turn" && i < 5; i++) {
      const more = await send({ ...req, messages: [...msgs, { role: "assistant", content: r.content }] });
      const iters = [...(r.usage?.iterations ?? []), ...(more.usage?.iterations ?? [])], add = (k: string) => (r.usage?.[k] ?? 0) + (more.usage?.[k] ?? 0);
      r = { ...more, content: [...(r.content ?? []), ...(more.content ?? [])], usage: { ...more.usage, input_tokens: add("input_tokens"), output_tokens: add("output_tokens"), cache_read_input_tokens: add("cache_read_input_tokens"), cache_creation_input_tokens: add("cache_creation_input_tokens"), ...(iters.length && { iterations: iters }) } };
    }
    return fromAnthropic(r);
  };
  call.appendOnly = true;
  return call;
}
