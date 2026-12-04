// Any Bedrock-style rig (from rigs.js) as three.js objects.
// File coords -> three: x mirrored, and the whole rig turned 180 degrees so scene space equals Minecraft world space
// with the character at the origin facing +Z (yaw 0). Rotations follow Bedrock: Euler(-rx, -ry, rz) in ZYX order.
// Animation rotation is added to a bone's bind rotation, as in the game.
import * as THREE from "./three.module.js";
import { cubeFaces } from "./rigs.js";
import { asPoly } from "./mesh.js";

const D2R = Math.PI / 180;
const ORDER = ["up", "down", "east", "north", "west", "south"];

function cubeGeometry(c, texW, texH) {
  const [ox, oy, oz] = c.o, [sx, sy, sz] = c.s, k = c.inf || 0;
  const x0 = ox - k, x1 = ox + sx + k, y0 = oy - k, y1 = oy + sy + k, z0 = oz - k, z1 = oz + sz + k;
  const C = {
    up: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
    down: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    east: [[x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1]],
    north: [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]],
    west: [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]],
    south: [[x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1]],
  };
  const F = cubeFaces(c);
  const pos = [], uvs = [], idx = [], names = [];
  for (const name of ORDER) {
    const r = F[name];
    if (!r || (!r[2] && !r[3])) continue;
    names.push(name);
    const [fu, fv, fw, fh] = r;
    const b = pos.length / 3;
    for (const [x, y, z] of C[name]) pos.push(-x, y, z);
    const U0 = fu / texW, U1 = (fu + fw) / texW, V0 = 1 - fv / texH, V1 = 1 - (fv + fh) / texH;
    uvs.push(U0, V0, U1, V0, U1, V1, U0, V1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  g.userData.faces = names;
  return g;
}

// A Bedrock poly_mesh (positions in model space, polys of [position, normal, uv] corners) as one three.js geometry.
// Same file -> three mapping as cubes (x mirrored). Normalized UVs count v from the bottom (as the game does);
// pixel UVs are read top-down like cube UVs (the game draws those wrongly, the exporter never writes them).
export function polyGeometry(pm, texW, texH) {
  const P = pm.positions || [], N = pm.normals || [], U = pm.uvs || [];
  const pos = [], nor = [], uvs = [], idx = [];
  for (const poly of pm.polys || []) {
    if (!Array.isArray(poly) || poly.length < 3) continue;
    const b = pos.length / 3;
    const corners = poly.length === 3 ? [...poly, poly[2]] : poly.slice(0, 4);
    for (const [pi, ni, ui] of corners) {
      const p = P[pi] || [0, 0, 0], n = N[ni] || [0, 1, 0], u = U[ui] || [0, 0];
      pos.push(-p[0], p[1], p[2]); nor.push(-n[0], n[1], n[2]);
      uvs.push(pm.normalized_uvs ? u[0] : u[0] / texW, pm.normalized_uvs ? u[1] : 1 - u[1] / texH);
    }
    // x is mirrored, so winding flips; face each triangle the way its stored normals point (three.js lights by side)
    const tri = (i, j, k) => {
      const A = i * 3, B = j * 3, C = k * 3;
      const e1 = [pos[B] - pos[A], pos[B + 1] - pos[A + 1], pos[B + 2] - pos[A + 2]], e2 = [pos[C] - pos[A], pos[C + 1] - pos[A + 1], pos[C + 2] - pos[A + 2]];
      const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const nn = [nor[A] + nor[B] + nor[C], nor[A + 1] + nor[B + 1] + nor[C + 1], nor[A + 2] + nor[B + 2] + nor[C + 2]];
      if (fn[0] * nn[0] + fn[1] * nn[1] + fn[2] * nn[2] < 0) idx.push(i, k, j); else idx.push(i, j, k);
    };
    tri(b, b + 1, b + 2);
    tri(b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

const setRot = (obj, r) => obj.rotation.set(-r[0] * D2R, -r[1] * D2R, r[2] * D2R, "ZYX");

export class Rig {
  constructor({ texture, ghost = null, actor = null }) {
    this.actor = actor;
    this.texture = texture;
    this.ghost = ghost;
    this.group = new THREE.Group();
    this.group.rotation.y = Math.PI;
    this.def = null;
  }

  build(def) {
    if (this.model) { this.group.remove(this.model); this.disposeModel(); }
    this.def = def;
    this.model = new THREE.Group();
    this.model.scale.setScalar(def.scale);
    this.group.add(this.model);
    if (!this.material) this.material = this.ghost || new THREE.MeshLambertMaterial({ map: this.texture, alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.bones = {};
    this.pickables = [];
    this.cubeMeshes = {}; this.polyMeshes = {};
    for (const b of def.bones) {
      const outer = new THREE.Group(), inner = new THREE.Group();
      outer.userData.rest = new THREE.Vector3(-b.pivot[0], b.pivot[1], b.pivot[2]);
      outer.userData.bind = b.rot || [0, 0, 0];
      inner.position.set(b.pivot[0], -b.pivot[1], -b.pivot[2]);
      outer.add(inner);
      for (const c of b.cubes) {
        const m = new THREE.Mesh(cubeGeometry(c, def.texW, def.texH), this.material);
        m.userData.bone = b.bendOf || b.name; m.userData.actor = this.actor; m.userData.layer = !!c.inf; m.userData.cube = c.id || null;
        if (c.id) (this.cubeMeshes = this.cubeMeshes || {})[c.id] = m;
        if (c.inf) m.renderOrder = 1;
        if (c.rot && c.rot.some((x) => x)) {
          // cube rotation around its own pivot, same convention as bones
          const pv = c.pivot || [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2];
          const holder = new THREE.Group();
          holder.position.set(-pv[0], pv[1], pv[2]);
          setRot(holder, c.rot);
          m.position.set(pv[0], -pv[1], -pv[2]);
          holder.add(m);
          inner.add(holder);
        } else inner.add(m);
        if (!this.ghost) this.pickables.push(m);
      }
      const pm = b.mesh ? asPoly(b.mesh, def.texW, def.texH) : null;
      if (pm && pm.polys && pm.polys.length) {
        const m = new THREE.Mesh(polyGeometry(pm, def.texW, def.texH), this.material);
        m.userData.bone = b.name; m.userData.actor = this.actor; m.userData.mesh = b.name;
        (this.polyMeshes = this.polyMeshes || {})[b.name] = m;
        inner.add(m);
        if (!this.ghost) this.pickables.push(m);
      }
      this.bones[b.name] = { def: b, outer, inner };
    }
    // Pivots in Bedrock are absolute. Each parent's inner group undoes its pivot, so a child outer placed at its
    // own absolute pivot inside the parent's inner ends up rotating with the parent around the right point.
    for (const b of def.bones) {
      const B = this.bones[b.name];
      const par = b.parent && this.bones[b.parent] && b.parent !== b.name ? this.bones[b.parent].inner : this.model;
      par.add(B.outer);
      B.outer.position.copy(B.outer.userData.rest);
      setRot(B.outer, B.outer.userData.bind);
    }
    if (!this.ghost) this.buildOutlines();
    if (this.selectedName) this.setSelected(this.selectedName);
    this.itemObjs = [];
    if (this.itemSpec) this.setItems(this.itemSpec);
  }

  // items: [{ id, def, texture, bone, at, rot, scale }] - models carried by bones (weapons, props)
  setItems(items) {
    this.itemSpec = items;
    for (const o of this.itemObjs || []) { o.holder.parent && o.holder.parent.remove(o.holder); o.rig.disposeModel(); }
    this.pickables = this.pickables.filter((m) => !m.userData.item);
    this.itemObjs = [];
    for (const it of items || []) {
      const B = this.bones[it.bone] || Object.values(this.bones)[0];
      if (!B) continue;
      const r = new Rig({ texture: it.texture, ghost: this.ghost, actor: this.actor });
      r.build({ ...it.def, scale: 1 });
      r.group.rotation.set(0, 0, 0);
      const holder = new THREE.Group();
      holder.add(r.group);
      B.inner.add(holder);
      r.model.traverse((m) => { if (m.isMesh) { m.userData.bone = B.def.name; m.userData.item = it.id; if (!this.ghost) this.pickables.push(m); } });
      this.itemObjs.push({ id: it.id, holder, rig: r });
      this.placeItem(it);
    }
  }
  placeItem(it) {
    const o = (this.itemObjs || []).find((x) => x.id === it.id);
    if (!o) return;
    const B = this.bones[it.bone];
    if (B && o.holder.parent !== B.inner) B.inner.add(o.holder);
    o.holder.position.set(-it.at[0], it.at[1], it.at[2]);
    setRot(o.holder, it.rot);
    o.holder.scale.setScalar(it.scale || 1);
  }

  buildOutlines() {
    const mat = new THREE.LineBasicMaterial({ color: 0x38d1c0, depthTest: false, transparent: true, opacity: 0.95 });
    this.outlines = {};
    for (const [name, B] of Object.entries(this.bones)) {
      const cs = B.def.cubes.filter((c) => !c.inf);
      if (!cs.length) continue;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const c of cs) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c.o[i]); hi[i] = Math.max(hi[i], c.o[i] + c.s[i]); }
      const k = 0.6;
      const box = new THREE.BoxGeometry(hi[0] - lo[0] + 2 * k, hi[1] - lo[1] + 2 * k, hi[2] - lo[2] + 2 * k);
      const ln = new THREE.LineSegments(new THREE.EdgesGeometry(box), mat);
      ln.position.set(-(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
      ln.renderOrder = 5; ln.visible = false;
      B.inner.add(ln);
      this.outlines[name] = ln;
    }
  }

  // outline one cube (Model Studio)
  setSelectedCube(id, extra = []) {
    for (const ln of this.cubeLines || []) { ln.parent && ln.parent.remove(ln); ln.geometry.dispose(); }
    this.cubeLines = [];
    if (this.cubeLine) { this.cubeLine.parent && this.cubeLine.parent.remove(this.cubeLine); this.cubeLine.geometry.dispose(); this.cubeLine = null; }
    for (const x of extra) {
      const mm = this.cubeMeshes[x];
      if (!mm || x === id) continue;
      mm.geometry.computeBoundingBox();
      const b2 = mm.geometry.boundingBox, sz = b2.getSize(new THREE.Vector3()), ct = b2.getCenter(new THREE.Vector3());
      const l2 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sz.x + 0.3, sz.y + 0.3, sz.z + 0.3)), new THREE.LineBasicMaterial({ color: 0x38d1c0, depthTest: false, transparent: true }));
      l2.position.copy(ct).add(mm.position); l2.renderOrder = 6; mm.parent.add(l2); this.cubeLines.push(l2);
    }
    const m = id && this.cubeMeshes[id];
    if (!m) return;
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox, size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
    const k = 0.35;
    const ln = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x + k, size.y + k, size.z + k)),
      new THREE.LineBasicMaterial({ color: 0xf2b84b, depthTest: false, transparent: true }));
    ln.position.copy(ctr).add(m.position); ln.renderOrder = 6;
    m.parent.add(ln);
    this.cubeLine = ln;
  }
  setSelected(name) {
    this.selectedName = name;
    if (!this.outlines) return;
    for (const [n, ln] of Object.entries(this.outlines)) ln.visible = n === name || (!!this.bones[n] && this.bones[n].def.bendOf === name);
  }

  // pose: { bone: { rot:[x,y,z] deg, pos:[x,y,z] model units } }; bones not listed go back to their bind pose
  applyPose(pose) {
    for (const [name, B] of Object.entries(this.bones)) {
      if (B.def.bendOf) continue;   // turned by the joint it belongs to
      const p = pose && pose[name];
      const r = p && p.rot ? p.rot : [0, 0, 0], t = p && p.pos ? p.pos : [0, 0, 0];
      this.turn(name, r);
      B.outer.position.set(B.outer.userData.rest.x - t[0], B.outer.userData.rest.y + t[1], B.outer.userData.rest.z + t[2]);
      const sc = p && p.scl !== undefined ? p.scl : 1;
      if (Array.isArray(sc)) B.outer.scale.set(Math.max(1e-4, sc[0]), Math.max(1e-4, sc[1]), Math.max(1e-4, sc[2]));
      else B.outer.scale.setScalar(sc > 0 ? sc : 1e-4);
    }
  }
  setBoneRot(name, r) {
    const B = this.bones[name]; if (!B) return;
    this.turn(name, r);
    this.spaceOf(name).updateWorldMatrix(true, true);
  }
  // a bone's rotation; a smooth joint shares it equally between its slices and itself
  turn(name, r) {
    const B = this.bones[name], bd = B.outer.userData.bind, sl = B.def.bend || [], n = sl.length + 1;
    setRot(B.outer, [bd[0] + r[0] / n, bd[1] + r[1] / n, bd[2] + r[2] / n]);
    for (const s of sl) { const S = this.bones[s]; if (S) setRot(S.outer, [r[0] / n, r[1] / n, r[2] / n]); }
  }
  // the group a bone's rotation is measured in: its real parent, past any joint slices
  spaceOf(name) {
    const B = this.bones[name];
    if (B && B.def.bend && B.def.bend.length && this.bones[B.def.bend[0]]) return this.bones[B.def.bend[0]].outer.parent;
    return B.outer.parent;
  }

  // World position of a bone's pivot (for the gizmo) and the frame its rotation is measured in.
  pivotWorld(name, out = new THREE.Vector3()) {
    const B = this.bones[name];
    B.outer.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(B.outer.matrixWorld);
  }
  parentQuat(name, out = new THREE.Quaternion()) {
    const sp = this.spaceOf(name);
    sp.updateWorldMatrix(true, false);
    return sp.getWorldQuaternion(out);
  }
  // A point given in absolute model coords, carried by a bone, in world space.
  pointWorld(name, p, out = new THREE.Vector3()) {
    const B = this.bones[name];
    B.inner.updateWorldMatrix(true, false);
    return B.inner.localToWorld(out.set(-p[0], p[1], p[2]));
  }
  bindOf(name) { return this.bones[name] ? this.bones[name].outer.userData.bind : [0, 0, 0]; }

  disposeModel() {
    this.model.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}
