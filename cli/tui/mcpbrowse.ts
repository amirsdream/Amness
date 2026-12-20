// /mcp browse: add tools without knowing commands. Pick a well-known server or search the MCP Registry, answer the values it needs
// (secret ones go to the keystore, never into a file), choose where to save it, and Amness connects and shows its tools.
// The terminal and the desktop share this flow: the desktop shows the same pickers and inputs as dialogs.
import { homedir } from "node:os";
import { STARTERS, searchRegistry, shortName, type Found, type Plan } from "../mcpregistry.ts";
import { addServer, getMcpSecret, mcpEntries, setMcpSecret, SCOPE_TEXT, type FileScope } from "../mcpconfig.ts";
import { dim, green, red, yellow } from "../ui.ts";
import type { App } from "./app.ts";

const HOW: Record<Plan["how"], string> = { remote: "runs on the publisher's server: nothing to install", npm: "runs on your computer with npx (needs Node.js)", pypi: "runs on your computer with uvx (needs uv)", docker: "runs in a Docker container (needs Docker)" };
const cmdText = (p: Plan) => p.cfg.url ?? [p.cfg.command, ...(p.cfg.args ?? [])].join(" ");

/** Fill in or drop a ${NAME} in a server entry. */
function setVar(p: Plan, name: string, value: string | undefined): Plan {
  const ref = "${" + name + "}", cfg = structuredClone(p.cfg);
  if (value === undefined) {
    for (const m of [cfg.env, cfg.headers]) if (m) for (const [k, v] of Object.entries(m)) if (v === ref || v.includes(ref)) delete m[k];
    const args = cfg.args;
    if (args) cfg.args = args.filter((x, j) => !(x === name && args[j - 1] === "-e") && !(x === "-e" && args[j + 1] === name));
  } else {
    const fill = (s: string) => s.split(ref).join(value);
    for (const m of [cfg.env, cfg.headers]) if (m) for (const k of Object.keys(m)) m[k] = fill(m[k]);
    if (cfg.args) cfg.args = cfg.args.map(fill);
  }
  return { ...p, cfg };
}

/** A name not used yet by another server. */
function freeName(a: App, want: string): string {
  const taken = new Set([...mcpEntries(a.cwd, { trusted: true }).entries.map((e) => e.name), ...(a.mcpHub?.rows().map((r) => r.name) ?? [])]);
  let n = want, i = 2; while (taken.has(n)) n = `${want}-${i++}`;
  return n;
}

export async function mcpBrowse(a: App, query: string): Promise<void> {
  let found: Found | undefined;
  if (!query) {
    const v = await a.pick<Found | "search">("Add tools: pick a server, or search the MCP Registry", [
      { label: "Search the MCP Registry…", value: "search", hint: "thousands of servers: type a word like postgres, jira, slack or figma" },
      ...STARTERS.map((s) => ({ label: s.title, value: s, hint: `${s.description} · ${s.publisher}` }))]);
    if (!v) return;
    if (v === "search") { const q = (await a.askText("Search the MCP Registry for (a word like postgres or jira):"))?.trim(); if (!q) return; query = q; }
    else found = v;
  }
  if (!found) {
    a.note(`searching the MCP Registry for "${query}"…`, 20_000);
    let list: Found[];
    try { list = await searchRegistry(query); } catch (e) { a.noticeUntil = 0; return void a.say(`✗ ${(e as Error).message}`, red); }
    a.noticeUntil = 0;
    if (!list.length) return void a.say(`No server Amness can install matches "${query}" in the MCP Registry. Try another word (/mcp browse <word>), or add one by hand: /mcp add <name> <command | url>`, dim);
    found = await a.pick(`MCP Registry: ${list.length} for "${query}" (type to filter)`, list.map((f) => ({ label: f.title, value: f, hint: `${f.description.slice(0, 100)} · by ${f.publisher} · ${[...new Set(f.plans.map((p) => p.how))].join(", ")}` })));
    if (!found) return;
  }
  let plan = found.plans.length === 1 ? found.plans[0] : await a.pick(`How should ${found.title} run?`, found.plans.map((p) => ({ label: p.label, value: p, hint: HOW[p.how] })));
  if (!plan) return;
  if (!found.starter) {
    const ok = await a.pick(`Install ${found.title}?`, [
      { label: "Yes, install it", value: true, hint: `${plan.how === "remote" ? "connects to" : "runs"} ${cmdText(plan)} · published by ${found.publisher}${found.repo ? ` · ${found.repo}` : ""}. The registry checks who published it, not what it does; its tools still ask before they change anything.` },
      { label: "No", value: false }]);
    if (!ok) return;
  }
  for (const n of plan.needs) {
    if (process.env[n.name] || getMcpSecret(n.name)) continue;
    const v = await a.askText(`${found.title} needs ${n.name}${n.required ? "" : " (optional: enter skips it)"}${n.description ? `: ${n.description}` : ""}${n.secret ? " (kept in your keychain, not in a file)" : ""}`, { secret: n.secret, initial: n.secret ? undefined : n.default ?? undefined });
    if (v === undefined) return void a.say("cancelled: nothing was saved", dim);
    if (!v.trim()) { if (n.required) return void a.say(`${n.name} is needed, so nothing was saved. Set it in your environment, or run /mcp browse again.`, dim); plan = setVar(plan, n.name, undefined); continue; }
    if (n.secret) { const where = setMcpSecret(n.name, v.trim()); if (where === "memory") a.say(`${n.name} is kept for this session only (no keychain here): set it in your environment to keep it`, yellow); }
    else plan = setVar(plan, n.name, v.trim());
  }
  const scope = await a.pick<FileScope>("Where should Amness save it?", [
    { label: "This project, just for me", value: "local", hint: "saved in this project's local settings (not shared with git)" },
    { label: "All my projects", value: "user", hint: "saved in ~/.amness" },
    { label: "This project, for everyone", value: "project", hint: "saved in .mcp.json: commit it to share; others must trust the project" }]);
  if (!scope) return;
  const name = freeName(a, found.starter ? found.name : shortName(found.name));
  try { const file = addServer(scope, a.cwd, name, plan.cfg); a.say(`${green("✓")} ${name} saved in ${file.replace(homedir(), "~")} (${SCOPE_TEXT[scope]})`); }
  catch (e) { return void a.say(`✗ ${(e as Error).message}`, red); }
  if (scope === "project" && !a.projectTrusted()) a.say("a project server needs your trust before it starts: /trust", dim);
  a.note("connecting…", 60_000); await a.startMcp(); a.noticeUntil = 0;
  const r = a.mcpHub?.rows().find((x) => x.name === name);
  if (!r) return;
  if (r.status === "connected") return void a.say(`${green("●")} ${name}: ${r.tools} tools ready. See them with /mcp tools ${name}`);
  if (r.status === "needs-login") return void a.say(`${yellow("⏸")} ${name} needs you to sign in: /mcp login ${name}`);
  a.say(`${r.status === "pending" ? yellow("⏸") : red("✗")} ${name}: ${r.error ?? r.status}${plan.how === "npm" ? " (is Node.js installed?)" : plan.how === "pypi" ? " (is uv installed? https://docs.astral.sh/uv/)" : plan.how === "docker" ? " (is Docker running?)" : ""}`, dim);
}
