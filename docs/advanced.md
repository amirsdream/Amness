# Advanced: see and pause everything the agent does

The Advanced view shows every part of a session as boxes you can step through: your messages, hooks, context, model calls, tools, guards and the finish gate. You can also pause the run at a box and change what happens next.

In this page you will learn:

- how to open the Advanced view and move through a session, forward and back
- what each box shows, with full details
- how to pause the run at a box and change the next step
- how to replay a chat with your current settings, or fork a new chat from any step
- how much is recorded, and how to limit the space it takes

<p align="center"><img src="images/advanced.png" alt="The desktop app with Advanced open beside the chat: the eight boxes and the loop above the chat, the run paused before edit_file with its actions above the message box, and the inspector on the right with the Waiting row and the arguments it is about to use" width="900"></p>

## Open the Advanced view

**What it is.** A view that shows the whole life of a session. It does not show in normal use. You open it when you want to look inside.

**Why you would use it.** To understand why the agent did something: the exact request it sent, what a hook returned, why a guard stepped in, or why a finish was rejected.

**How to use it.**

1. Type the command in the chat (terminal or desktop):

   ```
   /advanced
   ```

   You can also open it from the Inspect menu (`≡ inspect` in the terminal, **Inspect** in the desktop app).

2. To look at an older session of this project, type:

   ```
   /advanced list
   ```

   Pick a session from the list. You can also give the start of a session id: `/advanced 20261115`.

3. To close it, type `/advanced` again (or `/advanced off`). You can also press `q` when the keys are on the inspector (see below). While the run waits at a pause, the view stays open until you continue or stop the run.

The view works in the full-screen terminal, in the inline terminal (as text, without the diagram) and in the desktop app. `/loop` still shows the short list of the last run.

### Where it shows: beside the chat

Advanced does not replace your chat. The chat and the message box stay, so you can keep talking to the agent while you look inside:

- The **loop strip** (the boxes, the dot and the timeline) sits above the chat.
- The **inspector** (the list of frames and their details) takes the place of the side panel on the right. In a terminal narrower than 120 columns, it sits above the message box instead. In a narrow desktop window, it slides in from the right.
- When the run is paused, the **pause band** with its actions sits just above the message box.

To see more at once, press `z` to *zoom*: the same pieces fill the whole screen or window. Press `z` or `Esc` to go back to the chat. In the desktop app, the `⤢` button does the same.

**Where your keys go.** The message box keeps your keys, so typing works as usual. Press `Ctrl+X` to move the keys to the inspector: then the arrow keys and the other keys in the table below work there. Press `Esc` (or `Ctrl+X` again) to give the keys back to the message box. In the desktop app, clicking in the inspector also moves the keys there.

## Move through a session

The top of the view is a diagram of the agent loop: eight boxes in one row, joined by arrows. It has these boxes:

| Box | What it shows |
|---|---|
| **You** | Your message, and anything you changed while the run was paused |
| **Hooks** | Your hook commands: what each one got as input, what it printed, how long it took and what it decided |
| **Context** | What is sent to the model: trimming, compaction, handoffs, changes to the tool list, prompt-cache breaks |
| **Model** | The exact request (system prompt, messages, tools), the thinking, the reply and the tokens it used |
| **Tools** | Each tool call: the arguments, the permission rule, your approval, the result the model saw, and the diff of an edit |
| **Guards** | The harness stepping in: loop and stagnation guards, nudges, the budget, repaired calls, the model ladder |
| **Finish** | The finish gate: the claims ledger, checks, the `verify` command, the reviewer, `Stop` hooks |
| **Answer** | The result, or why the run stopped |

A *frame* is one thing that happened, for example one tool call or one model reply. The box of the current frame lights up.

Under the boxes there is a rail with a dot. The dot moves to the current box as the run goes on. It passes through every box the run visited, even when frames come quickly. The arrows of the last move light up:

- A move forward (for example **Model** to **Tools**) lights the arrows and the rail between the two boxes.
- The curved line back to **Model** is the loop: the next step. In a normal step it starts at **Tools**, because the run goes from the tools straight to the next model call. It starts at **Guards** only when a guard stepped in during that step (a nudge, a loop guard, a repaired call). It lights up when the run goes back to **Model**, and the dot travels along it.

