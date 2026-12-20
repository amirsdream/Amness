// Find and install MCP servers: a short starter list, and a search of the official MCP Registry (registry.modelcontextprotocol.io).
// A registry entry says how to run the server (npm, PyPI, Docker or a remote URL) and which values it needs; installPlans turns it into
// an mcpServers entry. Secret values are never written to a file: the entry says ${NAME} and the value goes into the OS keystore.
import type { McpServerConfig } from "../src/mcp.ts";

export const REGISTRY = "https://registry.modelcontextprotocol.io";

/** A value the server needs: an environment variable, a header of a remote server, or a required argument. */
export type Need = { name: string; description?: string; secret: boolean; required: boolean; default?: string; placeholder?: string };
/** One way to install a server. `cfg` may hold ${NAME} for each need. */
export type Plan = { label: string; how: "npm" | "pypi" | "docker" | "remote"; cfg: McpServerConfig; needs: Need[] };
export type Found = { name: string; title: string; description: string; publisher: string; version?: string; repo?: string; plans: Plan[]; starter?: boolean };

/** Well-known servers, shown before any search. Remote ones that need an account sign in with /mcp login (OAuth). */
export const STARTERS: Found[] = [
  { name: "playwright", title: "Playwright (browser)", description: "Open web pages, click, type and take screenshots in a real browser", publisher: "Microsoft", starter: true,
    plans: [{ label: "npx @playwright/mcp", how: "npm", cfg: { command: "npx", args: ["-y", "@playwright/mcp@latest"] }, needs: [] }] },
  { name: "context7", title: "Context7 (library docs)", description: "Current documentation and examples for libraries and frameworks", publisher: "Upstash", starter: true,
    plans: [{ label: "remote https://mcp.context7.com/mcp", how: "remote", cfg: { type: "http", url: "https://mcp.context7.com/mcp" }, needs: [] },
      { label: "npx @upstash/context7-mcp", how: "npm", cfg: { command: "npx", args: ["-y", "@upstash/context7-mcp"] }, needs: [] }] },
  { name: "github", title: "GitHub", description: "Issues, pull requests, code search and Actions (sign in with /mcp login github)", publisher: "GitHub", starter: true,
    plans: [{ label: "remote https://api.githubcopilot.com/mcp/", how: "remote", cfg: { type: "http", url: "https://api.githubcopilot.com/mcp/" }, needs: [] }] },
  { name: "filesystem", title: "Filesystem", description: "Read and write files in folders you choose (here: the project)", publisher: "MCP reference servers", starter: true,
    plans: [{ label: "npx @modelcontextprotocol/server-filesystem .", how: "npm", cfg: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "."] }, needs: [] }] },
  { name: "sentry", title: "Sentry", description: "Errors and issues from Sentry (sign in with /mcp login sentry)", publisher: "Sentry", starter: true,
    plans: [{ label: "remote https://mcp.sentry.dev/mcp", how: "remote", cfg: { type: "http", url: "https://mcp.sentry.dev/mcp" }, needs: [] }] },
  { name: "notion", title: "Notion", description: "Search and edit Notion pages (sign in with /mcp login notion)", publisher: "Notion", starter: true,
    plans: [{ label: "remote https://mcp.notion.com/mcp", how: "remote", cfg: { type: "http", url: "https://mcp.notion.com/mcp" }, needs: [] }] },
];

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const needOf = (v: any, required = false): Need => ({ name: String(v.name), description: str(v.description), secret: !!v.isSecret, required: !!v.isRequired || required, default: str(v.default), placeholder: str(v.placeholder) });
const VAR = (n: string) => "${" + n + "}";
const ENV_NAME = (s: string) => s.replace(/^-+/, "").replace(/[^A-Za-z0-9]+/g, "_").toUpperCase();

/** Arguments of a package (runtimeArguments or packageArguments). A value or default is used as is; a required one without either becomes a need. */
function argsOf(list: any[] | undefined, needs: Need[]): string[] {
  const out: string[] = [];
  for (const a of list ?? []) {
    let v = str(a.value) ?? str(a.default);
    if (v === undefined) { if (!a.isRequired) continue; const n = ENV_NAME(a.name ?? a.valueHint ?? "ARG"); needs.push({ name: n, description: str(a.description), secret: !!a.isSecret, required: true }); v = VAR(n); }
    if (a.type === "named") { if (a.name) out.push(String(a.name)); if (v !== "") out.push(v); } else out.push(v);
  }
  return out;
}

