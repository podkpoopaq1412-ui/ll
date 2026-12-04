// Model Studio: its own screen for building models freely (bones, cubes, fur, faces) and painting their texture.
// Saved as "model" projects; the Animation Studio picks them as actors or held items.
import * as THREE from "./three.module.js";
import { $, h, toast, dialog, confirmBox, pickFile, readAsDataURL, debounce, saveFile, slugify, deepClone, keepScroll, scrollSnap } from "./util.js";
import { icon } from "./icons.js";
import * as store from "./store.js";
import { Viewport } from "./viewport.js";
import { loadTexture, defaultSkin } from "./skin.js";
import { PART_KINDS, FACE_REGIONS, presetBones, presetAnchor, hash } from "./parts.js";
import { PLAYER_SCALE, ENTITY_SCALE } from "./rigs.js";
import * as M from "./modeldoc.js";
import { newBrush, dab, paintNewCubes, copyFoot, copyRegion, fitCanvas, boxRects, remapCubes, isDefaultPaint } from "./painter.js";
import * as ME from "./mesh.js";
import { MeshTools } from "./meshtools.js";
import { cubeFaces } from "./rigs.js";
import { loadImageFile, cropDialog, Stencil, projectDecal } from "./decal.js";
import { section, row, ibtn, numField, select, seg } from "./panel.js";
import { zip } from "./zip.js";

const MAX_UNDO = 60;
const SWATCHES = ["#ffffff", "#c9ced8", "#6b7280", "#1d2027", "#000000", "#e8c39e", "#c48a62", "#7a4a2e", "#e04848", "#f2b84b", "#5bd16a", "#38d1c0", "#4a8cff", "#9a6bff", "#ff6fb1", "#f5e6b8"];
const KIND_LABEL = { box: "ก้อน", horn: "เขา", tail: "หาง", ear: "หู", wing: "ปีก", fur: "ขน", skin: "ผิว", face: "หน้า" };

function blankCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function cloneCanvas(src) { const c = blankCanvas(src.width, src.height); c.getContext("2d").drawImage(src, 0, 0); return c; }

