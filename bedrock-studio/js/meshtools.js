// Mesh editing inside the Model Studio: pick points or faces, pull them with soft falloff, sculpt with brushes,
// bend / twist / taper the whole piece, split faces finer, push faces out. Works on the selected mesh bone.
// The studio owns undo and saving; this edits studio.m in place and redraws only the edited mesh while dragging.
import * as THREE from "./three.module.js";
import { h, toast } from "./util.js";
import { icon } from "./icons.js";
import * as M from "./modeldoc.js";
import * as ME from "./mesh.js";
import { polyGeometry } from "./rig.js";
import { section, row, seg } from "./panel.js";

const D2R = Math.PI / 180;
const BRUSHES = [{ id: "grab", label: "ดึง" }, { id: "smooth", label: "เกลี่ย" }, { id: "inflate", label: "พอง" }, { id: "deflate", label: "ยุบ" }, { id: "flatten", label: "ปาด" }];
const AXES = [{ id: 0, label: "X" }, { id: 1, label: "Y" }, { id: 2, label: "Z" }];

function slider(label, value, min, max, step, onInput, onDone, unit = "") {
  const out = h("span", { class: "sval" }, `${value}${unit}`);
  const el = h("input", { class: "slide", type: "range", min, max, step, value, "aria-label": label });
  el.addEventListener("input", () => { out.textContent = `${el.value}${unit}`; onInput(parseFloat(el.value)); });
  el.addEventListener("change", () => onDone(parseFloat(el.value), el, out));
  return row(label, h("div", { class: "numfield" }, el, out));
}

export class MeshTools {
  constructor(st) {
    this.st = st;
    this.mode = "obj";          // obj | vert | sculpt
    this.bone = null;
    this.sel = new Set();
    this.soft = 0;              // soft-pull radius, model units
    this.sym = false;
    this.brush = "grab"; this.bsize = 70; this.bstr = 0.5;
    this.axis = -1; this.toward = -1;
    this.ov = null; this.xf = null; this.stroke = null; this.dz = null;
  }

  // ------------------------------------------------------------------ state
  get m() { return this.st.m; }
  boneDef() { return this.bone ? M.boneOf(this.m, this.bone) : null; }
  mesh() { const b = this.boneDef(); return b && b.mesh; }
  obj() { const r = this.st.vp && this.st.vp.rig; return r && r.polyMeshes ? r.polyMeshes[this.bone] : null; }
  editing() { return !!(this.mesh() && this.mode !== "obj"); }
  // called whenever the studio's selection may have changed
  sync() {
    const s = this.st.sel;
    const b = s && !s.cube && M.hasMesh(this.m, s.bone) ? s.bone : null;
    if (b !== this.bone) { this.bone = b; this.sel.clear(); if (!b) this.mode = "obj"; }
    if (this.mesh()) for (const i of [...this.sel]) if (i >= this.mesh().v.length) this.sel.delete(i);
    this.st.vp.meshHooks = this.editing() ? this.hooks() : null;
    this.st.vp.hideGizmo = this.editing() && this.mode === "sculpt";
    this.overlay();
  }
  setMode(mode) {
    this.mode = mode;
    // each hint once per session: the panel keeps a short version
    this.told = this.told || new Set();
    if (!this.told.has(mode) && mode !== "obj") { this.told.add(mode); toast(mode === "vert" ? "แตะจุดหรือหน้าเพื่อเลือก ลากจุดเพื่อดึง" : "ลากนิ้วบนผิวเพื่อปั้น ลากที่ว่างเพื่อหมุนมุมมอง"); }
    this.sync(); this.st.renderPanel(); this.st.vp.dirty = true;
  }
  active() { return this.sel.size ? this.sel : new Set(this.mesh().v.keys()); }

