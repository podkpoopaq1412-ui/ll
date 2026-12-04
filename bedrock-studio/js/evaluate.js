// Turns keys into poses. The preview uses exactly what the exporter writes: one value per frame,
// straight lines between frames in game, and instant jumps where a choppy (hold) section steps.
import { ease } from "./curves.js";
import { actorOf } from "./model.js";

const Z = [0, 0, 0];

// Raw curve value at an integer or fractional frame, ignoring hold sections.
export function sampleKeys(keys, f) {
  if (!keys || !keys.length) return null;
  if (f <= keys[0].f) return keys[0].v;
  const last = keys[keys.length - 1];
  if (f >= last.f) return last.v;
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].f <= f) i++;
  const a = keys[i], b = keys[i + 1];
  const u = ease(a.e, (f - a.f) / (b.f - a.f));
  return [a.v[0] + (b.v[0] - a.v[0]) * u, a.v[1] + (b.v[1] - a.v[1]) * u, a.v[2] + (b.v[2] - a.v[2]) * u];
}

export function holdAt(holds, f) {
  for (const h of holds) if (f >= h.s && f < h.e) return h;
  return null;
}
// Frame whose pose is shown at integer frame f (holds freeze the pose for n frames).
export function quantize(holds, f) {
  const h = holdAt(holds, f);
  return h ? h.s + Math.floor((f - h.s) / h.n) * h.n : f;
}
// True when the move from frame f-1 to frame f is an instant jump.
export function stepInto(holds, f) {
  for (const h of holds) {
    if (f > h.s && f < h.e && (f - h.s) % h.n === 0) return true;
    if (f === h.e) return true;
  }
  return false;
}

export function displayValue(p, keys, f) {
  return sampleKeys(keys, quantize(p.holds, Math.max(0, Math.min(p.length, f))));
}

// Value at fractional frame t, as the game will show it.
export function channelAt(p, keys, t) {
  if (!keys || !keys.length) return null;
  t = Math.max(0, Math.min(p.length, t));
  const i = Math.floor(t), fr = t - i;
  const a = displayValue(p, keys, i);
  if (fr < 1e-6 || i >= p.length) return a;
  if (stepInto(p.holds, i + 1)) return a;
  const b = displayValue(p, keys, i + 1);
  return [a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr, a[2] + (b[2] - a[2]) * fr];
}

export function poseAt(p, t, actor = actorOf(p)) {
  const out = {};
  for (const [b, tr] of Object.entries(actor.tracks)) {
    out[b] = { rot: (tr && channelAt(p, tr.rot, t)) || Z, pos: (tr && channelAt(p, tr.pos, t)) || Z };
  }
  return out;
}

// ------------------------------------------------------------------ export baking
// Keys for one channel, in seconds. A step key carries pre/post so the game jumps instead of sliding.
export function bakeChannel(p, keys) {
  if (!keys || !keys.length) return [];
  const raw = [];
  for (let f = 0; f <= p.length; f++) {
    const v = displayValue(p, keys, f).map((x) => Math.round(x * 1000) / 1000);
    if (f > 0 && stepInto(p.holds, f)) raw.push({ f, pre: raw[raw.length - 1].post || raw[raw.length - 1].v, post: v });
    else raw.push({ f, v });
  }
  // drop plain keys that a straight line between their neighbours already gives
  const out = [raw[0]];
  const val = (k, side) => (k.v ? k.v : side === "out" ? k.post : k.pre);
  for (let i = 1; i < raw.length - 1; i++) {
    const k = raw[i];
    if (!k.v) { out.push(k); continue; }
    const a = out[out.length - 1], b = raw[i + 1];
    const va = val(a, "out"), vb = val(b, "in");
    const u = (k.f - a.f) / (b.f - a.f);
    let same = true;
    for (let c = 0; c < 3; c++) if (Math.abs(va[c] + (vb[c] - va[c]) * u - k.v[c]) > 0.01) { same = false; break; }
    if (!same) out.push(k);
  }
  if (raw.length > 1) out.push(raw[raw.length - 1]);
  return out.map((k) => ({ ...k, t: Math.round((k.f / p.fps) * 10000) / 10000 }));
}

// ------------------------------------------------------------------ camera
const lerpAngle = (a, b, u) => { let d = ((b - a + 540) % 360) - 180; return a + d * u; };
function catmull(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return [0, 1, 2].map((i) => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * u + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * u2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * u3));
}

// Camera at fractional frame t: { p:[x,y,z] blocks, relative to the player at the start, yaw, pitch, fov }
export function cameraAt(p, t) {
  const K = p.camera.keys;
  if (!K.length) return null;
  if (t <= K[0].f) return { p: [...K[0].p], yaw: K[0].yaw, pitch: K[0].pitch, fov: K[0].fov };
  const L = K[K.length - 1];
  if (t >= L.f) return { p: [...L.p], yaw: L.yaw, pitch: L.pitch, fov: L.fov };
  let i = 0;
  while (i < K.length - 1 && K[i + 1].f <= t) i++;
  const a = K[i], b = K[i + 1];
  const u = ease(a.e, (t - a.f) / (b.f - a.f));
  const P = (j) => K[Math.max(0, Math.min(K.length - 1, j))].p;
  return {
    p: catmull(P(i - 1), P(i), P(i + 1), P(i + 2), u),
    yaw: lerpAngle(a.yaw, b.yaw, u),
    pitch: a.pitch + (b.pitch - a.pitch) * u,
    fov: a.fov + (b.fov - a.fov) * u,
  };
}

// One camera sample per game tick (20 per second) from tick 0 to the last camera key.
export function bakeCamera(p) {
  const K = p.camera.keys;
  if (!p.camera.on || !K.length) return [];
  const lastTick = Math.ceil((K[K.length - 1].f / p.fps) * 20);
  const out = [];
  for (let k = 0; k <= lastTick; k++) {
    const c = cameraAt(p, (k / 20) * p.fps);
    out.push([...c.p.map((x) => Math.round(x * 1000) / 1000), Math.round(c.yaw * 100) / 100, Math.round(c.pitch * 100) / 100, Math.round(c.fov * 10) / 10]);
  }
  return out;
}
