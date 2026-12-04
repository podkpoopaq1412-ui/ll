// Bedrock Studio - Animation Studio (test web build). App state, hub, editor wiring, undo, save, export.
import { $, h, toast, dialog, confirmBox, debounce, uid, clamp, round, deepClone, pickFile, readAsDataURL, b64FromBytes, bytesFromB64,
  saveFile, inViewer, warmDownloads, slugify, timeAgo, escapeHtml } from "./util.js";
import * as store from "./store.js";
import * as THREE from "./three.module.js";
import { newProject, normalize, T, actorOf, newActor, newItem, setKey, removeKey, moveKeys, track, allKeyFrames, EVENT_DEFAULTS, EVENT_TYPES,
  eventSeconds, lastUsedFrame } from "./model.js";
import { poseAt, channelAt, cameraAt } from "./evaluate.js";
import { Viewport, makeTexture } from "./viewport.js";
import { Timeline } from "./timeline.js";
import { renderPanel } from "./panel.js";
import { icon } from "./icons.js";
import { defaultSkin, loadTexture, placeholderTexture } from "./skin.js";
import { rigDef, boneLabel, BASES, JOINTS, ALL_JOINTS, rigStats } from "./rigs.js";
import { readModelFile } from "./importers.js";
import { ModelStudio } from "./modeler.js";
import { newModel, asRig, stats as modelStats } from "./modeldoc.js";
import { solveIK } from "./ik.js";
import { PART_KINDS, FACE_REGIONS, allocUV, footprint, presetBones, presetAnchor, faceBones, facePose, prepareTexture, cloneCanvas, hash } from "./parts.js";
import { presetFx, FX_PRESETS } from "./particles.js";
import { check, build, isOggVorbis, names } from "./exporter.js";
import { startTour, helpPopover } from "./tour.js";
import { newEffect } from "./fx/model.js";
import { ensurePack } from "./fx/pack.js";

const MAX_UNDO = 120;
// close the dialog on top (its first button is always "cancel"); nested dialogs close one at a time
function closeTopDialog() { const all = document.querySelectorAll(".scrim"); const top = all[all.length - 1]; const b = top && top.querySelector(".dialog-btns .btn"); if (b) b.click(); }
// item textures are made once per canvas
// fill the area of one colour around (x, y), clipped to a face rectangle
function floodFill(g, x, y, hex, [x0, y0, x1, y1]) {
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  const img = g.getImageData(x0, y0, w, h), d = img.data;
  const at = (px, py) => ((py - y0) * w + (px - x0)) * 4;
  const s0 = at(x, y), ref = [d[s0], d[s0 + 1], d[s0 + 2], d[s0 + 3]];
  const col = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
  if (ref.every((v, i) => v === col[i])) return;
  const same = (i) => d[i] === ref[0] && d[i + 1] === ref[1] && d[i + 2] === ref[2] && d[i + 3] === ref[3];
  const stack = [[x, y]];
  while (stack.length) {
    const [px, py] = stack.pop();
    if (px < x0 || py < y0 || px >= x1 || py >= y1) continue;
    const i = at(px, py);
    if (!same(i)) continue;
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = col[3];
    stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
  }
  g.putImageData(img, x0, y0);
}

function itemTexture(app, canvas) {
  app.itemTex = app.itemTex || new WeakMap();
  if (!app.itemTex.has(canvas)) app.itemTex.set(canvas, makeTexture(canvas));
  return app.itemTex.get(canvas);
}
const JOINT_BONES = { elbowR: ["rightForearm"], elbowL: ["leftForearm"], kneeR: ["rightShin"], kneeL: ["leftShin"], chest: ["chest"] };

// Small body diagram for the picker: block figure, joints drawn as dots.
function bodyFigure(slim, j) {
  const a = slim ? 5 : 6, dot = (x, y, on) => on ? `<circle cx="${x}" cy="${y}" r="2.1" fill="#f2b84b" stroke="none"/>` : "";
  return `<svg viewBox="0 0 48 64" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
<rect x="17" y="3" width="14" height="13" rx="1.5"/><rect x="16" y="18" width="16" height="20" rx="1.5"/>
<rect x="${16 - a - 1}" y="18" width="${a}" height="20" rx="1.5"/><rect x="33" y="18" width="${a}" height="20" rx="1.5"/>
<rect x="16.5" y="39.5" width="7" height="21" rx="1.5"/><rect x="24.5" y="39.5" width="7" height="21" rx="1.5"/>
${dot(16 - a / 2 - 1, 28, j.elbowR)}${dot(33 + a / 2, 28, j.elbowL)}${dot(20, 50, j.kneeR)}${dot(28, 50, j.kneeL)}${dot(24, 28, j.chest)}</svg>`;
}
const seedOf = (s) => { let x = 7; for (const c of s) x = (x * 31 + c.charCodeAt(0)) % 100003; return x + 1; };

// ลูกอนิเมชั่น: ไอค่อนรูปร่างวนซ้ำไม่หยุด ใช้แทนภาพปกการ์ดอนิเมชั่นที่ยังไม่มีรูป
function animLoopIcon() {
  const a = 6;
  return `<svg class="animloop" viewBox="0 0 48 64" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
<g class="albob"><rect x="17" y="3" width="14" height="13" rx="1.5"/><rect x="16" y="18" width="16" height="20" rx="1.5"/></g>
<g class="alarmR"><rect x="33" y="18" width="${a}" height="20" rx="1.5"/></g>
<g class="alarmL"><rect x="${16 - a}" y="18" width="${a}" height="20" rx="1.5"/></g>
<g class="allegR"><rect x="24.5" y="39.5" width="7" height="21" rx="1.5"/></g>
<g class="allegL"><rect x="16.5" y="39.5" width="7" height="21" rx="1.5"/></g>
</svg>`;
}

class App {
  constructor() {
    try { this.hubCat = localStorage.getItem("hubCat") || "anim"; } catch (e) { this.hubCat = "anim"; }
    this.p = null; this.frame = 0; this.playing = false; this.sel = null; this.selectedBone = null; this.multi = false;
    this.mode = "edit"; this.onion = true; this.panelTab = "ctx"; this.tool = "rotate";
    this.undoStack = []; this.redoStack = []; this.liveKey = null;
    this.sounds = new Map(); this.clip = null; this.curves = [];
    this.save = debounce(() => this.persist(), 700);
  }

