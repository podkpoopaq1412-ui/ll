// Parts added on top of a character (horns, tails, ears, blocks) and animated face frames.
// Every part is a real bone with box-UV cubes, so it exports as plain Bedrock geometry and animates like any bone.
// Its texture area is found automatically below the skin (the texture grows downwards), and painted a base
// colour so it is never invisible (alpha-tested materials drop transparent pixels).
import { uid, isNum, clamp } from "./util.js";

export const PART_KINDS = [
  { id: "horn", label: "เขา" }, { id: "tail", label: "หาง" }, { id: "ear", label: "หู" },
  { id: "wing", label: "ปีก" }, { id: "box", label: "ก้อน" },
];
export const FACE_REGIONS = [
  { id: "eyes", label: "ตา", box: [-4, 26, 4, 29] }, { id: "mouth", label: "ปาก", box: [-4, 24, 4, 26] },
];

const ceil = (x) => Math.max(0, Math.ceil(x - 1e-6));
// box-UV footprint of a cube in texture units
export const footprint = (s) => [2 * (ceil(s[0]) + ceil(s[2])), ceil(s[2]) + ceil(s[1])];

// all UV rectangles already used by part cubes
function usedRects(rig) {
  const out = [];
  for (const p of rig.parts || []) for (const c of p.cubes) { const [w, h] = footprint(c.s); out.push([c.uv[0], c.uv[1], w, h]); }
  return out;
}
const overlap = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

// First free spot for a w x h footprint below the base texture. Grows rig.extH when needed.
export function allocUV(rig, baseW, baseH, w, h, skip = null) {
  const used = usedRects(rig).filter((r) => r !== skip);
  w = Math.min(w, baseW);
  for (let y = baseH; ; y++) {
    for (let x = 0; x + w <= baseW; x++) {
      const r = [x, y, w, h];
      if (!used.some((u) => overlap(u, r))) {
        const need = y + h - baseH;
        if (need > (rig.extH || 0)) rig.extH = Math.ceil(need / 16) * 16;
        return [x, y];
      }
    }
    if (y > baseH + 1024) return [0, baseH];
  }
}

// Presets: bones (parent first) with cubes in absolute model coords, around an anchor on the parent bone.
export function presetBones(kind, side, parent, anchor, name) {
  const s = side === "left" ? 1 : -1;               // file x: + is the character's left
  const [ax, ay, az] = anchor;
  const B = (n, par, pivot, cubes, rot = [0, 0, 0]) => ({ name: n, parent: par, pivot, rot, cubes });
  const C = (o, sz, inf = 0) => ({ o, s: sz, inf });
  if (kind === "horn") return [
    B(`${name}`, parent, [ax + s * 2.5, ay, az], [C([ax + s * 2.5 - 1, ay, az - 1], [2, 3, 2])], [0, 0, s * 20]),
    B(`${name}_tip`, name, [ax + s * 2.5, ay + 3, az], [C([ax + s * 2.5 - 0.5, ay + 3, az - 0.5], [1, 3, 1])], [-15, 0, s * 15]),
  ];
  if (kind === "ear") return [
    B(`${name}`, parent, [ax + s * 3, ay, az], [C([ax + s * 3 - 1.5, ay, az - 0.5], [3, 4, 1])], [0, 0, s * 15]),
  ];
  if (kind === "wing") return [
    B(`${name}`, parent, [ax + s * 1.5, ay, az], [C(s > 0 ? [ax + 1.5, ay - 6, az] : [ax - 13.5, ay - 6, az], [12, 10, 0.5])], [0, s * -25, 0]),
  ];
  if (kind === "tail") {
    const bones = [];
    let prev = parent, z = az;
    for (let i = 0; i < 4; i++) {
      const n = i === 0 ? name : `${name}_${i + 1}`;
      const w = i < 2 ? 2 : 1.5;
      bones.push(B(n, prev, [ax, ay, z], [C([ax - w / 2, ay - w / 2, z], [w, w, 3])], [i === 0 ? -25 : 10, 0, 0]));
      prev = n; z += 3;
    }
    return bones;
  }
  return [B(`${name}`, parent, [ax, ay, az], [C([ax - 1, ay, az - 1], [2, 2, 2])])];
}

// where each preset sits on the vanilla body (absolute model coords)
export function presetAnchor(kind, bones) {
  const has = (n) => bones.some((b) => b.name === n);
  if (kind === "horn" || kind === "ear") return { parent: has("head") ? "head" : bones[0].name, at: [0, kind === "horn" ? 32 : 30, -1] };
  if (kind === "tail") return { parent: has("body") ? "body" : bones[0].name, at: [0, 13, 2] };
  if (kind === "wing") return { parent: has("chest") ? "chest" : has("body") ? "body" : bones[0].name, at: [0, 22, 2] };
  return { parent: bones[0].name, at: [0, 16, 0] };
}

export const KIND_COLOR = { horn: ["#efe6d2", "#b8a888", "#7d6f58"], tail: ["#4a4f5c", "#373b45", "#262931"], ear: ["#d9a98a", "#c4937a", "#a67a63"],
  wing: ["#2f3440", "#262a33", "#1c1f26"], box: ["#9aa3b2", "#7e8796", "#636b78"], face: null };

// Paint a part cube's UV footprint: top face light, sides mid, bottom dark, 1px darker rim.
export function paintCube(g, k, c, kind) {
  const [u, v] = c.uv, [w, h, d] = [ceil(c.s[0]), ceil(c.s[1]), ceil(c.s[2])];
  const col = KIND_COLOR[kind] || KIND_COLOR.box;
  const R = (x, y, ww, hh, f) => { if (ww > 0 && hh > 0) { g.fillStyle = f; g.fillRect(Math.round(x * k), Math.round(y * k), Math.round(ww * k), Math.round(hh * k)); } };
  R(u + d, v, w, d, col[0]); R(u + d + w, v, w, d, col[2]);
  R(u, v + d, 2 * (w + d), h, col[1]);
  // a darker rim at the bottom of the sides gives the part some shape
  if (h >= 2) R(u, v + d + h - Math.max(1 / k, Math.min(1, h * 0.25)), 2 * (w + d), Math.max(1 / k, Math.min(1, h * 0.25)), col[2]);
}

