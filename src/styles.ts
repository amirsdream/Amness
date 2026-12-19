// Work styles: one switch that bundles settings that already exist for one kind of work. "interactive" (the default) is today's behaviour. "agentic" is for a task
// you hand off and check later: the model decides instead of asking, the step extension and early handoff are on, the finish checks stay on, and the final summary
// must be a report. It adds no loop behaviour of its own and never changes the permission mode (safety stays your choice). Not measured yet:
// `amness eval --variants full,style:agentic` compares it with today's defaults.
import type { Guard } from "./harness.ts";
import type { Plugin } from "./plugins.ts";

export type WorkStyle = "interactive" | "agentic";
export const WORK_STYLES: WorkStyle[] = ["interactive", "agentic"];
/** The guards behind the finish checks (src/code.ts finishChecks): agentic keeps them on even when a profile or /harness switched them off. */
export const FINISH_GUARDS: Guard[] = ["coverage", "audit"];
export const AGENTIC_NOTE = "Work style: agentic. The user handed this task off and will check the result later, so do not stop to ask them to choose. When there is a decision to make, pick the most reasonable option, go on, and write the assumption down. Ask only when you truly cannot go on without an answer (a missing secret or access, or a destructive step nobody asked for). When you finish, end your summary with a short report under these four headings: Changed (what you changed), Checked (how you checked it: the tests or commands you ran and what they showed), Assumptions (the decisions you made for the user), Left (what is not done or needs the user; say \"nothing\" when that is true).";
const PARTS: [string, RegExp][] = [["Changed", /\bchang/i], ["Checked", /\b(check|test|verif)/i], ["Assumptions", /\bassum/i], ["Left", /\b(left|remain|not done|todo|to do)\b/i]];

/** The prompt note and the report check of the agentic style, as a plugin. The note goes with the first model call of every request; the report check asks once (then lets the run finish). */
export function agenticPlugin(): Plugin {
  return { name: "style-agentic", description: "decide instead of asking; end with a report", hooks: { PreModel: ({ step }) => (step === 0 ? { context: AGENTIC_NOTE } : undefined) },
    gates: [{ name: "final-report", maxRejections: 1, check: ({ summary, changed }) => {
      if (!changed.length) return true;                                                                   // a question answered without changing anything needs no report
      const missing = PARTS.filter(([, re]) => !re.test(summary)).map(([h]) => h);
      return missing.length ? `the final summary must end with the report (Changed, Checked, Assumptions, Left); missing: ${missing.join(", ")}. Finish again with it.` : true;
    } }] };
}

/** The harness options of a style, over `o`: agentic turns on the step extension (yours if you set a number) and early handoff, and keeps the finish checks on. Interactive returns `o` as it is. */
export function styleOptions<T extends { off?: Guard[]; extend?: boolean | number; earlyHandoff?: boolean }>(style: WorkStyle | string | undefined, o: T): T {
  if (style !== "agentic") return o;
  const off = o.off?.filter((g) => !FINISH_GUARDS.includes(g)), { off: _o, ...rest } = o;
  return { ...rest, ...(off?.length && { off }), extend: o.extend || true, earlyHandoff: true } as T;
}
export const isStyle = (s: unknown): s is WorkStyle => WORK_STYLES.includes(s as WorkStyle);
