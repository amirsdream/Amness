// Drawing the Advanced view in the terminal. It is a mode of the chat: the chat and its input stay, the loop strip sits under the header, the pause band
// above the input, and the inspector (frames and their details) takes the place of the sidebar. `z` zooms to one full screen of the same pieces.
// The inline interface gets the same pieces as plain lines. The state and the actions are in cli/tui/advanced.ts (advancedData); the desktop draws the same data.
import { bold, cyan, dim, gray, green, red, yellow } from "../ui.ts";
import type { Canvas } from "./canvas.ts";
import { B, BOLD, F, fit } from "./rich.ts";
import { cellWidth, clipWidth, wrapAnsi } from "./text.ts";
import type { Theme } from "./themes.ts";
import { advancedData, type AdvancedData, type AdvancedView, type PauseBook } from "./advanced.ts";
import { BOXES, type Section } from "./lifecycle.ts";

export type AdvHit = { x: number; y: number; w: number; h: number; act: () => void; wheel?: (d: number) => void };
/** A short message for the status line (the App's latest toast): the zoomed view draws it in its own line, so nothing covers the frames. */
export type AdvStatus = { text: string; kind: "info" | "ok" | "warn" | "error" };

export const NAV = "←→ frame  [ ] step  PgUp/PgDn chat  Tab box  b pause  . pause next  f filter  Space play  r replay  F fork  o open  z zoom  Esc back  q close";
const glyphOf = (box: string) => BOXES.find((b) => b.id === box)?.glyph ?? "·";
const where = (d: AdvancedData) => (!d.total ? "nothing recorded yet" : `chat ${d.chat || "–"}/${d.chats.length} · step ${d.step || "–"} · ${d.paused?.on ? "waiting" : `frame ${d.cur + 1}/${d.total}`}`);
/** One box as text: glyph, name, frames in this chat, and its pause ("⏸" every time, "⏸1" once). */
const boxText = (b: AdvancedData["boxes"][number], glyph: boolean) => `${glyph ? b.glyph + " " : ""}${b.label}${b.count ? " " + b.count : ""}`;
const pauseMark = (b: AdvancedData["boxes"][number]) => (b.pause === "once" ? " ⏸1" : b.pause ? " ⏸" : "");
const toneOf = (t: Theme) => (x: string) => (x === "err" ? t.err : x === "warn" ? t.warn : x === "ok" ? t.ok : x === "you" ? t.accent2 : t.dim);
const stateChip = (t: Theme, d: AdvancedData) => (d.paused ? B(t.warn, F(t.bg, BOLD(" ⏸ PAUSED "))) : d.live ? (d.follow ? F(t.ok, "● live") : F(t.dim, "○ live · End follows")) : F(t.dim, "saved trace"));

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

/** The data for one frame of the view: read once, then given to each piece. */
export function advData(v: AdvancedView, book: PauseBook, rows: number): AdvancedData { return advancedData(v, book, { around: Math.max(10, rows) }); }

// ------------------------------------------------------------------------------------------------------------------ pieces
const SEP = " ─▶ ";
const stripWidths = (d: AdvancedData, g: boolean) => d.boxes.map((b) => cellWidth(boxText(b, g) + pauseMark(b)) + 2);
const stripTotal = (ws: number[]) => ws.reduce((a, b) => a + b, 0) + 7 * SEP.length + 4;
/** Rows the strip takes at width W, its timeline row included. */
export function stripRows(d: AdvancedData, W: number): number { return stripTotal(stripWidths(d, false)) <= W ? 4 : 5; }

/**
 * The loop as one row of boxes joined by arrows; under it a rail with a marker that glides to the current box, and the loop line back to Model from Tools (or from Guards when the harness stepped in).
 * The arrows of the last move light up: forward along the row, or back along the loop for the next step. Then the timeline, with where you are on its right.
 */
