// Export pieces for extra actors and held items.
// - Each extra actor becomes a small custom entity (its own geometry, texture and animation). The skill script
//   spawns it next to the player, plays its animation, then removes it. Movement comes from its root bone keys.
// - Items carried by an actor are merged into that actor's geometry; their textures go into one atlas with the skin.
// - The player's held item becomes an attachable on the skill item, bound to the right hand like any held item.
import { rigDef, cubeFaces, FACES, PLAYER_SCALE } from "./rigs.js";
import { loadTexture, defaultSkin, placeholderTexture } from "./skin.js";
import { prepareTexture } from "./parts.js";
import { asPoly } from "./mesh.js";

const tkey = (t) => { const r = Math.round(t * 10000) / 10000; return Number.isInteger(r) ? r.toFixed(1) : String(r); };

// Face frames: scale 1 on the frame that shows, 0 on the others, switching instantly (pre/post) at each key.
function faceChannels(a, fps) {
  const out = {};
  for (const fg of a.rig.faces || []) {
    const keys = (a.expr && a.expr[fg.id]) || [];
    if (!keys.length) continue;
    fg.bones.forEach((b, j) => {
      const sc = {};
      let prev = null;
      const first = keys[0].f > 0 ? [{ f: 0, i: 0 }, ...keys] : keys;
      for (const k of first) {
        const v = k.i === j ? 1 : 0;
        if (prev === null) sc[tkey(k.f / fps)] = [v, v, v];
        else if (v !== prev) sc[tkey(k.f / fps)] = { pre: [prev, prev, prev], post: [v, v, v] };
        prev = v;
      }
      out[b] = { scale: sc };
    });
  }
  return out;
}

const r4 = (v) => Math.round(v * 10000) / 10000;
const v3 = (a) => a.map(r4);

// One cube as geometry JSON. uOff shifts per-face UVs into an atlas; box UV is kept when nothing changes it.
function cubeJSON(c, { uOff = 0, at = null, k = 1 } = {}) {
  const T = (p) => (at ? [at[0] + p[0] * k, at[1] + p[1] * k, at[2] + p[2] * k] : p);
  const out = { origin: v3(T(c.o)), size: v3(c.s.map((x) => x * k)) };
  if (c.inf) out.inflate = r4(c.inf * k);
  if (c.rot && c.rot.some((x) => x)) { out.rotation = v3(c.rot); out.pivot = v3(T(c.pivot || [c.o[0] + c.s[0] / 2, c.o[1] + c.s[1] / 2, c.o[2] + c.s[2] / 2])); }
  if (!c.faces && !uOff && k === 1) { out.uv = v3(c.uv || [0, 0]); if (c.mirror) out.mirror = true; return out; }
  const F = cubeFaces(c);
  out.uv = {};
  for (const f of FACES) if (F[f] && (F[f][2] || F[f][3])) out.uv[f] = { uv: [r4(F[f][0] + uOff), r4(F[f][1])], uv_size: [r4(F[f][2]), r4(F[f][3])] };
  return out;
}

// A bone's smooth mesh as poly_mesh JSON, moved like cubeJSON moves cubes (items: grip offset, scale, atlas shift).
// UVs end up normalized to the texture the geometry uses (dstW x dstH), v counted from the bottom.
function polyOut(mesh, texW, texH, { uOff = 0, at = null, k = 1, dstW = texW, dstH = texH } = {}) {
  const pm = asPoly(mesh, texW, texH);
  if (!pm || !pm.polys || !pm.polys.length) return null;
  const T = (p) => (at ? [at[0] + p[0] * k, at[1] + p[1] * k, at[2] + p[2] * k] : p);
  const px = (u) => (pm.normalized_uvs ? [u[0] * texW, (1 - u[1]) * texH] : [u[0], u[1]]);   // to texels, top-down
  const uv = (u) => { const t = px(u); return [Math.round(((t[0] + uOff) / dstW) * 1e6) / 1e6, Math.round((1 - t[1] / dstH) * 1e6) / 1e6]; };
  return { normalized_uvs: true, positions: pm.positions.map((p) => v3(T(p))), normals: pm.normals || [], uvs: (pm.uvs || []).map(uv), polys: pm.polys };
}

