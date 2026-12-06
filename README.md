# Amness

**An open, hackable harness for coding agents.** Bring your own models and API keys—and inspect, modify, or benchmark every piece of the loop: guardrails, budgets, tools, prompts, and evals.

[![CI](https://github.com/amirsdream/Amness/actions/workflows/ci.yml/badge.svg)](https://github.com/amirsdream/Amness/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.18-339933)
![Runtime dependencies](https://img.shields.io/badge/required%20dependencies-0-brightgreen)

<p align="center"><img src="docs/images/chat.png" alt="Amness full-screen interface: cards, diff, sidebar, input panel" width="900"></p>

> **Who is this for?** Developers who want to pop the hood. If you just want a great zero-config coding agent, Claude Code and Codex are hard to beat—use them. Amness is for when you want to pick models per task, read the loop yourself, write your own guardrails in TypeScript, and *measure* whether a harness change actually moves the needle. Newer features here are tested, though not all are proven on real tasks yet; see [Status](#status-what-is-and-is-not-proven).

**Nothing is hidden.** Run `/advanced` to open a live diagram of the entire session—your messages, hooks, context window, raw model requests, tool calls, guards, and the finish gate. Step through any turn forward or back, or drop a breakpoint on a stage to pause the loop and edit the next step before it runs. See [Advanced mode](#advanced-mode-inspect-and-pause-every-step).

## Quick start

Requires **Node 22.18+**, `git`, and either an API key (OpenAI, Anthropic, OpenRouter) or a local model server (Ollama, vLLM, LM Studio, llama.cpp).

```bash
npm install -g amness                 # installs both `amness` and `amness-desktop`
cd ~/your-project && amness           # first launch walks you through picking a provider and key
```

Prefer a native window? Run `amness-desktop` for the exact same agent in a [desktop app](docs/desktop.md). Want to leave it running on a server and reach it from a browser, your phone, or scripts? `amness serve` exposes the web app and an [HTTP API](docs/api.md). [MCP servers](docs/mcp.md)—including Claude Code's `.mcp.json`—work across all three.

You can also try it without installing globally (`npx amness`), or run straight from source ([see below](#run-from-source)).

### API keys

Pass your key once, however fits your setup:

| Method | How | Persisted? |
|---|---|---|
| **Interactive prompt** | Run `amness`, pick a provider, and paste your key (masked). Add more providers anytime with `/connect` and switch with `/provider`. | Yes—stored in your OS keychain (macOS Keychain, Linux keyring, or Windows DPAPI). |
| **Environment variable** | `export ANTHROPIC_API_KEY=sk-ant-...` or `export OPENAI_API_KEY=sk-...` (PowerShell: `$env:OPENAI_API_KEY="sk-..."`) | No. Shell-only, never written to disk; overrides any saved key. |
| **Secret file** (Docker / K8s) | `ANTHROPIC_API_KEY_FILE=/run/secrets/anthropic` (also `OPENAI_API_KEY_FILE`, `TAVILY_API_KEY_FILE`) | No. Read fresh on each run. |
| **Docker** | `docker run -it --rm -v "$PWD":/work -e ANTHROPIC_API_KEY amness` | No. Containers never persist keys. |
| **Library or CI** | Pass `apiKey` in code or expose it as a CI secret. | No. |

Each provider and saved server keeps its own key slot, so you can connect several at once and switch with `/provider` (`/connect` shows what's connected). Local servers need no key unless they enforce auth, in which case you can still attach a token in `/connect`. OpenAI-compatible providers read `OPENAI_API_KEY` (OpenRouter prefers `OPENROUTER_API_KEY`). To remove a saved key, clear it in settings. On headless Linux machines with no keyring, Amness falls back to `~/.amness/config.json` (mode `600`, unencrypted)—use an env var or secret manager there. See [Safety and privacy](docs/safety.md).

Other ways to launch:

```bash
amness "fix the failing test"                                  # start straight with a prompt
amness -c                                                      # resume the last conversation in this directory
amness run --provider ollama --model qwen2.5-coder:7b "list the TODO comments"   # headless run on a local model
amness demo                                                    # scripted tour of the guardrails—no API key required
```

New here? Start with the [getting started guide](docs/getting-started.md). Inside the chat: `/help` lists commands · `Shift+Tab` cycles permission modes · `Ctrl+P` opens the command palette · `@file` attaches a file or image · `!cmd` runs a shell command · `#note` saves a memory.

## Run from source

Use a local clone if you want unreleased changes from `main` or plan to hack on Amness itself:

```bash
git clone https://github.com/amirsdream/Amness.git && cd Amness && npm install
npm link                              # points `amness` at your checkout; `git pull` updates it
```

If you installed from npm, update with `npm install -g amness@latest`. Contributors: see [Development](docs/development.md).

## A quick look

<p align="center"><img src="docs/images/approval.png" alt="An edit waiting for your approval, with the diff" width="780"></p>

This is the screen you'll see most often: before touching a file, Amness shows you the exact diff and waits for your call.

The same agent also ships as a desktop app (`amness-desktop`). Completed turns fold down to a single summary line with clickable changed-file chips, while the side panel tracks the loop, context usage, cost, and diffs.

<p align="center"><img src="docs/images/desktop.png" alt="The Amness desktop app after a fix: the folded turn, the answer and the side panel" width="780"></p>

Tools from [MCP servers](docs/mcp.md)—both your global servers and a repo's `.mcp.json` once you trust it—live alongside built-in tools. `/mcp` shows live connection state.

<p align="center"><img src="docs/images/mcp.png" alt="The /mcp view: two connected servers and one waiting for trust" width="780"></p>

`amness serve` turns Amness into a local or remote service, giving you the same interface in any browser (including mobile) plus an [HTTP API](docs/api.md) for scripts, CI, and other agents.

<p align="center"><img src="docs/images/serve-phone.png" alt="Amness in a phone-sized browser through amness serve" width="300"></p>

More screenshots (subagents, the loop view, themes) are in [Getting started](docs/getting-started.md).

## Advanced mode: inspect and pause every step

Day-to-day chat stays out of your way. When you want X-ray vision, run `/advanced` (or open **Inspect → Advanced**). The session opens as an eight-stage pipeline: **You → Hooks → Context → Model → Tools → Guards → Finish → Answer**. The active stage lights up as the run progresses, a live marker travels between stages, and a loop arc back to **Model** shows each new turn—returning from **Tools** on a normal step, or from **Guards** whenever a guardrail intervenes.

Advanced mode opens alongside the chat instead of replacing it. The pipeline strip sits above the transcript, the frame list and detail inspector replace the side panel, and a paused run surfaces its action bar right above the input box—so you can keep chatting while you inspect. Press `Ctrl+X` to toggle keyboard focus between the input box and the inspector, or `z` to zoom Advanced mode to full screen.

<p align="center"><img src="docs/images/advanced-terminal.png" alt="The full-screen terminal with Advanced open beside the chat: the boxes with the dot on Tools above the chat, the run paused before sh with the arguments edited to npm test, the actions above the message box, and the frames with the Waiting row on the right" width="900"></p>

In this scripted example, a breakpoint on **Tools** paused the run right before `sh` could invoke `npm test -- --watch`. The arguments were edited inline to `npm test`, and pressing `c` resumes execution.

- **Time-travel inspection.** Step frame by frame (`←` `→`), turn by turn (`[` `]`), or chat by chat (`PgUp` `PgDn`), or hit `Space` to play through the trace. Click any stage to jump to the next time it ran. Warnings and errors are color-coded on the timeline.
- **Full payloads, not summaries.** Inspect every exact model request (system prompt, messages, tools), reasoning/thinking text, token counts, tool arguments and outputs, diffs, hook inputs/outputs, and why a guard or finish gate stepped in.
- **Debugger-style breakpoints.** Press `b` (or click `⏸` on desktop) to pause before **Model**, **Tools**, or **Finish**. Use `c` to continue and `n` to single-step to the very next point (including after replies and tool results). While paused, you can inject a note to the model, restrict its tools, change `maxSteps`, toggle a guard on or off, edit replies or tool calls, tweak arguments, skip or deny a call, edit a tool result, or manually accept/reject a finish. Subagents pause too, queued one at a time. Edited arguments still pass through your normal permission checks.
- **Offline replay and forking.** Press `r` to replay a recorded chat against your current harness settings—no model calls, zero cost—and diff what behaves differently. Press `F` to fork a fresh chat from the exact context the model saw at that step.
- **Past sessions.** `/advanced list` opens any saved trace from the current project.

The desktop app mirrors the same layout and shortcuts as clickable buttons:

<p align="center"><img src="docs/images/advanced.png" alt="The desktop app with Advanced open beside the chat: the boxes and the loop above the chat, the run paused before edit_file with its actions above the message box, and the Waiting row and the arguments it is about to use on the right" width="900"></p>

Full trace recording (requests, thinking, diffs, hook runs) turns on automatically whenever Advanced mode is open or a breakpoint is set, or permanently via `/set fullTrace on`. Across 84 real sessions, full recording grew trace size by 1.6×. Project traces auto-prune to stay under 200 MB (`/set traceLimitMb <n>`). See [Advanced mode](docs/advanced.md) for the full guide.

## Examples

### 1. Make your first edit, safely

```bash
cd ~/your-project
amness
```

```
❯ The login form accepts an empty password. Fix it and add a test.
```

The agent reads the relevant files, proposes edits, and pauses with a diff for each change—press `Enter` to apply. Once done, it reports what it touched and what it ran to check.

If you don't like where a turn went, run `/undo`. It reverts both the conversation and the working tree, including changes made by shell commands. Press `Shift+Tab` anytime to cycle permission modes (ask before changes, auto-accept edits, or read-only plan mode). `/mode yolo` skips routine prompts, though a built-in safety floor still blocks disasters like `rm -rf /` or force-pushing `main`.

### 2. Gate completion on a real command

Models love declaring victory without proof. Hand Amness a command that decides:

```bash
amness run --verify "npm test" "the date parser fails on leap days, fix it"
```

Replace `"npm test"` with whatever proves your project works (`pytest -q`, `go test ./...`, `cargo test`, etc.). Whenever the agent tries to call `finish`, Amness runs that command. If it fails, the finish is rejected and the output goes straight back to the model. Amness also cross-checks the agent's summary against its claims ledger—if the summary says "all tests pass" without a passing test run after the final edit, that gets rejected too.

In CI or scripts, you get a clean exit code: `0` means finished and verified, `1` means it didn't pass. Inside interactive chat, `/verify npm test` sets the same gate.

### 3. Cap token spend without losing the answer

```
/budget 200k
```

Sets a per-request token budget. At 50%, 75%, and 90% spent, Amness nudges the model to stop exploring and converge. Right before hitting the cap, it makes one last tool-less call asking for a concise status report—so a big run ends with useful findings instead of a dead `"budget exhausted"` error. The sidebar shows budget usage live. See [Budgets and subagents](docs/budgets.md).

### 4. Run completely local (no API key)

```bash
ollama pull qwen2.5-coder:7b          # any tool-capable local model
amness                                # then run /provider and choose "Ollama (local)"
```

Or run a single headless task directly:

```bash
amness run --provider ollama --model qwen2.5-coder:7b "list the TODO comments in src"
```

Your code never leaves your machine. Smaller local models vary widely in tool-calling reliability, so start with focused tasks and run `amness doctor` to see what jobs a local model can handle. See [Providers and models](docs/providers.md).

### 5. Measure whether a harness change actually helps

Don't guess whether a reviewer, a guard, or a different model is worth the tokens—benchmark it:

```bash
amness eval --builtin hard --variants baseline,full,full+review --trials 3
```

This runs 6 built-in tasks across three harness configurations, 3 trials each, and reports paired task-level stats:

```
variant        pass [95% CI]     pass^3   tok/solved   steps   secs
baseline       89% [67%-100%]    83%      15.2k        8.2     11.4
full           83% [50%-100%]    83%      14.7k        8.1     10.5
full+review    89% [67%-100%]    83%      26.3k        9.9     19.5
reading: with 6 tasks only differences above ~81 points can be detected; "inconclusive" means the data cannot tell.
```

- `pass` is the task-level pass rate with a 95% bootstrap confidence interval.
- `pass^3` is the reliability rate—the odds that all 3 trials pass.
- `tok/solved` counts total tokens (including failed runs) divided by solved tasks, so a cheap setup that fails often doesn't look falsely efficient.
- The bottom line keeps you honest: in this real `gpt-4.1-mini` run, there's no detectable pass-rate gain, while `full+review` burns nearly double the tokens.

You can run the same harness against your own task suite—see [Evaluating the harness](docs/evaluation.md).

### 6. Write custom guardrails as a plugin

Plugins are plain TypeScript files that hook straight into the loop. Save this as `.amness/plugins/house-rules.ts` to block lockfile edits and require a verification note before finishing:

```ts
export default {
  name: "house-rules",
  hooks: {
    // Runs before every tool call
    PreToolUse: ({ tool, args }) =>
      /package-lock\.json$/.test(String((args as any).path)) && tool.endsWith("_file")
        ? { block: "lockfiles are generated: run the package manager instead" }
        : undefined,

    // Runs when the agent tries to finish
    Stop: ({ summary }) =>
      /test|build|lint/i.test(String(summary)) ? undefined : { block: "Say which command you ran to verify this." },
  },
  // Named variant you can benchmark directly with `amness eval`
  variants: { strict: { off: [], verify: true } },
};
```

The next time you open Amness in that repo, it shows what the plugin touches and asks you to approve that exact version. Once approved, any `{ block }` message goes back to the model so it can adjust its plan. Benchmark it against the default with:

```bash
amness eval --plugin .amness/plugins/house-rules.ts --variants full,strict --trials 3
```

More recipes (finish gates, policy as code, custom loop strategies, custom metrics) live in [Plugins](docs/plugins.md) and the [Cookbook](docs/cookbook.md).

### 7. Pause mid-run and steer a tool call

```
❯ /advanced
```

Press `Ctrl+X` to focus the inspector, `Tab` to **Tools**, `b` to set a breakpoint on every tool call, and `Esc` to return to the input box. Then send a task:

```
❯ run the tests and fix what fails
```

Right before the first tool runs, the loop halts and shows `⏸ Paused before sh runs`. Press `e` to edit the arguments (say, stripping `--watch`), `s` to skip the call, or `d` to deny it with a reason. Hit `c` (or `Enter` on an empty input) to resume, or `n` to step to the next point. Every edit is logged on the timeline, and you can press `r` afterward to replay the chat under different harness settings. See [Advanced mode](docs/advanced.md).

## What's in the box

| Area | Capabilities |
|---|---|
| **Self-checking loop** | Compares `finish` summaries against a ledger of real edits, commands, and exit codes. Enforces your `verify` command and an optional independent reviewer. Catches repeated calls, cycles, stalls, and malformed arguments. Budget warnings and a final tool-less report prevent empty-handed stops. |
| **Guardrails you own** | `allow` / `ask` / `deny` rules with a hard safety floor that holds even in `yolo`. Optional OS sandbox (Seatbelt on macOS, Bubblewrap on Linux, or Docker). Secrets masked before reaching the model or traces. Shell commands copying untrusted web/MCP text require approval. `/undo` rolls back shell side effects too. |
| **Prompt-cache & cost control** | Staged compaction that avoids unnecessary cache breaks, line-level file read deduplication (each line sent once while still in context), shared concurrency/rate-limit gate honoring `Retry-After`, subagent budget slices, optional cache-aware routing to cheaper models, and optional OpenAI server-side compaction. |
| **Mix and match models** | Assign different models to roles—`explore`, `compact`, `review`, `cheap`, `advisor`—across providers or saved local servers (`/models explore server:lab`), each with its own key and profile. Qualify models with `amness doctor`. Pair a stronger advisor with a cheaper executor, or configure a recovery ladder that only escalates when trouble accumulates. Local models get JSON/argument repair, text tool-call rescue, and silent-truncation detection. See [Models per job](docs/features.md#models-per-job-and-a-fallback). |
| **Programmable harness** | [Plugins](docs/plugins.md) (in-process hooks across 8 loop events, custom tools, prompt rewrites, policies, finish gates, eval graders, and variants), shell hooks, skills, custom subagents, MCP servers (client and server), custom slash commands, `AGENTS.md`, and a TypeScript library API. |
| **Live lifecycle debugger** | `/advanced`: step through every request, hook, tool call, guard, and finish check; set debugger breakpoints to edit steps live; replay recorded chats offline; or fork a new chat from any step. Works in both terminal and desktop. See [Advanced mode](#advanced-mode-inspect-and-pause-every-step). |
| **Built-in evaluation** | `amness eval` (ablations, SWE-bench-style suites, prompt-injection suite, leak audit), offline trace replay, failure mining into regression tasks, and `amness tune` (bounded settings search gated on held-out tasks). |
| **Multi-surface & parallel** | Run background tasks in isolated worktrees (`/bg <task>` or `amness run --background`), keep chats working in parallel in `amness-desktop` (each with its own provider and automatic git worktree), or use the full-screen/inline TUI, headless CLI, `/review` & `/pr`, cron schedules, GitHub Action, `amness acp` editor server, image inputs, and session branching. |

Supports OpenAI (Responses and Chat Completions), Anthropic Claude, OpenRouter, and any OpenAI-compatible local server. Electron is the only required dependency (for the desktop app); `@anthropic-ai/sdk` is an optional dependency that npm installs automatically when available.

## When Amness fits—and when it doesn't

**Good fit if** you want per-task or per-role model control, CI runs with strict budgets and verification gates, guardrails written as code, statistical comparisons of harness changes, or full visibility into the agent loop.

**Probably not for you if** you want the most polished zero-config experience out of the box, depend on a consumer subscription plan instead of API keys, need a Windows sandbox or VS Code extension today, or don't want to touch agent tooling. Amness is young and maintained by one person.

## Status: what is and is not proven

- **Automated tests:** ~780 automated tests (scripted models, mock HTTP servers, real git repos, and a pseudo-terminal), plus ~130 real-window Electron checks (`npm run test:desktop-ui`, macOS only so far), Linux/Windows CI, and Docker + npm-pack smoke tests.
- **Real-model measurements (small so far):** On [the tasks and models measured to date](docs/evaluation.md#measured-results-so-far), the guards and reviewer showed no statistically detectable pass-rate lift while adding token overhead (most noticeable on stronger models). Newer additions—per-job models, advisor, recovery ladder, `amness doctor`, routing, `tune`, best-of-n, parallel parts, LSP diagnostics, and the approval reviewer—are implemented and unit-tested, **not yet proven to help on real workloads**. [ROADMAP.md](ROADMAP.md) tracks the remaining measurements.
- **Advanced mode:** Covered by automated tests and real desktop-window checks, and exercised once on a live model task. Full recording overhead was measured at 1.6× across 84 real traces.
- **Platforms:** Built and tested primarily on macOS and Linux. Windows runs the test suite, without an OS sandbox.
- Cost numbers are estimates, and small local models vary widely at tool calling.

## Documentation

| Guide | What it covers |
|---|---|
| [Getting started](docs/getting-started.md) | Step-by-step first session, with screenshots |
| [Cookbook](docs/cookbook.md) | 12 practical recipes: CI, best-of-n, budgets, plugins, evals, schedules |
| [Using the chat](docs/usage.md) | Commands, shortcuts, permission modes, `@` mentions, images |
| [Advanced mode](docs/advanced.md) | Pipeline inspector, breakpoints, live edits, offline replay, and forking |
| [The desktop app](docs/desktop.md) | `amness-desktop`: the same agent in a native window |
| [Features in depth](docs/features.md) | Deep reference for every subsystem |
| [Plugins](docs/plugins.md) | Writing custom loop rules, guardrails, tools, and graders |
| [Evaluating the harness](docs/evaluation.md) | `amness eval`, statistics, ablations, and measured results |
| [Bake-off](docs/bench.md) | Comparing Amness, Claude Code, and Codex on the same tasks |
| [Budgets and subagents](docs/budgets.md) | Token caps, rate limits, and why runs exhaust budgets |
| [The agent loop](docs/agent-loop.md) · [Architecture](docs/architecture.md) | How the internals work |
| [Providers & models](docs/providers.md) · [Headless & CI](docs/headless.md) · [Library API](docs/library.md) | Integration guides |
| [Safety and privacy](docs/safety.md) | What leaves your machine, what protects you, and what doesn't |
| [Development](docs/development.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) | Contributing and what's next |

**Safety in short:** Data goes only to the model provider you configure—there is zero telemetry. File tools are confined to your project and enforce read-before-edit. Shell commands are **unsandboxed** unless you turn the sandbox on (`/sandbox workspace`). Web and MCP outputs are treated as untrusted data. Treat repo-level hooks, plugins, skills, and `AGENTS.md` from untrusted checkouts with care: project hooks, plugins, `.mcp.json`, and `allow` rules never load until you approve that exact version.

## Contributing

Issues and pull requests are welcome. Run `npm install && npm test` for the full test suite (~2 minutes), `npm run typecheck` for types, and `python3 test/pty/tui.py` for the real terminal UI tests. See [docs/development.md](docs/development.md).

Licensed [MIT](LICENSE) © 2026 amirhossein jofreh.
