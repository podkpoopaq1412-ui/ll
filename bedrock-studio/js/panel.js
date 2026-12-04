// Right-hand panel: shows what the current selection needs, nothing more.
import { h, clamp, round, keepScroll } from "./util.js";
import { icon } from "./icons.js";
import { TRIGGERS, EVENT_TYPES, actorOf } from "./model.js";
import { BASES, JOINTS, VANILLA, rigStats } from "./rigs.js";
import { PART_KINDS, FACE_REGIONS, faceFrameAt } from "./parts.js";
import { PRESETS, curvePath, bezierY, easeLabel } from "./curves.js";
import { FX_PRESETS, TEXTURES, presetFx } from "./particles.js";

const AX = [["x", "X", "ax-x"], ["y", "Y", "ax-y"], ["z", "Z", "ax-z"]];

function section(title, ...kids) { return h("section", { class: "psec" }, title ? h("h3", {}, title) : null, ...kids); }
function row(label, ...kids) { return h("div", { class: "prow" }, h("label", {}, label), h("div", { class: "pctl" }, ...kids)); }
function ibtn(name, label, onclick, cls = "") {
  const b = h("button", { class: `btn ${cls}`, onclick, "aria-label": label, title: label });
  b.innerHTML = `${icon(name)}<span>${label}</span>`;
  return b;
}

// Number field with a slider; live edits go through app.live() so one drag = one undo step.
function numField(app, { value, min, max, step = 1, unit = "", slider = true, key, onLive, onDone }) {
  const num = h("input", { class: "num", type: "number", value: round(value, 2), min, max, step, "aria-label": key });
  const sl = slider ? h("input", { class: "slide", type: "range", min, max, step, value: clamp(value, min, max), "aria-label": key }) : null;
  const apply = (v, done) => {
    if (!Number.isFinite(v)) return;
    v = clamp(v, min, max);
    if (sl && document.activeElement !== sl) sl.value = v;
    if (document.activeElement !== num) num.value = round(v, 2);
    app.live(key, () => onLive(v));
    if (done) { app.endLive(); if (onDone) onDone(v); }
  };
  num.addEventListener("change", () => apply(parseFloat(num.value), true));
  num.addEventListener("keydown", (e) => { if (e.key === "Enter") num.blur(); });
  if (sl) {
    sl.addEventListener("input", () => { num.value = round(parseFloat(sl.value), 2); apply(parseFloat(sl.value), false); });
    sl.addEventListener("change", () => apply(parseFloat(sl.value), true));
  }
  return h("div", { class: "numfield" }, sl, h("div", { class: "numbox" }, num, unit ? h("span", { class: "unit" }, unit) : null));
}

function select(options, value, onchange, label) {
  const s = h("select", { class: "field", "aria-label": label, onchange: () => onchange(s.value) },
    options.map((o) => h("option", { value: o.id, selected: o.id === value }, o.label)));
  return s;
}
function seg(options, value, onpick, label) {
  return h("div", { class: "segctl", role: "radiogroup", "aria-label": label },
    options.map((o) => h("button", { class: `segbtn ${o.id === value ? "on" : ""}`, role: "radio", "aria-checked": o.id === value, onclick: () => onpick(o.id) }, o.label)));
}
function toggle(on, onchange, label) {
  return h("button", { class: `switch ${on ? "on" : ""}`, role: "switch", "aria-checked": on, "aria-label": label, onclick: () => onchange(!on) }, h("span"));
}

// ------------------------------------------------------------------ views
// Rebuilt after almost every tap, so it keeps its scroll position while the tab stays the same.
export function renderPanel(app, el) {
  const same = el.dataset.tab === app.panelTab;
  keepScroll(el, () => renderPanelBody(app, el), same ? null : []);
  el.dataset.tab = app.panelTab;
}
function renderPanelBody(app, el) {
  const s = app.sel;
  el.innerHTML = "";
  const tabs = h("div", { class: "ptabs" },
    h("button", { class: `ptab ${app.panelTab === "ctx" ? "on" : ""}`, onclick: () => { app.panelTab = "ctx"; app.renderPanel(); } }, "ค่า"),
    h("button", { class: `ptab ${app.panelTab === "char" ? "on" : ""}`, onclick: () => { app.panelTab = "char"; app.renderPanel(); } }, "ตัวละคร"),
    h("button", { class: `ptab ${app.panelTab === "project" ? "on" : ""}`, onclick: () => { app.panelTab = "project"; app.renderPanel(); } }, "โปรเจกต์"),
    h("button", { class: "iconbtn help", "aria-label": "ช่วยเหลือแผงนี้", html: icon("help"), onclick: (e) => app.help("panel", e.currentTarget) }));
  el.append(tabs);
  const body = h("div", { class: "pbody" });
  el.append(body);
  if (app.panelTab === "project") return projectView(app, body);
  if (app.panelTab === "char") return charView(app, body);
  if (app.panelTab === "sculpt") app.panelTab = "char";
  if (s && s.kind === "event") return eventView(app, body, app.p.events.find((e) => e.id === s.id));
  if (s && s.kind === "hold") return holdView(app, body, app.p.holds.find((x) => x.id === s.id));
  if (s && s.kind === "seg") return easeView(app, body, s.items);
  if (s && s.kind === "keys" && s.items.length) return keysView(app, body, s.items);
  if (app.mode === "cine") return camView(app, body);
  if (app.selectedBone) return boneView(app, body, app.selectedBone);
  body.append(section(null, h("p", { class: "hint" }, app.ik ? "ลากจุดสีเหลืองที่มือหรือเท้า หรือแตะชิ้นส่วนเพื่อหมุนทีละข้อ" : "แตะชิ้นส่วนตัวละครเพื่อจัดท่า แตะคีย์หรือเส้นบนไทม์ไลน์เพื่อแก้ค่า")),
    section("กระดูก", outliner(app)));
}

