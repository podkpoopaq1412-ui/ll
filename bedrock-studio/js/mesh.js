// Smooth models for Bedrock: one poly_mesh per bone, built from quads only (the game draws quads; its triangles
// are broken, MCPE-186053). Pure data, no three.js.
//
// mesh = { v: [[x,y,z]], f: [[a,b,c,d]], uv: [[[u,v] x4]], region: [u,v,w,h], smooth: true, tint }
//   v      vertices in model units, the same space as cube origins (absolute, not relative to the bone)
//   f      quads; corner order goes round the face (counter-clockwise seen from outside)
//   uv     per face corner, 0..1 inside the mesh's own texture region, so the region can move freely
//   region where the mesh's paint lives in the model texture, in texels

const D2R = Math.PI / 180;
const ceil = (x) => Math.max(0, Math.ceil(x - 1e-6));
const r4 = (v) => Math.round(v * 10000) / 10000;
export const MESH_WARN = 6000;

// ------------------------------------------------------------------ small vector helpers
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const vec = { add, sub, mul, dot, cross, len, norm };

export const cloneMesh = (m) => ({ ...m, v: m.v.map((p) => [...p]), f: m.f.map((q) => [...q]), uv: m.uv.map((q) => q.map((p) => [...p])), region: [...m.region] });
export const uniq = (q) => q.filter((x, i) => i === 0 || (x !== q[i - 1] && !(i === q.length - 1 && x === q[0])));

// ------------------------------------------------------------------ building
// Faces of a box in Bedrock box-UV order. TL/TR/BL corners in unit-box coords (-1..1); grid runs s: TL->TR, t: TL->BL.
// The UV rects are the same as a cube's box UV, so a block turned into a mesh keeps its paint exactly.
const BOX_FACES = [
  { n: "up", TL: [-1, 1, 1], TR: [1, 1, 1], BL: [-1, 1, -1], s: 0, t: 2, rect: (w, h, d) => [d, 0, w, d] },
  { n: "down", TL: [-1, -1, -1], TR: [1, -1, -1], BL: [-1, -1, 1], s: 0, t: 2, rect: (w, h, d) => [d + w, 0, w, d] },
  { n: "east", TL: [-1, 1, 1], TR: [-1, 1, -1], BL: [-1, -1, 1], s: 2, t: 1, rect: (w, h, d) => [0, d, d, h] },
  { n: "north", TL: [-1, 1, -1], TR: [1, 1, -1], BL: [-1, -1, -1], s: 0, t: 1, rect: (w, h, d) => [d, d, w, h] },
  { n: "west", TL: [1, 1, -1], TR: [1, 1, 1], BL: [1, -1, -1], s: 2, t: 1, rect: (w, h, d) => [d + w, d, d, h] },
  { n: "south", TL: [1, 1, 1], TR: [-1, 1, 1], BL: [1, -1, 1], s: 0, t: 1, rect: (w, h, d) => [2 * d + w, d, w, h] },
];

// A box surface split into a grid (segs per axis), welded along its edges. Returns unit coords (-1..1) and
// per-corner UVs in texels relative to the region, plus the region size. rects: optional per-face texel rects.
function boxSurface(size, segs, rects = null) {
  const [w, h, d] = size.map(ceil);
  const W = 2 * (w + d), H = d + h;
  const v = [], f = [], uv = [], key = new Map();
  const vid = (p) => {
    const k = p.map((x) => Math.round(x * 1e5)).join(",");
    if (!key.has(k)) { key.set(k, v.length); v.push(p); }
    return key.get(k);
  };
  for (const F of BOX_FACES) {
    const R = rects ? rects[F.n] : F.rect(w, h, d);
    if (!R) continue;
    const ns = Math.max(1, segs[F.s]), nt = Math.max(1, segs[F.t]);
    const ds = sub(F.TR, F.TL), dt = sub(F.BL, F.TL);
    const g = [];
    for (let j = 0; j <= nt; j++) { g.push([]); for (let i = 0; i <= ns; i++) g[j].push(vid(add(add(F.TL, mul(ds, i / ns)), mul(dt, j / nt)))); }
    const U = (i, j) => [R[0] + (R[2] * i) / ns, R[1] + (R[3] * j) / nt];
    for (let j = 0; j < nt; j++) for (let i = 0; i < ns; i++) {
      f.push([g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]);
      uv.push([U(i, j), U(i + 1, j), U(i + 1, j + 1), U(i, j + 1)]);
    }
  }
  return { v, f, uv, W, H };
}

// square -> disc and cube -> sphere maps that keep grids even (no pinched poles, so no triangles anywhere)
const disc = (a, b) => [a * Math.sqrt(Math.max(0, 1 - (b * b) / 2)), b * Math.sqrt(Math.max(0, 1 - (a * a) / 2))];
const ball = ([x, y, z]) => [x * Math.sqrt(Math.max(0, 1 - (y * y) / 2 - (z * z) / 2 + (y * y * z * z) / 3)),
  y * Math.sqrt(Math.max(0, 1 - (z * z) / 2 - (x * x) / 2 + (z * z * x * x) / 3)), z * Math.sqrt(Math.max(0, 1 - (x * x) / 2 - (y * y) / 2 + (x * x * y * y) / 3))];

