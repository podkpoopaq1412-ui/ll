// Effect painter: a full-screen pixel editor for frame-by-frame effect animation.
// Two layers per frame: normal paint and glow paint (glow gets a soft light baked round it).
// One finger draws with the current tool, two fingers pan and zoom, a loupe follows the finger when zoomed out.
import { h, toast, dialog } from "../util.js";
import { icon } from "../icons.js";
import { DRAW_SIZES, DRAW_FPS, ANCHORS, maxFrames, blankFrame, haloOf, bakeFrame, decodeDrawn, encodeDrawn } from "./drawdata.js";

const NORMAL = [
  "#0c0d12", "#2b2d3a", "#55586a", "#8a8ea0", "#c4c8d4", "#ffffff",
  "#3a0a06", "#7a1a08", "#c43c0c", "#f07a1a", "#ffc23a", "#fff2a0",
  "#0a1a3a", "#1a4a8a", "#3a8ad0", "#7ac8f0", "#c8f0ff",
  "#1a0a3a", "#4a1a8a", "#8a3ad0", "#c07af0", "#f0c8ff",
  "#0a2a0a", "#1a5a1a", "#3a9a2a", "#7ad04a", "#c8f07a",
  "#3a0010", "#7a0a20", "#c01a30", "#f04a5a",
  "#5a3a0a", "#a8701a", "#e0b03a", "#ffe07a",
  "#0a0612", "#1e1430", "#3a2850", "#5a4a7a",
  "#2a1a0a", "#5a3a1a", "#8a6a3a", "#c0a070",
];
const GLOW = ["#ff3b3b", "#ff7a1a", "#ffd21a", "#b6ff2a", "#3bff6a", "#2affd2", "#2ad2ff", "#3b8aff", "#6a5aff", "#b03bff", "#ff3bd2", "#ff7ab6", "#fff2c0", "#ffffff"];
const TOOLS = [
  ["pen", "pencil", "ดินสอ"], ["erase", "eraser", "ยางลบ"], ["fill", "fill", "ถังสี"], ["line", "line", "เส้นตรง"],
  ["rect", "rect", "สี่เหลี่ยม"], ["ellipse", "ellipse", "วงกลม"], ["spray", "scatter", "สเปรย์"], ["light", "sun", "ทำให้สว่าง"],
  ["dark", "moon", "ทำให้มืด"], ["pick", "picker", "ดูดสี"], ["shift", "move", "เลื่อนภาพในเฟรม"], ["hand", "hand", "เลื่อนจอ"],
];
const TOGGLES = [["mirrorX", "flipH", "วาดสะท้อนซ้ายขวา"], ["mirrorY", "flipV", "วาดสะท้อนบนล่าง"], ["dither", "dither", "ลายตาราง"], ["onion", "onion", "เห็นเฟรมก่อนหน้าจาง ๆ"], ["grid", "grid", "เส้นตาราง"]];
const KEYS = { b: "pen", p: "pen", e: "erase", g: "fill", l: "line", u: "rect", o: "ellipse", s: "spray", i: "pick", m: "shift", h: "hand" };
const hex2 = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const toHex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const SHAPES = new Set(["line", "rect", "ellipse"]);
const BYTES_CAP = 160e6;   // undo memory

// ------------------------------------------------------------------ new drawing: size, speed, anchor
export async function newDrawing() {
  const st = { w: 64, h: 64, fps: 20, anchor: "ground" };
  const body = h("div", { class: "drawnew" });
  const info = h("p", { class: "hint" });
  const group = (label, list, key, fmt = (v) => String(v)) => {
    const row = h("div", { class: "chiprow wrap" });
    const draw = () => { row.innerHTML = ""; for (const v of list) { const id = typeof v === "object" ? v.id : v; row.append(h("button", { class: `chip small ${st[key] === id ? "on" : ""}`, onclick: () => { st[key] = id; draw(); upd(); } }, typeof v === "object" ? v.label : fmt(v))); } };
    draw();
    body.append(h("div", { class: "subhead" }, label), row);
  };
  const upd = () => { info.textContent = `ผืน ${st.w}×${st.h} ช่อง · ${st.fps} ภาพ/วิ · ใส่ได้สูงสุด ${maxFrames(st.w, st.h, st.fps)} เฟรม${st.w * st.h >= 512 * 512 ? " · ผืนใหญ่ เครื่องอาจช้า" : ""}`; };
  group("ความกว้าง (ช่อง)", DRAW_SIZES, "w");
  group("ความสูง (ช่อง)", DRAW_SIZES, "h");
  group("ความเร็ว (ภาพต่อวินาที)", DRAW_FPS, "fps");
  group("จุดยึดของเอฟเฟค", ANCHORS, "anchor");
  body.append(info, h("p", { class: "hint" }, "ในเกม 20 ช่อง = 1 บล็อก ปรับขนาดในเกมได้ทีหลัง"));
  upd();
  const v = await dialog({ title: "วาดเอฟเฟคใหม่", body, buttons: [{ label: "ยกเลิก", value: null }, { label: "เริ่มวาด", value: "ok", primary: true }] });
  if (v !== "ok") return null;
  const A = ANCHORS.find((a) => a.id === st.anchor);
  return { kind: "drawn", w: st.w, h: st.h, fps: st.fps, anchor: A.id, origin: A.at(st.w, st.h), glow: { r: 3, k: 1.4 }, frames: [], rev: 0 };
}

// frames from any pixel source (pixelfx or an image) as a drawing to paint over
export function drawingFrom(F) {
  const frames = F.frames.map((d) => ({ c: new Uint8ClampedArray(d), g: new Uint8ClampedArray(d.length) }));
  const fps = DRAW_FPS.reduce((b, v) => (Math.abs(v - F.fps) < Math.abs(b - F.fps) ? v : b), 20);
  return { src: { kind: "drawn", w: F.w, h: F.h, fps, anchor: "ground", origin: [...F.origin], glow: { r: 3, k: 1.4 }, frames: [], rev: 0 }, frames };
}

// ------------------------------------------------------------------ the painter
// texture: true paints one picture (a model's skin) with no frames or glow, guide = [[x, y, w, h], ...] outlines to show.
export async function openPainter(src, { title = "วาดเอฟเฟค", frames = null, texture = false, guide = null } = {}) {
  const fr = frames || (await decodeDrawn(src));
  return new Promise((resolve) => { new Painter(src, fr.length ? fr : [blankFrame(src.w, src.h)], title, resolve, { texture, guide }); });
}