// Bone list as a tree. Dots mark bones that have keys.
function outliner(app) {
  const tr = actorOf(app.p).tracks;
  const list = h("div", { class: "outliner", role: "list" });
  for (const b of app.boneTree()) {
    const keyed = tr[b.name] && (tr[b.name].rot.length || tr[b.name].pos.length);
    const el = h("button", { class: `obone ${app.selectedBone === b.name ? "on" : ""}`, role: "listitem", style: `--d:${Math.min(b.depth, 8)}`,
      onclick: () => app.selectBone(b.name) },
      h("span", { class: "otick", html: icon(b.cubes ? "bone" : "joint") }), h("span", { class: "oname" }, app.label(b.name)),
      keyed ? h("span", { class: "okey", "aria-label": "มีคีย์" }) : null);
    list.append(el);
  }
  return list;
}

function actorList(app) {
  const p = app.p;
  const list = h("div", { class: "actors" });
  for (const a of p.actors) {
    const on = a.id === p.active;
    list.append(h("button", { class: `actor ${on ? "on" : ""}`, "aria-pressed": String(on), onclick: () => app.setActiveActor(a.id) },
      h("span", { class: "aicon", html: icon(a.role === "player" ? "body" : a.rig.kind === "custom" ? "model" : "joint") }),
      h("span", { class: "aname" }, a.name), a.role === "player" ? h("span", { class: "abadge" }, "ผู้เล่น") : null));
  }
  list.append(h("button", { class: "actor add", onclick: () => app.addActor() }, h("span", { class: "aicon", html: icon("plus") }), h("span", { class: "aname" }, "เพิ่มตัวแสดง")));
  return list;
}

function placeRows(app, a) {
  const P = (k, label, min, max, step, unit) => row(label, numField(app, { value: a.place[k], min, max, step, unit, key: `place-${a.id}-${k}`,
    onLive: (v) => { actorOf(app.p).place[k] = v; } }));
  return [h("div", { class: "subhead" }, "ตำแหน่งเริ่ม (เทียบกับผู้เล่น)"),
    P("x", "ซ้าย/ขวา", -16, 16, 0.1, "บล็อก"), P("z", "หน้า/หลัง", -16, 16, 0.1, "บล็อก"), P("y", "สูง", -8, 8, 0.1, "บล็อก"), P("yaw", "หันไปทาง", 0, 359, 1, "°")];
}

function itemRows(app, a) {
  const out = [];
  const bones = app.boneTree().map((b) => ({ id: b.name, label: app.label(b.name) }));
  for (const it of a.items) {
    const N = (ch, i, L, min, max, step) => row(L, numField(app, { value: it[ch][i], min, max, step, key: `it-${it.id}-${ch}${i}`,
      onLive: (v) => { const x = actorOf(app.p).items.find((y) => y.id === it.id); if (x) x[ch][i] = v; } }));
    out.push(h("div", { class: "itemcard" },
      h("div", { class: "itemhead" }, h("span", { class: "aicon", html: icon("model") }), h("b", {}, it.name),
        h("button", { class: "iconbtn", "aria-label": "เอาออก", title: "เอาออก", html: icon("trash"), onclick: () => app.removeItem(it.id) })),
      row("ติดกับ", select(bones, it.bone, (v) => app.setItemBone(it.id, v), "ติดกับกระดูก")),
      a.role === "player" && it.bone !== "rightArm" ? h("p", { class: "hint warnline" }, "ในเกมผู้เล่นถือได้แค่มือขวา") : null,
      h("div", { class: "btnrow" }, h("button", { class: `chip ${app.itemEdit && app.itemEdit.id === it.id ? "on" : ""}`, onclick: () => app.editItem(it.id) }, h("span", { class: "plus", html: icon("move") }), "แกนหมุน/ย้ายในจอ")),
      h("p", { class: "hint" }, "หรือแตะที่อาวุธในจอ ใช้เครื่องมือหมุนหรือย้ายทางซ้ายเหมือนกระดูก"),
      h("div", { class: "subhead" }, "มุม (องศา)"),
      N("rot", 0, "X", -180, 180, 1), N("rot", 1, "Y", -180, 180, 1), N("rot", 2, "Z", -180, 180, 1),
      h("div", { class: "subhead" }, "จุดจับ (1/16 บล็อก)"),
      N("at", 0, "X", -48, 48, 0.25), N("at", 1, "Y", -48, 48, 0.25), N("at", 2, "Z", -48, 48, 0.25),
      row("ขนาด", numField(app, { value: it.scale, min: 0.1, max: 4, step: 0.05, unit: "x", key: `it-${it.id}-scale`,
        onLive: (v) => { const x = actorOf(app.p).items.find((y) => y.id === it.id); if (x) x.scale = v; } }))));
  }
  if (a.role === "player" && a.items.length > 1) out.push(h("p", { class: "hint warnline" }, "ในเกมผู้เล่นถือได้ชิ้นเดียว จะใช้ชิ้นแรก"));
  out.push(h("div", { class: "btnrow" }, ibtn("plus", a.items.length ? "เพิ่มอีกชิ้น" : "ถืออาวุธ/ไอเทม", () => app.addItem())));
  out.push(h("p", { class: "hint" }, "นำเข้าโมเดลจาก Blockbench แล้วติดกับมือหรือกระดูกไหนก็ได้"));
  return out;
}

// ------------------------------------------------------------------ sculpt + paint
const SWATCHES = ["#ffffff", "#c9ced8", "#6b7280", "#1d2027", "#000000", "#e8c39e", "#c48a62", "#7a4a2e", "#e04848", "#f2b84b", "#5bd16a", "#38d1c0", "#4a8cff", "#9a6bff", "#ff6fb1", "#f5e6b8"];

