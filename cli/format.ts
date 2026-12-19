import type { Event } from "../src/index.ts";
import { bold, cyan, dim, gray, green, magenta, red, yellow, blue } from "./ui.ts";

const one = (s: string, n = 90) => { const l = s.replace(/\s+/g, " ").trim(); return l.length > n ? l.slice(0, n - 1) + "…" : l; };
const argSummary = (name: string, raw: string) => {
  try {
    const a = JSON.parse(raw);
    return one(a.cmd ?? a.path ?? a.query ?? a.url ?? a.description ?? a.note ?? a.pattern ?? a.summary ?? raw, 80);
  } catch { return one(raw, 80); }
};
const agentColor = (name: string) => ({ lead: cyan, general: magenta }[name] ?? blue)(name.padEnd(7));

/** One readable trace line per harness event. */
export function formatEvent(e: Event & { agent?: string }): string {
  const who = e.agent ? agentColor(e.agent) + " " : "";
  switch (e.kind) {
    case "tool": {
      const bad = /^(ERROR|DENIED|REJECTED)/.test(e.result) || /^exit=[^0]/.test(e.result);
      return `${who}${bad ? red("✗") : green("✓")} ${e.name} ${dim(argSummary(e.name, e.args))}${bad ? "  " + red(one(e.result, 70)) : ""}`;
    }
    case "nudge": return `${who}${yellow("↻ nudge")} ${dim("model described an action instead of doing it → told to act")}`;
    case "ladder": return `${who}${yellow("⇅ ladder")} ${dim(`${e.action}${e.from !== e.to ? ` ${e.from} → ${e.to}` : ""} (${one(e.reason, 70)})`)}`;
    case "takeover": return `${who}${yellow("↩ takeover")} ${dim(`${e.role} on ${e.model} failed (${one(e.reason, 60)}); the main agent does it${e.count >= 2 ? `; ${e.role} now runs on the main model` : ""}`)}`;
    case "repair": return `${who}${yellow("⚒ repair")} ${dim((e.fixed ? "tool call corrected and run: " : "invalid tool call → error returned to model: ") + one(e.detail, 70))}`;
    case "extend": return `${who}${yellow("⤢ step limit")} ${dim(`raised once: ${e.from} → ${e.to} (still making progress: ${one(e.reason, 60)})`)}`;
    case "loop": return `${who}${yellow("∞ loop guard")} ${dim("repeated identical call refused")}`;
    case "rejected": return `${who}${yellow("⛔ finish rejected")} ${dim(one(e.detail, 80))}`;
    case "denied": return `${who}${red("⊘ denied")} ${dim(e.detail)}`;
    case "budget": return `${who}${red("$ budget")} ${e.detail}`;
    case "tools": return `${who}${gray("⚙ toolbox changed")} ${dim(one(e.detail, 70))}`;
    case "edit": {
      const body = e.diff.split("\n").filter((l) => !/^(---|\+\+\+)/.test(l));
      const shown = body.slice(0, 40).map((l) => l.startsWith("+") ? green("    " + l) : l.startsWith("-") ? red("    " + l) : l.startsWith("@@") ? cyan("    " + l) : gray("    " + l));
      if (body.length > 40) shown.push(dim(`    … ${body.length - 40} more lines`));
      return `${who}${yellow("✎")} ${bold(e.path)} ${e.created ? green("new file ") : ""}${green("+" + e.added)} ${red("-" + e.removed)}\n${shown.join("\n")}`;
    }
    case "aborted": return `${who}${yellow("⏹ stopped")} ${dim("run interrupted; progress is saved and can be resumed")}`;
    case "turn": case "phase": case "trim": case "cachebreak": case "run": case "model": case "policy": case "toolstart": case "text": case "thinking": case "assistant": case "todos": case "steer": return "";
    case "skill": return `${who}${magenta("◇ skill")} ${dim(e.name + " loaded")}`;
    case "plan": return `${who}${magenta("◇ plan")} ${dim(e.detail)}`;
    case "rollover": return `${who}${magenta("⟳ context rollover")} ${dim(`handoff note ${e.early ? "written early, in the background" : "written"}; continuing in a fresh context`)}`;
    case "review": return `${who}${e.pass ? green("✔ review") : yellow("✖ review")} ${dim(e.inconclusive ? "inconclusive (accepted)" : e.pass ? "the reviewer found no problems" : e.findings.slice(0, 2).map((f) => one(f, 70)).join("; "))}`;
    case "audit": return e.changed.length || e.notes.length ? `${who}${e.notes.length ? yellow("◐ audit") : green("◉ audit")} ${dim(`${e.changed.length} file(s) changed${e.testsAfterLastEdit === true ? " · tests passed after the last edit" : ""}${e.notes.length ? " · " + e.notes.join("; ") : ""}`)}` : "";
    case "hook": return `${who}${e.blocked ? red("⛔ hook") : yellow("⚙ hook")} ${dim(e.event + ": " + one(e.detail, 90))}`;
    case "finish": return `${who}${green("✔ finish")} ${dim(one(e.summary, 80))}`;
    case "hookrun": return `${who}${dim(`⚙ ${e.event} hooks: ${(e.runs ?? []).map((r) => `${r.outcome} ${r.ms}ms`).join(", ") || "ran"}`)}`;
    case "approval": return `${who}${e.ok ? green("✓ allowed") : red("✗ not allowed")} ${e.tool} ${dim(one(e.ok ? "" : e.answer, 70))}`;
    case "override": return `${who}${yellow(`✋ you changed (${e.at}, step ${e.step + 1}):`)} ${dim(one(e.detail, 80))}`;
  }
}