class Painter {
  constructor(src, frames, title, resolve, { texture = false, guide = null } = {}) {
    this.texMode = texture; this.guide = guide || []; this.showGuide = !!(guide && guide.length);
    this.src = src; this.W = src.w; this.H = src.h; this.frames = frames; this.cur = 0; this.title = title; this.resolve = resolve;
    this.tool = "pen"; this.size = 1; this.alpha = 1; this.color = [255, 194, 58]; this.glowMode = false; this.fillShape = false;
    this.mirrorX = false; this.mirrorY = false; this.dither = false; this.onion = false; this.grid = true; this.bg = "dark";
    this.undo = []; this.redo = []; this.dirtySave = false; this.playing = false;
    this.zoom = 8; this.panX = 0; this.panY = 0; this.P = new Map();
    this.mk();
    this.build();
    this.showFrame(0);
    requestAnimationFrame(() => { this.resize(); this.fit(); });
  }

  // W×H work canvases: halo, colour, glow, onion, preview overlay
  mk() {
    const c = () => { const e = document.createElement("canvas"); e.width = this.W; e.height = this.H; return e; };
    this.cH = c(); this.cC = c(); this.cG = c(); this.cO = c(); this.cV = c(); this.tmp = c();
    this.ov = new Uint8ClampedArray(this.W * this.H * 4);
    this.mask = new Uint8Array(this.W * this.H);
  }
  get f() { return this.frames[this.cur]; }