function sculptView(app, body) {
  const a = actorOf(app.p), B = app.brush, info = app.texInfo(), def = app.def;
  // paint
  const tools = [{ id: "brush", icon: "brush", label: "แปรง" }, { id: "erase", icon: "eraser", label: "ยางลบ" }, { id: "fill", icon: "fill", label: "เทสี" }, { id: "pick", icon: "picker", label: "ดูดสี" }];
  const toolRow = h("div", { class: "painttools" }, tools.map((t) => h("button", { class: `ptool ${B.tool === t.id ? "on" : ""}`, "aria-pressed": String(B.tool === t.id), title: t.label,
    onclick: () => { app.setBrush("tool", t.id); if (app.tool !== "paint") app.setTool("paint"); } }, h("span", { html: icon(t.icon) }), h("small", {}, t.label))));
  const colorIn = h("input", { type: "color", class: "colorin", value: B.color, "aria-label": "เลือกสี", oninput: (e) => { B.color = e.target.value; sw.style.background = B.color; } , onchange: () => app.renderPanel() });
  const sw = h("span", { class: "cur", style: `background:${B.color}` });
  const swatches = h("div", { class: "swatches" }, [...new Set([...B.recent, ...SWATCHES])].slice(0, 20).map((c) => h("button", { class: `sw ${c === B.color ? "on" : ""}`, style: `background:${c}`, "aria-label": c,
    onclick: () => { app.setBrush("color", c); if (B.tool !== "brush" && B.tool !== "fill") app.setBrush("tool", "brush"); } })));
  const k = info.k, scales = [1, 2, 4, 8, 16].filter((x) => def.texW * x <= 1024 || x === 1);
  body.append(section("ระบายสีบนตัว",
    app.tool !== "paint" ? h("div", { class: "btnrow" }, ibtn("brush", "เริ่มระบาย", () => app.setTool("paint"), "primary")) : h("p", { class: "hint" }, "ลากนิ้วบนตัวละคร ใช้สองนิ้วหมุนมุมมอง"),
    toolRow,
    h("div", { class: "colorrow" }, h("label", { class: "colorpick" }, sw, colorIn), swatches),
    row("ขนาดแปรง", seg([1, 2, 3, 5, 8].map((x) => ({ id: x, label: String(x) })), B.size, (v) => app.setBrush("size", v), "ขนาดแปรง (พิกเซล)")),
    a.rig.kind !== "custom" ? row("ชั้น", seg([{ id: "inner", label: "ผิว" }, { id: "outer", label: "ชั้นนอก" }], B.layer, (v) => app.setBrush("layer", v), "ชั้นที่ระบาย")) : null,
    row("ความละเอียด", seg(scales.map((x) => ({ id: x, label: String(def.texW * x) })), scales.includes(k) ? k : null, (v) => app.setTexScale(v), "ความละเอียดเท็กซ์เจอร์")),
    h("p", { class: "hint" }, `เท็กซ์เจอร์ ${info.w}x${info.h} พิกเซล`),
    h("div", { class: "btnrow" }, ibtn("export", "บันทึกเป็น PNG", () => app.saveSkinPNG()))));
  // parts
  const parts = (a.rig.parts || []).filter((p) => p.kind !== "face");
  const sel = parts.find((p) => p.name === app.selectedBone);
  body.append(section("ชิ้นส่วนเพิ่ม",
    h("div", { class: "partadd" }, PART_KINDS.map((pk) => h("button", { class: "chip", onclick: () => app.addPart(pk.id) }, h("span", { class: "plus", html: icon("plus") }), pk.label))),
    h("p", { class: "hint" }, "เขา หู ปีก เพิ่มทีละคู่ หางมี 4 ข้อให้ขยับได้ ก้อนจะติดกับกระดูกที่เลือกอยู่"),
    parts.length ? h("div", { class: "outliner" }, parts.map((pt) => h("button", { class: `obone ${app.selectedBone === pt.name ? "on" : ""}`, style: `--d:${parts.some((q) => q.name === pt.parent) ? 1 : 0}`,
      onclick: () => app.selectBone(pt.name, "sculpt") }, h("span", { class: "otick", html: icon("sculpt") }), h("span", { class: "oname" }, pt.label)))) : null,
    sel ? partEditor(app, a, sel) : null,
    a.role === "player" && parts.length ? h("p", { class: "hint warnline" }, "ชิ้นส่วนเพิ่มบนตัวผู้เล่นเห็นในแอป ในเกมใช้กับตัวแสดงเสริม") : null));
  // animated face
  if (a.rig.kind !== "custom") {
    const t = Math.round(app.frame);
    body.append(section("หน้าขยับได้",
      ...(a.rig.faces || []).map((fg) => {
        const keys = a.expr[fg.id] || [], cur = faceFrameAt(keys, t);
        return h("div", { class: "itemcard" },
          h("div", { class: "itemhead" }, h("span", { class: "aicon", html: icon("face") }), h("b", {}, fg.name),
            h("button", { class: "iconbtn", "aria-label": "ลบ", title: "ลบ", html: icon("trash"), onclick: () => app.removeFace(fg.id) })),
          h("div", { class: "frames" }, fg.bones.map((b, i) => h("button", { class: `fbtn ${cur === i ? "on" : ""}`, onclick: () => app.setFaceKey(fg.id, i) }, String(i + 1)))),
          h("p", { class: "hint" }, `แตะเลขเพื่อตั้งเฟรมหน้าที่เฟรม ${t} แล้วระบายเฟรมนั้นได้เลย`),
          keys.length ? h("div", { class: "fkeys" }, keys.map((kk) => h("button", { class: "chip small", title: "แตะเพื่อลบ", onclick: () => app.delFaceKey(fg.id, kk.f) }, `${kk.f} → ${kk.i + 1}`))) : null);
      }),
      h("div", { class: "partadd" }, FACE_REGIONS.map((r) => [2, 3].map((n) => h("button", { class: "chip", onclick: () => app.addFace(r.id, n) }, h("span", { class: "plus", html: icon("plus") }), `${r.label} ${n} เฟรม`))).flat()),
      h("p", { class: "hint" }, "เช่น ตา 2 เฟรม: เฟรม 1 ลืมตา เฟรม 2 ระบายเป็นหลับตา แล้วตั้งเฟรมบนไทม์ไลน์ให้กะพริบ"),
      a.role === "player" && (a.rig.faces || []).length ? h("p", { class: "hint warnline" }, "หน้าขยับได้ของตัวผู้เล่นเห็นในแอป ในเกมใช้กับตัวแสดงเสริม") : null));
  }
}

