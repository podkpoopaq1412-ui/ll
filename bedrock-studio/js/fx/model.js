// Effect projects: an effect is a stack of layers on one timeline (seconds). Local frame: x right, y up,
// z forward (the way the caster faces), 1 unit = 1 block, origin at the caster's feet.
//   particles: sprites from an emitter (sparks, stars, smoke, dust, flat ground rings...)
//   shape:     a 3D mesh (beam, ring, sphere, spiral, slash, dome, crystal, bolt) that grows, spins, flows and fades
//   light:     real block light round a point (the ground lights up in game)
//   shake / flash: camera shake and a full-screen flash (white, black or a colour)
import { uid, deepClone } from "../util.js";
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
import { THEMES, rampAt } from "./themes.js";
import { SPRITES } from "./sprites.js";
import { SHAPES, buildShape } from "./shapes.js";

export const FX_SCHEMA = 1;
const r4 = (v) => Math.round(v * 10000) / 10000;

export const LAYER_TYPES = {
  pixel: { label: "ภาพพิกเซล", icon: "image" },
  particles: { label: "อนุภาค", icon: "particle" },
  shape: { label: "รูปทรง 3 มิติ", icon: "model" },
  light: { label: "แสงที่พื้น", icon: "fx" },
  shake: { label: "กล้องสั่น", icon: "shake" },
  flash: { label: "แฟลชจอ", icon: "fade" },
};

const NEUTRAL = ["#15130f", "#3d3832", "#7a7268", "#b9b0a4", "#ece6dc"];
export const PARTICLE_DEFAULTS = {
  sprite: "glow", blend: "add", mode: "burst", count: 30, rate: 40, emit: 0.5,
  shape: "point", radius: 0.5, length: 4, height: 1,
  dir: "out", cone: 25, speed: [2, 5], gravity: 0, drag: 0, life: [0.4, 0.8],
  size: [0.3, 0.05], aspect: 1, sizeVar: 0.4, spin: 0, randRot: true, facing: "camera",
  orbit: 0, orbitAxis: "up", rise: 0, pull: 0, colorFrom: 1, colorTo: 0.45, neutral: false, fadeIn: 0.05, fadeOut: 0.5, ground: false,
};
export const SHAPE_DEFAULTS = {
  geom: "tube", params: {}, axis: "up", tilt: [0, 0, 0], look: "glow", lo: 0.3, hi: 1, blend: "add", scroll: 0,
  s0: 0, s1: 1, s2: 0, grow: 0.15, shrink: 0.25, extend: false, spin: 0, move: [0, 0, 0], ease: "out",
  fadeIn: 0.05, fadeOut: 0.2, opacity: 1, flicker: 0,
};
// a pixel-art piece: frames from pixelfx (or an imported sheet) on a mount (see pixel.js)
export const PIXEL_DEFAULTS = { src: { kind: "pfx", id: "fire/torch", palette: null, seed: 0, light: 1, flip: false }, mount: "cross", planes: 3, scale: 1,
  loops: 1, speed: 1, opacity: 1, len: 1, move: [0, 0, 0] };
export const LIGHT_DEFAULTS = { level: 12, radius: 1, line: 0, fadeOut: 0.3 };
export const SHAKE_DEFAULTS = { strength: 0.4 };
export const FLASH_DEFAULTS = { color: "white", strength: 0.6 };

const DEF = { pixel: PIXEL_DEFAULTS, particles: PARTICLE_DEFAULTS, shape: SHAPE_DEFAULTS, light: LIGHT_DEFAULTS, shake: SHAKE_DEFAULTS, flash: FLASH_DEFAULTS };
export function newLayer(type, over = {}) {
  return { id: uid("l_"), type, name: over.name || LAYER_TYPES[type].label, on: true, start: 0, dur: 1, at: [0, 0, 0], ...deepClone(DEF[type]), ...deepClone(over) };
}

export function newEffect(name = "เอฟเฟคใหม่", over = {}) {
  const now = Date.now();
  return { schema: FX_SCHEMA, kind: "fx", id: uid("fx_"), name, created: now, modified: now, theme: "azure", size: 1, speed: 1,
    family: null, pose: "idle", layers: [], thumb: null, ...over };
}
export function normalizeEffect(o) {
  const e = { ...newEffect(String(o.name || "เอฟเฟค")), ...o };
  e.kind = "fx"; e.schema = FX_SCHEMA;
  if (!THEMES.some((t) => t.id === e.theme)) e.theme = "azure";
  e.size = clamp(Number(e.size) || 1, 0.2, 5); e.speed = clamp(Number(e.speed) || 1, 0.25, 4);
  e.layers = (Array.isArray(e.layers) ? e.layers : []).filter((l) => l && DEF[l.type]).map((l) => ({ ...newLayer(l.type), ...l, at: Array.isArray(l.at) ? l.at.map(Number) : [0, 0, 0] }));
  return e;
}
// total running time (seconds, before the speed setting)
export const effectLength = (e) => Math.max(0.2, ...e.layers.filter((l) => l.on).map((l) => l.start + layerLife(l)));
export function layerLife(l) {
  if (l.type === "particles") return (l.mode === "stream" ? l.emit : 0.05) + l.life[1];
  if (l.type === "pixel") return (Math.max(0.05, l.len) * Math.max(1, l.loops)) / Math.max(0.1, l.speed);
  return l.dur;
}

