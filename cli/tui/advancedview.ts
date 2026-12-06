// Drawing the Advanced view in the terminal: full screen on the canvas, or as plain lines for the inline interface. Both draw the same pieces, in the same
// order as the desktop: header, the loop as one row of boxes, the timeline, the pause band with its actions, the frames and their details, the keys.
// The state and the actions are in cli/tui/advanced.ts (advancedData); the desktop draws the same data itself.
import { bold, cyan, dim, gray, green, red, yellow } from "../ui.ts";
import type { Canvas } from "./canvas.ts";
import { B, BOLD, F, fit } from "./rich.ts";
import { cellWidth, clipWidth, wrapAnsi } from "./text.ts";
import type { Theme } from "./themes.ts";
import { advancedData, type AdvancedData, type AdvancedView, type PauseBook } from "./advanced.ts";
import { BOXES, type Section } from "./lifecycle.ts";

export type AdvHit = { x: number; y: number; w: number; h: number; act: () => void; wheel?: (d: number) => void };
/** A short message for the status line (the App's latest toast): the view draws it in its own line, so nothing covers the frames. */
export type AdvStatus = { text: string; kind: "info" | "ok" | "warn" | "error" };

const NAV = "←→ frame  [ ] step  PgUp/PgDn chat  Tab box  b pause  . pause next  f filter  Space play  r replay  F fork  o open  Esc close";
const glyphOf = (box: string) => BOXES.find((b) => b.id === box)?.glyph ?? "·";
const where = (d: AdvancedData) => (!d.total ? "nothing recorded yet" : `chat ${d.chat || "–"}/${d.chats.length} · step ${d.step || "–"} · ${d.paused?.on ? "waiting" : `frame ${d.cur + 1}/${d.total}`}`);
/** One box as text: glyph, name, frames in this chat, and its pause ("⏸" every time, "⏸1" once). */
const boxText = (b: AdvancedData["boxes"][number], glyph: boolean) => `${glyph ? b.glyph + " " : ""}${b.label}${b.count ? " " + b.count : ""}`;
const pauseMark = (b: AdvancedData["boxes"][number]) => (b.pause === "once" ? " ⏸1" : b.pause ? " ⏸" : "");

type Paint = { add: (x: string) => string; del: (x: string) => string; dim: (x: string) => string; head: (x: string) => string };
/** The lines of a detail section, wrapped to `w` and coloured by kind (a diff in green and red, JSON dimmed). */
function sectionLines(s: Section, w: number, paint: Paint): string[] {
  const out = [paint.head(s.title)];
  for (const raw of s.body.split("\n").slice(0, 4000)) {
    const l = raw.replace(/\t/g, "  ");
    const colour = s.kind === "diff" ? (l.startsWith("+") && !l.startsWith("+++") ? paint.add : l.startsWith("-") && !l.startsWith("---") ? paint.del : l.startsWith("@@") ? paint.dim : (x: string) => x) : s.kind === "json" ? paint.dim : (x: string) => x;
    for (const part of wrapAnsi(l || " ", Math.max(10, w - 2), 0)) out.push("  " + colour(part));
  }
  out.push("");
  return out;
}

