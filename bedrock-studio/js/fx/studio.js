// Effects Studio: build an effect from pieces (pixel art on 3D mounts, particles, 3D shapes, ground light,
// camera shake and flashes), see it on a stand-in player, and save it as a Bedrock add-on.
import { $, h, toast, dialog, confirmBox, debounce, deepClone, uid, uuid4, pickFile, readAsDataURL, saveFile, keepScroll, slugify } from "../util.js";
import * as store from "../store.js";
import { icon } from "../icons.js";
import { FxView, POSES } from "./preview.js";
import { newEffect, newLayer, normalizeEffect, effectLength, layerLife, LAYER_TYPES } from "./model.js";
import { FAMILIES, CATS } from "./recipes.js";
import { THEMES } from "./themes.js";
import { SPRITES, SPRITE_IDS } from "./sprites.js";
import { SHAPES, SHAPE_IDS } from "./shapes.js";
import { LOOKS } from "./texgen.js";
import { ANCHORS } from "./drawdata.js";
import { pixelFrames } from "./pixel.js";
import { loadPfx, pfxReady, pxList, PX_CATS, PX_PALETTES, PAL_TH, pxDefaults, MOUNTS, MOUNT_IDS, pixelThumb } from "./pixel.js";
import { buildFxPack, fxTag, NS } from "./export.js";
import { COMBOS, COMBO_CATS, PAL_THEME } from "./combos.js";

const r2 = (v) => Math.round(v * 100) / 100;
const POSE_TH = { idle: "ยืน", beam: "ยื่นสองมือ", push: "ผลักมือ", raise: "ชูมือ", slash: "ฟัน", ground: "ทุบพื้น" };
const SHAPE_PARAM_TH = { radius: "รัศมี", tip: "ปลายเรียว", length: "ความยาว", thickness: "ความหนา", height: "ความสูง", inner: "รูกลาง", grow: "บานออก", turns: "จำนวนรอบ",
  width: "ความกว้าง", arc: "องศาโค้ง", zig: "ความหยัก", seed: "แบบที่", sides: "ความละเอียด", rings: "ความละเอียดแนวยาว", steps: "ความละเอียด" };

import { ensurePack } from "./pack.js";
export { ensurePack };

export class FxStudio {
  constructor(app) {
    this.app = app;
    this.e = null; this.sel = null; this.tab = "lib"; this.tool = "cam";
    this.lib = { kind: "combo", cat: "all", pal: null, theme: "azure", q: "" };
    this.undoStack = []; this.redoStack = [];
    this.save = debounce(() => this.persist(), 800);
    this.rebuild = debounce(() => { if (this.view && this.e) this.view.setEffect(this.e); this.renderTop(); }, 120);
  }

  // ------------------------------------------------------------------ open / close
  async open(p) {
    this.e = ensurePack(normalizeEffect(p));
    this.sel = this.e.layers[0] ? this.e.layers[0].id : null;
    this.undoStack = []; this.redoStack = [];
    this.tab = this.e.layers.length ? "layers" : "lib";
    $("#hub").hidden = true; $("#editor").hidden = true; $("#modeler").hidden = true; $("#fxstudio").hidden = false;
    this.ensure();
    this.view.setEffect(this.e); this.view.frame(this.e); this.view.seek(0); this.view.play(0); this.playing = true;
    this.renderTop(); this.renderBar(); this.renderPanel();
    loadPfx().then(() => { if (this.tab === "lib") this.renderPanel(); }).catch(() => toast("โหลดคลังภาพพิกเซลไม่ได้", "error"));
  }
  async close() {
    this.save.flush(); await this.persist(true);
    this.view.pause(); this.e = null;
    $("#fxstudio").hidden = true;
    await this.app.showHub();
  }
  async persist(thumb = false) {
    if (!this.e) return;
    if (thumb) { try { this.e.thumb = this.thumb(); } catch (x) { } }
    this.e.modified = Date.now();
    try { await store.saveProject(this.e); } catch (x) { toast("บันทึกไม่สำเร็จ", "error"); }
  }
  thumb() {
    const v = this.view, t0 = v.t;
    v.seek(Math.min(v.len * 0.45, Math.max(0, v.len - 0.1))); v.draw();
    const src = v.renderer.domElement, c = document.createElement("canvas"); c.width = 320; c.height = 200;
    const s = Math.max(c.width / src.width, c.height / src.height);
    c.getContext("2d").drawImage(src, (c.width - src.width * s) / 2, (c.height - src.height * s) / 2, src.width * s, src.height * s);
    v.seek(t0);
    return c.toDataURL("image/jpeg", 0.72);
  }

  ensure() {
    if (this.view) return;
    const root = $("#fxstudio");
    root.innerHTML = "";
    this.topEl = h("header", { class: "top" });
    this.vpEl = h("div", { class: "vp fxvp" });
    this.barEl = h("div", { class: "fxbar" });
    this.panelEl = h("aside", { class: "panel", "aria-label": "เอฟเฟค" });
    root.append(this.topEl, h("div", { class: "mvpwrap" }, this.vpEl, this.barEl), this.panelEl);
    this.view = new FxView(this.vpEl, { interactive: true });
    this.view.onLength = () => { this.renderTop(); if (this.tab === "layers") this.renderPanel(); };
    this.view.dragHook = (phase, ev, dx, dy) => this.drag(phase, ev, dx, dy);
    const tick = () => { this.raf = requestAnimationFrame(tick); this.syncBar(); };
    tick();
  }