function partEditor(app, a, pt) {
  const c = pt.cubes[0];
  const N = (get, set, L, min, max, step, done) => row(L, numField(app, { value: get(), min, max, step, key: `pt-${pt.id}-${L}`,
    onLive: (v) => { const q = actorOf(app.p).rig.parts.find((x) => x.id === pt.id); if (q) { set(q, v); app.rebuildSoon(); } }, onDone: done }));
  const sz = (i, L) => N(() => c.s[i], (q, v) => { q.cubes[0].s[i] = v; }, L, 0, 32, 0.5, () => app.partSizeDone(pt.name));
  const ps = (i, L) => N(() => c.o[i], (q, v) => { const d = v - q.cubes[0].o[i]; for (const cc of q.cubes) cc.o[i] += d; q.pivot[i] += d; }, L, -64, 64, 0.25);
  const rt = (i, L) => N(() => pt.rot[i], (q, v) => { q.rot[i] = v; }, L, -180, 180, 1);
  return h("div", { class: "itemcard" },
    h("div", { class: "itemhead" }, h("span", { class: "aicon", html: icon("sculpt") }), h("b", {}, pt.label),
      h("button", { class: "iconbtn", "aria-label": "ลบชิ้นนี้", title: "ลบชิ้นนี้ (รวมข้อถัดไป)", html: icon("trash"), onclick: () => app.removePart(pt.name) })),
    h("div", { class: "subhead" }, "ขนาด"), sz(0, "กว้าง"), sz(1, "สูง"), sz(2, "ลึก"),
    h("div", { class: "subhead" }, "ตำแหน่ง"), ps(0, "X"), ps(1, "Y"), ps(2, "Z"),
    h("div", { class: "subhead" }, "มุมตั้งต้น"), rt(0, "X"), rt(1, "Y"), rt(2, "Z"),
    h("p", { class: "hint" }, "ขยับระหว่างอนิเมชั่นได้ด้วยเครื่องมือหมุน/เลื่อนเหมือนกระดูกอื่น"));
}

function charView(app, body) {
  const a = actorOf(app.p), rig = a.rig;
  body.append(section("ตัวละครในฉาก", actorList(app),
    a.role !== "player" ? h("div", { class: "prow" }, h("label", {}, "ชื่อ"), h("div", { class: "pctl" },
      h("input", { class: "field", type: "text", value: a.name, maxlength: 40, "aria-label": "ชื่อตัวแสดง", onchange: (e) => app.renameActor(e.target.value) }))) : null,
    ...(a.role !== "player" ? placeRows(app, a) : []),
    a.role !== "player" ? h("div", { class: "btnrow" }, ibtn("trash", "ลบตัวนี้", () => app.removeActor(a.id), "danger-ghost")) : null));
  if (rig.kind === "base") {
    body.append(section("ตัวละคร",
      row("ตัว", seg(BASES.map((b) => ({ id: b.id, label: b.label })), rig.base, (v) => app.setBase(v), "รูปร่าง")),
      h("p", { class: "hint" }, rig.base === "alex" ? "แขนเล็ก 3px" : "แขนกว้าง 4px"),
      h("div", { class: "subhead" }, "ข้อต่อเสริม"),
      h("div", { class: "jointchips" }, JOINTS.map((j) => h("button", { class: `chip ${rig.joints[j.id] ? "on" : ""}`, "aria-pressed": String(!!rig.joints[j.id]),
        onclick: () => app.setJoint(j.id, !rig.joints[j.id]) }, j.label))),
      a.role === "player" ? h("p", { class: "hint warnline" }, "ตัวผู้เล่นในเกมงอได้แค่ข้อหลัก ศอก/เข่า/อกเห็นในแอปและใช้กับตัวแสดงเสริม (เฟสถัดไป)") : null,
      h("div", { class: "btnrow" },
        ibtn("skin", a.skin.png ? "เปลี่ยนสกิน" : "ใส่สกินของฉัน", () => app.importSkin()),
        a.skin.png ? ibtn("reset", "สกินเริ่มต้น", () => app.clearSkin()) : null),
      h("p", { class: "hint" }, "รองรับสกิน 64x64, 64x32 และ HD ถึง 1024 ขึ้นไป")));
  } else {
    const st = rigStats(rig.geo);
    body.append(section("โมเดลนำเข้า",
      h("p", { class: "modelname" }, rig.src || rig.geo.name),
      h("p", { class: "hint" }, `${st.bones} กระดูก · ${st.cubes} ชิ้น · เท็กซ์เจอร์ ${rig.geo.texW}x${rig.geo.texH}`),
      h("div", { class: "btnrow" }, ibtn("skin", a.skin.png ? "เปลี่ยนเท็กซ์เจอร์" : "ใส่เท็กซ์เจอร์", () => app.importSkin()))));
  }
  body.append(section(null, h("div", { class: "btnrow" },
    ibtn("body", "เปลี่ยนตัวละคร", () => app.changeBody()),
    ibtn("model", "นำเข้า Blockbench", () => app.importModel()))));
  if ((a.rig.faces || []).length) {
    const t = Math.round(app.frame);
    body.append(section("หน้าขยับได้",
      ...a.rig.faces.map((fg) => {
        const keys = a.expr[fg.id] || [], cur = faceFrameAt(keys, t);
        return h("div", { class: "itemcard" },
          h("div", { class: "itemhead" }, h("span", { class: "aicon", html: icon("face") }), h("b", {}, fg.name)),
          h("div", { class: "frames" }, fg.bones.map((b, i) => h("button", { class: `fbtn ${cur === i ? "on" : ""}`, onclick: () => app.setFaceKey(fg.id, i) }, String(i + 1)))),
          h("p", { class: "hint" }, `แตะเลขเพื่อสลับหน้าที่เฟรม ${t}`),
          keys.length ? h("div", { class: "fkeys" }, keys.map((kk) => h("button", { class: "chip small", title: "แตะเพื่อลบ", onclick: () => app.delFaceKey(fg.id, kk.f) }, `${kk.f} → ${kk.i + 1}`))) : null);
      }),
      a.role === "player" ? h("p", { class: "hint warnline" }, "หน้าขยับได้ของตัวผู้เล่นเห็นในแอป ในเกมใช้กับตัวแสดงเสริม") : null));
  }
  body.append(section("ของในมือ", ...itemRows(app, a)));
  body.append(section("กระดูก", outliner(app)));
}

