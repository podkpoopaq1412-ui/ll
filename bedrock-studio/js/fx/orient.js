// Bedrock bone rotation (degrees) that turns a shape's own +y onto one of the effect's axes, then tilts it.
// Worked out in the rig's three.js space (x mirrored from the file), the same space rig.js renders and the game uses.
import * as THREE from "../three.module.js";

const AXES = { up: [0, 1, 0], down: [0, -1, 0], fwd: [0, 0, -1], back: [0, 0, 1], right: [1, 0, 0], left: [-1, 0, 0] };
const D2R = Math.PI / 180;
export function boneRot(axis = "up", tilt = [0, 0, 0]) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...(AXES[axis] || AXES.up)));
  // tilt about the effect's right, up and forward axes, applied after the orientation
  const qt = new THREE.Quaternion()
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (tilt[0] || 0) * D2R))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (tilt[1] || 0) * D2R))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), (tilt[2] || 0) * D2R));
  const e = new THREE.Euler().setFromQuaternion(qt.multiply(q), "ZYX");
  const r = (v) => Math.round(v / D2R * 1000) / 1000 || 0;
  return [r(-e.x), r(-e.y), r(e.z)];
}
export const toThree = { boneRot };