// ------------------------------------------------------------------------------------------------------------------ full screen
export function drawAdvanced(c: Canvas, t: Theme, v: AdvancedView, book: PauseBook, status?: AdvStatus): AdvHit[] {
  const W = c.w, H = c.h, d = advancedData(v, book, { around: Math.max(10, H) }), hits: AdvHit[] = [], p = d.paused;
  const tone = (x: string) => (x === "err" ? t.err : x === "warn" ? t.warn : x === "ok" ? t.ok : x === "you" ? t.accent2 : t.dim);
  c.clear(t.bg);

  // header: name and source on the left, where you are and the state on the right
  const state = p ? B(t.warn, F(t.bg, BOLD(" ⏸ PAUSED "))) : d.live ? (d.follow ? F(t.ok, "● live") : F(t.dim, "○ live · End follows")) : F(t.dim, "saved trace");
  const flags = [d.next ? F(t.warn, "pause at next point") : "", d.filter ? F(t.accent2, `only ${BOXES.find((b) => b.id === d.filter)!.label}`) : "", d.playing ? F(t.accent, "▶ playing") : "", !d.subagents ? F(t.dim, "subagents run on") : ""].filter(Boolean).join(F(t.faint, " · "));
  const right = `${flags ? flags + F(t.faint, "  │  ") : ""}${F(t.text, where(d))}  ${state} `;
  c.fill(0, 0, W, 1, t.surface);
  c.ansi(1, 0, fit(` ${F(t.accent, "◆")} ${BOLD(F(t.text, "Advanced"))}  ${F(t.dim, clipWidth(d.title, Math.max(10, W - cellWidth(right) - 18)))}`, W - 2, t.surface));
  c.ansi(W - cellWidth(right) - 1, 0, right, { bg: t.surface });

  // the loop as one row of boxes joined by arrows; under it a rail with a marker that glides to the current box, and the loop line from Guards back to Model.
  // The arrows of the last move light up: forward along the row, or back along the loop for the next step.
  const sep = " ─▶ ", widths = (g: boolean) => d.boxes.map((b) => cellWidth(boxText(b, g) + pauseMark(b)) + 2), total = (ws: number[]) => ws.reduce((a, b) => a + b, 0) + 7 * sep.length + 4;
  let glyph = true, ws = widths(true);
  if (total(ws) > W) { glyph = false; ws = widths(false); }
  const oneRow = total(ws) <= W, order = (b?: string) => d.boxes.findIndex((x) => x.id === b), fi = order(d.flow.from), ti = order(d.flow.to);
  let x = 2, y = 2; const mid: number[] = [];
  d.boxes.forEach((b, i) => {
    if (!oneRow && i === 4) { x = 2; y += 2; }
    const w = ws[i], bg = b.paused ? t.warn : b.active ? t.selection : t.surface, fg = b.paused ? t.bg : b.count || b.active ? t.text : t.dim;
    const name = b.id === d.focus ? `\x1b[4m${b.label}\x1b[24m` : b.label;
    const label = (glyph ? F(b.paused ? t.bg : b.active ? t.accent : t.faint, b.glyph) + " " : "") + (b.active || b.paused ? BOLD(F(fg, name)) : F(fg, name)) + (b.count ? F(b.paused ? t.bg : t.faint, " " + b.count) : "") + (b.pause ? F(b.paused ? t.bg : t.warn, pauseMark(b)) : "");
    c.ansi(x, y, B(bg, " " + label + " "), {}, w);
    mid.push(x + Math.floor(w / 2));
    hits.push({ x, y, w, h: 1, act: () => { v.focus = b.id; v.jumpBox(b.id); } });
    x += w;
    if (i < d.boxes.length - 1 && !(!oneRow && i === 3)) { const hot = !d.flow.back && fi >= 0 && i >= fi && i < ti; c.text(x, y, sep, { fg: hot ? t.accent : t.faint }); x += sep.length; }
  });
  if (oneRow) {
    const ry = y + 1, ly = y + 2, mi = order("model"), gi = order("guards"), loopHot = d.flow.back && d.flow.to === "model";
    c.hline(mid[0], ry, mid[7] - mid[0] + 1, "─", { fg: t.border });
    if (!d.flow.back && fi >= 0 && ti > fi) c.hline(mid[fi], ry, mid[ti] - mid[fi], "━", { fg: t.accent });
    const lc = loopHot ? t.accent : t.faint, label = " ↺ next step ";
    c.text(mid[mi], ry, "┬", { fg: lc }); c.text(mid[gi], ry, "┬", { fg: lc });
    c.text(mid[mi], ly, "╰", { fg: lc }); c.hline(mid[mi] + 1, ly, mid[gi] - mid[mi] - 1, loopHot ? "━" : "─", { fg: lc }); c.text(mid[gi], ly, "╯", { fg: lc });
    c.text(mid[mi] + 2, ly, "◀", { fg: lc }); c.text(mid[mi] + Math.max(3, Math.floor((mid[gi] - mid[mi] - label.length) / 2)), ly, label, { fg: loopHot ? t.accent : t.dim });
    // the marker: it goes through every box the run passed since the last draw (forward on the rail, back along the loop line), one smooth move
    if (ti >= 0) {
      const now = Date.now(), here = p?.on ? v.frames.length - 1 : v.cur, to = d.flow.to!, X = (b: string) => mid[order(b)];
      const pos = (q: NonNullable<typeof v.runner>) => {
        const n = q.hops.length; if (!n || now - q.t0 >= q.ms) return { x: X(q.box), back: false, moving: false };
        const k0 = (now - q.t0) / q.ms, k = k0 < 0.5 ? 2 * k0 * k0 : 1 - (-2 * k0 + 2) ** 2 / 2, seg = Math.min(n - 1, Math.floor(k * n)), f = k * n - seg;
        const a = seg ? X(q.hops[seg - 1]) : q.from, b = X(q.hops[seg]);
        return { x: Math.round(a + (b - a) * f), back: b < a, moving: true };
      };
      const r = v.runner;
      if (!r || here < r.at || here - r.at > 60) v.runner = { at: here, box: to, from: X(to), hops: [], t0: now, ms: 0 };
      else if (here !== r.at || to !== r.box) {
        const seq = [...v.frames.slice(r.at + 1, here + 1).map((f) => f.box as string), to], hops = seq.filter((b, k) => b !== (k ? seq[k - 1] : r.box));
        if (hops.length) v.runner = { at: here, box: to, from: pos(r).x, hops: hops.slice(-8), t0: now, ms: Math.min(1400, 240 + 260 * Math.min(hops.length, 8)) };
        else { r.at = here; r.box = to; }
      }
      const m = pos(v.runner!);
      c.text(m.x, m.moving && m.back ? ly : ry, "●", { fg: d.paused ? t.warn : t.accent });
      if (m.moving) v.animUntil = v.runner!.t0 + v.runner!.ms;
    }
    y += 3;
  } else y += 2;

  // timeline: one cell per bucket, the worst tone in it; a bar at each new chat; the current place in the accent colour
  const tw = W - 4, tl = d.timeline, cells = Math.min(tw, tl.length);
  for (let k = 0; k < cells; k++) {
    const b = tl[Math.floor((k * tl.length) / cells)], tx = 2 + Math.floor((k * tw) / cells), cw = Math.max(1, Math.floor(((k + 1) * tw) / cells) - Math.floor((k * tw) / cells));
    const newChat = k > 0 && tl[Math.floor(((k - 1) * tl.length) / cells)].chat !== b.chat;
    const ch = b.here ? "█" : b.tone === "err" ? "▇" : b.tone === "warn" ? "▅" : b.tone === "you" ? "▃" : b.tone === "ok" ? "▂" : "▁";
    for (let q = 0; q < cw; q++) c.text(tx + q, y, q === 0 && newChat ? "▏" : ch, { fg: b.here ? t.accent : q === 0 && newChat ? t.borderStrong : tone(b.tone) });
    hits.push({ x: tx, y, w: cw, h: 1, act: () => v.go(b.at) });
  }
  if (!cells) c.text(2, y, "▁".repeat(tw), { fg: t.border });
  y += 2;

  // the pause band: where it waits, your changes, and what you can do (the same actions as the desktop's buttons)
  if (p) {
    c.fill(0, y, W, 2, t.surface2);
    const head = ` ${F(t.warn, BOLD("⏸ " + p.where))}${p.changes ? F(t.faint, "  ·  ") + F(t.accent2, "your changes: " + p.changes) : ""}${p.on ? "" : F(t.faint, "  ·  End shows it")}`;
    c.ansi(1, y, fit(head, W - 2, t.surface2));
    let ax = 2;
    for (const a of p.actions) {
      const keyFg = a.tone === "primary" ? t.bg : a.tone === "danger" ? t.err : t.accent, keyBg = a.tone === "primary" ? t.accent : t.surface2;
      const cell = B(keyBg, F(keyFg, BOLD(` ${a.key} `))) + F(a.tone === "danger" ? t.err : t.text, ` ${a.label}`) + "  ", w = cellWidth(cell);
      if (ax + w > W - 1) break;
      c.ansi(ax, y + 1, cell, { bg: t.surface2 }); ax += w;
    }
    y += 3;
  }

  // frames on the left (with the waiting row last while paused), details on the right
  const top = y, ph = Math.max(3, H - 1 - top), lw = Math.max(30, Math.min(60, Math.floor(W * 0.4))), dx = lw + 2, dw = W - dx - 1;
  const rows = d.list.map((f) => ({ i: f.i, on: !p?.on && f.i === d.cur, glyph: f.box && glyphOf(f.box), tone: f.tone, title: f.title, summary: f.summary }));
  if (p) rows.push({ i: -1, on: p.on, glyph: "⏸", tone: "warn", title: "Waiting", summary: p.where });
  const at = Math.max(0, rows.findIndex((r) => r.on)), first = Math.max(0, Math.min(at - Math.floor(ph / 2), rows.length - ph));
  rows.slice(first, first + ph).forEach((r, k) => {
    const bg = r.on ? t.selection : t.bg, num = r.i < 0 ? "" : String(r.i + 1);
    const line = ` ${F(t.faint, num.padStart(4))} ${F(tone(r.tone), r.glyph)} ${r.on ? BOLD(F(r.i < 0 ? t.warn : t.text, r.title)) : F(r.i < 0 ? t.warn : t.text, r.title)}  ${F(t.dim, r.summary)}`;
    c.ansi(0, top + k, fit(line, lw, bg));
    hits.push({ x: 0, y: top + k, w: lw, h: 1, act: () => (r.i < 0 ? v.end() : v.go(r.i)), wheel: (dd) => v.move(dd > 0 ? 1 : -1) });
  });
  for (let k = 0; k < ph; k++) c.text(lw, top + k, "│", { fg: t.border });
  const paint: Paint = { add: (s) => F(t.addFg, s), del: (s) => F(t.delFg, s), dim: (s) => F(t.dim, s), head: (s) => BOLD(F(t.accent, s)) };
  const lines = d.detail.flatMap((s) => sectionLines(s, dw, paint)); v.scroll = Math.max(0, Math.min(v.scroll, Math.max(0, lines.length - ph)));
  lines.slice(v.scroll, v.scroll + ph).forEach((l, k) => c.ansi(dx, top + k, l, {}, dw));
  if (!d.total && !p) c.ansi(dx, top, F(t.dim, d.live ? "Send a message: every step of the run shows up here as it happens." : "This trace is empty."), {}, dw);
  hits.push({ x: dx, y: top, w: dw, h: ph, act: () => {}, wheel: (dd) => { v.scroll = Math.max(0, v.scroll + dd * 3); } });
  if (lines.length > ph) c.text(W - 1, top + Math.floor((v.scroll / Math.max(1, lines.length - ph)) * (ph - 1)), "┃", { fg: t.borderStrong });

  // status line: the latest message, else the keys
  c.fill(0, H - 1, W, 1, t.surface);
  const st = status ? F(status.kind === "error" ? t.err : status.kind === "warn" ? t.warn : status.kind === "ok" ? t.ok : t.accent2, (status.kind === "error" || status.kind === "warn" ? "▲ " : "● ") + status.text) : F(t.dim, NAV);
  c.ansi(1, H - 1, fit(st, W - 2, t.surface));
  return hits;
}

