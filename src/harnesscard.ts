// The harness card: what a run's harness really was, in seven layers, recorded next to every score.
// Scores of agents are not comparable without the harness (harness changes moved pass@1 more than model changes in a controlled
// 3x3 study, and six of nine model-pair rankings reversed across harnesses; "Stop Comparing LLM Agents Without Disclosing the Harness",
// arXiv 2605.23950, read). The paper asks for these layers: execution, tools, context, scheduling, observability, verification, governance.
import { GUARD_NAMES, type Guard } from "./harness.ts";

export type HarnessCardInput = {
  version: string;
  model: { provider: string; id: string; tier?: string; window?: number | null; profileSources?: string[] };
  roles?: Record<string, string>;
  router?: boolean; fallback?: string;
  maxSteps?: number; /** the one step extension while there is progress (Options.extend) */ extend?: boolean | number; maxTime?: number | null; maxTokens?: number; /** the work style (src/styles.ts): interactive or agentic */ style?: string;
  off?: Guard[]; toolChoice?: string; textToolCalls?: boolean; thinkingBudget?: number | null; keepThinking?: boolean;
  tools?: string[]; subagents?: boolean; plugins?: string[]; mcp?: number;
  sandbox?: string | null; sandboxEngine?: string | null; quarantine?: boolean; taint?: string;
  verify?: string | null; review?: boolean; approvalReviewer?: boolean; earlyHandoff?: boolean; finishGate?: boolean;
  trace?: boolean; memory?: boolean; /** the web_search engine, or null when the run had no web tools */ web?: string | null;
};

export type HarnessCard = {
  version: string;
  execution: { model: string; provider: string; tier: string | null; roles: Record<string, string>; router: boolean; fallback: string | null; maxSteps: number; /** steps the one extension adds, "half" of the limit, or null when off */ extend: number | "half" | null; maxTime: number | null; maxTokens: number | null; /** the work style: "agentic" bundles the step extension, early handoff, the finish checks and a final report */ style: string };
  tools: { offered: string[] | null; subagents: boolean; plugins: string[]; mcpServers: number; toolChoice: string; argumentRepair: boolean; textToolCalls: boolean; web: string | null };
  context: { window: number | null; compaction: boolean; condense: boolean; pinRules: boolean; keepThinking: boolean; thinkingBudget: number | null; memory: boolean; earlyHandoff: boolean };
  scheduling: { parallelReads: boolean; loopGuard: boolean; stuck: boolean; stagnation: boolean; wrapup: boolean; nudge: boolean };
  observability: { trace: boolean; events: "jsonl" };
  verification: { verify: string | null; ledger: boolean; coverage: boolean; audit: boolean; review: boolean; finishGate: boolean };
  governance: { sandbox: string | null; sandboxEngine: string | null; taint: string; quarantine: boolean; approvalReviewer: boolean; redact: boolean; profileSources: string[] };
};

/** Fill the seven layers from the settings a run really used. Every guard is reported by whether it is on, so a card shows an ablation at a glance. */
export function harnessCard(i: HarnessCardInput): HarnessCard {
  const off = new Set(i.off ?? []), on = (g: Guard) => GUARD_NAMES.includes(g) && !off.has(g);
  return {
    version: i.version,
    execution: { model: i.model.id, provider: i.model.provider, tier: i.model.tier ?? null, roles: i.roles ?? {}, router: !!i.router, fallback: i.fallback ?? null, maxSteps: i.maxSteps ?? 40, extend: i.extend === true ? "half" : typeof i.extend === "number" && i.extend > 0 ? i.extend : null, maxTime: i.maxTime ?? null, maxTokens: i.maxTokens ?? null, style: i.style ?? "interactive" },
    tools: { offered: i.tools ?? null, subagents: !!i.subagents, plugins: i.plugins ?? [], mcpServers: i.mcp ?? 0, toolChoice: i.toolChoice ?? "auto", argumentRepair: on("argfix"), textToolCalls: !!i.textToolCalls, web: i.web ?? null },
    context: { window: i.model.window ?? null, compaction: on("compact"), condense: on("condense"), pinRules: on("pin"), keepThinking: !!i.keepThinking, thinkingBudget: i.thinkingBudget ?? null, memory: i.memory !== false, earlyHandoff: !!i.earlyHandoff },
    scheduling: { parallelReads: on("schedule"), loopGuard: on("loop"), stuck: on("stuck"), stagnation: on("stagnation"), wrapup: on("wrapup"), nudge: on("nudge") },
    observability: { trace: !!i.trace, events: "jsonl" },
    verification: { verify: i.verify ?? null, ledger: on("ledger"), coverage: on("coverage"), audit: on("audit"), review: !!i.review && on("review"), finishGate: !!i.finishGate },
    governance: { sandbox: i.sandbox ?? null, sandboxEngine: i.sandboxEngine ?? null, taint: i.taint ?? "ask", quarantine: !!i.quarantine, approvalReviewer: !!i.approvalReviewer, redact: on("redact"), profileSources: i.model.profileSources ?? [] },
  };
}