function finish(S, ctr, half, map, extra = {}) {
  const v = S.v.map((u) => { const q = map ? map(u) : u; return [ctr[0] + q[0] * half[0], ctr[1] + q[1] * half[1], ctr[2] + q[2] * half[2]]; });
  return { v, f: S.f, uv: S.uv.map((q) => q.map((p) => [p[0] / S.W, p[1] / S.H])), region: [0, 0, S.W, S.H], smooth: true, ...extra };
}

export const MESH_PRIMS = [
  { id: "mbox", label: "กล่องเมช", p: { width: 8, height: 8, depth: 8, segs: 4 } },
  { id: "mcyl", label: "ทรงกระบอกเมช", p: { radius: 4, height: 10, sides: 16, rings: 6 } },
  { id: "mball", label: "ทรงกลมเมช", p: { radius: 5, segs: 6 } },
  { id: "mcone", label: "กรวยเมช", p: { radius: 4, height: 10, sides: 16, rings: 6, tip: 0.1 } },
  { id: "mhorn", label: "เขา/หางเมช", p: { radius: 2.5, length: 14, sides: 12, rings: 12, tip: 0.1, bend: 70 } },
  { id: "mplane", label: "แผ่นเมช", p: { width: 10, depth: 10, segs: 5 } },
  { id: "mcanopy", label: "หัวร่ม/โดมเมช", p: { radius: 14, rise: 5, ribs: 16, rings: 6, curve: 1.6, sag: 0.6, scallop: 0.4, thick: 0.1 } },
  { id: "mtorus", label: "ห่วง/วงแหวนเมช", p: { radius: 6, tube: 0.8, sides: 24, rings: 8 } },
  { id: "mhelix", label: "เกลียวพันเมช", p: { radius: 1.4, tube: 0.35, height: 20, turns: 5, sides: 8 } },
  { id: "mribbon", label: "ผ้า/ริบบิ้นเมช", p: { width: 2.5, length: 18, waves: 1.5, amp: 2, twist: 120, thick: 0.08 } },
];
export const MESH_PRIM_LABEL = { width: "กว้าง", height: "สูง", depth: "ลึก", segs: "ช่องตาราง", radius: "รัศมี", sides: "จำนวนด้านรอบ", rings: "ปล้อง", tip: "ปลายเล็กลงเหลือ (0-1)", length: "ยาว", bend: "องศางอ", rise: "ความสูงโดม", ribs: "จำนวนซี่", curve: "ความโค้ง (1 = กรวยตรง)", sag: "แอ่งระหว่างซี่", scallop: "ขอบหยัก (0-1)", thick: "ความหนา", tube: "รัศมีเส้น", turns: "จำนวนรอบ", waves: "จำนวนคลื่น", amp: "แกว่งข้าง", twist: "บิด (องศา)" };

// A primitive centred on c (bottom of tall shapes sits on c). Every face is a quad.
export function primMesh(id, p, c = [0, 0, 0]) {
  const q4 = (n) => Math.max(1, Math.round(n / 4));
  if (id === "mcanopy" || id === "mtorus" || id === "mhelix" || id === "mribbon") return curvedPrim(id, p, c);
  if (id === "mbox") {
    const n = Math.max(1, Math.round(p.segs));
    return finish(boxSurface([p.width, p.height, p.depth], [n, n, n]), [c[0], c[1] + p.height / 2, c[2]], [p.width / 2, p.height / 2, p.depth / 2], null);
  }
  if (id === "mball") {
    const n = Math.max(1, Math.round(p.segs)), d = 2 * p.radius;
    return finish(boxSurface([d, d, d], [n, n, n]), [c[0], c[1] + p.radius, c[2]], [p.radius, p.radius, p.radius], ball);
  }
  if (id === "mcyl" || id === "mcone" || id === "mhorn") {
    const s = q4(p.sides), L = id === "mhorn" ? p.length : p.height, d = 2 * p.radius;
    const M = finish(boxSurface([d, L, d], [s, Math.max(1, Math.round(p.rings)), s]), [c[0], c[1] + L / 2, c[2]], [p.radius, L / 2, p.radius],
      ([a, y, b]) => { const [x, z] = disc(a, b); return [x, y, z]; });
    if (id === "mcone" || id === "mhorn") M.v = deform(M.v, { kind: "taper", axis: 1, amount: Math.max(0.02, Math.min(1, p.tip)) - 1 });
    if (id === "mhorn" && p.bend) M.v = deform(M.v, { kind: "bend", axis: 1, toward: 2, amount: p.bend });
    return M;
  }
  // plane: one grid on the XZ plane, facing up
  const n = Math.max(1, Math.round(p.segs)), w = ceil(p.width), d = ceil(p.depth);
  const v = [], f = [], uv = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) v.push([c[0] - p.width / 2 + (p.width * i) / n, c[1], c[2] + p.depth / 2 - (p.depth * j) / n]);
  const I = (i, j) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    f.push([I(i, j), I(i + 1, j), I(i + 1, j + 1), I(i, j + 1)]);
    uv.push([[i / n, j / n], [(i + 1) / n, j / n], [(i + 1) / n, (j + 1) / n], [i / n, (j + 1) / n]]);
  }
  return { v, f, uv, region: [0, 0, Math.max(1, w), Math.max(1, d)], smooth: true };
}