function boneView(app, body, bone) {
  const pose = app.editPose(bone);
  const f = Math.round(app.frame);
  const rotKey = app.hasKey(bone, "rot", f), posKey = app.hasKey(bone, "pos", f);
  const a = actorOf(app.p);
  const offGame = a.role === "player" && !VANILLA.includes(bone);
  body.append(section(app.label(bone),
    offGame ? h("p", { class: "hint warnline" }, "ข้อนี้เห็นในแอป แต่ตัวผู้เล่นในเกมยังไม่มี") : null,
    h("p", { class: "hint" }, rotKey || posKey ? `มีคีย์ที่เฟรม ${f}` : `หมุนหรือแก้ค่า จะใส่คีย์ที่เฟรม ${f} ให้เอง`),
    h("div", { class: "subhead" }, "หมุน (องศา)"),
    ...AX.map(([ax, L, cls], i) => row(h("span", { class: `axis ${cls}` }, L),
      numField(app, { value: pose.rot[i], min: -360, max: 360, step: 1, unit: "°", key: `rot-${bone}-${ax}`,
        onLive: (v) => app.setBoneAxis(bone, "rot", i, v) }))),
    h("div", { class: "subhead" }, "เลื่อน (1/16 บล็อก)"),
    ...AX.map(([ax, L, cls], i) => row(h("span", { class: `axis ${cls}` }, L),
      numField(app, { value: pose.pos[i], min: -64, max: 64, step: 0.5, key: `pos-${bone}-${ax}`, onLive: (v) => app.setBoneAxis(bone, "pos", i, v) }))),
    h("div", { class: "btnrow" },
      ibtn("keyAdd", "ใส่คีย์", () => app.keyBone(bone)),
      ibtn("reset", "ท่าปกติ", () => app.resetBone(bone)),
      pose.pos.some((v) => Math.abs(v) > 1e-3) ? ibtn("move", "ดึงกลับเข้าข้อต่อ", () => app.commit("pos reset", (p) => app.setPosKey(p, bone, [0, 0, 0]))) : null,
      rotKey || posKey ? ibtn("keyDel", "ลบคีย์", () => app.deleteBoneKeyAt(bone, f), "danger-ghost") : null)));
}

function keysView(app, body, items) {
  const p = app.p;
  const cam = items.every((i) => i.row === "cam");
  if (cam && items.length === 1) {
    const k = p.camera.keys.find((x) => x.f === items[0].f);
    if (!k) return;
    body.append(section(`คีย์กล้อง เฟรม ${k.f}`,
      p.camera.fov ? row("FOV", numField(app, { value: k.fov, min: 10, max: 150, step: 1, unit: "°", key: `fov-${k.id}`, onLive: (v) => { k.fov = v; } })) :
        h("p", { class: "hint" }, "FOV ใช้ค่าของผู้เล่น เปิด 'คุม FOV' ในแท็บโปรเจกต์ถ้าอยากซูม"),
      h("div", { class: "btnrow" },
        ibtn("camRec", "ใช้มุมที่เห็นตอนนี้", () => app.recordCamKey(k.f)),
        ibtn("trash", "ลบ", () => app.deleteSelection(), "danger-ghost"))));
    body.append(easeShortcut(app, items));
    return;
  }
  const frames = [...new Set(items.map((i) => i.f))].sort((a, b) => a - b);
  body.append(section(items.length === 1 ? `คีย์ เฟรม ${frames[0]}` : `เลือก ${items.length} คีย์`,
    items.length === 1 ? row("ย้ายไปเฟรม", numField(app, { value: frames[0], min: 0, max: p.length, step: 1, slider: false, key: "keyframe",
      onLive: () => {}, onDone: (v) => app.moveSelectedKeys(Math.round(v) - frames[0]) })) : null,
    h("div", { class: "btnrow" },
      ibtn("copy", "คัดลอก", () => app.copy()),
      ibtn("paste", "วางที่เฟรมนี้", () => app.paste()),
      ibtn("trash", "ลบ", () => app.deleteSelection(), "danger-ghost"))));
  body.append(easeShortcut(app, items));
}

function easeShortcut(app, items) {
  const segs = items.filter((i) => app.segEase(i.row, i.f) && app.hasNextKey(i.row, i.f));
  if (!segs.length) return section(null, h("p", { class: "hint" }, "คีย์สุดท้ายของแถวไม่มีกราฟความเร็ว"));
  const box = h("div");
  easeView(app, box, segs, "ความเร็วจากคีย์นี้ไปคีย์ถัดไป");
  return box;
}

function easeView(app, body, items, title) {
  const cur = app.segEase(items[0].row, items[0].f) || { n: "linear", p: [0, 0, 1, 1] };
  const apply = (e) => app.setEase(items, e);
  const grid = h("div", { class: "easegrid" }, [...PRESETS, ...app.curves].map((pr) => {
    const on = pr.p.every((v, i) => Math.abs(v - cur.p[i]) < 1e-6);
    const b = h("button", { class: `easebtn ${on ? "on" : ""}`, onclick: () => apply({ n: pr.n, p: [...pr.p] }), "aria-label": pr.label });
    b.innerHTML = `<svg viewBox="0 0 44 30"><path d="${curvePath(pr.p, 44, 30, 4)}" fill="none" stroke="currentColor" stroke-width="2"/></svg><span>${pr.label}</span>`;
    if (pr.saved) {
      const del = h("span", { class: "x", role: "button", "aria-label": `ลบ ${pr.label}`, onclick: (ev) => { ev.stopPropagation(); app.deleteCurve(pr.n); } });
      del.innerHTML = icon("close");
      b.append(del);
    }
    return b;
  }));
  body.append(section(title || (items.length > 1 ? `กราฟความเร็ว (${items.length} ช่วง)` : "กราฟความเร็ว"), grid,
    h("div", { class: "subhead" }, "ปรับโค้งเอง"), curveEditor(cur.p, (p, done) => { if (done) apply({ n: "custom", p }); }),
    h("div", { class: "btnrow" }, ibtn("save", "เก็บโค้งนี้ไว้ใช้", () => app.saveCurve(cur.p)))));
}

