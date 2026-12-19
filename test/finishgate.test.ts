import { test } from "node:test";
import assert from "node:assert/strict";
import { createHarness, defineTool, type Message, type Model } from "../src/index.ts";

// Finish gate (Options.finishGate): a run that ends in plain text after edits or commands is reminded ONCE to call finish, so the finish checks run.
let n = 0;
const call = (...cs: [string, unknown][]): Message => ({ role: "assistant", content: null, usage: { total_tokens: 10 }, tool_calls: cs.map(([name, a]) => ({ id: `g${++n}`, function: { name, arguments: JSON.stringify(a) } })) });
const say = (text: string): Message => ({ role: "assistant", content: text, usage: { total_tokens: 10 } });
const scripted = (...replies: Message[]) => { const seen: Message[][] = []; const model: Model = async (m) => { seen.push(m.map((x) => ({ ...x }))); return replies.shift() ?? say("Done."); }; return { model, seen }; };
const obj = { type: "object" } as const;
const edit = defineTool({ name: "edit_file", description: "", schema: obj, run: (_a, ctx) => { ctx.emit?.({ kind: "edit", path: "a.ts", added: 1, removed: 0, created: false, diff: "-const a = 0;\n+const a = 1;" }); return "edited a.ts"; } });
const sh = defineTool({ name: "sh", description: "", schema: obj, run: () => "exit=0\nok" });
const read = defineTool({ name: "read_file", description: "", schema: obj, readOnly: true, run: () => "const a = 1;" });
const REMINDER = /Call finish with what you changed and how you checked it/;
const reminders = (seen: Message[][]) => (seen.at(-1) ?? []).filter((m) => m.role === "user" && REMINDER.test(m.content ?? "")).length;
const setup = (finishGate: boolean | "edits" | undefined, ...replies: Message[]) => {
  const s = scripted(...replies), nudges: string[] = [], checked: string[] = [];
  const check = Object.assign((ctx: { summary: string }) => { checked.push(ctx.summary); }, { guard: "coverage" as const });
  const h = createHarness({ model: s.model, tools: [edit, sh, read], system: "s", maxSteps: 20, finishGate, finishChecks: [check], onEvent: (e) => { if (e.kind === "nudge") nudges.push(e.detail); } });
  return { ...s, h, nudges, checked };
};

test("finish gate: edits then text get one reminder, and the finish then runs the finish checks", async () => {
  const t = setup(true, call(["edit_file", {}]), say("Changed a.ts."), call(["finish", { summary: "changed a.ts, ran the tests" }]));
  const r = await t.h.run("fix a.ts");
  assert.ok(r.finished); assert.deepEqual(t.checked, ["changed a.ts, ran the tests"]);
  assert.equal(reminders(t.seen), 1); assert.equal(t.nudges.filter((d) => /finish gate/.test(d)).length, 1);
});

test("finish gate: a command alone counts in a task run", async () => {
  const t = setup(true, call(["sh", { cmd: "npm test" }]), say("Tests pass."), call(["finish", { summary: "ran npm test" }]));
  const r = await t.h.run("check the tests"); assert.ok(r.finished); assert.equal(reminders(t.seen), 1);
});

test("finish gate: text again after the reminder is accepted (only once per run)", async () => {
  const t = setup(true, call(["edit_file", {}]), say("Changed a.ts."), say("I already said: changed a.ts."));
  const r = await t.h.run("fix a.ts");
  assert.equal(r.finished, false); assert.equal(r.text, "I already said: changed a.ts."); assert.deepEqual(t.checked, []);
  assert.equal(reminders(t.seen), 1); assert.equal(t.seen.length, 3);
});

test("finish gate: no edits and no commands, no reminder", async () => {
  const t = setup(true, call(["read_file", { path: "a.ts" }]), say("a is 1."));
  const r = await t.h.run("what is a?"); assert.equal(r.text, "a is 1."); assert.equal(t.seen.length, 2); assert.equal(t.nudges.length, 0);
});

test("finish gate: in chat mode a question that only reads or runs a command gets no reminder, an edit does", async () => {
  const q = setup("edits", call(["read_file", { path: "a.ts" }]), call(["sh", { cmd: "git log -1" }]), say("The last commit changed a.ts."));
  const r = await q.h.run("what changed last?"); assert.equal(r.text, "The last commit changed a.ts."); assert.equal(reminders(q.seen), 0); assert.equal(q.nudges.length, 0);
  const e = setup("edits", call(["edit_file", {}]), say("Changed a.ts."), call(["finish", { summary: "changed a.ts" }]));
  const r2 = await e.h.run("rename a"); assert.ok(r2.finished); assert.equal(reminders(e.seen), 1);
});

test("finish gate: off keeps today's behaviour (text after edits ends the run)", async () => {
  const t = setup(undefined, call(["edit_file", {}]), call(["sh", { cmd: "npm test" }]), say("Changed a.ts."));
  const r = await t.h.run("fix a.ts");
  assert.equal(r.finished, false); assert.equal(r.text, "Changed a.ts."); assert.equal(t.seen.length, 3); assert.equal(t.nudges.length, 0); assert.deepEqual(t.checked, []);
});