// ------------------------------------------------------------------ curved shapes: umbrella tops, rings, coils, cloth
// Every one is a closed solid (open surfaces get a real thickness) so it shows from both sides in game too.
const TAU = Math.PI * 2;
// faces must turn outward: face fi is flipped when its normal points against dir (normal as faceNormal() measures it)
function orient(m, fi, dir) {
  const q = m.f[fi], [A, B, C, D] = q.map((i) => m.v[i]);
  let n = cross(sub(C, A), sub(D === C ? B : D, B));
  if (len(n) < 1e-12) n = cross(sub(B, A), sub(C, A));
  if (dot(n, dir) < 0) { m.f[fi] = [...q].reverse(); m.uv[fi] = [...m.uv[fi]].reverse(); }
}
const centre = (m, fi) => { const u = uniq(m.f[fi]); return mul(u.reduce((s, i) => add(s, m.v[i]), [0, 0, 0]), 1 / u.length); };
// a grid P(i, j) -> [x, y, z] (i along u, wraps when wrapU; j along v, open) thickened by t into a closed shell
function shell(P, nu, nv, wrapU, t, region) {
  const cu = wrapU ? nu : nu + 1, v = [], f = [], uv = [];
  const pt = (i, j) => P(wrapU ? ((i % nu) + nu) % nu : Math.max(0, Math.min(nu, i)), Math.max(0, Math.min(nv, j)));
  const nrm = (i, j) => {
    const du = sub(pt(i + 1, j), pt(i - 1, j)), dv = sub(pt(i, j + 1), pt(i, j - 1));
    const n = cross(du, dv), L = len(n);
    return L > 1e-9 ? mul(n, 1 / L) : [0, 1, 0];
  };
  for (const side of [0, 1]) for (let j = 0; j <= nv; j++) for (let i = 0; i < cu; i++) {
    const p = pt(i, j);
    v.push(side ? sub(p, mul(nrm(i, j), t)) : p);
  }
  const V = (side, i, j) => side * (nv + 1) * cu + j * cu + (wrapU ? i % nu : i);
  const quad = (q, w) => { f.push(q); uv.push(w); };
  for (const side of [0, 1]) {
    const v0 = side ? 0.54 : 0, vh = 0.42;   // the two sides sit apart in the texture, so paint on one never spills onto the other
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = V(side, i, j), b = V(side, i + 1, j), c = V(side, i + 1, j + 1), d = V(side, i, j + 1);
      const w = [[i / nu, v0 + (j / nv) * vh], [(i + 1) / nu, v0 + (j / nv) * vh], [(i + 1) / nu, v0 + ((j + 1) / nv) * vh], [i / nu, v0 + ((j + 1) / nv) * vh]];
      if (side) quad([d, c, b, a], [w[3], w[2], w[1], w[0]]); else quad([a, b, c, d], w);
    }
  }
  // the edges between the two sides
  const rimDir = [];
  const rim = (ia, ja, ib, jb, k, n, di, dj) => {
    const a = V(0, ia, ja), b = V(0, ib, jb), c = V(1, ib, jb), d = V(1, ia, ja), u0 = k / n, u1 = (k + 1) / n;
    rimDir[f.length] = sub(mul(add(pt(ia, ja), pt(ib, jb)), 0.5), mul(add(pt(ia + di, ja + dj), pt(ib + di, jb + dj)), 0.5));
    quad([a, d, c, b], [[u0, 0.46], [u0, 0.5], [u1, 0.5], [u1, 0.46]]);
  };
  for (let i = 0; i < nu; i++) { rim(i + 1, 0, i, 0, i, nu, 0, 1); rim(i, nv, i + 1, nv, i, nu, 0, -1); }
  if (!wrapU) for (let j = 0; j < nv; j++) { rim(0, j, 0, j + 1, j, nv, 1, 0); rim(nu, j + 1, nu, j, j, nv, -1, 0); }
  const m = { v, f, uv, region, smooth: true, rimDir };
  // each side faces away from the other side; each edge strip faces away from the surface it closes
  let k = 0;
  for (const side of [0, 1]) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++, k++) {
    const p = v[V(side, i, j)], o = v[V(1 - side, i, j)];
    orient(m, k, sub(p, o));
  }
  for (; k < f.length; k++) orient(m, k, rimDir[k]);
  delete m.rimDir;
  return m;
}
function curvedPrim(id, p, c) {
  const at = (q) => [c[0] + q[0], c[1] + q[1], c[2] + q[2]];
  const reg = (w, hh) => [0, 0, Math.max(4, Math.min(128, Math.ceil(w))), Math.max(4, Math.min(128, Math.ceil(hh)))];
  if (id === "mcanopy") {
    // an umbrella top: ribs from a small crown out to a scalloped rim, panels sagging between the ribs
    const R = p.radius, ribs = Math.max(3, Math.round(p.ribs)), nu = ribs * 4, nv = Math.max(2, Math.round(p.rings)), r0 = Math.max(0.3, R * 0.04);
    const P = (i, j) => {
      const a = (TAU * i) / nu, s = j / nv, panel = (1 - Math.cos(a * ribs)) / 2;   // 0 on a rib, 1 mid-panel
      const r = (r0 + (R - r0) * s) * (1 - p.scallop * 0.12 * panel * s * s * s);
      const y = p.rise * (1 - Math.pow(s, Math.max(0.3, p.curve))) - p.sag * panel * Math.sin(Math.PI * Math.min(1, s * 1.15)) * 0.5;
      return at([Math.cos(a) * r, y, Math.sin(a) * r]);
    };
    return shell(P, nu, nv, true, p.thick, reg(TAU * R / 2, Math.max(32, 2 * R + 8)));
  }
  if (id === "mtorus") {
    const nu = Math.max(6, Math.round(p.sides)), nv = Math.max(3, Math.round(p.rings)), v = [], f = [], uv = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = (TAU * i) / nu, b = (TAU * j) / nv, r = p.radius + p.tube * Math.cos(b);
      v.push(at([Math.cos(a) * r, p.tube * Math.sin(b), Math.sin(a) * r]));
    }
    const I = (i, j) => (i % nu) * nv + (j % nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      f.push([I(i, j), I(i + 1, j), I(i + 1, j + 1), I(i, j + 1)]);
      uv.push([[i / nu, j / nv], [(i + 1) / nu, j / nv], [(i + 1) / nu, (j + 1) / nv], [i / nu, (j + 1) / nv]]);
    }
    const m = { v, f, uv, region: reg(TAU * p.radius / 2, TAU * p.tube + 2), smooth: true };
    for (let k = 0; k < f.length; k++) { const q = centre(m, k), a = Math.atan2(q[2] - c[2], q[0] - c[0]); orient(m, k, sub(q, at([Math.cos(a) * p.radius, 0, Math.sin(a) * p.radius]))); }
    return m;
  }
  if (id === "mhelix") {
    // a cord wound round an upright pole: ends closed
    const nv = Math.max(4, Math.round(p.sides)), nu = Math.max(8, Math.round(p.turns * 16)), v = [], f = [], uv = [];
    const C = (s) => [Math.cos(TAU * p.turns * s) * p.radius, p.height * s, Math.sin(TAU * p.turns * s) * p.radius];
    for (let i = 0; i <= nu; i++) {
      const s = i / nu, o = C(s), T = norm(sub(C(Math.min(1, s + 1e-3)), C(Math.max(0, s - 1e-3)))), N = norm([o[0], 0, o[2]]), B = cross(T, N);
      for (let j = 0; j < nv; j++) { const b = (TAU * j) / nv; v.push(at(add(o, add(mul(N, Math.cos(b) * p.tube), mul(B, Math.sin(b) * p.tube))))); }
    }
    const I = (i, j) => i * nv + (j % nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      f.push([I(i, j), I(i + 1, j), I(i + 1, j + 1), I(i, j + 1)]);
      uv.push([[i / nu, j / nv * 0.9], [(i + 1) / nu, j / nv * 0.9], [(i + 1) / nu, (j + 1) / nv * 0.9], [i / nu, (j + 1) / nv * 0.9]]);
    }
    for (const [i, s] of [[0, 0], [nu, 1]]) {
      const ci = v.length; v.push(at(C(s)));
      for (let j = 0; j < nv; j++) { f.push([ci, I(i, j), I(i, j + 1), ci]); uv.push([[0.5, 0.95], [0.4, 1], [0.6, 1], [0.5, 0.95]]); }
    }
    const m = { v, f, uv, region: reg(Math.min(128, p.turns * TAU * p.radius / 2), TAU * p.tube + 3), smooth: true };
    const body = nu * nv;
    for (let k = 0; k < body; k++) { const i = Math.floor(k / nv); orient(m, k, sub(centre(m, k), at(C((i + 0.5) / nu)))); }
    for (let k = body; k < f.length; k++) orient(m, k, k < body + nv ? sub(at(C(0)), at(C(0.01))) : sub(at(C(1)), at(C(0.99))));
    return m;
  }
  // ribbon: a strip hanging down that sways side to side and twists
  const nu = Math.max(6, Math.round(p.length * 1.5)), W = p.width;
  const P = (i, j) => {
    const s = i / nu, tw = (p.twist * s * Math.PI) / 180, x = p.amp * Math.sin(TAU * p.waves * s), y = -p.length * s;
    const w = (j - 0.5) * W;
    return at([x + Math.cos(tw) * w, y, Math.sin(tw) * w]);
  };
  return shell(P, nu, 1, false, p.thick, reg(p.length, Math.max(16, W * 4 + 8)));
}