// Square editor with two handles. y may go above 1 or below 0 for overshoot.
function curveEditor(p0, onChange) {
  const W = 236, H = 188, pad = 24, lo = -0.6, hi = 1.6;
  const p = [...p0];
  const cv = h("canvas", { class: "curvecv", width: W * 2, height: H * 2, style: { width: `${W}px`, height: `${H}px` }, "aria-label": "ตัวแก้โค้ง" });
  const g = cv.getContext("2d");
  g.scale(2, 2);
  const X = (x) => pad + x * (W - 2 * pad), Y = (y) => H - pad - ((y - lo) / (hi - lo)) * (H - 2 * pad);
  const inv = (sx, sy) => [clamp((sx - pad) / (W - 2 * pad), 0, 1), clamp(lo + ((H - pad - sy) / (H - 2 * pad)) * (hi - lo), lo, hi)];
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const draw = () => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = css("--panel2"); g.fillRect(0, 0, W, H);
    g.strokeStyle = css("--line"); g.strokeRect(X(0) + 0.5, Y(1) + 0.5, X(1) - X(0), Y(0) - Y(1));
    g.strokeStyle = css("--muted"); g.globalAlpha = 0.5; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(p[0]), Y(p[1])); g.moveTo(X(1), Y(1)); g.lineTo(X(p[2]), Y(p[3])); g.stroke(); g.globalAlpha = 1;
    g.strokeStyle = css("--key"); g.lineWidth = 2.5; g.beginPath();
    for (let i = 0; i <= 60; i++) { const x = i / 60; const y = bezierY(p, x); i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)); }
    g.stroke(); g.lineWidth = 1;
    for (const [hx, hy] of [[p[0], p[1]], [p[2], p[3]]]) { g.fillStyle = css("--ink"); g.beginPath(); g.arc(X(hx), Y(hy), 7, 0, 7); g.fill(); }
    g.fillStyle = css("--muted"); g.font = "11px system-ui"; g.fillText("เวลา", W - pad - 22, H - 7); g.fillText("ค่า", 4, Y(1) - 4);
  };
  let drag = -1;
  cv.style.touchAction = "none";
  const loc = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener("pointerdown", (e) => {
    const [x, y] = loc(e);
    const d1 = Math.hypot(x - X(p[0]), y - Y(p[1])), d2 = Math.hypot(x - X(p[2]), y - Y(p[3]));
    drag = d1 < d2 ? 0 : 2;
    cv.setPointerCapture(e.pointerId);
    const [a, b] = inv(x, y); p[drag] = a; p[drag + 1] = b; draw();
  });
  cv.addEventListener("pointermove", (e) => { if (drag < 0) return; const [a, b] = inv(...loc(e)); p[drag] = a; p[drag + 1] = b; draw(); });
  cv.addEventListener("pointerup", () => { if (drag < 0) return; drag = -1; onChange(p.map((v) => round(v, 3)), true); });
  draw();
  return cv;
}

function holdView(app, body, hd) {
  if (!hd) return;
  body.append(section("ช่วงกระตุก",
    h("p", { class: "hint" }, `เฟรม ${hd.s} ถึง ${hd.e} ค้างภาพทีละ ${hd.n} เฟรม แบบอนิเมะ`),
    row("ค้างทีละ", seg([2, 3, 4, 6].map((n) => ({ id: n, label: String(n) })), hd.n, (n) => app.updateHold(hd.id, { n }), "ค้างทีละ")),
    row("เริ่ม", numField(app, { value: hd.s, min: 0, max: app.p.length - 1, step: 1, slider: false, key: "hold-s", onLive: () => {}, onDone: (v) => app.setHold(hd.id, Math.round(v), Math.max(Math.round(v) + 1, hd.e)) })),
    row("จบ", numField(app, { value: hd.e, min: 1, max: app.p.length, step: 1, slider: false, key: "hold-e", onLive: () => {}, onDone: (v) => app.setHold(hd.id, hd.s, Math.max(hd.s + 1, Math.round(v))) })),
    h("div", { class: "btnrow" }, ibtn("trash", "ลบช่วงนี้", () => app.deleteSelection(), "danger-ghost"))));
}

