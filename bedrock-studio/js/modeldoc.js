// Model projects: a Bedrock geometry you build freely (bones + cubes + one texture), kept apart from animation.
// Pure data here; the Model Studio screen (modeler.js) edits it, and the Animation Studio can use a model as an
// actor's body or as a held item.
import { uid, clamp, isNum, deepClone } from "./util.js";
import { baseRig, FACES, cubeFaces, PLAYER_SCALE, ENTITY_SCALE } from "./rigs.js";
import { FACE_REGIONS, faceBones } from "./parts.js";
import * as ME from "./mesh.js";

export const MODEL_SCHEMA = 1;
const ceil = (x) => Math.max(0, Math.ceil(x - 1e-6));
export const boxFoot = (s) => [2 * (ceil(s[0]) + ceil(s[2])), ceil(s[2]) + ceil(s[1])];
const r4 = (v) => Math.round(v * 10000) / 10000;

// cube kinds decide the starting colours (painted once, then it is the user's texture)
export const CUBE_KINDS = ["box", "horn", "tail", "ear", "wing", "fur", "skin"];

export function newModel(name, tpl = {}) {
  const now = Date.now();
  const m = { schema: MODEL_SCHEMA, kind: "model", id: uid("m_"), name, created: now, modified: now,
    texW: 64, texH: 64, png: null, scale: ENTITY_SCALE, bones: [], faces: [], tpl: tpl.template || "empty" };
  if (tpl.template === "steve" || tpl.template === "alex") {
    const def = baseRig(tpl.template, tpl.joints || {});
    m.scale = PLAYER_SCALE;
    m.bones = def.bones.map((b) => ({ name: b.name, parent: b.parent, pivot: [...b.pivot], rot: [0, 0, 0],
      cubes: b.cubes.map((c) => ({ id: uid("c_"), kind: "skin", o: [...c.o], s: [...c.s], inf: c.inf || 0, ...(c.faces ? { faces: deepClone(c.faces) } : { uv: [...c.uv] }) })) }));
  } else if (tpl.geo) {
    m.texW = tpl.geo.texW; m.texH = tpl.geo.texH; m.png = tpl.png || null;
    m.bones = tpl.geo.bones.map((b) => ({ name: b.name, parent: b.parent, pivot: [...b.pivot], rot: b.rot ? [...b.rot] : [0, 0, 0],
      cubes: b.cubes.map((c) => ({ id: uid("c_"), kind: "box", ...deepClone(c) })), ...(b.mesh ? { mesh: deepClone(b.mesh) } : {}) }));
  } else {
    m.bones = [{ name: "root", parent: null, pivot: [0, 0, 0], rot: [0, 0, 0], cubes: [] }];
  }
  return m;
}

