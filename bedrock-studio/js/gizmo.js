// Three rotation rings for the selected bone. Each ring changes exactly one Bedrock angle (gimbal axes of the
// ZYX order), so what you drag is what the exporter writes.
import * as THREE from "./three.module.js";

const D2R = Math.PI / 180;
const COLORS = { x: 0xff5b6b, y: 0x55e07a, z: 0x4aa3ff };
const Zv = new THREE.Vector3(0, 0, 1);

export class RotateGizmo {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = 20;
    scene.add(this.group);
    this.rings = {};
    this.hits = [];
    for (const ax of ["x", "y", "z"]) {
      const holder = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 10, 96),
        new THREE.MeshBasicMaterial({ color: COLORS[ax], depthTest: false, transparent: true, opacity: 0.95 }));
      ring.renderOrder = 21;
      const hit = new THREE.Mesh(new THREE.TorusGeometry(1, 0.3, 6, 48), new THREE.MeshBasicMaterial({ visible: false }));
      hit.userData.axis = ax;
      holder.add(ring, hit);
      this.group.add(holder);
      this.rings[ax] = { holder, ring, hit, normal: new THREE.Vector3() };
      this.hits.push(hit);
    }
    this.active = null;
  }

  // parentQ: world rotation of the bone's parent frame; rot: current Bedrock angles in degrees
  place(pivot, parentQ, rot, camera, size) {
    this.group.position.copy(pivot);
    const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rot[2] * D2R);
    const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -rot[1] * D2R);
    const nz = new THREE.Vector3(0, 0, 1).applyQuaternion(parentQ);
    const ny = new THREE.Vector3(0, 1, 0).applyQuaternion(qz).applyQuaternion(parentQ);
    const nx = new THREE.Vector3(1, 0, 0).applyQuaternion(qy).applyQuaternion(qz).applyQuaternion(parentQ);
    for (const [ax, n] of [["x", nx], ["y", ny], ["z", nz]]) {
      const R = this.rings[ax];
      R.normal.copy(n).normalize();
      R.holder.quaternion.setFromUnitVectors(Zv, R.normal);
    }
    // constant size on screen, big enough for a finger: about a third of the short side of the view
    const d = camera.position.distanceTo(pivot);
    // a little bigger than before (0.16 of the short side), never past a third of it, so it never covers the view
    const short = size ? Math.min(size.w, size.h) : 600;
    const px = Math.min(short * 0.33, Math.max(34, short * 0.19 * (this.sizeK || 1)));
    const perPx = size ? (2 * d * Math.tan((camera.fov * D2R) / 2)) / size.h : d * 0.001;
    this.group.scale.setScalar(Math.max(0.02, px * perPx));
    this.radiusWorld = this.group.scale.x;
  }

  highlight(ax) {
    for (const [k, R] of Object.entries(this.rings)) {
      R.ring.material.opacity = !ax || k === ax ? 0.95 : 0.25;
      R.ring.scale.setScalar(k === ax ? 1.04 : 1);
    }
  }

  // Thick invisible tori make the rings easy to grab; where two overlap, take the ring whose line is closest.
  pick(raycaster) {
    if (!this.group.visible) return null;
    const hits = raycaster.intersectObjects(this.hits, false);
    let best = null, bd = Infinity;
    for (const hit of hits) {
      const q = hit.object.worldToLocal(hit.point.clone());
      const d = Math.abs(Math.hypot(q.x, q.y) - 1) + Math.abs(q.z);
      if (d < bd) { bd = d; best = hit; }
    }
    return best ? { axis: best.object.userData.axis, point: best.point.clone() } : null;
  }

  // Start a drag: remember how to turn pointer motion into an angle about the ring normal.
  begin(axis, point, sx, sy, camera, size) {
    const R = this.rings[axis], piv = this.group.position;
    const toCam = camera.position.clone().sub(piv).normalize();
    const facing = R.normal.dot(toCam);
    const proj = (v) => { const p = v.clone().project(camera); return [(p.x * 0.5 + 0.5) * size.w, (-p.y * 0.5 + 0.5) * size.h]; };
    const c = proj(piv);
    const st = { axis, c, facing, last: Math.atan2(-(sy - c[1]), sx - c[0]), lx: sx, ly: sy };
    if (Math.abs(facing) < 0.3) {
      // ring seen edge-on: drag along the ring's tangent at the grabbed point instead
      const r = point.clone().sub(piv);
      const tan = R.normal.clone().cross(r).normalize();
      const a = proj(point), b = proj(point.clone().add(tan.multiplyScalar(this.radiusWorld * 0.2)));
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const L = Math.hypot(tx, ty) || 1;
      const rpx = Math.hypot(proj(piv.clone().add(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(this.radiusWorld)))[0] - c[0],
        proj(piv.clone().add(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(this.radiusWorld)))[1] - c[1]) || 80;
      st.tangent = [tx / L, ty / L]; st.rpx = rpx;
    }
    this.active = st;
    this.highlight(axis);
    return st;
  }

  // Returns the change in degrees of the Bedrock angle for this pointer move.
  move(sx, sy) {
    const st = this.active;
    if (!st) return 0;
    let dRad;
    if (st.tangent) {
      dRad = ((sx - st.lx) * st.tangent[0] + (sy - st.ly) * st.tangent[1]) / st.rpx;
    } else {
      const ang = Math.atan2(-(sy - st.c[1]), sx - st.c[0]);
      let d = ang - st.last;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      st.last = ang;
      dRad = d * Math.sign(st.facing || 1);
    }
    st.lx = sx; st.ly = sy;
    const deg = dRad / D2R;
    // three angle about the gimbal axis -> Bedrock component: x and y are negated, z is direct
    return st.axis === "z" ? deg : -deg;
  }

  end() { this.active = null; this.highlight(null); }
}
