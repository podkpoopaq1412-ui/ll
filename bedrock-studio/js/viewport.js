// 3D view: the player rig, rotation rings, onion skin, particle preview, the cutscene camera and its path.
// Scene space = Minecraft world space with the player's feet at the origin, facing +Z (yaw 0). 1 unit = 1 block.
import * as THREE from "./three.module.js";
import { Rig } from "./rig.js";
import { RotateGizmo } from "./gizmo.js";
import { ParticlePreview } from "./particles.js";
import { chainEnds } from "./ik.js";
import { MoveGizmo, axisDrag } from "./movegizmo.js";

const D2R = Math.PI / 180;
export const camForward = (yaw, pitch) => new THREE.Vector3(-Math.sin(yaw * D2R) * Math.cos(pitch * D2R), -Math.sin(pitch * D2R), Math.cos(yaw * D2R) * Math.cos(pitch * D2R));

function setTexture(tex, canvas) {
  if (tex.image && tex.image.width && (tex.image.width !== canvas.width || tex.image.height !== canvas.height)) tex.dispose();
  tex.image = canvas;
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
}
export function makeTexture(canvas) { const t = new THREE.CanvasTexture(canvas); setTexture(t, canvas); return t; }

export class Viewport {
  constructor(host, hooks) {
    this.host = host;
    this.hooks = hooks;                      // onPick(bone), onRotateStart/onRotate/onRotateEnd, onIKStart(chain)/onIK(chain, target)/onIKEnd(), onCineEdit()
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.domElement.className = "gl";
    host.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x15181e);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);
    this.orbit = { target: new THREE.Vector3(0, 1, 0), dist: 4.2, yaw: 25, pitch: 12 };
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x565d6b, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 0.45); sun.position.set(3, 6, 4); this.scene.add(sun);
    this.buildFloor();

    // one rig per actor; this.rig is the actor being edited (gizmos, IK, onion skin all follow it)
    this.rigs = new Map();
    this.rig = new Rig({ texture: null });
    this.rig.bones = {}; this.rig.pickables = [];
    this.ghostMats = [0x3f8cff, 0xff8a2a].map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).convertSRGBToLinear(), transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    this.ghosts = this.ghostMats.map((m) => { const g = new Rig({ texture: null, ghost: m }); g.group.visible = false; this.scene.add(g.group); return g; });
    this.ikOn = false; this.ikChains = []; this.ikHandles = [];
    this.ikMat = new THREE.MeshBasicMaterial({ color: 0xf2b84b, depthTest: false, transparent: true, opacity: 0.95 });
    this.ikMatHot = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false });
    this.ikGeo = new THREE.SphereGeometry(1, 16, 12);
    this.ikRingGeo = new THREE.RingGeometry(1.35, 1.75, 28);

    this.gizmo = new RotateGizmo(this.scene);
    this.mover = new MoveGizmo(this.scene);
    this.fxMover = new MoveGizmo(this.scene);
    this.itemMover = new MoveGizmo(this.scene); this.itemRot = new RotateGizmo(this.scene);   // held weapon handles (itemGizmo hook)
    this.itemRot.group.visible = false;   // arrows around the selected effect (set by the app: fxGizmo)
    this.tool = "rotate";                    // "rotate" | "move"
    this.particles = new ParticlePreview(this.scene);
    this.buildCamGizmo();

    this.mode = "edit";                      // "edit" | "cine"
    this.cine = null;                        // { p, yaw, pitch, fov } current cutscene camera when in cine mode
    this.cineFree = false;                   // user is framing a new shot by hand
    this.selected = null;
    this.rayc = new THREE.Raycaster();
    this.pointers = new Map();
    this.drag = null;
    this.dirty = true;
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    const loop = () => { this.raf = requestAnimationFrame(loop); if (this.dirty) { this.dirty = false; this.draw(); } };
    loop();
  }

  buildFloor() {
    const g = new THREE.Group();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1b1f27).convertSRGBToLinear() }));
    plane.rotation.x = -Math.PI / 2; plane.position.y = -0.001;
    g.add(plane);
    const grid = new THREE.GridHelper(40, 40, new THREE.Color(0x3a4352).convertSRGBToLinear(), new THREE.Color(0x2b323d).convertSRGBToLinear());
    grid.material.transparent = true; grid.material.opacity = 0.9;
    g.add(grid);
    // arrow on the floor: the way the player faces
    const s = new THREE.Shape();
    s.moveTo(-0.12, 0.45); s.lineTo(0.12, 0.45); s.lineTo(0.12, 0.85); s.lineTo(0.28, 0.85); s.lineTo(0, 1.15); s.lineTo(-0.28, 0.85); s.lineTo(-0.12, 0.85);
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0x38d1c0, transparent: true, opacity: 0.55 }));
    arrow.rotation.x = Math.PI / 2; arrow.position.y = 0.002;
    g.add(arrow);
    this.scene.add(g);
  }

  buildCamGizmo() {
    // small frustum for the cutscene camera + a line for its path
    const m = new THREE.LineBasicMaterial({ color: 0xa98bff });
    const pts = [[0, 0, 0], [-0.25, 0.16, 0.45], [0, 0, 0], [0.25, 0.16, 0.45], [0, 0, 0], [-0.25, -0.16, 0.45], [0, 0, 0], [0.25, -0.16, 0.45],
      [-0.25, 0.16, 0.45], [0.25, 0.16, 0.45], [0.25, 0.16, 0.45], [0.25, -0.16, 0.45], [0.25, -0.16, 0.45], [-0.25, -0.16, 0.45], [-0.25, -0.16, 0.45], [-0.25, 0.16, 0.45]];
    const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], p[1], -p[2])));
    this.camIcon = new THREE.LineSegments(g, m);
    this.camIcon.visible = false;
    this.scene.add(this.camIcon);
    this.camPath = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xa98bff, dashSize: 0.15, gapSize: 0.1 }));
    this.camPath.visible = false;
    this.scene.add(this.camPath);
    this.camKeyDots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xa98bff, size: 9, sizeAttenuation: false }));
    this.camKeyDots.visible = false;
    this.scene.add(this.camKeyDots);
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    const w = Math.max(10, r.width), hgt = Math.max(10, r.height);
    this.size = { w, h: hgt };
    this.renderer.setSize(w, hgt, false);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // ------------------------------------------------------------------ content
  // list: [{ id, def, canvas, key, place, items, itemKey }]. Rebuilds a rig only when its key changed.
  setActors(list, activeId) {
    const keep = new Set(list.map((a) => a.id));
    for (const [id, e] of this.rigs) if (!keep.has(id)) { this.scene.remove(e.rig.group); if (e.rig.model) e.rig.disposeModel(); e.tex.dispose(); this.rigs.delete(id); }
    for (const a of list) {
      let e = this.rigs.get(a.id);
      if (!e) {
        const tex = new THREE.CanvasTexture(document.createElement("canvas"));
        e = { tex, rig: new Rig({ texture: tex, actor: a.id }), key: null, itemKey: null };
        this.scene.add(e.rig.group);
        this.rigs.set(a.id, e);
      }
      if (a.canvas && e.tex.image !== a.canvas) setTexture(e.tex, a.canvas);
      if (e.key !== a.key) { e.key = a.key; e.rig.build(a.def); }
      if (e.itemKey !== a.itemKey) { e.itemKey = a.itemKey; e.rig.setItems(a.items); }
      this.placeActor(a.id, a.place);
    }
    this.setActive(activeId, true);
  }
  setActive(id, force = false) {
    const e = this.rigs.get(id) || this.rigs.values().next().value;
    if (!e) return;
    const changed = force || this.rig !== e.rig || this.activeKey !== e.key;
    this.rig = e.rig; this.activeId = e.rig.actor;
    if (changed && this.activeKey !== `${this.activeId}|${e.key}`) {
      this.activeKey = `${this.activeId}|${e.key}`;
      for (const g of this.ghosts) g.build(e.rig.def);
      this.ikChains = e.rig.def.ik || [];
      this.buildIKHandles();
    }
    if (this.selected && !this.rig.bones[this.selected]) this.selected = null;
    for (const x of this.rigs.values()) x.rig.setSelected(x.rig === this.rig ? this.selected : null);
    this.dirty = true;
  }
  placeActor(id, pl) {
    const e = this.rigs.get(id);
    if (!e || !pl) return;
    e.rig.group.position.set(pl.x, pl.y, pl.z);
    e.rig.group.rotation.y = Math.PI - pl.yaw * D2R;
    this.dirty = true;
  }
  placeItems(id, items) { const e = this.rigs.get(id); if (e) for (const it of items) e.rig.placeItem(it); this.dirty = true; }
  allPickables() { const out = []; for (const e of this.rigs.values()) out.push(...e.rig.pickables); return out; }
  buildIKHandles() {
    for (const hd of this.ikHandles) this.scene.remove(hd.obj);
    this.ikHandles = this.ikChains.map((chain) => {
      const obj = new THREE.Group();
      const dot = new THREE.Mesh(this.ikGeo, this.ikMat), ring = new THREE.Mesh(this.ikRingGeo, this.ikMat);
      dot.renderOrder = 30; ring.renderOrder = 30;
      obj.add(dot, ring); obj.visible = false;
      this.scene.add(obj);
      return { chain, obj, dot, ring, p: new THREE.Vector3() };
    });
  }
  setIK(on) { this.ikOn = !!on; this.dirty = true; }
  setGizmoSize(k) { this.gizmo.sizeK = k; this.mover.sizeK = k; this.dirty = true; }
  setTool(t) { this.tool = ["move", "paint", "scale", "place"].includes(t) ? t : "rotate"; this.dirty = true; }
  // ---------------------------------------------------------------- stretch handles (Model Studio)
  // scaleTarget() -> { mesh, cube } for the selected block; six handles sit on its faces
  scaleHandles(editing = true) {
    const T = editing && this.tool === "scale" && this.scaleTarget ? this.scaleTarget() : null;
    if (!this.scaleObjs) {
      this.scaleObjs = [];
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const cols = [0xff5b6b, 0x55e07a, 0x4aa3ff];
      for (let i = 0; i < 6; i++) {
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cols[i >> 1], depthTest: false, transparent: true, opacity: 0.95 }));
        mesh.renderOrder = 25; mesh.visible = false; this.scene.add(mesh); this.scaleObjs.push(mesh);
      }
    }
    if (!T || !T.mesh || this.playing) { for (const o of this.scaleObjs) o.visible = false; return []; }
    const c = T.cube, ctr = [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2];
    const W = (f) => T.mesh.localToWorld(new THREE.Vector3(-f[0], f[1], f[2]));
    T.mesh.updateWorldMatrix(true, false);
    const C = W(ctr), out = [];
    for (let i = 0; i < 6; i++) {
      const axis = i >> 1, sign = i % 2 ? -1 : 1, f = [...ctr];
      f[axis] += sign * (c.s[axis] / 2);
      const p = W(f);
      const unit = [...ctr]; unit[axis] += sign;
      const per = W(unit).distanceTo(C);             // world length of one model unit along this axis
      const dir = W(unit).sub(C).normalize();
      const o = this.scaleObjs[i];
      o.visible = true; o.position.copy(p).addScaledVector(dir, this.camera.position.distanceTo(p) * 0.025);
      o.quaternion.copy(T.mesh.getWorldQuaternion(new THREE.Quaternion()));
      o.scale.setScalar(this.camera.position.distanceTo(p) * 0.022);
      out.push({ axis, sign, p: o.position.clone(), dir, per });
    }
    return out;
  }
  // paint: the texel under a screen point on the edited actor (items excluded; inner or outer skin layer)
  paintHit(x, y) {
    const hits = this.ray(x, y).intersectObjects(this.rig.pickables, false);
    const outer = this.paintLayer === "outer";
    const h = hits.find((x2) => !x2.object.userData.item && !!x2.object.userData.layer === outer) || (outer ? null : null);
    if (!h || !h.uv) return null;
    const uv = h.object.geometry.attributes.uv, q = Math.floor(h.faceIndex / 2) * 4;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = q; i < q + 4; i++) { u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i)); v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i)); }
    return { u: h.uv.x, v: h.uv.y, rect: [u0, 1 - v1, u1, 1 - v0], bone: h.object.userData.bone };
  }
  texCanvas(id) { const e = this.rigs.get(id || this.activeId); return e ? e.tex.image : null; }
  swapTexture(id, canvas) { const e = this.rigs.get(id || this.activeId); if (e) { setTexture(e.tex, canvas); this.dirty = true; } }
  touchTexture(id) { const e = this.rigs.get(id || this.activeId); if (e) { e.tex.needsUpdate = true; this.dirty = true; } }
  setPoses(map) {
    for (const [id, e] of this.rigs) e.rig.applyPose(map[id] || {});
    this.pose = map[this.activeId] || {};
    this.dirty = true;
  }
  setGhosts(poses) {
    this.ghosts.forEach((g, i) => {
      const p = poses && poses[i]; g.group.visible = !!p;
      if (p) { g.applyPose(p); g.group.position.copy(this.rig.group.position); g.group.rotation.copy(this.rig.group.rotation); }
    });
    this.dirty = true;
  }
  setSelected(bone) {
    this.selected = bone && this.rig.bones && this.rig.bones[bone] ? bone : null;
    for (const x of this.rigs.values()) x.rig.setSelected(x.rig === this.rig ? this.selected : null);
    this.dirty = true;
  }
  setParticles(items) { this.particleItems = items; this.dirty = true; }
  setCamTrack(points, keys) {
    if (points && points.length > 1) {
      this.camPath.geometry.dispose();
      this.camPath.geometry = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      this.camPath.computeLineDistances();
    }
    this.camPathPts = points;
    this.camKeyDots.geometry.dispose();
    this.camKeyDots.geometry = new THREE.BufferGeometry().setFromPoints((keys || []).map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    this.dirty = true;
  }
  // cam: { p, yaw, pitch, fov } or null
  setCine(cam, shake = null) { this.cine = cam; this.shake = shake; this.dirty = true; }
  setMode(mode) {
    if (mode === "cine" && this.mode !== "cine") this.editOrbit = { ...this.orbit, target: this.orbit.target.clone() };
    if (mode === "edit" && this.mode === "cine" && this.editOrbit) this.orbit = this.editOrbit;
    this.mode = mode; this.cineFree = false;
    if (mode === "edit") { this.camera.fov = 45; this.camera.updateProjectionMatrix(); }
    this.dirty = true;
  }

  // Pose of whatever the view camera is showing, in the cutscene camera format.
  viewPose() {
    this.applyCamera();
    const w = new THREE.Vector3(); this.camera.getWorldDirection(w);
    return { p: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      yaw: Math.atan2(-w.x, w.z) / D2R, pitch: -Math.asin(Math.max(-1, Math.min(1, w.y))) / D2R, fov: this.camera.fov };
  }

  frameCharacter() {
    let target = new THREE.Vector3(0, 1, 0), dist = 4.2;
    if (this.rig.model) {
      const box = new THREE.Box3().setFromObject(this.rig.model);
      if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3()), h = Math.max(size.x, size.y, size.z, 0.5);
        target = box.getCenter(new THREE.Vector3());
        dist = Math.min(40, Math.max(1.6, h * 2.1));
      }
    }
    this.orbit = { target, dist, yaw: 25, pitch: 12 };
    if (this.mode === "cine") this.cineFree = true;
    this.dirty = true;
  }

  // ------------------------------------------------------------------ camera
  applyCamera() {
    const cam = this.camera;
    if (this.mode === "cine" && this.cine && !this.cineFree) {
      const c = this.cine;
      cam.position.set(c.p[0], c.p[1], c.p[2]);
      const f = camForward(c.yaw, c.pitch);
      cam.up.set(0, 1, 0);
      cam.lookAt(cam.position.clone().add(f));
      if (this.shake) {
        cam.position.add(new THREE.Vector3(this.shake.p[0], this.shake.p[1], this.shake.p[2]));
        cam.rotateZ(this.shake.r[2] * D2R); cam.rotateX(this.shake.r[0] * D2R); cam.rotateY(this.shake.r[1] * D2R);
      }
      if (Math.abs(cam.fov - c.fov) > 1e-3) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
      return;
    }
    const o = this.orbit;
    const dir = new THREE.Vector3(Math.sin(o.yaw * D2R) * Math.cos(o.pitch * D2R), Math.sin(o.pitch * D2R), Math.cos(o.yaw * D2R) * Math.cos(o.pitch * D2R));
    cam.position.copy(o.target).addScaledVector(dir, o.dist);
    cam.up.set(0, 1, 0);
    cam.lookAt(o.target);
  }
  // Start hand-framing from the current cutscene view (so the first drag does not jump).
  takeOverCine() {
    if (!this.cine) return;
    const c = this.cine;
    const f = camForward(c.yaw, c.pitch);
    const d = Math.max(1.5, new THREE.Vector3(c.p[0], c.p[1], c.p[2]).distanceTo(new THREE.Vector3(0, 1, 0)));
    const target = new THREE.Vector3(c.p[0], c.p[1], c.p[2]).addScaledVector(f, d);
    const back = f.clone().negate();
    this.orbit = { target, dist: d, yaw: Math.atan2(back.x, back.z) / D2R, pitch: Math.asin(Math.max(-1, Math.min(1, back.y))) / D2R };
    this.cineFov = c.fov;
    this.cineFree = true;
  }

  draw() {
    this.applyCamera();
    if (this.mode === "cine" && this.cineFree && this.cineFov && Math.abs(this.camera.fov - this.cineFov) > 1e-3) { this.camera.fov = this.cineFov; this.camera.updateProjectionMatrix(); }
    const editing = this.mode === "edit";
    this.camPath.visible = editing && !!(this.camPathPts && this.camPathPts.length > 1);
    this.camKeyDots.visible = editing;
    this.camIcon.visible = editing && !!this.cine;
    if (this.cine && editing) {
      this.camIcon.position.set(this.cine.p[0], this.cine.p[1], this.cine.p[2]);
      this.camIcon.lookAt(this.camIcon.position.clone().add(camForward(this.cine.yaw, this.cine.pitch)));
    }
    const showGizmo = editing && this.selected && this.rig.bones[this.selected] && !this.playing && !this.hideGizmo && !(this.drag && this.drag.kind === "ik");
    this.gizmo.group.visible = !!showGizmo && this.tool === "rotate";
    this.mover.group.visible = !!showGizmo && this.tool === "move";
    const F = showGizmo ? this.frameOf(this.selected) : null;
    if (showGizmo && this.tool === "rotate") this.gizmo.place(F.pos, F.quat, F.rot, this.camera, this.size);
    if (showGizmo && this.tool === "move") this.mover.place(F.pos, F.quat, this.camera, this.size);
    const ig = editing && !this.playing && this.itemGizmo ? this.itemGizmo.get() : null;
    const im = ig && (this.tool === "move" ? "move" : "rotate");   // the tool rail picks arrows or rings, like for bones
    if (ig) ig.mode = im;
    this.itemMover.group.visible = im === "move";
    this.itemRot.group.visible = im === "rotate";
    if (ig && ig.mode === "move") this.itemMover.place(ig.pos, ig.quat, this.camera, this.size);
    if (ig && ig.mode === "rotate") this.itemRot.place(ig.pos, ig.quat, ig.rot, this.camera, this.size);
    const fg = editing && !this.playing && this.fxGizmo ? this.fxGizmo.get() : null;
    this.fxMover.group.visible = !!fg;
    if (fg) this.fxMover.place(fg.pos, fg.quat, this.camera, this.size, fg.reach);
    this.placeIK(editing);
    this.handles = this.scaleHandles(editing);
    this.particles.update(this.particleItems || [], this.size.h, this.camera.fov);
    for (const f of this.beforeDraw || []) { try { f(); } catch (e) { } }
    this.renderer.render(this.scene, this.camera);
  }

  placeIK(editing) {
    const show = editing && this.ikOn && !this.playing && this.tool !== "paint";
    const ends = show ? chainEnds(this.rig, this.ikChains) : [];
    for (const hd of this.ikHandles) {
      const e = ends.find((x) => x.chain === hd.chain);
      hd.obj.visible = !!e;
      if (!e) continue;
      hd.p.copy(e.p);
      hd.obj.position.copy(e.p);
      const k = this.camera.position.distanceTo(e.p) * 0.011;
      hd.obj.scale.setScalar(k);
      hd.obj.quaternion.copy(this.camera.quaternion);
      const hot = (this.drag && this.drag.kind === "ik" && this.drag.chain === hd.chain) || (this.selected && hd.chain.bones.includes(this.selected));
      hd.dot.material = hot ? this.ikMatHot : this.ikMat;
      hd.ring.visible = !!hot;
    }
  }
  // Where gizmos go for a bone: its pivot, its parent's frame, its current rotation (bind + pose).
  // targetFrame (set by the Model Studio) can replace it, e.g. with a single cube's centre and frame.
  frameOf(bone) {
    if (this.targetFrame) { const t = this.targetFrame(); if (t) return t; }
    const rot = (this.pose && this.pose[bone]) ? this.pose[bone].rot : [0, 0, 0], bd = this.rig.bindOf(bone);
    return { pos: this.rig.pivotWorld(bone), quat: this.rig.parentQuat(bone), rot: [rot[0] + bd[0], rot[1] + bd[1], rot[2] + bd[2]], space: this.rig.spaceOf(bone) };
  }

  // ------------------------------------------------------------------ move tool
  beginMove(bone, axis, x, y) {
    this.applyCamera();
    const F0 = this.frameOf(bone);
    const P0 = F0.pos.clone();
    const n = new THREE.Vector3(); this.camera.getWorldDirection(n);
    const d = { kind: "move", bone, axis, P0, sx: x, sy: y, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, P0), space: F0.space };
    d.hit0 = this.ray(x, y).ray.intersectPlane(d.plane, new THREE.Vector3()) || P0.clone();
    if (axis !== "free") {
      this.mover.place(P0, F0.quat, this.camera, this.size);
      d.A = this.mover.axisWorld(axis);
      const pr = (v) => { const q = v.clone().project(this.camera); return [(q.x + 1) / 2 * this.size.w, (1 - q.y) / 2 * this.size.h]; };
      const a = pr(P0), b = pr(P0.clone().add(d.A));
      d.s = [b[0] - a[0], b[1] - a[1]];
      if (Math.hypot(d.s[0], d.s[1]) < 4) d.axis = "free";   // axis points at the camera: move freely instead
    }
    this.drag = d;
    this.mover.highlight(d.axis);
    this.hooks.onMoveStart(bone);
    this.dirty = true;
  }
  moveTo(x, y) {
    const d = this.drag;
    let delta;
    if (d.axis === "free") {
      const h = this.ray(x, y).ray.intersectPlane(d.plane, new THREE.Vector3());
      if (!h) return;
      delta = h.sub(d.hit0);
    } else {
      const L2 = d.s[0] * d.s[0] + d.s[1] * d.s[1];
      delta = d.A.clone().multiplyScalar(((x - d.sx) * d.s[0] + (y - d.sy) * d.s[1]) / L2);
    }
    // world offset -> the bone's position channel (parent frame, model units, Bedrock x sign)
    const par = d.space || this.rig.bones[d.bone].outer.parent;
    const a = par.worldToLocal(d.P0.clone()), b = par.worldToLocal(d.P0.clone().add(delta));
    this.hooks.onMove(d.bone, [-(b.x - a.x), b.y - a.y, b.z - a.z]);
  }

  // the IK handle under a screen point, by distance in pixels
  pickIK(x, y) {
    if (!this.ikOn) return null;
    this.applyCamera();
    let best = null, bd = 26;
    for (const hd of this.ikHandles) {
      if (!hd.obj.visible) continue;
      const v = hd.p.clone().project(this.camera);
      if (v.z > 1) continue;
      const sx = (v.x + 1) / 2 * this.size.w, sy = (1 - v.y) / 2 * this.size.h;
      const d = Math.hypot(sx - x, sy - y);
      if (d < bd) { bd = d; best = hd; }
    }
    return best;
  }

  // ------------------------------------------------------------------ input
  bindInput() {
    const el = this.renderer.domElement;
    el.style.touchAction = "none";
    el.addEventListener("pointerdown", (e) => this.onDown(e));
    el.addEventListener("pointermove", (e) => this.onMove(e));
    el.addEventListener("pointerup", (e) => this.onUp(e));
    el.addEventListener("pointercancel", (e) => this.onUp(e, true));
    el.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  local(e) { const r = this.renderer.domElement.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  ray(x, y) { this.applyCamera(); this.rayc.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, -(y / this.size.h) * 2 + 1), this.camera); return this.rayc; }

  onDown(e) {
    this.renderer.domElement.setPointerCapture(e.pointerId);
    const [x, y] = this.local(e);
    this.pointers.set(e.pointerId, { x, y, sx: x, sy: y, button: e.button, type: e.pointerType });
    if (this.pointers.size === 2) {
      if (this.drag && this.drag.kind === "rotate") { this.gizmo.end(); this.hooks.onRotateEnd(); }
      if (this.drag && this.drag.kind === "ik") this.hooks.onIKEnd();
      if (this.drag && this.drag.kind === "paint") this.hooks.onPaint(null, "end");
      if (this.drag && this.drag.kind === "move") { this.mover.highlight(null); this.hooks.onMoveEnd(); }
      if (this.drag && this.drag.kind === "mesh" && this.meshHooks) this.meshHooks.up();
      if (this.drag && this.drag.kind === "fxmove") { this.fxMover.highlight(null); this.fxGizmo.end(); }
      if (this.drag && (this.drag.kind === "itemmove" || this.drag.kind === "itemrot")) { this.itemMover.highlight(null); this.itemRot.end(); this.itemGizmo.end(); }
      const [a, b] = [...this.pointers.values()];
      this.drag = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      return;
    }
    if (this.pointers.size > 2) return;
    if (!this.playing && this.mode === "edit" && e.button === 0) {
      const hd = this.pickIK(x, y);
      if (hd) {
        const n = new THREE.Vector3(); this.camera.getWorldDirection(n);
        this.drag = { kind: "ik", chain: hd.chain, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, hd.p.clone()), off: null };
        this.hooks.onIKStart(hd.chain);
        this.dirty = true;
        return;
      }
    }
    if (!this.playing && this.mode === "edit" && this.tool === "scale" && e.button === 0 && this.handles && this.handles.length) {
      this.applyCamera();
      let best = null, bd = 26;
      for (const hd of this.handles) {
        const v = hd.p.clone().project(this.camera);
        const d0 = Math.hypot((v.x + 1) / 2 * this.size.w - x, (1 - v.y) / 2 * this.size.h - y);
        if (d0 < bd) { bd = d0; best = hd; }
      }
      if (best) {
        const pr = (v) => { const q = v.clone().project(this.camera); return [(q.x + 1) / 2 * this.size.w, (1 - q.y) / 2 * this.size.h]; };
        const a = pr(best.p), b = pr(best.p.clone().addScaledVector(best.dir, best.per));
        const sdir = [b[0] - a[0], b[1] - a[1]];
        if (Math.hypot(sdir[0], sdir[1]) > 0.5) {
          this.drag = { kind: "scale", h: best, sx: x, sy: y, s: sdir };
          this.hooks.onScaleStart(best.axis, best.sign);
          return;
        }
      }
    }
    // a held weapon's handles: arrows to slide it in the hand, rings to turn it
    if (!this.playing && this.itemGizmo && e.button === 0) {
      if (this.itemMover.group.visible) {
        const ax = this.itemMover.pick(this.ray(x, y));
        if (ax) {
          const fn = axisDrag(this.itemMover, ax, this.itemMover.group.position.clone(), x, y, this.camera, this.size, (px, py) => this.ray(px, py).ray);
          this.drag = { kind: "itemmove", fn }; this.itemMover.highlight(ax); this.itemGizmo.start(); this.dirty = true; return;
        }
      }
      if (this.itemRot.group.visible) {
        const g = this.itemRot.pick(this.ray(x, y));
        if (g) { this.itemRot.begin(g.axis, g.point, x, y, this.camera, this.size); this.drag = { kind: "itemrot", axis: g.axis }; this.itemGizmo.start(); this.dirty = true; return; }
      }
    }
    // the selected effect's arrows come first: they sit around it, bigger than it
    if (!this.playing && this.fxMover.group.visible && this.fxGizmo && e.button === 0) {
      const ax = this.fxMover.pick(this.ray(x, y));
      if (ax) {
        const fn = axisDrag(this.fxMover, ax, this.fxMover.group.position.clone(), x, y, this.camera, this.size, (px, py) => this.ray(px, py).ray);
        this.drag = { kind: "fxmove", fn };
        this.fxMover.highlight(ax); this.fxGizmo.start(); this.dirty = true;
        return;
      }
    }
    if (!this.playing && this.mode === "edit" && this.tool === "paint" && e.button === 0) {
      const hit = this.paintHit(x, y);
      if (hit) { this.drag = { kind: "paint", lx: x, ly: y }; this.hooks.onPaint(hit, "start"); return; }
    }
    if (!this.playing && this.mode === "edit" && this.tool === "move" && e.button === 0) {
      const ax = this.selected && this.rig.bones[this.selected] && !this.hideGizmo ? this.mover.pick(this.ray(x, y)) : null;
      if (ax) { this.beginMove(this.selected, ax, x, y); return; }
      // grab any part and pull it: a tap still just selects it
      const hit = this.meshHooks ? null : this.ray(x, y).intersectObjects(this.allPickables(), false)[0];
      if (hit) { this.drag = { kind: "grab", bone: hit.object.userData.bone, actor: hit.object.userData.actor, cube: hit.object.userData.cube, x, y }; return; }
    }
    if (!this.playing && this.mode === "edit" && this.tool === "rotate" && this.selected && this.rig.bones[this.selected] && !this.hideGizmo && e.button === 0) {
      const g = this.gizmo.pick(this.ray(x, y));
      if (g) {
        this.gizmo.begin(g.axis, g.point, x, y, this.camera, this.size);
        this.drag = { kind: "rotate", axis: g.axis };
        this.hooks.onRotateStart(this.selected, g.axis);
        this.dirty = true;
        return;
      }
    }
    // mesh editing (Model Studio): drag a point, or a sculpt stroke on the surface
    if (!this.playing && this.mode === "edit" && e.button === 0 && this.meshHooks && this.tool !== "paint") {
      const r = this.meshHooks.down(x, y);
      if (r === "move" && this.selected && this.rig.bones[this.selected]) { this.beginMove(this.selected, "free", x, y); return; }
      if (r) { this.drag = { kind: "mesh" }; this.dirty = true; return; }
    }
    this.drag = { kind: e.button === 1 || e.button === 2 ? "pan" : "maybe", x, y };
  }

  onMove(e) {
    const P = this.pointers.get(e.pointerId);
    if (!P) return;
    const [x, y] = this.local(e);
    const dx = x - P.x, dy = y - P.y;
    P.x = x; P.y = y;
    const d = this.drag;
    if (!d) return;
    if (d.kind === "pinch" && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (d.d > 0 && dist > 0) this.zoom(d.d / dist);
      this.pan(mx - d.mx, my - d.my);
      d.d = dist; d.mx = mx; d.my = my;
      return;
    }
    if (d.kind === "grab" && Math.hypot(x - P.sx, y - P.sy) > 6) {
      if (d.bone !== this.selected || d.actor !== this.activeId || (d.cube && d.cube !== this.selCube)) this.hooks.onPick(d.bone, d.actor, d.cube);
      this.beginMove(d.bone, "free", P.sx, P.sy);
    }
    if (this.drag && this.drag.kind === "move") { this.moveTo(x, y); return; }
    if (d.kind === "mesh") { if (this.meshHooks) this.meshHooks.move(x, y); return; }
    if (d.kind === "fxmove") { this.fxGizmo.move(d.fn(x, y)); this.dirty = true; return; }
    if (d.kind === "itemmove") { this.itemGizmo.move(d.fn(x, y)); this.dirty = true; return; }
    if (d.kind === "itemrot") { const deg = this.itemRot.move(x, y); if (deg) this.itemGizmo.turn(d.axis, deg); this.dirty = true; return; }
    if (d.kind === "scale") {
      const L2 = d.s[0] * d.s[0] + d.s[1] * d.s[1];
      this.hooks.onScale(d.h.axis, d.h.sign, ((x - d.sx) * d.s[0] + (y - d.sy) * d.s[1]) / L2);
      return;
    }
    if (d.kind === "paint") {
      const n = Math.max(1, Math.ceil(Math.hypot(x - d.lx, y - d.ly) / 3));
      for (let i = 1; i <= n; i++) { const hit = this.paintHit(d.lx + (x - d.lx) * i / n, d.ly + (y - d.ly) * i / n); if (hit) this.hooks.onPaint(hit, "move"); }
      d.lx = x; d.ly = y;
      return;
    }
    if (d.kind === "ik") {
      const t = this.ray(x, y).ray.intersectPlane(d.plane, new THREE.Vector3());
      if (t) this.hooks.onIK(d.chain, t);
      return;
    }
    if (d.kind === "rotate") {
      const deg = this.gizmo.move(x, y);
      if (deg) this.hooks.onRotate(this.selected, d.axis, deg);
      return;
    }
    if (d.kind === "maybe" && Math.hypot(x - P.sx, y - P.sy) > 6) d.kind = "orbit";
    if (d.kind === "orbit") this.orbitBy(dx, dy);
    if (d.kind === "pan") this.pan(dx, dy);
  }

  onUp(e, cancel = false) {
    const P = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    if (!d) return;
    if (d.kind === "rotate") { this.gizmo.end(); this.hooks.onRotateEnd(); this.drag = null; this.dirty = true; return; }
    if (d.kind === "ik") { this.drag = null; this.hooks.onIKEnd(); this.dirty = true; return; }
    if (d.kind === "paint") { this.drag = null; this.hooks.onPaint(null, "end"); return; }
    if (d.kind === "scale") { this.drag = null; this.hooks.onScaleEnd(); this.dirty = true; return; }
    if (d.kind === "mesh") { this.drag = null; if (this.meshHooks) this.meshHooks.up(); this.dirty = true; return; }
    if (d.kind === "fxmove") { this.drag = null; this.fxMover.highlight(null); this.fxGizmo.end(); this.dirty = true; return; }
    if (d.kind === "itemmove" || d.kind === "itemrot") { this.drag = null; this.itemMover.highlight(null); this.itemRot.end(); this.itemGizmo.end(); this.dirty = true; return; }
    if (d.kind === "move") { this.drag = null; this.mover.highlight(null); this.hooks.onMoveEnd(); this.dirty = true; return; }
    if (d.kind === "grab") { if (P && !cancel) this.hooks.onPick(d.bone, d.actor, d.cube); this.drag = null; return; }
    if (d.kind === "pinch") { if (this.pointers.size === 0) this.drag = null; else this.drag = { kind: "none" }; return; }
    if (d.kind === "maybe" && P && !cancel && this.pointers.size === 0) this.tap(P.x, P.y);
    if (this.pointers.size === 0) this.drag = null;
  }

  tap(x, y) {
    if (this.playing) return;
    if (this.mode === "cine") return;
    if (this.meshHooks && this.tool !== "paint" && this.meshHooks.tap(x, y)) { this.dirty = true; return; }
    const hit = this.ray(x, y).intersectObjects(this.allPickables(), false)[0];
    if (this.tool === "place" && hit && hit.object.userData.cube && this.hooks.onPlace) {
      const faces = hit.object.geometry.userData.faces || [];
      this.hooks.onPlace(hit.object.userData.cube, faces[Math.floor(hit.faceIndex / 2)]);
      return;
    }
    // a tool waiting for a spot on the model (attach a part) takes the tap first
    if (this.hooks.onSurface) { let S = null; try { S = hit ? this.surfaceOf(hit) : null; } catch (err) { S = null; } if (this.hooks.onSurface(S)) { this.dirty = true; return; } }
    this.hooks.onPick(hit ? hit.object.userData.bone : null, hit ? hit.object.userData.actor : null, hit ? hit.object.userData.cube : null, hit ? hit.object.userData.item || null : null);
  }
  // a tap on the model in model-file coordinates: point and the face's outward direction
  surfaceOf(hit) {
    const e = hit.object.userData.actor && this.rigs ? this.rigs.get(hit.object.userData.actor) : null;
    const rig = (e && (e.rig || e)) || this.rig, Mo = (rig && rig.model) || (this.rig && this.rig.model);
    if (!Mo) return null;
    Mo.updateWorldMatrix(true, false);
    const p = Mo.worldToLocal(hit.point.clone());
    let n = [0, 1, 0];
    if (hit.face) {
      const w = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(new THREE.Matrix4().copy(Mo.matrixWorld).invert());
      n = [-w.x, w.y, w.z];
    }
    return { bone: hit.object.userData.bone, cube: hit.object.userData.cube, point: [-p.x, p.y, p.z], normal: n };
  }

  beginHand() {
    if (this.mode === "cine" && !this.cineFree) { this.takeOverCine(); this.hooks.onCineEdit && this.hooks.onCineEdit(); }
  }
  orbitBy(dx, dy) {
    this.beginHand();
    this.orbit.yaw -= dx * 0.4;
    this.orbit.pitch = Math.max(-85, Math.min(85, this.orbit.pitch + dy * 0.3));
    this.dirty = true;
  }
  pan(dx, dy) {
    this.beginHand();
    this.applyCamera();
    const k = (this.orbit.dist * 2 * Math.tan((this.camera.fov * D2R) / 2)) / this.size.h;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    this.orbit.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
    this.dirty = true;
  }
  view(yaw, pitch) { this.orbit.yaw = yaw; this.orbit.pitch = pitch; this.dirty = true; }
  focusOn(objs) {
    const box = new THREE.Box3();
    for (const o of objs) if (o) { o.updateWorldMatrix(true, false); box.expandByObject(o); }
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    this.orbit.target.copy(box.getCenter(new THREE.Vector3()));
    this.orbit.dist = Math.min(40, Math.max(0.35, Math.max(size.x, size.y, size.z) * 2.4));
    this.dirty = true;
  }
  zoom(f) {
    this.beginHand();
    this.orbit.dist = Math.max(0.12, Math.min(60, this.orbit.dist * f));
    this.dirty = true;
  }

  // Clean picture for project thumbnails: no rings, outlines, ghosts or camera helpers.
  drawClean() {
    const hide = [this.gizmo.group, this.mover.group, this.fxMover.group, this.itemMover.group, this.itemRot.group, this.camIcon, this.camPath, this.camKeyDots, ...this.ghosts.map((g) => g.group), ...[...this.rigs.values()].flatMap((e) => Object.values(e.rig.outlines || {})), ...this.ikHandles.map((x) => x.obj)];
    const was = hide.map((o) => o.visible);
    const sel = this.selected, ik = this.ikOn; this.selected = null; this.ikOn = false;
    this.draw();
    hide.forEach((o) => { o.visible = false; });
    this.renderer.render(this.scene, this.camera);
    hide.forEach((o, i) => { o.visible = was[i]; });
    this.selected = sel; this.ikOn = ik;
    this.dirty = true;
  }
}
