# Amness documentation

Everything you need to install, run, inspect, extend, and evaluate Amness. If you're brand new, start with [Getting started](getting-started.md).

## Start here

| Guide | What it covers |
|---|---|
| [Getting started](getting-started.md) | Install Amness, configure a provider or local model, and walk through your first session |
| [Using the chat](usage.md) | Keyboard shortcuts, permission modes, slash commands, themes, and clipboard tips |
| [The desktop app](desktop.md) | `amness-desktop`: the same agent in a native Electron window |
| [Advanced mode](advanced.md) | Step through every stage of a session, inspect raw payloads, set breakpoints, replay, and fork |
| [Why: what Amness checks](why.md) | Common mechanical coding-agent failures and the guards that catch them |

## Go deeper

| Guide | What it covers |
|---|---|
| [Features in depth](features.md) | Full reference for permissions, sandboxes, hooks, skills, subagents, routing, memory, tracing, and undo |
| [MCP servers](mcp.md) | Connect stdio and HTTP MCP servers, share `.mcp.json`, and expose Amness itself as an MCP server |
| [Amness as a service](api.md) | `amness serve`: browser UI (mobile-friendly) plus an OpenAPI `/v1` HTTP/SSE API |
| [Providers and models](providers.md) | OpenAI, Claude, OpenRouter, Ollama/vLLM/LM Studio, `amness doctor`, and per-role models |
| [Headless and CI](headless.md) | `amness run`, CLI flags, JSONL output, exit codes, and Docker |
| [Cookbook](cookbook.md) | Short task-focused recipes for CI, best-of-n, budgets, plugins, evals, and cron schedules |

## Extend & measure

| Guide | What it covers |
|---|---|
| [Plugins](plugins.md) | Customize the harness in TypeScript: hooks, guardrails, tools, finish gates, graders, and eval variants |
| [Build your own harness](build-your-own-harness.md) | Hands-on tutorial: go from one small rule to a measured custom harness |
| [Use it as a library](library.md) | Embed `createCodeAgent`, `createHarness`, tools, and model adapters in your own TypeScript code |
| [Evaluating the harness](evaluation.md) | `amness eval`: statistical ablations, SWE-bench-style suites, prompt-injection tests, and CI gates |
| [Compare coding agents](bench.md) | `amness bench`: benchmark Amness, Claude Code, Codex, or other tools on the same tasks |

## Under the hood

| Guide | What it covers |
|---|---|
| [The agent loop](agent-loop.md) | Turn lifecycle, staged compaction, guards, the claims ledger, prompt-cache behavior, and paper sources |
| [Budgets and subagents](budgets.md) | Token caps, rate limits, subagent slices, and why long runs stop |
| [Architecture](architecture.md) | Layering, module map, full-screen TUI rendering, and how the desktop app shares `App` |
| [Pictures of the harness](diagrams.md) | Eight visual diagrams covering the system, one turn, guards, context, roles, safety, evals, and parallelism |
| [Safety and privacy](safety.md) | What leaves your machine, what protects you, and where the boundaries are |
| [Development and limitations](development.md) | Running tests, adding tools/guards/commands, CI jobs, and known limitations |
| [How we write the documentation](writing-guide.md) | Documentation style guidelines |
| [Roadmap](../ROADMAP.md) | Completed work, active tracks, and pending real-model measurements |