In the terminal the dot is `●`, and the loop is the line `╰─◀───╯ ↺ next step` under the boxes. The inline terminal (without full screen) shows the arrows and the loop, but the dot does not move.

Under the diagram is a **timeline** of the whole session. Each chat is one part of it. Colours mark what went wrong: yellow for a warning (a guard, a rejected finish), red for an error (a failed call, a denied action). Click the timeline to jump there.

The inspector has two parts: the list of frames, and the **details** of the current frame.

**Keys in the inspector** (press `Ctrl+X` first, or zoom with `z`):

| Key | What it does |
|---|---|
| `←` `→` | One frame back or forward (`→` after the newest frame goes back to following, or to the **Waiting** row) |
| `[` `]` | One step back or forward (a step is one model call and its tools) |
| `PgUp` `PgDn` | The previous or next chat |
| `Home` `End` | The first frame, or the newest one (and follow new frames again) |
| `Tab` `Shift+Tab` | Choose a box |
| `Enter` | Jump to the next time the chosen box ran |
| `f` | Show only the chosen box (press again to show all) |
| `Space` | Play: move forward one frame at a time |
| `↑` `↓` | Scroll the details (`Shift` for 10 lines) |
| `r` | Replay this chat with the harness as it is set now (see below) |
| `F` | Fork: a new chat from exactly what the model saw at this step (see below) |
| `o` | Open another session |
| `z` | Zoom: the view fills the screen (press again to go back) |
| `Esc` | Leave the zoom, or give the keys back to the message box |
| `q` | Close the view |

With the mouse, you can click a box, a frame or the timeline, and scroll the details with the wheel. The desktop app has the same keys, plus buttons for each move.

**Example.** A run ended with "finish rejected". Open `/advanced`, press `Ctrl+X`, choose the **Finish** box with `Tab`, and press `Enter`. The details show the rejection and its reason, for example "the record does not support your summary: no test command ran". Press `[` to go back one step and see what the model did just before.

**Limits and common problems.**

- While a run is going, the view follows the newest frame. When you step back, it stops following. Press `End` to follow again.
- Frames of a subagent show in the list with its name ("explore: Call read_file").
- A session recorded before this feature (or without full recording) has no exact requests, thinking or diffs. The details then say "not recorded".

## Pause the run and change the next step

**What it is.** A *pause* on a box stops the run before that box does its work. While it waits, you can look at what is about to happen and change it.

**Why you would use it.** To test an idea without editing code: give the model a hint, fix a wrong argument, change what a tool returned, or switch a guard off and see what the model does then.

You can put a pause on three boxes. It works like a debugger: a pause stops the run *before* each call, and `n` (**Step**) goes to the very next point.

| Box | Where a pause stops the run | Where `n` (Step) also stops |
|---|---|---|
| **Model** | Before each model call | After the model's reply |
| **Tools** | Before each tool call runs | After the tool ran |
| **Finish** | When the model calls `finish` | |

**How to use it.**

1. Open `/advanced` and press `Ctrl+X` to move the keys to the inspector.
2. Choose a box with `Tab`, then press `b`. Press `b` again to pause only **once**, and a third time to remove the pause. In the desktop app, click the small `⏸` button on the box.
3. Press `.` to pause at the next point, whatever box it is in. Press `u` to choose whether pauses also stop subagents (on by default).
4. Press `Esc` to give the keys back to the message box, and send your message. The view stays open beside the chat.
5. When the run reaches the box, it stops. The view opens if it was closed, the box turns yellow, and the **Waiting** row at the end of the list is selected. Its details show what is about to happen, with your changes in: the next request, the reply, the call's arguments, the result, or the finish summary.
6. Change what you want, then press `c` (or `Enter`) to continue to the next pause you set, or `n` to stop at the very next point.

While the run is paused and the message box is **empty**, the action keys work straight from the message box: `c`, `n`, `e` and the others in the table below, and `Enter` continues. When you have typed something, the keys type as usual (the band then says "clear the input to use the keys"). A message you send while paused waits until the run goes on, like any message you send during a run.

