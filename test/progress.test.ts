import { test } from "node:test";
import assert from "node:assert/strict";
import { ProgressTracker, countFailures, isInspection, inspectedPaths, isProbe, normOutput, PROBE_CAP, createHarness, defineTool, type Message, type Model } from "../src/index.ts";

test("countFailures reads the common runners, tsc and lint, and falls back to the exit code", () => {
  assert.equal(countFailures("npm test", "exit=1\nTests: 3 failed, 9 passed, 12 total"), 3);
  assert.equal(countFailures("pytest", "exit=1\n== 2 failed, 5 passed in 0.3s =="), 2);
  assert.equal(countFailures("node --test", "exit=1\nℹ pass 10\nℹ fail 4\n"), 4);
  assert.equal(countFailures("npx tsc --noEmit", "exit=2\na.ts(1,1): error TS2322: x\nb.ts(2,2): error TS2304: y\n"), 2);
  assert.equal(countFailures("go test ./...", "exit=1\nFAIL\tpkg\t0.1s\n"), 1);                                  // no readable count: the failing exit code counts as 1
  assert.equal(countFailures("npm test", "exit=0\n12 passing"), 0);
  assert.equal(countFailures("ls -la", "exit=0\n"), undefined);                                                 // not a check
});

test("tracker: real improvements reset the clock; flat failures, repeated reads and flip-flopping edits do not", () => {
  const t = new ProgressTracker(), run = (n: number) => ({ calls: [{ name: "sh", args: { cmd: "npm test" }, result: `exit=1\n${n} failed` }], edits: [] as { path: string; diff: string }[] });
  assert.ok(t.observe(run(5)).length);                                    // first measurement is information
  assert.equal(t.observe(run(5)).length, 0); assert.equal(t.stale, 1);
  assert.equal(t.observe(run(5)).length, 0); assert.equal(t.stale, 2);
  assert.match(t.observe(run(3))[0], /failures down to 3/); assert.equal(t.stale, 0);
  assert.equal(t.observe(run(4)).length, 0);                              // worse than the best so far is not progress
  const d1 = "@@\n-const x = 1;\n+const x = 2;\n", d2 = "@@\n-const x = 2;\n+const x = 1;\n";
  assert.match(t.observe({ calls: [], edits: [{ path: "a.ts", diff: d1 }] })[0], /first edit to a.ts/);
  assert.equal(t.observe({ calls: [], edits: [{ path: "a.ts", diff: d2 }] }).length, 0);                // undoing the change is not new work
  assert.equal(t.observe({ calls: [], edits: [{ path: "a.ts", diff: d1 }] }).length, 0);                // and neither is redoing it
  assert.match(t.observe({ calls: [], edits: [{ path: "a.ts", diff: "@@\n-const y = 1;\n+const y = 3;\n" }] })[0], /new change to a.ts/);
  const r = { name: "read_file", args: { path: "a.ts" }, result: "1\tx" };
  assert.match(t.observe({ calls: [r], edits: [] })[0], /read something new/); assert.equal(t.observe({ calls: [r], edits: [] }).length, 0);
  assert.match(t.observe({ calls: [{ name: "sh", args: { cmd: "npm test" }, result: "exit=0\n" }], edits: [] })[0], /the checks pass/);
});

let n = 0;
const call = (name: string, args: unknown): Message => ({ role: "assistant", content: null, tool_calls: [{ id: "s" + ++n, function: { name, arguments: JSON.stringify(args) } }] });
const tools = (results: string[]) => { let i = 0; return [defineTool({ name: "sh", description: "", schema: { type: "object" }, run: () => results[Math.min(i++, results.length - 1)] }),
  defineTool({ name: "poke", description: "", schema: { type: "object" }, run: (a: any, ctx) => (ctx.emit?.({ kind: "edit", path: "f.ts", created: false, added: 1, removed: 1, diff: a.flip ? "@@\n-a\n+b\n" : "@@\n-b\n+a\n" }), "poked") })]; };

