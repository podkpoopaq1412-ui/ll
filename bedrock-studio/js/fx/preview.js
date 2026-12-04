// The Effects Studio's 3D view: a caster on a floor, the effect's shapes (built as the same rig the add-on gets),
// its particles (billboards worked out from time), real light on the floor, camera shake and screen flashes.
import * as THREE from "../three.module.js";
import { MoveGizmo, axisDrag } from "../movegizmo.js";
import { Rig } from "../rig.js";
import { rigDef } from "../rigs.js";
import { defaultSkin } from "../skin.js";
import { THEMES, hex2rgb } from "./themes.js";
import { pixelFrames, pixelAtlas, pixelPlace, crossPlanes } from "./pixel.js";
import { spriteCanvas, SPRITES } from "./sprites.js";
import { shapeTexture } from "./texgen.js";
import { shapeRig, shapePose, effectLength, ramps } from "./model.js";
import { particlesAt } from "./sim.js";
import { toThree } from "./orient.js";

const D2R = Math.PI / 180;
function canvasTex(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.encoding = THREE.sRGBEncoding;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  return t;
}
// cast poses for the caster (Bedrock rotation degrees on the vanilla bones)
export const POSES = {
  idle: {},
  beam: { rightArm: { rot: [-90, 12, 0] }, leftArm: { rot: [-90, -12, 0] } },
  push: { rightArm: { rot: [-80, 0, 0] }, leftArm: { rot: [-20, 0, -10] } },
  raise: { rightArm: { rot: [-170, 0, -10] }, leftArm: { rot: [-170, 0, 10] } },
  slash: { rightArm: { rot: [-120, -40, 0] }, leftArm: { rot: [10, 0, -10] } },
  ground: { rightArm: { rot: [-60, 0, 0] }, leftArm: { rot: [-60, 0, 0] }, body: { rot: [20, 0, 0] } },
};