// ------------------------------------------------------------------ a block turned into a mesh (keeps its paint)
// Bedrock cube rotation as a matrix in file coordinates (three uses Euler(-rx,-ry,rz) ZYX after mirroring x).
function rotMatrix(r) {
  const [ax, ay, az] = [-r[0] * D2R, -r[1] * D2R, r[2] * D2R];
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(az), sz = Math.sin(az);
  // three.js 'ZYX': M = Rz * Ry * Rx
  const Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]], Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], Rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  const mm = (A, B) => A.map((row, i) => B[0].map((_, j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
  return mm(mm(Rz, Ry), Rx);
}
function rotateFile(p, pivot, M) {
  // mirror x into three space, rotate, mirror back
  const t = [-(p[0] - pivot[0]), p[1] - pivot[1], p[2] - pivot[2]];
  const o = [M[0][0] * t[0] + M[0][1] * t[1] + M[0][2] * t[2], M[1][0] * t[0] + M[1][1] * t[1] + M[1][2] * t[2], M[2][0] * t[0] + M[2][1] * t[1] + M[2][2] * t[2]];
  return [pivot[0] - o[0], pivot[1] + o[1], pivot[2] + o[2]];
}
// turn a point the way a cube's rotation channel would turn it (degrees, about pivot)
export const rotatePoint = (p, pivot, rot) => rotateFile(p, pivot, rotMatrix(rot));
// faces: the cube's six UV rects in texels ({up:[u,v,w,h], ...}, w/h may be negative for flipped faces)
export function cubeToMesh(c, faces, segs) {
  const inf = c.inf || 0, size = c.s.map((x) => x + 2 * inf);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of Object.values(faces)) if (r && (r[2] || r[3])) { x0 = Math.min(x0, r[0], r[0] + r[2]); y0 = Math.min(y0, r[1], r[1] + r[3]); x1 = Math.max(x1, r[0], r[0] + r[2]); y1 = Math.max(y1, r[1], r[1] + r[3]); }
  if (!(x1 > x0)) { x0 = 0; y0 = 0; x1 = 1; y1 = 1; }
  const rel = {};
  for (const [k, r] of Object.entries(faces)) if (r && (r[2] || r[3])) rel[k] = [r[0] - x0, r[1] - y0, r[2], r[3]];
  const S = boxSurface(size, segs, rel);
  S.W = x1 - x0; S.H = y1 - y0;
  const ctr = [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2];
  const M = finish(S, ctr, size.map((x) => x / 2), null);
  M.region = [x0, y0, x1 - x0, y1 - y0];
  M.smooth = false;
  if (c.rot && c.rot.some((x) => x)) { const R = rotMatrix(c.rot), pv = c.pivot || ctr; M.v = M.v.map((p) => rotateFile(p, pv, R)); }
  return M;
}

// ------------------------------------------------------------------ topology
export function edgesOf(m) {
  const E = new Map();
  m.f.forEach((q, fi) => {
    const u = uniq(q);
    for (let i = 0; i < u.length; i++) {
      const a = u[i], b = u[(i + 1) % u.length];
      if (a === b) continue;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!E.has(k)) E.set(k, { a: Math.min(a, b), b: Math.max(a, b), faces: [] });
      E.get(k).faces.push(fi);
    }
  });
  return E;
}
export function neighbours(m) {
  const N = m.v.map(() => new Set());
  for (const e of edgesOf(m).values()) { N[e.a].add(e.b); N[e.b].add(e.a); }
  return N.map((s) => [...s]);
}
export function faceNormal(m, q) {
  const [a, b, c, d] = q.map((i) => m.v[i]);
  const n = cross(sub(c, a), sub(d === c ? b : d, b));
  return len(n) > 1e-12 ? norm(n) : norm(cross(sub(b, a), sub(c, a)));
}
export function vertexNormals(m) {
  const N = m.v.map(() => [0, 0, 0]);
  for (const q of m.f) {
    const [a, b, c, d] = q.map((i) => m.v[i]);
    const n = cross(sub(c, a), sub(d, b));            // area-weighted
    for (const i of new Set(q)) N[i] = add(N[i], n);
  }
  return N.map((n) => (len(n) > 1e-12 ? norm(n) : [0, 1, 0]));
}
export const bounds = (V, idx = null) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of idx || V.keys()) { const p = V[i]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
  return { lo, hi, ctr: lo.map((x, k) => (x + hi[k]) / 2), size: lo.map((x, k) => hi[k] - x) };
};

