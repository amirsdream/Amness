import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { STARTERS, installPlans, publisherOf, searchRegistry, shortName } from "../cli/mcpregistry.ts";
import { mcpEntries } from "../cli/mcpconfig.ts";
import { KEY, rig, sleep } from "./helpers/apprig.ts";

const PG = {
  name: "io.github.acme/postgres-mcp", title: "Acme Postgres", description: "Query a Postgres database", version: "1.2.0", repository: { url: "https://github.com/acme/postgres-mcp" },
  packages: [
    { registryType: "oci", identifier: "acme/pg-mcp", version: "1.2.0", transport: { type: "stdio" }, environmentVariables: [{ name: "PG_PASSWORD", isSecret: true, isRequired: true }] },
    { registryType: "npm", identifier: "@acme/pg-mcp", version: "1.2.0", transport: { type: "stdio" }, packageArguments: [{ type: "named", name: "--readonly", value: "" }, { type: "positional", isRequired: true, valueHint: "schema", description: "schema to use" }],
      environmentVariables: [{ name: "PG_PASSWORD", isSecret: true, isRequired: true, description: "database password" }, { name: "DATABASE_URL", default: "postgres://localhost/app", description: "where the database is" }] },
    { registryType: "npm", identifier: "@acme/pg-http", transport: { type: "streamable-http" } },
  ],
  remotes: [{ type: "streamable-http", url: "https://pg.acme.dev/mcp", headers: [{ name: "X-Api-Key", isSecret: true, isRequired: true }] }, { type: "sse", url: "http://insecure.example/sse" }],
};
const page = (servers: unknown[]) => async (url: string | URL | Request) => { assert.match(String(url), /\/v0\/servers\?search=\w+&limit=30&version=latest/); return new Response(JSON.stringify({ servers, metadata: {} }), { status: 200 }); };

test("installPlans: remote first, then npm, then Docker; values become ${NAME}, non-stdio packages and plain-http remotes are left out", () => {
  const p = installPlans(PG);
  assert.deepEqual(p.map((x) => x.how), ["remote", "npm", "docker"]);
  assert.deepEqual(p[0].cfg, { type: "http", url: "https://pg.acme.dev/mcp", headers: { "X-Api-Key": "${X_API_KEY}" } }); assert.equal(p[0].needs[0].name, "X_API_KEY"); assert.ok(p[0].needs[0].secret);
  assert.deepEqual(p[1].cfg.args, ["-y", "@acme/pg-mcp@1.2.0", "--readonly", "${SCHEMA}"]);
  assert.deepEqual(p[1].cfg.env, { PG_PASSWORD: "${PG_PASSWORD}", DATABASE_URL: "${DATABASE_URL}" });
  assert.deepEqual(p[1].needs.map((n) => n.name), ["PG_PASSWORD", "DATABASE_URL", "SCHEMA"]);
  assert.deepEqual(p[2].cfg.args, ["run", "-i", "--rm", "-e", "PG_PASSWORD", "acme/pg-mcp:1.2.0"]);
});

test("searchRegistry keeps the latest, active, installable entry of each server once; a registry error says what to do", async () => {
  const old = { server: { ...PG, version: "1.0.0" }, _meta: { "io.modelcontextprotocol.registry/official": { isLatest: false } } };
  const gone = { server: { ...PG, name: "com.example/gone" }, _meta: { "io.modelcontextprotocol.registry/official": { status: "deleted" } } };
  const none = { server: { name: "com.example/nothing", packages: [{ registryType: "nuget", identifier: "x" }] } };
  const r = await searchRegistry("pg", { fetch: page([old, { server: PG }, { server: PG }, gone, none]) as never });
  assert.equal(r.length, 1); assert.equal(r[0].title, "Acme Postgres"); assert.equal(r[0].publisher, "acme (GitHub)"); assert.equal(r[0].version, "1.2.0");
  await assert.rejects(searchRegistry("pg", { fetch: (async () => new Response("", { status: 503 })) as never }), /HTTP 503.*\/mcp add/);
  await assert.rejects(searchRegistry("pg", { fetch: (async () => { throw new Error("offline"); }) as never }), /could not reach the MCP Registry \(offline\)/);
});

test("publisher and short names; every starter has a plan Amness can save", () => {
  assert.equal(publisherOf("io.github.acme/x"), "acme (GitHub)"); assert.equal(publisherOf("com.microsoft/playwright"), "microsoft.com");
  assert.equal(shortName("io.github.acme/Postgres-MCP"), "postgres"); assert.equal(shortName("com.x/mcp-jira"), "jira");
  for (const s of STARTERS) { assert.ok(s.plans.length, s.name); for (const p of s.plans) assert.ok(p.cfg.url?.startsWith("https://") || p.cfg.command, s.name); }
});

const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p]; });

test("/mcp browse: search, confirm, answer the values (the secret goes to the key store, not the server's file), save, and the server starts with it", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => (String(u).startsWith("https://registry.modelcontextprotocol.io") ? page([{ server: { ...PG, remotes: [], packages: [PG.packages[1]] } }])(u) : realFetch(u, i))) as typeof fetch;
  const t = rig([]); await t.start();
  const a = t.app as any; let started = 0; a.startMcp = async () => { started++; };
  const until = async (f: () => boolean) => { for (let i = 0; i < 150 && !f(); i++) await sleep(20); assert.ok(f()); };
  const shown = () => String(a.overlay?.title ?? a.overlay?.prompt ?? "");
  try {
    void t.submit("/mcp browse postgres");
    await until(() => /MCP Registry: 1 for "postgres"/.test(shown())); await t.key(KEY.enter);
    await until(() => /Install Acme Postgres/.test(shown())); await t.key(KEY.enter);
    await until(() => /needs PG_PASSWORD/.test(shown())); assert.ok(a.overlay.secret); await t.key("s3cret-pw"); await t.key(KEY.enter);
    await until(() => /needs DATABASE_URL/.test(shown())); await t.key(KEY.enter);
    await until(() => /needs SCHEMA/.test(shown())); await t.key("public"); await t.key(KEY.enter);
    await until(() => /Where should Amness save it/.test(shown())); await t.key(KEY.enter);
    await until(() => started === 1);
    const e = mcpEntries(a.cwd, { trusted: true }).entries.find((x) => x.name === "postgres");
    assert.ok(e, "saved as postgres");
    assert.deepEqual(e!.config.args, ["-y", "@acme/pg-mcp@1.2.0", "--readonly", "public"]);
    assert.equal(e!.config.env?.DATABASE_URL, "postgres://localhost/app");
    assert.equal(e!.config.env?.PG_PASSWORD, "s3cret-pw", "the stored secret fills ${PG_PASSWORD} when the server starts");
    const inProject = files(a.cwd).filter((f) => readFileSync(f, "utf8").includes("s3cret-pw"));
    assert.deepEqual(inProject, [], "the secret is in no project file");
    assert.ok(existsSync(join(process.env.AMNESS_HOME!, "mcp-env.json")));
    await t.key(KEY.ctrlD); await t.app.done;
  } finally { globalThis.fetch = realFetch; }
});
