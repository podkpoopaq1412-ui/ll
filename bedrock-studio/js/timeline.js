// Timeline on one canvas: ruler, choppy (hold) row, key rows (summary or one per bone), camera row, event row.
// Touch first: tap selects, drag moves (snaps to frames), long-press opens a menu, pinch zooms, drag on empty scrolls.
import { T, EVENT_TYPES, eventSeconds } from "./model.js";

const CSS = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const EV_LABEL = Object.fromEntries(EVENT_TYPES.map((t) => [t.id, t.label]));

export class Timeline {
  constructor(canvas, app) {
    this.cv = canvas;
    this.app = app;
    this.g = canvas.getContext("2d");
    this.zoom = 14;              // px per frame
    this.scroll = 0;             // first visible frame (fractional)
    this.vscroll = 0;            // px, expanded mode
    this.expanded = false;
    this.ptr = new Map();
    this.act = null;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement);
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("pointercancel", (e) => this.up(e, true));
    canvas.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.resize();
  }

  get labelW() { return this.W < 560 ? 70 : 96; }
  get short() { return typeof matchMedia === "function" && matchMedia("(max-height: 520px)").matches; }
  get rulerH() { return this.short ? 20 : 24; }
  get rowH() { return this.short ? (this.expanded ? 20 : 22) : (this.expanded ? 26 : 28); }

  rows() {
    const sb = this.app.selectedBone;
    const r = [{ id: "hold", label: "กระตุก", kind: "hold" }];
    if (this.expanded) for (const b of this.app.boneTree()) r.push({ id: `bone:${b.name}`, label: `${"  ".repeat(Math.min(b.depth, 4))}${this.app.label(b.name)}`, kind: "bone", bone: b.name });
    else r.push({ id: "sum", label: sb ? this.app.label(sb) : "ทุกกระดูก", kind: "sum" });
    r.push({ id: "cam", label: "กล้อง", kind: "cam" });
    r.push({ id: "ev", label: "เหตุการณ์", kind: "ev" });
    return r;
  }
  contentH() { return this.rulerH + this.rows().length * this.rowH + 6; }

  resize() {
    const r = this.cv.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = Math.max(100, r.width); this.H = Math.max(60, r.height);
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    this.cv.style.width = `${this.W}px`; this.cv.style.height = `${this.H}px`;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.autoFit && this.app.p) { this.fit(); return; }
    this.clampScroll();
    this.draw();
  }

  // ------------------------------------------------------------------ coordinates
  fx(f) { return this.labelW + (f - this.scroll) * this.zoom; }
  xf(x) { return this.scroll + (x - this.labelW) / this.zoom; }
  rowY(i) { return this.rulerH + i * this.rowH - (this.expanded ? this.vscroll : 0); }
  clampScroll() {
    const p = this.app.p;
    if (!p) return;
    const visible = (this.W - this.labelW) / this.zoom;
    this.scroll = Math.max(-1, Math.min(this.scroll, Math.max(0, p.length + 4 - visible)));
    const maxV = Math.max(0, this.contentH() - this.H);
    this.vscroll = Math.max(0, Math.min(this.vscroll, maxV));
  }
  fit() {
    const p = this.app.p;
    this.autoFit = true;
    this.zoom = Math.max(3, Math.min(40, (this.W - this.labelW - 24) / Math.max(10, p.length + 2)));
    this.scroll = -0.5;
    this.draw();
  }
  ensureVisible(f) {
    const a = this.xf(this.labelW + 20), b = this.xf(this.W - 20);
    if (f < a) this.scroll -= a - f;
    else if (f > b) this.scroll += f - b;
    this.clampScroll();
  }

  // frames that carry keys on a row
  rowKeys(row) {
    const p = this.app.p;
    if (row.kind === "cam") return p.camera.keys.map((k) => k.f);
    const bones = row.kind === "bone" ? [row.bone] : (this.app.selectedBone ? [this.app.selectedBone] : Object.keys(T(p)));
    const s = new Set();
    for (const b of bones) { const t = T(p)[b]; if (!t) continue; for (const k of t.rot) s.add(k.f); for (const k of t.pos) s.add(k.f); }
    return [...s].sort((a, b) => a - b);
  }
  isSel(kind, row, f) {
    const s = this.app.sel;
    return s && s.kind === kind && s.items.some((i) => i.row === row && i.f === f);
  }

  // ------------------------------------------------------------------ drawing
  draw() {
    const p = this.app.p;
    const g = this.g, W = this.W, H = this.H;
    if (!p) { g.clearRect(0, 0, W, H); return; }
    const C = { bg: CSS("--panel"), bg2: CSS("--panel2"), line: CSS("--line"), ink: CSS("--ink"), muted: CSS("--muted"), accent: CSS("--accent"),
      key: CSS("--key"), cam: CSS("--cam"), fx: CSS("--fx"), hold: CSS("--hold"), sel: CSS("--sel") };
    g.clearRect(0, 0, W, H);
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    const rows = this.rows();
    const drag = this.act && this.act.kind === "keys" && this.act.moved ? this.act.df : 0;
    const L = this.labelW;
    // past the end
    const endX = this.fx(p.length);
    g.save(); g.beginPath(); g.rect(L, 0, W - L, H); g.clip();
    if (endX < W) { g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(Math.max(L, endX), this.rulerH, W, H); }
    // rows
    rows.forEach((row, i) => {
      const y = this.rowY(i);
      if (y + this.rowH < this.rulerH || y > H) return;
      g.fillStyle = i % 2 ? C.bg : C.bg2; g.fillRect(L, y, W - L, this.rowH);
      if (row.kind === "hold") this.drawHolds(g, y, C);
      else if (row.kind === "ev") this.drawEvents(g, y, C);
      else this.drawKeys(g, row, y, row.kind === "cam" ? C.cam : C.key, C, drag);
    });
    // frame grid on the ruler
    g.fillStyle = C.bg2; g.fillRect(L, 0, W - L, this.rulerH);
    const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => s * this.zoom >= 34) || 500;
    const f0 = Math.floor(this.xf(L) / step) * step;
    g.font = "11px var(--font-num), system-ui"; g.textBaseline = "middle";
    for (let f = f0; this.fx(f) < W; f += step) {
      if (f < 0) continue;
      const x = Math.round(this.fx(f)) + 0.5;
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, this.rulerH - 7); g.lineTo(x, this.rulerH); g.stroke();
      g.fillStyle = C.muted; g.fillText(String(f), x + 3, this.rulerH / 2 - 1);
    }
    if (this.zoom >= 6) {
      for (let f = Math.max(0, Math.floor(this.xf(L))); this.fx(f) < W; f++) {
        const x = Math.round(this.fx(f)) + 0.5;
        g.strokeStyle = C.line; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x, this.rulerH - 3); g.lineTo(x, this.rulerH); g.stroke(); g.globalAlpha = 1;
      }
    }
    // end marker
    if (endX > L && endX < W) { g.strokeStyle = C.muted; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(endX + 0.5, 0); g.lineTo(endX + 0.5, H); g.stroke(); g.setLineDash([]); }
    // playhead
    const px = Math.round(this.fx(this.app.frame)) + 0.5;
    if (px >= L - 1 && px <= W + 1) {
      g.strokeStyle = C.accent; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, 4); g.lineTo(px, H); g.stroke(); g.lineWidth = 1;
      g.fillStyle = C.accent; g.beginPath(); g.moveTo(px - 6, 2); g.lineTo(px + 6, 2); g.lineTo(px + 6, 12); g.lineTo(px, 18); g.lineTo(px - 6, 12); g.closePath(); g.fill();
    }
    g.restore();
    // labels
    g.fillStyle = C.bg2; g.fillRect(0, 0, L, H);
    g.fillStyle = C.muted; g.font = "12px var(--font-ui), system-ui"; g.textBaseline = "middle";
    g.fillText(`${Math.round(this.app.frame)} / ${p.length}`, 10, this.rulerH / 2);
    rows.forEach((row, i) => {
      const y = this.rowY(i);
      if (y + this.rowH < this.rulerH || y > H) return;
      const active = row.kind === "bone" && row.bone === this.app.selectedBone;
      if (active) { g.fillStyle = C.sel; g.fillRect(0, y, L, this.rowH); }
      g.fillStyle = active ? C.ink : C.muted;
      g.fillText(this.fitText(g, row.label, L - 16), 10, y + this.rowH / 2);
    });
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(L + 0.5, 0); g.lineTo(L + 0.5, H); g.moveTo(0, this.rulerH + 0.5); g.lineTo(W, this.rulerH + 0.5); g.stroke();
  }
  fitText(g, s, w) { if (g.measureText(s).width <= w) return s; while (s.length > 1 && g.measureText(s + "…").width > w) s = s.slice(0, -1); return s + "…"; }

  drawKeys(g, row, y, col, C, drag) {
    const fs = this.rowKeys(row);
    const cy = y + this.rowH / 2;
    const moving = (f) => drag && this.isSel("keys", row.id, f);
    const shown = fs.map((f) => (moving(f) ? Math.max(0, Math.min(this.app.p.length, f + drag)) : f));
    // segments
    for (let i = 0; i < fs.length - 1; i++) {
      const a = this.fx(shown[i]), b = this.fx(shown[i + 1]);
      const sel = this.isSel("seg", row.id, fs[i]);
      g.strokeStyle = sel ? C.ink : col; g.globalAlpha = sel ? 1 : 0.38; g.lineWidth = sel ? 3 : 2;
      g.beginPath(); g.moveTo(a, cy); g.lineTo(b, cy); g.stroke();
      g.globalAlpha = 1; g.lineWidth = 1;
      if (this.segEaseName(row, fs[i]) !== "linear" && b - a > 22) {
        // small curve glyph in the middle of an eased segment
        const m = (a + b) / 2;
        g.strokeStyle = sel ? C.ink : col; g.beginPath(); g.moveTo(m - 7, cy + 5); g.bezierCurveTo(m - 1, cy + 5, m + 1, cy - 5, m + 7, cy - 5); g.stroke();
      }
    }
    // diamonds
    const r = Math.max(4.5, Math.min(7, this.rowH * 0.22));
    fs.forEach((f, i) => {
      const x = this.fx(shown[i]);
      if (x < this.labelW - r || x > this.W + r) return;
      const sel = this.isSel("keys", row.id, f);
      g.fillStyle = sel ? C.ink : col;
      g.strokeStyle = sel ? col : "rgba(0,0,0,.45)"; g.lineWidth = sel ? 2.5 : 1;
      g.beginPath(); g.moveTo(x, cy - r); g.lineTo(x + r, cy); g.lineTo(x, cy + r); g.lineTo(x - r, cy); g.closePath(); g.fill(); g.stroke();
      g.lineWidth = 1;
    });
  }
  segEaseName(row, f) {
    const e = this.app.segEase(row.id, f);
    return e ? e.n : "linear";
  }

  drawHolds(g, y, C) {
    const p = this.app.p;
    const act = this.act && this.act.kind === "hold" && this.act.moved ? this.act : null;
    for (const h of p.holds) {
      let s = h.s, e = h.e;
      if (act && act.id === h.id) { s = act.s; e = act.e; }
      const a = this.fx(s), b = this.fx(e);
      if (b < this.labelW || a > this.W) continue;
      const sel = this.app.sel && this.app.sel.kind === "hold" && this.app.sel.id === h.id;
      g.fillStyle = C.hold; g.globalAlpha = sel ? 0.55 : 0.32;
      g.fillRect(a, y + 4, b - a, this.rowH - 8);
      g.globalAlpha = 1;
      // steps drawn as a staircase line
      g.strokeStyle = C.hold; g.lineWidth = 1.5; g.beginPath();
      const top = y + 6, bot = y + this.rowH - 6;
      for (let f = s; f < e; f += h.n) { const x0 = this.fx(f), x1 = this.fx(Math.min(e, f + h.n)); g.moveTo(x0, bot); g.lineTo(x0, top); g.lineTo(x1, top); }
      g.stroke(); g.lineWidth = 1;
      if (sel) { g.fillStyle = C.ink; for (const x of [a, b]) g.fillRect(x - 2, y + 3, 4, this.rowH - 6); }
      g.fillStyle = C.ink; g.font = "11px var(--font-ui), system-ui";
      if (b - a > 26) g.fillText(`ทีละ ${h.n}`, a + 5, y + this.rowH / 2);
    }
  }

  drawEvents(g, y, C) {
    const p = this.app.p;
    const act = this.act && this.act.kind === "event" && this.act.moved ? this.act : null;
    const lanes = [];
    this.evHits = new Map();
    const items = [...p.events].sort((a, b) => a.f - b.f);
    for (const e of items) {
      const f = act && act.id === e.id ? act.f : e.f;
      const a = this.fx(f), w = Math.max(18, eventSeconds(e) * p.fps * this.zoom);
      let lane = lanes.findIndex((end) => end < a);
      if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = a + w + 2;
      const nl = Math.min(2, lane), hh = (this.rowH - 6) / (lanes.length > 1 ? 2 : 1);
      const yy = y + 3 + (nl % 2) * hh;
      const sel = this.app.sel && this.app.sel.kind === "event" && this.app.sel.id === e.id;
      g.fillStyle = C.fx; g.globalAlpha = sel ? 0.95 : 0.6;
      this.rr(g, a, yy, w, hh - 2, 4); g.fill(); g.globalAlpha = 1;
      if (sel) { g.strokeStyle = C.ink; g.lineWidth = 2; this.rr(g, a, yy, w, hh - 2, 4); g.stroke(); g.lineWidth = 1; }
      g.fillStyle = "#1a1012"; g.font = "11px var(--font-ui), system-ui";
      if (w > 30) g.fillText(this.fitText(g, EV_LABEL[e.type], w - 8), a + 5, yy + (hh - 2) / 2);
      this.evHits.set(e.id, [a, yy, w, hh - 2]);
    }
  }
  rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  // ------------------------------------------------------------------ hit testing
  hit(x, y) {
    if (y < this.rulerH) return { kind: "ruler" };
    const rows = this.rows();
    const i = Math.floor((y - this.rulerH + (this.expanded ? this.vscroll : 0)) / this.rowH);
    const row = rows[i];
    if (!row) return { kind: "none" };
    if (x < this.labelW) return { kind: "label", row };
    const p = this.app.p;
    if (row.kind === "hold") {
      for (const h of [...p.holds].reverse()) {
        const a = this.fx(h.s), b = this.fx(h.e);
        if (Math.abs(x - a) < 10 && x < b) return { kind: "hold", h, part: "s", row };
        if (Math.abs(x - b) < 10) return { kind: "hold", h, part: "e", row };
        if (x > a && x < b) return { kind: "hold", h, part: "body", row };
      }
      return { kind: "empty", row };
    }
    if (row.kind === "ev") {
      for (const e of [...p.events].reverse()) {
        const r = this.evHits && this.evHits.get(e.id);
        if (r && x >= r[0] - 4 && x <= r[0] + r[2] + 4 && y >= r[1] - 4 && y <= r[1] + r[3] + 4) return { kind: "event", e, row };
      }
      return { kind: "empty", row };
    }
    const fs = this.rowKeys(row);
    let best = null, bd = 13;
    for (const f of fs) { const d = Math.abs(this.fx(f) - x); if (d < bd) { bd = d; best = f; } }
    if (best !== null) return { kind: "key", row, f: best };
    for (let k = 0; k < fs.length - 1; k++) if (x > this.fx(fs[k]) && x < this.fx(fs[k + 1])) return { kind: "seg", row, f: fs[k] };
    return { kind: "empty", row };
  }

  // ------------------------------------------------------------------ input
  local(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  down(e) {
    this.cv.setPointerCapture(e.pointerId);
    const [x, y] = this.local(e);
    this.ptr.set(e.pointerId, { x, y, sx: x, sy: y });
    if (this.ptr.size === 2) {
      clearTimeout(this.lp);
      const [a, b] = [...this.ptr.values()];
      this.act = { kind: "pinch", d: Math.abs(a.x - b.x) || 1, f: this.xf((a.x + b.x) / 2) };
      return;
    }
    if (this.ptr.size > 2) return;
    const h = this.hit(x, y);
    this.act = { kind: "press", h, x, y, sx: x, sy: y, scroll: this.scroll, vscroll: this.vscroll, moved: false };
    if (h.kind === "ruler") { this.act.kind = "scrub"; this.app.setFrame(Math.round(Math.max(0, Math.min(this.app.p.length, this.xf(x))))); return; }
    clearTimeout(this.lp);
    if (h.kind === "key" || h.kind === "event" || h.kind === "seg" || h.kind === "hold") {
      this.lp = setTimeout(() => { if (this.act && !this.act.moved && this.act.kind === "press") { this.act.kind = "done"; this.app.contextMenu(h, e.clientX, e.clientY); } }, 480);
    }
  }
  move(e) {
    const P = this.ptr.get(e.pointerId);
    if (!P) return;
    const [x, y] = this.local(e);
    P.x = x; P.y = y;
    const a = this.act;
    if (!a) return;
    if (a.kind === "pinch" && this.ptr.size >= 2) {
      const [p1, p2] = [...this.ptr.values()];
      const d = Math.abs(p1.x - p2.x) || 1;
      this.autoFit = false;
      this.zoom = Math.max(2, Math.min(60, this.zoom * (d / a.d)));
      a.d = d;
      const mx = (p1.x + p2.x) / 2;
      this.scroll = a.f - (mx - this.labelW) / this.zoom;
      this.clampScroll(); this.draw();
      return;
    }
    if (a.kind === "scrub") { this.app.setFrame(Math.round(Math.max(0, Math.min(this.app.p.length, this.xf(x))))); return; }
    const dist = Math.hypot(x - a.sx, y - a.sy);
    if (a.kind === "press" && dist > 7) {
      clearTimeout(this.lp);
      const h = a.h;
      if (h.kind === "key") {
        if (!this.isSel("keys", h.row.id, h.f)) this.app.select({ kind: "keys", items: [{ row: h.row.id, f: h.f }] }, false);
        a.kind = "keys"; a.df = 0;
      } else if (h.kind === "event") {
        this.app.select({ kind: "event", id: h.e.id }, false);
        a.kind = "event"; a.id = h.e.id; a.f0 = h.e.f; a.f = h.e.f;
      } else if (h.kind === "hold") {
        this.app.select({ kind: "hold", id: h.h.id }, false);
        a.kind = "hold"; a.id = h.h.id; a.part = h.part; a.s0 = h.h.s; a.e0 = h.h.e; a.s = h.h.s; a.e = h.h.e; a.n = h.h.n;
      } else a.kind = "pan";
    }
    const dfr = Math.round((x - a.sx) / this.zoom);
    if (a.kind === "keys") { a.moved = true; a.df = dfr; this.draw(); }
    else if (a.kind === "event") { a.moved = true; a.f = Math.max(0, a.f0 + dfr); this.draw(); }
    else if (a.kind === "hold") {
      a.moved = true;
      const L = this.app.p.length;
      if (a.part === "body") { const w = a.e0 - a.s0; a.s = Math.max(0, Math.min(L - w, a.s0 + dfr)); a.e = a.s + w; }
      else if (a.part === "s") a.s = Math.max(0, Math.min(a.e0 - 2, a.s0 + dfr));
      else a.e = Math.max(a.s0 + 2, Math.min(L, a.e0 + dfr));
      this.draw();
    } else if (a.kind === "pan") {
      this.autoFit = false;
      this.scroll = a.scroll - (x - a.sx) / this.zoom;
      if (this.expanded) this.vscroll = a.vscroll - (y - a.sy);
      this.clampScroll(); this.draw();
    }
  }
  up(e, cancel = false) {
    clearTimeout(this.lp);
    this.ptr.delete(e.pointerId);
    const a = this.act;
    if (!a) return;
    if (a.kind === "pinch") { if (!this.ptr.size) this.act = null; else this.act = { kind: "done" }; return; }
    if (this.ptr.size) return;
    this.act = null;
    if (cancel) { this.draw(); return; }
    if (a.kind === "keys" && a.moved && a.df) this.app.moveSelectedKeys(a.df);
    else if (a.kind === "event" && a.moved && a.f !== a.f0) this.app.moveEvent(a.id, a.f);
    else if (a.kind === "hold" && a.moved) this.app.setHold(a.id, a.s, a.e);
    else if (a.kind === "press") this.tap(a.h, a.x);
    this.draw();
  }
  tap(h, x) {
    const app = this.app;
    if (h.kind === "key") {
      const item = { row: h.row.id, f: h.f };
      if (app.multi && app.sel && app.sel.kind === "keys") {
        const has = app.sel.items.some((i) => i.row === item.row && i.f === item.f);
        app.select({ kind: "keys", items: has ? app.sel.items.filter((i) => !(i.row === item.row && i.f === item.f)) : [...app.sel.items, item] });
      } else { app.select({ kind: "keys", items: [item] }); app.setFrame(h.f); }
    } else if (h.kind === "seg") {
      const item = { row: h.row.id, f: h.f };
      if (app.multi && app.sel && app.sel.kind === "seg") {
        const has = app.sel.items.some((i) => i.row === item.row && i.f === item.f);
        app.select({ kind: "seg", items: has ? app.sel.items.filter((i) => !(i.row === item.row && i.f === item.f)) : [...app.sel.items, item] });
      } else app.select({ kind: "seg", items: [item] });
    } else if (h.kind === "event") { app.select({ kind: "event", id: h.e.id }); app.setFrame(Math.min(app.p.length, h.e.f)); }
    else if (h.kind === "hold") app.select({ kind: "hold", id: h.h.id });
    else if (h.kind === "label" && h.row.kind === "bone") app.selectBone(h.row.bone === app.selectedBone ? null : h.row.bone);
    else if (h.kind === "label" && h.row.kind === "sum" && app.selectedBone) app.selectBone(null);
    else if (h.kind === "empty") {
      app.select(null);
      app.setFrame(Math.round(Math.max(0, Math.min(app.p.length, this.xf(x)))));
    }
  }
  wheel(e) {
    e.preventDefault();
    this.autoFit = false;
    if (e.ctrlKey || e.metaKey) {
      const [x] = this.local(e);
      const f = this.xf(x);
      this.zoom = Math.max(2, Math.min(60, this.zoom * Math.exp(-e.deltaY * 0.004)));
      this.scroll = f - (x - this.labelW) / this.zoom;
    } else {
      this.scroll += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (this.expanded && !e.shiftKey ? 0 : e.deltaY)) / this.zoom;
      if (this.expanded && !e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) this.vscroll += e.deltaY;
    }
    this.clampScroll(); this.draw();
  }
}