function eventView(app, body, e) {
  if (!e) return;
  const lbl = EVENT_TYPES.find((t) => t.id === e.type).label;
  const upd = (patch) => app.updateEvent(e.id, patch);
  const live = (k) => (v) => { e[k] = v; app.refreshSoft(); };
  const kids = [row("เฟรม", numField(app, { value: e.f, min: 0, max: app.p.length + 400, step: 1, slider: false, key: `ef-${e.id}`, onLive: () => {}, onDone: (v) => app.moveEvent(e.id, Math.round(v)) }))];
  if (e.type === "shake") {
    kids.push(row("แบบ", seg([{ id: "rotational", label: "หมุน" }, { id: "positional", label: "ขยับ" }], e.mode, (m) => upd({ mode: m }), "แบบสั่น")),
      row("แรง", numField(app, { value: e.intensity, min: 0.05, max: 4, step: 0.05, key: `ei-${e.id}`, onLive: live("intensity") })),
      row("นาน", numField(app, { value: e.seconds, min: 0.05, max: 10, step: 0.05, unit: "วิ", key: `es-${e.id}`, onLive: live("seconds") })));
  }
  if (e.type === "fade") {
    kids.push(row("สี", h("input", { type: "color", class: "colorin", value: e.color, onchange: (ev) => upd({ color: ev.target.value }), "aria-label": "สีเฟด" })),
      row("มืดลง", numField(app, { value: e.fin, min: 0, max: 5, step: 0.05, unit: "วิ", key: `fi-${e.id}`, onLive: live("fin") })),
      row("ค้าง", numField(app, { value: e.hold, min: 0, max: 10, step: 0.05, unit: "วิ", key: `fh-${e.id}`, onLive: live("hold") })),
      row("สว่างกลับ", numField(app, { value: e.fout, min: 0, max: 5, step: 0.05, unit: "วิ", key: `fo-${e.id}`, onLive: live("fout") })));
  }
  if (e.type === "sound") {
    const opts = Object.entries(app.p.sounds).map(([id, s]) => ({ id, label: s.name }));
    kids.push(row("ไฟล์", opts.length ? select(opts, e.sid, (v) => upd({ sid: v }), "ไฟล์เสียง") : h("span", { class: "hint" }, "ยังไม่มีไฟล์")),
      h("div", { class: "btnrow" }, ibtn("folderIn", "เพิ่มไฟล์ .ogg", () => app.importSound(e.id)), e.sid ? ibtn("play", "ฟัง", () => app.previewSound(e)) : null),
      row("ได้ยิน", seg([{ id: "world", label: "ทุกคนรอบตัว" }, { id: "player", label: "ผู้เล่นคนเดียว" }], e.mode, (m) => upd({ mode: m }), "ใครได้ยิน")),
      row("ดัง", numField(app, { value: e.volume, min: 0, max: 2, step: 0.05, key: `sv-${e.id}`, onLive: live("volume") })),
      row("ระดับเสียง", numField(app, { value: e.pitch, min: 0.25, max: 3, step: 0.05, key: `sp-${e.id}`, onLive: live("pitch") })),
      h("p", { class: "hint" }, "ใช้ได้เฉพาะไฟล์ .ogg (Vorbis) แปลงไฟล์อื่นเป็น .ogg ก่อน"));
  }
  if (e.type === "particle") kids.push(...particleRows(app, e));
  if (e.type === "effect") {
    const off = e.off || [0, 0, 0];
    const liveFx = (fn) => (v) => { fn(v); app.refreshSoft(); };
    kids.push(row("เอฟเฟค", h("span", {}, e.name || "ยังไม่ได้เลือก")),
      h("div", { class: "btnrow" }, ibtn("fx", "เปลี่ยนเอฟเฟค", () => app.addEffectEvent(e.id))),
      h("p", { class: "hint" }, "ลากลูกศรสีรอบเอฟเฟคในจอเพื่อย้าย · จุดกลางลากได้อิสระ"),
      h("div", { class: "subhead" }, "ตำแหน่งจากเท้าผู้เล่น (บล็อก)"),
      row("ขวา", numField(app, { value: off[0], min: -15, max: 15, step: 0.1, key: `fo0-${e.id}`, onLive: liveFx((v) => { e.off = [...(e.off || [0, 0, 0])]; e.off[0] = v; }) })),
      row("สูง", numField(app, { value: off[1], min: -3, max: 30, step: 0.1, key: `fo1-${e.id}`, onLive: liveFx((v) => { e.off = [...(e.off || [0, 0, 0])]; e.off[1] = v; }) })),
      row("หน้า", numField(app, { value: off[2], min: -15, max: 40, step: 0.1, key: `fo2-${e.id}`, onLive: liveFx((v) => { e.off = [...(e.off || [0, 0, 0])]; e.off[2] = v; }) })),
      row("หมุนทิศ", numField(app, { value: e.yaw || 0, min: -180, max: 180, step: 1, unit: "°", key: `fyw-${e.id}`, onLive: liveFx((v) => { e.yaw = v; }) })),
      row("ขนาด", numField(app, { value: e.scale || 1, min: 0.1, max: 6, step: 0.05, unit: "×", key: `fsc-${e.id}`, onLive: liveFx((v) => { e.scale = v; }) })),
      row("ติดตัวผู้เล่น", seg([{ id: "no", label: "อยู่กับที่" }, { id: "yes", label: "ตามผู้เล่น" }], e.follow ? "yes" : "no", (v) => app.updateEvent(e.id, { follow: v === "yes" }), "ติดตัวผู้เล่น")),
      h("p", { class: "hint" }, e.follow ? "เอฟเฟคเคลื่อนตามผู้เล่นตลอด (ในเกมทั้งอนุภาคและรูปทรงย้ายตามทุกจังหวะ)" : "เล่นตรงจุดที่เริ่มสกิล หันตามทางที่ผู้เล่นมอง"));
  }
  kids.push(h("div", { class: "btnrow" }, ibtn("dup", "ทำซ้ำ", () => app.duplicateEvent(e.id)), ibtn("trash", "ลบ", () => app.deleteSelection(), "danger-ghost")));
  body.append(section(lbl, ...kids));
}