// ------------------------------------------------------------------------------------------------------------------ inline
export function advancedLines(v: AdvancedView, book: PauseBook, w: number, h: number): string[] {
  const d = advancedData(v, book, { around: 4 }), p = d.paused, out: string[] = [];
  out.push(gray("─".repeat(w)));
  out.push(clipWidth(`${cyan("◆")} ${bold("Advanced")}  ${dim(clipWidth(d.title, 30))}  ${dim("·")} ${where(d)}${p ? "  " + yellow(bold("⏸ PAUSED")) : d.live && d.follow ? "  " + green("● live") : ""}${d.next ? dim(" · pause at next point") : ""}`, w));
  const glyph = d.boxes.map((b) => boxText(b, true) + pauseMark(b)).join(" → ").length + 14 <= w;
  const fi = d.boxes.findIndex((b) => b.id === d.flow.from), ti = d.boxes.findIndex((b) => b.id === d.flow.to), loopHot = d.flow.back && d.flow.to === "model";
  out.push(clipWidth(d.boxes.map((b, i) => { const s = boxText(b, glyph), m = pauseMark(b), arrow = i ? (!d.flow.back && fi >= 0 && i > fi && i <= ti ? cyan(" → ") : dim(" → ")) : ""; return arrow + (b.paused ? yellow(bold(`[${s}${m}]`)) : b.active ? cyan(bold(`[${s}]`)) + yellow(m) : (b.id === d.focus ? bold(s) : b.count ? s : dim(s)) + yellow(m)); }).join("") + (loopHot ? cyan("  ↺ next step") : dim("  ↺")), w));
  const cells = d.timeline.length ? w - 2 : 0;
  if (cells) out.push(" " + Array.from({ length: cells }, (_, k) => { const b = d.timeline[Math.floor((k * d.timeline.length) / cells)]; const ch = b.here ? "█" : b.tone === "err" ? "▇" : b.tone === "warn" ? "▅" : b.tone === "you" ? "▃" : b.tone === "ok" ? "▂" : "▁"; return b.here ? cyan(ch) : b.tone === "err" ? red(ch) : b.tone === "warn" ? yellow(ch) : b.tone === "ok" ? green(ch) : dim(ch); }).join(""));
  if (p) {
    out.push(clipWidth(yellow(bold(`⏸ ${p.where}`)) + (p.changes ? dim("  · ") + cyan(`your changes: ${p.changes}`) : "") + (p.on ? "" : dim("  · End shows it")), w));
    out.push(clipWidth(p.actions.map((a) => `${a.tone === "danger" ? red(bold(a.key)) : cyan(bold(a.key))} ${a.label}`).join(dim("  ·  ")), w));
  } else if (d.total) { const f = d.list.find((x) => x.i === d.cur); if (f) out.push(clipWidth(dim(`${f.i + 1}/${d.total} `) + `${glyphOf(f.box)} ${bold(f.title)}  ${dim(f.summary)}`, w)); }
  const paint: Paint = { add: green, del: red, dim, head: (x: string) => bold(cyan(x)) };
  const lines = d.detail.flatMap((s) => sectionLines(s, w, paint)), room = Math.max(3, h - out.length - 2);
  v.scroll = Math.max(0, Math.min(v.scroll, Math.max(0, lines.length - room)));
  out.push(...lines.slice(v.scroll, v.scroll + room).map((l) => (cellWidth(l) > w ? clipWidth(l, w) : l)));
  out.push(dim(clipWidth(NAV, w)));
  return out;
}