// Item bones moved into the carrier's model space under one wrapper bone (pivot = grip point, rotation = item angle).
function itemBones(it, prefix, parent, uOff, binding = null, dst = null) {
  const wrap = { name: prefix, pivot: v3(it.at), rotation: v3(it.rot) };
  if (parent) wrap.parent = parent;
  if (binding) wrap.binding = binding;
  const out = [wrap];
  const k = it.scale || 1;
  for (const b of it.geo.bones) {
    const nb = { name: `${prefix}_${b.name}`, parent: b.parent ? `${prefix}_${b.parent}` : prefix,
      pivot: v3([it.at[0] + b.pivot[0] * k, it.at[1] + b.pivot[1] * k, it.at[2] + b.pivot[2] * k]) };
    if (b.rot && b.rot.some((x) => x)) nb.rotation = v3(b.rot);
    if (b.cubes.length) nb.cubes = b.cubes.map((c) => cubeJSON(c, { uOff, at: it.at, k }));
    const pm = b.mesh && polyOut(b.mesh, it.geo.texW, it.geo.texH, { uOff, at: it.at, k, dstW: dst ? dst[0] : it.geo.texW, dstH: dst ? dst[1] : it.geo.texH });
    if (pm) nb.poly_mesh = pm;
    out.push(nb);
  }
  return out;
}

function geometryJSON(id, texW, texH, bones, bounds = 4) {
  return { format_version: "1.16.0", "minecraft:geometry": [{
    description: { identifier: id, texture_width: r4(texW), texture_height: r4(texH), visible_bounds_width: bounds, visible_bounds_height: bounds, visible_bounds_offset: [0, 1, 0] },
    bones }] };
}

const baseBones = (def, dst = null) => def.bones.map((b) => {
  const o = { name: b.name, pivot: v3(b.pivot) };
  if (b.parent) o.parent = b.parent;
  if (b.rot && b.rot.some((x) => x)) o.rotation = v3(b.rot);
  if (b.cubes.length) o.cubes = b.cubes.map((c) => cubeJSON(c));
  const pm = b.mesh && polyOut(b.mesh, def.texW, def.texH, dst ? { dstW: dst[0], dstH: dst[1] } : {});
  if (pm) o.poly_mesh = pm;
  return o;
});

async function imageOf(png, skin, fallback) {
  if (png) { try { return await loadTexture(png, { skin }); } catch (e) { } }
  return fallback();
}

// Skin + item textures side by side. Items are resampled so one of their UV units = one unit of the skin.
function atlas(base, texW, texH, items) {
  const k = base.width / texW;
  let wPx = base.width, hPx = base.height, u = texW;
  const offs = [];
  for (const it of items) { offs.push(u); u += it.texW; wPx += Math.round(it.texW * k); hPx = Math.max(hPx, Math.round(it.texH * k)); }
  const c = document.createElement("canvas");
  c.width = wPx; c.height = hPx;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(base, 0, 0);
  items.forEach((it, i) => g.drawImage(it.canvas, Math.round(offs[i] * k), 0, Math.round(it.texW * k), Math.round(it.texH * k)));
  return { canvas: c, texW: u, texH: hPx / k, offs };
}

// How far root keys move an actor away from where it spawned (blocks), for its render bounds.
function reach(a) {
  let m = 0;
  for (const t of Object.values(a.tracks)) for (const key of t.pos) m = Math.max(m, ...key.v.map((x) => Math.abs(x) / 16));
  return m;
}