test("harness: a loop that acts but never improves is told to reflect, then stopped; a loop that improves is left alone", async () => {
  const q = [call("poke", { flip: true }), ...Array.from({ length: 30 }, (_, i) => (i % 2 ? call("poke", { flip: i % 4 === 1 }) : call("sh", { cmd: `npm test -- --run ${i}` })))];
  const seen: Message[][] = [], ev: any[] = [];
  const model: Model = async (m) => (seen.push(m.map((x) => ({ ...x }))), q.shift()!);
  const r = await createHarness({ model, tools: tools(["exit=1\n4 failed"]), stagnationTurns: 4, maxSteps: 40, onEvent: (e) => ev.push(e) }).run("fix");
  assert.equal(r.stopped, "stuck"); assert.match(r.text, /no measurable progress/);
  assert.ok(seen.some((m) => m.some((x) => x.role === "user" && /nothing measurable has improved/.test(x.content ?? ""))));
  assert.ok(ev.some((e) => e.kind === "nudge" && /stagnation/.test(e.detail)));
  // steady improvement: failures 5 -> 4 -> 3 -> 2 -> 1 -> 0 (with edits flipped back and forth in between) never triggers it
  const q2 = [...[5, 4, 3, 2, 1, 0].flatMap((_, i) => [call("poke", { flip: i % 2 === 0, tag: i }), call("sh", { cmd: "npm test" })]), call("finish", { summary: "done" })], ev2: any[] = [];
  const r2 = await createHarness({ model: async () => q2.shift()!, tools: tools(["exit=1\n5 failed", "exit=1\n4 failed", "exit=1\n3 failed", "exit=1\n2 failed", "exit=1\n1 failed", "exit=0\nok"]), stagnationTurns: 2, onEvent: (e) => ev2.push(e) }).run("fix");
  assert.ok(r2.finished && !ev2.some((e) => e.kind === "nudge" || e.kind === "loop"), JSON.stringify(ev2.filter((e) => e.kind === "nudge" || e.kind === "loop")));
  // switched off
  const q3 = Array.from({ length: 8 }, () => call("poke", { flip: true })); q3.push(call("finish", { summary: "." }));
  assert.ok((await createHarness({ model: async () => q3.shift()!, tools: tools(["x"]), stagnationTurns: 3, off: ["stagnation"], maxSteps: 20 }).run("x")).finished);
});

test("a comparison (diff, cmp) is a check: different counts as failing, identical as passing; git diff is not one", () => {
  assert.equal(countFailures("diff out.txt expected.txt", "exit=1\n3c3\n< a\n> b\n"), 1);
  assert.equal(countFailures("diff out.txt expected.txt", "exit=0\n"), 0);
  assert.equal(countFailures("cmp a.dat b.dat", "exit=1\na.dat b.dat differ: byte 5, line 1\n"), 1);
  assert.equal(countFailures("cp a b; diff -q x y && echo IDENTICAL || echo DIFFERENT", "exit=0\nDIFFERENT\n"), 1);   // the exit code of a compound command is the echo's
  assert.equal(countFailures("cp a b; diff -q x y && echo IDENTICAL || echo DIFFERENT", "exit=0\nIDENTICAL\n"), 0);
  assert.equal(countFailures("git diff src/a.ts", "exit=0\n@@ -1 +1 @@\n"), undefined);
});

test("reading through the shell: inspection commands are told from commands that act", () => {
  for (const c of ["xxd /app/data/BOOKS.DAT | head -20", "od -c /app/a.dat", "cd /app && cat src/x.cbl", "grep -n foo a.ts | sort | uniq", "sed -n 1,20p a.ts", "ls -la 2>&1"]) assert.ok(isInspection(c), c);
  for (const c of ["python3 program.py", "cat a > b", "sed -i s/a/b/ a.ts", "find . -delete", "echo $(rm -rf x)", "cobc -x a.cbl", "cp a b"]) assert.ok(!isInspection(c), c);
  assert.deepEqual(inspectedPaths("od -A x -t x1z -v /app/data/ACCOUNTS.DAT | head -20"), ["/app/data/ACCOUNTS.DAT"]);
});

test("tracker: the same file seen again through another command is not new; checksPass after an edit and a passing check", () => {
  const t = new ProgressTracker(), sh = (cmd: string, result = "exit=0\n00 01") => ({ calls: [{ name: "sh", args: { cmd }, result }], edits: [] as { path: string; diff: string }[] });
  assert.match(t.observe({ calls: [{ name: "read_file", args: { path: "/app/data/BOOKS.DAT" }, result: "1\tB001" }], edits: [] })[0], /read something new/);
  for (const c of ["xxd /app/data/BOOKS.DAT", "od -x /app/data/BOOKS.DAT", "od -c /app/data/BOOKS.DAT"]) assert.equal(t.observe(sh(c)).length, 0, c);
  assert.equal(t.stale, 3);
  assert.match(t.observe(sh("od -c /app/data/ACCOUNTS.DAT"))[0], /read something new/);
  assert.ok(!t.checksPass);
  t.observe({ calls: [], edits: [{ path: "/app/program.py", diff: "@@\n+print(1)\n" }] });
  assert.match(t.observe(sh("diff a.out b.out"))[0], /the checks pass/); assert.ok(t.checksPass);
  t.observe({ calls: [], edits: [{ path: "/app/program.py", diff: "@@\n+print(2)\n" }] }); assert.ok(!t.checksPass);       // a pass from before the latest edit says nothing about it
  assert.match(t.observe(sh("diff a.out b.out"))[0], /a check passes after the latest change/); assert.ok(t.checksPass);
  assert.equal(t.observe(sh("diff a.out b.out")).length, 0);                                                                   // the same pass again is not new
});

