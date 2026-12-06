# Advanced mode: inspect and pause every step

Advanced mode opens a live debugger for the agent loop. It lays out the entire session as an eight-stage pipeline you can scrub through frame by frame—your messages, hooks, context changes, raw model requests, tool calls, guards, and the finish gate—and lets you set breakpoints to pause the run and modify what happens next.

<p align="center"><img src="images/advanced.png" alt="The desktop app with Advanced open beside the chat: the eight boxes and the loop above the chat, the run paused before edit_file with its actions above the message box, and the inspector on the right with the Waiting row and the arguments it is about to use" width="900"></p>

## Opening Advanced mode

Advanced mode stays hidden during normal use. Open it anytime you want to see why the agent made a decision, inspect the exact JSON sent to the model, check what a hook returned, or trace why a finish was rejected:

```text
/advanced
```

You can also toggle it from the **Inspect** menu (`≡ inspect` in the terminal, **Inspect** in the desktop top bar).

- **Browse past sessions:** Run `/advanced list` to open any saved trace from the current project, or pass a session ID prefix directly (`/advanced 20261115`).
- **Close it:** Run `/advanced` (or `/advanced off`), or press `q` while the inspector has focus. If the run is currently paused at a breakpoint, the view stays open until you continue or stop the run.

Advanced mode works in the full-screen terminal, the desktop app, and the inline terminal (rendered as text without the diagram). If you only want a quick turn summary, `/loop` is still there.

### Side-by-side layout

Advanced mode opens **beside** your chat rather than replacing it, so you can keep conversing while you inspect:

- **Pipeline strip (top):** The eight stages, the live progress marker, and the session timeline sit above the chat.
- **Inspector (right):** The frame list and full payload details replace the normal sidebar. On terminals narrower than 120 columns, the inspector moves above the input box; on narrow desktop windows, it slides in as a drawer.
- **Pause bar (above input):** Appears automatically whenever a breakpoint stops the run, showing the available actions right above the message box.

Press `z` (or click `⤢` on desktop) to zoom Advanced mode to full screen. Press `z` or `Esc` to return to split view.

**Keyboard focus:** Your input box keeps keyboard focus by default so normal typing never breaks. Press `Ctrl+X` to switch focus to the inspector (or click inside the inspector on desktop), and press `Esc` or `Ctrl+X` again to return focus to the input box.

## Navigating a session

The pipeline strip models the loop as eight stages in execution order:

| Stage | What it captures |
|---|---|
| **You** | Your prompts, mid-run steering messages, and any live overrides you made while paused |
| **Hooks** | Shell and plugin hooks: inputs, stdout/stderr, duration, and whether they blocked or added context |
| **Context** | Trimming, compaction, handoff rollovers, tool-list changes, and prompt-cache breaks |
| **Model** | Full request payload (system prompt, messages, tools), thinking text, raw reply, and token usage |
| **Tools** | Tool invocations, arguments, policy/permission decisions, approval answers, results, and edit diffs |
| **Guards** | Harness interventions: loop/cycle blocks, stagnation nudges, budget warnings, argument repairs, and recovery-ladder switches |
| **Finish** | The finish gate: claims ledger checks, `verify` runs, independent reviewer verdicts, and `Stop` hooks |
| **Answer** | Final response or stop reason |

Each event is a **frame** (one model request, one tool call, one edit diff, etc.). As the run executes, the active stage lights up and a dot moves along the rail beneath the boxes:

- Forward transitions (like **Model → Tools**) highlight the rail and arrows between those stages.
- Looping back for the next turn lights up the curved return arc to **Model**—originating from **Tools** on a clean turn, or from **Guards** whenever a guard stepped in. (In the terminal, this renders as `●` and `╰─◀───╯ ↺ next step`; inline mode renders the arrows without animation.)

Below the diagram sits the **session timeline**, segmented by chat turn. Warnings (guards, rejected finishes) appear in yellow; errors (failed or denied tool calls) appear in red. Click anywhere on the timeline to jump straight there.

### Inspector shortcuts

Focus the inspector with `Ctrl+X` (or zoom with `z`):

| Key | Action |
|---|---|
| `←` `→` | Previous / next frame (`→` past the newest frame resumes live follow, or jumps to the **Waiting** row) |
| `[` `]` | Previous / next loop step (one model call + its tool batch) |
| `PgUp` `PgDn` | Previous / next chat turn |
| `Home` `End` | First frame / newest frame (re-enables live follow) |
| `Tab` `Shift+Tab` | Highlight a stage in the pipeline strip |
| `Enter` | Jump to the next frame for the highlighted stage |
| `f` | Filter the frame list to the highlighted stage (press again to clear) |
| `Space` | Play / pause stepping forward through frames |
| `↑` `↓` | Scroll the detail pane (`Shift` scrolls 10 lines) |
| `r` | Replay the current chat offline against your current harness settings |
| `F` | Fork a new chat from the exact context the model saw at this step |
| `o` | Open another saved session |
| `z` | Toggle full-screen zoom |
| `Esc` | Exit zoom, or return keyboard focus to the input box |
| `q` | Close Advanced mode |

