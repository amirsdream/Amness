import { defineTool } from "./harness.ts";

export type SearchHit = { title: string; url: string; snippet: string };
export type SearchProvider = (query: string, n: number) => Promise<SearchHit[]>;

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

/** Tavily (needs TAVILY_API_KEY): returns clean snippets built for agents. */
export const tavily = (key = process.env.TAVILY_API_KEY ?? ""): SearchProvider => async (query, n) => {
  const r = await fetch("https://api.tavily.com/search", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, max_results: n }), signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`tavily HTTP ${r.status}`);
  return ((await r.json()).results ?? []).map((x: any) => ({ title: x.title, url: x.url, snippet: x.content }));
};

/** Brave Search API (needs BRAVE_API_KEY): its own index, not a Google or Bing reseller; has a free tier. */
export const brave = (key = process.env.BRAVE_API_KEY ?? ""): SearchProvider => async (query, n) => {
  const r = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${n}`, { headers: { accept: "application/json", "x-subscription-token": key }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`brave HTTP ${r.status}`);
  return (((await r.json()).web?.results ?? []) as any[]).map((x) => ({ title: strip(x.title ?? ""), url: x.url, snippet: strip(x.description ?? "") }));
};

/** Exa (needs EXA_API_KEY): neural search that returns page text with each hit, good for docs and papers. */
export const exa = (key = process.env.EXA_API_KEY ?? ""): SearchProvider => async (query, n) => {
  const r = await fetch("https://api.exa.ai/search", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": key },
    body: JSON.stringify({ query, numResults: n, contents: { text: { maxCharacters: 500 } } }), signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`exa HTTP ${r.status}`);
  return (((await r.json()).results ?? []) as any[]).map((x) => ({ title: x.title ?? x.url, url: x.url, snippet: String(x.text ?? "").replace(/\s+/g, " ").trim() }));
};

/** SearXNG (your own server, e.g. http://192.168.1.56:8080): a meta-search engine you host. No key; it asks many engines for you, so one engine blocking matters less. Its settings.yml must allow the json format. */
export const searxng = (base = process.env.SEARXNG_URL ?? ""): SearchProvider => async (query, n) => {
  const r = await fetch(`${base.replace(/\/+$/, "")}/search?q=${encodeURIComponent(query)}&format=json`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (r.status === 403) throw new Error("searxng HTTP 403: the server does not allow JSON results. In its settings.yml add json under search.formats (formats: [html, json]) and restart it");
  if (!r.ok) throw new Error(`searxng HTTP ${r.status}`);
  return (((await r.json()).results ?? []) as any[]).slice(0, n).map((x) => ({ title: x.title ?? x.url, url: x.url, snippet: String(x.content ?? "").replace(/\s+/g, " ").trim() }));
};

export type SearchEngine = "auto" | "searxng" | "tavily" | "brave" | "exa" | "duckduckgo" | "open";
const KEYLESS = new Set(["duckduckgo", "open"]);
/** The engine web_search uses. `auto`: your SearXNG server when its address is set, else the first one with a key (Tavily, Brave, Exa), else DuckDuckGo. DuckDuckGo that blocks or finds nothing falls back to the open sources (Stack Overflow, Wikipedia, GitHub). A keyed engine that fails (quota, outage) falls back to the keyless pair for that call. Each fallback says so in the first line of the result. `open`: only the open sources. */
export function searchProvider(o: { engine?: SearchEngine; keys?: { tavily?: string; brave?: string; exa?: string; /** the SearXNG server address (not a key, but chosen the same way) */ searxng?: string } } = {}): SearchProvider & { engine: string } {
  const k: Record<string, string | undefined> = { tavily: o.keys?.tavily ?? process.env.TAVILY_API_KEY, brave: o.keys?.brave ?? process.env.BRAVE_API_KEY, exa: o.keys?.exa ?? process.env.EXA_API_KEY, searxng: o.keys?.searxng ?? process.env.SEARXNG_URL };
  const want = o.engine && o.engine !== "auto" ? o.engine : k.searxng ? "searxng" : k.tavily ? "tavily" : k.brave ? "brave" : k.exa ? "exa" : "duckduckgo";
  const engine = !KEYLESS.has(want) && !k[want] ? "duckduckgo" : want;                  // chosen but no key: say so through `engine`, do not fail every call
  if (engine === "duckduckgo") return Object.assign<SearchProvider, { engine: string }>((q, n) => keyless(q, n), { engine });
  if (engine === "open") return Object.assign<SearchProvider, { engine: string }>((q, n) => openSearch(q, n), { engine });
  const main: SearchProvider = engine === "searxng" ? searxng(k.searxng) : engine === "tavily" ? tavily(k.tavily) : engine === "brave" ? brave(k.brave) : exa(k.exa);
  const p: SearchProvider = async (query, n) => {
    try { return await main(query, n); }
    catch (e) {
      const failed = `${engine} failed: ${(e as Error).message}`, r = await keylessHits(query, n, failed);
      return r.hits.length ? [noteHit(`${failed}; ${r.note ?? "these results are from DuckDuckGo"}`), ...r.hits] : r.hits;
    }
  };
  return Object.assign(p, { engine });
}

const noteHit = (text: string): SearchHit => ({ title: `(${text})`, url: "", snippet: "" });
/** The error when no search works: it tells the model not to retry (a "no results" made it rephrase forever) and names the settings that fix it. */
const noSearch = (why: string) => new Error(`Web search is not working right now (${why}). Do not retry soon; work from what you know, or ask the user to add a Tavily, Brave or Exa key or a SearXNG server in settings (search); /web shows how`);
const OPEN_NAMES = "Stack Overflow, Wikipedia and GitHub";
/** DuckDuckGo first; when it blocks or finds nothing, the open sources. `note` says where the hits came from when it was not DuckDuckGo. */
async function keylessHits(query: string, n: number, before?: string): Promise<{ hits: SearchHit[]; note?: string }> {
  let blocked = "";
  try { const hits = await duckduckgo(query, n); if (hits.length) return { hits }; }
  catch (e) { blocked = (e as Error).message; }
  let hits: SearchHit[];
  try { hits = await openSources(query, n); }
  catch (e) { throw noSearch([before, blocked ? `DuckDuckGo: ${blocked.replace(/\. .*/, "")}` : "DuckDuckGo found nothing", (e as Error).message].filter(Boolean).join("; ")); }
  if (!hits.length && blocked) throw noSearch([before, `DuckDuckGo: ${blocked.replace(/\. .*/, "")}`, `${OPEN_NAMES} found nothing`].filter(Boolean).join("; "));
  return { hits, note: hits.length ? `${blocked ? "DuckDuckGo is blocking automated searches" : "DuckDuckGo found nothing"}; these results are from ${OPEN_NAMES}` : undefined };
}
/** The keyless default: DuckDuckGo, then the open sources, with a first line that says when the open sources answered. */
const keyless: SearchProvider = async (query, n) => { const r = await keylessHits(query, n); return r.note ? [noteHit(r.note), ...r.hits] : r.hits; };

const UA = { "user-agent": "amness-coding-agent" };
const getJson = async (url: string, name: string, headers: Record<string, string> = {}) => {
  const r = await fetch(url, { headers: { accept: "application/json", ...UA, ...headers }, signal: AbortSignal.timeout(20_000) });
  if (r.status !== 200) throw new Error(`${name} HTTP ${r.status}`);
  return r.json() as Promise<any>;
};
/** Official keyless APIs that allow automated use: Stack Overflow (Stack Exchange API), Wikipedia (MediaWiki API), GitHub (repository search, 60 calls an hour without a token). */
const OPEN: [string, SearchProvider][] = [
  ["Stack Overflow", async (q, n) => (((await getJson(`https://api.stackexchange.com/2.3/search/advanced?q=${encodeURIComponent(q)}&site=stackoverflow&order=desc&sort=relevance&pagesize=${n}`, "Stack Overflow")).items ?? []) as any[])
    .map((x) => ({ title: strip(String(x.title ?? "")), url: x.link, snippet: [x.is_answered ? `answered, ${x.answer_count} answer(s)` : `${x.answer_count ?? 0} answer(s), none accepted or upvoted`, `score ${x.score ?? 0}`, (x.tags ?? []).join(", ")].filter(Boolean).join(" · ") }))],
  ["Wikipedia", async (q, n) => (((await getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${n}&format=json&utf8=1`, "Wikipedia")).query?.search ?? []) as any[])
    .map((x) => ({ title: strip(String(x.title ?? "")), url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(x.title ?? "").replace(/ /g, "_"))}`, snippet: strip(String(x.snippet ?? "")) }))],
  ["GitHub", async (q, n) => (((await getJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=${n}`, "GitHub", { accept: "application/vnd.github+json" })).items ?? []) as any[])
    .map((x) => ({ title: String(x.full_name ?? ""), url: x.html_url, snippet: [strip(String(x.description ?? "")), x.stargazers_count != null ? `${x.stargazers_count} stars` : ""].filter(Boolean).join(" · ") }))],
];
/** Asks the open sources at once and interleaves their hits, each title labelled with its source ("[Wikipedia] ..."). Throws only when every source failed. */
async function openSources(query: string, n: number): Promise<SearchHit[]> {
  const got = await Promise.allSettled(OPEN.map(([, f]) => f(query, n)));
  if (got.every((g) => g.status === "rejected")) throw new Error(`${OPEN_NAMES} did not answer: ${got.map((g) => ((g as PromiseRejectedResult).reason as Error)?.message ?? String((g as PromiseRejectedResult).reason)).join("; ")}`);
  const lists = got.map((g, i) => (g.status === "fulfilled" ? g.value.filter((h) => h.url).map((h) => ({ ...h, title: `[${OPEN[i][0]}] ${h.title}` })) : []));
  const out: SearchHit[] = [];
  for (let i = 0; out.length < n && lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length && out.length < n) out.push(l[i]);
  return out;
}
/** The open sources alone (the `open` engine): Stack Overflow, Wikipedia and GitHub through their official APIs, no key, no scraping. */
export const openSearch: SearchProvider = async (query, n) => { try { return await openSources(query, n); } catch (e) { throw noSearch((e as Error).message); } };

/** Keyless fallback: scrapes DuckDuckGo's HTML endpoint. Fragile by nature; prefer a real provider in production. */
export const duckduckgo: SearchProvider = async (query, n) => {
  const r = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), { headers: { "user-agent": "Mozilla/5.0 (amness)" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`duckduckgo HTTP ${r.status}`);
  const html = await r.text();
  // After a few quick queries DuckDuckGo answers 202 with a bot check instead of results. Saying "no results" would make the model rephrase and retry forever.
  if (r.status === 202 || (/anomaly/i.test(html) && !/result__a/.test(html))) throw new Error("DuckDuckGo is blocking automated searches right now (bot check). Do not retry soon; work from what you know, or ask the user to add a Tavily, Brave or Exa key in settings (search); /web shows how");
  const hits: SearchHit[] = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  for (let m; (m = re.exec(html)) && hits.length < n; ) {
    const href = decode(m[1]);
    const real = new URL(href, "https://duckduckgo.com").searchParams.get("uddg") ?? href;
    hits.push({ title: strip(m[2]), url: real, snippet: strip(m[3]) });
  }
  return hits;
};

const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1)/;

/** Fetch a URL and reduce it to readable text. Refuses non-http(s) and local/private hosts. */
export async function fetchText(url: string, max = 20_000, offset = 0): Promise<string> {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || PRIVATE.test(u.hostname)) throw new Error("refusing to fetch " + url);
  const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 (amness)" }, signal: AbortSignal.timeout(20_000), redirect: "follow" });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  const body = await r.text();
  const text = /html/.test(r.headers.get("content-type") ?? "")
    ? strip(body.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ").replace(/<(\/?(p|div|br|li|h\d|tr|section|article))[^>]*>/gi, "\n")).replace(/ ?\n ?/g, "\n")
    : body;
  const slice = text.slice(offset, offset + max);
  return slice + (text.length > offset + max ? `\n[truncated; ${text.length - offset - max} more chars. Call again with offset=${offset + max}]` : "");
}

export const webTools = (search: SearchProvider = searchProvider()) => [
  defineTool<{ query: string; n?: number }>({
    name: "web_search", untrusted: true, description: "Search the web. Returns title, url, snippet per hit. Use specific queries; run several varied ones.",
    schema: { type: "object", required: ["query"], properties: { query: { type: "string" }, n: { type: "integer" } } },
    run: async ({ query, n }) => (await search(query, Math.min(n ?? 6, 10))).map((h, i) => `${i + 1}. ${h.title}\n   ${h.url}\n   ${h.snippet}`).join("\n") || "no results; rephrase the query",
  }),
  defineTool<{ url: string; offset?: number }>({
    name: "fetch_url", untrusted: true, description: "Fetch a web page as readable text (20k chars per call; use offset to page).",
    schema: { type: "object", required: ["url"], properties: { url: { type: "string" }, offset: { type: "integer" } } },
    run: ({ url, offset }) => fetchText(url, 20_000, offset ?? 0),
  }),
];