The pause band above the message box shows only the actions that work at this point. The terminal and the desktop app show the same list. In the desktop app each action is a button with its key on it.

| Key | Action | Where |
|---|---|---|
| `c` | **Continue** to the next pause you set | Everywhere |
| `n` | **Step**: go on and stop at the very next point | Everywhere |
| `e` | Edit: **Add note**, **Edit reply**, **Edit arguments**, **Edit result** or **Reject…** | Everywhere |
| `s` | **Skip** the call (the model is told it was skipped) | Before a tool call |
| `d` | **Deny…** the call, with a reason the model reads | Before a tool call |
| `a` | **Accept** the finish now, without the checks | At a finish |
| `p` | **More…**: the step limit, a guard on or off, the tools for this model call, or the tool calls of a reply | Everywhere |
| `x` | **Discard** your changes at this pause | When you changed something |
| `Ctrl+C` | **Stop run** | Everywhere |

**What `e` changes, by where the run stopped:**

| Where | `e` changes |
|---|---|
| Before a model call | A note added before the call (the model reads it as a message from you) |
| After a model reply | The reply text |
| Before a tool call | The arguments (as JSON) |
| After a tool call | The result the model will see |
| At a finish | A reason to reject it (the model must fix it and finish again) |

In the terminal, longer text (arguments, a reply, a result) opens in an editor inside Amness: `Enter` adds a line, `Ctrl+S` saves, `Esc` cancels. A note or a reason opens in a one-line box. In the desktop app, an editor window opens: `⌘+Enter` (`Ctrl+Enter`) saves. Your changes show in the band ("your changes: arguments edited") and in the **Waiting** row's details before you continue.

<p align="center"><img src="images/advanced-terminal.png" alt="The full-screen terminal with Advanced open beside the chat: the boxes with the dot on Tools above the chat, the run paused before sh with the arguments edited to npm test, the actions above the message box, and the inspector on the right with the Waiting row" width="900"></p>

**Example.** The agent is about to run `npm test -- --watch`, which never ends. Put a pause on **Tools**. When the run stops before the `sh` call, press `e`, change the arguments to `{"cmd": "npm test"}` and press `Ctrl+S`. Press `c`. The command runs without `--watch`, and the frame list shows "You changed: edited the arguments".

**Limits and common problems.**

- Safety stays on. Changed arguments go through the same permission rules, hooks and approvals as the model's own. A change that does not match the tool's schema is refused with the reason.
- While the run waits, `/advanced`, `q` and the `✕` button do not close the view, and you cannot open another session or a replay in it. Continue (`c`) or stop the run (`Ctrl+C`, or **Stop run**) first.
- While the run waits, `Esc` in the message box does not stop the run, as it does during a normal run. This way a stray `Esc` cannot end a run you paused on purpose. Use `Ctrl+C` to stop it.
- You can still move back through the frames while the run waits. Press `End`, or `→` after the newest frame, to come back to the **Waiting** row.
- A guard you switch off stays off for the rest of the session's agent, until the agent is rebuilt (for example by `/model` or a settings change).
- Subagents pause too. The view says which one ("subagent explore: before read_file runs"). Several subagents run at the same time, so their pauses wait in line: you answer one, then the next appears.
- Pauses work in the terminal and the desktop app. `amness run`, `amness acp` and `amness serve` never pause.
- Every change is written to the trace as an `override` event, so you can see later what you changed.
- Status: **tested** with automated tests in both front ends and with checks in the real desktop window, using scripted models. The pause points in the harness were tried once on a real task before this version of the view (`gpt-6-luna`, a one-file bug fix, 7 model calls, about $0.0004). The new view has **not been tried on a real model yet**.

## Replay a chat with your current settings

**What it is.** Press `r` on any frame of a chat. Amness feeds that chat's recorded model replies and tool results back through the harness as it is set now: your guards, step limit and other `/harness` settings. No model is called and nothing runs.

**Why you would use it.** To see what a settings change would do on a real session, for free. For example, switch a guard off with `/harness off loop`, then replay the chat where it stepped in.

**How to use it.**