test("harness: write-first note at steps 6 and 10 while nothing is edited, only when turned on, and never after an edit", async () => {
  const runWith = async (o: { writeFirst?: boolean; off?: any[]; editAt?: number }) => {
    let s = 0; const seen: Message[][] = [];
    const model: Model = async (m) => { seen.push(m.map((x) => ({ ...x }))); s++; return s > 12 ? call("finish", { summary: "." }) : s === o.editAt ? call("poke", { flip: true }) : call("sh", { cmd: `od -c /app/f${s}.dat` }); };
    await createHarness({ model, tools: tools(["exit=0\n0000"]), writeFirst: o.writeFirst, off: o.off, stagnationTurns: 0, maxSteps: 20 }).run("write /app/program.py");
    return seen.map((m) => m.filter((x) => x.role === "user" && /without creating or editing any file/.test(x.content ?? "")).length);
  };
  const on = await runWith({ writeFirst: true });
  assert.equal(on[5], 0); assert.equal(on[6], 1); assert.equal(on[10], 2);   // before the model call of step 6, then step 10
  assert.ok((await runWith({})).every((n) => n === 0));
  assert.ok((await runWith({ writeFirst: true, off: ["wrapup"] })).every((n) => n === 0));
  const edited = await runWith({ writeFirst: true, editAt: 2 }); assert.ok(edited.every((n) => n === 0));
});

test("harness: inspecting through sh counts toward the only-reading nudge", async () => {
  let s = 0; const ev: any[] = [];
  const model: Model = async () => (++s > 13 ? call("finish", { summary: "." }) : call("sh", { cmd: `xxd /app/f${s}.dat | head -5` }));
  await createHarness({ model, tools: tools(["exit=0\n00"]), stagnationTurns: 0, maxSteps: 20, onEvent: (e) => ev.push(e) }).run("x");
  assert.ok(ev.some((e) => e.kind === "nudge" && /explored for 12 turns/.test(e.detail)));
});

test("harness: stalled after an edit and a passing check, the stagnation note says finish instead of 'try another approach'", async () => {
  const q = [call("poke", { flip: true }), call("sh", { cmd: "diff a.out b.out" }), ...Array.from({ length: 6 }, (_, i) => call("sh", { cmd: `python3 p.py ${i}` })), call("finish", { summary: "." })], seen: Message[][] = [];
  await createHarness({ model: async (m) => (seen.push(m.map((x) => ({ ...x }))), q.shift()!), tools: tools(["exit=0\n"]), stagnationTurns: 3, maxSteps: 20 }).run("x");
  const notes = seen.flat().filter((x) => x.role === "user" && /For \d+ turns nothing/.test(x.content ?? ""));
  assert.ok(notes.length && notes.every((x) => /your last check passed/.test(x.content ?? "") && /call `finish` now/.test(x.content ?? "")));
});

test("a new web search or a new page is new information; a repeat, an error or 'no results' is not, and web reading has its own cap", () => {
  const t = new ProgressTracker(), turn = (name: string, args: unknown, result = "1. A\n   https://a\n   x") => t.observe({ calls: [{ name, args, result }], edits: [] });
  assert.deepEqual(turn("web_search", { query: "django unfold css not loading" }), ["searched the web for something new"]);
  assert.deepEqual(turn("web_search", { query: "Django  Unfold CSS not loading" }), [], "same query, other case and spacing");
  assert.deepEqual(turn("fetch_url", { url: "https://unfoldadmin.com/docs/installation/" }), ["read a new web page"]);
  assert.deepEqual(turn("fetch_url", { url: "https://unfoldadmin.com/docs/installation#static" }), [], "same page, other anchor");
  assert.deepEqual(turn("web_search", { query: "other" }, "ERROR: DuckDuckGo is blocking automated searches"), []);
  assert.deepEqual(turn("web_search", { query: "other 2" }, "no results; rephrase the query"), []);
  for (let i = 0; i < 20; i++) turn("web_search", { query: `q${i}` });
  assert.deepEqual(turn("web_search", { query: "one more" }), [], "after 12 lookups web reading no longer resets the counter");
});