  // ------------------------------------------------------------------ edits
  snapshot() { return JSON.stringify(this.e.layers.concat([{ meta: [this.e.theme, this.e.size, this.e.pose, this.e.name] }])); }
  restore(s) {
    const a = JSON.parse(s), m = a.pop().meta;
    this.e.layers = a; [this.e.theme, this.e.size, this.e.pose, this.e.name] = m;
    if (!this.e.layers.some((l) => l.id === this.sel)) this.sel = this.e.layers[0] ? this.e.layers[0].id : null;
    this.view.setEffect(this.e); this.renderTop(); this.renderPanel(); this.save();
  }
  commit(fn, { rebuild = true, panel = true } = {}) {
    this.undoStack.push(this.snapshot()); if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack = [];
    fn(this.e);
    if (rebuild) this.view.setEffect(this.e);
    this.renderTop(); if (panel) this.renderPanel(); this.save();
  }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); }
  layer() { return this.e && this.e.layers.find((l) => l.id === this.sel); }

  // ------------------------------------------------------------------ top bar + play bar
  renderTop() {
    const t = this.topEl; if (!t || !this.e) return;
    t.innerHTML = "";
    const btn = (name, label, run, dis = false) => { const b = h("button", { class: "iconbtn", "aria-label": label, title: label, onclick: run, html: icon(name) }); b.disabled = dis; return b; };
    t.append(btn("back", "ออกจากโปรเจกต์", () => this.close()),
      h("button", { class: "projname", onclick: () => this.rename() }, this.e.name),
      h("span", { class: "mstat" }, `${this.e.layers.length} ชั้น · ${effectLength(this.e).toFixed(1)} วิ`),
      h("div", { class: "spacer" }),
      btn("undo", "ย้อนกลับ", () => this.undo(), !this.undoStack.length), btn("redo", "ทำซ้ำ", () => this.redo(), !this.redoStack.length),
      h("div", { class: "sep" }),
      (() => { const b = h("button", { class: "pill primary", onclick: () => this.exportPack() }); b.innerHTML = `${icon("export")}<span>บันทึกแอดออน</span>`; return b; })());
  }
  async rename() {
    const n = await dialog({ title: "ชื่อเอฟเฟค", input: { value: this.e.name, max: 40 }, buttons: [{ label: "ยกเลิก", value: null }, { label: "บันทึก", value: true, primary: true }] });
    if (n) { this.e.name = n; this.renderTop(); this.save(); }
  }
  renderBar() {
    const b = this.barEl; b.innerHTML = "";
    this.playBtn = h("button", { class: "iconbtn play", "aria-label": "เล่น/หยุด", onclick: () => this.togglePlay() });
    this.scrub = h("input", { class: "slide", type: "range", min: 0, max: 1000, value: 0, "aria-label": "เวลา" });
    this.scrub.addEventListener("input", () => { this.view.pause(); this.playing = false; this.view.seek((this.scrub.value / 1000) * this.view.len); this.syncBar(true); });
    this.timeEl = h("span", { class: "sval" }, "0.0");
    const night = h("button", { class: "iconbtn", "aria-label": "กลางวัน/กลางคืน", title: "กลางวัน/กลางคืน", onclick: () => { this.view.setNight(!this.view.night); night.innerHTML = icon(this.view.night ? "moon" : "sun"); this.view.dirty = true; } });
    night.innerHTML = icon(this.view.night ? "moon" : "sun");
    const frame = h("button", { class: "iconbtn", "aria-label": "จัดมุมกล้อง", title: "จัดมุมกล้อง", html: icon("focus"), onclick: () => { this.view.frame(this.e); } });
    const pose = h("button", { class: "iconbtn", "aria-label": "ท่าตัวละคร", title: "ท่าตัวละคร", html: icon("body"), onclick: (ev) => this.posePick(ev) });
    const tools = h("div", { class: "fxtools" });
    for (const [id, ic, label] of [["cam", "camera", "หมุนกล้อง · ลากลูกศรเพื่อย้าย"], ["scale", "stretch", "ย่อขยาย"]]) {
      tools.append(h("button", { class: `iconbtn ${this.tool === id ? "on" : ""}`, title: label, "aria-label": label, "aria-pressed": String(this.tool === id), html: icon(ic),
        onclick: () => { this.tool = id; if (id !== "cam" && !this.layer()) toast("เลือกชั้นก่อนในแท็บชั้น", "warn"); this.renderBar(); this.markSel(); } }));
    }
    b.append(this.playBtn, this.scrub, this.timeEl, tools, pose, night, frame);
    this.syncBar(true);
  }
  markSel() {
    const l = this.layer(), on = !!(l && l.at && (this.tool !== "cam" || this.tab === "layers"));
    this.view.mark(on ? l.at : null);
    this.view.setGizmo(on && l.type !== "shake" && l.type !== "flash" ? l : null);
  }
  // drag in the view with an editing tool: move on the floor, lift, or scale the selected layer
  drag(phase, ev, dx = 0, dy = 0) {
    const l = this.layer();
    if (phase === "cancel") { if (this._drag && this._drag.fn) this._drag.fn(null, null); this._drag = null; return false; }
    if (!l || !l.at) return false;
    if (phase === "down") {
      // the arrows around the layer: drag along one axis, or the centre freely
      const fn = this.view.gizmoGrab(ev.clientX, ev.clientY);
      if (fn) { this.undoStack.push(this.snapshot()); this.redoStack = []; this._drag = { at: [...l.at], fn }; return true; }
    }
    if (this.tool === "cam" && !(this._drag && this._drag.fn)) return false;
    if (phase === "down") {
      this.undoStack.push(this.snapshot()); this.redoStack = [];
      this._drag = { at: [...l.at], g: this.view.groundAt(ev.clientX, ev.clientY, l.at[1] * (this.e.size || 1)) };
      return true;
    }
    const D = this._drag; if (!D) return false;
    if (phase === "move") {
      if (D.fn) {
        const d = D.fn(ev.clientX, ev.clientY);
        l.at = [r2(D.at[0] + d[0]), r2(Math.max(-3, Math.min(40, D.at[1] + d[1]))), r2(D.at[2] + d[2])];
      } else if (this.tool === "move") {
        const g = this.view.groundAt(ev.clientX, ev.clientY, D.at[1] * (this.e.size || 1));
        if (g && D.g) { l.at[0] = r2(D.at[0] + g[0] - D.g[0]); l.at[2] = r2(D.at[2] + g[1] - D.g[1]); }
      } else if (this.tool === "lift") l.at[1] = r2(Math.max(-2, Math.min(30, l.at[1] - dy * 0.03)));
      else if (this.tool === "scale") scaleLayer(l, Math.exp(-dy * 0.008));
      if (l.type === "shape") this.rebuild(); else this.view.apply();
      this.view.mark(l.at);
      return true;
    }
    if (phase === "up") { if (D.fn) D.fn(null, null); this._drag = null; if (l.type === "shape") this.view.setEffect(this.e); this.save(); this.renderTop(); this.renderPanel(); }
    return true;
  }
  togglePlay() {
    if (this.view.playing) { this.view.pause(); this.playing = false; }
    else { if (this.view.t >= this.view.len) this.view.t = 0; this.view.play(); this.playing = true; }
    this.syncBar(true);
  }
  syncBar(force = false) {
    if (!this.view || !this.scrub || $("#fxstudio").hidden) return;
    const playing = this.view.playing;
    if (force || this._pl !== playing) { this.playBtn.innerHTML = icon(playing ? "pause" : "play"); this._pl = playing; }
    if (playing || force) {
      this.scrub.value = String(Math.round((Math.min(this.view.t, this.view.len) / Math.max(0.01, this.view.len)) * 1000));
      this.timeEl.textContent = `${Math.min(this.view.t, this.view.len).toFixed(1)} / ${this.view.len.toFixed(1)}`;
    }
  }
  posePick(ev) {
    const r = ev.currentTarget.getBoundingClientRect();
    this.app.menu(r.left, r.top, Object.keys(POSES).map((k) => ({ icon: "body", label: POSE_TH[k] || k, run: () => this.commit((e) => { e.pose = k; }, { panel: false }) })));
  }

  // ------------------------------------------------------------------ panel
  renderPanel() {
    const P = this.panelEl; if (!P || !this.e) return;
    keepScroll(P, () => {
      P.innerHTML = "";
      const tabs = h("div", { class: "ptabs", role: "tablist" });
      for (const [id, label] of [["lib", "คลังเอฟเฟค"], ["layers", "ชั้น"], ["out", "ส่งออก"]]) {
        tabs.append(h("button", { class: `ptab ${this.tab === id ? "on" : ""}`, role: "tab", "aria-selected": String(this.tab === id), onclick: () => { this.tab = id; this.renderPanel(); } }, label));
      }
      const body = h("div", { class: "pbody" });
      P.append(tabs, body);
      if (this.tab === "lib") this.renderLib(body);
      else if (this.tab === "layers") this.renderLayers(body);
      else this.renderOut(body);
    }, this.shownTab === this.tab ? null : []);
    this.shownTab = this.tab;
    this.markSel();
  }

  // ---------------- library
  renderLib(body) {
    const L = this.lib, P = loadPfxSync();
    const seg = h("div", { class: "segrow" });
    for (const [id, label] of [["combo", "ท่าสกิล"], ["pixel", "ภาพพิกเซล"], ["shape", "รูปทรง 3D"]]) seg.append(h("button", { class: `chip ${L.kind === id ? "on" : ""}`, onclick: () => { L.kind = id; L.cat = "all"; this.renderPanel(); } }, label));
    const search = h("input", { class: "field", type: "search", placeholder: "ค้นหา", value: L.q, "aria-label": "ค้นหาเอฟเฟค" });
    search.addEventListener("input", debounce(() => { L.q = search.value.trim().toLowerCase(); this.fillGrid(); }, 200));
    body.append(h("button", { class: "btn primary drawbtn", onclick: () => this.drawNew() }, h("span", { html: icon("pencil") }), "วาดเอฟเฟคเอง (เฟรมต่อเฟรม)"), seg, search);
    const cats = h("div", { class: "chiprow" });
    const catList = L.kind === "pixel" ? PX_CATS : L.kind === "combo" ? COMBO_CATS.map((c) => [c, c]) : CATS.map((c) => [c, c]);
    for (const [id, label] of [["all", "ทั้งหมด"], ...catList]) cats.append(h("button", { class: `chip small ${L.cat === id ? "on" : ""}`, onclick: () => { L.cat = id; this.renderPanel(); } }, label));
    body.append(cats);
    // colour: pixelfx ramps for pixel art, studio themes for 3D
    const pals = h("div", { class: "palrow" });
    if (L.kind === "pixel" || L.kind === "combo") {
      pals.append(h("button", { class: `palchip ${!L.pal ? "on" : ""}`, title: "สีต้นฉบับ", onclick: () => { L.pal = null; this.renderPanel(); } }, h("span", {}, "ต้นฉบับ")));
      if (P) for (const k of PX_PALETTES) {
        const ramp = P.PAL[k]; if (!ramp) continue;
        pals.append(h("button", { class: `palchip ${L.pal === k ? "on" : ""}`, title: PAL_TH[k] || k, "aria-label": PAL_TH[k] || k, onclick: () => { L.pal = k; this.renderPanel(); },
          style: { background: `linear-gradient(90deg, ${ramp.slice(1).join(",")})` } }));
      }
    } else {
      for (const th of THEMES) pals.append(h("button", { class: `palchip ${L.theme === th.id ? "on" : ""}`, title: th.label, "aria-label": th.label, onclick: () => { L.theme = th.id; this.renderPanel(); },
        style: { background: `linear-gradient(90deg, ${th.c.slice(1).join(",")})` } }));
    }
    body.append(pals);
    this.gridEl = h("div", { class: "fxgrid" });
    this.countEl = h("div", { class: "hint" });
    body.append(this.countEl, this.gridEl);
    if ((L.kind === "pixel" || L.kind === "combo") && !P) { this.gridEl.append(h("p", { class: "hint" }, "กำลังโหลดคลัง...")); return; }
    this.fillGrid();
  }
  fillGrid() {
    const L = this.lib, g = this.gridEl; if (!g) return;
    g.innerHTML = "";
    if (this.io) this.io.disconnect();
    this.io = new IntersectionObserver((ents) => { for (const en of ents) if (en.isIntersecting) { this.io.unobserve(en.target); en.target._load && en.target._load(); } }, { root: this.panelEl.querySelector(".pbody"), rootMargin: "200px" });
    if (L.kind === "combo") {
      const list = COMBOS.filter((c) => (L.cat === "all" || c.cat === L.cat) && (!L.q || (c.label + c.desc + c.id).toLowerCase().includes(L.q)));
      this.countEl.textContent = `${list.length} ท่า × ${PX_PALETTES.length + 1} สี · ประกอบหลายชั้นพร้อมใช้ แตะเพื่อเพิ่ม`;
      for (const c of list) {
        const img = h("img", { alt: "" });
        const card = h("button", { class: "fxcard combo", title: c.desc, onclick: () => this.addCombo(c) }, img, h("span", {}, c.label));
        card._load = () => pixelThumb(c.main, L.pal || c.pal).then((u) => { img.src = u; }).catch(() => {});
        g.append(card); this.io.observe(card);
      }
      return;
    }
    if (L.kind === "pixel") {
      const P = loadPfxSync(); if (!P) return;
      const all = pxList(P), list = all.filter((x) => (L.cat === "all" || x.cat === L.cat) && (!L.q || (x.name + " " + x.id + " " + x.desc).toLowerCase().includes(L.q)));
      this.countEl.textContent = `${list.length} แบบ × ${PX_PALETTES.length + 1} สี · แตะเพื่อเพิ่มลงเอฟเฟค`;
      for (const x of list) {
        const img = h("img", { alt: "" });
        const card = h("button", { class: "fxcard", title: x.desc, onclick: () => this.addPixel(x.id) }, img, h("span", {}, x.name));
        card._load = () => pixelThumb(x.id, L.pal).then((u) => { img.src = u; }).catch(() => {});
        g.append(card); this.io.observe(card);
      }
    } else {
      const list = FAMILIES.filter((f) => (L.cat === "all" || f.cat === L.cat) && (!L.q || (f.label + f.desc + f.id).toLowerCase().includes(L.q)));
      this.countEl.textContent = `${list.length} แบบ × ${THEMES.length} สี · แตะเพื่อเพิ่มลงเอฟเฟค`;
      const th = THEMES.find((t) => t.id === L.theme) || THEMES[0];
      for (const f of list) {
        const card = h("button", { class: "fxcard shape", onclick: () => this.addFamily(f) },
          h("div", { class: "fxshapeph", style: { background: `radial-gradient(circle at 50% 55%, ${th.c[4]} 0, ${th.c[3]} 12%, ${th.c[2]} 30%, ${th.c[1]} 52%, #15131c 75%)` } }),
          h("span", {}, f.label));
        g.append(card);
      }
    }
  }
  async addPixel(id) {
    const P = await loadPfx(), m = P.FX[id].meta, d = pxDefaults(id, m);
    const l = newLayer("pixel", { name: m.name, src: { kind: "pfx", id, palette: this.lib.pal, seed: 0, light: 1, flip: false }, mount: d.mount, at: d.at, len: m.duration, loops: m.loop ? 2 : 1 });
    this.commit((e) => { if (!e.layers.length && /^เอฟเฟค/.test(e.name)) e.name = m.name; e.layers.push(l); this.sel = l.id; });
    this.view.frame(this.e); this.view.seek(0); this.view.play(0);
    toast(`เพิ่ม ${m.name} แล้ว`);
  }
  async addCombo(c) {
    const P = await loadPfx(), pal = this.lib.pal || c.pal;
    const layers = c.build(P, { pal });
    this.commit((e) => {
      if (!e.layers.length) { e.pose = c.pose; e.theme = PAL_THEME[pal] || e.theme; e.family = e.family || c.id; if (/^เอฟเฟค/.test(e.name)) e.name = c.label; }
      e.layers.push(...layers); this.sel = layers.find((l) => l.type === "pixel")?.id || layers[0].id;
    });
    this.view.frame(this.e); this.view.seek(0); this.view.play(0);
    toast(`เพิ่ม ${c.label} แล้ว (${layers.length} ชั้น)`);
  }
  addFamily(f) {
    const layers = f.build({});
    for (const l of layers) l.name = l.name || f.label;
    this.commit((e) => {
      if (!e.layers.length) { e.theme = this.lib.theme; e.pose = f.pose; if (/^เอฟเฟค/.test(e.name)) e.name = f.label; }
      e.layers.push(...layers); this.sel = layers[0] ? layers[0].id : this.sel;
    });
    this.view.frame(this.e); this.view.seek(0); this.view.play(0);
    toast(`เพิ่ม ${f.label} แล้ว (${layers.length} ชั้น)`);
  }

  // ---------------- layers
  renderLayers(body) {
    const adds = h("div", { class: "chiprow" });
    const addBtn = (label, run) => adds.append(h("button", { class: "chip small", onclick: run }, label));
    addBtn("+ ภาพพิกเซล", () => { this.lib.kind = "pixel"; this.tab = "lib"; this.renderPanel(); });
    addBtn("+ วาดเอง", () => this.drawNew());
    addBtn("+ นำเข้าภาพ", () => this.importSheet());
    addBtn("+ อนุภาค", () => this.addLayer("particles", { name: "อนุภาค", count: 30, start: 0, at: [0, 1, 0] }));
    addBtn("+ รูปทรง 3D", () => this.addLayer("shape", { name: "รูปทรง", geom: "sphere", params: { radius: 0.8 }, at: [0, 1.2, 2], dur: 1.5 }));
    addBtn("+ แสงที่พื้น", () => this.addLayer("light", { name: "แสงที่พื้น", at: [0, 1, 0], dur: 1.5 }));
    addBtn("+ กล้องสั่น", () => this.addLayer("shake", { name: "กล้องสั่น", dur: 0.5 }));
    addBtn("+ แฟลช", () => this.addLayer("flash", { name: "แฟลช", dur: 0.2 }));
    body.append(adds);
    if (!this.e.layers.length) { body.append(h("p", { class: "hint" }, "ยังไม่มีชั้น เลือกจากคลังเอฟเฟคหรือเพิ่มเองได้")); return; }
    const list = h("div", { class: "outliner fxlayers" });
    const total = Math.max(0.5, effectLength(this.e));
    this.e.layers.forEach((l, i) => {
      const on = l.id === this.sel;
      const eye = h("button", { class: `oeye ${l.on ? "" : "off"}`, "aria-label": l.on ? "ซ่อน" : "แสดง", html: icon(l.on ? "eye" : "eyeoff"),
        onclick: (ev) => { ev.stopPropagation(); this.commit((e) => { e.layers[i].on = !e.layers[i].on; }); } });
      const ic = { pixel: "image", particles: "particle", shape: "model", light: "fx", shake: "shake", flash: "fade" }[l.type] || "fx";
      // its time on the effect's timeline: drag the bar to move it, drag the right edge to stretch it
      const life = layerLife(l), bar = h("div", { class: "lbar", style: { left: `${(l.start / total) * 100}%`, width: `${Math.max(1.5, (life / total) * 100)}%` } }, h("i", { class: "lgrip" }));
      const track = h("div", { class: "ltrack" }, bar);
      bar.addEventListener("pointerdown", (ev) => this.barDrag(ev, l, track, ev.target.classList.contains("lgrip")));
      list.append(h("div", { class: `obone lrow ${on ? "on" : ""}`, role: "button", tabindex: 0, onclick: () => { this.sel = l.id; this.renderPanel(); this.markSel(); } },
        h("div", { class: "lhead" }, h("span", { class: "oic", html: icon(ic) }), h("span", { class: "oname" }, l.name || LAYER_TYPES[l.type].label),
          h("span", { class: "otime" }, `${r2(l.start)}–${r2(l.start + life)}s`), eye), track));
    });
    body.append(list);
    this.markSel();
    const l = this.layer();
    if (!l) return;
    const idx = this.e.layers.indexOf(l);
    const acts = h("div", { class: "mactions" });
    const act = (ic, label, run, dis = false) => { const b = h("button", { class: "mact", onclick: run }, h("span", { html: icon(ic) }), h("small", {}, label)); b.disabled = dis; acts.append(b); };
    act("up", "ขึ้น", () => this.commit((e) => { const [x] = e.layers.splice(idx, 1); e.layers.splice(idx - 1, 0, x); }), idx === 0);
    act("down", "ลง", () => this.commit((e) => { const [x] = e.layers.splice(idx, 1); e.layers.splice(idx + 1, 0, x); }), idx === this.e.layers.length - 1);
    act("dup", "ทำซ้ำ", () => this.commit((e) => { const c = deepClone(l); c.id = uid("l_"); c.name = `${l.name} 2`; e.layers.splice(idx + 1, 0, c); this.sel = c.id; }));
    act("trash", "ลบ", () => this.commit((e) => { e.layers.splice(idx, 1); this.sel = e.layers[Math.min(idx, e.layers.length - 1)]?.id || null; }));
    body.append(h("div", { class: "subhead" }, `แก้ไข: ${l.name}`), acts);
    this.layerForm(body, l);
  }
  barDrag(ev, l, track, stretch) {
    ev.stopPropagation(); ev.preventDefault();
    const total = Math.max(0.5, effectLength(this.e)), w = track.getBoundingClientRect().width, x0 = ev.clientX;
    const s0 = l.start, d0 = layerLife(l), snap = deepClone(l), bar = ev.currentTarget;
    this.undoStack.push(this.snapshot()); this.redoStack = [];
    bar.setPointerCapture(ev.pointerId);
    const move = (e) => {
      const dt = ((e.clientX - x0) / w) * total;
      if (stretch) setLife(l, snap, Math.max(0.05, d0 + dt)); else l.start = Math.max(0, Math.round((s0 + dt) * 20) / 20);
      const life = layerLife(l);
      bar.style.left = `${(l.start / total) * 100}%`; bar.style.width = `${Math.max(1.5, (life / total) * 100)}%`;
      this.view.setEffect(this.e);
    };
    const up = () => { bar.removeEventListener("pointermove", move); bar.removeEventListener("pointerup", up); bar.removeEventListener("pointercancel", up); this.save(); this.renderTop(); this.renderPanel(); };
    bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", up); bar.addEventListener("pointercancel", up);
  }
  addLayer(type, over) {
    const l = newLayer(type, over);
    this.commit((e) => { e.layers.push(l); this.sel = l.id; });
    this.view.seek(0); this.view.play(0);
  }
  // ---------------- hand-drawn frames (the painter opens full screen)
  async drawNew() {
    const { newDrawing, openPainter } = await import("./draw.js");
    const src = await newDrawing(); if (!src) return;
    this.view.pause(); this.playing = false;
    const out = await openPainter(src, { title: "วาดเอฟเฟคใหม่" });
    if (!out) return;
    const A = ANCHORS.find((a) => a.id === out.anchor) || ANCHORS[0], n = out.frames.length;
    this.tab = "layers";
    this.addLayer("pixel", { name: "ภาพวาด", src: out, mount: A.mount, at: [0, A.y, A.id === "shoot" ? 0.5 : 0], len: n / out.fps, loops: 1 });
    toast(`เพิ่มภาพวาด ${n} เฟรมแล้ว`);
  }
  async editDrawing(l) {
    const { openPainter, drawingFrom } = await import("./draw.js");
    this.view.pause(); this.playing = false;
    let src = l.src, frames = null;
    if (src.kind !== "drawn") {
      // paint over a ready-made or imported piece: its frames become the drawing
      const F = await pixelFrames(src), D = drawingFrom(F);
      src = D.src; frames = D.frames;
    } else src = deepClone(src);
    const out = await openPainter(src, { title: l.name || "แก้ภาพวาด", frames });
    if (!out) return;
    this.commit(() => { l.src = out; l.len = out.frames.length / out.fps; });
    this.view.seek(0); this.view.play(0);
  }
  async importSheet() {
    const f = await pickFile("image/png,image/webp,image/gif,image/jpeg");
    if (!f) return;
    const png = await readAsDataURL(f);
    const cols = h("input", { class: "num", type: "number", min: 1, max: 64, value: 1 }), rows = h("input", { class: "num", type: "number", min: 1, max: 64, value: 1 });
    const fps = h("input", { class: "num", type: "number", min: 1, max: 30, value: 12 });
    const v = await dialog({ title: "นำเข้าภาพ/สไปรต์ชีต", body: h("div", { class: "primform" },
      h("p", { class: "hint" }, "ภาพเดี่ยวใส่ 1×1 ถ้าเป็นชีตหลายเฟรมใส่จำนวนคอลัมน์และแถว"),
      h("label", { class: "primrow" }, h("span", {}, "คอลัมน์"), cols), h("label", { class: "primrow" }, h("span", {}, "แถว"), rows), h("label", { class: "primrow" }, h("span", {}, "เฟรมต่อวินาที"), fps)),
      buttons: [{ label: "ยกเลิก", value: null }, { label: "นำเข้า", value: "ok", primary: true }] });
    if (v !== "ok") return;
    const c = Math.max(1, +cols.value | 0), r = Math.max(1, +rows.value | 0), sf = Math.max(1, +fps.value | 0);
    this.addLayer("pixel", { name: f.name.replace(/\.\w+$/, "").slice(0, 30), src: { kind: "image", png, cols: c, rows: r, frames: c * r, fps: sf }, mount: "billboard", at: [0, 1.5, 2], len: (c * r) / sf, loops: 1 });
  }

  // ---------------- fields
  layerForm(body, l) {
    const live = () => { this.view.apply(); this.view.dirty = true; };
    const done = (re = false) => { this.save(); this.renderTop(); if (re) this.rebuild(); };
    const pushUndo = () => { if (!this._undoArmed) { this.undoStack.push(this.snapshot()); this.redoStack = []; this._undoArmed = true; } };
    const num = (label, get, set, min, max, step, unit = "", re = false) => {
      const v = get();
      const out = h("span", { class: "sval" }, `${r2(v)}${unit}`);
      const el = h("input", { class: "slide", type: "range", min, max, step, value: v, "aria-label": label });
      el.addEventListener("input", () => { pushUndo(); set(parseFloat(el.value)); out.textContent = `${r2(parseFloat(el.value))}${unit}`; live(); });
      el.addEventListener("change", () => { this._undoArmed = false; done(re); });
      body.append(h("div", { class: "prow" }, h("label", {}, label), h("div", { class: "pctl" }, el, out)));
    };
    const chips = (label, opts, get, set, re = true) => {
      const row = h("div", { class: "chiprow wrap" });
      for (const [id, lab] of opts) row.append(h("button", { class: `chip small ${get() === id ? "on" : ""}`, onclick: () => { this.commit(() => set(id), { rebuild: re }); } }, lab));
      body.append(h("div", { class: "subhead" }, label), row);
    };
    const toggle = (label, get, set, re = true) => body.append(h("div", { class: "prow" }, h("label", {}, label),
      h("button", { class: `chip small ${get() ? "on" : ""}`, onclick: () => this.commit(() => set(!get()), { rebuild: re }) }, get() ? "เปิด" : "ปิด")));
    const pos = (re = false) => {
      body.append(h("div", { class: "subhead" }, "ตำแหน่ง (บล็อก จากเท้าผู้เล่น)"));
      num("ขวา", () => l.at[0], (v) => { l.at[0] = v; }, -10, 10, 0.1, "", re);
      num("สูง", () => l.at[1], (v) => { l.at[1] = v; }, -2, 20, 0.1, "", re);
      num("หน้า", () => l.at[2], (v) => { l.at[2] = v; }, -10, 30, 0.1, "", re);
    };
    num("เริ่มที่", () => l.start, (v) => { l.start = v; }, 0, 10, 0.05, " วิ");
    if (l.type === "pixel") {
      const src = l.src;
      if (src.kind === "pfx") {
        const P = loadPfxSync();
        const pal = h("div", { class: "palrow" });
        pal.append(h("button", { class: `palchip ${!src.palette ? "on" : ""}`, onclick: () => this.commit(() => { src.palette = null; }) }, h("span", {}, "ต้นฉบับ")));
        if (P) for (const k of PX_PALETTES) pal.append(h("button", { class: `palchip ${src.palette === k ? "on" : ""}`, title: PAL_TH[k], "aria-label": PAL_TH[k],
          style: { background: `linear-gradient(90deg, ${P.PAL[k].slice(1).join(",")})` }, onclick: () => this.commit(() => { src.palette = k; }) }));
        body.append(h("div", { class: "subhead" }, "สี"), pal);
        num("แสงเรือง", () => src.light ?? 1, (v) => { src.light = v; }, 0, 2, 0.05, "", true);
        num("แบบที่", () => src.seed || 0, (v) => { src.seed = v; }, 0, 20, 1, "", true);
        toggle("กลับด้าน", () => !!src.flip, (v) => { src.flip = v; });
      }
      if (src.kind === "drawn") body.append(h("p", { class: "hint" }, `ภาพวาด ${src.w}×${src.h} ช่อง · ${(src.frames || []).length} เฟรม · ${src.fps} ภาพ/วิ`));
      body.append(h("div", { class: "btnrow" }, h("button", { class: "btn small primary", onclick: () => this.editDrawing(l) }, h("span", { html: icon("pencil") }), src.kind === "drawn" ? "แก้ภาพวาด" : "วาดทับ (แปลงเป็นภาพวาด)")));
      chips("การวางในโลก 3D", MOUNT_IDS.map((k) => [k, MOUNTS[k].label]), () => l.mount, (v) => { l.mount = v; });
      if (l.mount === "cross" || l.mount === "beam") num("จำนวนแผ่นไขว้", () => l.planes || 3, (v) => { l.planes = v; }, 1, 4, 1, " แผ่น", true);
      else if (!MOUNTS[l.mount].lock) body.append(h("p", { class: "hint warn" }, "แบบนี้หันหาคนดูตลอด ถ้าไม่อยากให้หันตามเลือกแบบไขว้"));
      num("ขนาด", () => l.scale, (v) => { l.scale = v; }, 0.2, 4, 0.05, "×");
      num("เล่นซ้ำ", () => l.loops, (v) => { l.loops = v; }, 1, 10, 1, " รอบ");
      num("ความเร็ว", () => l.speed, (v) => { l.speed = v; }, 0.25, 3, 0.05, "×");
      num("ความทึบ", () => l.opacity ?? 1, (v) => { l.opacity = v; }, 0.1, 1, 0.05, "", true);
      l.move = l.move || [0, 0, 0];
      num("พุ่งไปข้างหน้า", () => l.move[2], (v) => { l.move[2] = v; }, -10, 40, 0.5, " บล็อก/วิ");
      num("ลอยขึ้น/ตก", () => l.move[1], (v) => { l.move[1] = v; }, -20, 20, 0.5, " บล็อก/วิ");
      pos();
    } else if (l.type === "particles") {
      chips("รูปอนุภาค", SPRITE_IDS.map((k) => [k, SPRITES[k].label]), () => l.sprite, (v) => { l.sprite = v; });
      chips("ผสมสี", [["add", "เรืองแสง"], ["blend", "ทึบ"]], () => l.blend, (v) => { l.blend = v; });
      chips("ปล่อย", [["burst", "ทีเดียว"], ["stream", "ต่อเนื่อง"]], () => l.mode, (v) => { l.mode = v; }, false);
      if (l.mode === "burst") num("จำนวน", () => l.count, (v) => { l.count = v; }, 1, 200, 1);
      else { num("ต่อวินาที", () => l.rate, (v) => { l.rate = v; }, 1, 200, 1); num("นาน", () => l.emit, (v) => { l.emit = v; }, 0.1, 6, 0.05, " วิ"); }
      chips("จุดปล่อย", [["point", "จุด"], ["sphere", "ทรงกลม"], ["shell", "ผิวทรงกลม"], ["disc", "แผ่นพื้น"], ["ring", "วงพื้น"], ["ringfront", "วงหน้า"], ["line", "แนวยาว"], ["box", "กล่อง"]], () => l.shape, (v) => { l.shape = v; }, false);
      num("รัศมี", () => l.radius, (v) => { l.radius = v; }, 0, 8, 0.05);
      if (l.shape === "line") num("ความยาว", () => l.length, (v) => { l.length = v; }, 0.5, 30, 0.5);
      chips("ทิศพุ่ง", [["out", "ออก"], ["in", "เข้า"], ["up", "ขึ้น"], ["down", "ลง"], ["fwd", "หน้า"], ["back", "หลัง"], ["random", "สุ่ม"], ["none", "นิ่ง"]], () => l.dir, (v) => { l.dir = v; }, false);
      num("กรวยกระจาย", () => l.cone, (v) => { l.cone = v; }, 0, 89, 1, "°");
      num("เร็วต่ำสุด", () => l.speed[0], (v) => { l.speed[0] = v; }, 0, 30, 0.1);
      num("เร็วสูงสุด", () => l.speed[1], (v) => { l.speed[1] = v; }, 0, 30, 0.1);
      num("แรงโน้มถ่วง", () => l.gravity, (v) => { l.gravity = v; }, -10, 30, 0.1);
      num("แรงต้าน", () => l.drag, (v) => { l.drag = v; }, 0, 10, 0.1);
      num("อายุต่ำสุด", () => l.life[0], (v) => { l.life[0] = v; }, 0.05, 5, 0.05, " วิ");
      num("อายุสูงสุด", () => l.life[1], (v) => { l.life[1] = v; }, 0.05, 5, 0.05, " วิ");
      num("ขนาดเริ่ม", () => l.size[0], (v) => { l.size[0] = v; }, 0.01, 6, 0.01);
      num("ขนาดจบ", () => l.size[1], (v) => { l.size[1] = v; }, 0, 6, 0.01);
      num("ยืดยาว", () => l.aspect, (v) => { l.aspect = v; }, 0.2, 16, 0.1, "×");
      chips("การหัน", [["camera", "หันหากล้อง"], ["motion", "ตามทิศพุ่ง"], ["flat", "ราบพื้น"], ["upright", "ตั้งตรง"]], () => l.facing, (v) => { l.facing = v; }, false);
      num("หมุนวน", () => l.orbit, (v) => { l.orbit = v; }, -900, 900, 10, "°/วิ");
      num("สีเริ่ม", () => l.colorFrom, (v) => { l.colorFrom = v; }, 0, 1, 0.01);
      num("สีจบ", () => l.colorTo, (v) => { l.colorTo = v; }, 0, 1, 0.01);
      toggle("สีเทา (ฝุ่น/ควัน)", () => !!l.neutral, (v) => { l.neutral = v; }, false);
      pos();
    } else if (l.type === "shape") {
      chips("รูปทรง", SHAPE_IDS.map((k) => [k, SHAPES[k].label]), () => l.geom, (v) => { l.geom = v; l.params = {}; });
      const def = SHAPES[l.geom] ? SHAPES[l.geom].p : {};
      for (const k of Object.keys(def)) {
        if (["sides", "rings", "steps"].includes(k)) continue;
        const max = { radius: 10, length: 40, height: 10, arc: 360, turns: 20, seed: 50, tip: 5, grow: 5, inner: 8, width: 4, thickness: 2, zig: 3 }[k] || 10;
        num(SHAPE_PARAM_TH[k] || k, () => (l.params[k] ?? def[k]), (v) => { l.params[k] = v; }, k === "seed" ? 1 : 0, max, k === "seed" || k === "arc" ? 1 : 0.01, "", true);
      }
      chips("แนวแกน", [["up", "ตั้งขึ้น"], ["fwd", "พุ่งหน้า"], ["down", "ลง"], ["right", "ขวา"]], () => l.axis, (v) => { l.axis = v; });
      chips("ลวดลาย", Object.keys(LOOKS).map((k) => [k, LOOKS[k].label]), () => l.look, (v) => { l.look = v; });
      num("นาน", () => l.dur, (v) => { l.dur = v; }, 0.05, 10, 0.05, " วิ");
      num("ขนาดเริ่ม", () => l.s0, (v) => { l.s0 = v; }, 0, 5, 0.01);
      num("ขนาดเต็ม", () => l.s1, (v) => { l.s1 = v; }, 0, 5, 0.01);
      num("ขนาดตอนจบ", () => l.s2, (v) => { l.s2 = v; }, 0, 5, 0.01);
      num("เวลาขยาย", () => l.grow, (v) => { l.grow = v; }, 0, 3, 0.01, " วิ");
      num("หมุน", () => l.spin, (v) => { l.spin = v; }, -1000, 1000, 5, "°/วิ");
      num("ลายไหล", () => l.scroll, (v) => { l.scroll = v; }, -6, 6, 0.1);
      num("ความทึบ", () => l.opacity, (v) => { l.opacity = v; }, 0, 1, 0.01);
      pos(true);
    } else if (l.type === "light") {
      num("นาน", () => l.dur, (v) => { l.dur = v; }, 0.1, 10, 0.05, " วิ");
      num("ความสว่าง", () => l.level, (v) => { l.level = v; }, 1, 15, 1);
      num("ยาวไปข้างหน้า", () => l.line, (v) => { l.line = v; }, 0, 30, 1, " บล็อก");
      pos();
    } else if (l.type === "shake") {
      num("นาน", () => l.dur, (v) => { l.dur = v; }, 0.05, 5, 0.05, " วิ");
      num("แรง", () => l.strength, (v) => { l.strength = v; }, 0.05, 4, 0.05);
    } else if (l.type === "flash") {
      chips("สี", [["white", "ขาว"], ["black", "ดำ"], ["theme", "สีธีม"]], () => l.color, (v) => { l.color = v; }, false);
      num("นาน", () => l.dur, (v) => { l.dur = v; }, 0.05, 2, 0.05, " วิ");
      num("แรง", () => l.strength, (v) => { l.strength = v; }, 0.05, 1, 0.05);
    }
  }

  // ---------------- export
  renderOut(body) {
    const e = this.e, tag = fxTag(e);
    const pal = h("div", { class: "palrow" });
    for (const th of THEMES) pal.append(h("button", { class: `palchip ${e.theme === th.id ? "on" : ""}`, title: th.label, "aria-label": th.label,
      style: { background: `linear-gradient(90deg, ${th.c.slice(1).join(",")})` }, onclick: () => this.commit((x) => { x.theme = th.id; }) }));
    body.append(h("div", { class: "subhead" }, "สีของอนุภาคและรูปทรง 3D"), pal);
    const sz = h("div", { class: "prow" }, h("label", {}, "ขนาดทั้งหมด"));
    const out = h("span", { class: "sval" }, `${r2(e.size)}×`), el = h("input", { class: "slide", type: "range", min: 0.3, max: 3, step: 0.05, value: e.size });
    el.addEventListener("input", () => { e.size = parseFloat(el.value); out.textContent = `${r2(e.size)}×`; this.rebuild(); });
    el.addEventListener("change", () => this.save());
    sz.append(h("div", { class: "pctl" }, el, out)); body.append(sz);
    body.append(h("div", { class: "prow" }, h("label", {}, "ไอเทมกดใช้"),
      h("button", { class: `chip small ${e.item !== false ? "on" : ""}`, onclick: () => { e.item = e.item === false; this.save(); this.renderPanel(); } }, e.item !== false ? "มี" : "ไม่มี")));
    const go = h("button", { class: "btn primary wide", onclick: () => this.exportPack() }); go.innerHTML = `${icon("export")}<span>บันทึกแอดออน .mcaddon</span>`;
    body.append(go);
    body.append(h("div", { class: "subhead" }, "ในเกม"),
      h("p", { class: "cmd" }, `/function ${NS}/${tag}`), h("p", { class: "hint" }, "เล่นเอฟเฟคตรงที่ผู้เล่นยืน หันตามทางที่มอง"),
      e.item !== false ? h("p", { class: "cmd" }, `/function ${NS}/${tag}_item`) : null, e.item !== false ? h("p", { class: "hint" }, "รับไอเทม ถือแล้วกดใช้เพื่อปล่อยเอฟเฟค") : null,
      h("p", { class: "hint" }, "ใช้ในสตูดิโออนิเมชันได้: เพิ่มเหตุการณ์ \"เอฟเฟคของฉัน\" ที่เส้นเวลา"));
  }
  async exportPack() {
    if (!this.e.layers.some((l) => l.on)) { toast("ยังไม่มีชั้นที่เปิดอยู่", "warn"); return; }
    const e = ensurePack(this.e);
    toast("กำลังสร้างแอดออน...");
    try {
      e.pack.ver = (e.pack.ver || 0) + 1;
      const r = await buildFxPack({ name: e.name, list: [{ e }], pack: e.pack, version: [1, 0, e.pack.ver], items: e.item !== false });
      const res = await saveFile(`${r.tags[0] || slugify(e.name, "effect")}.mcaddon`, new Blob([r.bytes]));
      if (res === "saved") toast(`ได้ไฟล์แล้ว ในเกมพิมพ์ /function ${NS}/${r.tags[0]}`, "info", 5000);
      this.save();
    } catch (x) { console.error(x); toast(`สร้างไม่สำเร็จ: ${x.message || x}`, "error", 5000); }
  }
}