// ------------------------------------------------------------------ Bedrock poly_mesh out
// Checked in game (Mesh Lab v1, Dec 2026): pixel UVs ("normalized_uvs": false) come out wrong, and 0..1 UVs count v
// from the BOTTOM of the texture (like Blender). So meshes are written with normalized UVs, v flipped.
// dstW/dstH: the size of the texture the mesh ends up on (an atlas can be bigger than the model's own texture).
export function polyJSON(m, texW, texH, { at = null, k = 1, uOff = 0, dstW = texW, dstH = texH } = {}) {
  const T = (p) => (at ? [at[0] + p[0] * k, at[1] + p[1] * k, at[2] + p[2] * k] : p);
  const positions = m.v.map((p) => T(p).map(r4));
  let normals, nIdx;
  if (m.smooth !== false) { normals = vertexNormals(m).map((n) => n.map(r4)); nIdx = (fi, vi) => vi; }
  else { normals = m.f.map((q) => faceNormal(m, q).map(r4)); nIdx = (fi) => fi; }
  const uvs = [], key = new Map();
  const [ru, rv, rw, rh] = m.region;
  const uvIdx = (p) => {
    const u = [Math.round(((ru + p[0] * rw + uOff) / dstW) * 1e6) / 1e6, Math.round((1 - (rv + p[1] * rh) / dstH) * 1e6) / 1e6];
    const kk = `${u[0]},${u[1]}`;
    if (!key.has(kk)) { key.set(kk, uvs.length); uvs.push(u); }
    return key.get(kk);
  };
  const polys = m.f.map((q, fi) => q.map((vi, c) => [vi, nIdx(fi, vi), uvIdx(m.uv[fi][c])]));
  return { normalized_uvs: true, positions, normals, uvs, polys };
}
// either form (editable mesh or poly_mesh JSON) as poly_mesh JSON
export const asPoly = (x, texW, texH) => (x && x.polys ? x : x && x.f ? polyJSON(x, texW, texH) : null);
// a poly_mesh read from a .geo.json back into an editable mesh (triangles become quads with a repeated corner)
export function fromPolyJSON(pm, texW, texH) {
  const P = pm.positions || [], U = pm.uvs || [], nrm = !!pm.normalized_uvs;
  const v = P.map((p) => [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0]);
  const f = [], uvT = [];
  for (const poly of Array.isArray(pm.polys) ? pm.polys : []) {
    if (!Array.isArray(poly) || poly.length < 3) continue;
    const c = poly.slice(0, 4);
    if (c.length === 3) c.push(c[2]);
    if (!c.every((x) => Array.isArray(x) && v[x[0]])) continue;
    f.push(c.map((x) => x[0]));
    uvT.push(c.map((x) => { const u = U[x[2]] || [0, 0]; return nrm ? [u[0] * texW, (1 - u[1]) * texH] : [Number(u[0]) || 0, Number(u[1]) || 0]; }));
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of uvT) for (const [x, y] of q) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (!(x1 > x0)) { x0 = 0; x1 = 1; } if (!(y1 > y0)) { y0 = 0; y1 = 1; }
  x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.ceil(x1); y1 = Math.ceil(y1);
  return { v, f, uv: uvT.map((q) => q.map(([x, y]) => [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)])), region: [x0, y0, x1 - x0, y1 - y0], smooth: true };
}