test("harness: stopped for no progress, the model reports what it tried and what it needs, and the report stays in the history", async () => {
  const q = [call("poke", { flip: true }), ...Array.from({ length: 30 }, (_, i) => (i % 2 ? call("poke", { flip: i % 4 === 1 }) : call("sh", { cmd: `npm test -- --run ${i}` })))];
  const seen: Message[][] = [];
  const web = defineTool({ name: "web_search", description: "", schema: { type: "object" }, run: () => "" });
  const model: Model = async (m, specs) => { seen.push(m.map((x) => ({ ...x }))); return specs.length ? q.shift()! : { role: "assistant", content: "I tried X and Y. The CSS is not served. Should I try collectstatic, or switch the theme?" }; };
  const r = await createHarness({ model, tools: [...tools(["exit=1\n4 failed"]), web], stagnationTurns: 4, maxSteps: 40 }).run("fix");
  assert.equal(r.stopped, "stuck");
  assert.match(r.text, /^stopped: no measurable progress[^\n]*\n\nI tried X and Y/);
  assert.equal(r.messages[r.messages.length - 1].content, "I tried X and Y. The CSS is not served. Should I try collectstatic, or switch the theme?");
  assert.ok(seen.some((m) => m.some((x) => x.role === "user" && /search the web for it \(web_search\)/.test(x.content ?? ""))), "the stagnation note points at web search when it is there");
});

// A running program: the trace that motivated these signals was a Django dev server started with sh_start and probed with curl, part real investigation, part a restart loop.
const tok = (i: number) => `a${i}B${"x".repeat(i % 5)}9c8d7e6f5g4h3i2j1k0lmnop`;
const login = (i: number) => `exit=0\n<title>Log in | Django site admin</title>\n<input name="csrfmiddlewaretoken" value="${tok(i)}">\n<link href="/static/unfold/css/styles.css">`;
const served = (i: number) => `[p${i} running]\n[19/Dec/2026 10:${String(10 + i).padStart(2, "0")}:0${i % 10}] "GET /admin/login/ HTTP/1.1" 200 ${4100 + i}\n\x1b[33mNot Found: /static/unfold/css/styles.css\x1b[0m (pid ${31000 + i}, took ${i}.2ms)`;

test("probes: the same answer with new timestamps, tokens, pids and colours is not new; a different answer is, up to the cap", () => {
  assert.ok(isProbe("curl -s http://localhost:8000/admin/login/ | grep -i css"));
  assert.ok(isProbe("cd app && python3 manage.py check")); assert.ok(isProbe("node scripts/x.mjs")); assert.ok(isProbe("python -c 'import unfold; print(unfold.__file__)'"));
  for (const c of ["ps aux | grep runserver", "lsof -i :8000", "npm install", "cat a.py", "python3 -m pip list"]) assert.ok(!isProbe(c), c);
  assert.equal(normOutput(login(1)), normOutput(login(2))); assert.equal(normOutput(served(1)), normOutput(served(7)));
  const t = new ProgressTracker(), sh = (cmd: string, result: string) => t.observe({ calls: [{ name: "sh", args: { cmd }, result }], edits: [] });
  assert.deepEqual(sh("curl -s http://localhost:8000/admin/login/", login(1)), ["a program showed new output"]);
  assert.deepEqual(sh("curl -s http://localhost:8000/admin/login/", login(2)), [], "same page, new CSRF token");
  assert.deepEqual(sh("curl -s http://localhost:8000/admin/login/ | head -3", login(3)), [], "another probe with the same answer");
  assert.deepEqual(sh("curl -sI http://localhost:8000/static/unfold/css/styles.css", "exit=0\nHTTP/1.1 404 Not Found\nDate: Sat, 19 Dec 2026 10:00:01 GMT"), ["a program showed new output"]);
  assert.deepEqual(sh("python3 p.py", "exit=0\n"), [], "no output says nothing");
  assert.deepEqual(t.observe({ calls: [{ name: "sh_read", args: { id: "p1" }, result: served(1) }], edits: [] }), ["a program showed new output"]);
  assert.deepEqual(t.observe({ calls: [{ name: "sh_read", args: { id: "p2" }, result: served(2) }], edits: [] }), [], "the same log line from a restarted server");
  assert.deepEqual(t.observe({ calls: [{ name: "sh_read", args: { id: "p2" }, result: "[p2 running]\n(no new output)" }], edits: [] }), []);
  for (let i = 0; i < 10; i++) sh(`curl -s localhost:8000/x${i}`, `exit=0\npage number ${i}`);
  assert.deepEqual(sh("curl -s localhost:8000/y", "exit=0\nsomething else"), [], `after ${PROBE_CAP} new outputs probes no longer reset the counter`);
  assert.match(t.summary(), /6 new program outputs seen/);
});