  build() {
    const root = (this.root = h("div", { id: "fxdraw", role: "dialog", "aria-label": "วาดเอฟเฟค" }));
    const ib = (ic, label, run, cls = "") => h("button", { class: `iconbtn ${cls}`, title: label, "aria-label": label, html: icon(ic), onclick: run });
    // top
    this.infoEl = h("span", { class: "dinfo" });
    this.zoomBtn = h("button", { class: "chip small", title: "พอดีจอ", onclick: () => this.fit() });
    this.undoBtn = ib("undo", "เลิกทำ", () => this.doUndo());
    this.redoBtn = ib("redo", "ทำซ้ำ", () => this.doRedo());
    const top = h("div", { class: "dtop" }, ib("close", "ออก", () => this.exit()), h("b", {}, this.title), this.infoEl, h("span", { class: "grow" }),
      this.undoBtn, this.redoBtn, this.zoomBtn, ib("gear", "ตั้งค่าผืนวาด", () => this.settings()),
      h("button", { class: "btn primary small", onclick: () => this.finish() }, "เสร็จ"));
    // tool rail
    this.rail = h("div", { class: "drail" });
    // stage
    this.cv = h("canvas", { class: "dcv" });
    this.stage = h("div", { class: "dstage" }, this.cv);
    // bottom: options, palette, frames
    this.opts = h("div", { class: "dopts" });
    this.pal = h("div", { class: "dpal" });
    this.strip = h("div", { class: "dstrip" });
    this.stripBar = h("div", { class: "dframes" });
    root.append(top, h("div", { class: "dmid" }, this.rail, this.stage), h("div", { class: "dbot" }, this.opts, this.pal, this.stripBar));
    if (this.texMode) this.stripBar.hidden = true;
    document.body.append(root);
    this.ctx = this.cv.getContext("2d");
    this.renderRail(); this.renderOpts(); this.renderPal(); this.renderStrip();
    this.bind();
  }
  renderRail() {
    const r = this.rail; r.innerHTML = "";
    for (const [id, ic, label] of TOOLS) r.append(h("button", { class: `iconbtn ${this.tool === id ? "on" : ""}`, title: label, "aria-label": label, "aria-pressed": String(this.tool === id), html: icon(ic), onclick: () => { this.tool = id; this.renderRail(); this.renderOpts(); } }));
    r.append(h("span", { class: "dsep" }));
    const toggles = this.texMode ? [...TOGGLES.filter((t) => t[0] !== "onion"), ...(this.guide.length ? [["showGuide", "model", "เส้นแบ่งหน้าผิวโมเดล"]] : [])] : TOGGLES;
    for (const [k, ic, label] of toggles) r.append(h("button", { class: `iconbtn ${this[k] ? "on" : ""}`, title: label, "aria-label": label, "aria-pressed": String(!!this[k]), html: icon(ic), onclick: () => { this[k] = !this[k]; if (k === "onion") this.syncOnion(); this.renderRail(); this.draw(); } }));
  }
  renderOpts() {
    const o = this.opts; o.innerHTML = "";
    const colIn = h("input", { type: "color", value: toHex(this.color), "aria-label": "เลือกสีเอง" });
    colIn.addEventListener("input", () => { this.color = hex2(colIn.value); this.renderOpts(); this.renderPal(); });
    const chip = h("label", { class: `dcol ${this.glowMode ? "glow" : ""}`, title: "เลือกสีเอง", style: { cssText: `--c:${toHex(this.color)}` } }, colIn);
    const glow = h("button", { class: `chip small ${this.glowMode ? "on" : ""}`, title: "สีเรืองแสง", onclick: () => { this.glowMode = !this.glowMode; this.renderOpts(); this.renderPal(); } }, h("span", { class: "dic", html: icon("glow") }), "เรืองแสง");
    const slider = (label, min, max, step, get, set, fmt) => {
      const out = h("span", { class: "sval" }, fmt(get()));
      const el = h("input", { class: "slide", type: "range", min, max, step, value: get(), "aria-label": label });
      el.addEventListener("input", () => { set(parseFloat(el.value)); out.textContent = fmt(get()); });
      return h("div", { class: "dsl" }, h("span", { class: "dlab" }, label), el, out);
    };
    o.append(chip, ...(this.texMode ? [] : [glow]),
      slider("ขนาด", 1, 64, 1, () => this.size, (v) => { this.size = v; }, (v) => `${v}`),
      slider("ทึบ", 0.05, 1, 0.05, () => this.alpha, (v) => { this.alpha = v; }, (v) => `${Math.round(v * 100)}%`));
    if (SHAPES.has(this.tool) && this.tool !== "line") o.append(h("button", { class: `chip small ${this.fillShape ? "on" : ""}`, onclick: () => { this.fillShape = !this.fillShape; this.renderOpts(); } }, this.fillShape ? "ทึบ" : "เส้นขอบ"));
  }
  renderPal() {
    const p = this.pal; p.innerHTML = "";
    const cur = toHex(this.color);
    const sw = (c, glow) => h("button", { class: `dsw ${glow ? "glow" : ""} ${cur === c && this.glowMode === glow ? "on" : ""}`, style: { cssText: `--c:${c}` }, title: glow ? "สีเรืองแสง" : "สี", "aria-label": c,
      onclick: () => { this.color = hex2(c); this.glowMode = glow; if (this.tool === "erase" || this.tool === "pick" || this.tool === "hand" || this.tool === "shift") this.tool = "pen"; this.renderRail(); this.renderOpts(); this.renderPal(); } });
    if (!this.texMode) {
      p.append(h("span", { class: "dlab" }, "เรืองแสง"));
      for (const c of GLOW) p.append(sw(c, true));
      p.append(h("span", { class: "dlab" }, "ปกติ"));
    }
    for (const c of NORMAL) p.append(sw(c, false));
  }
  renderStrip() {
    const b = this.stripBar; b.innerHTML = "";
    const ib = (ic, label, run) => h("button", { class: "iconbtn", title: label, "aria-label": label, html: icon(ic), onclick: run });
    this.playBtn = ib(this.playing ? "pause" : "play", "เล่น/หยุด", () => this.togglePlay());
    const fps = h("button", { class: "chip small", title: "ภาพต่อวินาที", onclick: (ev) => this.pickFps(ev) }, `${this.src.fps} ภาพ/วิ`);
    this.strip.innerHTML = "";
    this.thumbs = this.frames.map((F, i) => {
      const c = h("canvas", { width: 48, height: 48 });
      const el = h("button", { class: `dthumb ${i === this.cur ? "on" : ""}`, title: `เฟรม ${i + 1}`, "aria-label": `เฟรม ${i + 1}`, onclick: () => { this.stop(); this.showFrame(i); } }, c, h("span", {}, String(i + 1)));
      this.strip.append(el);
      this.paintThumb(i, c);
      return { el, c };
    });
    b.append(this.playBtn, fps, this.strip,
      ib("plus", "เฟรมว่างใหม่", () => this.addFrame(false)), ib("dup", "ทำซ้ำเฟรมนี้", () => this.addFrame(true)),
      ib("prev", "ย้ายเฟรมไปซ้าย", () => this.moveFrame(-1)), ib("next", "ย้ายเฟรมไปขวา", () => this.moveFrame(1)),
      ib("reset", "ล้างเฟรมนี้", () => this.clearFrame()), ib("trash", "ลบเฟรม", () => this.delFrame()));
    this.updInfo();
    const on = this.thumbs[this.cur];
    if (on) on.el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  updInfo() {
    this.infoEl.textContent = this.texMode ? `${this.W}×${this.H}` : `${this.W}×${this.H} · เฟรม ${this.cur + 1}/${this.frames.length}`;
    this.zoomBtn.textContent = `×${this.zoom >= 10 ? Math.round(this.zoom) : Math.round(this.zoom * 10) / 10}`;
    this.undoBtn.disabled = !this.undo.length; this.redoBtn.disabled = !this.redo.length;
  }
  paintThumb(i, c) {
    const F = this.frames[i]; if (!F || !c) return;
    const t = this.tmp, g = t.getContext("2d"), W = this.W, H = this.H;
    g.clearRect(0, 0, W, H);
    g.putImageData(new ImageData(F.c, W, H), 0, 0);
    const x = c.getContext("2d"); x.clearRect(0, 0, 48, 48); x.imageSmoothingEnabled = W > 48;
    const k = Math.min(48 / W, 48 / H), w = W * k, hh = H * k;
    x.drawImage(t, (48 - w) / 2, (48 - hh) / 2, w, hh);
    g.clearRect(0, 0, W, H); g.putImageData(new ImageData(F.g, W, H), 0, 0);
    x.drawImage(t, (48 - w) / 2, (48 - hh) / 2, w, hh);
  }
  thumbNow() { clearTimeout(this._tt); this._tt = setTimeout(() => { const T = this.thumbs[this.cur]; if (T) this.paintThumb(this.cur, T.c); }, 120); }

  // ---------------------------------------------------------------- frames
  showFrame(i) {
    this.cur = Math.max(0, Math.min(this.frames.length - 1, i));
    this.syncLayers(); this.syncOnion();
    if (this.thumbs) this.thumbs.forEach((T, k) => T.el.classList.toggle("on", k === this.cur));
    const on = this.thumbs && this.thumbs[this.cur];
    if (on) on.el.scrollIntoView({ block: "nearest", inline: "nearest" });
    this.updInfo(); this.draw();
  }
  syncLayers(r = null) {
    const W = this.W, H = this.H, F = this.f;
    const put = (cv, d) => { const g = cv.getContext("2d"); if (r) { g.clearRect(r[0], r[1], r[2], r[3]); g.putImageData(new ImageData(d, W, H), 0, 0, r[0], r[1], r[2], r[3]); } else { g.clearRect(0, 0, W, H); g.putImageData(new ImageData(d, W, H), 0, 0); } };
    put(this.cC, F.c); put(this.cG, F.g);
    if (!r) this.syncHalo();
  }
  syncHalo() {
    const F = this.f, g = this.cH.getContext("2d");
    if (F.halo === undefined) F.halo = haloOf(F.g, this.W, this.H, this.src.glow);
    g.clearRect(0, 0, this.W, this.H);
    if (F.halo) g.putImageData(new ImageData(F.halo, this.W, this.H), 0, 0);
  }
  syncOnion() {
    const g = this.cO.getContext("2d"); g.clearRect(0, 0, this.W, this.H);
    if (!this.onion || this.cur === 0) return;
    const P = this.frames[this.cur - 1];
    g.putImageData(new ImageData(bakeFrame(P.c, P.g, this.W, this.H, this.src.glow), this.W, this.H), 0, 0);
  }
  maxN() { return maxFrames(this.W, this.H, this.src.fps); }
  pushFrames() { this.pushUndo({ t: "frames", list: this.frames.slice(), cur: this.cur }); }
  addFrame(copy) {
    if (this.frames.length >= this.maxN()) { toast(`ผืนขนาดนี้ใส่ได้สูงสุด ${this.maxN()} เฟรม`, "warn"); return; }
    this.stop(); this.pushFrames();
    const F = copy ? { c: this.f.c.slice(), g: this.f.g.slice() } : blankFrame(this.W, this.H);
    this.frames.splice(this.cur + 1, 0, F);
    this.dirtySave = true; this.cur++; this.renderStrip(); this.showFrame(this.cur);
  }
  delFrame() {
    this.stop();
    if (this.frames.length <= 1) { this.clearFrame(); return; }
    this.pushFrames(); this.frames.splice(this.cur, 1); this.dirtySave = true;
    this.renderStrip(); this.showFrame(Math.min(this.cur, this.frames.length - 1));
  }
  moveFrame(d) {
    const j = this.cur + d; if (j < 0 || j >= this.frames.length) return;
    this.stop(); this.pushFrames();
    const [F] = this.frames.splice(this.cur, 1); this.frames.splice(j, 0, F); this.dirtySave = true;
    this.cur = j; this.renderStrip(); this.showFrame(j);
  }
  clearFrame() {
    this.beginPx(); this.f.c.fill(0); this.f.g.fill(0); this.endPx(true);
  }
  pickFps(ev) {
    const r = ev.currentTarget.getBoundingClientRect();
    const menu = h("div", { class: "menu", style: { left: `${r.left}px`, bottom: `${innerHeight - r.top + 6}px` } });
    const scrim = h("div", { class: "menuscrim", onclick: () => { scrim.remove(); menu.remove(); } });
    for (const v of DRAW_FPS) menu.append(h("button", { class: `menuitem ${v === this.src.fps ? "on" : ""}`, onclick: () => {
      scrim.remove(); menu.remove();
      if (this.frames.length > maxFrames(this.W, this.H, v)) { toast(`ที่ ${v} ภาพ/วิ ใส่ได้ ${maxFrames(this.W, this.H, v)} เฟรม ลบเฟรมก่อน`, "warn"); return; }
      this.src.fps = v; this.dirtySave = true; this.renderStrip();
    } }, `${v} ภาพต่อวินาที`));
    document.body.append(scrim, menu);
  }
  togglePlay() { if (this.playing) this.stop(); else this.play(); }
  play() {
    if (this.frames.length < 2) { toast("เพิ่มเฟรมอย่างน้อย 2 เฟรมก่อนเล่น"); return; }
    this.playing = true; this.t0 = performance.now(); this.f0 = this.cur; this.playBtn.innerHTML = icon("pause");
    const step = (ts) => {
      if (!this.playing) return;
      const i = (this.f0 + Math.floor(((ts - this.t0) / 1000) * this.src.fps)) % this.frames.length;
      if (i !== this.cur) this.showFrame(i);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  stop() { if (!this.playing) return; this.playing = false; cancelAnimationFrame(this.raf); if (this.playBtn) this.playBtn.innerHTML = icon("play"); }

  // ---------------------------------------------------------------- undo
  pushUndo(e) {
    this.undo.push(e); this.redo = [];
    let bytes = 0;
    for (let i = this.undo.length - 1; i >= 0; i--) { const u = this.undo[i]; bytes += u.t === "px" ? u.c.length * 2 : 64; if (bytes > BYTES_CAP) { this.undo.splice(0, i + 1); break; } }
    this.updInfo();
  }
  swap(e) {
    if (e.t === "px") {
      const now = { c: e.f.c.slice(), g: e.f.g.slice() };
      e.f.c.set(e.c); e.f.g.set(e.g); e.c = now.c; e.g = now.g; e.f.halo = undefined;
      const i = this.frames.indexOf(e.f);
      if (i >= 0) { this.cur = i; this.renderStrip(); this.showFrame(i); }
    } else {
      const now = this.frames.slice(), c = this.cur;
      this.frames.length = 0; this.frames.push(...e.list); e.list = now; const k = e.cur; e.cur = c;
      this.renderStrip(); this.showFrame(Math.min(k, this.frames.length - 1));
    }
    this.dirtySave = true;
  }
  doUndo() { this.stop(); const e = this.undo.pop(); if (!e) return; this.swap(e); this.redo.push(e); this.updInfo(); }
  doRedo() { this.stop(); const e = this.redo.pop(); if (!e) return; this.swap(e); this.undo.push(e); this.updInfo(); }

  // ---------------------------------------------------------------- painting
  beginPx() { this.before = { c: this.f.c.slice(), g: this.f.g.slice() }; this.mask.fill(0); this.bb = [1e9, 1e9, -1, -1]; }
  endPx(force = false) {
    const b = this.before; this.before = null;
    if (!b || (!force && this.bb[2] < 0)) return;
    this.pushUndo({ t: "px", f: this.f, c: b.c, g: b.g });
    this.f.halo = undefined; this.syncLayers(); this.syncOnion(); this.dirtySave = true; this.thumbNow(); this.draw();
  }
  cancelPx() { const b = this.before; if (!b) return; this.f.c.set(b.c); this.f.g.set(b.g); this.before = null; this.op = null; this.ov.fill(0); this.syncPreview(); this.syncLayers(); this.draw(); }
  stampOffs() {
    const s = Math.max(1, this.size | 0);
    if (this._so && this._so.s === s) return this._so.o;
    const o = [], c = (s - 1) / 2, R = (s / 2) * (s / 2) + 0.3;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) if (s < 3 || (i - c) * (i - c) + (j - c) * (j - c) <= R) o.push([i - Math.floor(c), j - Math.floor(c)]);
    this._so = { s, o }; return o;
  }
  mirrors(x, y) {
    const W = this.W, H = this.H, p = [[x, y]];
    if (this.mirrorX) p.push([W - 1 - x, y]);
    if (this.mirrorY) p.push([x, H - 1 - y]);
    if (this.mirrorX && this.mirrorY) p.push([W - 1 - x, H - 1 - y]);
    return p;
  }
  // one cell of the current tool (once per stroke per cell)
  cell(x, y, tool = this.tool) {
    const W = this.W, H = this.H;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    if (this.dither && (tool === "pen" || tool === "fill" || SHAPES.has(tool)) && ((x + y) & 1)) return;
    const k = y * W + x; if (this.mask[k]) return; this.mask[k] = 1;
    const i = k * 4, F = this.f, a = this.alpha, bb = this.bb;
    if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y;
    if (tool === "erase") { for (const d of [F.c, F.g]) d[i + 3] = a >= 1 ? 0 : d[i + 3] * (1 - a); return; }
    if (tool === "light" || tool === "dark") {
      const m = tool === "light" ? 1 + 0.3 * a : 1 - 0.3 * a;
      for (const d of [F.c, F.g]) if (d[i + 3]) for (let q = 0; q < 3; q++) d[i + q] = tool === "light" ? d[i + q] * m + 18 * a : d[i + q] * m;
      return;
    }
    const d = this.glowMode ? F.g : F.c, [r, g, b] = this.color;
    if (a >= 1) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; if (!this.glowMode) F.g[i + 3] = 0; return; }
    const da = d[i + 3] / 255, oa = a + da * (1 - a);
    d[i] = (r * a + d[i] * da * (1 - a)) / oa; d[i + 1] = (g * a + d[i + 1] * da * (1 - a)) / oa; d[i + 2] = (b * a + d[i + 2] * da * (1 - a)) / oa; d[i + 3] = oa * 255;
  }
  stamp(x, y, tool) { for (const [px, py] of this.mirrors(x, y)) for (const [dx, dy] of this.stampOffs()) this.cell(px + dx, py + dy, tool); }
  lineCells(x0, y0, x1, y1, fn) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (;;) { fn(x0, y0); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  spray(x, y) {
    const r = Math.max(1, this.size / 2 + 0.5), n = Math.max(1, Math.round(this.size * this.size * 0.12));
    for (let q = 0; q < n; q++) {
      const t = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
      const cx = Math.round(x + Math.cos(t) * d), cy = Math.round(y + Math.sin(t) * d);
      for (const [px, py] of this.mirrors(cx, cy)) this.cell(px, py, "pen");
    }
  }
  // shape cells for line / rect / ellipse between two cells
  shapeCells(a, b, fn) {
    const t = this.tool;
    if (t === "line") { this.lineCells(a[0], a[1], b[0], b[1], fn); return; }
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    if (t === "rect") {
      if (this.fillShape) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fn(x, y); return; }
      for (let x = x0; x <= x1; x++) { fn(x, y0); fn(x, y1); }
      for (let y = y0; y <= y1; y++) { fn(x0, y); fn(x1, y); }
      return;
    }
    const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
    const ins = (x, y) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1.0001;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!ins(x, y)) continue;
      if (this.fillShape || !ins(x - 1, y) || !ins(x + 1, y) || !ins(x, y - 1) || !ins(x, y + 1)) fn(x, y);
    }
  }
  // preview of a shape before it is committed
  previewShape(a, b) {
    const ov = this.ov, W = this.W, H = this.H, [r, g, bl] = this.color, al = Math.round(this.alpha * 255);
    ov.fill(0);
    const put = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return; if (this.dither && ((x + y) & 1)) return; const i = (y * W + x) * 4; ov[i] = r; ov[i + 1] = g; ov[i + 2] = bl; ov[i + 3] = al; };
    const s = this.tool === "rect" && this.fillShape || this.tool === "ellipse" && this.fillShape ? [[0, 0]] : this.stampOffs();
    this.shapeCells(a, b, (x, y) => { for (const [px, py] of this.mirrors(x, y)) for (const [dx, dy] of s) put(px + dx, py + dy); });
    this.syncPreview();
  }
  syncPreview() { const g = this.cV.getContext("2d"); g.clearRect(0, 0, this.W, this.H); g.putImageData(new ImageData(this.ov, this.W, this.H), 0, 0); }
  fill(x, y) {
    const W = this.W, H = this.H, F = this.f;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const key = (k) => { const i = k * 4; return [F.c[i], F.c[i + 1], F.c[i + 2], F.c[i + 3], F.g[i], F.g[i + 1], F.g[i + 2], F.g[i + 3]]; };
    const k0 = y * W + x, ref = key(k0), same = (k) => { const i = k * 4; return F.c[i + 3] === ref[3] && F.g[i + 3] === ref[7] && (!ref[3] || (F.c[i] === ref[0] && F.c[i + 1] === ref[1] && F.c[i + 2] === ref[2])) && (!ref[7] || (F.g[i] === ref[4] && F.g[i + 1] === ref[5] && F.g[i + 2] === ref[6])); };
    const seen = new Uint8Array(W * H), st = [k0]; seen[k0] = 1;
    const cells = [];
    while (st.length) {
      const k = st.pop(); cells.push(k);
      const cx = k % W, cy = (k / W) | 0;
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx; if (seen[n]) continue; seen[n] = 1; if (same(n)) st.push(n);
      }
    }
    for (const k of cells) this.cell(k % W, (k / W) | 0, "fill");
  }
  pick(x, y) {
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    const i = (y * this.W + x) * 4, F = this.f;
    if (F.g[i + 3]) { this.color = [F.g[i], F.g[i + 1], F.g[i + 2]]; this.glowMode = true; }
    else if (F.c[i + 3]) { this.color = [F.c[i], F.c[i + 1], F.c[i + 2]]; this.glowMode = false; }
    else return;
    this.renderOpts(); this.renderPal();
  }
  shiftBy(dx, dy) {
    const W = this.W, H = this.H, F = this.f;
    for (const key of ["c", "g"]) {
      const s = F[key], d = new Uint8ClampedArray(s.length);
      for (let y = 0; y < H; y++) { const sy = y - dy; if (sy < 0 || sy >= H) continue; for (let x = 0; x < W; x++) { const sx = x - dx; if (sx < 0 || sx >= W) continue; const a = (y * W + x) * 4, b = (sy * W + sx) * 4; d[a] = s[b]; d[a + 1] = s[b + 1]; d[a + 2] = s[b + 2]; d[a + 3] = s[b + 3]; } }
      s.set(d);
    }
    this.bb = [0, 0, W - 1, H - 1];
  }

  // ---------------------------------------------------------------- view
  resize() {
    const r = this.stage.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    this.sw = r.width; this.sh = r.height; this.dpr = dpr;
    this.cv.width = Math.max(1, Math.round(r.width * dpr)); this.cv.height = Math.max(1, Math.round(r.height * dpr));
    this.draw();
  }
  fit() {
    const z = Math.max(0.05, Math.min((this.sw - 24) / this.W, (this.sh - 24) / this.H));
    this.zoom = z >= 1 ? Math.floor(z) : z;
    this.panX = (this.sw - this.W * this.zoom) / 2; this.panY = (this.sh - this.H * this.zoom) / 2;
    this.updInfo(); this.draw();
  }
  zoomAt(k, x, y) {
    const z0 = this.zoom, z = Math.max(Math.min(0.5, z0), Math.min(1024, z0 * k));
    this.panX = x - (x - this.panX) * (z / z0); this.panY = y - (y - this.panY) * (z / z0); this.zoom = z;
    this.updInfo(); this.draw();
  }
  cellAt(x, y) { return [Math.floor((x - this.panX) / this.zoom), Math.floor((y - this.panY) / this.zoom)]; }
  draw() { if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); }); }
  // draws a W×H canvas through the view, only the cells that show
  blit(ctx, c, ox = 0, oy = 0) {
    const z = this.zoom, px = this.panX + ox * z, py = this.panY + oy * z;
    const x0 = Math.max(0, Math.floor(-px / z)), y0 = Math.max(0, Math.floor(-py / z));
    const x1 = Math.min(this.W, Math.ceil((this.sw - px) / z)), y1 = Math.min(this.H, Math.ceil((this.sh - py) / z));
    if (x1 <= x0 || y1 <= y0) return;
    ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0, px + x0 * z, py + y0 * z, (x1 - x0) * z, (y1 - y0) * z);
  }
  render() {
    const ctx = this.ctx, z = this.zoom, W = this.W, H = this.H, dpr = this.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#07080b"; ctx.fillRect(0, 0, this.sw, this.sh);
    const ax = this.panX, ay = this.panY, aw = W * z, ah = H * z;
    // the canvas area
    ctx.save(); ctx.beginPath(); ctx.rect(ax, ay, aw, ah); ctx.clip();
    if (this.bg === "light") { ctx.fillStyle = "#c9ced8"; ctx.fillRect(ax, ay, aw, ah); }
    else if (this.bg === "checker") {
      ctx.fillStyle = "#1d2129"; ctx.fillRect(ax, ay, aw, ah); ctx.fillStyle = "#262b35";
      const q = 12, sx = Math.max(ax, 0), sy = Math.max(ay, 0), ex = Math.min(ax + aw, this.sw), ey = Math.min(ay + ah, this.sh);
      for (let y = Math.floor((sy - ay) / q); y * q + ay < ey; y++) for (let x = Math.floor((sx - ax) / q) ; x * q + ax < ex; x++) if ((x + y) & 1) ctx.fillRect(ax + x * q, ay + y * q, q, q);
    } else { ctx.fillStyle = "#11141b"; ctx.fillRect(ax, ay, aw, ah); }
    ctx.restore();
    ctx.imageSmoothingEnabled = false;
    if (this.onion && this.cur > 0) { ctx.globalAlpha = 0.28; this.blit(ctx, this.cO); ctx.globalAlpha = 1; }
    const sh = this.op && this.op.kind === "shift" ? this.op.d : [0, 0];
    this.blit(ctx, this.cH, sh[0], sh[1]); this.blit(ctx, this.cC, sh[0], sh[1]); this.blit(ctx, this.cG, sh[0], sh[1]);
    if (this.op && SHAPES.has(this.op.kind)) this.blit(ctx, this.cV);
    // grid
    if (this.grid && z >= 5) {
      const x0 = Math.max(0, Math.floor(-ax / z)), x1 = Math.min(W, Math.ceil((this.sw - ax) / z)), y0 = Math.max(0, Math.floor(-ay / z)), y1 = Math.min(H, Math.ceil((this.sh - ay) / z));
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.16, 0.04 + (z - 5) / 120)})`;
      ctx.beginPath();
      for (let x = x0; x <= x1; x++) { const X = Math.round(ax + x * z) + 0.5; ctx.moveTo(X, Math.max(0, ay)); ctx.lineTo(X, Math.min(this.sh, ay + ah)); }
      for (let y = y0; y <= y1; y++) { const Y = Math.round(ay + y * z) + 0.5; ctx.moveTo(Math.max(0, ax), Y); ctx.lineTo(Math.min(this.sw, ax + aw), Y); }
      ctx.stroke();
    }
    if (this.grid && z >= 2 && W > 16) {
      ctx.strokeStyle = "rgba(56,209,192,.18)"; ctx.beginPath();
      for (let x = 8; x < W; x += 8) { const X = Math.round(ax + x * z) + 0.5; ctx.moveTo(X, ay); ctx.lineTo(X, ay + ah); }
      for (let y = 8; y < H; y += 8) { const Y = Math.round(ay + y * z) + 0.5; ctx.moveTo(ax, Y); ctx.lineTo(ax + aw, Y); }
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.strokeRect(Math.round(ax) - 0.5, Math.round(ay) - 0.5, Math.round(aw) + 1, Math.round(ah) + 1);
    // the effect's anchor, or the model's face outlines
    if (!this.texMode) {
      const o = this.src.origin || [W / 2, H - 1], ox = ax + (o[0] + 0.5) * z, oy = ay + (o[1] + 0.5) * z;
      ctx.strokeStyle = "#38d1c0"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ox - 7, oy); ctx.lineTo(ox + 7, oy); ctx.moveTo(ox, oy - 7); ctx.lineTo(ox, oy + 7); ctx.stroke();
    } else if (this.showGuide) {
      ctx.strokeStyle = "rgba(242,184,75,.55)"; ctx.lineWidth = 1; ctx.beginPath();
      for (const [x, y, w, hh] of this.guide) ctx.rect(Math.round(ax + x * z) + 0.5, Math.round(ay + y * z) + 0.5, Math.max(1, Math.round(w * z) - 1), Math.max(1, Math.round(hh * z) - 1));
      ctx.stroke();
    }
    // brush outline under a hovering mouse
    if (this.hover && !this.op && !["fill", "pick", "hand", "shift"].includes(this.tool)) {
      const [cx, cy] = this.cellAt(this.hover[0], this.hover[1]), s = this.size | 0, c0 = Math.floor((s - 1) / 2);
      ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1;
      ctx.strokeRect(ax + (cx - c0) * z + 0.5, ay + (cy - c0) * z + 0.5, s * z - 1, s * z - 1);
    }
    if (this.loupe) this.renderLoupe(ctx);
  }
  // a small magnifier near the finger while drawing zoomed out
  renderLoupe(ctx) {
    const { x, y, cx, cy } = this.loupe, D = 112, n = 13, k = D / n;
    let lx = x - D - 28, ly = y - D - 28;
    if (lx < 6) lx = x + 28; if (ly < 6) ly = y + 28;
    if (lx + D > this.sw - 6) lx = this.sw - D - 6; if (ly + D > this.sh - 6) ly = this.sh - D - 6;
    const sx = cx - (n >> 1), sy = cy - (n >> 1);
    ctx.save(); ctx.beginPath(); ctx.arc(lx + D / 2, ly + D / 2, D / 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = this.bg === "light" ? "#c9ced8" : "#11141b"; ctx.fillRect(lx, ly, D, D);
    ctx.imageSmoothingEnabled = false;
    const cvs = [this.cH, this.cC, this.cG]; if (this.op && SHAPES.has(this.op.kind)) cvs.push(this.cV);
    for (const c of cvs) {
      const a0 = Math.max(0, sx), b0 = Math.max(0, sy), a1 = Math.min(this.W, sx + n), b1 = Math.min(this.H, sy + n);
      if (a1 > a0 && b1 > b0) ctx.drawImage(c, a0, b0, a1 - a0, b1 - b0, lx + (a0 - sx) * k, ly + (b0 - sy) * k, (a1 - a0) * k, (b1 - b0) * k);
    }
    ctx.strokeStyle = "rgba(255,255,255,.14)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 1; i < n; i++) { ctx.moveTo(lx + i * k, ly); ctx.lineTo(lx + i * k, ly + D); ctx.moveTo(lx, ly + i * k); ctx.lineTo(lx + D, ly + i * k); }
    ctx.stroke();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.strokeRect(lx + (n >> 1) * k, ly + (n >> 1) * k, k, k);
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(lx + D / 2, ly + D / 2, D / 2, 0, Math.PI * 2); ctx.stroke();
  }

  // ---------------------------------------------------------------- input
  bind() {
    const el = this.cv;
    el.style.touchAction = "none";
    const pos = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener("pointerdown", (e) => {
      try { el.setPointerCapture(e.pointerId); } catch (err) { }
      const p = pos(e); this.P.set(e.pointerId, p);
      this.stop();
      if (this.P.size === 2) {
        if (this.op) { if (this.before) this.cancelPx(); this.op = null; this.loupe = null; }
        const [a, b] = [...this.P.values()];
        this.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
        return;
      }
      if (this.P.size > 2) return;
      if (e.button === 1 || e.button === 2 || this.tool === "hand") { this.op = { kind: "pan", last: p }; return; }
      this.startOp(p, e.pointerType);
    });
    el.addEventListener("pointermove", (e) => {
      const p = pos(e);
      if (e.pointerType === "mouse" && !this.P.size) { this.hover = p; this.draw(); return; }
      if (!this.P.has(e.pointerId)) return;
      this.P.set(e.pointerId, p);
      if (this.P.size >= 2 && this.pinch) {
        const [a, b] = [...this.P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        this.panX += m[0] - this.pinch.m[0]; this.panY += m[1] - this.pinch.m[1];
        if (this.pinch.d > 0 && d > 0) this.zoomAt(d / this.pinch.d, m[0], m[1]);
        this.pinch = { d, m }; this.draw();
        return;
      }
      this.moveOp(p);
    });
    const up = (e) => {
      if (!this.P.has(e.pointerId)) return;
      this.P.delete(e.pointerId);
      if (this.pinch) { if (this.P.size < 2) this.pinch = null; return; }
      if (!this.P.size) this.endOp();
    };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", () => { this.hover = null; this.draw(); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("wheel", (e) => { e.preventDefault(); const p = pos(e); this.zoomAt(Math.exp(-e.deltaY * 0.0015), p[0], p[1]); }, { passive: false });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.stage);
    this.onKey = (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "range") return;
      if (document.querySelector(".scrim")) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) this.doRedo(); else this.doUndo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); this.doRedo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "escape") { this.exit(); return; }
      if (KEYS[k]) { this.tool = KEYS[k]; this.renderRail(); this.renderOpts(); return; }
      if (k === "[" || k === "]") { this.size = Math.max(1, Math.min(64, this.size + (k === "]" ? 1 : -1))); this.renderOpts(); this.draw(); return; }
      if (this.texMode && (k === "," || k === "." || k === " ")) return;
      if (k === "," || k === ".") { this.stop(); this.showFrame(this.cur + (k === "." ? 1 : -1)); return; }
      if (k === " ") { e.preventDefault(); this.togglePlay(); return; }
      if (k === "0") this.fit();
    };
    document.addEventListener("keydown", this.onKey);
  }
  startOp(p, type) {
    const [cx, cy] = this.cellAt(p[0], p[1]), t = this.tool;
    this.showLoupe = type !== "mouse" && this.zoom < 16 && t !== "shift";
    if (t === "pick") { this.pick(cx, cy); this.op = { kind: "pick" }; this.setLoupe(p, cx, cy); return; }
    this.beginPx();
    if (t === "fill") { this.fill(cx, cy); this.endPx(); this.op = null; return; }
    if (t === "shift") { this.op = { kind: "shift", p0: p, d: [0, 0] }; return; }
    if (SHAPES.has(t)) { this.op = { kind: t, a: [cx, cy], b: [cx, cy] }; this.previewShape([cx, cy], [cx, cy]); this.setLoupe(p, cx, cy); return; }
    this.op = { kind: t, last: [cx, cy] };
    if (t === "spray") this.spray(cx, cy); else this.stamp(cx, cy, t);
    this.syncLayers(this.dirtyRect()); this.setLoupe(p, cx, cy);
  }
  moveOp(p) {
    const o = this.op; if (!o) return;
    if (o.kind === "pan") { this.panX += p[0] - o.last[0]; this.panY += p[1] - o.last[1]; o.last = p; this.draw(); return; }
    const [cx, cy] = this.cellAt(p[0], p[1]);
    if (o.kind === "pick") { this.pick(cx, cy); this.setLoupe(p, cx, cy); return; }
    if (o.kind === "shift") { o.d = [Math.round((p[0] - o.p0[0]) / this.zoom), Math.round((p[1] - o.p0[1]) / this.zoom)]; this.draw(); return; }
    if (SHAPES.has(o.kind)) { o.b = [cx, cy]; this.previewShape(o.a, o.b); this.setLoupe(p, cx, cy); return; }
    if (o.kind === "spray") this.spray(cx, cy);
    else this.lineCells(o.last[0], o.last[1], cx, cy, (x, y) => this.stamp(x, y, o.kind));
    o.last = [cx, cy];
    this.syncLayers(this.dirtyRect()); this.setLoupe(p, cx, cy);
  }
  endOp() {
    const o = this.op; this.op = null; this.loupe = null;
    if (!o || o.kind === "pan" || o.kind === "pick") { this.before = null; this.draw(); return; }
    if (o.kind === "shift") { if (o.d[0] || o.d[1]) this.shiftBy(o.d[0], o.d[1]); this.endPx(); return; }
    if (SHAPES.has(o.kind)) {
      const s = (o.kind === "rect" || o.kind === "ellipse") && this.fillShape ? null : this.stampOffs();
      this.shapeCells(o.a, o.b, (x, y) => { if (!s) { for (const [px, py] of this.mirrors(x, y)) this.cell(px, py, o.kind); } else this.stamp(x, y, o.kind); });
      this.ov.fill(0); this.syncPreview();
    }
    this.endPx();
  }
  dirtyRect() { const b = this.bb; if (b[2] < 0) return [0, 0, 1, 1]; return [b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1]; }
  setLoupe(p, cx, cy) { this.loupe = this.showLoupe ? { x: p[0], y: p[1], cx, cy } : null; this.draw(); }

  // ---------------------------------------------------------------- settings, save, exit
  async settings() {
    this.stop();
    const st = { w: this.W, h: this.H, r: this.src.glow?.r ?? 3, k: this.src.glow?.k ?? 1.4, anchor: this.src.anchor || "ground", bg: this.bg };
    const body = h("div", { class: "drawnew" });
    const chips = (label, list, key) => {
      const row = h("div", { class: "chiprow wrap" });
      const draw = () => { row.innerHTML = ""; for (const v of list) { const id = Array.isArray(v) ? v[0] : v; row.append(h("button", { class: `chip small ${st[key] === id ? "on" : ""}`, onclick: () => { st[key] = id; draw(); } }, Array.isArray(v) ? v[1] : String(v))); } };
      draw(); body.append(h("div", { class: "subhead" }, label), row);
    };
    const range = (label, min, max, step, key) => {
      const out = h("span", { class: "sval" }, String(st[key]));
      const el = h("input", { class: "slide", type: "range", min, max, step, value: st[key] });
      el.addEventListener("input", () => { st[key] = parseFloat(el.value); out.textContent = String(st[key]); });
      body.append(h("div", { class: "prow" }, h("label", {}, label), h("div", { class: "pctl" }, el, out)));
    };
    if (!this.texMode) {
      chips("ความกว้าง (ช่อง)", DRAW_SIZES, "w");
      chips("ความสูง (ช่อง)", DRAW_SIZES, "h");
      body.append(h("p", { class: "hint" }, "เปลี่ยนขนาดแล้วภาพเดิมอยู่กึ่งกลางด้านล่าง ประวัติเลิกทำจะล้าง"));
      range("แสงฟุ้ง (ช่อง)", 0, 10, 1, "r");
      range("แสงแรง", 0.5, 3, 0.1, "k");
      chips("จุดยึด", ANCHORS.map((a) => [a.id, a.label]), "anchor");
    }
    chips("พื้นหลังตอนวาด", [["dark", "มืด"], ["checker", "ลายตาราง"], ["light", "สว่าง"]], "bg");
    const v = await dialog({ title: "ตั้งค่าผืนวาด", body, buttons: [{ label: "ยกเลิก", value: null }, { label: "ตกลง", value: "ok", primary: true }] });
    if (v !== "ok") return;
    this.bg = st.bg;
    if (this.texMode) { this.draw(); return; }
    const glowChanged = st.r !== (this.src.glow?.r ?? 3) || st.k !== (this.src.glow?.k ?? 1.4);
    this.src.glow = { r: st.r, k: st.k };
    if (glowChanged) for (const F of this.frames) F.halo = undefined;
    if (st.w !== this.W || st.h !== this.H) {
      if (this.frames.length > maxFrames(st.w, st.h, this.src.fps)) { toast(`ขนาดนี้ใส่ได้ ${maxFrames(st.w, st.h, this.src.fps)} เฟรม ลบเฟรมก่อน`, "warn"); return; }
      const dx = Math.floor((st.w - this.W) / 2), dy = st.h - this.H;
      for (const F of this.frames) for (const key of ["c", "g"]) {
        const s = F[key], d = new Uint8ClampedArray(st.w * st.h * 4);
        for (let y = 0; y < this.H; y++) { const ty = y + dy; if (ty < 0 || ty >= st.h) continue; for (let x = 0; x < this.W; x++) { const tx = x + dx; if (tx < 0 || tx >= st.w) continue; d.set(s.subarray((y * this.W + x) * 4, (y * this.W + x) * 4 + 4), (ty * st.w + tx) * 4); } }
        F[key] = d; F.halo = undefined;
      }
      this.W = this.src.w = st.w; this.H = this.src.h = st.h; this.undo = []; this.redo = [];
      this.mk(); this.renderStrip();
    }
    const A = ANCHORS.find((a) => a.id === st.anchor);
    if (A) { this.src.anchor = A.id; this.src.origin = A.at(this.W, this.H); }
    this.dirtySave = true; this.showFrame(this.cur); this.fit();
  }
  out() {
    this.src.frames = encodeDrawn(this.frames, this.W, this.H);
    this.src.rev = (this.src.rev || 0) + 1;
    return this.src;
  }
  close(v) {
    this.stop(); cancelAnimationFrame(this._raf);
    document.removeEventListener("keydown", this.onKey);
    if (this.ro) this.ro.disconnect();
    this.root.remove();
    this.resolve(v);
  }
  finish() { if (this.texMode) { this.close(this.frames[0].c); return; } if (!this.frames.some((F) => F.c.some((v, i) => (i & 3) === 3 && v) || F.g.some((v, i) => (i & 3) === 3 && v))) { toast("ยังไม่ได้วาดอะไรเลย", "warn"); return; } this.close(this.out()); }
  async exit() {
    if (!this.dirtySave) { this.close(null); return; }
    const v = await dialog({ title: "ออกจากหน้าวาด", body: h("p", {}, "บันทึกภาพที่วาดก่อนออกไหม"),
      buttons: [{ label: "ไม่บันทึก", value: "drop", danger: true }, { label: "วาดต่อ", value: null }, { label: "บันทึก", value: "save", primary: true }] });
    if (v === "save") this.finish(); else if (v === "drop") this.close(null);
  }
}
