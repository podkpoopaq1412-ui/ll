// Inverse kinematics for limb chains (one or two bones). The result is plain Bedrock rotations for each bone, so
// the exporter writes ordinary rotation keys: IK is an editing tool, the game only ever sees rotations.
import * as THREE from "./three.module.js";

const D2R = Math.PI / 180;
const V = () => new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler();

// Bedrock angles (degrees) from a bone's local quaternion, minus its bind rotation, kept close to `near`.
function toBedrock(qLocal, bind, near) {
  _e.setFromQuaternion(qLocal, "ZYX");
  const r = [-_e.x / D2R - bind[0], -_e.y / D2R - bind[1], _e.z / D2R - bind[2]];
  return r.map((v, i) => {
    let x = v;
    const n = near ? near[i] : 0;
    while (x - n > 180) x -= 360;
    while (x - n < -180) x += 360;
    return Math.round(x * 100) / 100;
  });
}

// Turn one bone so that the vector `from` (world, starting at its pivot) points along `to`.
function aim(rig, name, fromDir, toDir, near) {
  const B = rig.bones[name];
  const dq = new THREE.Quaternion().setFromUnitVectors(fromDir.clone().normalize(), toDir.clone().normalize());
  const world = B.outer.getWorldQuaternion(new THREE.Quaternion());
  const parent = (rig.spaceOf ? rig.spaceOf(name) : B.outer.parent).getWorldQuaternion(_q.clone());
  const local = parent.invert().multiply(dq.multiply(world));
  const r = toBedrock(local, rig.bindOf(name), near);
  rig.setBoneRot(name, r);
  return r;
}

// chain: { bones:[upper, lower?], end:[x,y,z], pole:"back"|"front" }, target: world Vector3.
// current: { bone: [rx,ry,rz] } animation rotations now (to keep angles continuous). Returns { bone: [rx,ry,rz] }.
export function solveIK(rig, chain, target, current = {}) {
  const [n1, n2] = chain.bones;
  const endBone = n2 || n1;
  rig.group.updateWorldMatrix(true, true);
  const S = rig.pivotWorld(n1, V());
  const out = {};
  if (!n2) {
    const H = rig.pointWorld(endBone, chain.end, V());
    if (H.distanceTo(S) < 1e-6 || target.distanceTo(S) < 1e-6) return out;
    out[n1] = aim(rig, n1, H.sub(S), target.clone().sub(S), current[n1]);
    return out;
  }
  // 1) the lower bone is a hinge: only its X angle changes, set so the limb spans the target distance
  const E = rig.pivotWorld(n2, V());
  const curLow = current[n2] || [0, 0, 0];
  const sign = chain.pole === "front" ? 1 : -1;          // elbows fold forward (-x), knees fold back (+x)
  rig.setBoneRot(n2, [0, curLow[1], curLow[2]]);
  const H0 = rig.pointWorld(n2, chain.end, V());
  const L1 = E.distanceTo(S), L2 = H0.distanceTo(E);
  if (L1 < 1e-6 || L2 < 1e-6) return out;
  const u0 = E.clone().sub(S).normalize(), l0 = H0.clone().sub(E).normalize();
  const phi0 = Math.acos(Math.min(1, Math.max(-1, u0.dot(l0))));
  const d = Math.min(Math.max(target.distanceTo(S), Math.abs(L1 - L2) + 1e-4), L1 + L2 - 1e-4);
  const phi = Math.acos(Math.min(1, Math.max(-1, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2))));
  let hx = sign * (phi - phi0) / D2R;
  const near = curLow[0];
  while (hx - near > 180) hx -= 360;
  while (hx - near < -180) hx += 360;
  out[n2] = [Math.round(hx * 100) / 100, curLow[1], curLow[2]];
  if (rig.bones[n2] && rig.bones[n2].def.bend) {
    // a smooth joint curves over several hinges: refine the angle until the reach matches (secant steps)
    const reach = (x) => { rig.setBoneRot(n2, [x, curLow[1], curLow[2]]); return rig.pointWorld(n2, chain.end, V()).distanceTo(S) - d; };
    let x0 = out[n2][0], f0 = reach(x0), x1 = x0 + (Math.abs(x0) < 170 ? 3 : -3), f1 = reach(x1);
    for (let i = 0; i < 8 && Math.abs(f1) > 1e-3 && Math.abs(f1 - f0) > 1e-7; i++) {
      const x2 = Math.max(-180, Math.min(180, x1 - (f1 * (x1 - x0)) / (f1 - f0)));
      x0 = x1; f0 = f1; x1 = x2; f1 = reach(x1);
    }
    if (Math.abs(f1) < Math.abs(reach(out[n2][0]))) out[n2] = [Math.round(x1 * 100) / 100, curLow[1], curLow[2]];
  }
  // which side the elbow/knee should end up on: where it is now, or the natural side when straight
  const toT = target.clone().sub(S);
  const axis = toT.lengthSq() > 1e-12 ? toT.clone().normalize() : u0.clone();
  const perp = (v) => v.clone().addScaledVector(axis, -v.dot(axis));
  let want = perp(E.clone().sub(S).add(perp(E.clone().sub(S)).length() < L1 * 0.08 ? V() : V()));
  {
    // current bend side, measured before this solve
    rig.setBoneRot(n2, curLow);
    const Hc = rig.pointWorld(n2, chain.end, V());
    const mid = E.clone().sub(S.clone().lerp(Hc, L1 / (L1 + L2)));
    want = perp(mid);
    if (want.length() < L1 * 0.04) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.spaceOf(n1).getWorldQuaternion(new THREE.Quaternion()));
      want = perp(chain.pole === "front" ? fwd : fwd.negate());
    }
    rig.setBoneRot(n2, out[n2]);
  }
  // 2) swing the upper bone so the hand/foot lands on the target
  const H1 = rig.pointWorld(n2, chain.end, V());
  out[n1] = aim(rig, n1, H1.sub(S), toT.lengthSq() > 1e-12 ? toT : H1.clone(), current[n1]);
  // 3) twist it around the shoulder->target line so the joint points to the same side as before
  if (want.length() > 1e-6) {
    const E2 = rig.pivotWorld(n2, V()), H2 = rig.pointWorld(n2, chain.end, V());
    const have = perp(E2.clone().sub(S.clone().lerp(H2, L1 / (L1 + L2))));
    if (have.length() > 1e-6) {
      const ang = Math.atan2(have.clone().cross(want).dot(axis), have.dot(want));
      if (Math.abs(ang) > 1e-4) {
        const B = rig.bones[n1];
        const world = B.outer.getWorldQuaternion(new THREE.Quaternion());
        const twisted = new THREE.Quaternion().setFromAxisAngle(axis, ang).multiply(world);
        const local = rig.spaceOf(n1).getWorldQuaternion(new THREE.Quaternion()).invert().multiply(twisted);
        out[n1] = toBedrock(local, rig.bindOf(n1), current[n1]);
        rig.setBoneRot(n1, out[n1]);
      }
    }
  }
  return out;
}

// Where each chain's end is right now (world), for drawing the handles.
export function chainEnds(rig, chains) {
  const out = [];
  for (const c of chains || []) {
    const endBone = c.bones[c.bones.length - 1];
    if (!c.bones.every((b) => rig.bones[b])) continue;
    out.push({ chain: c, p: rig.pointWorld(endBone, c.end, V()) });
  }
  return out;
}