Mouse clicks work on stages, frames, and the timeline, and scroll wheel scrolls the detail pane. Desktop provides matching buttons for every action.

**Example:** Suppose a run hits `"finish rejected"`. Open `/advanced`, press `Ctrl+X`, `Tab` to **Finish**, and hit `Enter` to jump straight to the rejection and read the exact reason (e.g., *"the record does not support your summary: no test command ran"*). Hit `[` to step back one turn and see what the model actually ran.

**Good to know:**
- Live follow pauses as soon as you step backward; press `End` to snap back to live updates.
- Subagent events appear inline prefixed with the subagent's name (for example `explore: Call read_file`).
- Older traces recorded without full tracing won't include exact requests, thinking text, or diffs—the detail pane notes `"not recorded"`.

## Breakpoints: pause and edit mid-run

You can set breakpoints on three stages to inspect and rewrite what is about to happen before the harness executes it—handy for testing a prompt hint, fixing a bad shell flag, editing a tool result, or toggling a guard without restarting or changing code.

Breakpoints work like a source debugger: a stage breakpoint stops **before** the call runs, and `n` (**Step**) stops at the very next pause point, including **after** a reply or tool execution.

| Stage | Breakpoint stops at | `n` (Step) also stops at |
|---|---|---|
| **Model** | Before each model request | After the model's reply |
| **Tools** | Before each tool call executes | After the tool returns (before the model sees the result) |
| **Finish** | When the model calls `finish` | — |

### How to use breakpoints

1. Open `/advanced` and press `Ctrl+X` to focus the inspector.
2. `Tab` to **Model**, **Tools**, or **Finish**, then press `b` to cycle the breakpoint: **every time → once → off**. (On desktop, click the `⏸` button on the stage.)
   - Press `.` to break at the very next pause point on any stage.
   - Press `u` to toggle whether breakpoints also pause subagents (on by default).
3. Press `Esc` to return to the input box and send your prompt.
4. When the loop hits a breakpoint, the stage turns yellow, the view opens automatically if it was closed, and the **Waiting** row at the bottom of the frame list previews what is about to happen—updated live as you make edits.
5. Apply any changes, then press `c` (or `Enter`) to continue to the next breakpoint, or `n` to step to the very next point.

While paused, if the input box is **empty**, all pause-bar keys work directly without needing `Ctrl+X`, and `Enter` continues. If you start typing a message, keys type normally and your message queues for when the run resumes.

### Actions while paused

The pause bar above the input shows only actions valid at the current stop (identical in terminal and desktop):

| Key | Action | Available at |
|---|---|---|
| `c` | **Continue** until the next breakpoint | Any pause |
| `n` | **Step** to the very next pause point | Any pause |
| `e` | Primary edit: **Add note**, **Edit reply**, **Edit arguments**, **Edit result**, or **Reject…** | Any pause |
| `s` | **Skip** the tool call (tells the model it was skipped) | Before a tool call |
| `d` | **Deny…** the tool call with a reason sent to the model | Before a tool call |
| `a` | **Accept** the finish immediately, bypassing remaining checks | At `finish` |
| `p` | **More…** — change `maxSteps`, toggle any guard on/off, restrict tools for this call (at Model), or edit tool calls JSON (at Reply) | Any pause |
| `x` | **Discard** pending edits at this pause | When modified |
| `Ctrl+C` | **Stop run** | Any pause |

What `e` edits depends on where you're stopped:
- **Before Model:** injects a user note right before the request.
- **After Reply:** edits the assistant's reply text.
- **Before Tool:** edits the JSON arguments passed to the tool.
- **After Tool:** edits the output string before it enters the model's context.
- **At Finish:** rejects the finish with custom feedback so the model keeps working.

In the terminal, short fields (notes, rejection reasons) use a single-line prompt; multi-line fields (JSON args, replies, results) open an in-app editor (`Enter` adds a newline, `Ctrl+S` saves, `Esc` cancels). On desktop, an editor modal opens (`⌘+Enter` / `Ctrl+Enter` saves).

<p align="center"><img src="images/advanced-terminal.png" alt="The full-screen terminal with Advanced open beside the chat: the boxes with the dot on Tools above the chat, the run paused before sh with the arguments edited to npm test, the actions above the message box, and the inspector on the right with the Waiting row" width="900"></p>

**Example:** The agent tries to run `npm test -- --watch`, which would hang. With a breakpoint on **Tools**, press `e` before `sh` executes, change the JSON to `{"cmd": "npm test"}`, save with `Ctrl+S`, and press `c`. The command runs cleanly, and the trace records `You changed: edited the arguments`.

### Caveats & limits