function particleRows(app, e) {
  const fx = e.fx;
  const live = (k, i) => (v) => { if (i === undefined) fx[k] = v; else fx[k][i] = v; app.refreshSoft(); };
  const set = (patch) => app.updateEvent(e.id, { fx: { ...fx, ...patch } });
  const n = (label, k, min, max, step, unit) => row(label, numField(app, { value: fx[k], min, max, step, unit, key: `fx-${e.id}-${k}`, onLive: live(k) }));
  return [
    h("div", { class: "subhead" }, "เริ่มจากแบบ"),
    h("div", { class: "bonegrid" }, FX_PRESETS.map((pr) => h("button", { class: "chip", onclick: () => app.updateEvent(e.id, { fx: { ...presetFx(pr.id), off: [...fx.off] } }) }, pr.label))),
    h("div", { class: "subhead" }, "ตำแหน่งจากเท้าผู้เล่น (บล็อก)"),
    row("หน้า", numField(app, { value: fx.off[0], min: -8, max: 8, step: 0.1, key: `fx-${e.id}-o0`, onLive: live("off", 0) })),
    row("บน", numField(app, { value: fx.off[1], min: -2, max: 8, step: 0.1, key: `fx-${e.id}-o1`, onLive: live("off", 1) })),
    row("ขวา", numField(app, { value: fx.off[2], min: -8, max: 8, step: 0.1, key: `fx-${e.id}-o2`, onLive: live("off", 2) })),
    h("div", { class: "subhead" }, "การปล่อย"),
    n("จำนวน", "count", 1, 300, 1),
    row("รูปทรง", seg([{ id: "point", label: "จุด" }, { id: "sphere", label: "ทรงกลม" }, { id: "disc", label: "แผ่นวง" }], fx.shape, (v) => set({ shape: v }), "รูปทรง")),
    n("รัศมี", "radius", 0, 4, 0.05),
    row("ทิศ", seg([{ id: "out", label: "ออกรอบตัว" }, { id: "up", label: "ขึ้น" }, { id: "cone", label: "กรวยขึ้น" }], fx.dir, (v) => set({ dir: v }), "ทิศ")),
    fx.dir === "cone" ? n("ความกว้างกรวย", "cone", 1, 80, 1, "°") : null,
    n("ความเร็ว", "speed", 0, 30, 0.1),
    n("สุ่มความเร็ว", "speedVar", 0, 1, 0.05),
    n("อายุ", "life", 0.05, 6, 0.05, "วิ"),
    n("สุ่มอายุ", "lifeVar", 0, 1, 0.05),
    h("div", { class: "subhead" }, "การเคลื่อนที่"),
    n("แรงดึงลง", "gravity", -20, 30, 0.1),
    n("แรงต้าน", "drag", 0, 20, 0.1),
    row("ชนพื้น", toggle(fx.collide, (v) => set({ collide: v }), "ชนพื้น")),
    fx.collide ? n("เด้ง", "bounce", 0, 1, 0.05) : null,
    h("div", { class: "subhead" }, "หน้าตา"),
    row("ลาย", seg(TEXTURES, fx.tex, (v) => set({ tex: v }), "ลาย")),
    row("แสง", seg([{ id: "glow", label: "เรืองแสง" }, { id: "smoke", label: "ทึบ/ควัน" }], fx.blend, (v) => set({ blend: v }), "แสง")),
    row("นอนราบกับพื้น", toggle(fx.flat, (v) => set({ flat: v }), "นอนราบ")),
    n("ขนาดตอนเกิด", "size0", 0, 6, 0.01),
    n("ขนาดตอนจบ", "size1", 0, 6, 0.01),
    row("สีตอนเกิด", h("input", { type: "color", class: "colorin", value: fx.color0, onchange: (ev) => set({ color0: ev.target.value }), "aria-label": "สีตอนเกิด" })),
    row("สีตอนจบ", h("input", { type: "color", class: "colorin", value: fx.color1, onchange: (ev) => set({ color1: ev.target.value }), "aria-label": "สีตอนจบ" })),
    n("ทึบตอนเกิด", "alpha0", 0, 1, 0.05),
    n("ทึบตอนจบ", "alpha1", 0, 1, 0.05),
  ];
}

function camView(app, body) {
  const f = Math.round(app.frame);
  const has = app.p.camera.keys.some((k) => k.f === f);
  body.append(section("มองผ่านกล้องคัตซีน",
    h("p", { class: "hint" }, "ลากเพื่อหมุน ใช้สองนิ้วเลื่อนหรือซูม พอได้มุมที่ชอบแล้วกดจำคีย์"),
    h("div", { class: "btnrow" }, ibtn("camRec", has ? `แทนคีย์เฟรม ${f}` : `จำคีย์ที่เฟรม ${f}`, () => app.recordCamKey(f), "primary")),
    app.p.camera.fov ? row("FOV", numField(app, { value: app.viewFov(), min: 10, max: 150, step: 1, unit: "°", key: "viewfov", onLive: (v) => app.setViewFov(v) })) : null,
    h("p", { class: "hint" }, `คีย์กล้อง ${app.p.camera.keys.length} คีย์${app.p.camera.on ? "" : " (ปิดกล้องอยู่ในแท็บโปรเจกต์)"}`)));
}

function projectView(app, body) {
  const p = app.p;
  body.append(section("สกิล",
    row("ชื่อ", h("input", { class: "field", type: "text", value: p.name, maxlength: 40, onchange: (e) => app.rename(e.target.value), "aria-label": "ชื่อสกิล" })),
    row("ความยาว", numField(app, { value: p.length, min: 1, max: 6000, step: 1, unit: "เฟรม", slider: false, key: "len", onLive: () => {}, onDone: (v) => app.setLength(Math.round(v)) })),
    row("เฟรมเรต", numField(app, { value: p.fps, min: 1, max: 60, step: 1, unit: "fps", slider: false, key: "fps", onLive: () => {}, onDone: (v) => app.setFps(Math.round(v)) })),
    h("p", { class: "hint" }, `ยาว ${(p.length / p.fps).toFixed(2)} วินาที  ค่าเริ่ม 20 fps ตรงกับติ๊กของเกม`),
    row("ขนาดตัวหมุน", seg([{ id: 0.7, label: "เล็ก" }, { id: 1, label: "กลาง" }, { id: 1.35, label: "ใหญ่" }], app.gizmoK(), (v) => app.setGizmoK(v), "ขนาดวงแหวนและลูกศร")),
    row("วนตอนพรีวิว", toggle(p.loop, (v) => app.commit("loop", (q) => { q.loop = v; }), "วนตอนพรีวิว"))));
  body.append(section("กล้องคัตซีน",
    row("ใช้กล้อง", toggle(p.camera.on, (v) => app.commit("cam on", (q) => { q.camera.on = v; }), "ใช้กล้อง")),
    row("คุม FOV", toggle(p.camera.fov, (v) => app.commit("cam fov", (q) => { q.camera.fov = v; }), "คุม FOV")),
    h("p", { class: "hint" }, "กล้องจะเริ่มจากตำแหน่งและทิศที่ผู้เล่นหันอยู่ตอนใช้สกิล")));
  body.append(section("วิธีใช้สกิลในเกม",
    row("สั่งด้วย", select(TRIGGERS, p.trigger.type, (v) => app.commit("trigger", (q) => { q.trigger.type = v; }), "วิธีสั่ง")),
    p.trigger.type !== "function" ? row("ชื่อไอเทม", h("input", { class: "field", type: "text", value: p.trigger.item, maxlength: 40, "aria-label": "ชื่อไอเทม",
      onchange: (e) => app.commit("item", (q) => { q.trigger.item = e.target.value.slice(0, 40); }) })) : null,
    h("div", { class: "btnrow" }, ibtn("export", "ส่งออก .mcaddon", () => app.exportDialog(), "primary"), ibtn("save", "สำรองไฟล์", () => app.backup(app.p)))));
}
export { section, row, ibtn, numField, select, seg, toggle };