// ctx: { add, json, RP, BP, NS, n, canvasPNG, animJSON(tracks, id, allow, hold) }
export async function buildActors(p, ctx) {
  const { add, json, RP, BP, NS, n, canvasPNG } = ctx;
  const out = { actors: [], hold: null };
  let idx = 0;
  for (const a of p.actors) {
    if (a.role === "player") continue;
    idx++;
    const def = rigDef(a.rig), tag = `${n.tag}_a${idx}`, type = `${NS}:${tag}`, geoId = `geometry.${NS}.${tag}`;
    const skin = prepareTexture(await imageOf(a.skin.png, a.rig.kind !== "custom", () => (a.rig.kind === "custom" ? placeholderTexture(def.texW, def.baseTexH) : defaultSkin(def.slim))), def, a.rig);
    const its = [];
    for (const it of a.items) its.push({ it, texW: it.geo.texW, texH: it.geo.texH, canvas: await imageOf(it.png, false, () => placeholderTexture(it.geo.texW, it.geo.texH)) });
    const at = atlas(skin, def.texW, def.texH, its);
    const bones = baseBones(def, [at.texW, at.texH]);
    const names = new Set(def.bones.map((b) => b.name));
    its.forEach(({ it }, i) => bones.push(...itemBones(it, `item${i + 1}`, names.has(it.bone) ? it.bone : def.bones[0].name, at.offs[i], null, [at.texW, at.texH])));
    const bounds = Math.ceil(4 + 2 * reach(a) + Math.max(0, ...a.items.map((it) => it.scale * 2)));
    add(`${RP}/models/entity/${tag}.geo.json`, json(geometryJSON(geoId, at.texW, at.texH, bones, bounds)));
    add(`${RP}/textures/${NS}/${n.tag}/a${idx}.png`, await canvasPNG(at.canvas));
    const anim = `animation.${NS}.${tag}`;
    const faces = faceChannels(a, p.fps);
    const hasKeys = Object.keys(a.tracks).length > 0 || Object.keys(faces).length > 0;
    if (hasKeys) {
      const A = ctx.animJSON(a.tracks, anim, [...names], true, def);
      Object.assign(A.animations[anim].bones, faces);
      add(`${RP}/animations/${tag}.animation.json`, json(A));
    }
    const desc = { identifier: type, materials: { default: "entity_alphatest" }, textures: { default: `textures/${NS}/${n.tag}/a${idx}` },
      geometry: { default: geoId }, render_controllers: ["controller.render.default"] };
    if (hasKeys) desc.animations = { skill: anim };
    if (Math.abs(def.scale - PLAYER_SCALE) < 1e-9) desc.scripts = { scale: "0.9375" };
    add(`${RP}/entity/${tag}.entity.json`, json({ format_version: "1.10.0", "minecraft:client_entity": { description: desc } }));
    add(`${BP}/entities/${tag}.json`, json({ format_version: "1.20.80", "minecraft:entity": {
      description: { identifier: type, is_spawnable: false, is_summonable: true, is_experimental: false },
      components: {
        "minecraft:physics": { has_gravity: false, has_collision: false },
        "minecraft:collision_box": { width: 0.2, height: 0.2 },
        "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage: false }] },
        "minecraft:pushable": { is_pushable: false, is_pushable_by_piston: false },
        "minecraft:knockback_resistance": { value: 1 },
        "minecraft:type_family": { family: [`${NS}_actor`, "inanimate"] },
      } } }));
    out.actors.push({ type, anim: hasKeys ? anim : null, o: [r4(a.place.x), r4(a.place.y), r4(a.place.z)], yaw: r4(a.place.yaw) });
  }
  // the player's first item: shown on the skill item while it is held
  const pl = p.actors.find((a) => a.role === "player");
  const it = pl && pl.items[0];
  if (it && p.trigger.type !== "function") {
    const geoId = `geometry.${NS}.${n.tag}.hold`;
    const img = await imageOf(it.png, false, () => placeholderTexture(it.geo.texW, it.geo.texH));
    add(`${RP}/models/entity/${n.tag}_hold.geo.json`, json(geometryJSON(geoId, it.geo.texW, it.geo.texH,
      itemBones(it, "bs_hold", null, 0, "q.item_slot_to_bone_name(c.item_slot)"), Math.ceil(3 + it.scale * 2))));
    add(`${RP}/textures/${NS}/${n.tag}/hold.png`, await canvasPNG(img));
    const rc = `controller.render.${NS}.${n.tag}.hold`;
    add(`${RP}/render_controllers/${n.tag}_hold.render_controllers.json`, json({ format_version: "1.8.0", render_controllers: { [rc]: {
      geometry: "Geometry.default", materials: [{ "*": "Material.default" }], textures: ["Texture.default"], part_visibility: [{ "*": "!v.bs_first_person" }] } } }));
    add(`${RP}/attachables/${n.tag}.attachable.json`, json({ format_version: "1.10.0", "minecraft:attachable": { description: {
      identifier: n.item, materials: { default: "entity_alphatest", enchanted: "entity_alphatest_glint" },
      textures: { default: `textures/${NS}/${n.tag}/hold`, enchanted: "textures/misc/enchanted_item_glint" },
      geometry: { default: geoId }, scripts: { pre_animation: ["v.bs_first_person = c.is_first_person;"] }, render_controllers: [rc] } } }));
    out.hold = true;
  }
  return out;
}