// ------------------------------------------------------------------ edits
// Catmull-Clark (smooth) or plain split: every quad becomes four. Open edges and plane corners keep their shape.
export function subdivide(m, smooth = true) {
  const V = m.v, E = edgesOf(m);
  const fp = m.f.map((q) => { const u = uniq(q); return mul(u.reduce((s, i) => add(s, V[i]), [0, 0, 0]), 1 / u.length); });
  const ep = new Map();
  for (const [k, e] of E) {
    const mid = mul(add(V[e.a], V[e.b]), 0.5);
    ep.set(k, smooth && e.faces.length === 2 ? mul(add(add(V[e.a], V[e.b]), add(fp[e.faces[0]], fp[e.faces[1]])), 0.25) : mid);
  }
  let nv = V.map((p) => [...p]);
  if (smooth) {
    const vf = V.map(() => []), ve = V.map(() => []);
    m.f.forEach((q, fi) => { for (const i of new Set(q)) vf[i].push(fi); });
    for (const e of E.values()) { ve[e.a].push(e); ve[e.b].push(e); }
    nv = V.map((P, i) => {
      const edges = ve[i], bnd = edges.filter((e) => e.faces.length === 1);
      if (bnd.length >= 2) {
        if (vf[i].length === 1) return [...P];   // corner of an open sheet
        const nb = bnd.map((e) => V[e.a === i ? e.b : e.a]);
        return add(mul(P, 0.75), mul(add(nb[0], nb[1]), 0.125));
      }
      const n = vf[i].length;
      if (n < 3) return [...P];
      const F = mul(vf[i].reduce((s, fi) => add(s, fp[fi]), [0, 0, 0]), 1 / n);
      const R = mul(edges.reduce((s, e) => add(s, mul(add(V[e.a], V[e.b]), 0.5)), [0, 0, 0]), 1 / edges.length);
      return mul(add(add(F, mul(R, 2)), mul(P, n - 3)), 1 / n);
    });
  }
  const out = { ...m, v: nv, f: [], uv: [], region: [...m.region] };
  const eIdx = new Map(), fIdx = [];
  for (const [k, p] of ep) { eIdx.set(k, out.v.length); out.v.push(p); }
  fp.forEach((p) => { fIdx.push(out.v.length); out.v.push(p); });
  const ek = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  m.f.forEach((q, fi) => {
    // corners without repeats (a quad with a repeated corner is a triangle: 3 new quads)
    const cs = [], us = [];
    q.forEach((vi, c) => { if (!cs.length || (vi !== cs[cs.length - 1] && !(c === q.length - 1 && vi === cs[0]))) { cs.push(vi); us.push(m.uv[fi][c]); } });
    const n = cs.length;
    if (n < 3) return;
    const uc = [us.reduce((s, u) => s + u[0], 0) / n, us.reduce((s, u) => s + u[1], 0) / n];
    for (let i = 0; i < n; i++) {
      const a = cs[i], b = cs[(i + 1) % n], z = cs[(i + n - 1) % n];
      out.f.push([a, eIdx.get(ek(a, b)), fIdx[fi], eIdx.get(ek(z, a))]);
      out.uv.push([us[i], lerp2(us[i], us[(i + 1) % n], 0.5), uc, lerp2(us[i], us[(i + n - 1) % n], 0.5)]);
    }
  });
  return out;
}

