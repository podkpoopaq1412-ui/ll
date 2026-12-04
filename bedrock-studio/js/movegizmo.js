// Move tool: three arrows for the Bedrock position axes of the selected bone, plus a centre handle that drags
// freely on the screen plane. Position keys live in the parent's frame, so the arrows follow the parent.
import * as THREE from "./three.module.js";

const D2R = Math.PI / 180;
const COLORS = { x: 0xff5b6b, y: 0x55e07a, z: 0x4aa3ff };
// Bedrock position axes in three's mirrored model space: +x points to local -x, y and z are direct
const DIRS = { x: new THREE.Vector3(-1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const Yv = new THREE.Vector3(0, 1, 0);

export class MoveGizmo {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.hits = [];
    this.arrows = {};
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.95 });
    for (const ax of ["x", "y", "z"]) {
      const holder = new THREE.Group();
      holder.quaternion.setFromUnitVectors(Yv, DIRS[ax]);
      const m = mat(COLORS[ax]);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.78, 10), m);
      shaft.position.y = 0.39 + 0.12;
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 16), m);
      head.position.y = 1.0;
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.05, 8), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 0.62; hit.userData.axis = ax;
      for (const o of [shaft, head]) o.renderOrder = 22;
      holder.add(shaft, head, hit);
      this.group.add(holder);
      this.arrows[ax] = { holder, mat: m, shaft, head, hit };
      this.hits.push(hit);
    }
    const cm = mat(0xffffff);
    this.center = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), cm);
    this.center.renderOrder = 23;
    this.centerRing = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.22, 32), cm);
    this.centerRing.renderOrder = 23;
    const chit = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    chit.userData.axis = "free";
    this.group.add(this.center, this.centerRing, chit);
    this.hits.push(chit);
    this.centerMat = cm;
  }

  // reach (world units, optional): the arrows reach past something that big, but never past ~45% of the screen
  place(pivot, parentQ, camera, size, reach = 0) {
    this.group.position.copy(pivot);
    this.group.quaternion.copy(parentQ);
    const d = camera.position.distanceTo(pivot);
    const short = Math.min(size.w, size.h);
    const px = Math.min(short * 0.3, Math.max(30, short * 0.17 * (this.sizeK || 1)));
    const wpp = (2 * d * Math.tan((camera.fov * D2R) / 2)) / size.h;
    const k = px * wpp;
    this.group.scale.setScalar(Math.max(0.02, k));
    // a big target keeps the handles' size but stretches the arrows past it (capped to ~45% of the screen)
    let L = 1;
    if (reach > 0) L = Math.max(1, Math.min(reach * 1.15, short * 0.45 * wpp) / Math.max(1e-6, k));
    if (L !== this.L) {
      this.L = L;
      for (const A of Object.values(this.arrows)) {
        A.shaft.scale.y = L; A.shaft.position.y = 0.12 + 0.39 * L;
        A.head.position.y = 0.22 + 0.78 * L;
        const len = 0.78 * L + 0.4; A.hit.scale.y = len / 1.05; A.hit.position.y = 0.1 + len / 2;
      }
    }
    // the ring faces the camera
    const inv = parentQ.clone().invert();
    this.centerRing.quaternion.copy(inv.multiply(camera.quaternion));
  }

  pick(raycaster) {
    if (!this.group.visible) return null;
    const hit = raycaster.intersectObjects(this.hits, false)[0];
    if (!hit) return null;
    // the centre wins where it overlaps an arrow's base
    const all = raycaster.intersectObjects(this.hits, false);
    const c = all.find((h) => h.object.userData.axis === "free");
    return (c || hit).object.userData.axis;
  }

  highlight(ax) {
    for (const [k, A] of Object.entries(this.arrows)) A.mat.opacity = !ax || k === ax ? 0.95 : 0.25;
    this.centerMat.opacity = !ax || ax === "free" ? 0.95 : 0.25;
  }

  // world direction of an axis
  axisWorld(ax) { return DIRS[ax].clone().applyQuaternion(this.group.quaternion).normalize(); }
}

// drag along one arrow, or freely on the screen plane through P0 ("free", or an arrow that points at the camera).
// ray(x, y) gives a THREE.Ray for a screen point. Returns (x, y) -> world offset from where the drag began.
export function axisDrag(mover, axis, P0, x0, y0, camera, size, ray) {
  const n = new THREE.Vector3(); camera.getWorldDirection(n);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, P0);
  const hit0 = ray(x0, y0).intersectPlane(plane, new THREE.Vector3()) || P0.clone();
  let A = null, s = null;
  if (axis !== "free") {
    A = mover.axisWorld(axis);
    const pr = (v) => { const q = v.clone().project(camera); return [(q.x + 1) / 2 * size.w, (1 - q.y) / 2 * size.h]; };
    const a = pr(P0), b = pr(P0.clone().add(A));
    s = [b[0] - a[0], b[1] - a[1]];
    if (Math.hypot(s[0], s[1]) < 4) A = null;
  }
  return (x, y) => {
    if (!A) { const h = ray(x, y).intersectPlane(plane, new THREE.Vector3()); return h ? h.sub(hit0) : new THREE.Vector3(); }
    return A.clone().multiplyScalar(((x - x0) * s[0] + (y - y0) * s[1]) / (s[0] * s[0] + s[1] * s[1]));
  };
}
