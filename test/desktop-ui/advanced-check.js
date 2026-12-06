// Runs inside the desktop window (test/desktop-ui/run.ts advanced-check.js): Advanced opens beside the chat (the strip above the transcript, the inspector
// in the panel's place, the composer still there) with the eight boxes in one row; a pause set with a box's pause button stops the run before the tool call;
// the waiting row is selected and its details are the pending arguments; the band above the composer shows the shared actions (the terminal's keys); the
// view cannot be closed while paused; z zooms and Esc comes back; c typed into the empty composer continues; replay and fork still work; q closes it.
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
    const shown = (el) => !!el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
    r.besideTheChat = shown($("#transcript")) && shown($("#composer")) && !!$("#advStripRoot .adv-box") && !!$("#advancedRoot .adv-list") && !shown($("#panel"));
    r.inspectorOnTheRight = $("#advancedRoot").getBoundingClientRect().left > $("#composer").getBoundingClientRect().right - 2;
    r.boxNames = $$(".adv-box .l").map((x) => x.textContent).join(" ") === "You Hooks Context Model Tools Guards Finish Answer";
    const tools = () => $$(".adv-box")[4];
    click(tools().querySelector(".adv-pause"));
    r.pauseSet = await until(() => !!tools().querySelector(".adv-pause.on"));
    await run("fix paginate");
    r.pausedBeforeCall = await until(() => !!$(".adv-paused") && /before read_file runs/.test($(".adv-paused").textContent));
    r.bandAboveComposer = !!$("#advBandRoot .adv-paused") && $("#advBandRoot").getBoundingClientRect().bottom <= $("#composer").getBoundingClientRect().top + 1;
    r.waitingRowSelected = !!$(".adv-item.waiting.on");
    r.pendingArgsShown = /src\/paginate\.ts/.test($(".adv-detail").textContent) && /read_file arguments/.test($(".adv-detail").textContent);
    r.boxMarkedWaiting = tools().classList.contains("paused");
    const labels = $$(".adv-actions button").map((b) => b.textContent.replace(/^\S+\s/, "")).join(",");
    r.actionsForATool = labels === "Continue,Step,Edit arguments,Skip,Deny…,More…,Stop run";
    r.closeDisabledWhilePaused = $$(".adv-top button.icon").find((b) => b.textContent === "✕").disabled;
    key("Escape"); await sleep(250); r.escKeepsItOpen = !$("#advancedRoot").classList.contains("hidden");
    key("z"); r.zooms = await until(() => $("#advancedRoot").classList.contains("zoom") && $("#advStripRoot").classList.contains("hidden") && !!$("#advancedRoot .adv-paused"));
    key("Escape"); r.zoomBack = await until(() => !$("#advancedRoot").classList.contains("zoom") && !!$("#advStripRoot .adv-box"));
    key("ArrowLeft"); r.stepsBack = await until(() => !$(".adv-item.waiting.on") && !!$(".adv-item.on"));
    key("End"); r.endReturnsToWaiting = await until(() => !!$(".adv-item.waiting.on"));
    click(tools().querySelector(".adv-pause")); await sleep(150); click(tools().querySelector(".adv-pause")); await sleep(150);   // always → once → off
    r.pauseCleared = !tools().querySelector(".adv-pause.on");
    const inp = $("#input"); inp.value = ""; inp.focus();
    inp.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true, cancelable: true }));
    r.goesOn = await until(() => !$(".adv-paused"));
    r.cNotTyped = inp.value === "";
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
    key("q");
    r.qCloses = await until(() => $("#advancedRoot").classList.contains("hidden") && $("#advStripRoot").classList.contains("hidden"));
  } catch (e) { r.error = String((e && e.stack) || e); }
  return r;
})();