// Push whole faces out along their normal. Returns the new vertex ids (they become the selection).
export function extrude(m, faceIds, dist = 1) {
  const sel = new Set(faceIds);
  if (!sel.size) return { mesh: m, moved: [] };
  const out = cloneMesh(m);
  const verts = new Set(); for (const fi of sel) for (const i of m.f[fi]) verts.add(i);
  // direction: average normal of the faces each vertex touches
  const dir = new Map();
  for (const fi of sel) { const n = faceNormal(m, m.f[fi]); for (const i of new Set(m.f[fi])) dir.set(i, add(dir.get(i) || [0, 0, 0], n)); }
  const map = new Map();
  for (const i of verts) { map.set(i, out.v.length); out.v.push(add(m.v[i], mul(norm(dir.get(i)), dist))); }
  // boundary edges of the selected region, kept in each face's winding
  const E = edgesOf(m), cnt = new Map(), walk = [];
  for (const fi of sel) {
    const u = uniq(m.f[fi]);
    for (let i = 0; i < u.length; i++) {
      const a = u[i], b = u[(i + 1) % u.length], k = a < b ? `${a}_${b}` : `${b}_${a}`;
      const inside = E.get(k).faces.filter((x) => sel.has(x)).length;
      if (inside === 1) { const c = m.f[fi].indexOf(a), d = m.f[fi].indexOf(b); walk.push({ a, b, ua: m.uv[fi][c], ub: m.uv[fi][d] }); }
      cnt.set(k, inside);
    }
  }
  for (const fi of sel) out.f[fi] = m.f[fi].map((i) => map.get(i));
  for (const e of walk) {
    // side wall: the outside neighbour runs b->a and the moved face a'->b', so the wall is a, b, b', a'
    out.f.push([e.a, e.b, map.get(e.b), map.get(e.a)]);
    out.uv.push([e.ua, e.ub, e.ub, e.ua]);
  }
  return { mesh: out, moved: [...map.values()] };
}
export const facesOf = (m, vsel) => m.f.map((q, fi) => (q.every((i) => vsel.has(i)) ? fi : -1)).filter((x) => x >= 0);

// Weights for soft (proportional) editing: 1 on the selection, fading to 0 at `radius` model units away.
export function softWeights(V, sel, radius) {
  const W = new Float32Array(V.length);
  const S = [...sel];
  if (!S.length) return W;
  for (const i of S) W[i] = 1;
  if (!(radius > 0)) return W;
  const b = bounds(V, S), R2 = radius * radius;
  for (let i = 0; i < V.length; i++) {
    if (W[i] === 1) continue;
    const p = V[i];
    if (p[0] < b.lo[0] - radius || p[0] > b.hi[0] + radius || p[1] < b.lo[1] - radius || p[1] > b.hi[1] + radius || p[2] < b.lo[2] - radius || p[2] > b.hi[2] + radius) continue;
    let best = R2;
    for (const j of S) { const q = V[j], dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 < best) best = d2; }
    if (best < R2) W[i] = 0.5 * (1 + Math.cos((Math.PI * Math.sqrt(best)) / radius));
  }
  return W;
}
// weights around a point (sculpt brush)
export function brushWeights(V, at, radius) {
  const W = new Float32Array(V.length), R2 = radius * radius;
  for (let i = 0; i < V.length; i++) {
    const p = V[i], dx = p[0] - at[0], dy = p[1] - at[1], dz = p[2] - at[2], d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < R2) W[i] = 0.5 * (1 + Math.cos((Math.PI * Math.sqrt(d2)) / radius));
  }
  return W;
}

