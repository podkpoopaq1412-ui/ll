// Bring models in from Blockbench: .bbmodel projects and Bedrock .geo.json files, into the rig format of rigs.js.
// The .bbmodel conversion follows Blockbench's own Bedrock export (x mirrored, up/down face UVs flipped).
import { FACES, ENTITY_SCALE } from "./rigs.js";
import { fromPolyJSON } from "./mesh.js";

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const vec = (a, d = [0, 0, 0]) => (Array.isArray(a) && a.length >= 3 ? [num(a[0]), num(a[1]), num(a[2])] : [...d]);

function uniqueNames(bones) {
  const seen = new Map();
  for (const b of bones) {
    let n = String(b.name || "bone").replace(/[^\w.-]/g, "_") || "bone";
    const base = n; let i = 2;
    while (seen.has(n.toLowerCase())) n = `${base}_${i++}`;
    seen.set(n.toLowerCase(), true);
    if (n !== b.name) { for (const c of bones) if (c.parent === b.name) c.parent = n; b.name = n; }
  }
  const names = new Set(bones.map((b) => b.name));
  for (const b of bones) if (b.parent && !names.has(b.parent)) b.parent = null;
  return bones;
}

// ------------------------------------------------------------------ .geo.json (1.8 legacy and 1.12+)
export function parseGeo(json) {
  const out = [];
  const one = (desc, bones) => {
    const g = {
      name: String(desc.identifier || "geometry.model"), texW: num(desc.texture_width ?? desc.texturewidth, 64) || 64, texH: num(desc.texture_height ?? desc.textureheight, 64) || 64,
      scale: ENTITY_SCALE,
      bones: uniqueNames((bones || []).filter((b) => b && b.name).map((b) => ({
        name: String(b.name), parent: b.parent ? String(b.parent) : null, pivot: vec(b.pivot), rot: b.rotation ? vec(b.rotation) : null,
        cubes: (b.cubes || []).map((c) => geoCube(c, b.mirror)).filter(Boolean),
        ...(b.poly_mesh && Array.isArray(b.poly_mesh.polys) && b.poly_mesh.polys.length ? { mesh: fromPolyJSON(b.poly_mesh, num(desc.texture_width ?? desc.texturewidth, 64) || 64, num(desc.texture_height ?? desc.textureheight, 64) || 64) } : {}),
      }))),
    };
    if (g.bones.length) out.push(g);
  };
  if (Array.isArray(json && json["minecraft:geometry"])) for (const g of json["minecraft:geometry"]) one(g.description || {}, g.bones);
  else if (json && typeof json === "object") for (const [k, g] of Object.entries(json)) if (k.startsWith("geometry.") && g) one({ identifier: k.split(":")[0], texturewidth: g.texturewidth, textureheight: g.textureheight }, g.bones);
  return out;
}

function geoCube(c, boneMirror) {
  if (!c) return null;
  const s = vec(c.size);
  const cube = { o: vec(c.origin), s, inf: num(c.inflate) };
  if (c.rotation) { cube.rot = vec(c.rotation); cube.pivot = c.pivot ? vec(c.pivot) : [cube.o[0] + s[0] / 2, cube.o[1] + s[1] / 2, cube.o[2] + s[2] / 2]; }
  if (c.uv && !Array.isArray(c.uv) && typeof c.uv === "object") {
    cube.faces = {};
    for (const f of FACES) {
      const F = c.uv[f];
      if (F && Array.isArray(F.uv)) cube.faces[f] = [num(F.uv[0]), num(F.uv[1]), num((F.uv_size || [])[0]), num((F.uv_size || [])[1])];
    }
  } else {
    cube.uv = Array.isArray(c.uv) ? [num(c.uv[0]), num(c.uv[1])] : [0, 0];
    cube.mirror = c.mirror !== undefined ? !!c.mirror : !!boneMirror;
  }
  return cube;
}