export class FxView {
  constructor(host, { onTime = null, interactive = true, embed = null } = {}) {
    this.host = host; this.onTime = onTime;
    this.t = 0; this.playing = false; this.night = true;
    if (embed) {
      // drawn inside another view (the Animation Studio): its scene and camera, no renderer, floor, caster or screen effects
      this.embed = embed; this.scene = embed.scene; this.camera = embed.camera;
      this.root = new THREE.Group(); this.fx = new THREE.Group(); this.root.add(this.fx); this.scene.add(this.root);
      this.lights = [];
      return;
    }
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.domElement.className = "gl";
    host.append(this.renderer.domElement);
    this.flashEl = document.createElement("div"); this.flashEl.className = "fxflash"; host.append(this.flashEl);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 300);
    this.orbit = { target: new THREE.Vector3(0, 1.4, 3), dist: 11, yaw: 38, pitch: 14 };
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x404858, 0.6); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 0.5); this.sun.position.set(4, 8, 3); this.scene.add(this.sun);
    this.buildFloor();
    // the caster
    this.skinTex = canvasTex(defaultSkin(false));
    this.caster = new Rig({ texture: this.skinTex, actor: "caster" });
    this.caster.build(rigDef({ base: "steve", joints: {} }));
    this.scene.add(this.caster.group);
    this.fx = new THREE.Group(); this.scene.add(this.fx);
    this.lights = [];
    for (let i = 0; i < 4; i++) { const L = new THREE.PointLight(0xffffff, 0, 8, 1.6); this.scene.add(L); this.lights.push(L); }
    this.setNight(true);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.resize();
    if (interactive) this.bindInput();
    const loop = (ts) => { this.raf = requestAnimationFrame(loop); this.tick(ts); };
    this.raf = requestAnimationFrame(loop);
  }
  buildFloor() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#4b5a3c"; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < 0.5 ? "#55663f" : "#435236"; g.fillRect(Math.floor(Math.random() * 16) * 4, Math.floor(Math.random() * 16) * 4, 4, 4); }
    g.strokeStyle = "rgba(0,0,0,.18)"; g.strokeRect(0.5, 0.5, 63, 63);
    const t = canvasTex(c, true); t.repeat.set(60, 60);
    // lit per pixel: a Lambert floor is lit only at its four far corners, so a small light never showed on it
    this.floorMat = new THREE.MeshPhongMaterial({ map: t, shininess: 0, specular: 0x000000 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), this.floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 10);
    this.scene.add(floor);
  }
  setNight(on) {
    this.night = on;
    this.scene.background = new THREE.Color(on ? 0x0b1020 : 0x8db7f0).convertSRGBToLinear();
    this.hemi.intensity = on ? 0.32 : 0.95; this.sun.intensity = on ? 0.12 : 0.6;
    this.dirty = true;
  }
  resize() {
    const r = this.host.getBoundingClientRect(), w = Math.max(10, r.width), h = Math.max(10, r.height);
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // ------------------------------------------------------------------ effect
  setEffect(e) {
    this.e = e;
    for (const o of [...this.fx.children]) { this.fx.remove(o); o.traverse((x) => { if (x.geometry) x.geometry.dispose(); }); }
    for (const m of this.mats || []) { if (m.map) m.map.dispose(); m.dispose(); }
    this.mats = [];
    const ramp = ramps(e.theme);
    // 3D shapes: one rig, every mesh given its own material
    const R = shapeRig(e, ramp, toThree);
    this.shapeParts = R.parts;
    this.shapeRig = null;
    if (R.parts.length) {
      const rig = new Rig({ texture: null, actor: "fx", ghost: new THREE.MeshBasicMaterial() });
      rig.build({ texW: 1, texH: 1, scale: 1 / 16, bones: R.bones, name: "fx" });
      for (const p of R.parts) {
        const L = p.layer, mesh = rig.polyMeshes[p.inner];
        if (!mesh) continue;
        const tex = canvasTex(shapeTexture(L.look, ramp, { lo: L.lo, hi: L.hi, seed: hashId(L.id), blend: L.blend }), true);
        tex.magFilter = THREE.NearestFilter; // the game samples entity textures pixel by pixel
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          blending: L.blend === "add" ? THREE.AdditiveBlending : THREE.NormalBlending });
        mesh.material = mat; mesh.renderOrder = 2;
        this.mats.push(mat); p.mat = mat;
      }
      this.fx.add(rig.group);
      this.shapeRig = rig;
    }
    // particles: a growable quad buffer per layer
    this.pLayers = [];
    for (const L of e.layers) {
      if (L.type !== "particles" || !L.on) continue;
      const S = SPRITES[L.sprite] || SPRITES.glow;
      const map = canvasTex(spriteCanvas(L.sprite));
      map.magFilter = S.w >= 64 ? THREE.LinearFilter : THREE.NearestFilter;
      const mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: L.blend === "add" ? THREE.AdditiveBlending : THREE.NormalBlending });
      const geo = new THREE.BufferGeometry(), mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false; mesh.renderOrder = 3;
      this.fx.add(mesh); this.mats.push(mat);
      this.pLayers.push({ L, mesh, geo, cap: 0, frames: S.frames });
    }
    // pixel-art pieces: a quad each, its atlas drawn in the background (pixelfx runs in this page)
    this.pxLayers = [];
    const gen = (this.pxGen = (this.pxGen || 0) + 1);
    for (const L of e.layers) {
      if (L.type !== "pixel" || !L.on) continue;
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: L.opacity ?? 1, visible: false });
      const crossed = L.mount === "cross" || L.mount === "beam", planes = crossed ? crossPlanes(L.mount, L.planes || 3) : [null];
      const meshes = planes.map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.renderOrder = 4; m.frustumCulled = false; m.visible = false; this.fx.add(m); return m; });
      this.mats.push(mat);
      const P = { L, mesh: meshes[0], meshes, planes, mat, A: null };
      this.pxLayers.push(P);
      pixelFrames(L.src).then((F) => {
        if (gen !== this.pxGen) return;
        const A = pixelAtlas(F, L.mount);
        const tex = new THREE.CanvasTexture(A.canvas);
        tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.encoding = THREE.sRGBEncoding;
        tex.repeat.set(A.cw / A.canvas.width, A.ch / A.canvas.height);
        mat.map = tex; mat.visible = true; mat.needsUpdate = true;
        if (Math.abs((L.len || 0) - A.dur) > 0.01) { L.len = A.dur; this.len = effectLength(e); if (this.onLength) this.onLength(this.len); }
        P.A = A; this.apply(); this.dirty = true;
      }).catch((err) => console.warn("pixel layer", err));
    }
    this.len = effectLength(e);
    if (this.caster) this.caster.applyPose(POSES[e.pose] || {});
    this.dirty = true;
    this.seek(Math.min(this.t, this.len));
  }

  // ------------------------------------------------------------------ time
  play(from = null) { if (from !== null) this.t = from; this.playing = true; this.last = null; }
  pause() { this.playing = false; }
  seek(t) { this.t = Math.max(0, t); this.apply(); }
  tick(ts) {
    if (this.playing && this.e) {
      const dt = this.last ? Math.min(0.1, (ts - this.last) / 1000) : 0;
      this.t += dt * this.e.speed;
      if (this.t > this.len + 0.6) this.t = 0;
      this.apply();
    }
    this.last = ts;
    if (this.dirty) { this.dirty = false; this.draw(); }
  }
  apply() {
    if (!this.e) return;
    const e = this.e, t = this.t, ramp = ramps(e.theme);
    if (this.shapeRig) {
      this.shapeRig.applyPose(shapePose(e, this.shapeParts, t));
      for (const p of this.shapeParts) {
        if (!p.mat) continue;
        const s = shapeAtSafe(p.layer, t);
        p.mat.opacity = s ? s.alpha : 0;
        p.mat.map.offset.set(0, s ? -s.scroll : 0);
      }
    }
    if (!this.embed) this.applyCam();
    const cr = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), cu = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const view = new THREE.Vector3(); this.camera.getWorldDirection(view);
    if (this.embed) { const iq = this.fx.getWorldQuaternion(new THREE.Quaternion()).invert(); cr.applyQuaternion(iq); cu.applyQuaternion(iq); view.applyQuaternion(iq); }
    for (const P of this.pLayers) this.fillParticles(P, particlesAt(P.L, t, ramp, e.size), cr, cu, view);
    this.placePixels();
    // light on the floor
    let li = 0;
    for (const L of e.layers) {
      if (L.type !== "light" || !L.on || li >= this.lights.length) continue;
      const T = t - L.start, on = T >= 0 && T <= L.dur;
      const fade = on ? Math.min(1, T / 0.08) * Math.min(1, (L.dur - T) / Math.max(0.01, L.fadeOut)) : 0;
      // block light in game is plain warm white whatever the effect's colour, so the preview matches that
      const pl = this.lights[li++];
      pl.color.setRGB(1, 0.9, 0.72);
      // block light falls off about one level per block: reach = level, roughly linear
      pl.intensity = fade * (L.level / 15) * 4.5; pl.distance = Math.max(2, L.level) * (e.size || 1); pl.decay = 1;
      pl.position.set(-L.at[0] * e.size, Math.max(0.6, L.at[1] * e.size), (L.at[2] + (L.line || 0) / 2) * e.size);
    }
    for (; li < this.lights.length; li++) this.lights[li].intensity = 0;
    // shake + flash
    this.shake = 0; let flash = null;
    for (const L of e.layers) {
      if (!L.on) continue;
      const T = t - L.start;
      if (T < 0 || T > L.dur) continue;
      if (L.type === "shake") this.shake = Math.max(this.shake, L.strength * (1 - T / L.dur));
      if (L.type === "flash") { const a = L.strength * Math.min(1, T / 0.03) * (1 - Math.max(0, (T - L.dur * 0.3) / (L.dur * 0.7))); flash = { a, c: L.color === "black" ? "#000" : L.color === "white" ? "#fff" : ramp[3] }; }
    }
    if (this.flashEl) { this.flashEl.style.opacity = flash ? String(Math.max(0, Math.min(1, flash.a))) : "0"; if (flash) this.flashEl.style.background = flash.c; }
    if (this.onTime) this.onTime(t, this.len);
    this.dirty = true;
  }
  fillParticles(P, list, cr, cu, view) {
    const n = list.length;
    if (n > P.cap) {
      P.cap = Math.max(16, Math.ceil(n * 1.5));
      P.pos = new Float32Array(P.cap * 12); P.uv = new Float32Array(P.cap * 8); P.col = new Float32Array(P.cap * 16);
      const idx = new Uint32Array(P.cap * 6);
      for (let i = 0; i < P.cap; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
      P.geo.setAttribute("position", new THREE.BufferAttribute(P.pos, 3));
      P.geo.setAttribute("uv", new THREE.BufferAttribute(P.uv, 2));
      P.geo.setAttribute("color", new THREE.BufferAttribute(P.col, 4));
      P.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    const R = new THREE.Vector3(), U = new THREE.Vector3(), tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const q = list[i], L = P.L;
      const c = new THREE.Vector3(-q.p[0], q.p[1], q.p[2]);
      // the quad's two axes for each facing mode
      if (L.facing === "flat") { R.set(1, 0, 0); U.set(0, 0, 1); }
      else if (L.facing === "front") { R.set(1, 0, 0); U.set(0, 1, 0); }
      else if (L.facing === "upright") { R.copy(view).cross(up).normalize(); U.copy(up); if (R.lengthSq() < 1e-6) R.set(1, 0, 0); }
      else if (L.facing === "motion") {
        U.set(-q.vel[0], q.vel[1], q.vel[2]);
        if (U.lengthSq() < 1e-8) U.copy(cu); U.normalize();
        R.copy(U).cross(view).normalize(); if (R.lengthSq() < 1e-6) R.copy(cr);
      } else { R.copy(cr); U.copy(cu); }
      if (q.rot && L.facing !== "motion") {
        const a = q.rot * D2R, ca = Math.cos(a), sa = Math.sin(a);
        tmp.copy(R).multiplyScalar(ca).addScaledVector(U, sa); U.multiplyScalar(ca).addScaledVector(R, -sa); R.copy(tmp);
      }
      const hw = q.w / 2, hh = q.h / 2;
      const corners = [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]];
      corners.forEach(([a, b], k) => { tmp.copy(c).addScaledVector(R, a).addScaledVector(U, b); P.pos.set([tmp.x, tmp.y, tmp.z], (i * 4 + k) * 3); });
      const f0 = q.frame / P.frames, f1 = (q.frame + 1) / P.frames;
      P.uv.set([f0, 1, f1, 1, f1, 0, f0, 0], i * 8);
      for (let k = 0; k < 4; k++) P.col.set(q.col, (i * 4 + k) * 4);
    }
    P.geo.setDrawRange(0, n * 6);
    for (const a of ["position", "uv", "color"]) if (P.geo.attributes[a]) P.geo.attributes[a].needsUpdate = true;
  }

  // ------------------------------------------------------------------ camera
  applyCam() {
    const o = this.orbit, cam = this.camera;
    const dir = new THREE.Vector3(Math.sin(o.yaw * D2R) * Math.cos(o.pitch * D2R), Math.sin(o.pitch * D2R), Math.cos(o.yaw * D2R) * Math.cos(o.pitch * D2R));
    cam.position.copy(o.target).addScaledVector(dir, o.dist);
    cam.up.set(0, 1, 0); cam.lookAt(o.target);
    if (this.shake) { const s = this.shake * 0.12, k = this.t * 90; cam.position.x += Math.sin(k * 1.3) * s; cam.position.y += Math.sin(k * 1.7 + 1) * s; cam.rotateZ(Math.sin(k * 2.1) * s * 0.08); }
    cam.updateMatrixWorld();
  }
  // pixel pieces: pick the frame, then turn each quad the way its mount says (local x right -> three -x)
  placePixels() {
    const t = this.t;
    let cam = this.camera.position, camQ = this.camera.quaternion;
    if (this.embed) { this.fx.updateWorldMatrix(true, false); cam = this.fx.worldToLocal(this.camera.getWorldPosition(new THREE.Vector3())); camQ = this.fx.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(this.camera.getWorldQuaternion(new THREE.Quaternion())); }
    const R = new THREE.Vector3(-1, 0, 0), U = new THREE.Vector3(0, 1, 0), F = new THREE.Vector3(0, 0, 1);   // local right/up/forward in three space
    for (const P of this.pxLayers || []) {
      const { L, meshes, A } = P;
      const T = A ? (t - L.start) * (L.speed || 1) : -1, total = A ? A.dur * Math.max(1, L.loops) : 0;
      if (!A || T < 0 || T > total) { for (const m of meshes) m.visible = false; continue; }
      const f = Math.min(A.frames - 1, Math.floor((T % A.dur) * A.fps)), col = f % A.cap, row = Math.floor(f / A.cap);
      P.mat.map.offset.set((col * A.cw) / A.canvas.width, 1 - ((row + 1) * A.ch) / A.canvas.height);
      const pl = pixelPlace(L, A), s = this.e.size || 1, mv = L.move || [0, 0, 0], tt = Math.max(0, t - L.start);
      const c = [pl.c[0] + mv[0] * tt, pl.c[1] + mv[1] * tt, pl.c[2] + mv[2] * tt];
      meshes.forEach((mesh, k) => {
        mesh.visible = true;
        mesh.position.set(-c[0] * s, c[1] * s, c[2] * s);
        mesh.scale.set(pl.w * s, pl.h * s, 1);
        const p = mesh.position, basis = (x, y, z) => mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
        const w = P.planes[k];
        if (w) {
          // fixed in the world: never turns toward the viewer
          const n = new THREE.Vector3().addScaledVector(R, w[0]).addScaledVector(U, w[1]).addScaledVector(F, w[2]).normalize();
          if (L.mount === "beam") basis(F.clone(), n.clone().cross(F), n);
          else basis(U.clone().cross(n), U.clone(), n);
        } else if (L.mount === "billboard") mesh.quaternion.copy(camQ);
        else if (L.mount === "upright") mesh.quaternion.setFromAxisAngle(U, Math.atan2(cam.x - p.x, cam.z - p.z));
        else if (L.mount === "flat") basis(R, F, U);
        else if (L.mount === "wall") basis(R, U, F.clone().negate());
        else if (L.mount === "side") basis(F, U, R);
      });
    }
  }
  draw() {
    if (this.embed) { this.placePixels(); return; }
    this.applyCam(); this.placePixels();
    if (this.mover) {
      const G = this.gizL && this.e && this.e.layers.includes(this.gizL) ? this.layerBox(this.gizL) : null;
      this.mover.group.visible = !!G;
      if (G) { const s = this.e.size || 1; this.gizP = new THREE.Vector3(-G.c[0] * s, G.c[1] * s, G.c[2] * s); this.mover.place(this.gizP, new THREE.Quaternion(), this.camera, this.viewSize(), G.r * s); }
    }
    this.renderer.render(this.scene, this.camera);
  }
  // where a layer sits and how far it reaches (local blocks, before the effect's size): the move arrows wrap it
  layerBox(L) {
    const at = L.at || [0, 0, 0];
    if (L.type === "pixel") {
      const P = (this.pxLayers || []).find((q) => q.L === L);
      if (P && P.A) { const pl = pixelPlace(L, P.A); return { c: pl.c, r: Math.max(pl.w, pl.h) / 2 }; }
      return { c: [at[0], at[1] + 1, at[2]], r: 1.5 * (L.scale || 1) };
    }
    if (L.type === "shape") { const q = L.params || {}; const r = Math.max(0.6, (q.length || 0) / 2, q.radius || 0, (q.height || 0) / 2); return { c: [at[0], at[1] + (q.height ? q.height / 2 : 0), at[2] + (q.length ? q.length / 2 : 0)], r }; }
    if (L.type === "particles") { const r = Math.max(0.6, (L.length || 0) / 2, (L.radius || 0) + Math.abs((L.speed && L.speed[1]) || 0) * ((L.life && L.life[1]) || 0) * 0.5); return { c: [at[0], at[1] + 0.5, at[2] + (L.length ? L.length / 2 : 0)], r }; }
    return { c: at, r: L.type === "light" ? Math.max(1, (L.level || 8) / 4) : 0.8 };
  }
  // the whole effect: centre and reach (local blocks, before size)
  effectBox() {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const L of (this.e && this.e.layers) || []) {
      if (!L.on || !["pixel", "shape", "particles"].includes(L.type)) continue;
      const B = this.layerBox(L);
      for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], B.c[i] - B.r); hi[i] = Math.max(hi[i], B.c[i] + B.r); }
    }
    if (lo[0] > hi[0]) return { c: [0, 1, 0], r: 1 };
    return { c: lo.map((v, i) => (v + hi[i]) / 2), r: Math.max(0.5, ...hi.map((v, i) => (v - lo[i]) / 2)) };
  }
  viewSize() { const el = this.renderer.domElement; return { w: el.clientWidth || 1, h: el.clientHeight || 1 }; }
  // move arrows around a layer (null hides them)
  setGizmo(L) {
    if (!this.mover && L) this.mover = new MoveGizmo(this.scene);
    this.gizL = L || null;
    if (this.mover && !L) this.mover.group.visible = false;
    this.dirty = true;
  }
  screenRay(cx, cy) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    return ray;
  }
  // a press on an arrow starts a drag: returns (cx, cy) -> local offset [right, up, forward] in blocks, or null
  gizmoGrab(cx, cy) {
    if (!this.mover || !this.mover.group.visible || !this.gizP) return null;
    this.applyCam();
    const ax = this.mover.pick(this.screenRay(cx, cy));
    if (!ax) return null;
    const r = this.renderer.domElement.getBoundingClientRect(), s = (this.e && this.e.size) || 1;
    const fn = axisDrag(this.mover, ax, this.gizP.clone(), cx - r.left, cy - r.top, this.camera, this.viewSize(), (x, y) => this.screenRay(x + r.left, y + r.top).ray);
    this.mover.highlight(ax);
    return (x, y) => { if (x === null) { this.mover.highlight(null); return null; } const d = fn(x - r.left, y - r.top); return [-d.x / s, d.y / s, d.z / s]; };
  }
  frame(e) {
    // fit the camera to the effect's reach
    let reach = 4;
    for (const L of e.layers) { if (!L.on) continue; reach = Math.max(reach, Math.abs(L.at[2]) + (L.type === "shape" ? ((L.params && (L.params.length || L.params.radius * 2)) || 2) : L.type === "particles" ? (L.length || L.radius * 2) + L.speed[1] * L.life[1] * 0.5 : L.type === "pixel" ? (L.mount === "beam" ? 11 : 4) * (L.scale || 1) : 2)); }
    reach = Math.min(30, reach * e.size);
    // over the caster's shoulder, looking along the way he faces
    const far = reach > 8;
    this.orbit.target.set(0, 1.3, far ? Math.min(reach * 0.32, 8) : reach * 0.2);
    this.orbit.dist = far ? Math.min(22, 6 + reach * 0.42) : Math.max(6.5, reach * 1.3);
    this.orbit.yaw = far ? -132 : 38; this.orbit.pitch = far ? 11 : 14;
    this.dirty = true;
  }
  bindInput() {
    const el = this.renderer.domElement, P = new Map();
    let g = null;
    el.style.touchAction = "none";
    // an editing tool can take one-finger drags (move / lift / scale the selected layer); two fingers still zoom
    let hooked = false;
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]);
      if (P.size === 2) { const [a, b] = [...P.values()]; g = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; if (hooked && this.dragHook) this.dragHook("cancel"); hooked = false; }
      else if (P.size === 1 && this.dragHook) hooked = this.dragHook("down", e);
    });
    el.addEventListener("pointermove", (e) => {
      if (!P.has(e.pointerId)) return;
      const prev = P.get(e.pointerId), cur = [e.clientX, e.clientY]; P.set(e.pointerId, cur);
      if (hooked && P.size === 1) { this.dragHook("move", e, cur[0] - prev[0], cur[1] - prev[1]); this.dirty = true; return; }
      if (P.size >= 2 && g) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); this.orbit.dist = Math.max(2, Math.min(80, this.orbit.dist * g.d / Math.max(1, d))); g.d = d; }
      else if (P.size === 1) { this.orbit.yaw -= (cur[0] - prev[0]) * 0.4; this.orbit.pitch = Math.max(-10, Math.min(85, this.orbit.pitch + (cur[1] - prev[1]) * 0.3)); }
      this.dirty = true;
    });
    const up = (e) => { P.delete(e.pointerId); if (P.size < 2) g = null; if (hooked && !P.size) { hooked = false; this.dragHook("up", e); } };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", (e) => { e.preventDefault(); this.orbit.dist = Math.max(2, Math.min(80, this.orbit.dist * Math.exp(e.deltaY * 0.0012))); this.dirty = true; }, { passive: false });
  }
  // where a screen point meets the horizontal plane at height y, as local [right, forward]
  groundAt(cx, cy, y = 0) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), hit)) return null;
    const s = (this.e && this.e.size) || 1;
    return [-hit.x / s, hit.z / s];
  }
  // a ring on the floor under the layer being edited
  mark(at) {
    if (!this.marker) {
      this.marker = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), new THREE.MeshBasicMaterial({ color: 0x38d1c0, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.renderOrder = 9;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), new THREE.MeshBasicMaterial({ color: 0x38d1c0, depthTest: false, transparent: true, opacity: 0.7 }));
      stem.renderOrder = 9; this.marker.add(ring, stem); this.marker.userData.stem = stem;
      this.scene.add(this.marker);
    }
    this.marker.visible = !!at;
    if (at) {
      const s = (this.e && this.e.size) || 1, h = Math.max(0.02, at[1] * s);
      this.marker.position.set(-at[0] * s, 0.03, at[2] * s);
      const st = this.marker.userData.stem; st.scale.y = h; st.position.y = h / 2; st.visible = h > 0.05;
    }
    this.dirty = true;
  }
  dispose() {
    if (this.embed) { this.scene.remove(this.root); for (const m of this.mats || []) { if (m.map) m.map.dispose(); m.dispose(); } return; }
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.renderer.dispose();
  }
}
function shapeAtSafe(l, t) { try { return shapeAtImport(l, t); } catch (e) { return null; } }
import { shapeAt as shapeAtImport } from "./model.js";
const hashId = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % 997; };
export { THEMES };