// Copy part of the head's front into a face frame so it starts out matching the skin.
export function copyFaceRegion(g, k, box, uv) {
  const [x0, y0, x1, y1] = box;
  const sx = (8 + (x0 + 4)) * k, sy = (8 + (32 - y1)) * k, w = (x1 - x0) * k, h = (y1 - y0) * k;
  const img = g.getImageData(Math.round(sx), Math.round(sy), Math.round(w), Math.round(h));
  g.putImageData(img, Math.round(uv[0] * k), Math.round(uv[1] * k));
}

// Face frames: flat cards just in front of the head. Frame 1 sits in front, so with no keys only it shows.
export function faceBones(group, region, n) {
  const [x0, y0, x1, y1] = region.box;
  const out = [];
  for (let i = 0; i < n; i++) {
    const z = -4.06 + i * 0.012;
    out.push({ name: `${group}_${i + 1}`, parent: "head", pivot: [0, (y0 + y1) / 2, z], rot: [0, 0, 0],
      cubes: [{ o: [x0, y0, z], s: [x1 - x0, y1 - y0, 0], inf: 0 }] });
  }
  return out;
}

// Which frame of each face group shows at frame t (keys hold until the next one).
export function faceFrameAt(keys, t) {
  let i = 0;
  for (const k of keys || []) { if (k.f <= t + 1e-6) i = k.i; else break; }
  return i;
}

// Pose additions for face groups: scale 1 for the shown frame, 0 for the rest.
export function facePose(rig, expr, t, pose) {
  for (const fg of rig.faces || []) {
    const i = faceFrameAt(expr && expr[fg.id], t);
    fg.bones.forEach((b, j) => { pose[b] = { ...(pose[b] || { rot: [0, 0, 0], pos: [0, 0, 0] }), scl: j === i ? 1 : 0 }; });
  }
  return pose;
}

export function cleanParts(r) {
  const n3 = (v, d) => (Array.isArray(v) && v.length === 3 && v.every(isNum) ? v.map(Number) : [...d]);
  const parts = (Array.isArray(r && r.parts) ? r.parts : []).filter((p) => p && p.name && Array.isArray(p.cubes)).slice(0, 200).map((p) => ({
    id: String(p.id || uid("pt_")), label: String(p.label || p.name).slice(0, 40), kind: PART_KINDS.some((k) => k.id === p.kind) || p.kind === "face" ? p.kind : "box",
    name: String(p.name).replace(/[^\w.-]/g, "_").slice(0, 40), parent: p.parent ? String(p.parent) : null, group: p.group ? String(p.group) : null,
    pivot: n3(p.pivot, [0, 0, 0]), rot: n3(p.rot, [0, 0, 0]),
    cubes: p.cubes.filter((c) => c && Array.isArray(c.o) && Array.isArray(c.s)).slice(0, 16).map((c) => ({
      o: n3(c.o, [0, 0, 0]), s: n3(c.s, [1, 1, 1]).map((x) => clamp(x, 0, 64)), inf: clamp(Number(c.inf) || 0, 0, 4),
      uv: Array.isArray(c.uv) && c.uv.length === 2 ? c.uv.map((x) => Number(x) || 0) : [0, 0] })),
  }));
  const faces = (Array.isArray(r && r.faces) ? r.faces : []).filter((f) => f && f.id && Array.isArray(f.bones)).map((f) => ({
    id: String(f.id), name: String(f.name || f.id).slice(0, 30), region: String(f.region || "eyes"), bones: f.bones.map(String) }));
  return { parts, faces, extH: clamp(Number(r && r.extH) || 0, 0, 2048) };
}

// Make a texture canvas fit the rig (texture grows downwards for parts) and give every part a visible start:
// a part area that is still fully transparent gets its base colour, a face frame gets a copy of the face.
export function prepareTexture(src, def, rig) {
  const k = src.width / def.texW;
  const needH = Math.round(def.texH * k);
  let c = src;
  if (src.height < needH) {
    c = document.createElement("canvas");
    c.width = src.width; c.height = needH;
    c.getContext("2d").drawImage(src, 0, 0);
  }
  const g = c.getContext("2d", { willReadFrequently: true });
  for (const p of (rig && rig.parts) || []) {
    for (const cube of p.cubes) {
      const [w, h] = footprint(cube.s);
      if (!w || !h) continue;
      const x = Math.round(cube.uv[0] * k), y = Math.round(cube.uv[1] * k), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      if (x + W > c.width || y + H > c.height) continue;
      const d = g.getImageData(x, y, W, H).data;
      let any = false;
      for (let i = 3; i < d.length; i += 4) if (d[i]) { any = true; break; }
      if (any) continue;
      if (p.kind === "face") {
        const fg = (rig.faces || []).find((f) => f.id === p.group);
        const reg = FACE_REGIONS.find((r) => r.id === (fg ? fg.region : "eyes"));
        if (reg) copyFaceRegion(g, k, reg.box, cube.uv);
      } else paintCube(g, k, cube, p.kind);
    }
  }
  return c;
}

export function cloneCanvas(src) {
  const c = document.createElement("canvas");
  c.width = src.width; c.height = src.height;
  c.getContext("2d").drawImage(src, 0, 0);
  return c;
}

// quick string hash for rebuild keys
export function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
