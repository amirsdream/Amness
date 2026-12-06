# Getting started

This walkthrough takes you from installation through a full first session: asking a question about your codebase, reviewing and undoing a file edit, enforcing a test gate, and saving a memory note.

**Prerequisites:** Node.js 22.18+, `git`, and a terminal.

## 1. Install Amness

Install globally from npm to get both `amness` (terminal) and `amness-desktop` (desktop window):

```bash
npm install -g amness
```

Npm also installs `@anthropic-ai/sdk` as an optional dependency for Claude support. If that optional install fails in your environment and you later see `"Claude support needs the SDK"`, install it explicitly with `npm install -g @anthropic-ai/sdk`.

Check that everything is wired up:

```bash
amness --version
```

You can also run Amness without installing it globally via `npx amness`, or update later with `npm install -g amness@latest`.

**Running from source:** If you want unreleased changes on `main` or plan to contribute:

```bash
git clone https://github.com/amirsdream/Amness.git && cd Amness && npm install
npm link
```

`npm link` points the global `amness` binary at your clone, so `git pull` keeps it up to date.

> **Platform note:** Amness is built and tested primarily on macOS and Linux. The test suite runs on Windows too, though Windows does not have an OS sandbox for shell commands yet.

## 2. Configure a provider or local model

Pick whichever setup fits you:

- **Interactive setup (easiest):** Do nothing yet—just run `amness`. On first launch, it asks you to pick a provider and paste your API key (hidden as you type). Keys go into your OS keychain (macOS Keychain, Linux keyring, or Windows DPAPI). See [Safety and privacy](safety.md) for headless Linux fallback details.
- **Environment variable:** Export the key in your shell before starting:
  ```bash
  export ANTHROPIC_API_KEY=sk-ant-...
  # or for OpenAI (the default provider):
  export OPENAI_API_KEY=sk-...
  ```
  If you only set an Anthropic key, run `/provider` inside the chat and switch to Claude.
- **Local model (no API key):** Pull any tool-capable model in Ollama:
  ```bash
  ollama pull qwen2.5-coder:7b
  ```
  Then launch `amness`, run `/provider`, and select **Ollama (local)**. Small local models vary a lot at tool calling—see [Providers and models](providers.md) and `amness doctor` to test what your model handles reliably.

## 3. Launch in a git repository

Change into a project directory and start the chat:

```bash
cd ~/your-project
amness
```

You'll land in the full-screen interface: header bar, conversation transcript, right-hand status sidebar, and input box.

![The full-screen chat](images/chat.png)

Amness starts in `default` permission mode, meaning it asks for your approval before editing files or running non-trivial shell commands.

## 4. Ask a question about your code

Use `@` to autocomplete and attach files directly to your prompt:

```text
❯ what does @package.json say about how to run the tests?
```

The agent reads the relevant files and answers. Consecutive reads and searches collapse into a single summary line (like `Explored · 2 files read`) that you can click to expand. Nothing on disk changes.

## 5. Ask for a small change

Now ask the agent to edit something:

```text
❯ add a short "Contributing" section to the README
```

Watch the status line and sidebar as it inspects the repo and prepares the edit.

## 6. Review and approve the diff

Before writing anything, Amness pauses with a diff preview—green for additions, red for removals:

![An edit waiting for approval, with the diff](images/approval.png)

From the prompt, you can:
- Choose **Yes** to apply just this edit.
- Choose **No, and tell Amness what to do instead** (or press `Esc`) to reject it and steer the agent another way.
- Choose **Yes, and accept all edits this session** if you're comfortable letting the rest of the task edit without pausing.

Shell commands work the same way: safe read-only commands (`ls`, `git status`, `grep`, etc.) run automatically, while commands that might mutate state ask first.

## 7. Undo a turn

Changed your mind? `/undo` rolls back the entire turn—both the conversation history and the modified files:

```text
❯ /undo
```

You'll see a confirmation like `rewound the conversation to before turn 2 · restored 1 file(s)`. You can also run `/diff` to inspect all session changes first, or `/rewind` to jump back to any earlier turn.

