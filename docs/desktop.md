# The desktop app

`amness-desktop` runs the exact same agent as the terminal CLI—sharing your settings, API keys, conversation history, permissions, plugins, MCP servers, and safety rules—inside a native Electron window.

![The desktop app after a fix: the turn folded to one line, the answer, and the side panel](images/desktop.png)

## Launching it

```bash
npm install -g amness            # installs both `amness` and `amness-desktop`
cd ~/your-project && amness-desktop
```

You can also pass a project path (`amness-desktop ~/code/api`) or run `amness desktop`. Launched from a dock or app menu without arguments, it reopens your last project. If no API key is configured yet, it prompts you on first start and stores the key in the same OS keychain as the CLI.

| Flag | What it does |
|---|---|
| `--browser` | Opens the UI in your default browser instead of an Electron window |
| `--no-window` | Starts only the local backend server and prints its URL |
| `--port <n>` | Binds to a specific port instead of picking a free one |
| `--connect <url> [--token <token>]` | Connects the desktop window to a remote or running `amness serve` instance instead of starting a local agent (see [Amness as a service](api.md)) |

## Inside the window

Because the desktop window drives the CLI's own `App` class under the hood, every command, dialog, and panel feature stays in sync between terminal and desktop.

![An edit waiting for approval in the desktop app, with the diff](images/desktop-approval.png)

### Chatting & steering

- **Full slash-command parity:** Type `/` for autocomplete with argument hints (`/mode p` suggests `plan`), `!cmd` for shell commands, and `#note` to save a memory. Press `Ctrl/⌘ K` to search all commands. Command output renders in terminal colors with a one-click Copy button.
- **Native dialogs for approvals & pickers:** Approvals, `/model`, `/resume`, `/theme`, and questions open as modals—press `1`–`9` to choose, or type to filter lists. Rejecting an approval lets you tell the agent what to do instead; approving a plan lets you choose **Yes, after I edit the plan** to tweak it first.
- **Edit & resend earlier messages:** Hover any of your messages and click **✎ Edit**, then **Save & resend**. Amness rewinds both the conversation and modified files back to that point and preserves the original timeline as a branch.
- **Foldable turns & live timeline:** While working, only the active step stays expanded (showing live diffs or command output); completed steps collapse to one line each, and consecutive reads group under **Explored**. When a turn finishes, all work folds into a single summary line (e.g., `Worked 1m 10s · 8 steps · read 5 · edited 2 · ran 3`) with clickable changed-file chips above the final answer. Click any step to expand it, or press `Ctrl/⌘ E` to toggle everything.
- **Thinking & subagents:** Model thinking streams open in place and folds down to `"Thought for 3s"` once the next step starts. Parallel subagents share a single grouped card showing each agent's task, step, and elapsed time—click any row for its full trace and report.
- **Live status & background alerts:** Displays the current phase, elapsed time, token sparkline, step counter, and queued steering messages (`Esc` or **Stop** interrupts). Turns running longer than 20 seconds send a desktop notification when the window is in the background.

### Panels, files & parallel chats

- **Left sidebar (`Ctrl/⌘ B`):**
  - **Chats** groups your history into *Today*, *Yesterday*, *Previous 7 days*, *Previous 30 days*, and *Older* (with search, relative timestamps, hover previews of recent messages, and a pulsing dot on active chats).
  - **Files** displays the project tree and highlights files edited in the current conversation.
- **Multiple live chats at once:** Starting or opening another chat while one is running keeps the first chat working in the background—automatically spinning up an isolated git worktree if both chats target the same repo so they never step on each other's files. Each chat keeps its own provider and model, and waiting approvals surface under **Working now**. See [Work on several things at once](features.md#work-on-several-things-at-once-background-tasks-and-live-chats).
- **Side-by-side file viewer:** Click any file in the sidebar—or any `path:line` reference in a reply—to inspect it beside the chat. Agent edits highlight live as they land, with quick buttons for **@ Mention** and **Open in editor** (`$VISUAL` / `$EDITOR` or your OS default).
- **Right workspace panel (`Ctrl/⌘ J`):** Four summary tiles at the top (context, cost, tokens, cache), followed by collapsible sections mirroring the terminal sidebar: the loop trace (`gather ▸ act ▸ verify`), session info, per-request context bar chart (hover any bar for exact prompt/cache/reasoning/cost details), usage, todos, changed files (with **Rewind…**, **Diff**, and **Undo last turn**), background processes, skills, plugin status, tools, MCP servers, and memory notes.
- **Responsive layout:** On narrower windows, the workspace panel (< 1280 px) and sidebar (< 1000 px) slide in as drawers, and the file viewer (< 1150 px) overlays the chat.
- **Discoverable tooltips:** Hovering (or tabbing onto) controls, panel tiles, and context bars reveals both the keyboard shortcut and the equivalent slash command.

### Inspecting & choosing tools

- **One home per action:** Click **Inspect** (`Ctrl/⌘ I`) in the top bar for read-only views—tokens, loop trace, status, policy log, cache stats, background tasks, **Advanced mode**, plus **System prompt**, **Raw messages**, and **Requests** (exact wire JSON without API keys, with Copy buttons). Reports open in dedicated modals instead of cluttering the transcript.
- **Tool picker:** Open **Preferences → Extend → Tools** (or run `/tools`) to toggle individual tools—or entire MCP servers and plugins—between **On**, **On demand** (loaded via `tool_search` only when needed), and **Off**, with per-tool token estimates and scope selection (this chat, this project, or global).
- **Quick switchers:** Click the model pill in the header for `/model`, `/effort`, `/connect`, `/models`, and budget controls. Click the project name to switch folders or jump to hooks, permissions, plugins, agents, and `/init`.