// small drawings of each shape for the shape library buttons
function primIcon(id) {
  const P = {
    mcanopy: '<path d="M3 13c2-5 5.5-7.5 9-7.5S19 8 21 13"/><path d="M3 13l3-1 3 1 3-1 3 1 3-1 3 1"/><path d="M12 5.5V20.5"/><path d="M12 20.5c0 1-1.6 1-1.6 0"/>',
    mtorus: '<ellipse cx="12" cy="12" rx="8.5" ry="5"/><ellipse cx="12" cy="12" rx="4" ry="2"/>',
    mhelix: '<path d="M12 3v18"/><path d="M8 5.5c0 1.5 8 1.5 8 3s-8 1.5-8 3 8 1.5 8 3-8 1.5-8 3 8 1.5 8 3"/>',
    mribbon: '<path d="M8 3c3 3-3 6 0 9s-3 6 0 9"/><path d="M12 3c3 3-3 6 0 9s-3 6 0 9"/>',
    cube: '<path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="M4.5 7.7L12 12l7.5-4.3M12 12v8.5"/>',
    slab: '<path d="M3 10l9-4 9 4-9 4z"/><path d="M3 10v3l9 4 9-4v-3"/>',
    pillar: '<path d="M9 3.5h6v17H9z"/><path d="M9 6.5h6"/>',
    card: '<path d="M6 4h12v16H6z" stroke-dasharray="2.2 1.6"/><path d="M9 9v8M12 7v11M15 10v6"/>',
    cylinder: '<ellipse cx="12" cy="6" rx="6" ry="2.5"/><path d="M6 6v12c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6"/>',
    sphere: '<circle cx="12" cy="12" r="7.5"/><ellipse cx="12" cy="12" rx="7.5" ry="2.6"/>',
    cone: '<path d="M12 3.5L18 18.5c0 1.2-2.7 2-6 2s-6-.8-6-2z"/><ellipse cx="12" cy="18.5" rx="6" ry="2"/>',
    pyramid: '<path d="M12 4l8 14H4z"/><path d="M12 4l2.5 14"/>',
    ring: '<ellipse cx="12" cy="12" rx="8" ry="5"/><ellipse cx="12" cy="12" rx="4.5" ry="2.4"/>',
    arc: '<path d="M5 20c0-8 3-13 12-16"/><path d="M8 20c0-6 2.5-10 9-12.5"/>',
    mbox: '<rect x="4.5" y="6" width="13" height="13" rx="3.5"/><path d="M8 6c1-2 2.5-2.5 4.5-2.5h3c2.4 0 4 1.6 4 4v7.5c0 1.7-.8 3-2 3.5"/>',
    mcyl: '<ellipse cx="12" cy="6" rx="6" ry="2.5"/><path d="M6 6v12c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6"/><path d="M6 12c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5" opacity=".5"/>',
    mball: '<circle cx="12" cy="12" r="7.5"/><path d="M4.5 12c2 2.2 13 2.2 15 0M12 4.5c-2.6 2.6-2.6 12.4 0 15" opacity=".55"/>',
    mcone: '<path d="M12 3.5c1.5 4 6 11 6 15 0 1.2-2.7 2-6 2s-6-.8-6-2c0-4 4.5-11 6-15z"/>',
    mhorn: '<path d="M6 20.5c-.5-7 1.5-13 11.5-16.5"/><path d="M11 20.5c0-5 1.7-9.3 6.5-16.5"/><path d="M6 20.5h5"/>',
    mplane: '<path d="M3 11l9-4.5 9 4.5-9 4.5z"/><path d="M7.5 8.8l9 4.5M16.5 8.8l-9 4.5" opacity=".55"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[id] || P.cube}</svg>`;
}

export class ModelStudio {
  constructor(app) {
    this.app = app;
    this.m = null; this.sel = null; this.tool = "move"; this.tab = "tree"; this.snap = 0.5;
    this.multi = false; this.picks = new Set(); this.hidden = new Set();
    this.brush = newBrush(); this.zoom = 0;
    this.undoStack = []; this.redoStack = []; this.liveKey = null;
    this.save = debounce(() => this.persist(), 800);
    this.mt = new MeshTools(this);
  }

  // ------------------------------------------------------------------ open / close
  async open(m) {
    this.m = M.normalizeModel(m);
    this.shownTab = null; this.tabScroll = {};
    this.sel = null; this.undoStack = []; this.redoStack = []; this.liveKey = null;
    this.picks = new Set(); this.hidden = new Set(); this.multi = false;
    $("#hub").hidden = true; $("#editor").hidden = true; $("#modeler").hidden = false;
    this.ensure();
    let c = null;
    if (this.m.png) { try { c = await loadTexture(this.m.png, { skin: false }); } catch (e) { c = null; } }
    if (!c) c = this.m.tpl === "steve" || this.m.tpl === "alex" ? defaultSkin(this.m.tpl === "alex") : blankCanvas(this.m.texW, this.m.texH);
    this.tex = c; this.texDirty = !this.m.png;
    this.syncTexture();
    this.rebuild();
    this.vp.resize();
    this.vp.frameCharacter();
    this.renderTop(); this.renderPanel();
  }
  async close() {
    if (this.stencil) this.stencil.close(true);
    this.save.flush(); await this.persist(true);
    $("#modeler").hidden = true;
    this.sel = null; this.picks.clear(); this.mt.bone = null; this.mt.sel.clear();
    if (this.vp) { this.vp.meshHooks = null; this.vp.hideGizmo = false; this.vp.setSelected(null); }
    this.m = null;
    await this.app.showHub();
  }
  async persist(thumb = false) {
    if (!this.m) return;
    if (this.texDirty) { this.m.png = this.tex.toDataURL("image/png"); this.texDirty = false; }
    if (thumb) this.m.thumb = this.thumb();
    this.m.modified = Date.now();
    try { await store.saveProject(this.m); } catch (e) { toast("บันทึกไม่สำเร็จ", "error"); }
  }
  thumb() {
    try {
      const src = this.vp.renderer.domElement;
      this.vp.drawClean();
      const c = blankCanvas(320, 200), g = c.getContext("2d");
      const s = Math.max(c.width / src.width, c.height / src.height);
      g.drawImage(src, (c.width - src.width * s) / 2, (c.height - src.height * s) / 2, src.width * s, src.height * s);
      return c.toDataURL("image/jpeg", 0.72);
    } catch (e) { return this.m.thumb || null; }
  }

  ensure() {
    if (this.vp) return;
    const root = $("#modeler");
    root.innerHTML = "";
    this.topEl = h("header", { class: "top" });
    this.vpEl = h("div", { class: "vp" });
    this.toolsEl = h("div", { class: "vptools" });
    this.panelEl = h("aside", { class: "panel", "aria-label": "โมเดล" });
    root.append(this.topEl, h("div", { class: "mvpwrap" }, this.vpEl, this.toolsEl), this.panelEl);
    const noop = () => {};
    this.vp = new Viewport(this.vpEl, {
      onPick: (b, actor, cube) => this.pick(b, cube),
      onSurface: (S) => this.surfaceTap(S),
      onRotateStart: () => { this.liveKey = null; this.live("rot", noop); if (this.mt.editing()) this.mt.beginXform(); },
      onRotate: (b, ax, d) => this.rotateSel({ x: 0, y: 1, z: 2 }[ax], d),
      onRotateEnd: () => { this.mt.endXform(); this.endLive(); },
      onMoveStart: () => { this.liveKey = null; if (this.mt.editing()) { this.live("move", noop); this.mt.beginXform(); return; } this.moveBase = deepClone(this.m.bones); this.live("move", noop); },
      onMove: (b, d) => this.moveSel(d),
      onMoveEnd: () => { this.mt.endXform(); this.endLive(); this.renderPanel(); },
      onPaint: (hit, phase) => this.paint3D(hit, phase),
      onScaleStart: () => { this.liveKey = null; this.rz = null; if (this.mt.editing()) { this.live("scale", noop); this.mt.beginXform(); return; } const f = M.cubeById(this.m, this.sel.cube); this.scaleBase = f && deepClone(f.cube); this.live("scale", noop); },
      onScale: (axis, sign, units) => this.stretchSel(axis, sign, units),
      onScaleEnd: () => { this.mt.endXform(); this.endLive(); this.renderPanel(); },
      onPlace: (id, face) => this.placeBlock(id, face),
      onIKStart: noop, onIK: noop, onIKEnd: noop, onCineEdit: noop,
    });
    this.vp.setMode("edit");
    this.vp.targetFrame = () => this.frameSel();
    this.vp.scaleTarget = () => {
      if (this.mt.editing()) { if (this.mt.mode !== "vert") return null; const o = this.mt.obj(), box = this.mt.scaleBox(); return o && box ? { mesh: o, cube: box } : null; }
      const s = this.sel; const f = s && s.cube && M.cubeById(this.m, s.cube); return f ? { mesh: this.vp.rig.cubeMeshes[s.cube], cube: f.cube } : null;
    };
    this.vp.setTool(this.tool);
    new ResizeObserver(() => this.vp.resize()).observe(this.vpEl);
    window.addEventListener("keydown", (e) => {
      if (!this.m || $("#modeler").hidden || document.querySelector(".scrim")) return;
      if (["INPUT", "SELECT", "TEXTAREA"].includes((e.target && e.target.tagName) || "")) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
      else if (mod && k === "y") { e.preventDefault(); this.redo(); }
      else if (mod && k === "d") { e.preventDefault(); this.duplicate(); }
      else if (k === "delete" || k === "backspace") this.remove();
      else if (k === "g") this.setTool("move"); else if (k === "r") this.setTool("rotate"); else if (k === "b") this.setTool("paint");
      else if (k === "s") this.setTool("scale"); else if (k === "e") { if (this.mt.editing() && this.mt.mode === "vert") this.mt.extrude(); else this.setTool("place"); }
      else if (k === "f") this.focus(); else if (k === "h") this.hideSelected();
      else if (k === "tab" && this.mt.mesh()) { e.preventDefault(); this.mt.setMode(this.mt.mode === "obj" ? "vert" : "obj"); }
    });
    this.renderTools();
  }

  // ------------------------------------------------------------------ undo (texture canvases are shared until changed)
  snapshot() { return { json: JSON.stringify({ ...this.m, png: null, thumb: null }), tex: this.tex }; }
  pushUndo() {
    this.undoStack.push(this.snapshot()); while (this.undoStack.length > MAX_UNDO) this.undoStack.shift(); this.redoStack = [];
    // every tool that saves a step must wake the undo button (bend/twist/sculpt used to leave it greyed out)
    if (!this._topSoon) { this._topSoon = true; queueMicrotask(() => { this._topSoon = false; this.renderTop(); }); }
  }
  restore(s) {
    const keep = { png: this.m.png, thumb: this.m.thumb };
    this.m = { ...JSON.parse(s.json), ...keep };
    this.rz = null; this.mt.xf = null; this.mt.dz = null; this.mt.stroke = null; this.mt.mm = null;
    if (this.tex !== s.tex) { this.tex = s.tex; this.texDirty = true; }
    if (this.sel && !this.exists(this.sel)) this.sel = null;
    this.rebuild(); this.renderPanel(); this.renderTop(); this.save();
  }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); }
  commit(fn, { rebuild = true } = {}) {
    this.liveKey = null; this.pushUndo(); fn(this.m);
    this.syncTexture();
    if (rebuild) this.rebuild();
    this.renderPanel(); this.renderTop(); this.save();
  }
  live(key, fn) {
    if (this.liveKey !== key) { this.pushUndo(); this.liveKey = key; }
    fn();
    this.rebuild(); this.save();
  }
  endLive() { this.rz = null; if (this.liveKey) { this.liveKey = null; this.syncTexture(); this.rebuild(); this.renderTop(); } }
  // Size edits keep the paint: the block and texture are remembered as they were when the edit began, and every step
  // rebuilds the texture from that, so dragging back and forth never smears it.
  resizeLive(id, apply) {
    const found = M.cubeById(this.m, id);
    if (!found) return;
    const c = found.cube;
    if (!this.rz || this.rz.id !== id) this.rz = { id, base: deepClone(c), tex: this.tex, texH: this.m.texH, fresh: isDefaultPaint(this.tex, this.m, c) };
    const z = this.rz;
    apply(c);
    if (c.faces || z.base.faces) return;
    c.uv = [...z.base.uv]; this.m.texH = z.texH;
    M.fitUV(this.m, c);
    this.tex = remapCubes(z.tex, this.m, [{ before: z.base, cube: c }], z.fresh ? new Set([id]) : new Set());
    this.texDirty = true;
  }
  exists(s) { return s.cube ? !!M.cubeById(this.m, s.cube) : !!M.boneOf(this.m, s.bone); }

  // texture follows the model: grows when needed, new cubes get their starting paint, copies are applied
  syncTexture(copies = []) {
    const need = Math.round(this.m.texH * (this.tex.width / this.m.texW));
    let c = this.tex;
    if (c.height < need || copies.length || this.needsPaint()) {
      c = fitCanvas(c === this.tex ? cloneCanvas(c) : c, this.m.texW, this.m.texH);
      for (const cp of copies) { if (cp && cp.region) copyRegion(c, this.m.texW, cp); else copyFoot(c, this.m.texW, cp); }
      paintNewCubes(c, this.m);
      this.tex = c; this.texDirty = true;
    }
  }
  // any box-UV cube whose area is still empty (cheap check on a 1x copy would be overkill: sample its centre)
  needsPaint() {
    const k = this.tex.width / this.m.texW, g = this.tex.getContext("2d", { willReadFrequently: true });
    for (const b of this.m.bones) for (const c of b.cubes) {
      if (c.faces || c.kind === "skin") continue;
      const r = boxRects(c.uv, c.s).north, rr = r[2] > 0 && r[3] > 0 ? r : boxRects(c.uv, c.s).up;
      if (!(rr[2] > 0 && rr[3] > 0)) continue;
      const x = Math.floor((rr[0] + rr[2] / 2) * k), y = Math.floor((rr[1] + rr[3] / 2) * k);
      if (y >= this.tex.height) return true;
      if (c.kind !== "fur" && g.getImageData(x, y, 1, 1).data[3] === 0) return true;
      if (c.kind === "fur") { const d = g.getImageData(Math.floor(rr[0] * k), Math.floor(rr[1] * k), Math.max(1, Math.floor(rr[2] * k)), Math.max(1, Math.floor(rr[3] * k))).data; let any = false; for (let i = 3; i < d.length; i += 4) if (d[i]) { any = true; break; } if (!any) return true; }
    }
    for (const b of this.m.bones) {
      if (!b.mesh) continue;
      const r = b.mesh.region, x = Math.floor((r[0] + r[2] / 2) * k), y = Math.floor((r[1] + r[3] / 2) * k);
      if (y >= this.tex.height || g.getImageData(x, y, 1, 1).data[3] === 0) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ view
  rebuild() {
    const m = this.m, def = M.modelDef(m);
    const key = hash(JSON.stringify(m.bones.map((b) => [b.name, b.parent, b.pivot, b.rot, b.cubes])) + m.texW + m.texH);
    this.vp.setActors([{ id: "m", def, canvas: this.tex, key, place: { x: 0, y: 0, z: 0, yaw: 0 }, items: [], itemKey: "" }], "m");
    this.vp.setPoses({ m: {} });
    // hidden pieces: not drawn and not pickable (editor only, they still export)
    const rig = this.vp.rig;
    const hideBones = new Set();
    for (const n of this.hidden) if (M.boneOf(m, n)) for (const d of M.descendants(m, n)) hideBones.add(d);
    for (const [id, mesh] of Object.entries(rig.cubeMeshes || {})) mesh.visible = !(this.hidden.has(id) || hideBones.has(mesh.userData.bone));
    for (const mesh of Object.values(rig.polyMeshes || {})) mesh.visible = !hideBones.has(mesh.userData.bone);
    rig.pickables = rig.pickables.filter((x) => x.visible);
    this.showSel();
  }
  showSel() {
    const s = this.sel;
    this.vp.setSelected(s ? s.bone : null);
    if (s && s.cube) this.vp.rig.setSelected(null);
    this.vp.rig.setSelectedCube(s && s.cube, [...this.picks]);
    this.vp.selCube = s && s.cube;
    this.mt.sync();
    this.vp.dirty = true;
  }
  frameSel() {
    if (!this.m) return null;
    if (this.mt.editing()) {
      const me = this.mt.mesh(), B = this.vp.rig.bones[this.mt.bone];
      if (!me || !B) return null;
      const ctr = ME.bounds(me.v, [...this.mt.active()]).ctr;
      return { pos: this.vp.rig.pointWorld(this.mt.bone, ctr), quat: B.inner.getWorldQuaternion(new THREE.Quaternion()), rot: [0, 0, 0], space: B.inner };
    }
    const s = this.sel;
    if (!s || !s.cube || !this.vp.rig.bones[s.bone]) return null;
    const f = M.cubeById(this.m, s.cube);
    if (!f) return null;
    const c = f.cube, B = this.vp.rig.bones[s.bone];
    const pv = c.pivot || [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2];
    return { pos: this.vp.rig.pointWorld(s.bone, pv), quat: B.inner.getWorldQuaternion(new THREE.Quaternion()), rot: c.rot || [0, 0, 0], space: B.inner };
  }
  pick(bone, cube) {
    if (this.tool === "paint") return;
    if (this.multi && cube) {
      // multi-select: tap toggles; the last one tapped is the one the gizmos sit on
      if (this.picks.has(cube) && this.sel && this.sel.cube === cube) { this.picks.delete(cube); const rest = [...this.picks]; const f = rest.length && M.cubeById(this.m, rest[rest.length - 1]); this.sel = f ? { bone: f.bone.name, cube: f.cube.id } : null; }
      else { this.picks.add(cube); this.sel = { bone, cube }; }
      this.showSel(); this.renderPanel(); return;
    }
    if (!this.multi) this.picks.clear();
    this.sel = bone ? { bone, cube: cube || null } : null;
    this.showSel(); this.renderPanel();
  }
  selectCube(id) { const f = M.cubeById(this.m, id); if (f) { if (this.multi) this.picks.add(id); else this.picks.clear(); this.sel = { bone: f.bone.name, cube: id }; this.showSel(); this.renderPanel(); } }
  selection() { const ids = new Set(this.picks); if (this.sel && this.sel.cube) ids.add(this.sel.cube); return [...ids].filter((id) => M.cubeById(this.m, id)); }
  setMulti(on) { this.multi = on; if (!on) { this.picks.clear(); } else if (this.sel && this.sel.cube) this.picks.add(this.sel.cube); this.renderTools(); this.showSel(); this.renderPanel(); if (on) toast("แตะชิ้นอื่นเพื่อเลือกเพิ่ม แตะซ้ำเพื่อเอาออก"); }
  selectBone(name) { this.sel = { bone: name, cube: null }; this.showSel(); this.renderPanel(); }
  setTool(t) {
    this.tool = t; this.vp.setTool(t);
    if (t === "scale" && !(this.sel && this.sel.cube)) toast("เลือกบล็อกก่อน แล้วลากจุดสีที่หน้าบล็อกเพื่อยืด");
    if (t === "place") toast("แตะหน้าของบล็อกไหนก็ได้ จะมีบล็อกใหม่งอกออกมาจากหน้านั้น");
    if (t === "paint") { this.tab = "paint"; this.vp.paintLayer = this.brush.layer; }
    this.renderTools(); this.renderPanel();
  }

  // ------------------------------------------------------------------ gizmo edits
  snapV(v) { return this.snap ? Math.round(v / this.snap) * this.snap : Math.round(v * 1000) / 1000; }
  moveSel(d) {
    const s = this.sel;
    if (!s) return;
    if (this.mt.editing()) { this.mt.moveBy(d); return; }
    const dd = d.map((v) => this.snapV(v));
    this.live("move", () => {
      this.m.bones = deepClone(this.moveBase);
      if (s.cube) {
        for (const id of this.selection()) {
          const c = M.cubeById(this.m, id).cube;
          c.o = c.o.map((v, i) => v + dd[i]);
          if (c.pivot) c.pivot = c.pivot.map((v, i) => v + dd[i]);
        }
      } else M.translateBone(this.m, s.bone, dd);
    });
  }
  rotateSel(i, d) {
    const s = this.sel;
    if (!s) return;
    if (this.mt.editing()) { this.mt.rotateBy(i, d); return; }
    this.live("rot", () => {
      if (s.cube) {
        const c = M.cubeById(this.m, s.cube).cube;
        c.rot = c.rot || [0, 0, 0];
        if (!c.pivot) c.pivot = [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2];
        c.rot[i] = Math.round((c.rot[i] + d) * 10) / 10;
      } else { const b = M.boneOf(this.m, s.bone); b.rot[i] = Math.round((b.rot[i] + d) * 10) / 10; }
    });
  }

  stretchSel(axis, sign, units) {
    if (this.mt.editing()) { this.mt.stretchBy(axis, sign, units); return; }
    const s = this.sel, base = this.scaleBase;
    if (!s || !s.cube || !base) return;
    const amt = this.snap ? Math.round(units / this.snap) * this.snap : Math.round(units * 100) / 100;
    this.live("scale", () => this.resizeLive(s.cube, (c) => {
      const nc = M.stretch(base, axis, sign, amt, 0);
      Object.assign(c, { o: nc.o, s: nc.s, ...(nc.pivot ? { pivot: nc.pivot } : {}) });
    }));
  }
  // wipe a block's paint and give it fresh starting colours at its current size
  repaintCube(id) {
    const f = M.cubeById(this.m, id);
    if (!f || f.cube.faces || f.cube.kind === "skin") return;
    this.liveKey = null; this.pushUndo();
    this.tex = remapCubes(this.tex, this.m, [{ before: deepClone(f.cube), cube: f.cube }], new Set([id])); this.texDirty = true;
    this.rebuild(); this.save();
  }
  placeBlock(id, face) {
    if (!face) return;
    this.liveKey = null; this.pushUndo();
    const r = M.placeOnFace(this.m, id, face);
    if (!r) return;
    this.syncTexture(r.copy); this.rebuild(); this.renderTop(); this.save();
    this.selectCube(r.cube.id);
  }
  // scale everything selected (a bone with its children, or the picked blocks) around its centre
  scaleGroup(f) {
    const s = this.sel;
    if (!s) return;
    this.liveKey = null; this.pushUndo();
    let cubes, ctr;
    if (s.cube) {
      cubes = this.selection().map((id) => M.cubeById(this.m, id).cube);
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const c of cubes) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c.o[i]); hi[i] = Math.max(hi[i], c.o[i] + c.s[i]); }
      ctr = lo.map((v, i) => (v + hi[i]) / 2);
    } else {
      const names = M.descendants(this.m, s.bone);
      cubes = this.m.bones.filter((b) => names.has(b.name)).flatMap((b) => b.cubes);
      ctr = M.boneOf(this.m, s.bone).pivot;
      for (const n of names) { const b = M.boneOf(this.m, n); if (n !== s.bone) b.pivot = b.pivot.map((v, i) => ctr[i] + (v - ctr[i]) * f); }
    }
    const items = cubes.map((c) => ({ before: deepClone(c), cube: c }));
    const fresh = new Set(cubes.filter((c) => isDefaultPaint(this.tex, this.m, c)).map((c) => c.id));
    M.scaleCubes(cubes, ctr, f);
    for (const c of cubes) M.fitUV(this.m, c);
    this.tex = remapCubes(this.tex, this.m, items, fresh); this.texDirty = true;
    this.syncTexture(); this.rebuild(); this.renderPanel(); this.renderTop(); this.save();
  }
  async addShape(prim) {
    const P = M.PRIMS.find((x) => x.id === prim);
    const vals = { ...P.p };
    const tint = { v: this.brush.color && this.brush.color !== "#e8e8e8" ? this.brush.color : "#9aa3b2" };
    const fields = h("div", { class: "primform" }, Object.keys(vals).map((k) => h("label", { class: "primrow" }, h("span", {}, M.PRIM_LABEL[k] || k),
      h("input", { class: "num", type: "number", value: vals[k], step: k === "crossed" ? 1 : 0.5, min: 0, onchange: (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) vals[k] = v; } }))),
      prim !== "card" ? h("label", { class: "primrow" }, h("span", {}, "สี"), h("input", { type: "color", value: tint.v, oninput: (e) => { tint.v = e.target.value; } })) : null);
    const ok = await dialog({ title: `เพิ่ม${P.label}`, body: fields, buttons: [{ label: "ยกเลิก", value: null }, { label: "เพิ่ม", value: true, primary: true }] });
    if (!ok) return;
    for (const k of Object.keys(vals)) vals[k] = Math.max(0, Math.min(k === "angle" ? 360 : 64, vals[k]));
    const s = this.sel, parent = this.targetBone();
    let at = [...M.boneOf(this.m, parent).pivot];
    if (s && s.cube) { const c = M.cubeById(this.m, s.cube).cube; at = [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1], c.o[2] + c.s[2] / 2]; }
    let r;
    this.commit((m) => { r = M.addPrim(m, prim, vals, parent, at, prim === "card" ? null : tint.v); });
    this.selectBone(r.bone);
    toast(`เพิ่ม${P.label} ${r.cubes.length} ชิ้น เลือกกระดูกเพื่อย้าย/ขยายทั้งก้อน`);
  }
  async addMeshShape(prim) {
    const P = ME.MESH_PRIMS.find((x) => x.id === prim);
    const vals = { ...P.p };
    const tint = { v: this.brush.color && this.brush.color !== "#e8e8e8" ? this.brush.color : "#9aa3b2" };
    const fields = h("div", { class: "primform" }, Object.keys(vals).map((k) => h("label", { class: "primrow" }, h("span", {}, ME.MESH_PRIM_LABEL[k] || k),
      h("input", { class: "num", type: "number", value: vals[k], step: k === "tip" ? 0.05 : k === "bend" ? 5 : k === "sides" ? 4 : 1, min: k === "bend" ? -180 : 0, onchange: (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) vals[k] = v; } }))),
      h("label", { class: "primrow" }, h("span", {}, "สี"), h("input", { type: "color", value: tint.v, oninput: (e) => { tint.v = e.target.value; } })));
    const ok = await dialog({ title: `เพิ่ม${P.label}`, body: fields, buttons: [{ label: "ยกเลิก", value: null }, { label: "เพิ่ม", value: true, primary: true }] });
    if (!ok) return;
    const lim = { segs: [1, 24], sides: [4, 64], rings: [1, 48], tip: [0.02, 1], bend: [-180, 180], rise: [-32, 32], ribs: [3, 48], curve: [0.4, 4], sag: [0, 4], scallop: [0, 1], thick: [0.02, 4], tube: [0.1, 16], turns: [0.25, 12], waves: [0, 8], amp: [0, 16], twist: [-720, 720] };
    for (const k of Object.keys(vals)) { const [lo, hi] = lim[k] || [0.25, 64]; vals[k] = Math.max(lo, Math.min(hi, vals[k])); }
    const s = this.sel, parent = this.targetBone();
    let at = [...M.boneOf(this.m, parent).pivot];
    if (s && s.cube) { const c = M.cubeById(this.m, s.cube).cube; at = [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1], c.o[2] + c.s[2] / 2]; }
    let name;
    // the recipe stays on the mesh so its shape can be changed later (meshtools: ปรับรูปทรง)
    this.commit((m) => { const mesh = ME.primMesh(prim, vals, at); mesh.tint = tint.v; mesh.prim = { id: prim, p: { ...vals }, at: [...at], pivot0: [...at] }; name = M.addMeshBone(m, parent, at, mesh, prim.slice(1)); });
    this.selectBone(name);
  }
  // blocks -> meshes with the same paint (their texture spot is reused as the mesh's region)
  toMesh() {
    const ids = this.selection();
    if (!ids.length) return;
    let last = null;
    this.sel = null; this.picks.clear();
    this.commit((m) => {
      for (const id of ids) {
        const f = M.cubeById(m, id); if (!f) continue;
        const c = f.cube, segs = c.s.map((v) => Math.max(1, Math.min(8, Math.round(v / 2))));
        const mesh = ME.cubeToMesh(c, cubeFaces(c), segs);
        if (c.tint) mesh.tint = c.tint;
        M.deleteCube(m, id);
        const ctr = [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2];
        const name = M.uniqueName(m, "mesh");
        m.bones.push({ name, parent: f.bone.name, pivot: ctr.map((v) => Math.round(v * 1e4) / 1e4), rot: [0, 0, 0], cubes: [], mesh });
        last = name;
      }
    });
    this.picks.clear();
    if (last) { this.selectBone(last); this.mt.setMode("vert"); }
  }
  repaintRegion(r, hex) {
    const k = this.tex.width / this.m.texW, c = cloneCanvas(this.tex), g = c.getContext("2d");
    g.fillStyle = hex; g.fillRect(Math.round(r[0] * k), Math.round(r[1] * k), Math.max(1, Math.round(r[2] * k)), Math.max(1, Math.round(r[3] * k)));
    this.tex = c; this.texDirty = true;
    this.rebuild(); this.save();
  }
  // ------------------------------------------------------------------ place a picture on the model
  async placeImage() {
    const f = await pickFile("image/*");
    if (!f) return;
    let c;
    try { c = await loadImageFile(f); } catch (e) { dialog({ title: "เปิดภาพไม่ได้", body: "ไฟล์นี้ไม่ใช่ภาพที่เปิดได้" }); return; }
    const cut = await cropDialog(c);
    if (!cut) return;
    if (!this.stencil) this.stencil = new Stencil(this.vpEl, { onApply: (st) => this.applyDecal(st), onClose: () => this.renderTools() });
    this.stencil.open(cut);
    this.renderTools();
    toast("ลากภาพไปวาง จีบนิ้วหรือลากจุดมุมเพื่อย่อขยายและหมุน แล้วกด วางลงผิว");
  }
  applyDecal(st) {
    let r;
    try { r = projectDecal({ vp: this.vp, rig: this.vp.rig, texCanvas: this.tex, stencil: st }); }
    catch (e) { console.error(e); toast("วางภาพไม่สำเร็จ", "error"); return; }
    this.vp.dirty = true;
    if (!r.changed) { toast("ภาพยังไม่ทับผิวโมเดลด้านที่หันมาทางกล้อง", "warn"); return; }
    this.liveKey = null; this.pushUndo();
    this.tex = r.canvas; this.texDirty = true;
    this.rebuild(); this.save();
    if (this.tab === "paint") this.drawTex2D();
    const k = this.tex.width / this.m.texW;
    if (r.sharper > 2.5 && this.m.texW * k * 2 <= 2048) toast("วางแล้ว ภาพนี้ละเอียดกว่าผิวโมเดล ถ้าอยากคมขึ้น เพิ่มความละเอียดในแท็บระบาย แล้ววางใหม่", "info", 4500);
    else toast("วางลงผิวแล้ว หมุนมุมมองแล้ววางซ้ำอีกด้านได้");
  }
  toggleHide(key) { if (this.hidden.has(key)) this.hidden.delete(key); else this.hidden.add(key); this.rebuild(); this.renderPanel(); }
  hideSelected() {
    const s = this.sel; if (!s) return;
    if (s.cube) for (const id of this.selection()) this.hidden.add(id); else this.hidden.add(s.bone);
    this.sel = null; this.picks.clear(); this.rebuild(); this.renderPanel();
  }
  showAll() { this.hidden.clear(); this.rebuild(); this.renderPanel(); }
  focus() {
    const rig = this.vp.rig, s = this.sel;
    let objs = [];
    if (s && s.cube) objs = this.selection().map((id) => rig.cubeMeshes[id]);
    else if (s) { const names = M.descendants(this.m, s.bone); objs = [...Object.values(rig.cubeMeshes), ...Object.values(rig.polyMeshes || {})].filter((mm) => names.has(mm.userData.bone)); }
    if (!objs.length) { this.vp.frameCharacter(); return; }
    this.vp.focusOn(objs);
  }

  // ------------------------------------------------------------------ structure edits
  targetBone() { return (this.sel && this.sel.bone) || this.m.bones[0].name; }
  addBone() {
    const par = this.targetBone(), at = M.boneOf(this.m, par).pivot;
    let name;
    this.commit((m) => { name = M.addBone(m, par, at); });
    this.selectBone(name);
  }
  addCube(kind = "box") {
    const bone = this.targetBone(), p = M.boneOf(this.m, bone).pivot;
    let c;
    this.commit((m) => { c = M.addCube(m, bone, [p[0] - 1, p[1], p[2] - 1], kind === "fur" ? [4, 6, 0] : [2, 2, 2], kind); });
    this.selectCube(c.id);
  }
  addFurCard() {
    const bone = this.targetBone(), p = M.boneOf(this.m, bone).pivot;
    let made;
    this.commit((m) => { made = M.addFurCard(m, bone, p, [4, 6], true); });
    this.selectCube(made[0].id);
  }
  addPreset(kind) {
    const anchor = presetAnchor(kind, this.m.bones);
    let first = null;
    this.commit((m) => {
      if (kind === "tail") { first = M.addFluffyTail(m, anchor.parent, anchor.at)[0]; return; }
      const sides = ["horn", "ear", "wing"].includes(kind) ? ["right", "left"] : [null];
      for (const side of sides) {
        const base = M.uniqueName(m, side ? `${kind}_${side === "left" ? "l" : "r"}` : kind);
        for (const b of presetBones(kind, side, anchor.parent, anchor.at, base)) {
          m.bones.push({ name: b.name, parent: b.parent, pivot: b.pivot, rot: b.rot, cubes: [] });
          for (const c of b.cubes) M.addCube(m, b.name, c.o, c.s, kind);
          if (!first) first = b.name;
        }
      }
    });
    if (first) this.selectBone(first);
    toast(kind === "tail" ? "หางขนฟู 5 ข้อ: แกนกลาง + การ์ดขนไขว้ ระบายขนต่อได้เลย" : `เพิ่ม${PART_KINDS.find((k) => k.id === kind).label}แล้ว`);
  }
  addFace(region, n) {
    if (!M.boneOf(this.m, "head")) { toast("ต้องมีกระดูก head ก่อน (เริ่มจาก Steve/Alex)", "warn"); return; }
    this.commit((m) => M.addFace(m, region, n));
    toast("ระบายแต่ละเฟรมได้ในแท็บระบาย ส่วนการสลับเฟรมตั้งในสตูดิโออนิเมชั่น");
  }
  duplicate() { this.copyOp((id) => M.duplicateCube(this.m, id, [this.snap || 1, 0, 0]), (n) => M.duplicateBone(this.m, n)); }
  mirror() { this.copyOp((id) => M.mirrorCube(this.m, id), (n) => M.mirrorBone(this.m, n)); toast("สะท้อนไปอีกฝั่งแล้ว"); }
  copyOp(onCube, onBone) {
    const s = this.sel; if (!s) return;
    this.liveKey = null; this.pushUndo();
    if (s.cube) {
      const made = [], copies = [];
      for (const id of this.selection()) { const r = onCube(id); if (r) { made.push(r.cube.id); copies.push(...r.copy); } }
      this.syncTexture(copies); this.rebuild(); this.save();
      this.picks = new Set(this.multi ? made : []);
      const f = M.cubeById(this.m, made[made.length - 1]);
      this.sel = f ? { bone: f.bone.name, cube: f.cube.id } : null;
      this.showSel(); this.renderPanel(); this.renderTop();
    } else {
      const r = onBone(s.bone);
      this.syncTexture(r.copy); this.rebuild(); this.save();
      this.selectBone(r.bone); this.renderTop();
    }
  }
  async scatter() {
    const s = this.sel; if (!s || !s.cube) { toast("เลือกก้อนหรือการ์ดขนก่อน", "warn"); return; }
    this.liveKey = null; this.pushUndo();
    const r = M.scatterCube(this.m, s.cube, 6, 1.5, Date.now() & 0xffff);
    this.syncTexture(r.copy); this.rebuild(); this.renderPanel(); this.save();
    toast("กระจาย 6 ชิ้นรอบๆ แล้ว กดซ้ำเพื่อเพิ่มอีก");
  }
  async remove() {
    const s = this.sel; if (!s) return;
    if (!s.cube && this.m.bones.length === 1) { toast("ต้องมีกระดูกอย่างน้อย 1 อัน", "warn"); return; }
    if (!s.cube && M.descendants(this.m, s.bone).size > 3 && !(await confirmBox("ลบกระดูกนี้?", "กระดูกลูกและชิ้นส่วนข้างในจะถูกลบด้วย", "ลบ", true))) return;
    const ids = s.cube ? this.selection() : [];
    this.commit((m) => { if (s.cube) for (const id of ids) M.deleteCube(m, id); else M.deleteBone(m, s.bone); });
    this.sel = null; this.picks.clear(); this.showSel(); this.renderPanel();
  }
  renameBone(name, v) {
    const n = String(v || "").trim().replace(/[^\w.-]/g, "_").slice(0, 40);
    if (!n || n === name) return;
    if (M.boneOf(this.m, n)) { toast("ชื่อนี้มีแล้ว", "warn"); this.renderPanel(); return; }
    this.commit((m) => { M.boneOf(m, name).name = n; for (const b of m.bones) if (b.parent === name) b.parent = n; for (const f of m.faces) f.bones = f.bones.map((x) => (x === name ? n : x)); });
    this.selectBone(n);
  }
  // ---------------- joining parts: snap one part onto a spot of another, and centre it on its parent
  partBounds(name, own = false) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], put = (p) => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } };
    for (const n of own ? [name] : M.descendants(this.m, name)) {
      const b = M.boneOf(this.m, n); if (!b) continue;
      for (const c of b.cubes) { put(c.o); put(c.o.map((v, i) => v + c.s[i])); }
      if (b.mesh) for (const v of b.mesh.v) put(v);
    }
    if (lo[0] > hi[0]) { const pv = M.boneOf(this.m, name).pivot; return { lo: [...pv], hi: [...pv] }; }
    return { lo, hi };
  }
  anchorOf(name, which) {
    const { lo, hi } = this.partBounds(name), c = lo.map((v, i) => (v + hi[i]) / 2);
    if (which === "pivot") return [...M.boneOf(this.m, name).pivot];
    return [c[0], which === "bottom" ? lo[1] : which === "top" ? hi[1] : c[1], c[2]];
  }
  startAttach(name) {
    this.attachMode = { bone: name, anchor: this.attachAnchor || "bottom" };
    toast("แตะจุดบนชิ้นที่จะเอาไปติด (แตะที่ว่างเพื่อยกเลิก)", "info", 4000);
  }
  surfaceTap(S) {
    const A = this.attachMode;
    if (!A) return false;
    this.attachMode = null;
    if (!S || !S.bone) { toast("ยกเลิกการติด"); return true; }
    if (S.bone === A.bone || M.descendants(this.m, A.bone).has(S.bone)) { toast("ติดกับตัวเองหรือชิ้นลูกของตัวเองไม่ได้", "warn"); return true; }
    const from = this.anchorOf(A.bone, A.anchor), d = S.point.map((v, i) => Math.round((v - from[i]) * 100) / 100);
    this.commit((m) => { M.translateBone(m, A.bone, d); M.boneOf(m, A.bone).parent = S.bone; });
    this.selectBone(A.bone);
    toast(`ติดกับ ${S.bone} แล้ว ขยับตามกันได้เลย`);
    return true;
  }
  centerOnParent(name) {
    const b = M.boneOf(this.m, name);
    if (!b.parent) { toast("ชิ้นนี้ยังไม่ได้อยู่ใต้ชิ้นไหน ใช้ \"ติดกับชิ้นอื่น\" ก่อน", "warn"); return; }
    const P = this.partBounds(b.parent, true), Q = this.partBounds(name);
    const pc = P.lo.map((v, i) => (v + P.hi[i]) / 2), qc = Q.lo.map((v, i) => (v + Q.hi[i]) / 2);
    const d = [Math.round((pc[0] - qc[0]) * 100) / 100, 0, Math.round((pc[2] - qc[2]) * 100) / 100];
    this.commit((m) => M.translateBone(m, name, d));
    this.selectBone(name);
  }
  setParent(name, parent) {
    if (M.descendants(this.m, name).has(parent)) { toast("ย้ายเข้าไปในลูกของตัวเองไม่ได้", "warn"); this.renderPanel(); return; }
    this.commit((m) => { M.boneOf(m, name).parent = parent || null; });
  }
  async setTexWidth(w) {
    if (w === this.m.texW) return;
    if (w < this.m.texW && !(await confirmBox("ลดความกว้างเท็กซ์เจอร์?", "ชิ้นที่อยู่ด้านขวาจะถูกย้ายและทาสีใหม่", "ลด", true))) return;
    this.liveKey = null; this.pushUndo();
    const k = this.tex.width / this.m.texW, old = this.m.texW;
    this.m.texW = w;
    const c = blankCanvas(Math.round(w * k), Math.round(this.m.texH * k));
    c.getContext("2d").drawImage(this.tex, 0, 0);
    this.tex = c; this.texDirty = true;
    if (w < old) for (const b of this.m.bones) for (const cu of b.cubes) M.fitUV(this.m, cu);
    this.syncTexture(); this.rebuild(); this.renderPanel(); this.save();
  }
  async setTexScale(k) {
    const cur = this.tex.width / this.m.texW;
    if (k === cur) return;
    if (k < cur && !(await confirmBox("ลดความละเอียด?", "รายละเอียดที่วาดไว้จะหายบางส่วน", "ลด", true))) return;
    this.liveKey = null; this.pushUndo();
    const c = blankCanvas(Math.round(this.m.texW * k), Math.round(this.m.texH * k)), g = c.getContext("2d");
    g.imageSmoothingEnabled = false; g.drawImage(this.tex, 0, 0, c.width, c.height);
    this.tex = c; this.texDirty = true;
    this.rebuild(); this.renderPanel(); this.save();
  }

  // ------------------------------------------------------------------ paint (3D and 2D share one stroke model)
  strokeStart() { this.stroke = cloneCanvas(this.tex); this.tex = this.stroke; this.painted = false; this.undoTex = null; this.vp.swapTexture("m", this.tex); }
  strokeEnd() {
    if (!this.stroke) return;
    if (this.painted) {
      // the canvas from before the stroke is what undo goes back to
      this.undoStack.push({ json: JSON.stringify({ ...this.m, png: null, thumb: null }), tex: this.strokeBase });
      while (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
      this.redoStack = [];
      this.texDirty = true; this.save(); this.renderTop();
      const B = this.brush;
      if (B.tool === "brush" && !B.recent.includes(B.color)) B.recent = [B.color, ...B.recent].slice(0, 8);
    }
    this.stroke = null; this.drawTex2D();
  }
  dabLine(x0, y0, x1, y1, clip) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, this.brush.size / 2)));
    for (let i = 1; i <= n; i++) this.dabAt(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), clip, false);
  }
  // the texture in the full-screen painter (zoom, loupe, shapes), with the model's face outlines as a guide
  async paintFull() {
    const { openPainter } = await import("./fx/draw.js");
    const c = this.tex, W = c.width, H = c.height, k = W / this.m.texW, guide = [];
    for (const b of this.m.bones) for (const cu of b.cubes) {
      const rects = cu.faces ? Object.values(cu.faces).filter(Boolean) : Object.values(boxRects(cu.uv || [0, 0], cu.s));
      for (const r of rects) { if (!r || !r[2] || !r[3]) continue; const x = Math.min(r[0], r[0] + r[2]), y = Math.min(r[1], r[1] + r[3]); guide.push([x * k, y * k, Math.abs(r[2]) * k, Math.abs(r[3]) * k]); }
    }
    const data = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const out = await openPainter({ kind: "texture", w: W, h: H, fps: 20, glow: { r: 0 } }, { title: "ระบายผิวโมเดล", texture: true, guide, frames: [{ c: new Uint8ClampedArray(data), g: new Uint8ClampedArray(W * H * 4) }] });
    if (!out) return;
    this.liveKey = null; this.pushUndo();
    const nc = document.createElement("canvas"); nc.width = W; nc.height = H;
    nc.getContext("2d").putImageData(new ImageData(out, W, H), 0, 0);
    this.tex = nc; this.texDirty = true;
    this.rebuild(); this.renderPanel(); this.save();
    toast("บันทึกลายลงโมเดลแล้ว");
  }
  dabAt(x, y, clip, first) {
    const r = dab(this.tex, this.brush, x, y, clip, first);
    if (!r) return;
    if (r.color) { this.brush.color = r.color; this.brush.tool = "brush"; this.renderPanel(); toast("ได้สีแล้ว"); return; }
    this.painted = true;
    this.vp.touchTexture("m");
  }
  paint3D(hit, phase) {
    if (phase === "start") { this.strokeBase = this.tex; this.strokeStart(); }
    if (phase === "end") { this.strokeEnd(); return; }
    if (!hit || !this.stroke) return;
    const c = this.tex;
    const x = Math.floor(hit.u * c.width), y = Math.floor((1 - hit.v) * c.height);
    const clip = [Math.round(hit.rect[0] * c.width), Math.round(hit.rect[1] * c.height), Math.round(hit.rect[2] * c.width), Math.round(hit.rect[3] * c.height)];
    // fast strokes skip texels: fill the line from the last dab when it is on the same face
    const L = phase === "start" ? null : this.lastDab;
    if (L && L.clip.join() === clip.join() && this.brush.tool !== "fill" && this.brush.tool !== "pick") this.dabLine(L.x, L.y, x, y, clip);
    else this.dabAt(x, y, clip, phase === "start");
    this.lastDab = { x, y, clip };
    if (this.tab === "paint") this.drawTex2DSoon();
  }
  drawTex2DSoon() { if (this.t2d) return; this.t2d = requestAnimationFrame(() => { this.t2d = null; this.drawTex2D(); }); }
  drawTex2D() {
    const cv = this.cv2d;
    if (!cv || !cv.isConnected) return;
    const z = this.zoom2d();
    cv.width = Math.round(this.tex.width * z); cv.height = Math.round(this.tex.height * z);
    const g = cv.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(this.tex, 0, 0, cv.width, cv.height);
    const k = (this.tex.width / this.m.texW) * z;
    g.lineWidth = 1;
    for (const b of this.m.bones) for (const c of b.cubes) {
      if (c.faces) continue;
      const on = this.sel && (this.sel.cube === c.id || (!this.sel.cube && this.sel.bone === b.name));
      g.strokeStyle = on ? "#f2b84b" : "rgba(255,255,255,.14)";
      for (const r of Object.values(boxRects(c.uv, c.s))) if (r[2] > 0 && r[3] > 0) g.strokeRect(Math.round(r[0] * k) + 0.5, Math.round(r[1] * k) + 0.5, Math.round(r[2] * k) - 1, Math.round(r[3] * k) - 1);
    }
  }
  zoom2d() { const fit = Math.max(1, Math.floor((this.panelEl.clientWidth - 40) / this.tex.width)) || 1; return this.zoom ? fit * this.zoom : fit; }
  bind2D(cv) {
    this.cv2d = cv;
    let down = false, last = null;
    const at = (e) => { const r = cv.getBoundingClientRect(), z = cv.width / r.width; const zz = this.zoom2d(); return [Math.floor(((e.clientX - r.left) * z) / zz), Math.floor(((e.clientY - r.top) * z) / zz)]; };
    cv.addEventListener("pointerdown", (e) => { down = true; cv.setPointerCapture(e.pointerId); this.strokeBase = this.tex; this.strokeStart(); const [x, y] = at(e); last = [x, y]; this.dabAt(x, y, null, true); this.drawTex2D(); });
    cv.addEventListener("pointermove", (e) => { if (!down) return; const [x, y] = at(e); if (last && this.brush.tool !== "fill" && this.brush.tool !== "pick") this.dabLine(last[0], last[1], x, y, null); else this.dabAt(x, y, null, false); last = [x, y]; this.drawTex2DSoon(); });
    const up = () => { if (!down) return; down = false; this.strokeEnd(); };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  }
  async importPNG() {
    const f = await pickFile("image/png");
    if (!f) return;
    try {
      const c = await loadTexture(await readAsDataURL(f), { skin: false });
      this.liveKey = null; this.pushUndo();
      this.tex = fitCanvas(c, this.m.texW, this.m.texH); this.texDirty = true;
      if (Math.abs(c.width / c.height - this.m.texW / this.m.texH) > 0.01 && c.height >= Math.round(this.m.texH * (c.width / this.m.texW))) toast("สัดส่วนภาพไม่ตรงกับโมเดล ตรวจดูอีกที", "warn");
      this.rebuild(); this.renderPanel(); this.save();
    } catch (e) { dialog({ title: "ใส่ภาพไม่ได้", body: e.message || "ไฟล์ไม่ถูกต้อง" }); }
  }
  async exportFiles() {
    await this.persist();
    const id = `geometry.${slugify(this.m.name, "model")}`;
    const geo = new TextEncoder().encode(JSON.stringify(M.geoJSON(this.m, id), null, 2));
    const blob = await new Promise((r) => this.tex.toBlob(r, "image/png"));
    const png = new Uint8Array(await blob.arrayBuffer());
    const base = slugify(this.m.name, "model");
    await saveFile(`${base}.zip`, zip([{ name: `${base}.geo.json`, data: geo }, { name: `${base}.png`, data: png }]));
    toast("ได้ไฟล์ .geo.json + .png ในไฟล์ zip เปิดใน Blockbench ได้");
  }

  // ------------------------------------------------------------------ UI
  renderTop() {
    const t = this.topEl;
    t.innerHTML = "";
    const btn = (name, label, run, dis = false) => { const b = h("button", { class: "iconbtn", "aria-label": label, title: label, onclick: run }); b.innerHTML = icon(name); b.disabled = dis; return b; };
    const st = M.stats(this.m);
    t.append(btn("back", "ออกจากโปรเจกต์", () => this.close()),
      h("button", { class: "projname", onclick: () => this.rename() }, this.m.name),
      h("span", { class: "mstat" }, `${st.bones} กระดูก · ${st.cubes} ชิ้น${st.meshes ? ` · ${st.faces} หน้าเมช` : ""}`),
      h("div", { class: "spacer" }),
      btn("undo", "ย้อนกลับ", () => this.undo(), !this.undoStack.length), btn("redo", "ทำซ้ำ", () => this.redo(), !this.redoStack.length),
      h("div", { class: "sep" }),
      (() => { const b = h("button", { class: "pill primary", onclick: () => this.exportFiles() }); b.innerHTML = `${icon("export")}<span>บันทึกไฟล์</span>`; return b; })());
  }
  async rename() {
    const n = await dialog({ title: "ชื่อโมเดล", input: { value: this.m.name, max: 40 }, buttons: [{ label: "ยกเลิก", value: null }, { label: "บันทึก", value: true, primary: true }] });
    if (n) { this.m.name = n; this.renderTop(); this.save(); }
  }
  renderTools() {
    const el = this.toolsEl;
    el.innerHTML = "";
    const segEl = h("div", { class: "toolseg" });
    for (const [id, ic, label] of [["move", "move", "เลื่อน (G)"], ["rotate", "rotate", "หมุน (R)"], ["scale", "stretch", "ยืด (S)"], ["place", "place", "วางบล็อกต่อ (E)"], ["paint", "brush", "ระบายสี (B)"]]) {
      const b = h("button", { class: `iconbtn float ${this.tool === id ? "on" : ""}`, "aria-label": label, title: label, "aria-pressed": String(this.tool === id), onclick: () => this.setTool(id) });
      b.innerHTML = icon(ic); segEl.append(b);
    }
    const mb = h("button", { class: `iconbtn float ${this.multi ? "on" : ""}`, "aria-label": "เลือกหลายชิ้น", title: "เลือกหลายชิ้น", "aria-pressed": String(this.multi), onclick: () => this.setMulti(!this.multi) });
    mb.innerHTML = icon("multi");
    const ib = h("button", { class: `iconbtn float ${this.stencil && this.stencil.isOpen ? "on" : ""}`, "aria-label": "วางภาพลงโมเดล", title: "วางภาพลงโมเดล", onclick: () => this.placeImage() });
    ib.innerHTML = icon("image");
    el.append(segEl, mb, ib);
    // view bar: zoom, focus, preset angles, hide/show
    if (!this.viewBar) { this.viewBar = h("div", { class: "viewbar" }); this.vpEl.parentNode.append(this.viewBar); }
    const vb = this.viewBar;
    vb.innerHTML = "";
    const vbtn = (ic, label, fn, txt) => { const b = h("button", { class: "vbtn", "aria-label": label, title: label, onclick: fn }); b.innerHTML = ic ? icon(ic) : ""; if (txt) b.append(h("span", {}, txt)); return b; };
    vb.append(vbtn("zoomout", "ซูมออก", () => this.vp.zoom(1.25)), vbtn("zoomin", "ซูมเข้า", () => this.vp.zoom(0.8)), vbtn("focus", "ซูมไปที่ชิ้นที่เลือก", () => this.focus()),
      h("span", { class: "vsep" }),
      vbtn(null, "มุมหน้า", () => this.vp.view(0, 0), "หน้า"), vbtn(null, "มุมข้าง", () => this.vp.view(90, 0), "ข้าง"), vbtn(null, "มุมบน", () => this.vp.view(0, 89), "บน"), vbtn(null, "มุมหลัง", () => this.vp.view(180, 0), "หลัง"),
      h("span", { class: "vsep" }),
      vbtn("eyeoff", "ซ่อนชิ้นที่เลือก", () => this.hideSelected()), vbtn("eye", "แสดงทั้งหมด", () => this.showAll()));
  }
  renderPanel() {
    const el = this.panelEl;
    if (!el || !this.m) return;
    // each tab remembers how far down it was scrolled; pressing a button never jumps back to the top
    this.tabScroll = this.tabScroll || {};
    if (this.shownTab) this.tabScroll[this.shownTab] = scrollSnap(el);
    const same = this.shownTab === this.tab;
    keepScroll(el, () => {
      el.innerHTML = "";
      const tabs = h("div", { class: "ptabs" }, [["tree", "โครงสร้าง"], ["paint", "ระบาย"], ["file", "โมเดล"]].map(([id, l]) =>
        h("button", { class: `ptab ${this.tab === id ? "on" : ""}`, onclick: () => { this.tab = id; this.renderPanel(); } }, l)));
      const body = h("div", { class: "pbody" });
      el.append(tabs, body);
      if (this.tab === "paint") this.paintView(body);
      else if (this.tab === "file") this.fileView(body);
      else this.treeView(body);
    }, same ? null : this.tabScroll[this.tab] || []);
    this.shownTab = this.tab;
  }
  // texture zoom: keep the same spot of the texture in the middle of the view
  setZoom2d(v) {
    const w = this.panelEl.querySelector(".tex2dwrap");
    const r = w && w.scrollWidth ? [(w.scrollLeft + w.clientWidth / 2) / w.scrollWidth, (w.scrollTop + w.clientHeight / 2) / w.scrollHeight] : null;
    this.zoom = v; this.renderPanel();
    if (r) requestAnimationFrame(() => requestAnimationFrame(() => {
      const n = this.panelEl.querySelector(".tex2dwrap");
      if (n) { n.scrollLeft = r[0] * n.scrollWidth - n.clientWidth / 2; n.scrollTop = r[1] * n.scrollHeight - n.clientHeight / 2; }
    }));
  }

  treeView(body) {
    const m = this.m, s = this.sel;
    const act = (ic, label, fn, dis = false) => { const b = h("button", { class: "mact", title: label, onclick: fn }, h("span", { html: icon(ic) }), h("small", {}, label)); b.disabled = dis; return b; };
    const mp = s && !s.cube ? this.mt.panel() : null;
    if (mp) body.append(mp);
    body.append(section("ผิวเรียบ (เมช) ปั้นได้แบบ Blender",
      h("div", { class: "prims" }, ME.MESH_PRIMS.map((P) => h("button", { class: "prim", onclick: () => this.addMeshShape(P.id) }, h("span", { class: "primic", html: primIcon(P.id) }), h("small", {}, P.label.replace("เมช", ""))))),
      h("p", { class: "hint" }, "ผิวโค้งจริง งอ บิด ดึงจุด ปั้นได้ ส่งออกเป็น poly_mesh ของ Bedrock แปลงบล็อกที่มีอยู่เป็นเมชได้ในแผงของบล็อก")));
    body.append(section("รูปทรงสำเร็จ",
      h("div", { class: "prims" }, M.PRIMS.map((P) => h("button", { class: "prim", onclick: () => this.addShape(P.id) }, h("span", { class: "primic", html: primIcon(P.id) }), h("small", {}, P.label)))),
      h("p", { class: "hint" }, "ทุกรูปทรงประกอบจากบล็อก ใช้ในเกมได้จริง ตั้งขนาด จำนวนด้าน และสีได้ก่อนเพิ่ม")));
    body.append(section("เพิ่ม",
      h("div", { class: "mactions" }, act("plus", "ก้อน", () => this.addCube()), act("joint", "กระดูก", () => this.addBone()), act("fill", "การ์ดขน", () => this.addFurCard()),
        act("dup", "ทำซ้ำ", () => this.duplicate(), !s), act("mirror", "สะท้อน", () => this.mirror(), !s), act("scatter", "กระจาย", () => this.scatter(), !(s && s.cube)), act("trash", "ลบ", () => this.remove(), !s)),
      h("div", { class: "partadd" }, PART_KINDS.filter((k) => k.id !== "box").map((pk) => h("button", { class: "chip", onclick: () => this.addPreset(pk.id) }, h("span", { class: "plus", html: icon("plus") }), pk.id === "tail" ? "หางขนฟู" : pk.label))),
      M.boneOf(m, "head") ? h("div", { class: "partadd" }, FACE_REGIONS.map((r) => [2, 3].map((n) => h("button", { class: "chip", onclick: () => this.addFace(r.id, n) }, h("span", { class: "plus", html: icon("plus") }), `${r.label} ${n} เฟรม`))).flat()) : null,
      row("ติดกริด", seg([{ id: 0, label: "ปิด" }, { id: 0.25, label: "¼" }, { id: 0.5, label: "½" }, { id: 1, label: "1" }], this.snap, (v) => { this.snap = v; this.renderPanel(); }, "ระยะติดกริด"))));
    if (s && (!s.cube || this.selection().length > 1)) body.append(section(s.cube ? `เลือก ${this.selection().length} ชิ้น` : "ขยายทั้งกลุ่ม",
      h("div", { class: "partadd" }, [0.5, 0.8, 1.25, 2].map((f) => h("button", { class: "chip", onclick: () => this.scaleGroup(f) }, `×${f}`))),
      h("p", { class: "hint" }, s.cube ? "เลื่อน ทำซ้ำ สะท้อน ลบ ทำพร้อมกันทุกชิ้นที่เลือก" : "ขยาย/ย่อกระดูกนี้พร้อมทุกชิ้นข้างใน")));
    if (s) body.append(s.cube ? this.cubeEditor(s) : this.boneEditor(s.bone));
    // outliner: bones with their cubes
    const list = h("div", { class: "outliner tall" });
    const kids = (n) => m.bones.filter((b) => (b.parent || null) === n);
    const walk = (n, d) => {
      for (const b of kids(n)) {
        const eye = (key) => h("span", { class: `oeye ${this.hidden.has(key) ? "off" : ""}`, role: "button", "aria-label": this.hidden.has(key) ? "แสดง" : "ซ่อน", html: icon(this.hidden.has(key) ? "eyeoff" : "eye"),
          onclick: (e) => { e.stopPropagation(); this.toggleHide(key); } });
        list.append(h("div", { class: `obone ${s && !s.cube && s.bone === b.name ? "on" : ""}`, style: `--d:${Math.min(d, 8)}`, role: "button", tabindex: 0, onclick: () => this.selectBone(b.name) },
          h("span", { class: "otick", html: icon("joint") }), h("span", { class: "oname" }, b.name), eye(b.name)));
        if (b.cubes.length > 40 && !(this.openBones || new Set()).has(b.name) && !(s && s.bone === b.name)) {
          list.append(h("button", { class: "obone ocube", style: `--d:${Math.min(d + 1, 9)}`, onclick: () => { (this.openBones = this.openBones || new Set()).add(b.name); this.renderPanel(); } }, h("span", { class: "oname" }, `${b.cubes.length} ชิ้น (แตะเพื่อดู)`)));
        } else for (const c of b.cubes) list.append(h("div", { class: `obone ocube ${s && s.cube === c.id ? "on" : this.picks.has(c.id) ? "picked" : ""}`, style: `--d:${Math.min(d + 1, 9)}`, role: "button", tabindex: 0, onclick: () => this.selectCube(c.id) },
          h("span", { class: "otick", html: icon(c.kind === "fur" ? "fill" : "model") }), h("span", { class: "oname" }, `${KIND_LABEL[c.kind] || "ก้อน"} ${c.s.map((v) => +v.toFixed(2)).join("×")}`), eye(c.id)));
        walk(b.name, d + 1);
      }
    };
    walk(null, 0);
    body.append(section("โครงสร้าง", list));
  }
  cubeEditor(s) {
    const f = M.cubeById(this.m, s.cube), c = f.cube;
    const N = (L, get, set, min, max, step, done) => row(L, numField(this, { value: get(), min, max, step, key: `c-${c.id}-${L}`,
      onLive: (v) => { const x = M.cubeById(this.m, c.id).cube; set(x, v); }, onDone: done }));
    const fit = () => { this.syncTexture(); this.rebuild(); };
    const sz = (i, L) => N(L, () => c.s[i], (x, v) => this.resizeLive(x.id, (y) => { y.s[i] = v; }), 0, 64, 0.5, fit);
    const ps = (i, L) => N(L, () => c.o[i], (x, v) => { const d = v - x.o[i]; x.o[i] = v; if (x.pivot) x.pivot[i] += d; }, -96, 96, 0.25);
    const rt = (i, L) => N(L, () => (c.rot || [0, 0, 0])[i], (x, v) => { x.rot = x.rot || [0, 0, 0]; if (!x.pivot) x.pivot = [x.o[0] + x.s[0] / 2, x.o[1] + x.s[1] / 2, x.o[2] + x.s[2] / 2]; x.rot[i] = v; }, -180, 180, 1);
    return section(`${KIND_LABEL[c.kind] || "ก้อน"} ใน ${f.bone.name}`,
      h("div", { class: "partadd" }, h("button", { class: "chip", onclick: () => this.toMesh() }, h("span", { class: "plus", html: icon("sculpt") }), this.selection().length > 1 ? `แปลง ${this.selection().length} ชิ้นเป็นผิวเรียบ` : "แปลงเป็นผิวเรียบ (ดัดโค้งได้)")),
      h("div", { class: "subhead" }, "ขนาด"), sz(0, "กว้าง X"), sz(1, "สูง Y"), sz(2, "ลึก Z"),
      h("div", { class: "subhead" }, "ตำแหน่ง"), ps(0, "X"), ps(1, "Y"), ps(2, "Z"),
      h("div", { class: "subhead" }, "หมุน"), rt(0, "X"), rt(1, "Y"), rt(2, "Z"),
      N("พองออก", () => c.inf || 0, (x, v) => { x.inf = v; }, 0, 2, 0.05),
      !c.faces && c.kind !== "skin" ? h("div", { class: "partadd" }, h("button", { class: "chip", onclick: () => this.repaintCube(c.id) }, h("span", { class: "plus", html: icon("fill") }), "ทาสีพื้นใหม่")) : null,
      h("p", { class: "hint" }, c.kind === "fur" ? "การ์ดขนบาง 0 ด้านเดียว ระบายเส้นขนแล้วพื้นที่ว่างจะโปร่งในเกม" : "ใส่ขนาด 0 ด้านใดด้านหนึ่งเพื่อทำเป็นแผ่นบาง (การ์ด)"));
  }
  boneEditor(name) {
    const b = M.boneOf(this.m, name);
    const others = this.m.bones.filter((x) => !M.descendants(this.m, name).has(x.name)).map((x) => ({ id: x.name, label: x.name }));
    const N = (L, get, set, min, max, step) => row(L, numField(this, { value: get(), min, max, step, key: `b-${name}-${L}`,
      onLive: (v) => { const x = M.boneOf(this.m, name); if (x) set(x, v); } }));
    const pv = (i, L) => N(L, () => b.pivot[i], (x, v) => { x.pivot[i] = v; }, -96, 96, 0.25);
    const rt = (i, L) => N(L, () => b.rot[i], (x, v) => { x.rot[i] = v; }, -180, 180, 1);
    return section("กระดูก",
      row("ชื่อ", h("input", { class: "field", type: "text", value: b.name, maxlength: 40, "aria-label": "ชื่อกระดูก", onchange: (e) => this.renameBone(name, e.target.value) })),
      row("อยู่ใต้", select([{ id: "", label: "(บนสุด)" }, ...others], b.parent || "", (v) => this.setParent(name, v), "กระดูกแม่")),
      h("div", { class: "subhead" }, "เชื่อมกับชิ้นอื่น"),
      row("จุดที่จะติด", seg([{ id: "bottom", label: "ล่าง" }, { id: "middle", label: "กลาง" }, { id: "top", label: "บน" }, { id: "pivot", label: "จุดหมุน" }], this.attachAnchor || "bottom", (v) => { this.attachAnchor = v; this.renderPanel(); }, "จุดของชิ้นนี้ที่จะติด")),
      h("div", { class: "btnrow" }, ibtn("move", "ติดกับชิ้นอื่น (แตะจุด)", () => this.startAttach(name), "primary"), ibtn("focus", "จัดกลางกับชิ้นแม่", () => this.centerOnParent(name))),
      h("p", { class: "hint" }, "กดติดแล้วแตะจุดบนชิ้นอื่น ชิ้นนี้จะย้ายไปแปะตรงนั้นและอยู่ใต้ชิ้นนั้น ขยับตามกันได้"),
      h("div", { class: "subhead" }, "จุดหมุน"), pv(0, "X"), pv(1, "Y"), pv(2, "Z"),
      h("div", { class: "subhead" }, "มุมตั้งต้น"), rt(0, "X"), rt(1, "Y"), rt(2, "Z"),
      h("p", { class: "hint" }, "เครื่องมือเลื่อนจะย้ายกระดูกพร้อมทุกอย่างข้างใน ชื่อกระดูกใช้ตอนทำอนิเมชั่น"));
  }
  paintView(body) {
    const B = this.brush, k = this.tex.width / this.m.texW;
    const tools = [["brush", "brush", "แปรง"], ["erase", "eraser", "ยางลบ"], ["fill", "fill", "เทสี"], ["pick", "picker", "ดูดสี"]];
    const sw = h("span", { class: "cur", style: `background:${B.color}` });
    body.append(section("วาดเต็มจอ", h("div", { class: "btnrow" }, ibtn("pencil", "เปิดหน้าวาดเต็มจอ (ซูมได้ถึงช่องเล็กสุด)", () => this.paintFull(), "primary")),
      h("p", { class: "hint" }, "ซูม แว่นขยาย เส้นตรง สี่เหลี่ยม วงกลม ถังสี กระจกซ้ายขวา และเส้นแบ่งหน้าผิวโมเดล")));
    body.append(section("ระบายสี",
      this.tool !== "paint" ? h("div", { class: "btnrow" }, ibtn("brush", "ระบายบนโมเดล 3D", () => this.setTool("paint"), "primary")) : h("p", { class: "hint" }, "ลากบนโมเดลหรือบนภาพด้านล่างก็ได้"),
      h("div", { class: "painttools" }, tools.map(([id, ic, l]) => h("button", { class: `ptool ${B.tool === id ? "on" : ""}`, "aria-pressed": String(B.tool === id), onclick: () => { B.tool = id; this.renderPanel(); } }, h("span", { html: icon(ic) }), h("small", {}, l)))),
      h("div", { class: "colorrow" }, h("label", { class: "colorpick" }, sw, h("input", { type: "color", class: "colorin", value: B.color, "aria-label": "เลือกสี", oninput: (e) => { B.color = e.target.value; sw.style.background = B.color; } })),
        h("div", { class: "swatches" }, [...new Set([...B.recent, ...SWATCHES])].slice(0, 20).map((c) => h("button", { class: `sw ${c === B.color ? "on" : ""}`, style: `background:${c}`, "aria-label": c, onclick: () => { B.color = c; if (B.tool !== "fill") B.tool = "brush"; this.renderPanel(); } })))),
      row("ขนาดแปรง", seg([1, 2, 4, 8, 16, 32, 64].filter((x) => x <= Math.max(8, 8 * k)).map((x) => ({ id: x, label: String(x) })), B.size, (v) => { B.size = v; this.renderPanel(); }, "ขนาดแปรง")),
      row("ชั้น", seg([{ id: "inner", label: "ผิว" }, { id: "outer", label: "ชั้นพอง" }], B.layer, (v) => { B.layer = v; this.vp.paintLayer = v; this.renderPanel(); }, "ชั้นที่ระบาย")),
      row("ซูมภาพ", seg([{ id: 0, label: "พอดี" }, { id: 2, label: "2x" }, { id: 4, label: "4x" }], this.zoom, (v) => this.setZoom2d(v), "ซูมภาพเท็กซ์เจอร์"))));
    body.append(section("วางภาพลงโมเดล",
      h("div", { class: "btnrow" }, ibtn("image", "เลือกภาพจากเครื่อง", () => this.placeImage(), "primary")),
      h("p", { class: "hint" }, `ตัดเอาเฉพาะส่วนที่ต้องการ วางทับโมเดล แล้วรวมลงผิวจริง ความละเอียดตอนนี้ ${this.tex.width}×${this.tex.height} ถ้าอยากคมขึ้นเพิ่มได้ที่หัวข้อเท็กซ์เจอร์`)));
    const cv = h("canvas", { class: "tex2d", "aria-label": "ภาพเท็กซ์เจอร์ ระบายได้" });
    body.append(h("div", { class: "tex2dwrap" }, cv));
    this.bind2D(cv);
    requestAnimationFrame(() => this.drawTex2D());
    const scales = [1, 2, 4, 8, 16].filter((x) => this.m.texW * x <= 2048);
    body.append(section("เท็กซ์เจอร์",
      row("ความละเอียด", seg(scales.map((x) => ({ id: x, label: `${this.m.texW * x}` })), scales.includes(k) ? k : null, (v) => this.setTexScale(v), "พิกเซลต่อด้านกว้าง")),
      row("พื้นที่", seg([32, 64, 128, 256].map((x) => ({ id: x, label: String(x) })), this.m.texW, (v) => this.setTexWidth(v), "ความกว้าง UV")),
      h("p", { class: "hint" }, `ภาพ ${this.tex.width}x${this.tex.height} พิกเซล · ความละเอียดสูงทำให้วาดละเอียดขึ้น พื้นที่มากขึ้นทำให้ใส่ชิ้นได้มากขึ้น`),
      h("div", { class: "btnrow" }, ibtn("skin", "ใส่ภาพ PNG", () => this.importPNG()))));
  }
  fileView(body) {
    const st = M.stats(this.m);
    body.append(section("โมเดลนี้",
      row("ชื่อ", h("input", { class: "field", type: "text", value: this.m.name, maxlength: 40, "aria-label": "ชื่อโมเดล", onchange: (e) => { this.m.name = e.target.value.trim().slice(0, 40) || this.m.name; this.renderTop(); this.save(); } })),
      row("ขนาดในเกม", seg([{ id: PLAYER_SCALE, label: "เท่าผู้เล่น" }, { id: ENTITY_SCALE, label: "1:1" }], this.m.scale, (v) => this.commit((m) => { m.scale = v; }), "ขนาดในเกม")),
      h("p", { class: "hint" }, `${st.bones} กระดูก · ${st.cubes} ชิ้น · เท็กซ์เจอร์ ${this.m.texW}x${this.m.texH} หน่วย`),
      st.cubes > 600 ? h("p", { class: "hint warnline" }, "ชิ้นเยอะมาก อาจหนักบนมือถือในเกม") : null,
      h("div", { class: "btnrow" }, ibtn("export", "บันทึก .geo.json + .png", () => this.exportFiles())),
      h("p", { class: "hint" }, "ใช้โมเดลนี้ในสตูดิโออนิเมชั่น: เพิ่มตัวแสดงหรือถืออาวุธ แล้วเลือก \"โมเดลของฉัน\"")));
  }
}