Amness snapshots the working tree before running mutating shell commands, so `/undo` reverts shell side effects too. If a command did something irreversible (like pushing to a remote or touching files outside the repo), Amness tells you.

## 8. Require proof before finishing

Without an external check, any model can claim "all fixed" when tests are still red. Set a `verify` command so Amness blocks `finish` until that command exits `0`.

Amness auto-detects common test commands (`npm test`, `cargo test`, `go test ./...`, `pytest -q`)—check `/status` to see if one is already set, or set it manually:

```text
❯ /verify npm test
```

You'll see `verify gate → npm test`. Now ask for a real fix:

```text
❯ the date parser fails on leap days, fix it
```

When the model calls `finish`, Amness runs `npm test`. If it fails, you'll see `"finish rejected by verification"`, the failure output goes straight back to the model, and the loop continues until the tests actually pass.

For scripts and CI, pass `--verify` to `amness run`:

```bash
amness run --verify "npm test" "fix the failing test"
```

If you want faster feedback *between* steps, `/check <cmd>` (for example `/check npm run typecheck`) runs after every edit and only speaks up when something breaks. See [Headless and CI](headless.md).

## 9. Save a project memory

Prefix any line with `#` to store a durable note for future sessions:

```text
❯ # run tests with npm test, never with npx jest
```

Notes are saved as plain Markdown files under `.amness/memory/` in your project. Run `/memory` to browse, search, or prune them.

## 10. Inspect what happened under the hood

When a task gets bigger, a few built-in views help you see what the agent is doing:

- **Subagents:** Broad searches can be delegated to read-only explorer subagents. You'll see a live card while they run, collapsing into a report and token total once done.

  ![A subagent card while it runs](images/subagent-running.png)

  ![The same card when it has finished, with its report and its cost](images/subagent-done.png)

- **Turn breakdown (`/loop`):** Shows every model turn, tool calls, timings, and any guards that fired.

  ![The /loop view](images/loop.png)

- **Full debugger (`/advanced`):** Opens the live 8-stage pipeline inspector with raw requests, diffs, and debugger breakpoints. See [Advanced mode](advanced.md).
- **Context & spend (`/tokens`):** Breaks down context window usage and estimated session cost.

Type `/exit` (or press `Ctrl+C` twice) when you're done. Your chat is saved automatically—run `amness -c` next time to pick up right where you left off.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Prompted for a key on startup, or `no API key` error | No API key configured for the selected provider | Export `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, run `/provider` / `/connect`, or switch to Ollama for local models. |
| `check your key with /provider` | Provider returned HTTP 401 or 403 | Run `/provider` or `/connect` and re-enter a valid key. |
| `rate limited by the provider: waiting 12s, then retrying` | Hit provider RPM/TPM limits | Amness backs off and retries automatically. If it happens often, lower `"maxConcurrent"` in `~/.amness/config.json`. Quota/billing errors are not retried. |
| `token budget exhausted` | Hit the per-turn token cap (300k default) | Read the final summary Amness generated, send a follow-up to continue, narrow the question, or raise the cap with `/budget 500k`. |
| `denied: ...` | Blocked by a permission rule, safety floor, or missing `--yes` in headless mode | Run `/policy` to inspect why. Add a rule like `/permissions allow sh(npm test*)`, or pass `--yes` to `amness run` in a trusted environment. |
| `finish rejected by verification` | Your `verify` command exited non-zero | Working as intended—let the agent fix the failure, or double-check the command with `/verify`. |
| `interrupted. Your progress is kept` | You pressed `Esc` or `Ctrl+C` | Send a new message to resume from the saved checkpoint. |

## Next steps

- [Using the chat](usage.md) — every shortcut, mode, and slash command
- [Advanced mode](advanced.md) — step through requests, set breakpoints, replay, and fork
- [Providers and models](providers.md) — OpenAI, Claude, local servers, and per-role models
- [Headless and CI](headless.md) — non-interactive runs, exit codes, and Docker
- [Safety and privacy](safety.md) — permission rules, sandboxing, and taint checks
- [Budgets and subagents](budgets.md) — keeping long runs bounded and predictable
- [Features in depth](features.md) — worktrees, PR helpers, hooks, skills, and more