// ------------------------------------------------------------------ shapes: what a shape layer looks like at time t
const easeF = { out: (x) => 1 - Math.pow(1 - x, 3), in: (x) => x * x * x, linear: (x) => x, back: (x) => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); } };
export function shapeAt(l, t) {
  const T = t - l.start;
  if (T < 0 || T > l.dur) return null;
  const E = easeF[l.ease] || easeF.out;
  const gi = l.grow > 0 ? clamp(T / l.grow) : 1, so = l.shrink > 0 ? clamp((T - (l.dur - l.shrink)) / l.shrink) : 0;
  let s = l.s0 + (l.s1 - l.s0) * E(gi);
  if (so > 0) s = s + (l.s2 - s) * easeF.in(so);
  const radial = l.extend ? (so > 0 ? l.s1 + (l.s2 - l.s1) * easeF.in(so) : l.s1 * (0.35 + 0.65 * E(gi))) : s;
  const axial = l.extend ? Math.max(0.001, E(gi)) : s;
  const fi = l.fadeIn > 0 ? clamp(T / l.fadeIn) : 1, fo = l.fadeOut > 0 ? clamp((l.dur - T) / l.fadeOut) : 1;
  let alpha = l.opacity * fi * fo;
  if (l.flicker) alpha *= 1 - l.flicker * (0.5 + 0.5 * Math.sin(T * 61 + l.start * 13) * Math.sin(T * 23));
  return { T, radial: Math.max(0, radial), axial, alpha: clamp(alpha), spin: l.spin * T, move: l.move.map((v) => v * T), scroll: l.scroll * T };
}

// The effect's 3D shapes as a Bedrock-style rig: per shape layer an outer bone (fixed orientation, moves) and an
// inner bone (spins round the shape's own axis, scales). Geometry is built along +y round the pivot.
// Units: model pixels (16 per block); file x = -local x, file z = -local z (Bedrock model space faces -z).
export function shapeRig(e, ramp, toThree) {
  const k = 16 * e.size, bones = [{ name: "root", parent: null, pivot: [0, 0, 0], rot: [0, 0, 0], cubes: [] }], parts = [];
  for (const l of e.layers) {
    if (l.type !== "shape" || !l.on) continue;
    const S = SHAPES[l.geom] ? l.geom : "tube";
    const m = buildShape(S, l.params, "up");
    const P = [-l.at[0] * k, l.at[1] * k, -l.at[2] * k];
    const rot = toThree.boneRot(l.axis, l.tilt);
    const outer = `${l.id}_o`, inner = `${l.id}_s`;
    const v = m.v.map(([x, y, z]) => [P[0] - x * k, P[1] + y * k, P[2] - z * k]);
    bones.push({ name: outer, parent: "root", pivot: P, rot, cubes: [] });
    bones.push({ name: inner, parent: outer, pivot: P, rot: [0, 0, 0], cubes: [], mesh: { v, f: m.f, uv: m.uv, region: [0, 0, 1, 1], smooth: true } });
    parts.push({ layer: l, outer, inner });
  }
  return { bones, parts };
}
// the pose of every shape bone at time t (Bedrock animation channels: rotation degrees, position pixels, scale)
export function shapePose(e, parts, t) {
  const pose = {}, k = 16 * e.size;
  for (const p of parts) {
    const s = shapeAt(p.layer, t);
    if (!s) { pose[p.inner] = { rot: [0, 0, 0], pos: [0, 0, 0], scl: [0, 0, 0] }; continue; }
    pose[p.outer] = { rot: [0, 0, 0], pos: [-s.move[0] * k, s.move[1] * k, -s.move[2] * k] };
    pose[p.inner] = { rot: [0, s.spin, 0], pos: [0, 0, 0], scl: [s.radial, s.axial, s.radial] };
  }
  return pose;
}

// ------------------------------------------------------------------ particles: shared numbers for preview + export
export function particleColors(l, ramp) {
  // colour over life: from colorFrom (birth) to colorTo (death) along the ramp; alpha fades in and out
  const stops = [];
  // neutral: dust, rock and smoke stay grey whatever the theme
  const rp = l.neutral ? NEUTRAL : ramp;
  const at = (u) => rampAt(rp, l.colorFrom + (l.colorTo - l.colorFrom) * u);
  const fi = clamp(l.fadeIn, 0, 0.9), fo = clamp(l.fadeOut, 0, 0.99 - fi);
  stops.push([0, at(0), fi > 0 ? 0 : 1]);
  if (fi > 0) stops.push([fi, at(fi), 1]);
  if (fo > 0) stops.push([1 - fo, at(1 - fo), 1]);
  stops.push([1, at(1), fo > 0 ? 0 : 1]);
  return stops;
}
export const ramps = (theme) => (THEMES.find((x) => x.id === theme) || THEMES[0]).c;
export const spriteInfo = (id) => SPRITES[id] || SPRITES.glow;
export { r4 };