function loadPfxSync() { const m = pfxReady(); if (!m) loadPfx().catch(() => {}); return m; }

// make a layer bigger or smaller by f, whatever its kind
function scaleLayer(l, f) {
  if (l.type === "pixel") l.scale = r2(Math.max(0.1, Math.min(8, (l.scale || 1) * f)));
  else if (l.type === "particles") { l.size = l.size.map((x) => x * f); l.radius *= f; l.length *= f; l.speed = l.speed.map((x) => x * f); }
  else if (l.type === "shape") { l.s0 *= f; l.s1 *= f; l.s2 *= f; }
  else if (l.type === "light") l.level = Math.max(1, Math.min(15, Math.round(l.level * f * 100) / 100));
}
// stretch a layer in time to last d seconds (from its state `o` when the drag began)
function setLife(l, o, d) {
  if (l.type === "pixel") l.speed = Math.max(0.2, Math.min(5, (Math.max(0.05, o.len) * Math.max(1, o.loops)) / d));
  else if (l.type === "particles") {
    if (l.mode === "stream") l.emit = Math.max(0.05, d - o.life[1]);
    else { const k = d / Math.max(0.05, 0.05 + o.life[1]); l.life = o.life.map((x) => Math.max(0.05, x * k)); }
  } else l.dur = Math.max(0.05, d);
}