- **Permissions still apply.** Edited tool arguments still go through hooks, schema validation, permission rules, the safety floor, and approval prompts. Invalid arguments are rejected with the validation error.
- **Closing while paused:** `/advanced`, `q`, and `✕` won't close the view while a run is waiting—continue (`c`) or stop (`Ctrl+C`) first. Likewise, pressing `Esc` in the input box won't abort a paused run, so a stray `Esc` doesn't kill your debugging session.
- **Scrubbing while paused:** You can inspect earlier frames freely while paused; press `End` (or `→` past the latest frame) to jump back to the **Waiting** row.
- **Guard toggles:** Switching a guard off via `p` persists for the current agent instance until the agent is rebuilt (e.g., via `/model` or a settings change).
- **Subagents:** Parallel subagents queue their breakpoints one at a time and label which subagent is waiting (`subagent explore: before read_file runs`).
- **Scope:** Breakpoints are interactive-only (terminal and desktop). Headless `amness run`, `amness acp`, and `amness serve` never pause.
- **Audit trail:** Every live intervention is logged in the trace as an `override` event.
- **Maturity:** Covered by automated tests across both front ends and real desktop-window checks using scripted models. The harness pause hooks were exercised once on a live task (`gpt-6-luna`, 7 model calls); the latest side-by-side UI hasn't yet been battle-tested on a full live session.

## Replaying a chat offline

Press `r` (or click **Replay chat** on desktop) on any frame to feed that chat's recorded model replies and tool results back through your *current* harness configuration (guards, `maxSteps`, `/harness` settings)—with zero model calls and zero tool execution.

The replay opens with a **Replay report** frame listing every divergence, such as `- recorded only: loop · cycle of 2 calls` (fired originally, not now) or `+ replay only: nudge` (would fire now). If nothing changed, it reports `"same as recorded"`.

**Limits:**
- Requires a recorded chat run (sessions captured without recording can't be replayed).
- Because the model isn't re-queried, once a replay diverges from the original run, later steps are indicative only—the real model would have reacted differently.
- Replay evaluates the core harness loop and guard settings, not project-side checks (`verify`, reviewer, claims ledger).

## Forking from any step

Press `F` (or click **Fork here** on desktop) on a frame to open a new chat seeded with the exact context the model saw in the nearest recorded request at or before that frame—system prompt, messages, and tool results verbatim. The new chat is titled `Fork of … at step N`, ready for a different instruction, a different `/model`, or tweaked settings.

**Limits:**
- **Files on disk are not reverted.** Forking rewinds conversation state only; use `/undo` or `git` first if you want the workspace to match that earlier point too.
- Requires full recording to have been active at that step, and cannot run while an agent turn is actively executing.

## Trace recording & disk limits

Every session writes a JSONL trace to `.amness/traces/<session-id>.jsonl`.

**Full recording** adds deduplicated model requests (system prompt and tool specs stored once as hashed `blob` entries; each subsequent request records only the message delta), thinking text, edit diffs + prior file contents, and full hook runs:

- Automatically active whenever Advanced mode is open or any breakpoint is set.
- Keep it on permanently via `/settings` (*Advanced → Full recording*) or:
  ```text
  /set fullTrace on
  ```

By default, Amness keeps each project's trace folder under **200 MB**, pruning the oldest trace files when a new session starts (never deleting the active session). Change the cap in `/settings` or with:

```text
/set traceLimitMb 500
```

Set `0` for no limit.

**Measured overhead:** Across 84 recorded sessions of this repo (696 model requests), replayed offline with and without full recording, traces grew from 11.1 MB to 18.1 MB (**1.6×**, ~10 KB per request). Deduplication cut request storage from 21.1 MB down to 8.3 MB. (Offline replay doesn't generate thinking text or diffs, so sessions with heavy reasoning models will be larger. Measure your own traces with `node scripts/trace-size.ts .amness/traces/*.jsonl`.) Secrets are always masked before writing, and very large fields are truncated (e.g., request messages at 60k chars).

## Library API

Pause hooks are built straight into `createHarness` and `createCodeAgent`. Pass a `pause` callback receiving a `PausePoint` (`model`, `reply`, `tool`, `result`, or `finish`) and return `undefined` to continue or a `PauseEdit` to modify execution:

```ts
const agent = createCodeAgent({
  model,
  cwd: process.cwd(),
  pause: (p) =>
    p.at === "tool" && p.name === "sh" && /--watch/.test(String(p.args.cmd))
      ? { args: { ...p.args, cmd: String(p.args.cmd).replace(" --watch", "") } }
      : undefined,
});
```

Trace helpers are exported from `src/index.ts` as well: `readTraceLines(file)`, `readRequests(lines)`, and `pruneTraces(dir, maxBytes, keep)`.

## Next steps

- [Using the chat](usage.md) — slash commands, modes, and shortcuts
- [Features in depth](features.md) — hooks, guards, tracing, and CLI replay
- [The agent loop](agent-loop.md) — what every guard checks and when
- [Use it as a library](library.md) — wiring `createHarness` and `createCodeAgent` in code