// Bend / twist / taper along an axis of the shape (or of the weighted part). amount: degrees, degrees, tip scale - 1.
// The low end of the axis stays put; `toward` is the axis a bend curls toward.
export function deform(V, { kind, axis = 1, toward = 2, amount = 0, weights = null, lo = null, hi = null }) {
  if (!amount) return V.map((p) => [...p]);
  const idx = weights ? [...V.keys()].filter((i) => weights[i] > 0) : null;
  const B = bounds(V, idx && idx.length ? idx : null);
  const a0 = lo ?? B.lo[axis], L = Math.max(1e-6, (hi ?? B.hi[axis]) - a0);
  const ctr = B.ctr;
  const other = [0, 1, 2].filter((k) => k !== axis);
  const tw = other.includes(toward) ? toward : other[1];
  return V.map((p, i) => {
    const w = weights ? weights[i] : 1;
    if (!w) return [...p];
    const s = Math.min(1, Math.max(0, (p[axis] - a0) / L)), q = [...p];
    if (kind === "bend") {
      const th = amount * D2R * w, R = L / th, along = s * L, b = p[tw] - ctr[tw];
      const phi = along / R, r = R - b;
      q[axis] = a0 + r * Math.sin(phi);
      q[tw] = ctr[tw] + R - r * Math.cos(phi);
      if (p[axis] > a0 + L) { // beyond the bent part: carry on straight along the last direction
        const extra = p[axis] - (a0 + L), e = [0, 0, 0]; e[axis] = Math.cos(phi); e[tw] = Math.sin(phi);
        q[axis] += extra * e[axis]; q[tw] += extra * e[tw];
      }
    } else if (kind === "twist") {
      const ang = amount * D2R * s * w, x = p[other[0]] - ctr[other[0]], y = p[other[1]] - ctr[other[1]];
      q[other[0]] = ctr[other[0]] + x * Math.cos(ang) - y * Math.sin(ang);
      q[other[1]] = ctr[other[1]] + x * Math.sin(ang) + y * Math.cos(ang);
    } else if (kind === "taper") {
      const k = 1 + amount * s * w;
      for (const o of other) q[o] = ctr[o] + (p[o] - ctr[o]) * k;
    }
    return q;
  });
}

// Laplacian smoothing: each vertex moves toward the middle of its neighbours by strength * weight
export function relax(V, N, weights, strength = 0.5, iters = 1) {
  let cur = V.map((p) => [...p]);
  for (let it = 0; it < iters; it++) {
    const next = cur.map((p) => [...p]);
    for (let i = 0; i < cur.length; i++) {
      const w = weights ? weights[i] : 1;
      if (!w || !N[i].length) continue;
      const avg = mul(N[i].reduce((s, j) => add(s, cur[j]), [0, 0, 0]), 1 / N[i].length);
      next[i] = add(cur[i], mul(sub(avg, cur[i]), strength * w));
    }
    cur = next;
  }
  return cur;
}

// vertex i -> its mirror across x = px (or -1). Exact for meshes built symmetric; tolerance 0.02 units.
export function mirrorMap(V, px) {
  const key = (p) => `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)},${Math.round(p[2] * 50)}`;
  const at = new Map();
  V.forEach((p, i) => at.set(key(p), i));
  return V.map((p) => { const j = at.get(key([2 * px - p[0], p[1], p[2]])); return j === undefined ? -1 : j; });
}

export function deleteFaces(m, faceIds) {
  const kill = new Set(faceIds);
  const out = { ...m, f: m.f.filter((_, i) => !kill.has(i)), uv: m.uv.filter((_, i) => !kill.has(i)) };
  return compact(out);
}
// drop vertices no face uses
export function compact(m) {
  const used = new Set(); for (const q of m.f) for (const i of q) used.add(i);
  const map = new Map(), v = [];
  m.v.forEach((p, i) => { if (used.has(i)) { map.set(i, v.length); v.push(p); } });
  return { ...m, v, f: m.f.map((q) => q.map((i) => map.get(i))) };
}
export function mirrorMeshX(m, px) {
  const out = cloneMesh(m);
  out.v = out.v.map((p) => [2 * px - p[0], p[1], p[2]]);
  out.f = out.f.map((q) => [q[0], q[3], q[2], q[1]]);
  out.uv = out.uv.map((q) => [q[0], q[3], q[2], q[1]]);
  return out;
}
export function translateMesh(m, d) { m.v = m.v.map((p) => add(p, d)); }
export const meshStats = (m) => ({ verts: m.v.length, faces: m.f.length });