/** The ways to install one registry entry, in the order: remote, npm, PyPI, Docker. Packages that do not speak stdio are left out. */
export function installPlans(server: any): Plan[] {
  const plans: Plan[] = [];
  for (const r of server.remotes ?? []) {
    if (!r?.url || !/^https:\/\//.test(r.url)) continue;
    const needs = (r.headers ?? []).filter((h: any) => h?.name && !h.value).map((h: any) => needOf({ ...h, name: ENV_NAME(h.name) }));
    const headers = Object.fromEntries((r.headers ?? []).filter((h: any) => h?.name).map((h: any) => [h.name, str(h.value) ?? VAR(ENV_NAME(h.name))]));
    plans.push({ label: `remote ${r.url}`, how: "remote", cfg: { type: r.type === "sse" ? "sse" : "http", url: r.url, ...(Object.keys(headers).length && { headers }) } as McpServerConfig, needs });
  }
  const order = ["npm", "pypi", "oci"];
  for (const p of [...(server.packages ?? [])].sort((a: any, b: any) => order.indexOf(a.registryType) - order.indexOf(b.registryType))) {
    if (!p?.identifier || (p.transport?.type && p.transport.type !== "stdio")) continue;
    const needs: Need[] = (p.environmentVariables ?? []).filter((e: any) => e?.name).map((e: any) => needOf(e));
    const env = Object.fromEntries(needs.map((n) => [n.name, VAR(n.name)]));
    const rt = argsOf(p.runtimeArguments, needs), pk = argsOf(p.packageArguments, needs), ver = str(p.version);
    let cfg: McpServerConfig | undefined, how: Plan["how"] | undefined;
    if (p.registryType === "npm") { how = "npm"; cfg = { command: "npx", args: ["-y", ...rt, ver ? `${p.identifier}@${ver}` : p.identifier, ...pk] }; }
    else if (p.registryType === "pypi") { how = "pypi"; cfg = { command: "uvx", args: [...rt, ver ? `${p.identifier}==${ver}` : p.identifier, ...pk] }; }
    else if (p.registryType === "oci") { how = "docker"; cfg = { command: "docker", args: ["run", "-i", "--rm", ...needs.flatMap((n) => ["-e", n.name]), ...rt, p.identifier + (ver && !p.identifier.includes(":") ? `:${ver}` : ""), ...pk] }; }
    if (!cfg || !how) continue;
    if (needs.length) cfg.env = env;
    plans.push({ label: `${{ npm: "npx", pypi: "uvx", docker: "docker" }[how as "npm"]} ${p.identifier}${ver ? ` ${ver}` : ""}`, how, cfg, needs });
  }
  return plans;
}

/** "io.github.owner/name" → owner; "com.example/name" → example.com. Registry names are checked against GitHub or a domain, so this says who published it. */
export function publisherOf(name: string): string {
  const ns = name.split("/")[0] ?? name, parts = ns.split(".");
  if (parts[0] === "io" && parts[1] === "github" && parts[2]) return `${parts.slice(2).join(".")} (GitHub)`;
  return parts.length > 1 ? [...parts].reverse().join(".") : ns;
}

/** A short local name for a registry entry: the part after the "/" , lower case. */
export const shortName = (name: string) => (name.split("/").pop() ?? name).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/-mcp$|^mcp-/g, "").slice(0, 40) || "server";

/** Search the registry. Only the latest version of each server, only active ones, only those Amness can install. */
export async function searchRegistry(q: string, o: { fetch?: typeof fetch; limit?: number; signal?: AbortSignal } = {}): Promise<Found[]> {
  const url = `${REGISTRY}/v0/servers?${new URLSearchParams({ search: q, limit: String(o.limit ?? 30), version: "latest" })}`;
  let res: Response;
  try { res = await (o.fetch ?? fetch)(url, { headers: { accept: "application/json" }, signal: o.signal ?? AbortSignal.timeout(15_000) }); }
  catch (e) { throw new Error(`could not reach the MCP Registry (${(e as Error).message}); check your connection, or add a server by hand with /mcp add`); }
  if (!res.ok) throw new Error(`the MCP Registry answered HTTP ${res.status}; try again later, or add a server by hand with /mcp add`);
  const j: any = await res.json(), seen = new Set<string>(), out: Found[] = [];
  for (const e of j?.servers ?? []) {
    const s = e?.server ?? e, meta = e?._meta?.["io.modelcontextprotocol.registry/official"];
    if (!s?.name || seen.has(s.name) || (meta && (meta.isLatest === false || (meta.status && meta.status !== "active")))) continue;
    const plans = installPlans(s); if (!plans.length) continue;
    seen.add(s.name);
    out.push({ name: s.name, title: str(s.title) ?? shortName(s.name), description: (str(s.description) ?? "").replace(/\s+/g, " ").trim(), publisher: publisherOf(s.name), version: str(s.version), repo: str(s.repository?.url), plans });
  }
  const w = q.toLowerCase().trim(), score = (f: Found) => { const n = shortName(f.name), t = f.title.toLowerCase(); return n === w || t === w ? 3 : n.startsWith(w) || t.startsWith(w) ? 2 : n.includes(w) || t.includes(w) ? 1 : 0; };
  return out.map((f, i) => ({ f, i, s: score(f) })).sort((x, y) => y.s - x.s || x.i - y.i).map((x) => x.f);   // close name matches first, else the registry's order
}

/** The env name a secret is kept under in the keystore. */
export const secretKey = (name: string) => `mcp-env:${name}`;