export function normalizeModel(o) {
  const m = { ...newModel(String(o.name || "โมเดล")), ...o };
  m.kind = "model"; m.schema = MODEL_SCHEMA;
  m.texW = clamp(Number(m.texW) || 64, 8, 1024); m.texH = clamp(Number(m.texH) || 64, 8, 4096);
  m.scale = Number(m.scale) > 0 ? Number(m.scale) : ENTITY_SCALE;
  const n3 = (v, d) => (Array.isArray(v) && v.length === 3 && v.every(isNum) ? v.map(Number) : [...d]);
  m.bones = (Array.isArray(m.bones) ? m.bones : []).filter((b) => b && b.name).map((b) => ({
    name: String(b.name), parent: b.parent ? String(b.parent) : null, pivot: n3(b.pivot, [0, 0, 0]), rot: n3(b.rot, [0, 0, 0]),
    cubes: (Array.isArray(b.cubes) ? b.cubes : []).filter((c) => c && Array.isArray(c.o) && Array.isArray(c.s)).map((c) => {
      const x = { id: String(c.id || uid("c_")), kind: CUBE_KINDS.includes(c.kind) ? c.kind : "box", o: n3(c.o, [0, 0, 0]), s: n3(c.s, [1, 1, 1]).map((v) => clamp(v, 0, 256)), inf: Number(c.inf) || 0 };
      if (c.rot && c.rot.some((v) => v)) { x.rot = n3(c.rot, [0, 0, 0]); x.pivot = n3(c.pivot, [x.o[0] + x.s[0] / 2, x.o[1] + x.s[1] / 2, x.o[2] + x.s[2] / 2]); }
      if (c.faces && typeof c.faces === "object") x.faces = c.faces; else { x.uv = Array.isArray(c.uv) ? c.uv.map(Number) : [0, 0]; if (c.mirror) x.mirror = true; }
      if (typeof c.tint === "string" && /^#[0-9a-f]{6}$/i.test(c.tint)) x.tint = c.tint;
      if (c.face) x.face = String(c.face);
      return x;
    }),
    ...(normMesh(b.mesh) ? { mesh: normMesh(b.mesh) } : {}),
  }));
  if (!m.bones.length) m.bones = [{ name: "root", parent: null, pivot: [0, 0, 0], rot: [0, 0, 0], cubes: [] }];
  const names = new Set(m.bones.map((b) => b.name));
  for (const b of m.bones) if (b.parent && (!names.has(b.parent) || b.parent === b.name)) b.parent = null;
  m.faces = (Array.isArray(m.faces) ? m.faces : []).filter((f) => f && f.id && Array.isArray(f.bones) && f.bones.every((n) => names.has(n)));
  return m;
}

export const boneOf = (m, name) => m.bones.find((b) => b.name === name);
// a stored mesh, checked: quads of valid vertex ids, one UV quad per face, a region
function normMesh(x) {
  if (!x || !Array.isArray(x.v) || !Array.isArray(x.f) || !Array.isArray(x.uv) || x.f.length !== x.uv.length || !x.f.length) return null;
  const n = x.v.length;
  if (!x.v.every((p) => Array.isArray(p) && p.length === 3 && p.every(isNum))) return null;
  if (!x.f.every((q) => Array.isArray(q) && q.length === 4 && q.every((i) => Number.isInteger(i) && i >= 0 && i < n))) return null;
  const r = Array.isArray(x.region) && x.region.length === 4 && x.region.every(isNum) ? x.region.map(Number) : [0, 0, 16, 16];
  const out = { v: x.v, f: x.f, uv: x.uv, region: [r[0], r[1], Math.max(1, r[2]), Math.max(1, r[3])], smooth: x.smooth !== false };
  if (typeof x.tint === "string" && /^#[0-9a-f]{6}$/i.test(x.tint)) out.tint = x.tint;
  return out;
}
export const hasMesh = (m, name) => { const b = boneOf(m, name); return !!(b && b.mesh); };
export function cubeById(m, id) { for (const b of m.bones) for (const c of b.cubes) if (c.id === id) return { bone: b, cube: c }; return null; }
export const stats = (m) => ({ bones: m.bones.length, cubes: m.bones.reduce((n, b) => n + b.cubes.length, 0),
  meshes: m.bones.filter((b) => b.mesh).length, faces: m.bones.reduce((n, b) => n + (b.mesh ? b.mesh.f.length : 0), 0) });
export function descendants(m, name) {
  const out = new Set([name]);
  let grew = true;
  while (grew) { grew = false; for (const b of m.bones) if (b.parent && out.has(b.parent) && !out.has(b.name)) { out.add(b.name); grew = true; } }
  return out;
}
export function uniqueName(m, base) {
  const names = new Set(m.bones.map((b) => b.name));
  base = String(base).replace(/[^\w.-]/g, "_") || "bone";
  if (!names.has(base)) return base;
  let i = 2; while (names.has(`${base}_${i}`)) i++;
  return `${base}_${i}`;
}

// Rig description for the viewport (same shape as rigs.js).
export function modelDef(m) {
  return { kind: "custom", texW: m.texW, texH: m.texH, baseTexH: m.texH, scale: m.scale, labels: {}, ik: [], name: m.name,
    bones: m.bones.map((b) => ({ name: b.name, parent: b.parent, pivot: b.pivot, rot: b.rot, cubes: b.cubes, ...(b.mesh ? { mesh: ME.polyJSON(b.mesh, m.texW, m.texH) } : {}) })) };
}

// ------------------------------------------------------------------ texture space
function usedRects(m, skipId, skipBone = null) {
  const out = [];
  for (const b of m.bones) for (const c of b.cubes) {
    if (c.id === skipId) continue;
    if (c.faces) for (const f of FACES) { const r = c.faces[f]; if (r) out.push([Math.min(r[0], r[0] + r[2]), Math.min(r[1], r[1] + r[3]), Math.abs(r[2]), Math.abs(r[3])]); }
    else { const [w, h] = boxFoot(c.s); out.push([c.uv[0], c.uv[1], w, h]); }
  }
  for (const b of m.bones) if (b.mesh && b.name !== skipBone) out.push([...b.mesh.region]);
  return out;
}
const hit = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
// a free spot for the cube's box UV; the texture grows downwards (in steps of 16) when it is full
export function placeUV(m, c) {
  const [w0, h] = boxFoot(c.s), w = Math.min(w0, m.texW);
  const used = usedRects(m, c.id);
  for (let y = 0; y < 4096; y++) for (let x = 0; x + w <= m.texW; x++) {
    const r = [x, y, w, h];
    if (!used.some((u) => hit(u, r))) {
      if (y + h > m.texH) m.texH = Math.ceil((y + h) / 16) * 16;
      c.uv = [x, y]; delete c.faces;
      return c.uv;
    }
  }
  c.uv = [0, m.texH]; m.texH += Math.ceil(h / 16) * 16;
  return c.uv;
}
// a free texture spot for a mesh's region (same rules as cubes)
export function placeRegion(m, bone) {
  const b = boneOf(m, bone), r = b.mesh.region, w = Math.min(Math.ceil(r[2]), m.texW), h = Math.ceil(r[3]);
  const used = usedRects(m, null, bone);
  for (let y = 0; y < 4096; y++) for (let x = 0; x + w <= m.texW; x++) {
    const q = [x, y, w, h];
    if (!used.some((u) => hit(u, q))) { if (y + h > m.texH) m.texH = Math.ceil((y + h) / 16) * 16; b.mesh.region = [x, y, r[2], r[3]]; return b.mesh.region; }
  }
  b.mesh.region = [0, m.texH, r[2], r[3]]; m.texH += Math.ceil(h / 16) * 16;
  return b.mesh.region;
}
// a new bone holding a mesh, its texture spot reserved
export function addMeshBone(m, parent, at, mesh, base = "mesh") {
  const name = uniqueName(m, base);
  m.bones.push({ name, parent: parent || null, pivot: [...at], rot: [0, 0, 0], cubes: [], mesh });
  placeRegion(m, name);
  return name;
}
// keep a resized cube's UV spot when it still fits, otherwise move it
export function fitUV(m, c) {
  if (c.faces) return false;
  const [w, h] = boxFoot(c.s);
  const r = [c.uv[0], c.uv[1], w, h];
  if (r[0] + w <= m.texW && !usedRects(m, c.id).some((u) => hit(u, r))) { if (r[1] + h > m.texH) m.texH = Math.ceil((r[1] + h) / 16) * 16; return false; }
  placeUV(m, c);
  return true;
}

// ------------------------------------------------------------------ edits (all return what the texture needs)
export function addBone(m, parent, at) {
  const name = uniqueName(m, "bone");
  m.bones.push({ name, parent: parent || null, pivot: [...at], rot: [0, 0, 0], cubes: [] });
  return name;
}
export function addCube(m, bone, o, s, kind = "box", extra = {}) {
  const c = { id: uid("c_"), kind, o: o.map(r4), s: s.map(r4), inf: 0, ...extra };
  placeUV(m, c);
  boneOf(m, bone).cubes.push(c);
  return c;
}
// copy: same bone, nudged; returns [[fromUV, toUV, size]] so the texture can be copied
export function duplicateCube(m, id, offset = [1, 0, 0]) {
  const f = cubeById(m, id);
  if (!f) return null;
  const c = deepClone(f.cube);
  c.id = uid("c_"); c.o = c.o.map((v, i) => r4(v + offset[i]));
  if (c.pivot) c.pivot = c.pivot.map((v, i) => r4(v + offset[i]));
  const from = c.faces ? null : [...c.uv];
  if (c.faces) delete c.faces;
  if (!from) c.uv = [0, 0];
  placeUV(m, c);
  f.bone.cubes.push(c);
  return { cube: c, copy: from ? [[from, c.uv, c.s]] : [] };
}
// mirror across x = 0 (left <-> right). Bones in the subtree get mirrored names.
const swapSide = (n) => n.replace(/(right|left|Right|Left|_r\b|_l\b|_r(?=\d)|_l(?=\d))/g, (x) => ({ right: "left", left: "right", Right: "Left", Left: "Right", _r: "_l", _l: "_r" })[x] || x);
export function mirrorCube(m, id) {
  const f = cubeById(m, id);
  if (!f) return null;
  const c = deepClone(f.cube);
  c.id = uid("c_");
  c.o = [r4(-(c.o[0] + c.s[0])), c.o[1], c.o[2]];
  if (c.rot) { c.rot = [c.rot[0], -c.rot[1], -c.rot[2]]; c.pivot = [-c.pivot[0], c.pivot[1], c.pivot[2]]; }
  const from = c.faces ? null : [...c.uv];
  if (c.faces) delete c.faces;
  placeUV(m, c);
  f.bone.cubes.push(c);
  return { cube: c, copy: from ? [[from, c.uv, c.s, true]] : [] };
}
export function mirrorBone(m, name) {
  const sub = [...descendants(m, name)].map((n) => boneOf(m, n));
  const map = {};
  for (const b of sub) map[b.name] = uniqueName(m, swapSide(b.name) === b.name ? `${b.name}_m` : swapSide(b.name));
  const copy = [];
  for (const b of sub) {
    const nb = { name: map[b.name], parent: b.name === name ? b.parent : map[b.parent], pivot: [-b.pivot[0], b.pivot[1], b.pivot[2]], rot: [b.rot[0], -b.rot[1], -b.rot[2]], cubes: [] };
    m.bones.push(nb);
    if (b.mesh) { nb.mesh = ME.mirrorMeshX(b.mesh, 0); const from = [...b.mesh.region]; placeRegion(m, nb.name); copy.push({ region: from, to: nb.mesh.region }); }
    for (const c0 of b.cubes) {
      const c = deepClone(c0);
      c.id = uid("c_");
      c.o = [r4(-(c.o[0] + c.s[0])), c.o[1], c.o[2]];
      if (c.rot) { c.rot = [c.rot[0], -c.rot[1], -c.rot[2]]; c.pivot = [-c.pivot[0], c.pivot[1], c.pivot[2]]; }
      const from = c.faces ? null : [...c.uv];
      if (c.faces) delete c.faces;
      placeUV(m, c);
      nb.cubes.push(c);
      if (from) copy.push([from, c.uv, c.s, true]);
    }
  }
  return { bone: map[name], copy };
}
export function duplicateBone(m, name) {
  const sub = [...descendants(m, name)].map((n) => boneOf(m, n));
  const map = {};
  for (const b of sub) map[b.name] = uniqueName(m, b.name);
  const copy = [];
  for (const b of sub) {
    const nb = { name: map[b.name], parent: b.name === name ? b.parent : map[b.parent], pivot: [...b.pivot], rot: [...b.rot], cubes: [] };
    m.bones.push(nb);
    if (b.mesh) { nb.mesh = ME.cloneMesh(b.mesh); const from = [...b.mesh.region]; placeRegion(m, nb.name); copy.push({ region: from, to: nb.mesh.region }); }
    for (const c0 of b.cubes) {
      const c = deepClone(c0); c.id = uid("c_");
      const from = c.faces ? null : [...c.uv];
      if (c.faces) delete c.faces;
      placeUV(m, c); nb.cubes.push(c);
      if (from) copy.push([from, c.uv, c.s]);
    }
  }
  return { bone: map[name], copy };
}
export function deleteCube(m, id) { for (const b of m.bones) b.cubes = b.cubes.filter((c) => c.id !== id); }
export function deleteBone(m, name) {
  const kill = descendants(m, name);
  m.bones = m.bones.filter((b) => !kill.has(b.name));
  m.faces = m.faces.filter((f) => !f.bones.some((n) => kill.has(n)));
  if (!m.bones.length) m.bones = [{ name: "root", parent: null, pivot: [0, 0, 0], rot: [0, 0, 0], cubes: [] }];
}
// move a bone with everything under it (geometry edit, not animation)
export function translateBone(m, name, d) {
  for (const n of descendants(m, name)) {
    const b = boneOf(m, n);
    b.pivot = b.pivot.map((v, i) => r4(v + d[i]));
    for (const c of b.cubes) { c.o = c.o.map((v, i) => r4(v + d[i])); if (c.pivot) c.pivot = c.pivot.map((v, i) => r4(v + d[i])); }
    if (b.mesh) ME.translateMesh(b.mesh, d);
  }
}

// Scatter copies of a cube around it with small random turns and sizes: clumps of fur, leaves, feathers.
export function scatterCube(m, id, count = 6, spread = 1.5, seed = 1) {
  const f = cubeById(m, id);
  if (!f) return null;
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const src = f.cube, copy = [], made = [];
  for (let i = 0; i < count; i++) {
    const c = deepClone(src); c.id = uid("c_");
    const off = [0, 1, 2].map(() => (rnd() * 2 - 1) * spread);
    c.o = c.o.map((v, j) => r4(v + off[j]));
    const ctr = [0, 1, 2].map((j) => c.o[j] + c.s[j] / 2);
    c.rot = [0, 1, 2].map(() => r4((rnd() * 2 - 1) * 28));
    c.pivot = ctr.map(r4);
    const from = c.faces ? null : [...src.uv];
    if (c.faces) delete c.faces;
    placeUV(m, c);
    f.bone.cubes.push(c); made.push(c);
    if (from) copy.push([from, c.uv, c.s]);
  }
  return { cubes: made, copy };
}

// ------------------------------------------------------------------ presets
// Fluffy tail: a chain of bones, each with a core block and two crossed fur cards around it.
export function addFluffyTail(m, parent, at, segs = 5) {
  let prev = parent, z = at[2];
  const made = [];
  for (let i = 0; i < segs; i++) {
    const name = uniqueName(m, i === 0 ? "tail" : `tail_${i + 1}`);
    const w = Math.max(1, 3 - i * 0.4), L = 3, fw = w + 3 - i * 0.3;
    m.bones.push({ name, parent: prev, pivot: [at[0], at[1], z], rot: [i === 0 ? -30 : 8, 0, 0], cubes: [] });
    addCube(m, name, [at[0] - w / 2, at[1] - w / 2, z], [w, w, L], "tail");
    addCube(m, name, [at[0] - fw / 2, at[1], z - 0.5], [fw, 0, L + 1], "fur");
    addCube(m, name, [at[0], at[1] - fw / 2, z - 0.5], [0, fw, L + 1], "fur");
    made.push(name); prev = name; z += L;
  }
  return made;
}
// A fur card: a flat sheet with see-through strands, crossed with a second one so it looks full from any side.
export function addFurCard(m, bone, at, size = [4, 6], crossed = true) {
  const [w, h] = size;
  const out = [addCube(m, bone, [at[0] - w / 2, at[1], at[2]], [w, h, 0], "fur")];
  if (crossed) out.push(addCube(m, bone, [at[0], at[1], at[2] - w / 2], [0, h, w], "fur"));
  return out;
}

export function addFace(m, region, n) {
  const reg = FACE_REGIONS.find((r) => r.id === region);
  let id = region, i = 2; while (m.faces.some((f) => f.id === id)) id = `${region}${i++}`;
  const bones = faceBones(id, reg, n);
  for (const b of bones) {
    m.bones.push({ name: b.name, parent: "head", pivot: b.pivot, rot: [0, 0, 0], cubes: [] });
    addCube(m, b.name, b.cubes[0].o, b.cubes[0].s, "face", { face: region });
  }
  m.faces.push({ id, name: reg.label, region, bones: bones.map((b) => b.name) });
  return id;
}

// ------------------------------------------------------------------ out
export function geoJSON(m, id) {
  const cube = (c) => {
    const o = { origin: c.o.map(r4), size: c.s.map(r4) };
    if (c.inf) o.inflate = r4(c.inf);
    if (c.rot && c.rot.some((v) => v)) { o.rotation = c.rot.map(r4); o.pivot = (c.pivot || [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2]).map(r4); }
    if (c.faces) { o.uv = {}; const F = cubeFaces(c); for (const f of FACES) if (F[f]) o.uv[f] = { uv: [F[f][0], F[f][1]], uv_size: [F[f][2], F[f][3]] }; }
    else { o.uv = c.uv.map(r4); if (c.mirror) o.mirror = true; }
    return o;
  };
  return { format_version: "1.16.0", "minecraft:geometry": [{
    description: { identifier: id, texture_width: m.texW, texture_height: m.texH, visible_bounds_width: 4, visible_bounds_height: 4, visible_bounds_offset: [0, 1, 0] },
    bones: m.bones.map((b) => ({ name: b.name, ...(b.parent ? { parent: b.parent } : {}), pivot: b.pivot.map(r4), ...(b.rot.some((v) => v) ? { rotation: b.rot.map(r4) } : {}), ...(b.cubes.length ? { cubes: b.cubes.map(cube) } : {}),
      ...(b.mesh ? { poly_mesh: ME.polyJSON(b.mesh, m.texW, m.texH) } : {}) })) }] };
}
// what the Animation Studio stores on an actor or item made from this model
export function asRig(m) {
  return { kind: "custom", src: `model:${m.id}`, faces: deepClone(m.faces),
    geo: { name: `geometry.${m.name}`, texW: m.texW, texH: m.texH, scale: m.scale,
      bones: m.bones.map((b) => ({ name: b.name, parent: b.parent, pivot: [...b.pivot], rot: b.rot.some((v) => v) ? [...b.rot] : null,
        cubes: b.cubes.map((c) => { const x = deepClone(c); delete x.id; delete x.kind; delete x.face; delete x.tint; return x; }),
        ...(b.mesh ? { mesh: ME.polyJSON(b.mesh, m.texW, m.texH) } : {}) })) } };
}

// ------------------------------------------------------------------ shape library
// Every shape is plain cubes (the only thing Bedrock geometry has); round shapes are overlapping turned boxes.
export const PRIMS = [
  { id: "cube", label: "บล็อก", p: { size: 4 } },
  { id: "slab", label: "แผ่น", p: { size: 8, thick: 1 } },
  { id: "pillar", label: "เสา", p: { width: 2, height: 10 } },
  { id: "card", label: "การ์ด", p: { width: 6, height: 6, crossed: 0 } },
  { id: "cylinder", label: "ทรงกระบอก", p: { radius: 3, height: 6, sides: 8 } },
  { id: "sphere", label: "ทรงกลม", p: { radius: 4, layers: 6, sides: 8 } },
  { id: "cone", label: "กรวย", p: { radius: 4, height: 8, steps: 5, sides: 8 } },
  { id: "pyramid", label: "พีระมิด", p: { width: 8, height: 6, steps: 4 } },
  { id: "ring", label: "วงแหวน", p: { radius: 5, thick: 1, segments: 12 } },
  { id: "arc", label: "โค้ง/เขา", p: { radius: 6, angle: 120, segments: 6, start: 2, end: 0.5 } },
];
export const PRIM_LABEL = { size: "ขนาด", thick: "หนา", width: "กว้าง", height: "สูง", radius: "รัศมี", sides: "จำนวนด้าน", layers: "ชั้น", steps: "ขั้น", segments: "ท่อน", angle: "องศาโค้ง", start: "หนาโคน", end: "หนาปลาย", crossed: "ไขว้ (0/1)" };

// cubes for one shape, centred on c (absolute model coords)
export function primCubes(id, p, c) {
  const out = [];
  const box = (ctr, s, rot = null, pivot = null) => {
    const o = [ctr[0] - s[0] / 2, ctr[1] - s[1] / 2, ctr[2] - s[2] / 2];
    const cube = { o: o.map(r4), s: s.map((v) => r4(Math.max(0, v))) };
    if (rot && rot.some((v) => v)) { cube.rot = rot.map(r4); cube.pivot = (pivot || ctr).map(r4); }
    out.push(cube);
  };
  // an n-sided prism around the y axis: n/2 boxes turned by 360/n each
  const prism = (ctr, r, h, n) => {
    n = Math.max(4, Math.round(n / 2) * 2);
    const w = 2 * r * Math.tan(Math.PI / n);
    for (let k = 0; k < n / 2; k++) box(ctr, [w, h, 2 * r], [0, (k * 360) / n, 0]);
  };
  const [x, y, z] = c;
  if (id === "cube") box(c, [p.size, p.size, p.size]);
  else if (id === "slab") box(c, [p.size, p.thick, p.size]);
  else if (id === "pillar") box([x, y + p.height / 2, z], [p.width, p.height, p.width]);
  else if (id === "card") { box(c, [p.width, p.height, 0]); if (p.crossed) box(c, [0, p.height, p.width]); }
  else if (id === "cylinder") prism([x, y + p.height / 2, z], p.radius, p.height, p.sides);
  else if (id === "sphere") {
    const L = Math.max(2, Math.round(p.layers)), dh = (2 * p.radius) / L;
    for (let j = 0; j < L; j++) { const yy = -p.radius + (j + 0.5) * dh; const rr = Math.sqrt(Math.max(0, p.radius * p.radius - yy * yy)); if (rr > 0.2) prism([x, y + p.radius + yy, z], rr, dh, p.sides); }
  } else if (id === "cone") {
    const K = Math.max(2, Math.round(p.steps)), dh = p.height / K;
    for (let j = 0; j < K; j++) prism([x, y + (j + 0.5) * dh, z], Math.max(0.3, p.radius * (1 - j / K)), dh, p.sides);
  } else if (id === "pyramid") {
    const K = Math.max(2, Math.round(p.steps)), dh = p.height / K;
    for (let j = 0; j < K; j++) { const w = Math.max(0.5, p.width * (1 - j / K)); box([x, y + (j + 0.5) * dh, z], [w, dh, w]); }
  } else if (id === "ring") {
    const n = Math.max(6, Math.round(p.segments)), L = 2 * Math.PI * p.radius / n + p.thick * 0.6;
    for (let k = 0; k < n; k++) box([x + p.radius, y, z], [p.thick, p.thick, L], [0, (k * 360) / n, 0], c);
  } else if (id === "arc") {
    // a curve in the x-y plane, thinning from start to end: horns, claws, blades, tails
    const n = Math.max(2, Math.round(p.segments)), A = (p.angle * Math.PI) / 180;
    for (let k = 0; k < n; k++) {
      const a = (A * (k + 0.5)) / n, t = p.start + (p.end - p.start) * (k / Math.max(1, n - 1));
      const L = (A * p.radius) / n + t * 0.5;
      const cx = x + p.radius - p.radius * Math.cos(a), cy = y + p.radius * Math.sin(a);
      box([cx, cy, z], [t, L, t], [0, 0, (a * 180) / Math.PI], [cx, cy, z]);
    }
  }
  return out;
}
// add a shape as its own bone under `parent`, painted with `tint`
export function addPrim(m, id, p, parent, at, tint = null) {
  const name = uniqueName(m, id);
  m.bones.push({ name, parent: parent || null, pivot: [...at], rot: [0, 0, 0], cubes: [] });
  const made = [];
  for (const c of primCubes(id, p, at)) made.push(addCube(m, name, c.o, c.s, id === "card" ? "fur" : "box", { ...(c.rot ? { rot: c.rot, pivot: c.pivot } : {}), ...(tint && id !== "card" ? { tint } : {}) }));
  return { bone: name, cubes: made };
}

// grow a block out of one face of another (same size, same texture)
export function placeOnFace(m, id, face) {
  const f = cubeById(m, id);
  if (!f) return null;
  const axis = { east: 0, west: 0, up: 1, down: 1, north: 2, south: 2 }[face], sign = { east: -1, west: 1, up: 1, down: -1, north: -1, south: 1 }[face];
  const c = deepClone(f.cube);
  c.id = uid("c_");
  const d = [0, 0, 0]; d[axis] = sign * (c.s[axis] || 1);
  c.o = c.o.map((v, i) => r4(v + d[i]));
  if (c.pivot) c.pivot = c.pivot.map((v, i) => r4(v + d[i]));
  const from = c.faces ? null : [...c.uv];
  if (c.faces) delete c.faces;
  placeUV(m, c);
  f.bone.cubes.push(c);
  return { cube: c, copy: from ? [[from, c.uv, c.s]] : [] };
}

// stretch one side of a block: the opposite side stays put
export function stretch(c0, axis, sign, amount, min = 0) {
  const c = deepClone(c0);
  const s = Math.max(min, c0.s[axis] + amount), real = s - c0.s[axis];
  c.s[axis] = r4(s);
  if (sign < 0) c.o[axis] = r4(c0.o[axis] - real);
  if (c.pivot) c.pivot[axis] = r4(c0.pivot[axis] + (sign < 0 ? -real / 2 : real / 2));
  return c;
}
// scale a set of cubes about a point
export function scaleCubes(cubes, ctr, f) {
  for (const c of cubes) {
    c.o = c.o.map((v, i) => r4(ctr[i] + (v - ctr[i]) * f));
    c.s = c.s.map((v) => r4(v * f));
    if (c.inf) c.inf = r4(c.inf * f);
    if (c.pivot) c.pivot = c.pivot.map((v, i) => r4(ctr[i] + (v - ctr[i]) * f));
  }
}