  async boot() {
    this.persistent = await store.init();
    setTimeout(warmDownloads, 300);
    try { const c = await store.getSetting("curves"); if (Array.isArray(c)) this.curves = c; } catch (e) { }
    try { this.tourDone = !!(await store.getSetting("tourDone")); } catch (e) { this.tourDone = false; }
    window.addEventListener("keydown", (e) => this.key(e));
    window.addEventListener("pagehide", () => this.save.flush());
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.save.flush(); });
    await this.showHub();
  }

  // ================================================================== hub
  async showHub() {
    this.pause();
    if (this.p) { this.save.flush(); await this.persist(true); }
    this.p = null;
    $("#editor").hidden = true;
    const hub = $("#hub");
    hub.hidden = false;
    $("#modeler").hidden = true;
    $("#fxstudio").hidden = true;
    let all = [];
    try { all = await store.listProjects(); } catch (e) { all = []; }
    const cat = this.hubCat || "anim";
    const kindOf = (p) => (p.kind === "model" ? "model" : p.kind === "fx" ? "fx" : "anim");
    const list = all.filter((p) => kindOf(p) === cat);
    // categories: each studio has its own projects
    const cats = $("#hubcats");
    cats.innerHTML = "";
    for (const [id, ic, label, n] of [["anim", "run", "อนิเมชั่น", all.filter((p) => kindOf(p) === "anim").length], ["model", "model", "โมเดล", all.filter((p) => kindOf(p) === "model").length], ["fx", "fx", "เอฟเฟค", all.filter((p) => kindOf(p) === "fx").length]]) {
      const b = h("button", { class: `hubcat ${cat === id ? "on" : ""}`, "aria-pressed": String(cat === id), onclick: () => { this.hubCat = id; try { localStorage.setItem("hubCat", id); } catch (e) { } this.showHub(); } },
        h("span", { html: icon(ic) }), h("b", {}, label), h("small", {}, String(n)));
      cats.append(b);
    }
    $("#btnNew").querySelector("span").textContent = cat === "model" ? "สร้างโมเดลใหม่" : cat === "fx" ? "สร้างเอฟเฟคใหม่" : "สร้างสกิลใหม่";
    const grid = $("#projects");
    grid.innerHTML = "";
    $("#storageNote").hidden = this.persistent;
    if (!list.length) {
      grid.append(h("div", { class: "empty" }, h("p", {}, cat === "model" ? "ยังไม่มีโมเดล เริ่มจาก Steve/Alex หรือก้อนเปล่าก็ได้" : cat === "fx" ? "ยังไม่มีเอฟเฟค เลือกจากคลังนับพันแบบหรือสร้างเองก็ได้" : "ยังไม่มีสกิล เริ่มสร้างอันแรกได้เลย")));
    }
    for (const p of list) {
      if (p.kind === "fx") {
        const n = (p.layers || []).length;
        grid.append(h("article", { class: "card" },
          h("button", { class: "cardmain", onclick: () => this.open(p.id), "aria-label": `เปิด ${p.name}` },
            p.thumb ? h("img", { src: p.thumb, alt: "" }) : h("div", { class: "thumbph", html: icon("fx") }),
            h("div", { class: "cardtext" }, h("strong", {}, p.name), h("span", {}, `${n} ชั้น · ${timeAgo(p.modified)}`))),
          h("button", { class: "iconbtn cardmenu", "aria-label": `ตัวเลือก ${p.name}`, html: icon("more"), onclick: (e) => this.cardMenu(p, e) })));
        continue;
      }
      if (p.kind === "model") {
        const st = modelStats(p);
        grid.append(h("article", { class: "card" },
          h("button", { class: "cardmain", onclick: () => this.open(p.id), "aria-label": `เปิด ${p.name}` },
            p.thumb ? h("img", { src: p.thumb, alt: "" }) : h("div", { class: "thumbph", html: icon("model") }),
            h("div", { class: "cardtext" }, h("strong", {}, p.name), h("span", {}, `${st.bones} กระดูก · ${st.cubes} ชิ้น · ${timeAgo(p.modified)}`))),
          h("button", { class: "iconbtn cardmenu", "aria-label": `ตัวเลือก ${p.name}`, html: icon("more"), onclick: (e) => this.cardMenu(p, e) })));
        continue;
      }
      const keys = (p.actors || [{ tracks: p.tracks || {} }]).reduce((n, a) => n + Object.values(a.tracks || {}).reduce((s, t) => s + t.rot.length + t.pos.length, 0), 0);
      const card = h("article", { class: "card" },
        h("button", { class: "cardmain", onclick: () => this.open(p.id), "aria-label": `เปิด ${p.name}` },
          p.thumb ? h("img", { src: p.thumb, alt: "" }) : h("div", { class: "thumbph animph", html: animLoopIcon() }),
          h("div", { class: "cardtext" }, h("strong", {}, p.name), h("span", {}, `${keys} คีย์ · ${(p.length / p.fps).toFixed(1)} วิ · ${timeAgo(p.modified)}`))),
        h("button", { class: "iconbtn cardmenu", "aria-label": `ตัวเลือก ${p.name}`, html: icon("more"), onclick: (e) => this.cardMenu(p, e) }));
      grid.append(card);
    }
  }

  cardMenu(p, e) {
    this.menu(e.clientX, e.clientY, [
      { icon: "edit", label: "เปลี่ยนชื่อ", run: async () => {
        const n = await dialog({ title: "เปลี่ยนชื่อ", input: { value: p.name, max: 40 }, buttons: [{ label: "ยกเลิก", value: null }, { label: "บันทึก", value: true, primary: true }] });
        if (n) { p.name = n; p.modified = Date.now(); await store.saveProject(p); this.showHub(); }
      } },
      { icon: "dup", label: "ทำสำเนา", run: async () => {
        const q = deepClone(p);
        if (p.kind === "model") { q.id = uid("m_"); q.name = `${p.name} (สำเนา)`.slice(0, 40); q.modified = Date.now(); await store.saveProject(q); this.showHub(); return; }
        if (p.kind === "fx") { q.id = uid("fx_"); q.pack = null; q.name = `${p.name} (สำเนา)`.slice(0, 40); q.modified = Date.now(); await store.saveProject(ensurePack(q)); this.showHub(); return; }
        const fresh = newProject();
        q.id = fresh.id; q.pack = fresh.pack; q.name = `${p.name} (สำเนา)`.slice(0, 40); q.modified = Date.now();
        const map = {};
        for (const sid of Object.keys(q.sounds)) { const ns = uid("s_"); map[sid] = ns; const b = await store.getSound(sid); if (b) await store.putSound(ns, b); }
        q.sounds = Object.fromEntries(Object.entries(q.sounds).map(([k, v]) => [map[k], v]));
        for (const ev of q.events) if (ev.sid) ev.sid = map[ev.sid] || null;
        await store.saveProject(q); this.showHub();
      } },
      { icon: "save", label: "สำรองไฟล์", run: () => this.backup(p) },
      { icon: "trash", label: "ลบ", danger: true, run: async () => {
        if (await confirmBox(`ลบ "${p.name}"?`, "ลบแล้วกู้คืนไม่ได้ ถ้ายังไม่ได้สำรองไฟล์ควรสำรองก่อน", "ลบ", true)) { await store.deleteProject(p); this.showHub(); }
      } },
    ]);
  }

  async create() {
    if ((this.hubCat || "anim") === "model") return this.createModel();
    if (this.hubCat === "fx") {
      const e = ensurePack(newEffect("เอฟเฟคใหม่"));
      await store.saveProject(e);
      return this.open(e.id, e);
    }
    const body = await this.bodyPicker({ title: "เลือกตัวละครตั้งต้น", ok: "สร้าง", withImport: true });
    if (!body) return;
    const p = newProject(`สกิล ${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`, body);
    await store.saveProject(p);
    await this.open(p.id, p);
  }

  async createModel() {
    const st = { template: "steve", joints: { ...ALL_JOINTS } };
    let done = null;
    const cards = h("div", { class: "bodycards" }), chips = h("div", { class: "jointchips" });
    const draw = () => {
      cards.innerHTML = "";
      for (const [id, label, sub, fig] of [["steve", "Steve", "แขนกว้าง", bodyFigure(false, st.joints)], ["alex", "Alex", "แขนเล็ก", bodyFigure(true, st.joints)], ["empty", "ว่างเปล่า", "เริ่มจากศูนย์", icon("model")]]) {
        cards.append(h("button", { class: `bodycard ${st.template === id ? "on" : ""}`, onclick: () => { st.template = id; draw(); } }, h("span", { class: "bodyfig", html: fig }), h("b", {}, label), h("small", {}, sub)));
      }
      cards.append(h("button", { class: "bodycard import", onclick: async () => {
        const f = await pickFile(".bbmodel,.json,application/json");
        if (!f) return;
        try { const r = await readModelFile(f); if (r.note) toast(r.note, "warn", 5000); done = { geo: r.geo, png: r.png, name: f.name.replace(/\.(bbmodel|json)$/i, "").replace(/\.geo$/i, "") }; closeTopDialog(); }
        catch (e) { dialog({ title: "นำเข้าไม่ได้", body: e.message || "ไฟล์ไม่ถูกต้อง" }); }
      } }, h("span", { class: "bodyfig", html: icon("model") }), h("b", {}, "Blockbench"), h("small", {}, ".bbmodel / .geo.json")));
      chips.innerHTML = "";
      if (st.template !== "empty") for (const j of JOINTS) chips.append(h("button", { class: `chip ${st.joints[j.id] ? "on" : ""}`, onclick: () => { st.joints[j.id] = !st.joints[j.id]; draw(); } }, j.label));
    };
    draw();
    const v = await dialog({ title: "สร้างโมเดลใหม่", wide: true, body: h("div", { class: "bodypick" }, cards, h("div", { class: "subhead" }, "ข้อต่อ (สำหรับตัวละคร)"), chips),
      buttons: [{ label: "ยกเลิก", value: null }, { label: "สร้าง", value: "ok", primary: true }] });
    if (!done && v !== "ok") return;
    const m = done ? newModel(done.name || "โมเดลนำเข้า", { geo: done.geo, png: done.png }) : newModel(st.template === "empty" ? "โมเดลใหม่" : `ตัวละคร ${st.template === "alex" ? "Alex" : "Steve"}`, st);
    await store.saveProject(m);
    await this.open(m.id, m);
  }

  // projects from the Model Studio, as cards to pick from
  async pickMyModel(title = "เลือกโมเดลของฉัน") {
    let list = [];
    try { list = (await store.listProjects()).filter((p) => p.kind === "model"); } catch (e) { list = []; }
    if (!list.length) { await dialog({ title, body: "ยังไม่มีโมเดล สร้างได้ที่หน้าแรก หมวดโมเดล" }); return null; }
    let pick = null;
    const grid = h("div", { class: "modelpick" }, list.map((m) => h("button", { class: "mpcard", onclick: () => { pick = m; closeTopDialog(); } },
      m.thumb ? h("img", { src: m.thumb, alt: "" }) : h("div", { class: "thumbph", html: icon("model") }), h("b", {}, m.name), h("small", {}, `${modelStats(m).cubes} ชิ้น`))));
    await dialog({ title, body: grid, wide: true, buttons: [{ label: "ยกเลิก", value: null }] });
    if (!pick) return null;
    return { rig: asRig(pick), png: pick.png || null, name: pick.name };
  }

  // Body choice: Steve / Alex with joint chips, or a Blockbench model. Resolves to { base, joints } | { rig, png } | null.
  bodyPicker({ title, ok, withImport = false, cur = null }) {
    const st = { base: cur && cur.base === "alex" ? "alex" : "steve", joints: { ...(cur ? cur.joints : ALL_JOINTS) } };
    let done = null;
    const cards = h("div", { class: "bodycards" });
    const chips = h("div", { class: "jointchips" });
    const draw = () => {
      cards.innerHTML = "";
      for (const b of BASES) {
        const c = h("button", { class: `bodycard ${st.base === b.id ? "on" : ""}`, "aria-pressed": String(st.base === b.id), onclick: () => { st.base = b.id; draw(); } },
          h("span", { class: "bodyfig", html: bodyFigure(b.id === "alex", st.joints) }), h("b", {}, b.label), h("small", {}, b.sub));
        cards.append(c);
      }
      if (withImport) {
        cards.append(h("button", { class: "bodycard import", onclick: async () => {
          const r = await this.pickMyModel();
          if (r) { done = r; wrapClose(); }
        } }, h("span", { class: "bodyfig", html: icon("sculpt") }), h("b", {}, "โมเดลของฉัน"), h("small", {}, "จากหมวดโมเดล")));
        cards.append(h("button", { class: "bodycard import", onclick: async () => {
          const r = await this.pickFileModel();
          if (r) { done = r; wrapClose(); }
        } }, h("span", { class: "bodyfig", html: icon("model") }), h("b", {}, "Blockbench"), h("small", {}, ".bbmodel / .geo.json")));
      }
      chips.innerHTML = "";
      for (const j of JOINTS) {
        chips.append(h("button", { class: `chip ${st.joints[j.id] ? "on" : ""}`, "aria-pressed": String(!!st.joints[j.id]), onclick: () => { st.joints[j.id] = !st.joints[j.id]; draw(); } }, j.label));
      }
    };
    draw();
    const body = h("div", { class: "bodypick" }, cards, h("div", { class: "subhead" }, "ข้อต่อเสริม"), chips,
      h("p", { class: "hint" }, "ข้อต่อช่วยให้แขนขางอได้ ใช้ IK ลากมือหรือเท้าได้ ส่วนตัวผู้เล่นในเกมยังงอได้แค่ข้อหลัก"));
    let wrapClose = () => {};
    const pr = dialog({ title, body, wide: true, buttons: [{ label: "ยกเลิก", value: null }, { label: ok, value: "ok", primary: true }] });
    // the dialog has no external close: click its cancel button to finish when a model was picked
    wrapClose = () => { closeTopDialog(); };
    return pr.then((v) => done || (v === "ok" ? { base: st.base, joints: st.joints } : null));
  }

  // an item or body: from the user's models, or straight from a Blockbench file
  async pickModel() {
    const v = await dialog({ title: "เลือกโมเดล", body: "ใช้โมเดลที่ปั้นไว้ในแอป หรือไฟล์จาก Blockbench", buttons: [{ label: "ยกเลิก", value: null }, { label: "ไฟล์ Blockbench", value: "file" }, { label: "โมเดลของฉัน", value: "mine", primary: true }] });
    if (v === "mine") return this.pickMyModel();
    if (v === "file") return this.pickFileModel();
    return null;
  }
  async pickFileModel() {
    const f = await pickFile(".bbmodel,.json,application/json");
    if (!f) return null;
    try {
      const r = await readModelFile(f);
      const st = rigStats(r.geo);
      if (r.note) toast(r.note, "warn", 5000);
      if (st.cubes > 2000) toast(`โมเดลมี ${st.cubes} ชิ้น อาจหนักบนมือถือ`, "warn", 5000);
      return { rig: { kind: "custom", geo: r.geo, src: f.name }, png: r.png };
    } catch (e) { dialog({ title: "นำเข้าโมเดลไม่ได้", body: e.message || "ไฟล์ไม่ถูกต้อง" }); return null; }
  }

  async open(id, given = null) {
    let p = given;
    try { if (!p) p = await store.loadProject(id); } catch (e) { p = null; }
    if (!p) { toast("เปิดโปรเจกต์ไม่ได้", "error"); return; }
    if (p.kind === "fx") {
      try { const { FxStudio } = await import("./fx/studio.js"); this.fxs = this.fxs || new FxStudio(this); await this.fxs.open(p); }
      catch (e) { console.error(e); dialog({ title: "เปิดเอฟเฟคไม่ได้", body: "เครื่องนี้แสดง 3 มิติไม่ได้ หรือไฟล์เสีย" }); this.showHub(); }
      return;
    }
    if (p.kind === "model") {
      this.modeler = this.modeler || new ModelStudio(this);
      try { await this.modeler.open(p); } catch (e) { console.error(e); dialog({ title: "เปิดโมเดลไม่ได้", body: "เครื่องนี้แสดง 3 มิติไม่ได้ หรือไฟล์เสีย" }); this.showHub(); }
      return;
    }
    this.p = normalize(p);
    this.frame = 0; this.sel = null; this.selectedBone = null; this.mode = "edit"; this.panelTab = "ctx"; this.multi = false;
    this.undoStack = []; this.redoStack = []; this.liveKey = null;
    this.sounds = new Map();
    for (const sid of Object.keys(this.p.sounds)) { try { const b = await store.getSound(sid); if (b) this.sounds.set(sid, new Uint8Array(b)); } catch (e) { } }
    $("#hub").hidden = true;
    $("#editor").hidden = false;
    try { this.ensureEditor(); }
    catch (e) {
      // no WebGL (very old device, or 3D turned off): stay on the hub instead of a broken editor
      console.error(e);
      this.viewport = null; this.timeline = null; this.p = null;
      $("#editor").hidden = true; $("#hub").hidden = false;
      dialog({ title: "เปิดมุมมอง 3 มิติไม่ได้", body: "เบราว์เซอร์หรืออุปกรณ์นี้ปิด WebGL ไว้ ลองเปิดในเบราว์เซอร์อื่นหรืออุปกรณ์อื่น งานที่บันทึกไว้ยังอยู่ครบ" });
      return;
    }
    this.viewport.setMode("edit");
    this.viewport.setGizmoSize(this.gizmoK());
    this.viewport.frameCharacter();
    this.viewport.setSelected(null);
    await this.applyRig();
    this.viewport.frameCharacter();
    this.timeline.fit();
    this.updateTop();
    this.refresh();
    if (!this.tourDone) setTimeout(() => this.tour(), 400);
  }

  // ================================================================== editor shell
  ensureEditor() {
    if (this.viewport) return;
    this.viewport = new Viewport($("#vp"), {
      onPick: (b, actor, cube, item) => { if (actor && actor !== this.p.active) this.setActiveActor(actor, false); this.selectBone(b); this.pickItem(item); },
      onRotateStart: (b, ax) => { this.liveKey = null; this.live(`gizmo-${b}-${ax}`, () => {}); },
      onRotate: (b, ax, d) => {
        const i = { x: 0, y: 1, z: 2 }[ax];
        const cur = this.editPose(b).rot;
        this.live(`gizmo-${b}-${ax}`, () => this.setBoneAxis(b, "rot", i, cur[i] + d));
      },
      onRotateEnd: () => this.endLive(),
      onIKStart: (chain) => {
        this.liveKey = null;
        const end = chain.bones[chain.bones.length - 1];
        if (!chain.bones.includes(this.selectedBone)) { this.selectedBone = end; this.viewport.setSelected(end); this.sel = null; }
        this.live(`ik-${chain.id}`, () => {});
      },
      onIK: (chain, target) => {
        if (this.playing) this.pause();
        const f = Math.round(this.frame), cur = {};
        for (const b of chain.bones) cur[b] = this.editPose(b).rot;
        const r = solveIK(this.viewport.rig, chain, target, cur);
        this.live(`ik-${chain.id}`, () => { for (const [b, v] of Object.entries(r)) setKey(this.p, b, "rot", f, v); });
      },
      onIKEnd: () => this.endLive(),
      onMoveStart: (b) => { this.liveKey = null; this.moveStart = [...this.editPose(b).pos]; this.live(`move-${b}`, () => {}); },
      onMove: (b, d) => {
        if (this.playing) this.pause();
        const f = Math.round(this.frame), s0 = this.moveStart || [0, 0, 0];
        const v = s0.map((x, i) => Math.round((x + d[i]) * 100) / 100);
        this.live(`move-${b}`, () => setKey(this.p, b, "pos", f, v));
      },
      onMoveEnd: () => this.endLive(),
      onPaint: (hit, phase) => this.paintAt(hit, phase),
      onCineEdit: () => this.renderPanel(),
    });
    this.timeline = new Timeline($("#tlcv"), this);
    this.buildTop();
    this.buildTlBar();
    this.buildVpTools();
  }

  buildTop() {
    const t = $("#top");
    t.innerHTML = "";
    const btn = (id, name, label, run, cls = "") => {
      const b = h("button", { id, class: `iconbtn ${cls}`, "aria-label": label, title: label, onclick: run });
      b.innerHTML = icon(name);
      return b;
    };
    t.append(
      btn("btnBack", "back", "ออกจากโปรเจกต์", () => this.showHub()),
      h("button", { id: "projName", class: "projname", onclick: () => this.renamePrompt(), "aria-label": "เปลี่ยนชื่อสกิล" }),
      h("div", { class: "spacer" }),
      btn("btnUndo", "undo", "ย้อนกลับ", () => this.undo()),
      btn("btnRedo", "redo", "ทำซ้ำ", () => this.redo()),
      h("div", { class: "sep" }),
      (() => { const b = h("button", { id: "btnLib", class: "pill", onclick: () => this.projectLibrary() }); b.innerHTML = `${icon("folderIn")}<span>คลังของฉัน</span>`; return b; })(),
      (() => { const b = h("button", { id: "btnCine", class: "pill", onclick: () => this.toggleCine(), "aria-pressed": "false" }); b.innerHTML = `${icon("cine")}<span>มองผ่านกล้อง</span>`; return b; })(),
      (() => { const b = h("button", { id: "btnExport", class: "pill primary", onclick: () => this.exportDialog() }); b.innerHTML = `${icon("export")}<span>ส่งออก</span>`; return b; })(),
      btn("btnHelp", "help", "ทัวร์และช่วยเหลือ", () => this.tour()),
    );
  }

  buildTlBar() {
    const bar = $("#tlbar");
    bar.innerHTML = "";
    const b = (id, name, label, run, cls = "") => {
      const x = h("button", { id, class: `iconbtn ${cls}`, "aria-label": label, title: label, onclick: run });
      x.innerHTML = icon(name);
      return x;
    };
    const grp = (...k) => h("div", { class: "grp" }, ...k);
    bar.append(
      grp(b("btnFirst", "first", "ไปต้นท่า", () => this.setFrame(0)), b("btnPrev", "prev", "ถอยหนึ่งเฟรม", () => this.step(-1)),
        b("btnPlay", "play", "เล่น", () => this.togglePlay(), "play"), b("btnNext", "next", "ไปหนึ่งเฟรม", () => this.step(1)), b("btnLast", "last", "ไปท้ายท่า", () => this.setFrame(this.p.length))),
      h("span", { id: "frameRead", class: "frameread" }),
      grp(b("btnKey", "keyAdd", "ใส่คีย์ที่เฟรมนี้", () => this.keyHere()), b("btnDel", "trash", "ลบที่เลือก", () => this.deleteSelection()),
        b("btnHold", "hold", "เพิ่มช่วงกระตุก", () => this.addHold()), b("btnMulti", "multi", "เลือกหลายอัน", () => { this.multi = !this.multi; this.updateTop(); })),
      (() => { const x = h("button", { id: "btnEvent", class: "pill", onclick: (e) => this.eventMenu(e) }); x.innerHTML = `${icon("plus")}<span>เหตุการณ์</span>`; return x; })(),
      h("div", { class: "spacer" }),
      grp(b("btnOnion", "onion", "เงาท่าก่อน/หลัง", () => { this.onion = !this.onion; this.updateTop(); this.refresh({ panel: false }); }),
        b("btnFit", "frame", "พอดีจอ", () => this.timeline.fit()),
        b("btnFold", "tlfold", "ซ่อน/แสดงแถบเวลา", () => this.toggleFold()),
        b("btnExpand", "up", "ขยายเป็นตารางคีย์", () => this.toggleExpand()),
        b("btnTlHelp", "help", "ช่วยเหลือไทม์ไลน์", (e) => this.help("timeline", e.currentTarget))),
    );
  }

  buildVpTools() {
    const v = $("#vptools");
    v.innerHTML = "";
    const b = (name, label, run) => { const x = h("button", { class: "iconbtn float", "aria-label": label, title: label, onclick: run }); x.innerHTML = icon(name); return x; };
    const seg = h("div", { class: "toolseg", role: "group", "aria-label": "เครื่องมือ" });
    const mk = (id, name, label) => {
      const x = h("button", { class: `iconbtn float ${this.tool === id ? "on" : ""}`, "aria-label": label, title: label, "aria-pressed": String(this.tool === id),
        onclick: () => { this.setTool(id); } });
      x.innerHTML = icon(name); x.dataset.tool = id; return x;
    };
    seg.append(mk("rotate", "rotate", "หมุน (R)"), mk("move", "move", "เลื่อน/ดึงข้อต่อ (G)"));
    this.toolSeg = seg;
    const ik = b("ik", "IK ลากมือ/เท้า", () => { this.ik = !this.ik; this.viewport.setIK(this.ik); ik.classList.toggle("on", this.ik); ik.setAttribute("aria-pressed", String(this.ik)); if (this.ik) toast("ลากจุดสีเหลืองที่มือหรือเท้า แขนขาจะงอตาม"); });
    ik.id = "btnIK"; ik.classList.toggle("on", !!this.ik); ik.setAttribute("aria-pressed", String(!!this.ik));
    v.append(seg, ik, b("frame", "จัดมุมให้เห็นตัวละคร", () => this.viewport.frameCharacter()), b("help", "ช่วยเหลือมุมมอง 3 มิติ", (e) => this.help("viewport", e.currentTarget)));
  }

  updateTop() {
    if (!this.p) return;
    $("#projName").textContent = this.p.name;
    $("#btnUndo").disabled = !this.undoStack.length;
    $("#btnRedo").disabled = !this.redoStack.length;
    const cine = $("#btnCine");
    cine.classList.toggle("on", this.mode === "cine");
    cine.setAttribute("aria-pressed", String(this.mode === "cine"));
    $("#btnPlay").innerHTML = icon(this.playing ? "pause" : "play");
    $("#btnPlay").setAttribute("aria-label", this.playing ? "หยุด" : "เล่น");
    $("#btnOnion").classList.toggle("on", this.onion);
    $("#btnMulti").classList.toggle("on", this.multi);
    $("#btnExpand").innerHTML = icon(this.timeline.expanded ? "down" : "up");
    $("#editor").classList.toggle("tl-expanded", this.timeline.expanded && !this.tlFold);
    $("#editor").classList.toggle("tl-folded", !!this.tlFold);
    $("#btnFold").innerHTML = icon(this.tlFold ? "tlshow" : "tlfold");
    $("#btnExpand").hidden = !!this.tlFold;
    $("#frameRead").innerHTML = `${Math.round(this.frame)} / ${this.p.length}<span class="secs">  ·  ${(this.frame / this.p.fps).toFixed(2)} วิ</span>`;
    $("#vphint").hidden = !!(this.selectedBone || this.mode === "cine");
    $("#vphint").textContent = "แตะชิ้นส่วนตัวละครเพื่อเลือก";
    $("#cinebadge").hidden = this.mode !== "cine";
  }

  // fold the timeline down to its bar: more room for the 3D view on a short screen
  toggleFold() {
    this.tlFold = !this.tlFold;
    this.updateTop();
    requestAnimationFrame(() => { this.timeline.resize(); this.viewport.resize(); });
  }
  toggleExpand() {
    this.timeline.expanded = !this.timeline.expanded;
    this.updateTop();
    requestAnimationFrame(() => { this.timeline.resize(); this.viewport.resize(); });
  }

  // ================================================================== state changes + undo
  snapshot() { return JSON.stringify(this.p); }
  pushUndo() {
    const snap = this.snapshot();
    this.undoStack.push(snap);
    // big HD textures make each step heavy: keep fewer steps then
    const max = snap.length > 2e6 ? 20 : MAX_UNDO;
    while (this.undoStack.length > max) this.undoStack.shift();
    this.redoStack = [];
  }
  commit(label, fn, opts = {}) {
    if (!this.p) return;
    this.liveKey = null;
    this.pushUndo();
    fn(this.p);
    this.changed();
    if (opts.select !== undefined) this.sel = opts.select;
    this.refresh();
  }
  // live edits (slider drag, ring drag): one undo step per gesture
  live(key, fn) {
    if (this.liveKey !== key) { this.pushUndo(); this.liveKey = key; }
    fn();
    this.changed(false);
    this.refresh({ panel: false });
  }
  endLive() { this.liveKey = null; this.save(); this.renderPanel(); this.updateTop(); }
  changed(save = true) { this.p.modified = Date.now(); if (save) this.save(); else this.save(); }
  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.snapshot());
    this.p = JSON.parse(this.undoStack.pop());
    this.afterHistory();
  }
  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.snapshot());
    this.p = JSON.parse(this.redoStack.pop());
    this.afterHistory();
  }
  afterHistory() {
    this.liveKey = null; this.sel = null;
    this.frame = Math.min(this.frame, this.p.length);
    this.applyRig();
    this.save();
    this.refresh();
  }

  async persist(thumb = false) {
    if (!this.p) return;
    try {
      if (thumb && this.viewport) this.p.thumb = this.makeThumb();
      await store.saveProject(this.p);
    } catch (e) { if (!this.saveWarned) { this.saveWarned = true; toast("บันทึกในเครื่องไม่สำเร็จ ใช้ปุ่มสำรองไฟล์เก็บงานไว้", "error", 5000); } }
  }
  makeThumb() {
    try {
      const src = this.viewport.renderer.domElement;
      this.viewport.drawClean();
      const c = document.createElement("canvas"); c.width = 320; c.height = 200;
      const g = c.getContext("2d");
      const s = Math.max(c.width / src.width, c.height / src.height);
      g.drawImage(src, (c.width - src.width * s) / 2, (c.height - src.height * s) / 2, src.width * s, src.height * s);
      return c.toDataURL("image/jpeg", 0.72);
    } catch (e) { return this.p.thumb || null; }
  }

  // ================================================================== frame + playback
  setFrame(f) {
    if (!this.p) return;
    this.frame = clamp(f, 0, this.p.length);
    this.timeline.ensureVisible(this.frame);
    this.refresh();
  }
  step(d) { this.pause(); this.setFrame(Math.round(this.frame) + d); }
  togglePlay() { this.playing ? this.pause() : this.play(); }
  play() {
    if (!this.p || this.playing) return;
    if (this.frame >= this.p.length) this.frame = 0;
    this.audioCtx();
    this.playing = true;
    this.viewport.playing = true;
    let last = performance.now(), prev = this.frame;
    const loop = (now) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      let f = this.frame + dt * this.p.fps;
      let wrapped = false;
      if (f >= this.p.length) { if (this.p.loop && this.p.length > 0) { f = f % this.p.length; wrapped = true; } else f = this.p.length; }
      this.fireSounds(prev, f, wrapped);
      prev = f;
      this.frame = f;
      this.timeline.ensureVisible(f);
      this.refresh({ panel: false });
      if (!this.p.loop && f >= this.p.length) { this.pause(); return; }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.updateTop();
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    if (this.viewport) this.viewport.playing = false;
    cancelAnimationFrame(this.raf);
    this.frame = Math.round(this.frame);
    this.refresh();
  }

  // ================================================================== render
  refresh({ panel = true } = {}) {
    const p = this.p;
    if (!p || !this.viewport) return;
    const t = this.frame;
    this.viewport.setPoses(Object.fromEntries(p.actors.map((a) => [a.id, facePose(a.rig, a.expr, t, poseAt(p, t, a))])));
    for (const a of p.actors) { this.viewport.placeActor(a.id, a.place); if (a.items.length) this.viewport.placeItems(a.id, a.items); }
    // onion skin: the keys either side of the playhead
    if (this.onion && !this.playing) {
      const fs = allKeyFrames(p);
      const r = Math.round(t);
      const prev = [...fs].reverse().find((f) => f < r), next = fs.find((f) => f > r);
      this.viewport.setGhosts([prev !== undefined ? poseAt(p, prev) : null, next !== undefined ? poseAt(p, next) : null]);
    } else this.viewport.setGhosts(null);
    // particles
    const items = [];
    for (const e of p.events) {
      if (e.type !== "particle" || !e.fx) continue;
      const age = (t - e.f) / p.fps;
      if (age < 0 || age > eventSeconds(e) + 0.05) continue;
      items.push({ fx: e.fx, seed: seedOf(e.id), age, origin: [-e.fx.off[2], e.fx.off[1], e.fx.off[0]] });
    }
    this.viewport.setParticles(items);
    this.fxPreview(t);
    // camera
    const cam = p.camera.keys.length ? cameraAt(p, t) : null;
    if (cam && !p.camera.fov) cam.fov = 70;
    this.viewport.setCine(cam, this.mode === "cine" ? this.shakeAt(t) : null);
    if (this.mode === "edit") {
      const K = p.camera.keys;
      const pts = [];
      if (K.length > 1) { const a = K[0].f, b = K[K.length - 1].f, n = Math.min(160, Math.max(2, (b - a) * 2)); for (let i = 0; i <= n; i++) pts.push(cameraAt(p, a + ((b - a) * i) / n).p); }
      this.viewport.setCamTrack(pts, K.map((k) => k.p));
    }
    this.fadeOverlay(t);
    this.timeline.draw();
    this.updateTop();
    if (panel) this.renderPanel();
  }
  refreshSoft() { this.changed(false); this.refresh({ panel: false }); }
  renderPanel() { if (this.p) renderPanel(this, $("#panel")); }

  shakeAt(t) {
    const sec = t / this.p.fps;
    let amp = 0, rot = 0;
    for (const e of this.p.events) {
      if (e.type !== "shake") continue;
      const a = e.f / this.p.fps;
      if (sec < a || sec > a + e.seconds) continue;
      if (e.mode === "positional") amp += e.intensity; else rot += e.intensity;
    }
    if (!amp && !rot) return null;
    const n = (k) => Math.sin(sec * 61 + k * 1.7) * 0.6 + Math.sin(sec * 97 + k * 3.1) * 0.4;
    return { p: [n(1) * amp * 0.12, n(2) * amp * 0.12, n(3) * amp * 0.12], r: [n(4) * rot * 2.2, n(5) * rot * 2.2, n(6) * rot * 1.2] };
  }
  fadeOverlay(t) {
    const el = $("#fade");
    let a = 0, col = "#000";
    if (this.mode === "cine") {
      const sec = t / this.p.fps;
      for (const e of this.p.events) {
        if (e.type !== "fade") continue;
        const s = sec - e.f / this.p.fps;
        if (s < 0 || s > e.fin + e.hold + e.fout) continue;
        const v = s < e.fin ? (e.fin ? s / e.fin : 1) : s < e.fin + e.hold ? 1 : (e.fout ? 1 - (s - e.fin - e.hold) / e.fout : 0);
        if (v > a) { a = v; col = e.color; }
      }
    }
    el.style.background = col; el.style.opacity = String(clamp(a, 0, 1));
  }

  // ================================================================== selection
  select(sel, render = true) {
    this.sel = sel && (sel.items ? sel.items.length : true) ? sel : null;
    if (this.sel && this.sel.kind === "keys") {
      const bones = [...new Set(this.sel.items.filter((i) => i.row.startsWith("bone:")).map((i) => i.row.slice(5)))];
      if (bones.length === 1) { this.selectedBone = bones[0]; this.viewport.setSelected(bones[0]); }
    }
    this.panelTab = "ctx";
    if (render) this.refresh(); else this.timeline.draw();
  }
  selectBone(b, tab = null) {
    this.selectedBone = b;
    this.viewport.setSelected(b);
    this.sel = null;
    // painting keeps its own tab; picking a part while sculpting stays there too
    this.panelTab = tab || (this.tool === "paint" || (this.panelTab === "sculpt" && this.partOf(b)) ? "sculpt" : "ctx");
    this.refresh();
  }

  // tracks addressed by a timeline row
  rowTracks(rowId) {
    const p = this.p;
    if (rowId === "cam") return [];
    const bones = rowId.startsWith("bone:") ? [rowId.slice(5)] : this.selectedBone ? [this.selectedBone] : Object.keys(T(p));
    const out = [];
    for (const b of bones) for (const ch of ["rot", "pos"]) out.push({ bone: b, ch });
    return out;
  }
  keysOf(rowId, f) {
    if (rowId === "cam") return this.p.camera.keys.filter((k) => k.f === f);
    return this.rowTracks(rowId).map(({ bone, ch }) => track(this.p, bone, ch).find((k) => k.f === f)).filter(Boolean);
  }
  segEase(rowId, f) { const k = this.keysOf(rowId, f)[0]; return k ? k.e : null; }
  hasNextKey(rowId, f) {
    if (rowId === "cam") return this.p.camera.keys.some((k) => k.f > f);
    return this.rowTracks(rowId).some(({ bone, ch }) => track(this.p, bone, ch).some((k) => k.f > f));
  }
  setEase(items, e) {
    this.commit("ease", () => { for (const it of items) for (const k of this.keysOf(it.row, it.f)) k.e = { n: e.n, p: [...e.p] }; });
  }

  // ================================================================== bones
  editPose(bone) {
    const t = T(this.p)[bone];
    const f = Math.round(this.frame);
    return { rot: (t && channelAt(this.p, t.rot, f)) || [0, 0, 0], pos: (t && channelAt(this.p, t.pos, f)) || [0, 0, 0] };
  }
  hasKey(bone, ch, f) { return track(this.p, bone, ch).some((k) => k.f === f); }
  setBoneAxis(bone, ch, i, v) {
    if (this.playing) this.pause();
    const f = Math.round(this.frame);
    const cur = [...this.editPose(bone)[ch]];
    cur[i] = Math.round(v * 100) / 100;
    setKey(this.p, bone, ch, f, cur);
  }
  keyBone(bone) {
    const f = Math.round(this.frame), cur = this.editPose(bone);
    this.commit("key", (p) => { setKey(p, bone, "rot", f, cur.rot); });
    toast(`ใส่คีย์ ${this.label(bone)} ที่เฟรม ${f}`);
  }
  keyHere() {
    const f = Math.round(this.frame);
    if (this.mode === "cine") { this.recordCamKey(f); return; }
    if (this.selectedBone) { this.keyBone(this.selectedBone); return; }
    // nothing selected: key every bone that already moves, so the whole pose is pinned here
    const bones = Object.keys(T(this.p));
    if (!bones.length) { toast("เลือกชิ้นส่วนก่อน แล้วค่อยใส่คีย์", "warn"); return; }
    this.commit("key all", (p) => { for (const b of bones) { const c = this.editPose(b); if (T(p)[b].rot.length) setKey(p, b, "rot", f, c.rot); if (T(p)[b].pos.length) setKey(p, b, "pos", f, c.pos); } });
    toast(`ใส่คีย์ทุกชิ้นที่เฟรม ${f}`);
  }
  setPosKey(p, bone, v) { setKey(p, bone, "pos", Math.round(this.frame), v); }
  resetBone(bone) { const f = Math.round(this.frame); this.commit("reset", (p) => { setKey(p, bone, "rot", f, [0, 0, 0]); if (track(p, bone, "pos").length) setKey(p, bone, "pos", f, [0, 0, 0]); }); }
  deleteBoneKeyAt(bone, f) { this.commit("del key", (p) => { removeKey(p, bone, "rot", f); removeKey(p, bone, "pos", f); }); }

  // ================================================================== key selection ops
  selectedKeyRefs() {
    const out = [], cam = [];
    if (!this.sel || this.sel.kind !== "keys") return { out, cam };
    for (const it of this.sel.items) {
      if (it.row === "cam") { cam.push(it.f); continue; }
      for (const { bone, ch } of this.rowTracks(it.row)) if (track(this.p, bone, ch).some((k) => k.f === it.f)) out.push({ bone, ch, f: it.f });
    }
    return { out, cam };
  }
  moveSelectedKeys(df) {
    if (!df || !this.sel || this.sel.kind !== "keys") return;
    const { out, cam } = this.selectedKeyRefs();
    const L = this.p.length;
    this.commit("move keys", (p) => {
      moveKeys(p, out, df);
      if (cam.length) {
        const moving = p.camera.keys.filter((k) => cam.includes(k.f));
        const stay = p.camera.keys.filter((k) => !cam.includes(k.f));
        for (const k of moving) k.f = clamp(k.f + df, 0, L);
        const landed = new Set(moving.map((k) => k.f));
        p.camera.keys = stay.filter((k) => !landed.has(k.f)).concat(moving).sort((a, b) => a.f - b.f).filter((k, i, a) => i === 0 || a[i - 1].f !== k.f);
      }
    });
    this.sel = { kind: "keys", items: this.sel.items.map((i) => ({ row: i.row, f: clamp(i.f + df, 0, L) })) };
    this.refresh();
  }
  deleteSelection() {
    const s = this.sel;
    if (!s) { toast("ยังไม่ได้เลือกอะไร", "warn"); return; }
    if (s.kind === "keys") {
      const { out, cam } = this.selectedKeyRefs();
      this.commit("delete keys", (p) => { for (const r of out) removeKey(p, r.bone, r.ch, r.f); p.camera.keys = p.camera.keys.filter((k) => !cam.includes(k.f)); }, { select: null });
    } else if (s.kind === "event") this.commit("delete event", (p) => { p.events = p.events.filter((e) => e.id !== s.id); }, { select: null });
    else if (s.kind === "hold") this.commit("delete hold", (p) => { p.holds = p.holds.filter((x) => x.id !== s.id); }, { select: null });
    else toast("ลบเส้นไม่ได้ เลือกคีย์แทน", "warn");
  }
  copy() {
    const { out, cam } = this.selectedKeyRefs();
    if (!out.length && !cam.length) { toast("เลือกคีย์ก่อนคัดลอก", "warn"); return; }
    const f0 = Math.min(...out.map((r) => r.f), ...cam);
    this.clip = {
      keys: out.map((r) => { const k = track(this.p, r.bone, r.ch).find((x) => x.f === r.f); return { bone: r.bone, ch: r.ch, df: r.f - f0, v: [...k.v], e: deepClone(k.e) }; }),
      cam: cam.map((f) => { const k = this.p.camera.keys.find((x) => x.f === f); return { ...deepClone(k), df: f - f0 }; }),
    };
    toast(`คัดลอก ${out.length + cam.length} คีย์`);
  }
  paste() {
    if (!this.clip) { toast("ยังไม่ได้คัดลอกคีย์", "warn"); return; }
    const f = Math.round(this.frame);
    this.commit("paste", (p) => {
      for (const k of this.clip.keys) { const nf = f + k.df; if (nf > p.length) continue; const nk = setKey(p, k.bone, k.ch, nf, k.v); nk.e = deepClone(k.e); }
      for (const k of this.clip.cam) {
        const nf = f + k.df; if (nf > p.length) continue;
        p.camera.keys = p.camera.keys.filter((x) => x.f !== nf);
        p.camera.keys.push({ ...deepClone(k), id: uid("c_"), f: nf }); delete p.camera.keys[p.camera.keys.length - 1].df;
        p.camera.keys.sort((a, b) => a.f - b.f);
      }
    });
  }

  // ================================================================== holds
  addHold() {
    const f = Math.round(this.frame), L = this.p.length;
    if (f >= L - 1) { toast("เลื่อนหัวเล่นไปก่อนท้ายท่า", "warn"); return; }
    if (this.p.holds.some((x) => f >= x.s && f < x.e)) { toast("ตรงนี้มีช่วงกระตุกอยู่แล้ว", "warn"); return; }
    const next = this.p.holds.filter((x) => x.s > f).map((x) => x.s);
    const e = Math.min(L, f + 10, ...next);
    const hd = { id: uid("h_"), s: f, e, n: 2 };
    this.commit("hold", (p) => { p.holds.push(hd); p.holds.sort((a, b) => a.s - b.s); }, { select: { kind: "hold", id: hd.id } });
  }
  setHold(id, s, e) {
    const others = this.p.holds.filter((x) => x.id !== id);
    s = clamp(Math.round(s), 0, this.p.length - 1); e = clamp(Math.round(e), s + 1, this.p.length);
    for (const o of others) { if (s < o.e && e > o.s) { if (o.s >= s) e = Math.min(e, o.s); else s = Math.max(s, o.e); } }
    if (e <= s) { toast("ช่วงกระตุกทับกัน", "warn"); this.refresh(); return; }
    this.commit("hold edit", (p) => { const x = p.holds.find((q) => q.id === id); if (x) { x.s = s; x.e = e; } p.holds.sort((a, b) => a.s - b.s); });
  }
  updateHold(id, patch) { this.commit("hold n", (p) => { Object.assign(p.holds.find((q) => q.id === id) || {}, patch); }); }

  // ================================================================== events
  eventMenu(e) {
    const r = e.currentTarget.getBoundingClientRect();
    this.menu(r.left, r.top - 4, [
      ...FX_PRESETS.map((pr) => ({ icon: "particle", label: `อนุภาค: ${pr.label}`, run: () => this.addEvent("particle", pr.id) })),
      { icon: "shake", label: "สั่นกล้อง", run: () => this.addEvent("shake") },
      { icon: "fade", label: "เฟดจอ", run: () => this.addEvent("fade") },
      { icon: "sound", label: "เสียง (.ogg)", run: () => this.addEvent("sound") },
      { icon: "fx", label: "เอฟเฟคของฉัน", run: () => this.addEffectEvent() },
    ], true);
  }
  // ---------------- effects from the Effects Studio, shown in the viewport where they will play
  async fxProject(id) {
    this.fxCache = this.fxCache || new Map();
    if (this.fxCache.has(id)) return this.fxCache.get(id);
    this.fxCache.set(id, null);
    try {
      const { normalizeEffect } = await import("./fx/model.js");
      const p = await store.loadProject(id);
      this.fxCache.set(id, p ? normalizeEffect(p) : null);
    } catch (e) { this.fxCache.set(id, null); }
    this.refresh({ panel: false });
    return this.fxCache.get(id);
  }
  fxPreview(t) {
    const p = this.p, vp = this.viewport;
    if (!p || !vp) return;
    this.fxGizInfo = null;
    if (!vp.fxGizmo) vp.fxGizmo = this.effectArrows();
    this.fxViews = this.fxViews || new Map();
    const evs = p.events.filter((e) => e.type === "effect" && e.fxId);
    for (const [id, v] of this.fxViews) if (!evs.some((e) => e.id === id && e.fxId === v.fxId)) { v.view.dispose(); this.fxViews.delete(id); }
    if (!evs.length) return;
    if (!this.FxView) { import("./fx/preview.js").then((m) => { this.FxView = m.FxView; this.refresh({ panel: false }); }); return; }
    if (!vp.beforeDraw) vp.beforeDraw = [];
    if (!vp.beforeDraw.includes(this.fxDraw)) { this.fxDraw = this.fxDraw || (() => { for (const v of (this.fxViews || new Map()).values()) if (v.view.root.visible) v.view.draw(); }); vp.beforeDraw.push(this.fxDraw); }
    const pl = p.actors.find((a) => a.role === "player") || p.actors[0];
    for (const e of evs) {
      const fx = this.fxCache && this.fxCache.get(e.fxId);
      if (fx === undefined) { this.fxProject(e.fxId); continue; }
      if (!fx) continue;
      let v = this.fxViews.get(e.id);
      if (!v) { v = { fxId: e.fxId, view: new this.FxView(null, { embed: { scene: vp.scene, camera: vp.camera } }) }; v.view.setEffect(fx); this.fxViews.set(e.id, v); }
      const age = (t - e.f) / p.fps, root = v.view.root;
      root.visible = age >= 0 && age <= v.view.len + 0.3;
      const selected = this.sel && this.sel.kind === "event" && this.sel.id === e.id;
      if (!root.visible && !selected) continue;
      // where it plays: the skill's start (or the player now, when it follows), turned to the player's facing
      const place = pl.place || { x: 0, y: 0, z: 0, yaw: 0 }, yaw = place.yaw * Math.PI / 180, off = e.off || [0, 0, 0];
      let bx = place.x, bz = place.z;
      if (e.follow) {
        const r = vp.rigs && vp.rigs.get(pl.id), B = r && (r.rig.bones.body || r.rig.bones.root);
        if (B) { const w = B.outer.getWorldPosition(new THREE.Vector3()); bx = w.x; bz = w.z; }
      }
      const rx = -Math.cos(yaw), rz = -Math.sin(yaw), fx_ = -Math.sin(yaw), fz = Math.cos(yaw);
      root.position.set(bx + rx * off[0] + fx_ * off[2], place.y + off[1], bz + rz * off[0] + fz * off[2]);
      root.rotation.set(0, -(place.yaw + (e.yaw || 0)) * Math.PI / 180, 0);
      root.scale.setScalar(Math.max(0.1, e.scale || 1));
      if (root.visible) v.view.seek(age);
      if (selected) {
        // arrows around the whole effect, in the player's frame (the offsets are right / up / forward of the player)
        root.updateMatrixWorld(true);
        const B = v.view.effectBox(), s = fx.size || 1;
        this.fxGizInfo = { pos: root.localToWorld(new THREE.Vector3(-B.c[0] * s, B.c[1] * s, B.c[2] * s)), quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw), reach: B.r * s * Math.max(0.1, e.scale || 1), id: e.id };
        // first time it is picked: if the effect sits off screen (or behind the camera), turn the camera onto it
        if (this.fxFramed !== e.id && (v.view.pxLayers || []).every((q) => q.A)) {
          this.fxFramed = e.id;
          vp.applyCamera();
          const q = this.fxGizInfo.pos.clone().project(vp.camera);
          if (q.z > 1 || q.z < -1 || Math.abs(q.x) > 0.85 || Math.abs(q.y) > 0.85) {
            vp.orbit.target.copy(this.fxGizInfo.pos);
            vp.orbit.dist = Math.max(4, Math.min(60, this.fxGizInfo.reach * 2.4));
            vp.dirty = true;
          }
        }
      }
    }
    vp.dirty = true;
  }
  // handles on a held weapon in the 3D view: arrows slide it in the hand, rings turn it
  // tap a held weapon: its own axis handles show (rings with the rotate tool, arrows with the move tool)
  pickItem(id) {
    this.itemEdit = id ? { id } : null;
    if (!this.viewport.itemGizmo) this.viewport.itemGizmo = this.itemHandles();
    this.viewport.hideGizmo = !!id;   // the hand's own handles step aside
    this.viewport.dirty = true;
    if (id) this.renderPanel();
  }
  editItem(id) { this.pickItem(this.itemEdit && this.itemEdit.id === id ? null : id); if (this.itemEdit) toast("หมุน: เครื่องมือหมุน · ย้าย: เครื่องมือย้าย ทางซ้ายจอ"); }
  itemHandles() {
    let D = null;
    const cur = () => { const E = this.itemEdit; if (!E || !this.p) return null; const it = (this.actor.items || []).find((i) => i.id === E.id); return it ? { E, it } : null; };
    const holder = (it) => { const o = (this.viewport.rig.itemObjs || []).find((x) => x.id === it.id); return o && o.holder.parent ? o.holder : null; };
    const show = (it) => { this.viewport.rig.placeItem(it); this.viewport.dirty = true; };
    return {
      get: () => {
        const c = cur(); if (!c) return null;
        const H = holder(c.it); if (!H) return null;
        H.updateWorldMatrix(true, false);
        return { mode: "rotate", pos: H.getWorldPosition(new THREE.Vector3()), quat: H.parent.getWorldQuaternion(new THREE.Quaternion()), rot: c.it.rot };
      },
      start: () => { const c = cur(); if (!c) return; D = { at: [...c.it.at] }; this.live(`itemdrag-${c.it.id}`, () => {}); },
      move: (d) => {
        const c = cur(), H = c && holder(c.it); if (!H || !D) return;
        const P0 = H.parent.localToWorld(new THREE.Vector3(-D.at[0], D.at[1], D.at[2]));
        const L = H.parent.worldToLocal(P0.add(d));
        c.it.at = [round(-L.x, 2), round(L.y, 2), round(L.z, 2)];
        show(c.it);
      },
      turn: (axis, deg) => {
        const c = cur(); if (!c) return;
        const i = { x: 0, y: 1, z: 2 }[axis]; let v = c.it.rot[i] + deg;
        while (v > 180) v -= 360; while (v < -180) v += 360;
        c.it.rot[i] = round(v, 1);
        show(c.it);
      },
      end: () => { if (!D) return; D = null; this.endLive(); this.changed(true); this.renderPanel(); },
    };
  }
  // the move arrows around the selected effect event (the viewport draws them and reports drags in world units)
  effectArrows() {
    let D = null;
    const ev = () => this.p && this.fxGizInfo && this.p.events.find((q) => q.id === this.fxGizInfo.id);
    return {
      get: () => this.fxGizInfo,
      start: () => { const e = ev(); if (!e) return; e.off = [...(e.off || [0, 0, 0])]; D = { id: e.id, off: [...e.off] }; this.live(`fxdrag-${e.id}`, () => {}); },
      move: (d) => {
        const e = D && this.p.events.find((q) => q.id === D.id); if (!e) return;
        const pl = this.p.actors.find((a) => a.role === "player") || this.p.actors[0], yaw = ((pl.place && pl.place.yaw) || 0) * Math.PI / 180;
        e.off = [round(D.off[0] + d.x * -Math.cos(yaw) + d.z * -Math.sin(yaw), 2), round(clamp(D.off[1] + d.y, -3, 30), 2), round(D.off[2] + d.x * -Math.sin(yaw) + d.z * Math.cos(yaw), 2)];
        this.refresh({ panel: false });
      },
      end: () => { if (!D) return; D = null; this.endLive(); this.changed(true); this.renderPanel(); },
    };
  }
  // ---------------- my library: models and effects made in the other studios, as cards by category
  async projectLibrary(tab = "model") {
    let all = [];
    try { all = await store.listProjects(); } catch (e) { all = []; }
    const models = all.filter((p) => p.kind === "model"), effects = all.filter((p) => p.kind === "fx" && (p.layers || []).length);
    const { effectLength } = await import("./fx/model.js");
    const body = h("div", { class: "libsheet" }), tabs = h("div", { class: "segrow" }), grid = h("div", { class: "modelpick libgrid" });
    const draw = () => {
      tabs.innerHTML = ""; grid.innerHTML = "";
      for (const [id, label, n] of [["model", "โมเดล", models.length], ["fx", "เอฟเฟค", effects.length]]) tabs.append(h("button", { class: `chip ${tab === id ? "on" : ""}`, onclick: () => { tab = id; draw(); } }, `${label} ${n}`));
      const list = tab === "model" ? models : effects;
      if (!list.length) grid.append(h("p", { class: "hint" }, tab === "model" ? "ยังไม่มีโมเดล ปั้นได้ที่หน้าแรก หมวดโมเดล" : "ยังไม่มีเอฟเฟค สร้างได้ที่หน้าแรก หมวดเอฟเฟค"));
      for (const m of list) {
        const sub = tab === "model" ? `${modelStats(m).cubes} ชิ้น` : `${(m.layers || []).length} ชั้น · ${effectLength(m).toFixed(1)} วิ`;
        const acts = tab === "model"
          ? [h("button", { class: "btn small primary", onclick: () => { closeTopDialog(); this.addItem({ rig: asRig(m), png: m.png || null, name: m.name }); } }, "ถือในมือ")]
          : [h("button", { class: "btn small primary", onclick: () => { closeTopDialog(); this.addEffectEvent(null, m); } }, "ใส่ที่เฟรมนี้"),
            h("button", { class: "btn small", onclick: () => { closeTopDialog(); this.addEffectEvent(null, m, true); } }, "ติดตัว")];
        grid.append(h("div", { class: "mpcard libcard" }, m.thumb ? h("img", { src: m.thumb, alt: "" }) : h("div", { class: "thumbph", html: icon(tab === "model" ? "model" : "fx") }),
          h("b", {}, m.name), h("small", {}, sub), h("div", { class: "libacts" }, acts)));
      }
    };
    draw();
    body.append(tabs, grid, h("p", { class: "hint" }, "ของในมือปรับตำแหน่ง มุม ขนาดได้ในแผงตัวละคร ส่วนเอฟเฟคเลือกแล้วลากย้าย ยก ขยาย หมุน หรือให้ติดตัวผู้เล่นได้"));
    await dialog({ title: "คลังของฉัน", wide: true, body, buttons: [{ label: "ปิด", value: null }] });
  }
  // pick a project from the Effects Studio
  async pickEffect(title = "เลือกเอฟเฟคของฉัน") {
    let list = [];
    try { list = (await store.listProjects()).filter((p) => p.kind === "fx" && (p.layers || []).length); } catch (e) { list = []; }
    if (!list.length) { dialog({ title, body: "ยังไม่มีเอฟเฟค สร้างที่หมวดเอฟเฟคในหน้าแรกก่อน" }); return null; }
    let picked = null;
    const grid = h("div", { class: "modelpick" }, list.map((p) => h("button", { class: "mpcard", onclick: () => { picked = p; closeTopDialog(); } },
      p.thumb ? h("img", { src: p.thumb, alt: "" }) : h("div", { class: "thumbph", html: icon("fx") }), h("b", {}, p.name), h("small", {}, `${(p.layers || []).length} ชั้น`))));
    await dialog({ title, wide: true, body: grid, buttons: [{ label: "ยกเลิก", value: null }] });
    return picked;
  }
  async addEffectEvent(eventId = null, given = null, follow = false) {
    const p = given || await this.pickEffect();
    if (!p) return;
    const { effectLength } = await import("./fx/model.js");
    const patch = { fxId: p.id, name: p.name, len: +effectLength(p).toFixed(2) };
    if (!eventId && follow) patch.follow = true;
    if (eventId) { this.updateEvent(eventId, patch); return; }
    const ev = { ...deepClone(EVENT_DEFAULTS.effect), ...patch, id: uid("e_"), f: Math.round(this.frame) };
    this.commit("add event", (q) => { q.events.push(ev); }, { select: { kind: "event", id: ev.id } });
  }
  addEvent(type, preset) {
    const ev = { ...deepClone(EVENT_DEFAULTS[type]), id: uid("e_"), f: Math.round(this.frame) };
    if (type === "particle") ev.fx = presetFx(preset || "burst");
    if (type === "sound") { const first = Object.keys(this.p.sounds)[0]; ev.sid = first || null; }
    this.commit("add event", (p) => { p.events.push(ev); }, { select: { kind: "event", id: ev.id } });
    if (type === "sound" && !ev.sid) this.importSound(ev.id);
  }
  updateEvent(id, patch) { this.commit("event", (p) => { const e = p.events.find((x) => x.id === id); if (e) Object.assign(e, deepClone(patch)); }); }
  moveEvent(id, f) { this.commit("move event", (p) => { const e = p.events.find((x) => x.id === id); if (e) e.f = Math.max(0, Math.round(f)); }); }
  duplicateEvent(id) {
    const src = this.p.events.find((x) => x.id === id); if (!src) return;
    const c = { ...deepClone(src), id: uid("e_"), f: src.f + 2 };
    this.commit("dup event", (p) => { p.events.push(c); }, { select: { kind: "event", id: c.id } });
  }
  async importSound(eventId) {
    const file = await pickFile(".ogg,audio/ogg");
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isOggVorbis(bytes)) { dialog({ title: "ไฟล์นี้ใช้ไม่ได้", body: "เกมอ่านได้เฉพาะไฟล์ .ogg แบบ Vorbis แปลงไฟล์ก่อนแล้วลองใหม่" }); return; }
    if (bytes.length > 8 * 1024 * 1024) { toast("ไฟล์ใหญ่เกิน 8 MB", "error"); return; }
    const sid = uid("s_");
    try { await store.putSound(sid, bytes); } catch (e) { }
    this.sounds.set(sid, bytes);
    this.commit("sound", (p) => {
      p.sounds[sid] = { name: file.name.slice(0, 40), size: bytes.length };
      const e = eventId && p.events.find((x) => x.id === eventId);
      if (e) e.sid = sid;
    });
    toast("เพิ่มเสียงแล้ว");
  }
  audioCtx() {
    try { if (!this.actx) this.actx = new (window.AudioContext || window.webkitAudioContext)(); if (this.actx.state === "suspended") this.actx.resume(); } catch (e) { this.actx = null; }
    return this.actx;
  }
  async playSoundBytes(sid, vol = 1, pitch = 1) {
    const ctx = this.actx; const bytes = this.sounds.get(sid);
    if (!ctx || !bytes) return;
    try {
      this.decoded = this.decoded || new Map();
      if (!this.decoded.has(sid)) this.decoded.set(sid, await ctx.decodeAudioData(bytes.slice(0).buffer));
      const src = ctx.createBufferSource(); src.buffer = this.decoded.get(sid); src.playbackRate.value = pitch;
      const g = ctx.createGain(); g.gain.value = Math.min(2, vol);
      src.connect(g).connect(ctx.destination); src.start();
    } catch (e) { if (!this.audioWarned) { this.audioWarned = true; toast("เบราว์เซอร์นี้เล่นไฟล์ .ogg ไม่ได้ แต่ส่งออกได้ปกติ", "warn", 4000); } }
  }
  previewSound(e) { this.audioCtx(); this.playSoundBytes(e.sid, e.volume, e.pitch); }
  fireSounds(a, b, wrapped) {
    for (const e of this.p.events) {
      if (e.type !== "sound" || !e.sid) continue;
      const hit = wrapped ? (e.f >= a || e.f < b) : (e.f >= a && e.f < b);
      if (hit) this.playSoundBytes(e.sid, e.volume, e.pitch);
    }
  }

  // ================================================================== camera
  toggleCine() {
    this.pause();
    this.mode = this.mode === "cine" ? "edit" : "cine";
    this.viewport.setMode(this.mode);
    if (this.mode === "cine") {
      if (!this.p.camera.keys.length) { this.viewport.frameCharacter(); this.viewport.cineFree = true; this.viewport.cineFov = 70; }
      this.sel = null;
    }
    this.panelTab = "ctx";
    this.refresh();
  }
  recordCamKey(f) {
    if (this.mode !== "cine") { this.toggleCine(); toast("จัดมุมกล้องแล้วกดจำคีย์อีกครั้ง"); return; }
    const v = this.viewport.viewPose();
    const fov = this.p.camera.fov ? Math.round(v.fov) : 70;
    this.commit("cam key", (p) => {
      p.camera.on = true;
      const old = p.camera.keys.find((k) => k.f === f);
      const k = { id: old ? old.id : uid("c_"), f, p: v.p.map((x) => Math.round(x * 1000) / 1000), yaw: Math.round(v.yaw * 100) / 100, pitch: Math.round(v.pitch * 100) / 100, fov, e: old ? old.e : { n: "easeInOut", p: [0.65, 0, 0.35, 1] } };
      p.camera.keys = p.camera.keys.filter((x) => x.f !== f).concat([k]).sort((a, b) => a.f - b.f);
    });
    this.viewport.cineFree = false;
    toast(`จำคีย์กล้องที่เฟรม ${f}`);
    this.refresh();
  }
  viewFov() { return this.viewport.cineFree ? (this.viewport.cineFov || 70) : (cameraAt(this.p, this.frame) || { fov: 70 }).fov; }
  setViewFov(v) { if (!this.viewport.cineFree) this.viewport.takeOverCine(); this.viewport.cineFov = v; this.viewport.dirty = true; }

  // ================================================================== project settings
  async renamePrompt() {
    const n = await dialog({ title: "ชื่อสกิล", input: { value: this.p.name, max: 40 }, buttons: [{ label: "ยกเลิก", value: null }, { label: "บันทึก", value: true, primary: true }] });
    if (n) this.rename(n);
  }
  rename(n) {
    n = String(n || "").trim().slice(0, 40);
    if (!n) return;
    this.commit("rename", (p) => { const sameItem = p.trigger.item === p.name; p.name = n; if (sameItem) p.trigger.item = n; });
  }
  async setLength(n) {
    n = clamp(Math.round(n), 1, 6000);
    const used = lastUsedFrame(this.p);
    if (n < used && !(await confirmBox("ตัดท้ายท่า?", `คีย์หลังเฟรม ${n} จะถูกลบ`, "ตัด", true))) { this.renderPanel(); return; }
    this.commit("length", (p) => {
      p.length = n;
      for (const a of p.actors) { const tr = a.tracks; for (const b of Object.keys(tr)) { for (const ch of ["rot", "pos"]) tr[b][ch] = tr[b][ch].filter((k) => k.f <= n); if (!tr[b].rot.length && !tr[b].pos.length) delete tr[b]; } }
      p.camera.keys = p.camera.keys.filter((k) => k.f <= n);
      p.holds = p.holds.filter((x) => x.s < n).map((x) => ({ ...x, e: Math.min(x.e, n) })).filter((x) => x.e > x.s);
    });
    this.frame = Math.min(this.frame, n);
    this.timeline.fit();
  }
  setFps(n) {
    n = clamp(Math.round(n), 1, 60);
    const old = this.p.fps;
    if (n === old) return;
    const r = n / old, sc = (f) => Math.round(f * r);
    this.commit("fps", (p) => {
      p.fps = n; p.length = Math.max(1, sc(p.length));
      for (const ac of p.actors) for (const b of Object.keys(ac.tracks)) for (const ch of ["rot", "pos"]) {
        const m = new Map(); for (const k of ac.tracks[b][ch]) m.set(sc(k.f), { ...k, f: sc(k.f) });
        ac.tracks[b][ch] = [...m.values()].sort((a, c) => a.f - c.f);
      }
      const cm = new Map(); for (const k of p.camera.keys) cm.set(sc(k.f), { ...k, f: sc(k.f) });
      p.camera.keys = [...cm.values()].sort((a, c) => a.f - c.f);
      p.holds = p.holds.map((x) => ({ ...x, s: sc(x.s), e: Math.max(sc(x.s) + 1, sc(x.e)) }));
      for (const e of p.events) e.f = sc(e.f);
    });
    this.frame = Math.round(this.frame * r);
    this.timeline.fit();
    toast("ปรับตำแหน่งคีย์ให้เวลาเท่าเดิมแล้ว");
  }
  gizmoK() { const k = Number(localStorage.getItem("gizmoK")); return [0.7, 1, 1.35].includes(k) ? k : 1; }
  setGizmoK(k) { try { localStorage.setItem("gizmoK", String(k)); } catch (e) { } this.viewport.setGizmoSize(k); this.renderPanel(); }
  setTool(id) {
    this.tool = ["move", "paint"].includes(id) ? id : "rotate";
    if (this.tool === "paint") { this.panelTab = "sculpt"; this.viewport.paintLayer = this.brush.layer; }
    this.viewport.setTool(this.tool);
    if (this.toolSeg) for (const x of this.toolSeg.children) { const on = x.dataset.tool === this.tool; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }
    if (this.tool === "paint") toast("ลากบนตัวละครเพื่อระบาย ใช้สองนิ้วหมุนมุมมอง เลือกสีและแปรงในแผงขวา");
    if (this.tool === "move") toast("ลากลูกศรเพื่อเลื่อนตามแกน ลากจุดกลางหรือลากชิ้นส่วนตรงๆ เพื่อดึงออกจากข้อต่อ");
    this.renderPanel();
  }

  // ================================================================== character (rig + skin)
  get actor() { return actorOf(this.p); }
  get def() { return this.viewport && this.viewport.rig.def ? this.viewport.rig.def : rigDef(this.actor.rig); }
  label(b) { return boneLabel(this.def, b); }
  // bones in outliner order (parents before children), with depth for indenting
  boneTree() {
    const bones = this.def.bones, out = [];
    const kids = (n) => bones.filter((b) => (b.parent || null) === n);
    // joint slices are not bones to the user: walk through them
    const walk = (n, d) => { for (const b of kids(n)) { if (b.bendOf) { walk(b.name, d); continue; } out.push({ name: b.name, depth: d, cubes: b.cubes.length }); if (out.length < 400) walk(b.name, d + 1); } };
    walk(null, 0);
    for (const b of bones) if (!b.bendOf && !out.some((x) => x.name === b.name)) out.push({ name: b.name, depth: 0, cubes: b.cubes.length });
    return out;
  }
  // Build or refresh every actor in the view. Textures are cached by their data URL.
  async texOf(png, skin, fallback) {
    if (!png) return fallback();
    this.texCache = this.texCache || new Map();
    const k = `${skin ? 1 : 0}|${png.length}|${png.slice(-48)}`;
    if (!this.texCache.has(k)) this.texCache.set(k, loadTexture(png, { skin }).catch(() => null));
    return (await this.texCache.get(k)) || fallback();
  }
  async applyRig() {
    const p = this.p, list = [];
    for (const a of p.actors) {
      const def = rigDef(a.rig);
      const raw = await this.texOf(a.skin.png, a.rig.kind !== "custom", () => (a.rig.kind === "custom" ? placeholderTexture(def.texW, def.baseTexH) : defaultSkin(def.slim)));
      const canvas = prepareTexture(raw, def, a.rig);
      const items = [];
      for (const it of a.items) {
        const c = await this.texOf(it.png, false, () => placeholderTexture(it.geo.texW, it.geo.texH));
        items.push({ ...it, def: { texW: it.geo.texW, texH: it.geo.texH, bones: it.geo.bones }, texture: itemTexture(this, c) });
      }
      list.push({ id: a.id, def, canvas, place: a.place, items,
        key: JSON.stringify(a.rig.kind === "custom" ? [a.rig.src, def.bones.length, def.texW] : [a.rig.base, a.rig.joints]) + hash(JSON.stringify([a.rig.parts, a.rig.extH])),
        itemKey: a.items.map((it) => `${it.id}:${it.bone}:${(it.png || "").length}`).join("|") });
    }
    if (this.p !== p) return;
    this.viewport.setActors(list, p.active);
    if (this.selectedBone && !this.viewport.rig.bones[this.selectedBone]) this.selectedBone = null;
    this.viewport.setSelected(this.selectedBone);
  }

  // ================================================================== parts (sculpt)
  rebuildSoon() {
    if (this.rebuildPending) return;
    this.rebuildPending = true;
    requestAnimationFrame(async () => { this.rebuildPending = false; await this.applyRig(); this.refresh({ panel: false }); });
  }
  // Freeze the current texture into the actor's own PNG before parts or paint change it.
  ownTexture(p, a) {
    const c = this.viewport.texCanvas(a.id);
    if (!a.skin.png && c) a.skin.png = c.toDataURL("image/png");
  }
  async addPart(kind) {
    const a = this.actor, def0 = this.def;
    const { parent, at } = presetAnchor(kind, def0.bones);
    const used = new Set(def0.bones.map((b) => b.name));
    let i = 1; while (used.has(`${kind}_${i}`) || used.has(`${kind}_l${i}`)) i++;
    const sides = kind === "horn" || kind === "ear" || kind === "wing" ? ["right", "left"] : [null];
    const label = PART_KINDS.find((k) => k.id === kind).label;
    const parts = [];
    for (const side of sides) {
      const name = side === "left" ? `${kind}_l${i}` : side === "right" ? `${kind}_r${i}` : `${kind}_${i}`;
      const anchorParent = kind === "box" && this.selectedBone ? this.selectedBone : parent;
      const anchor = kind === "box" && this.selectedBone ? def0.bones.find((b) => b.name === this.selectedBone).pivot : at;
      presetBones(kind, side, anchorParent, anchor, name).forEach((b, j) => parts.push({ id: `pt_${hash(name + b.name + Date.now())}`, kind, name: b.name, parent: b.parent,
        label: `${label}${side ? (side === "left" ? "ซ้าย" : "ขวา") : ""} ${i}${j ? `.${j + 1}` : ""}`, pivot: b.pivot, rot: b.rot,
        cubes: b.cubes.map((c) => ({ ...c, uv: [0, 0] })) }));
    }
    this.commit("add part", (p) => {
      const ac = actorOf(p); this.ownTexture(p, ac);
      ac.rig.parts = ac.rig.parts || [];
      for (const pt of parts) { for (const c of pt.cubes) { const [w, h] = footprint(c.s); c.uv = allocUV(ac.rig, def0.texW, def0.baseTexH, w, h); } ac.rig.parts.push(pt); }
    });
    this.selectedBone = parts[0].name;
    await this.applyRig();
    this.viewport.setSelected(this.selectedBone);
    this.refresh();
    toast(`เพิ่ม${label}แล้ว แก้ขนาดและมุมได้ในแผง ระบายสีได้ด้วยแปรง`);
  }
  partOf(name) { return (this.actor.rig.parts || []).find((p) => p.name === name); }
  async removePart(name) {
    const kill = new Set([name]);
    let grew = true;
    while (grew) { grew = false; for (const p of this.actor.rig.parts) if (p.parent && kill.has(p.parent) && !kill.has(p.name)) { kill.add(p.name); grew = true; } }
    this.commit("del part", (p) => { const a = actorOf(p); a.rig.parts = a.rig.parts.filter((x) => !kill.has(x.name)); for (const n of kill) delete a.tracks[n]; });
    this.selectedBone = null;
    await this.applyRig();
    this.refresh();
  }
  // a size change keeps the part's texture spot when it still fits, otherwise it gets a fresh one
  partSizeDone(name) {
    const a = this.actor, def = this.def, pt = this.partOf(name);
    if (!pt) return;
    for (const c of pt.cubes) {
      const [w, h] = footprint(c.s);
      const others = [];
      for (const q of a.rig.parts) for (const d of q.cubes) if (d !== c) { const [ww, hh] = footprint(d.s); others.push([d.uv[0], d.uv[1], ww, hh]); }
      const r = [c.uv[0], c.uv[1], w, h];
      const clash = others.some((o) => r[0] < o[0] + o[2] && o[0] < r[0] + r[2] && r[1] < o[1] + o[3] && o[1] < r[1] + r[3]) || r[0] + w > def.texW;
      if (clash) c.uv = allocUV(a.rig, def.texW, def.baseTexH, w, h, r);
      else if (r[1] + h - def.baseTexH > (a.rig.extH || 0)) a.rig.extH = Math.ceil((r[1] + h - def.baseTexH) / 16) * 16;
    }
    this.rebuildSoon();
  }

  // ================================================================== animated face
  async addFace(region, n) {
    const a = this.actor, def0 = this.def;
    if (!def0.bones.some((b) => b.name === "head") || a.rig.kind === "custom") { toast("หน้าขยับได้ใช้กับตัว Steve/Alex", "warn"); return; }
    const reg = FACE_REGIONS.find((r) => r.id === region);
    let id = region, i = 2; while ((a.rig.faces || []).some((f) => f.id === id)) id = `${region}${i++}`;
    const bones = faceBones(id, reg, n);
    this.commit("add face", (p) => {
      const ac = actorOf(p); this.ownTexture(p, ac);
      ac.rig.faces = ac.rig.faces || [];
      ac.rig.faces.push({ id, name: reg.label, region, bones: bones.map((b) => b.name) });
      bones.forEach((b, j) => {
        const c = { ...b.cubes[0] };
        const [w, h] = footprint(c.s);
        c.uv = allocUV(ac.rig, def0.texW, def0.baseTexH, w, h);
        ac.rig.parts.push({ id: `pt_${hash(b.name + Date.now())}`, kind: "face", group: id, name: b.name, parent: "head", label: `${reg.label} เฟรม ${j + 1}`, pivot: b.pivot, rot: [0, 0, 0], cubes: [c] });
      });
    });
    await this.applyRig();
    this.refresh();
    toast(`เพิ่ม${reg.label} ${n} เฟรม แตะเลขเฟรมแล้วระบายท่าตาหรือปากของเฟรมนั้น`);
  }
  async removeFace(id) {
    this.commit("del face", (p) => { const a = actorOf(p); const fg = a.rig.faces.find((f) => f.id === id); if (!fg) return;
      a.rig.parts = a.rig.parts.filter((x) => !fg.bones.includes(x.name)); a.rig.faces = a.rig.faces.filter((f) => f.id !== id); delete a.expr[id]; });
    await this.applyRig();
    this.refresh();
  }
  setFaceKey(id, i) {
    const f = Math.round(this.frame);
    this.commit("face key", (p) => {
      const a = actorOf(p); const ks = (a.expr[id] || []).filter((k) => k.f !== f);
      ks.push({ f, i }); ks.sort((x, y) => x.f - y.f); a.expr[id] = ks;
    });
  }
  delFaceKey(id, f) { this.commit("face key del", (p) => { const a = actorOf(p); a.expr[id] = (a.expr[id] || []).filter((k) => k.f !== f); if (!a.expr[id].length) delete a.expr[id]; }); }

  // ================================================================== paint
  get brush() { if (!this._brush) this._brush = { tool: "brush", color: "#e8e8e8", size: 1, layer: "inner", recent: [] }; return this._brush; }
  setBrush(k, v) { this.brush[k] = v; if (k === "layer") this.viewport.paintLayer = v; this.renderPanel(); }
  paintAt(hit, phase) {
    const B = this.brush, id = this.p.active;
    if (phase === "start") {
      // paint on a copy: the cached original stays as it was, so undo can go back to it
      const src = this.viewport.texCanvas(id);
      if (!src) return;
      this.paintCanvas = cloneCanvas(src);
      this.viewport.swapTexture(id, this.paintCanvas);
      this.painted = false;
    }
    const c = this.paintCanvas;
    if (phase === "end") {
      if (c && this.painted) {
        const url = c.toDataURL("image/png");
        this.texCache = this.texCache || new Map();
        const skin = this.actor.rig.kind !== "custom";
        this.texCache.set(`${skin ? 1 : 0}|${url.length}|${url.slice(-48)}`, Promise.resolve(c));
        this.commit("paint", (p) => { actorOf(p).skin.png = url; });
        if (B.tool === "brush" && !B.recent.includes(B.color)) B.recent = [B.color, ...B.recent].slice(0, 8);
        this.renderPanel();
      }
      this.paintCanvas = null;
      return;
    }
    if (!c || !hit) return;
    const g = c.getContext("2d", { willReadFrequently: true });
    const x = Math.min(c.width - 1, Math.floor(hit.u * c.width)), y = Math.min(c.height - 1, Math.floor((1 - hit.v) * c.height));
    if (B.tool === "pick") {
      const d = g.getImageData(x, y, 1, 1).data;
      if (d[3]) { B.color = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`; B.tool = "brush"; this.renderPanel(); toast("ได้สีแล้ว"); }
      return;
    }
    // keep strokes inside the face that was hit, so a brush never bleeds onto another part of the texture
    const rx0 = Math.round(hit.rect[0] * c.width), ry0 = Math.round(hit.rect[1] * c.height), rx1 = Math.round(hit.rect[2] * c.width), ry1 = Math.round(hit.rect[3] * c.height);
    if (B.tool === "fill") { if (phase === "start") { floodFill(g, x, y, B.color, [rx0, ry0, rx1, ry1]); this.painted = true; this.viewport.touchTexture(id); } return; }
    const s = B.size, h0 = Math.floor((s - 1) / 2);
    const X0 = Math.max(rx0, x - h0), Y0 = Math.max(ry0, y - h0), X1 = Math.min(rx1, x - h0 + s), Y1 = Math.min(ry1, y - h0 + s);
    if (X1 <= X0 || Y1 <= Y0) return;
    if (B.tool === "erase") g.clearRect(X0, Y0, X1 - X0, Y1 - Y0);
    else { g.fillStyle = B.color; g.fillRect(X0, Y0, X1 - X0, Y1 - Y0); }
    this.painted = true;
    this.viewport.touchTexture(id);
  }
  texInfo() { const c = this.viewport.texCanvas(this.p.active), def = this.def; return c ? { w: c.width, h: c.height, k: c.width / def.texW } : { w: 64, h: 64, k: 1 }; }
  async setTexScale(k) {
    const src = this.viewport.texCanvas(this.p.active), def = this.def;
    if (!src) return;
    const cur = src.width / def.texW;
    if (k === cur) return;
    if (k < cur && !(await confirmBox("ลดความละเอียด?", "รายละเอียดที่วาดไว้จะหายบางส่วน", "ลด", true))) return;
    const c = document.createElement("canvas");
    c.width = Math.round(def.texW * k); c.height = Math.round(def.texH * k);
    const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/png");
    this.commit("tex res", (p) => { actorOf(p).skin.png = url; });
    await this.applyRig();
    this.refresh();
    toast(`ความละเอียดเท็กซ์เจอร์ ${c.width}x${c.height}`);
  }
  async saveSkinPNG() {
    const c = this.viewport.texCanvas(this.p.active);
    if (!c) return;
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    await saveFile(`${slugify(this.actor.name)}_texture.png`, new Uint8Array(await blob.arrayBuffer()));
  }

  // ================================================================== actors
  setActiveActor(id, render = true) {
    if (!this.p.actors.some((a) => a.id === id)) return;
    this.p.active = id;
    this.selectedBone = null; this.sel = null;
    this.viewport.setActive(id);
    this.save();
    if (render) { this.timeline.draw(); this.refresh(); }
  }
  async addActor() {
    const body = await this.bodyPicker({ title: "เพิ่มตัวแสดง", ok: "เพิ่ม", withImport: true });
    if (!body) return;
    const n = this.p.actors.filter((a) => a.role !== "player").length + 1;
    const a = body.rig ? newActor("actor", { rig: body.rig, png: body.png, name: `ตัวแสดง ${n}` }) : newActor("actor", { ...body, name: `ตัวแสดง ${n}` });
    // spread new actors out so they do not stand inside each other
    a.place.x = ((n % 3) - 1) * 1.4; a.place.z = 2.2 + Math.floor((n - 1) / 3) * 1.4;
    this.commit("add actor", (p) => { p.actors.push(a); p.active = a.id; });
    this.selectedBone = null;
    await this.applyRig();
    this.refresh();
  }
  async removeActor(id) {
    const a = this.p.actors.find((x) => x.id === id);
    if (!a || a.role === "player") return;
    if (!(await confirmBox(`ลบ ${a.name}?`, "ท่าทั้งหมดของตัวนี้จะหายไปด้วย", "ลบ", true))) return;
    this.commit("del actor", (p) => { p.actors = p.actors.filter((x) => x.id !== id); if (p.active === id) p.active = p.actors[0].id; });
    this.selectedBone = null;
    await this.applyRig();
    this.refresh();
  }
  renameActor(name) { this.commit("rename actor", (p) => { actorOf(p).name = String(name || "").trim().slice(0, 40) || actorOf(p).name; }); }

  // ================================================================== held items
  handGrip(def, bone) {
    const ik = (def.ik || []).find((c) => c.id === "handR");
    if (ik && ik.bones.includes(bone)) return [ik.end[0], ik.end[1] + 2.5, ik.end[2] + 1];
    const b = def.bones.find((x) => x.name === bone);
    return b ? [...b.pivot] : [0, 0, 0];
  }
  async addItem(given = null) {
    const r = given || await this.pickModel();
    if (!r) return;
    const a = this.actor, def = this.def;
    const names = def.bones.map((b) => b.name);
    // the player can only hold items in the right hand in game; actors use the forearm when it exists
    const bone = a.role === "player" ? "rightArm" : ["rightForearm", "rightArm"].find((b) => names.includes(b)) || (this.selectedBone || names[0]);
    const it = newItem(r.rig.geo, r.png, r.rig.src, bone, this.handGrip(def, bone), [90, 0, 0]);
    this.commit("add item", (p) => { actorOf(p).items.push(it); });
    await this.applyRig();
    this.refresh();
    toast(`ถือ ${it.name} แล้ว ปรับตำแหน่งและมุมได้ในแผง`);
  }
  async setItemBone(id, bone) {
    const def = this.def;
    this.commit("item bone", (p) => { const it = actorOf(p).items.find((x) => x.id === id); if (it) { it.bone = bone; it.at = this.handGrip(def, bone); } });
    await this.applyRig();
    this.refresh();
  }
  async removeItem(id) {
    this.commit("del item", (p) => { const a = actorOf(p); a.items = a.items.filter((x) => x.id !== id); });
    await this.applyRig();
    this.refresh();
  }
  async importSkin() {
    const f = await pickFile("image/png");
    if (!f) return;
    try {
      const url = await readAsDataURL(f);
      const c = await loadTexture(url, { skin: this.actor.rig.kind !== "custom" });
      if (this.actor.rig.kind !== "custom" && c.width !== c.height) toast(`ภาพ ${c.width}x${c.height} ไม่ใช่สี่เหลี่ยมจัตุรัส สกินอาจเพี้ยน`, "warn", 5000);
      this.commit("skin", (p) => { actorOf(p).skin.png = url; });
      await this.applyRig();
      toast(c.width > 64 ? `ใส่สกิน HD ${c.width}x${c.height} แล้ว` : "ใส่สกินแล้ว");
    } catch (e) { dialog({ title: "ใส่ภาพไม่ได้", body: e.message || "ไฟล์ไม่ถูกต้อง" }); }
  }
  async clearSkin() { this.commit("skin", (p) => { actorOf(p).skin.png = null; }); await this.applyRig(); }
  async setBase(base) {
    this.commit("body", (p) => { const a = actorOf(p); a.rig = { kind: "base", base, joints: a.rig.kind === "base" ? { ...a.rig.joints } : { ...ALL_JOINTS } }; });
    await this.applyRig();
  }
  async setJoint(id, on) {
    if (this.actor.rig.kind !== "base") return;
    const lost = !on ? this.jointBoneKeys(id) : 0;
    if (lost && !(await confirmBox("ปิดข้อต่อนี้?", `ท่าของข้อต่อนี้ (${lost} คีย์) จะถูกลบ`, "ปิดข้อต่อ", true))) { this.renderPanel(); return; }
    this.commit("joint", (p) => {
      const a = actorOf(p); a.rig.joints[id] = !!on;
      if (!on) for (const b of JOINT_BONES[id]) delete a.tracks[b];
    });
    await this.applyRig();
  }
  jointBoneKeys(id) { const t = T(this.p); return JOINT_BONES[id].reduce((n, b) => n + (t[b] ? t[b].rot.length + t[b].pos.length : 0), 0); }
  async importModel() {
    const r = await this.pickModel();
    if (!r) return;
    this.commit("model", (p) => { const a = actorOf(p); a.rig = r.rig; a.skin.png = r.png || null; });
    await this.applyRig();
    this.viewport.frameCharacter();
    const st = rigStats(r.rig.geo);
    toast(`นำเข้า ${r.rig.src}: ${st.bones} กระดูก ${st.cubes} ชิ้น`);
  }
  async changeBody() {
    const a = this.actor;
    const r = await this.bodyPicker({ title: "เปลี่ยนตัวละคร", ok: "ใช้ตัวนี้", withImport: true, cur: a.rig.kind === "base" ? a.rig : null });
    if (!r) return;
    if (r.rig) { this.commit("model", (p) => { const x = actorOf(p); x.rig = r.rig; x.skin.png = r.png || null; }); }
    else this.commit("body", (p) => { const x = actorOf(p); if (x.rig.kind === "custom") x.skin.png = null; x.rig = { kind: "base", base: r.base, joints: { ...r.joints } }; });
    await this.applyRig();
    this.viewport.frameCharacter();
  }

  // ================================================================== curves
  async saveCurve(pts) {
    const n = this.curves.length + 1;
    this.curves.push({ n: uid("cv_"), label: `โค้ง ${n}`, p: pts.map(Number), saved: true });
    try { await store.setSetting("curves", this.curves); } catch (e) { }
    toast("เก็บโค้งแล้ว ใช้ได้ทุกโปรเจกต์");
    this.renderPanel();
  }
  async deleteCurve(n) {
    this.curves = this.curves.filter((c) => c.n !== n);
    try { await store.setSetting("curves", this.curves); } catch (e) { }
    this.renderPanel();
  }

  // ================================================================== export + backup
  async exportDialog() {
    if (!this.p) return;
    this.pause();
    this.save.flush();
    const issues = check(this.p, this.sounds);
    const errors = issues.filter((i) => i.level === "error");
    const n = names(this.p);
    const list = h("ul", { class: "issues" }, issues.length ? issues.map((i) => h("li", { class: i.level }, h("span", { html: icon(i.level === "error" ? "warn" : "warn") }), i.msg))
      : [h("li", { class: "ok" }, h("span", { html: icon("check") }), "ตรวจแล้ว ไม่พบปัญหา")]);
    const trig = { use: "แตะใช้ไอเทม", swing: "ฟันขณะถือไอเทม", hold: "กดค้างไอเทม", sneak: "ย่อตัวขณะถือไอเทม", function: "คำสั่งอย่างเดียว" }[this.p.trigger.type];
    const body = h("div", {}, list,
      h("p", { class: "hint" }, `วิธีใช้ในเกม: ${trig}  ·  คำสั่ง /function ${n.fn}${this.p.trigger.type !== "function" ? `  ·  รับไอเทม /function ${n.fn}_item` : ""}`),
      inViewer() ? h("p", { class: "hint" }, "ในแอปนี้ไฟล์จะชื่อลงท้าย .mcaddon.zip ให้ลบ .zip ออกก่อนเปิดด้วย Minecraft") : null);
    if (errors.length) { await dialog({ title: "ยังส่งออกไม่ได้", body, buttons: [{ label: "ปิด", value: false, primary: true }] }); return; }
    const go = await dialog({ title: "ส่งออก add-on", body, buttons: [{ label: "ยกเลิก", value: false }, { label: "ส่งออก", value: true, primary: true }] });
    if (!go) return;
    let out;
    try { out = await build(this.p, this.sounds); }
    catch (e) { console.error(e); dialog({ title: "ส่งออกไม่สำเร็จ", body: `มีบางอย่างผิดพลาด: ${e.message}` }); return; }
    window.__lastExport = out;
    const fname = `${slugify(this.p.name, "skill")}.mcaddon${inViewer() ? ".zip" : ""}`;
    const res = await saveFile(fname, new Blob([out.bytes]));
    if (res === "saved") {
      this.p.pack.version = out.version[2];
      this.save();
      toast(`ส่งออกแล้ว รุ่น ${out.version.join(".")}`, "ok", 3500);
    }
  }
  async backup(p) {
    const sounds = {};
    for (const sid of Object.keys(p.sounds || {})) {
      let b = p === this.p ? this.sounds.get(sid) : null;
      if (!b) { try { b = await store.getSound(sid); } catch (e) { b = null; } }
      if (b) sounds[sid] = b64FromBytes(new Uint8Array(b));
    }
    const data = JSON.stringify({ app: "bedrock-studio", v: 1, saved: Date.now(), project: p, sounds });
    const res = await saveFile(`${slugify(p.name, "skill")}.bstudio.json`, data);
    if (res === "saved") toast("สำรองไฟล์แล้ว", "ok");
  }
  async importBackup() {
    const f = await pickFile(".json,application/json");
    if (!f) return;
    let o;
    try { o = JSON.parse(await f.text()); } catch (e) { o = null; }
    if (!o || o.app !== "bedrock-studio" || !o.project) { dialog({ title: "เปิดไฟล์ไม่ได้", body: "ไม่ใช่ไฟล์สำรองของแอปนี้" }); return; }
    let p = normalize(o.project);
    const exists = await store.loadProject(p.id).catch(() => null);
    if (exists) {
      const c = await dialog({ title: "มีสกิลนี้อยู่แล้ว", body: `"${exists.name}" อยู่ในเครื่องแล้ว`, buttons: [{ label: "ยกเลิก", value: null }, { label: "เก็บเป็นสำเนา", value: "copy" }, { label: "แทนที่", value: "replace", primary: true }] });
      if (!c) return;
      if (c === "copy") { const fresh = newProject(); p.id = fresh.id; p.pack = fresh.pack; p.name = `${p.name} (สำเนา)`.slice(0, 40); }
    }
    for (const [sid, b64] of Object.entries(o.sounds || {})) { try { await store.putSound(sid, bytesFromB64(b64)); } catch (e) { } }
    p.modified = Date.now();
    await store.saveProject(p);
    toast("เปิดไฟล์สำรองแล้ว", "ok");
    this.showHub();
  }

  // ================================================================== menus, help, keys
  menu(x, y, items, above = false) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const m = h("div", { class: "menu", role: "menu" }, items.map((it) => {
      const b = h("button", { class: `menuitem ${it.danger ? "danger" : ""}`, role: "menuitem", onclick: () => { close(); it.run(); } });
      b.innerHTML = `${icon(it.icon || "more")}<span>${escapeHtml(it.label)}</span>`;
      return b;
    }));
    const scrim = h("div", { class: "menuscrim", onpointerdown: () => close() });
    const close = () => { m.remove(); scrim.remove(); };
    document.body.append(scrim, m);
    const r = m.getBoundingClientRect();
    m.style.left = `${clamp(x, 8, window.innerWidth - r.width - 8)}px`;
    m.style.top = `${clamp(above ? y - r.height : y, 8, window.innerHeight - r.height - 8)}px`;
    m.querySelector("button").focus();
  }
  contextMenu(hit, x, y) {
    if (hit.kind === "key") {
      this.select({ kind: "keys", items: [{ row: hit.row.id, f: hit.f }] });
      const rowAll = () => this.select({ kind: "keys", items: this.timeline.rowKeys(hit.row).map((f) => ({ row: hit.row.id, f })) });
      this.menu(x, y, [{ icon: "copy", label: "คัดลอก", run: () => this.copy() }, { icon: "paste", label: "วางที่หัวเล่น", run: () => this.paste() },
        { icon: "multi", label: "เลือกทั้งแถว", run: rowAll }, { icon: "trash", label: "ลบ", danger: true, run: () => this.deleteSelection() }]);
    } else if (hit.kind === "seg") {
      this.select({ kind: "seg", items: [{ row: hit.row.id, f: hit.f }] });
      this.menu(x, y, [{ icon: "ease", label: "คงที่ (เส้นตรง)", run: () => this.setEase(this.sel.items, { n: "linear", p: [0, 0, 1, 1] }) },
        { icon: "ease", label: "ช้า-เร็ว-ช้า", run: () => this.setEase(this.sel.items, { n: "easeInOut", p: [0.65, 0, 0.35, 1] }) }]);
    } else if (hit.kind === "event") {
      this.select({ kind: "event", id: hit.e.id });
      this.menu(x, y, [{ icon: "dup", label: "ทำซ้ำ", run: () => this.duplicateEvent(hit.e.id) }, { icon: "trash", label: "ลบ", danger: true, run: () => this.deleteSelection() }]);
    } else if (hit.kind === "hold") {
      this.select({ kind: "hold", id: hit.h.id });
      this.menu(x, y, [{ icon: "trash", label: "ลบช่วงกระตุก", danger: true, run: () => this.deleteSelection() }]);
    }
  }
  help(area, anchor) { helpPopover(area, anchor); }
  async tour() {
    await startTour();
    this.tourDone = true;
    try { await store.setSetting("tourDone", true); } catch (e) { }
  }
  key(e) {
    if (!this.p || $("#editor").hidden) return;
    const tag = (e.target && e.target.tagName) || "";
    if (["INPUT", "SELECT", "TEXTAREA"].includes(tag) || document.querySelector(".scrim")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); this.redo(); return; }
    if (mod && e.key.toLowerCase() === "c") { this.copy(); return; }
    if (mod && e.key.toLowerCase() === "v") { this.paste(); return; }
    if (e.key === " ") { e.preventDefault(); this.togglePlay(); }
    else if (e.key === "ArrowLeft") this.step(-1);
    else if (e.key === "ArrowRight") this.step(1);
    else if (e.key.toLowerCase() === "k") this.keyHere();
    else if (e.key.toLowerCase() === "r" && !mod) this.setTool("rotate");
    else if (e.key.toLowerCase() === "g" && !mod) this.setTool("move");

    else if (e.key === "Delete" || e.key === "Backspace") this.deleteSelection();
    else if (e.key === "Escape") { this.select(null); }
  }
}

const app = new App();
window.__app = app;
$("#btnNew").addEventListener("click", () => app.create());
$("#btnImport").addEventListener("click", () => app.importBackup());
app.boot().catch((e) => { console.error(e); toast(`เริ่มแอปไม่สำเร็จ: ${e.message}`, "error", 8000); });