export function drawStrip(c: Canvas, t: Theme, v: AdvancedView, d: AdvancedData, x0: number, y0: number, W: number): AdvHit[] {
  const hits: AdvHit[] = [], p = d.paused;
  let glyph = true, ws = stripWidths(d, true);
  if (stripTotal(ws) > W) { glyph = false; ws = stripWidths(d, false); }
  const oneRow = stripTotal(ws) <= W, order = (b?: string) => d.boxes.findIndex((x) => x.id === b), fi = order(d.flow.from), ti = order(d.flow.to);
  let x = x0 + 2, y = y0; const mid: number[] = [];
  d.boxes.forEach((b, i) => {
    if (!oneRow && i === 4) { x = x0 + 2; y += 2; }
    const w = ws[i], bg = b.paused ? t.warn : b.active ? t.selection : t.surface, fg = b.paused ? t.bg : b.count || b.active ? t.text : t.dim;
    const name = b.id === d.focus ? `\x1b[4m${b.label}\x1b[24m` : b.label;
    const label = (glyph ? F(b.paused ? t.bg : b.active ? t.accent : t.faint, b.glyph) + " " : "") + (b.active || b.paused ? BOLD(F(fg, name)) : F(fg, name)) + (b.count ? F(b.paused ? t.bg : t.faint, " " + b.count) : "") + (b.pause ? F(b.paused ? t.bg : t.warn, pauseMark(b)) : "");
    c.ansi(x, y, B(bg, " " + label + " "), {}, w);
    mid.push(x + Math.floor(w / 2));
    hits.push({ x, y, w, h: 1, act: () => { v.focus = b.id; v.jumpBox(b.id); } });
    x += w;
    if (i < d.boxes.length - 1 && !(!oneRow && i === 3)) { const hot = !d.flow.back && fi >= 0 && i >= fi && i < ti; c.text(x, y, SEP, { fg: hot ? t.accent : t.faint }); x += SEP.length; }
  });
  if (oneRow) {
    // the loop goes back to Model from where the step really ended: Tools, or Guards when the harness stepped in
    const ry = y + 1, ly = y + 2, mi = order("model"), loopHot = d.flow.back && d.flow.to === "model", gi = order(loopHot && d.flow.from === "guards" ? "guards" : "tools");
    c.hline(mid[0], ry, mid[7] - mid[0] + 1, "─", { fg: t.border });
    if (!d.flow.back && fi >= 0 && ti > fi) c.hline(mid[fi], ry, mid[ti] - mid[fi], "━", { fg: t.accent });
    const lc = loopHot ? t.accent : t.faint, label = " ↺ next step ";
    c.text(mid[mi], ry, "┬", { fg: lc }); c.text(mid[gi], ry, "┬", { fg: lc });
    c.text(mid[mi], ly, "╰", { fg: lc }); c.hline(mid[mi] + 1, ly, mid[gi] - mid[mi] - 1, loopHot ? "━" : "─", { fg: lc }); c.text(mid[gi], ly, "╯", { fg: lc });
    c.text(mid[mi] + 2, ly, "◀", { fg: lc }); c.text(mid[gi] + 1, ly, label, { fg: loopHot ? t.accent : t.dim });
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

  // timeline: one cell per bucket, the worst tone in it; a bar at each new chat; the current place in the accent colour. Where you are on its right.
  const right = `${F(t.dim, where(d))}  ${stateChip(t, d)}`, rw = cellWidth(right), tone = toneOf(t);
  const tw = Math.max(8, W - 6 - rw), tl = d.timeline, cells = Math.min(tw, tl.length);
  for (let k = 0; k < cells; k++) {
    const b = tl[Math.floor((k * tl.length) / cells)], tx = x0 + 2 + Math.floor((k * tw) / cells), cw = Math.max(1, Math.floor(((k + 1) * tw) / cells) - Math.floor((k * tw) / cells));
    const newChat = k > 0 && tl[Math.floor(((k - 1) * tl.length) / cells)].chat !== b.chat;
    const ch = b.here ? "█" : b.tone === "err" ? "▇" : b.tone === "warn" ? "▅" : b.tone === "you" ? "▃" : b.tone === "ok" ? "▂" : "▁";
    for (let q = 0; q < cw; q++) c.text(tx + q, y, q === 0 && newChat ? "▏" : ch, { fg: b.here ? t.accent : q === 0 && newChat ? t.borderStrong : tone(b.tone) });
    hits.push({ x: tx, y, w: cw, h: 1, act: () => v.go(b.at) });
  }
  if (!cells) c.text(x0 + 2, y, "▁".repeat(tw), { fg: t.border });
  c.ansi(x0 + W - rw - 1, y, right);
  return hits;
}

/** The pause band, 2 rows: where it waits and your changes, then what you can do (the same actions as the desktop's buttons). `keys`: the letters work now. */
export function drawBand(c: Canvas, t: Theme, d: AdvancedData, x0: number, y: number, W: number, keys = true, note = "") {
  const p = d.paused; if (!p) return;
  c.fill(x0, y, W, 2, t.surface2);
  const head = ` ${F(t.warn, BOLD("⏸ " + p.where))}${p.changes ? F(t.faint, "  ·  ") + F(t.accent2, "your changes: " + p.changes) : ""}${p.on ? "" : F(t.faint, "  ·  End shows it")}`;
  c.ansi(x0 + 1, y, fit(head + (note ? F(t.faint, "  ·  " + note) : ""), W - 2, t.surface2));
  let ax = x0 + 2;
  for (const a of p.actions) {
    const keyFg = !keys ? t.faint : a.tone === "primary" ? t.bg : a.tone === "danger" ? t.err : t.accent, keyBg = keys && a.tone === "primary" ? t.accent : t.surface2;
    const cell = B(keyBg, F(keyFg, BOLD(` ${a.key} `))) + F(!keys ? t.dim : a.tone === "danger" ? t.err : t.text, ` ${a.label}`) + "  ", w = cellWidth(cell);
    if (ax + w > x0 + W - 1) break;
    c.ansi(ax, y + 1, cell, { bg: t.surface2 }); ax += w;
  }
}

/** The frames (with the waiting row last while paused) in a rectangle. */
function drawFrames(c: Canvas, t: Theme, v: AdvancedView, d: AdvancedData, x: number, y: number, w: number, h: number, hits: AdvHit[]) {
  const p = d.paused, tone = toneOf(t);
  const rows = d.list.map((f) => ({ i: f.i, on: !p?.on && f.i === d.cur, glyph: f.box && glyphOf(f.box), tone: f.tone, title: f.title, summary: f.summary }));
  if (p) rows.push({ i: -1, on: p.on, glyph: "⏸", tone: "warn", title: "Waiting", summary: p.where });
  const at = Math.max(0, rows.findIndex((r) => r.on)), first = Math.max(0, Math.min(at - Math.floor(h / 2), rows.length - h));
  rows.slice(first, first + h).forEach((r, k) => {
    const bg = r.on ? t.selection : t.bg, num = r.i < 0 ? "" : String(r.i + 1);
    const line = ` ${F(t.faint, num.padStart(4))} ${F(tone(r.tone), r.glyph)} ${r.on ? BOLD(F(r.i < 0 ? t.warn : t.text, r.title)) : F(r.i < 0 ? t.warn : t.text, r.title)}  ${F(t.dim, r.summary)}`;
    c.ansi(x, y + k, fit(line, w, bg));
    hits.push({ x, y: y + k, w, h: 1, act: () => (r.i < 0 ? v.end() : v.go(r.i)), wheel: (dd) => v.move(dd > 0 ? 1 : -1) });
  });
}

/** The details of the current frame (or of the pause) in a rectangle, with a scroll bar on its right edge. */
function drawDetails(c: Canvas, t: Theme, v: AdvancedView, d: AdvancedData, x: number, y: number, w: number, h: number, hits: AdvHit[]) {
  const paint: Paint = { add: (s) => F(t.addFg, s), del: (s) => F(t.delFg, s), dim: (s) => F(t.dim, s), head: (s) => BOLD(F(t.accent, s)) };
  const lines = d.detail.flatMap((s) => sectionLines(s, w - 1, paint)); v.scroll = Math.max(0, Math.min(v.scroll, Math.max(0, lines.length - h)));
  lines.slice(v.scroll, v.scroll + h).forEach((l, k) => c.ansi(x, y + k, l, {}, w - 1));
  if (!d.total && !d.paused) c.ansi(x, y, F(t.dim, d.live ? "Send a message: every step of the run shows up here as it happens." : "This trace is empty."), {}, w - 1);
  hits.push({ x, y, w, h, act: () => {}, wheel: (dd) => { v.scroll = Math.max(0, v.scroll + dd * 3); } });
  if (lines.length > h) c.text(x + w - 1, y + Math.floor((v.scroll / Math.max(1, lines.length - h)) * (h - 1)), "┃", { fg: t.borderStrong });
}

/**
 * The inspector: frames and details. `side`: a panel on the right (frames on top, details under them); `dock`: a band across the bottom (frames left,
 * details right); `zoom`: the same without a title row. `focused`: the keyboard is here (Ctrl+X moves it), so the title is lit and says how to go back.
 */
export function drawInspector(c: Canvas, t: Theme, v: AdvancedView, d: AdvancedData, x: number, y: number, w: number, h: number, o: { mode: "side" | "dock" | "zoom"; focused?: boolean }): AdvHit[] {
  const hits: AdvHit[] = [];
  let top = y, ih = h;
  if (o.mode !== "zoom") {
    const on = !!o.focused, bg = on ? t.surface2 : t.surface;
    const keys = on ? "←→ frame · Tab box · b pause · z zoom · Esc chat · q close" : "Ctrl+X to use the keys";
    c.fill(x, y, w, 1, bg);
    c.ansi(x, y, fit(`${F(on ? t.accent : t.border, on ? "▌" : o.mode === "side" ? "│" : " ")} ${BOLD(F(on ? t.text : t.dim, "Inspector"))}  ${F(on ? t.dim : t.faint, keys)}`, w, bg));
    hits.push({ x, y, w, h: 1, act: () => { v.keys = "panel"; } });
    top = y + 1; ih = h - 1;
  }
  if (o.mode === "side") {
    const lh = Math.max(3, Math.min(Math.floor(ih * 0.4), d.list.length + (d.paused ? 1 : 0))), dy = top + lh + 1;
    for (let k = 0; k < ih; k++) c.text(x, top + k, "│", { fg: t.border });
    drawFrames(c, t, v, d, x + 1, top, w - 1, lh, hits);
    c.hline(x + 1, top + lh, w - 1, "─", { fg: t.border });
    drawDetails(c, t, v, d, x + 2, dy, w - 2, Math.max(1, top + ih - dy), hits);
  } else {
    const lw = Math.max(30, Math.min(60, Math.floor(w * 0.4)));
    drawFrames(c, t, v, d, x, top, lw, ih, hits);
    for (let k = 0; k < ih; k++) c.text(x + lw, top + k, "│", { fg: t.border });
    drawDetails(c, t, v, d, x + lw + 2, top, w - lw - 2, ih, hits);
  }
  return hits;
}

// ------------------------------------------------------------------------------------------------------------------ zoomed: one full screen
export function drawAdvanced(c: Canvas, t: Theme, v: AdvancedView, book: PauseBook, status?: AdvStatus): AdvHit[] {
  const W = c.w, H = c.h, d = advData(v, book, H), hits: AdvHit[] = [], p = d.paused;
  c.clear(t.bg);

  // header: name and source on the left, the flags on the right
  const flags = [d.next ? F(t.warn, "pause at next point") : "", d.filter ? F(t.accent2, `only ${BOXES.find((b) => b.id === d.filter)!.label}`) : "", d.playing ? F(t.accent, "▶ playing") : "", !d.subagents ? F(t.dim, "subagents run on") : "", F(t.faint, "z back to the chat")].filter(Boolean).join(F(t.faint, " · "));
  c.fill(0, 0, W, 1, t.surface);
  c.ansi(1, 0, fit(` ${F(t.accent, "◆")} ${BOLD(F(t.text, "Advanced"))}  ${F(t.dim, clipWidth(d.title, Math.max(10, W - cellWidth(flags) - 18)))}`, W - 2, t.surface));
  c.ansi(W - cellWidth(flags) - 2, 0, flags, { bg: t.surface });

  hits.push(...drawStrip(c, t, v, d, 0, 2, W));
  let y = 2 + stripRows(d, W) + 1;
  if (p) { drawBand(c, t, d, 0, y, W); y += 3; }
  hits.push(...drawInspector(c, t, v, d, 0, y, W, Math.max(3, H - 1 - y), { mode: "zoom" }));

  // status line: the latest message, else the keys
  c.fill(0, H - 1, W, 1, t.surface);
  const st = status ? F(status.kind === "error" ? t.err : status.kind === "warn" ? t.warn : status.kind === "ok" ? t.ok : t.accent2, (status.kind === "error" || status.kind === "warn" ? "▲ " : "● ") + status.text) : F(t.dim, NAV);
  c.ansi(1, H - 1, fit(st, W - 2, t.surface));
  return hits;
}

// ------------------------------------------------------------------------------------------------------------------ inline
/**
 * The same pieces as plain lines for the inline interface. `chat`: drawn above the input, with at most `h` detail lines and no key list (the footer
 * says them); otherwise zoomed, filling `h` rows.
 */
export function advancedLines(v: AdvancedView, book: PauseBook, w: number, h: number, o: { chat?: boolean } = {}): string[] {
  const d = advancedData(v, book, { around: 4 }), p = d.paused, out: string[] = [];
  out.push(gray("─".repeat(w)));
  out.push(clipWidth(`${cyan("◆")} ${bold("Advanced")}  ${dim(clipWidth(d.title, 30))}  ${dim("·")} ${where(d)}${p ? "  " + yellow(bold("⏸ PAUSED")) : d.live && d.follow ? "  " + green("● live") : ""}${d.next ? dim(" · pause at next point") : ""}`, w));
  const glyph = d.boxes.map((b) => boxText(b, true) + pauseMark(b)).join(" → ").length + 14 <= w;
  const fi = d.boxes.findIndex((b) => b.id === d.flow.from), ti = d.boxes.findIndex((b) => b.id === d.flow.to), loopHot = d.flow.back && d.flow.to === "model";
  out.push(clipWidth(d.boxes.map((b, i) => { const s = boxText(b, glyph), m = pauseMark(b), arrow = i ? (!d.flow.back && fi >= 0 && i > fi && i <= ti ? cyan(" → ") : dim(" → ")) : ""; return arrow + (b.paused ? yellow(bold(`[${s}${m}]`)) : b.active ? cyan(bold(`[${s}]`)) + yellow(m) : (b.id === d.focus ? bold(s) : b.count ? s : dim(s)) + yellow(m)); }).join("") + (loopHot ? cyan("  ↺ next step") : dim("  ↺")), w));
  const cells = d.timeline.length && !o.chat ? w - 2 : 0;
  if (cells) out.push(" " + Array.from({ length: cells }, (_, k) => { const b = d.timeline[Math.floor((k * d.timeline.length) / cells)]; const ch = b.here ? "█" : b.tone === "err" ? "▇" : b.tone === "warn" ? "▅" : b.tone === "you" ? "▃" : b.tone === "ok" ? "▂" : "▁"; return b.here ? cyan(ch) : b.tone === "err" ? red(ch) : b.tone === "warn" ? yellow(ch) : b.tone === "ok" ? green(ch) : dim(ch); }).join(""));
  if (p) {
    out.push(clipWidth(yellow(bold(`⏸ ${p.where}`)) + (p.changes ? dim("  · ") + cyan(`your changes: ${p.changes}`) : "") + (p.on ? "" : dim("  · End shows it")), w));
    out.push(clipWidth(p.actions.map((a) => `${a.tone === "danger" ? red(bold(a.key)) : cyan(bold(a.key))} ${a.label}`).join(dim("  ·  ")), w));
  } else if (d.total) { const f = d.list.find((x) => x.i === d.cur); if (f) out.push(clipWidth(dim(`${f.i + 1}/${d.total} `) + `${glyphOf(f.box)} ${bold(f.title)}  ${dim(f.summary)}`, w)); }
  const paint: Paint = { add: green, del: red, dim, head: (x: string) => bold(cyan(x)) };
  const lines = d.detail.flatMap((s) => sectionLines(s, w, paint)), room = o.chat ? Math.max(0, h) : Math.max(3, h - out.length - 2);
  v.scroll = Math.max(0, Math.min(v.scroll, Math.max(0, lines.length - room)));
  out.push(...lines.slice(v.scroll, v.scroll + room).map((l) => (cellWidth(l) > w ? clipWidth(l, w) : l)));
  if (!o.chat) out.push(dim(clipWidth(NAV, w)));
  return out;
}