  // ------------------------------------------------------------------ drawing
  // redraw just this mesh (fast path while dragging); the full rebuild happens when the drag ends
  live() {
    const o = this.obj(), me = this.mesh();
    if (!o || !me) return;
    o.geometry.dispose();
    o.geometry = polyGeometry(ME.polyJSON(me, this.m.texW, this.m.texH), this.m.texW, this.m.texH);
    this.overlay(true);
    this.st.vp.dirty = true;
  }
  overlay(positionsOnly = false) {
    const o = this.obj(), me = this.mesh();
    const show = o && me && this.mode !== "obj";
    if (this.ov && (!show || this.ov.host !== o || !positionsOnly || this.ov.nf !== me.f.length || this.ov.nv !== me.v.length)) {
      for (const x of [this.ov.pts, this.ov.wire]) { if (x) { x.parent && x.parent.remove(x); x.geometry.dispose(); } }
      this.ov = null;
    }
    if (!show) { if (this.st.vp) this.st.vp.dirty = true; return; }
    const pos = new Float32Array(me.v.length * 3);
    me.v.forEach((p, i) => { pos[i * 3] = -p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2]; });
    if (!this.ov) {
      const E = [...ME.edgesOf(me).values()];
      const wg = new THREE.BufferGeometry();
      const idx = []; for (const e of E) idx.push(e.a, e.b);
      wg.setAttribute("position", new THREE.BufferAttribute(pos.slice(), 3)); wg.setIndex(idx);
      const wire = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x38d1c0, transparent: true, opacity: this.mode === "sculpt" ? 0.18 : 0.55, depthFunc: THREE.LessEqualDepth }));
      wire.renderOrder = 3;
      o.add(wire);
      let pts = null;
      if (this.mode === "vert") {
        const pg = new THREE.BufferGeometry();
        pg.setAttribute("position", new THREE.BufferAttribute(pos.slice(), 3));
        pg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(me.v.length * 3), 3));
        pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 6 * Math.min(2, this.st.vp.renderer.getPixelRatio()), sizeAttenuation: false, vertexColors: true, depthFunc: THREE.LessEqualDepth }));
        pts.renderOrder = 4;
        o.add(pts);
      }
      this.ov = { host: o, wire, pts, nf: me.f.length, nv: me.v.length };
    } else {
      this.ov.wire.geometry.attributes.position.array.set(pos); this.ov.wire.geometry.attributes.position.needsUpdate = true;
      if (this.ov.pts) { this.ov.pts.geometry.attributes.position.array.set(pos); this.ov.pts.geometry.attributes.position.needsUpdate = true; }
    }
    if (this.ov.pts) this.colorPoints();
    this.st.vp.dirty = true;
  }
  colorPoints() {
    const me = this.mesh(), c = this.ov.pts.geometry.attributes.color;
    const W = this.sel.size ? this.weights(me.v) : null;
    for (let i = 0; i < me.v.length; i++) {
      const w = W ? W[i] : 0;
      // white -> amber by how much the point will follow
      c.setXYZ(i, 0.86 + (0.95 - 0.86) * w, 0.88 + (0.62 - 0.88) * w, 0.92 + (0.2 - 0.92) * w);
    }
    c.needsUpdate = true;
  }
  // selection weights with soft falloff; with symmetry the mirrored side follows too (S = -1 there: x flips)
  weighted(V, sel = this.sel) {
    const W1 = ME.softWeights(V, sel, this.soft);
    if (!this.sym) return { W: W1, S: null };
    const mm = this.mirror(V);
    const msel = new Set([...sel].map((i) => mm[i]).filter((j) => j >= 0 && !sel.has(j)));
    const W2 = ME.softWeights(V, msel, this.soft), W = new Float32Array(V.length), S = new Int8Array(V.length);
    for (let i = 0; i < V.length; i++) { if (W2[i] > W1[i]) { W[i] = W2[i]; S[i] = -1; } else { W[i] = W1[i]; S[i] = 1; } }
    return { W, S };
  }
  weights(V, sel = this.sel) { return this.weighted(V, sel).W; }
  mirror(V) {
    const key = V.length + ":" + this.bone;
    if (!this.mm || this.mm.key !== key) this.mm = { key, map: ME.mirrorMap(V, 0) };
    return this.mm.map;
  }

  // ------------------------------------------------------------------ screen helpers
  toWorld(p) { const o = this.obj(); o.updateWorldMatrix(true, false); return new THREE.Vector3(-p[0], p[1], p[2]).applyMatrix4(o.matrixWorld); }
  toModel(w) { const o = this.obj(); o.updateWorldMatrix(true, false); const v = o.worldToLocal(w.clone()); return [-v.x, v.y, v.z]; }
  screen(w) { const vp = this.st.vp, q = w.clone().project(vp.camera); return [(q.x + 1) / 2 * vp.size.w, (1 - q.y) / 2 * vp.size.h, q.z]; }
  hitMesh(x, y) { const o = this.obj(); if (!o) return null; return this.st.vp.ray(x, y).intersectObject(o, false)[0] || null; }
  // nearest visible point within 22 px
  pickVertex(x, y) {
    const me = this.mesh(), vp = this.st.vp;
    vp.applyCamera();
    const cand = [];
    me.v.forEach((p, i) => { const w = this.toWorld(p), s = this.screen(w); const d = Math.hypot(s[0] - x, s[1] - y); if (d < 22 && s[2] < 1) cand.push({ i, d, w }); });
    cand.sort((a, b) => a.d - b.d);
    const o = this.obj(), cam = vp.camera.position;
    for (const c of cand.slice(0, 12)) {
      const dir = c.w.clone().sub(cam), dist = dir.length();
      const hit = new THREE.Raycaster(cam.clone(), dir.normalize(), 0, dist + 1).intersectObject(o, false)[0];
      if (!hit || hit.distance > dist - 0.004) return c.i;
    }
    return -1;
  }
  // model units covered by `px` screen pixels at a world point
  unitsAt(w, px) {
    const vp = this.st.vp;
    const worldPerPx = (2 * vp.camera.position.distanceTo(w) * Math.tan((vp.camera.fov * D2R) / 2)) / vp.size.h;
    const right = new THREE.Vector3().setFromMatrixColumn(vp.camera.matrixWorld, 0);
    const a = this.toModel(w), b = this.toModel(w.clone().addScaledVector(right, worldPerPx * px));
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }

  // ------------------------------------------------------------------ viewport hooks
  hooks() {
    return {
      down: (x, y) => this.down(x, y),
      move: (x, y) => this.dragTo(x, y),
      up: () => this.up(),
      tap: (x, y) => this.tap(x, y),
    };
  }
  tap(x, y) {
    if (this.mode === "sculpt") return !!this.hitMesh(x, y);
    const vi = this.pickVertex(x, y), multi = this.st.multi;
    if (vi >= 0) {
      if (multi) { if (this.sel.has(vi)) this.sel.delete(vi); else this.sel.add(vi); } else { this.sel.clear(); this.sel.add(vi); }
    } else {
      const hit = this.hitMesh(x, y);
      if (hit) {
        const q = this.mesh().f[Math.floor(hit.faceIndex / 2)];
        if (!multi) this.sel.clear();
        for (const i of q) this.sel.add(i);
      } else {
        const other = this.st.vp.ray(x, y).intersectObjects(this.st.vp.allPickables(), false)[0];
        if (other) return false;
        this.sel.clear();
      }
    }
    this.overlay(); this.st.renderPanel();
    return true;
  }
  down(x, y) {
    if (this.mode === "vert") {
      if (this.st.tool !== "move") return false;
      const vi = this.pickVertex(x, y);
      if (vi < 0) return false;
      if (!this.sel.has(vi)) { if (!this.st.multi) this.sel.clear(); this.sel.add(vi); this.overlay(); }
      return "move";
    }
    if (this.mode === "sculpt") {
      const hit = this.hitMesh(x, y);
      if (!hit) return false;
      this.beginStroke(hit, x, y);
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ move / rotate / stretch on the selection
  beginXform() {
    const me = this.mesh();
    if (!me) return;
    const sel = this.active(), base = me.v.map((p) => [...p]);
    const ws = this.sel.size ? this.weighted(base) : { W: new Float32Array(base.length).fill(1), S: null };
    const B = ME.bounds(base, [...sel]);
    this.xf = { base, W: ws.W, S: ws.S, sel, ctr: B.ctr, lo: B.lo, hi: B.hi, ang: [0, 0, 0] };
  }
  // a vertex on the mirrored side follows with x flipped
  side(i) { return this.xf.S ? this.xf.S[i] || 1 : 1; }
  moveBy(d) {
    const x = this.xf, me = this.mesh();
    if (!x || !me) return;
    me.v = x.base.map((p, i) => { const w = x.W[i]; if (!w) return [...p]; const sx = this.side(i); return [p[0] + d[0] * w * sx, p[1] + d[1] * w, p[2] + d[2] * w]; });
    this.live();
  }
  rotateBy(axis, deg) {
    const x = this.xf, me = this.mesh();
    if (!x || !me) return;
    x.ang[axis] += deg;
    me.v = x.base.map((p, i) => {
      const w = x.W[i]; if (!w) return [...p];
      // same turning as a cube's rotation channel; the mirrored side turns the mirrored way
      const sd = this.side(i), r = [0, 0, 0];
      r[axis] = x.ang[axis] * w * (axis === 0 ? 1 : sd);
      return ME.rotatePoint(p, sd < 0 ? [-x.ctr[0], x.ctr[1], x.ctr[2]] : x.ctr, r);
    });
    this.live();
  }
  scaleBox() {
    const me = this.mesh(); if (!me) return null;
    const B = ME.bounds(me.v, [...this.active()]);
    return { o: B.lo, s: B.size.map((v) => Math.max(0.05, v)) };
  }
  stretchBy(axis, sign, units) {
    const x = this.xf, me = this.mesh();
    if (!x || !me) return;
    const size = x.hi[axis] - x.lo[axis];
    if (size < 1e-3) { const d = [0, 0, 0]; d[axis] = sign * units; this.moveBy(d); return; }
    const anchor = sign > 0 ? x.lo[axis] : x.hi[axis], f = Math.max(0.02, (size + units) / size);
    me.v = x.base.map((p, i) => {
      const w = x.W[i]; if (!w) return [...p];
      const q = [...p], an = axis === 0 && this.side(i) < 0 ? -anchor : anchor;
      q[axis] = an + (p[axis] - an) * (1 + (f - 1) * w);
      return q;
    });
    this.live();
  }
  endXform() { this.xf = null; }

  // ------------------------------------------------------------------ sculpt
  beginStroke(hit, x, y) {
    this.st.liveKey = null; this.st.pushUndo();
    const me = this.mesh(), vp = this.st.vp;
    const n = new THREE.Vector3(); vp.camera.getWorldDirection(n);
    const R = this.unitsAt(hit.point, this.bsize / 2);
    this.stroke = { R, lx: x, ly: y, N: ME.neighbours(me), plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, hit.point), hit0: hit.point.clone(), base: me.v.map((p) => [...p]) };
    if (this.brush === "grab") {
      const at = this.toModel(hit.point);
      let W = ME.brushWeights(me.v, at, R);
      if (this.sym) { const W2 = ME.brushWeights(me.v, [-at[0], at[1], at[2]], R); this.stroke.W2 = W2; }
      this.stroke.W = W;
    } else this.dab(hit);
  }
  dab(hit) {
    const me = this.mesh(), S = this.stroke;
    const at = this.toModel(hit.point), k = this.bstr;
    const pts = this.sym ? [at, [-at[0], at[1], at[2]]] : [at];
    for (const c of pts) {
      const W = ME.brushWeights(me.v, c, S.R);
      if (this.brush === "smooth") me.v = ME.relax(me.v, S.N, W, Math.min(1, 0.35 + k * 0.6), 1);
      else if (this.brush === "inflate" || this.brush === "deflate") {
        const N = ME.vertexNormals(me), s = (this.brush === "inflate" ? 1 : -1) * S.R * 0.06 * k;
        me.v = me.v.map((p, i) => (W[i] ? [p[0] + N[i][0] * s * W[i], p[1] + N[i][1] * s * W[i], p[2] + N[i][2] * s * W[i]] : p));
      } else if (this.brush === "flatten") {
        // pull the points under the brush onto their average plane
        let ctr = [0, 0, 0], nn = [0, 0, 0], sw = 0;
        const N = ME.vertexNormals(me);
        me.v.forEach((p, i) => { if (W[i]) { ctr = ME.vec.add(ctr, ME.vec.mul(p, W[i])); nn = ME.vec.add(nn, ME.vec.mul(N[i], W[i])); sw += W[i]; } });
        if (sw > 0) {
          ctr = ME.vec.mul(ctr, 1 / sw); nn = ME.vec.norm(nn);
          me.v = me.v.map((p, i) => { if (!W[i]) return p; const d = ME.vec.dot(ME.vec.sub(p, ctr), nn); return ME.vec.sub(p, ME.vec.mul(nn, d * W[i] * Math.min(1, 0.3 + k * 0.7))); });
        }
      }
    }
    this.live();
  }
  dragTo(x, y) {
    const S = this.stroke;
    if (!S) return;
    if (this.brush === "grab") {
      const p = this.st.vp.ray(x, y).ray.intersectPlane(S.plane, new THREE.Vector3());
      if (!p) return;
      const a = this.toModel(S.hit0), b = this.toModel(p), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], k = 0.4 + this.bstr * 0.6;
      const me = this.mesh();
      me.v = S.base.map((q, i) => {
        let r = q;
        if (S.W[i]) r = [r[0] + d[0] * S.W[i] * k, r[1] + d[1] * S.W[i] * k, r[2] + d[2] * S.W[i] * k];
        if (S.W2 && S.W2[i]) r = [r[0] - d[0] * S.W2[i] * k, r[1] + d[1] * S.W2[i] * k, r[2] + d[2] * S.W2[i] * k];
        return r;
      });
      this.live();
      return;
    }
    if (Math.hypot(x - S.lx, y - S.ly) < 5) return;
    S.lx = x; S.ly = y;
    const hit = this.hitMesh(x, y);
    if (hit) this.dab(hit);
  }
  up() {
    if (!this.stroke) return;
    this.stroke = null;
    this.st.rebuild(); this.st.save(); this.st.renderTop();
  }

  // ------------------------------------------------------------------ whole-piece edits
  commitEdit(fn, note) {
    const me = this.mesh(); if (!me) return;
    this.st.liveKey = null; this.st.pushUndo();
    const r = fn(me);
    if (r) { const b = this.boneDef(); b.mesh = { ...r, region: me.region, tint: me.tint, smooth: me.smooth }; }
    this.mm = null;
    this.st.rebuild(); this.st.renderPanel(); this.st.renderTop(); this.st.save();
    const st = ME.meshStats(this.mesh());
    if (st.faces > ME.MESH_WARN) toast(`${st.faces} หน้า เริ่มหนักแล้ว มือถือในเกมอาจกระตุก`, "warn", 4500);
    else if (note) toast(note);
  }
  subdivide(smooth) {
    this.commitEdit((me) => { const out = ME.subdivide(me, smooth); this.sel.clear(); return out; });
  }
  relaxAll() {
    this.commitEdit((me) => { const W = this.sel.size ? this.weights(me.v) : null; return { ...me, v: ME.relax(me.v, ME.neighbours(me), W, 0.5, 2) }; });
  }
  extrude() {
    const me = this.mesh(); if (!me) return;
    const faces = ME.facesOf(me, this.sel);
    if (!faces.length) { toast("เลือกหน้าก่อน (แตะที่หน้า หรือเลือกจุดครบทุกมุมของหน้า)", "warn"); return; }
    const sz = ME.bounds(me.v).size, d = Math.max(0.5, Math.round(Math.max(...sz) * 0.15 * 2) / 2);
    this.commitEdit((x) => { const r = ME.extrude(x, faces, d); this.sel = new Set(r.moved); return r.mesh; }, "ดันหน้าออกแล้ว ลากปุ่มเลื่อนเพื่อปรับระยะ");
    this.st.setTool("move");
  }
  deleteFaces() {
    const me = this.mesh(); if (!me) return;
    const faces = ME.facesOf(me, this.sel);
    if (!faces.length) { toast("เลือกหน้าที่จะลบก่อน", "warn"); return; }
    if (faces.length >= me.f.length) { toast("ลบทุกหน้าไม่ได้ ใช้ปุ่มลบชิ้นแทน", "warn"); return; }
    this.commitEdit((x) => { this.sel.clear(); return ME.deleteFaces(x, faces); });
  }
  selectAll() { this.sel = new Set(this.mesh().v.keys()); this.overlay(); this.st.renderPanel(); }
  selectNone() { this.sel.clear(); this.overlay(); this.st.renderPanel(); }
  grow() { const N = ME.neighbours(this.mesh()); for (const i of [...this.sel]) for (const j of N[i]) this.sel.add(j); this.overlay(); this.st.renderPanel(); }
  setSmooth(on) { this.commitEdit((me) => { me.smooth = on; return null; }); }
  setTint(hex) {
    const me = this.mesh(); if (!me) return;
    this.st.liveKey = null; this.st.pushUndo();
    me.tint = hex;
    this.st.repaintRegion(me.region, hex);
  }

  // rebuild a made shape from its recipe with one value changed (keeps colour, place and where it was moved to)
  reshape(key, value) {
    const st = this.st, name = this.bone, b = M.boneOf(st.m, name);
    if (!b || !b.mesh || !b.mesh.prim) return;
    st.commit((m) => {
      const B = M.boneOf(m, name), old = B.mesh, pr = { ...old.prim, p: { ...old.prim.p, [key]: value } };
      const d = B.pivot.map((x, i) => x - (pr.pivot0 || pr.at)[i]);
      const nm = ME.primMesh(pr.id, pr.p, pr.at.map((x, i) => x + d[i]));
      nm.tint = old.tint; nm.prim = pr;
      const same = old.region && old.region[2] === nm.region[2] && old.region[3] === nm.region[3];
      if (same) nm.region = [...old.region];
      B.mesh = nm;
      if (!same) M.placeRegion(m, name);
    });
    this.sel.clear();
    st.renderPanel();
  }
  // bend / twist / taper: drag a slider to see it, let go to keep it
  deformLive(kind, amount) {
    const me = this.mesh(); if (!me) return;
    if (!this.dz || this.dz.kind !== kind) { this.st.liveKey = null; this.st.pushUndo(); this.dz = { kind, base: me.v.map((p) => [...p]), W: this.sel.size ? this.weights(me.v) : null }; }
    const B = ME.bounds(this.dz.base), axis = this.axis >= 0 ? this.axis : B.size.indexOf(Math.max(...B.size));
    const others = [0, 1, 2].filter((k) => k !== axis);
    const toward = this.toward >= 0 && this.toward !== axis ? this.toward : others.includes(2) ? 2 : others[1];
    me.v = ME.deform(this.dz.base, { kind, axis, toward, amount: kind === "taper" ? amount - 1 : amount, weights: this.dz.W });
    this.live();
  }
  deformDone() { this.dz = null; this.st.rebuild(); this.st.save(); this.st.renderPanel(); }

  // ------------------------------------------------------------------ panel
  panel() {
    const me = this.mesh();
    if (!me) return null;
    const st = ME.meshStats(me);
    const chip = (label, fn, ic = null, dis = false) => { const b = h("button", { class: "chip", onclick: fn }, ic ? h("span", { class: "plus", html: icon(ic) }) : null, label); b.disabled = dis; return b; };
    const body = [
      row("โหมด", seg([{ id: "obj", label: "ทั้งชิ้น" }, { id: "vert", label: "แก้จุด" }, { id: "sculpt", label: "ปั้น" }], this.mode, (v) => this.setMode(v), "โหมดแก้เมช")),
    ];
    if (this.mode === "vert") {
      body.push(h("p", { class: "hint" }, this.sel.size ? `เลือก ${this.sel.size} จุด · ใช้ปุ่มเลื่อน หมุน ยืด ทางซ้าย` : "แตะจุดหรือหน้า ไม่เลือกเลย = ทั้งชิ้น"),
        h("div", { class: "partadd" }, chip("ทั้งหมด", () => this.selectAll()), chip("ไม่เลือก", () => this.selectNone()), chip("ขยายวง", () => this.grow(), null, !this.sel.size),
          chip("ดันหน้าออก", () => this.extrude(), "plus"), chip("ลบหน้า", () => this.deleteFaces(), "trash")),
        slider("ดึงรอบๆ ตาม", this.soft, 0, 16, 0.5, (v) => { this.soft = v; this.overlay(); }, (v) => { this.soft = v; this.overlay(); }, " หน่วย"),
        row("สมมาตรซ้ายขวา", seg([{ id: false, label: "ปิด" }, { id: true, label: "เปิด" }], this.sym, (v) => { this.sym = v; this.overlay(); this.st.renderPanel(); }, "สมมาตร")));
    }
    if (this.mode === "sculpt") {
      body.push(row("แปรง", seg(BRUSHES, this.brush, (v) => { this.brush = v; this.st.renderPanel(); }, "แปรงปั้น")),
        slider("ขนาดแปรง", this.bsize, 20, 240, 5, (v) => { this.bsize = v; }, (v) => { this.bsize = v; }, " px"),
        slider("แรง", this.bstr, 0.05, 1, 0.05, (v) => { this.bstr = v; }, (v) => { this.bstr = v; }),
        row("สมมาตรซ้ายขวา", seg([{ id: false, label: "ปิด" }, { id: true, label: "เปิด" }], this.sym, (v) => { this.sym = v; this.st.renderPanel(); }, "สมมาตร")));
    }
    // bend / twist / taper
    const dial = (label, kind, min, max, step, zero, unit) => slider(label, zero, min, max, step, (v) => this.deformLive(kind, v), (v, el, out) => { this.deformDone(); el.value = zero; out.textContent = `${zero}${unit}`; }, unit);
    const ax = [{ id: -1, label: "อัตโนมัติ" }, ...AXES];
    if (me.prim && ME.MESH_PRIMS.some((P) => P.id === me.prim.id)) {
      // change the recipe of a made shape: thickness, radius, ribs... rebuilt on release
      const lims = { segs: [1, 24, 1], sides: [4, 64, 1], rings: [1, 48, 1], tip: [0.02, 1, 0.02], bend: [-180, 180, 1], rise: [-32, 32, 0.25], ribs: [3, 48, 1], curve: [0.4, 4, 0.05], sag: [0, 4, 0.05], scallop: [0, 1, 0.02], thick: [0.02, 4, 0.02], tube: [0.1, 16, 0.05], turns: [0.25, 12, 0.25], waves: [0, 8, 0.25], amp: [0, 16, 0.25], twist: [-720, 720, 5] };
      body.push(h("div", { class: "subhead" }, "ปรับรูปทรง"));
      for (const [k, v] of Object.entries(me.prim.p)) {
        const [lo, hi, stp] = lims[k] || [0.25, 64, 0.25];
        body.push(slider(ME.MESH_PRIM_LABEL[k] || k, v, lo, hi, stp, () => {}, (x) => this.reshape(k, x)));
      }
      body.push(h("p", { class: "hint" }, "ปล่อยนิ้วแล้วรูปทรงจะสร้างใหม่ตามค่า การดึงจุดหรือปั้นที่ทำไว้กับชิ้นนี้จะหายไป"));
    }
    body.push(h("div", { class: "subhead" }, this.sel.size ? "ดัดส่วนที่เลือก" : "ดัดทั้งชิ้น"),
      row("ตามแกน", seg(ax, this.axis, (v) => { this.axis = v; this.st.renderPanel(); }, "แกนดัด")),
      row("งอไปทาง", seg(ax, this.toward, (v) => { this.toward = v; this.st.renderPanel(); }, "ทิศงอ")),
      dial("งอ", "bend", -180, 180, 1, 0, "°"), dial("บิด", "twist", -360, 360, 1, 0, "°"), dial("เรียวปลาย", "taper", 0, 2, 0.02, 1, "x"),
      h("p", { class: "hint" }, "ลากดูผลได้เลย ปล่อยนิ้วแล้วจะใช้จริง โคนด้านล่างของแกนอยู่กับที่"));
    body.push(h("div", { class: "subhead" }, "ความละเอียดผิว"),
      h("div", { class: "partadd" }, chip("แบ่งให้มน", () => this.subdivide(true)), chip("แบ่งละเอียด", () => this.subdivide(false)), chip("เกลี่ยเรียบ", () => this.relaxAll())),
      row("แสงบนผิว", seg([{ id: true, label: "เรียบ" }, { id: false, label: "เหลี่ยม" }], me.smooth !== false, (v) => this.setSmooth(v), "แสงบนผิว")),
      row("สีพื้น", h("input", { type: "color", class: "meshcolor", value: me.tint || "#9aa3b2", "aria-label": "สีพื้นของเมช", onchange: (e) => this.setTint(e.target.value) })),
      h("p", { class: `hint ${st.faces > ME.MESH_WARN ? "warn" : ""}` }, `${st.verts} จุด · ${st.faces} หน้า · ส่งออกเป็น poly_mesh ของ Bedrock (สี่เหลี่ยมล้วน)`));
    return section("ผิวเรียบ (เมช)", ...body);
  }
}