test("background programs: the first start of a command counts once, a restart does not; a failing command that now succeeds counts once", () => {
  const t = new ProgressTracker(), call1 = (name: string, args: unknown, result: string) => t.observe({ calls: [{ name, args, result }], edits: [] });
  assert.deepEqual(call1("sh_start", { cmd: "python manage.py runserver 8000" }, "started p1 (python manage.py runserver) running. Read its output with sh_read."), ["started a new background program"]);
  assert.deepEqual(call1("sh_start", { cmd: "python  manage.py runserver 8000" }, "started p2 (python manage.py runserver) running. Read its output with sh_read."), [], "a restart");
  assert.deepEqual(call1("sh_start", { cmd: "npm run dev" }, "ERROR: already running 5 background processes"), []);
  assert.deepEqual(call1("sh", { cmd: "python manage.py check" }, "exit=1\nSystemCheckError: unfold must be before django.contrib.admin"), ["a program showed new output"]);
  assert.deepEqual(call1("sh", { cmd: "python manage.py check" }, "exit=1\nSystemCheckError: unfold must be before django.contrib.admin"), []);
  assert.deepEqual(call1("sh", { cmd: "python manage.py check" }, "exit=0\nSystem check identified no issues (0 silenced)."), ["a failing command now succeeds", "a program showed new output"]);
  call1("sh", { cmd: "python manage.py check" }, "exit=1\nSystemCheckError: unfold must be before django.contrib.admin");
  assert.deepEqual(call1("sh", { cmd: "python manage.py check" }, "exit=0\nSystem check identified no issues (0 silenced)."), [], "flip-flopping again is not new");
  assert.deepEqual(call1("sh", { cmd: "grep -q unfold settings.py" }, "exit=1\n"), []); assert.ok(!call1("sh", { cmd: "grep -q unfold settings.py" }, "exit=0\n").includes("a failing command now succeeds"), "an inspection's exit code means no match, not failure");
  assert.match(t.summary(), /^so far: 0 files edited, 2 new program outputs seen, 1 background program started, 1 failing command fixed, 1 new file read; no test or check has been run$/);
});

test("harness: the server restart loop (same start, same curl answer, same log) still gets the reflection note and the stop", async () => {
  const bg = (results: Record<string, (i: number) => string>) => { const k: Record<string, number> = {}; return Object.keys(results).map((name) => defineTool({ name, description: "", schema: { type: "object" }, run: () => results[name]((k[name] = (k[name] ?? 0) + 1)) })); };
  const cycle = [call("sh_start", { cmd: "python manage.py runserver 8000" }), call("sh", { cmd: "curl -s http://localhost:8000/admin/login/ | grep -i css" }), call("sh_read", { id: "p1" }), call("sh", { cmd: "ps aux | grep runserver" }), call("sh_stop", { id: "p1" })];
  const q = Array.from({ length: 8 }, () => cycle).flat(), seen: Message[][] = [], ev: any[] = [];
  const model: Model = async (m, specs) => { seen.push(m.map((x) => ({ ...x }))); return specs.length ? q.shift()! : { role: "assistant", content: "I restarted the server; the CSS still 404s." }; };
  const tools2 = bg({ sh_start: (i) => `started p${i} (python manage.py) running. Read its output with sh_read.`, sh: (i) => (i % 2 ? login(i) : `exit=0\namir ${31000 + i} 0.0 python manage.py runserver`), sh_read: served, sh_stop: (i) => `stopped p${i} (python manage.py) killed` });
  const r = await createHarness({ model, tools: tools2, stagnationTurns: 4, maxSteps: 60, onEvent: (e) => ev.push(e) }).run("the admin CSS does not load");
  assert.equal(r.stopped, "stuck", r.text); assert.match(r.text, /no measurable progress/);
  assert.ok(ev.some((e) => e.kind === "nudge" && /stagnation/.test(e.detail)));
  assert.ok(seen.some((m) => m.some((x) => x.role === "user" && /nothing measurable has improved \(so far: 0 files edited, 2 new program outputs seen, 1 background program started; no test or check has been run\)/.test(x.content ?? ""))));
  assert.ok(ev.filter((e) => e.kind === "tool" || e.kind === "call").length < 60 && q.length > 0, "stopped well before the script ran out");
});
