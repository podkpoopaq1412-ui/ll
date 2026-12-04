// 3D effect shapes as quad meshes (Bedrock poly_mesh draws quads; a triangle is a quad with a repeated corner).
// Units are blocks, local frame: x right, y up, z forward (the way the caster faces). UVs are 0..1, v top-down;
// u runs round the shape, v runs along it, so scrolling v makes energy flow along beams and spirals.
import { rng } from "./sprites.js";

const TAU = Math.PI * 2;
function grid(nu, nv, at, closedU = true) {
  const v = [], f = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) { idx.push([]); for (let i = 0; i <= nu; i++) { idx[j].push(v.length); v.push(at(i / nu, j / nv)); } }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    f.push([idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i]]);
    uv.push([[i / nu, j / nv], [(i + 1) / nu, j / nv], [(i + 1) / nu, (j + 1) / nv], [i / nu, (j + 1) / nv]]);
  }
  void closedU;
  return { v, f, uv };
}

export const SHAPES = {
  // straight or tapering tube along +y: beams, pillars, cones
  tube: { label: "ลำแสง/ทรงกระบอก", p: { radius: 0.5, tip: 1, length: 4, sides: 16, rings: 8 },
    build: (p) => grid(p.sides, p.rings, (u, v) => { const r = p.radius * (1 + (p.tip - 1) * v), a = u * TAU; return [Math.cos(a) * r, v * p.length, Math.sin(a) * r]; }) },
  // a ring round the y axis (lies flat); thickness is the tube radius
  torus: { label: "วงแหวน 3 มิติ", p: { radius: 1.5, thickness: 0.12, sides: 40, rings: 8 },
    build: (p) => grid(p.sides, p.rings, (u, v) => { const a = u * TAU, b = v * TAU, R = p.radius + Math.cos(b) * p.thickness; return [Math.cos(a) * R, Math.sin(b) * p.thickness, Math.sin(a) * R]; }) },
  // an upright band (a short open cylinder): shock walls, barriers
  band: { label: "กำแพงวง", p: { radius: 2, height: 0.6, sides: 40 },
    build: (p) => grid(p.sides, 2, (u, v) => { const a = u * TAU; return [Math.cos(a) * p.radius, (1 - v) * p.height, Math.sin(a) * p.radius]; }) },
  sphere: { label: "ทรงกลม", p: { radius: 1, sides: 20, rings: 12 },
    build: (p) => grid(p.sides, p.rings, (u, v) => { const a = u * TAU, b = v * Math.PI; return [Math.cos(a) * Math.sin(b) * p.radius, Math.cos(b) * p.radius, Math.sin(a) * Math.sin(b) * p.radius]; }) },
  dome: { label: "โดมคลื่น", p: { radius: 2, sides: 24, rings: 8, height: 1 },
    build: (p) => grid(p.sides, p.rings, (u, v) => { const a = u * TAU, b = v * Math.PI / 2; return [Math.cos(a) * Math.sin(b) * p.radius, Math.cos(b) * p.radius * p.height, Math.sin(a) * Math.sin(b) * p.radius]; }) },
  // flat disc on the ground, rings outward (u round, v outward)
  disc: { label: "แผ่นวงกลม", p: { radius: 2, inner: 0, sides: 32, rings: 4 },
    build: (p) => grid(p.sides, p.rings, (u, v) => { const a = u * TAU, r = p.inner + (p.radius - p.inner) * v; return [Math.cos(a) * r, 0, Math.sin(a) * r]; }) },
  // a tube that winds round the y axis: energy streams round a beam, tornado bands
  spiral: { label: "เกลียวพลัง", p: { radius: 0.9, grow: 1, length: 4, turns: 3, thickness: 0.08, sides: 6, steps: 72 },
    build: (p) => grid(p.sides, p.steps, (u, v) => {
      const a = v * p.turns * TAU, R = p.radius * (1 + (p.grow - 1) * v), y = v * p.length;
      const c = [Math.cos(a) * R, y, Math.sin(a) * R];
      // tube frame: radial and tangent-ish
      const rad = [Math.cos(a), 0, Math.sin(a)], b = u * TAU, t = p.thickness * Math.sin(v * Math.PI) ** 0.35;
      return [c[0] + rad[0] * Math.cos(b) * t, c[1] + Math.sin(b) * t, c[2] + rad[2] * Math.cos(b) * t]; }) },
  // a crescent in the x-y plane (a sword slash facing forward); width thins to points at both ends
  crescent: { label: "รอยฟันโค้ง", p: { radius: 2, width: 0.5, arc: 150, steps: 32 },
    build: (p) => grid(p.steps, 2, (u, v) => {
      const a = (u - 0.5) * p.arc * Math.PI / 180 + Math.PI / 2, w = p.width * Math.sin(u * Math.PI) ** 0.8;
      const r = p.radius + (v - 0.5) * w; return [Math.cos(a) * r, Math.sin(a) * r - p.radius * 0.6, 0]; }) },
  // a long diamond (crystals, spikes, swords of light)
  shard: { label: "คริสตัล", p: { radius: 0.25, length: 1.5, sides: 6 },
    build: (p) => grid(p.sides, 2, (u, v) => { const a = u * TAU, r = v === 0.5 ? p.radius : 0, y = v === 0 ? p.length : v === 0.5 ? p.length * 0.22 : 0; return [Math.cos(a) * r, y, Math.sin(a) * r]; }) },
  // a jagged tube (a lightning bolt) from the sky to the ground; seed changes its path
  bolt: { label: "สายฟ้า 3 มิติ", p: { length: 8, thickness: 0.09, zig: 0.6, steps: 14, seed: 1 },
    build: (p) => { const R = rng(p.seed * 977 + 3), path = [];
      for (let i = 0; i <= p.steps; i++) { const k = i / p.steps, s = Math.sin(k * Math.PI); path.push([(R() - 0.5) * p.zig * 2 * s, (1 - k) * p.length, (R() - 0.5) * p.zig * 2 * s]); }
      return grid(6, p.steps, (u, v) => { const i = Math.round(v * p.steps), c = path[i], b = u * TAU, t = p.thickness * (0.6 + 0.4 * (1 - v));
        return [c[0] + Math.cos(b) * t, c[1], c[2] + Math.sin(b) * t]; }); } },
};
export const SHAPE_IDS = Object.keys(SHAPES);

// point the shape's own +y along an axis of the effect: "up" (as built), "fwd" (along the caster's facing),
// "right", or "facing" (the shape's front - built in x-y - turned to face the caster's front)
export function orient(m, axis) {
  if (axis === "fwd") m.v = m.v.map(([x, y, z]) => [x, -z, y]);
  else if (axis === "right") m.v = m.v.map(([x, y, z]) => [y, -x, z]);
  else if (axis === "down") m.v = m.v.map(([x, y, z]) => [x, -y, -z]);
  return m;
}
export function buildShape(id, params, axis = "up") {
  const S = SHAPES[id] || SHAPES.tube;
  const m = S.build({ ...S.p, ...params });
  return orient(m, axis);
}