// ------------------------------------------------------------------ .bbmodel
export function parseBBModel(j) {
  if (!j || !Array.isArray(j.elements) || !Array.isArray(j.outliner)) throw new Error("ไม่ใช่ไฟล์ .bbmodel");
  const texW = num(j.resolution && j.resolution.width, 16) || 16, texH = num(j.resolution && j.resolution.height, 16) || 16;
  const els = new Map(j.elements.map((e) => [e.uuid, e]));
  const groups = new Map((j.groups || []).map((g) => [g.uuid, g]));
  const projBox = !!(j.meta && j.meta.box_uv);
  const bones = [];
  let skipped = 0;
  const cube = (e) => {
    if ((e.type || "cube") !== "cube" || !Array.isArray(e.from) || !Array.isArray(e.to)) { skipped++; return null; }
    const from = vec(e.from), to = vec(e.to), s = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const c = { o: [-(from[0] + s[0]), from[1], from[2]], s, inf: num(e.inflate) };
    const r = vec(e.rotation);
    if (r.some((x) => x)) { c.rot = [-r[0], -r[1], r[2]]; const o = vec(e.origin); c.pivot = [-o[0], o[1], o[2]]; }
    const box = e.box_uv !== undefined ? !!e.box_uv : projBox;
    if (box) { c.uv = vec(e.uv_offset, [0, 0, 0]).slice(0, 2); c.mirror = !!e.mirror_uv; }
    else {
      c.faces = {};
      for (const f of FACES) {
        const F = e.faces && e.faces[f];
        if (!F || F.texture === null || F.texture === false || !Array.isArray(F.uv)) continue;
        const [u1, v1, u2, v2] = F.uv.map((x) => num(x));
        c.faces[f] = f === "up" || f === "down" ? [u2, v2, u1 - u2, v1 - v2] : [u1, v1, u2 - u1, v2 - v1];
      }
    }
    return c;
  };
  const walk = (node, parent) => {
    const g = { ...(groups.get(node.uuid) || {}), ...node };
    const o = vec(g.origin), r = vec(g.rotation);
    const b = { name: String(g.name || "bone"), parent, pivot: [-o[0], o[1], o[2]], rot: r.some((x) => x) ? [-r[0], -r[1], r[2]] : null, cubes: [] };
    bones.push(b);
    for (const ch of g.children || []) {
      if (typeof ch === "string") { const e = els.get(ch); const c = e && cube(e); if (c) b.cubes.push(c); }
      else if (ch && typeof ch === "object") walk(ch, b.name);
    }
  };
  const loose = j.outliner.filter((x) => typeof x === "string");
  if (loose.length) bones.push({ name: "root", parent: null, pivot: [0, 0, 0], rot: null, cubes: loose.map((id) => els.get(id)).filter(Boolean).map(cube).filter(Boolean) });
  for (const n of j.outliner) if (n && typeof n === "object") walk(n, null);
  // textures: the first one with pixels
  const texs = (j.textures || []).filter((t) => t && typeof t.source === "string" && t.source.startsWith("data:image"));
  return {
    geo: { name: `geometry.${String(j.name || (j.model_identifier) || "model").replace(/[^\w.-]/g, "_")}`, texW, texH, scale: ENTITY_SCALE, bones: uniqueNames(bones) },
    png: texs[0] ? texs[0].source : null, textures: texs.length, skipped,
  };
}

// One entry point for any picked file. Returns { geo, png?, note? } or throws with a Thai message.
export async function readModelFile(file) {
  const text = await file.text();
  let j;
  try { j = JSON.parse(text); } catch (e) { throw new Error("อ่านไฟล์ไม่ได้ (ไม่ใช่ JSON)"); }
  if (j && Array.isArray(j.elements) && Array.isArray(j.outliner)) {
    const r = parseBBModel(j);
    const notes = [];
    if (r.textures > 1) notes.push(`ไฟล์มี ${r.textures} เท็กซ์เจอร์ ใช้แค่อันแรก`);
    if (r.skipped) notes.push(`ข้าม ${r.skipped} ชิ้นที่ไม่ใช่ลูกบาศก์ (mesh ใช้ในเกมไม่ได้)`);
    if (!r.png) notes.push("ไม่มีเท็กซ์เจอร์ในไฟล์ ใส่ภาพทีหลังได้");
    return { geo: r.geo, png: r.png, note: notes.join(" · ") };
  }
  const list = parseGeo(j);
  if (!list.length) throw new Error("ไม่เจอโมเดลในไฟล์นี้ ต้องเป็น .bbmodel หรือ .geo.json");
  return { geo: list[0], png: null, note: list.length > 1 ? `ไฟล์มี ${list.length} โมเดล ใช้อันแรก (${list[0].name})` : "" };
}