## Preferences

Open **Settings** in the top-right corner (`⌘,` on macOS, `Ctrl+,` elsewhere).

Changes are staged until you click **Apply**—modified rows and tabs show a dot, and the footer tracks pending edits (**3 changes not applied yet · Revert · Apply**):

- **Appearance** changes preview live immediately; **Revert** restores them.
- **Agent settings** apply when you click **Apply**, executing the exact same slash commands as the terminal (e.g., `/sandbox workspace`) so behavior never diverges.
- Closing Preferences with unapplied edits prompts you to **Discard**, **Keep editing**, or **Apply and close**.

Settings come from the same shared schema as `/settings` in the terminal. Project-specific settings save to `.amness/settings.local.json`, personal defaults save to `~/.amness/config.json`, each row displays where its active value comes from, and **Save for** lets you target this chat, this project, or all projects. See [Settings scope](usage.md#settings-for-this-chat-this-project-or-all-your-projects).

| Tab | What's inside | Terminal equivalent |
|---|---|---|
| **Appearance** | Theme (System, Dark, Light, Retro), accent color, UI scale, chat font size, code font, density, reduce motion | Window-only |
| **Chat** | Default permission mode for new windows, Enter vs. `⌘/Ctrl+Enter` to send, auto-fold finished turns, auto-expand current step, notifications | `/notify` (rest are window-only) |
| **Model** | Cloud providers & saved servers, keys (**Manage…**), model, reasoning effort, fallback, per-role models, `toolChoice`, thinking budget, `keepThinking`, extra request JSON, OpenAI server compaction, Claude clearing of old tool results, router, wire API | `/provider`, `/connect`, `/model`, `/effort`, `/models`, `/set toolChoice`, `/set compactAt`, `/set clearToolsAt`, `/router`, `/api` |
| **Context & limits** | Token budget per turn, context window, max concurrent requests, Claude `taskBudget` | `/budget`, `/set contextWindow`, `/set maxConcurrent`, `/set taskBudget` |
| **Harness** | Individual guard toggles, `maxSteps`, `stagnationTurns`, `contextBudget`, `governRewrites`, `earlyHandoff`, reset defaults | `/harness` |
| **Safety & quality** | OS sandbox, `verify` command, post-edit `check`, LSP diagnostics, independent reviewer, approval reviewer, permission rules | `/sandbox`, `/verify`, `/check`, `/lsp`, `/reviewer`, `/approver`, `/permissions` |
| **Folders & trust** | Allowed folders outside the repo, trusted directories, reset project hook/plugin trust | `/dirs`, `/set trusted remove:<path>`, `/trust` |
| **Search & memory** | Web search engine, SearXNG server, Tavily, Brave and Exa keys, semantic embeddings toggle, browse/manage memory notes | `/set webSearch`, `/set searxngUrl`, `/set tavilyKey`, `/set braveKey`, `/set exaKey`, `/memory embeddings`, `/memory` |
| **Advanced** | Shell binary, loop strategy, system prompt variant, cache keep-alive, plan cache | `/shell`, `/strategy`, `/prompt`, `/keepwarm`, `/plans` |
| **Extend** | Plugins, hooks, skills, subagents, MCP servers, model profile, tool picker; **＋ Tools** under the message box finds and adds MCP servers | `/plugins`, `/hooks`, `/skills`, `/agents`, `/mcp list`, `/mcp browse`, `/profile`, `/tools` |
| **About** | Version, active project path, config location, keyboard shortcuts | — |

The desktop UI and preferences are verified against the real Electron window via `npm run test:desktop-ui` (needs a display; not run in headless CI). To customize the app icon, edit `cli/desktop/assets/icon.svg` and run `npm run desktop:icons`.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/⌘ K` | Open command palette |
| `Ctrl/⌘ N` | New conversation |
| `Ctrl/⌘ O` | Open project folder |
| `Ctrl/⌘ P` | Jump to file |
| `Ctrl/⌘ F` | Find in conversation |
| `Ctrl/⌘ E` | Expand / collapse all tool output and thinking |
| `Ctrl/⌘ I` | Open Inspect menu |
| `Ctrl/⌘ B` / `Ctrl/⌘ J` | Toggle left sidebar / right workspace panel |
| `Shift+Tab` | Cycle permission mode |
| `Ctrl/⌘ ,` | Open Preferences |

## Architecture & security

`amness-desktop` spins up a local HTTP/SSE server bound strictly to `127.0.0.1` and loads it inside a sandboxed Electron window. The agent itself runs in Node via the terminal's `App` class in `ui: "remote"` mode, connected through a thin bridge (`cli/desktop/bridge.ts`) that syncs blocks, panel data (`cli/tui/panel.ts`), overlays, and user actions.

- **Per-launch auth token:** Every request requires a random token generated at startup, blocking other local processes or browser tabs from talking to your agent.
- **Sandboxed renderer:** The UI page has no direct Node or filesystem access (only an IPC hook for the native folder picker).
- **Safe rendering:** Model output and file contents render strictly as text/sanitized Markdown—never executed as code—and external links open in your system browser.
- **Same trust rules:** Project hooks, plugins, `.mcp.json`, and allow-rules still require explicit approval of that exact file fingerprint.

## Download size & fallback

Electron is listed as a package dependency, but its ~100 MB binary downloads only the first time you run `amness-desktop` (CLI-only users never download it). Set `ELECTRON_SKIP_BINARY_DOWNLOAD=1` to skip it entirely—if Electron isn't available, `amness-desktop` automatically falls back to a Chrome/Edge app window or your default browser.