1. Open `/advanced` and move to a frame of the chat.
2. Press `r` (in the desktop app, **Replay chat**).
3. The view opens on the replay. Its first frame, **Replay report**, lists what the current harness did differently, for example `- recorded only: loop · cycle of 2 calls` (it happened then, not now) or `+ replay only: nudge` (it would happen now). The title says "same as recorded" when nothing changed.

**Limits and common problems.**

- A replay needs the recorded run of the chat. Chats saved without recording (an unsaved session, before full recording was on) cannot be replayed.
- After the first difference, the model would have seen something else, so its recorded replies no longer fit. Later lines are only an indication.
- The replay runs the bare loop with your guard settings. Checks that need the project (the `verify` command, the reviewer, the claims ledger) are not repeated, and their lines are left out of the comparison.

## Fork a new chat from any step

**What it is.** Press `F` on a frame. Amness starts a new chat whose conversation is exactly what the model saw in the nearest recorded request at or before that frame: the system prompt, every message and tool result.

**Why you would use it.** To try another path from the middle of a run: a different instruction, another model (`/model`), or other settings, without starting from the beginning.

**How to use it.**

1. Open `/advanced` and move to the step you want to start from.
2. Press `F` (in the desktop app, **Fork here**). The view closes and a new chat opens, named "Fork of … at step N".
3. Type a message to go on, for example `continue`, or a new instruction.

**Limits and common problems.**

- Your files are **not** put back. The fork starts from the conversation of that step, but the files are as they are now. Use `/undo` or git first if the model should see the files as they were.
- It needs a recorded request, so full recording must have been on at that step. The view says so when it was not.
- You cannot fork while a run is going. Stop it or wait for the end.

## Choose how much is recorded

Each session writes a trace file: `.amness/traces/<session id>.jsonl` in your project. The Advanced view reads it.

**Full recording** adds what the details need: each model request (the system prompt and tool list are written once, and each request stores only what changed since the one before), the thinking text, the diff and old content of every edit, and every hook run in full.

- Full recording is **always on while the Advanced view is open**, and while a pause is set.
- To record everything even when the view is closed, turn on **Full recording** in `/settings` (group *Advanced*), or type:

  ```
  /set fullTrace on
  ```

Traces of a project are kept under a **size limit**: 200 MB by default. When a new session starts and the folder is over the limit, Amness removes the oldest traces first. It never removes the session you are in. To change the limit, use **Trace storage limit** in `/settings`, or type:

```
/set traceLimitMb 500
```

`0` means no limit.

**Limits and common problems.**

- With full recording, a trace is larger. **Measured** on 84 recorded sessions of this project (696 model requests), replayed offline with and without full recording: 11.1 MB normal, 18.1 MB full, so **1.6 times larger**, about 10 KB more per request. Without the deduplication, the requests alone would take 21.1 MB instead of 8.3 MB. Thinking and diffs were not in this measurement (a replay cannot make them), so a session with a thinking model will be larger. Run it on your own traces: `node scripts/trace-size.ts .amness/traces/*.jsonl`.
- Secrets are masked in the trace, as before (API keys, tokens, private keys).
- Long texts are cut in the trace (for example a request message at 60,000 characters). The details then say "… more".

## For library users

The pause points are part of the harness. Pass `pause` to `createHarness` or `createCodeAgent`. It is called at each point with a `PausePoint` (`model`, `reply`, `tool`, `result` or `finish`). Return `undefined` to go on, or a `PauseEdit` with your changes. Each change is reported as an `override` event.

```ts
const agent = createCodeAgent({
  model, cwd: process.cwd(),
  pause: (p) => (p.at === "tool" && p.name === "sh" && /--watch/.test(String(p.args.cmd)) ? { args: { ...p.args, cmd: String(p.args.cmd).replace(" --watch", "") } } : undefined),
});
```

The trace helpers are exported too: `readTraceLines(file)`, `readRequests(lines)` (rebuilds each request exactly) and `pruneTraces(dir, maxBytes, keep)`.

## Next steps

- [Using the chat](usage.md): all slash commands and keys
- [Features in depth](features.md): hooks, guards, tracing and replay
- [The agent loop](agent-loop.md): what each guard does and why
- [Use it as a library](library.md): build your own harness
