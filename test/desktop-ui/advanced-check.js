// Runs inside the desktop window (test/desktop-ui/run.ts advanced-check.js): the Advanced view opens over the chat with the eight boxes in one row; a pause set
// with a box's pause button stops the run before the tool call; the waiting row is selected and its details are the pending arguments; the pause band shows
// the shared actions (the terminal's keys); the view cannot be closed while paused; one Continue lets the run finish; replay and fork still work; Esc closes it.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const until = async (f, ms = 10000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) return false; await sleep(40); } return true; };
  const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  const r = {};
  try {
    await until(() => $("#projectName").textContent !== "…");
    await run("/mode yolo"); await sleep(200);
    await run("/advanced");
    r.opens = await until(() => !$("#advancedRoot").classList.contains("hidden") && $$(".adv-box").length === 8);
    r.boxNames = $$(".adv-box .l").map((x) => x.textContent).join(" ") === "You Hooks Context Model Tools Guards Finish Answer";
    const tools = () => $$(".adv-box")[4];
    click(tools().querySelector(".adv-pause"));
    r.pauseSet = await until(() => !!tools().querySelector(".adv-pause.on"));
    await run("fix paginate");
    r.pausedBeforeCall = await until(() => !!$(".adv-paused") && /before read_file runs/.test($(".adv-paused").textContent));
    r.waitingRowSelected = !!$(".adv-item.waiting.on");
    r.pendingArgsShown = /src\/paginate\.ts/.test($(".adv-detail").textContent) && /read_file arguments/.test($(".adv-detail").textContent);
    r.boxMarkedWaiting = tools().classList.contains("paused");
    const labels = $$(".adv-actions button").map((b) => b.textContent.replace(/^\S+\s/, "")).join(",");
    r.actionsForATool = labels === "Continue,Step,Edit arguments,Skip,Deny…,More…,Stop run";
    r.closeDisabledWhilePaused = $(".adv-top button.icon").disabled;
    key("Escape"); await sleep(250); r.escKeepsItOpen = !$("#advancedRoot").classList.contains("hidden");
    key("ArrowLeft"); r.stepsBack = await until(() => !$(".adv-item.waiting.on") && !!$(".adv-item.on"));
    key("End"); r.endReturnsToWaiting = await until(() => !!$(".adv-item.waiting.on"));
    click(tools().querySelector(".adv-pause")); await sleep(150); click(tools().querySelector(".adv-pause")); await sleep(150);   // always → once → off
    r.pauseCleared = !tools().querySelector(".adv-pause.on");
    key("c");
    r.goesOn = await until(() => !$(".adv-paused"));
    r.runEnds = await until(() => $$(".adv-item .tt").some((x) => x.textContent === "Finished" || x.textContent === "Usage") && !$(".adv-paused"), 15000);
    $$(".adv-item")[1]?.click(); await sleep(150);
    r.detailShows = $$(".adv-sec").length >= 1;
    const btn = (t) => [...$$(".adv button")].find((b) => b.textContent === t);
    click(btn("Subagents")); r.subagentSwitch = await until(() => !btn("Subagents").classList.contains("on"));
    await until(() => !document.querySelector(".app.running"), 15000); await sleep(400);
    click(btn("Replay"));
    r.replayOpens = await until(() => /replay of chat 1/.test($(".adv-top").textContent) && $$(".adv-item .tt")[0]?.textContent === "Replay report");
    await run("/advanced"); await until(() => !/replay of chat/.test($(".adv-top").textContent));
    click([...$$(".adv-item")].find((b) => /Request/.test(b.textContent) && /step 2/.test(b.textContent))); await sleep(200);
    click(btn("Fork"));
    r.forkOpensNewChat = await until(() => $("#advancedRoot").classList.contains("hidden") && /Fork of/.test(document.body.textContent));
    await run("/advanced"); await until(() => !$("#advancedRoot").classList.contains("hidden"));
    key("Escape");
    r.escCloses = await until(() => $("#advancedRoot").classList.contains("hidden"));
  } catch (e) { r.error = String((e && e.stack) || e); }
  return r;
})();
