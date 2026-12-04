// Particles worked out directly from time (no stepping), so the preview can jump to any moment and still match.
// The rules mirror what the exporter writes for Bedrock: an emitter shape, a direction, a speed, gravity and drag
// (velocity += (accel - drag * velocity) * dt), or an orbit path; size, colour and alpha over the particle's life.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
import { hex2rgb } from "./themes.js";
import { particleColors, spriteInfo } from "./model.js";

// per-particle random numbers, stable for a layer + index
function rands(seed, n) {
  let s = seed >>> 0 || 1;
  const out = [];
  for (let i = 0; i < n; i++) { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); out.push(((t ^ (t >>> 14)) >>> 0) / 4294967296); }
  return out;
}
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const lerp = (a, b, t) => a + (b - a) * t;
const D2R = Math.PI / 180;

// a unit vector in a random direction from two randoms
const sph = (a, b) => { const z = a * 2 - 1, t = b * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - z * z)); return [r * Math.cos(t), z, r * Math.sin(t)]; };

// where a particle starts (local, blocks) and its outward direction
export function emitPoint(l, R) {
  const rad = l.radius;
  switch (l.shape) {
    case "sphere": { const d = sph(R[0], R[1]), r = rad * Math.cbrt(R[2]); return [d.map((v) => v * r), d]; }
    case "shell": { const d = sph(R[0], R[1]); return [d.map((v) => v * rad), d]; }
    case "disc": { const a = R[0] * Math.PI * 2, r = rad * Math.sqrt(R[1]); return [[Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)]]; }
    case "ring": { const a = R[0] * Math.PI * 2; return [[Math.cos(a) * rad, 0, Math.sin(a) * rad], [Math.cos(a), 0, Math.sin(a)]]; }
    case "ringfront": { const a = R[0] * Math.PI * 2; return [[Math.cos(a) * rad, Math.sin(a) * rad, 0], [Math.cos(a), Math.sin(a), 0]]; }
    case "discfront": { const a = R[0] * Math.PI * 2, r = rad * Math.sqrt(R[1]); return [[Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(a), Math.sin(a), 0]]; }
    case "line": { const z = R[0] * l.length, a = R[1] * Math.PI * 2, r = rad * Math.sqrt(R[2]); return [[Math.cos(a) * r, Math.sin(a) * r, z], [Math.cos(a), Math.sin(a), 0]]; }
    case "box": { const p = [(R[0] - 0.5) * 2 * rad, R[1] * l.height, (R[2] - 0.5) * 2 * rad]; const n = Math.hypot(p[0], p[2]) || 1; return [p, [p[0] / n, 0, p[2] / n]]; }
    default: return [[0, 0, 0], sph(R[0], R[1])];
  }
}
export function emitDir(l, out, R) {
  const c = Math.tan(clamp(l.cone, 0, 89) * D2R);
  switch (l.dir) {
    case "out": return out;
    case "in": return out.map((v) => -v);
    case "up": return [(R[0] - 0.5) * c, 1, (R[1] - 0.5) * c];
    case "down": return [(R[0] - 0.5) * c, -1, (R[1] - 0.5) * c];
    case "fwd": return [(R[0] - 0.5) * 2 * c, (R[1] - 0.5) * 2 * c, 1];
    case "back": return [(R[0] - 0.5) * 2 * c, (R[1] - 0.5) * c, -1];
    case "random": return sph(R[0], R[1]);
    case "none": return [0, 0, 0];
    default: return out;
  }
}
const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]); return n > 1e-9 ? v.map((x) => x / n) : [0, 0, 0]; };

// every live particle of a layer at time t (seconds on the effect clock). Positions are local blocks.
export function particlesAt(l, t, ramp, size = 1) {
  const out = [];
  const T = t - l.start;
  if (T < 0) return out;
  const n = l.mode === "stream" ? Math.max(1, Math.round(l.rate * l.emit)) : Math.max(0, Math.round(l.count));
  const stops = particleColors(l, ramp).map(([u, hex, a]) => [u, hex2rgb(hex), a]);
  const S = spriteInfo(l.sprite), base = hashStr(l.id);
  for (let i = 0; i < n; i++) {
    const spawn = l.mode === "stream" ? (i / n) * l.emit : 0;
    const age = T - spawn;
    if (age < 0) continue;
    const R = rands(base + i * 7919, 12);
    const life = lerp(l.life[0], l.life[1], R[8]);
    if (age > life) continue;
    const u = age / life;
    let p, vel;
    if (l.orbit) {
      // orbit: an angle that turns, a radius that can pull in or out, a drift along the axis
      const a0 = R[0] * 360, rad = l.radius * (0.55 + 0.45 * R[1]) * Math.max(0, 1 + l.pull * u);
      const ang = (a0 + l.orbit * age) * D2R, along = (R[2] - 0.5) * l.height + l.rise * age;
      const c = Math.cos(ang) * rad, s = Math.sin(ang) * rad;
      p = l.orbitAxis === "fwd" ? [c, s, along] : [c, along, s];
      const ta = [-Math.sin(ang), Math.cos(ang)];
      vel = l.orbitAxis === "fwd" ? [ta[0], ta[1], 0] : [ta[0], 0, ta[1]];
    } else {
      const [p0, outv] = emitPoint(l, R);
      const dir = norm(emitDir(l, outv, [R[3], R[4]]));
      const sp = lerp(l.speed[0], l.speed[1], R[5]);
      const v0 = dir.map((x) => x * sp), A = [0, -l.gravity, 0], k = l.drag;
      if (k > 1e-4) {
        const e = Math.exp(-k * age);
        p = p0.map((x, j) => x + (A[j] / k) * age + (v0[j] - A[j] / k) * (1 - e) / k);
        vel = v0.map((x, j) => A[j] / k + (x - A[j] / k) * e);
      } else {
        p = p0.map((x, j) => x + v0[j] * age + 0.5 * A[j] * age * age);
        vel = v0.map((x, j) => x + A[j] * age);
      }
      if (l.ground && p[1] + l.at[1] < 0) p[1] = -l.at[1];
    }
    const w = lerp(l.size[0], l.size[1], 1 - (1 - u) * (1 - u)) * (1 - l.sizeVar / 2 + l.sizeVar * R[6]) * size;
    // colour stops
    let k2 = 0; while (k2 < stops.length - 2 && u > stops[k2 + 1][0]) k2++;
    const s0 = stops[k2], s1 = stops[k2 + 1], f = clamp((u - s0[0]) / Math.max(1e-6, s1[0] - s0[0]));
    const col = [lerp(s0[1][0], s1[1][0], f) / 255, lerp(s0[1][1], s1[1][1], f) / 255, lerp(s0[1][2], s1[1][2], f) / 255, lerp(s0[2], s1[2], f)];
    out.push({ p: [(p[0] + l.at[0]) * size, (p[1] + l.at[1]) * size, (p[2] + l.at[2]) * size], vel, w: Math.max(0, w), h: Math.max(0, w * l.aspect),
      rot: (l.randRot ? R[7] * 360 : 0) + l.spin * age, col, frame: S.frames > 1 ? Math.min(S.frames - 1, Math.floor(u * S.frames)) : 0 });
  }
  return out;
}
