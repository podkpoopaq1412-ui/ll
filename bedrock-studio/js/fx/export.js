// Effects -> Bedrock add-on. Only game features that Bedrock has:
//  - particle layers: one particle file each (instant or steady rate, sphere/disc/point emitters, speed, drag,
//    gravity, parametric orbits, flipbook sprites, colour gradients). The script spawns them turned to where the
//    player faces by passing the facing as Molang variables (v.fx, v.fz forward, v.rx, v.rz right).
//  - shape layers: one entity per effect whose geometry holds every 3D shape as a poly_mesh. An animation grows,
//    spins, moves and hides each shape; each shape has its own render controller (part_visibility) with an
//    additive material, unlit, and uv_anim that scrolls the texture and steps through baked brightness frames to fade.
//  - light layers: light blocks placed in the air for a moment (real light on the ground), then removed.
//  - shake / flash: /camerashake and camera fade for players nearby.
import { SPRITES, SPRITE_IDS, spriteCanvas } from "./sprites.js";
import { shapeTexture } from "./texgen.js";
import { shapeRig, shapePose, shapeAt, effectLength, layerLife, particleColors, ramps } from "./model.js";
import { toThree } from "./orient.js";
import { polyJSON } from "../mesh.js";
import { hex2rgb } from "./themes.js";
import { pixelFrames, pixelAtlas, pixelPlace, MOUNTS, crossPlanes } from "./pixel.js";

export const NS = "bfx";
const SERVER = "2.6.0";
const MIN_ENGINE = [1, 26, 10];
export const FADE_FRAMES = 12;
const TEX_W = 64, TEX_H = 128;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 10000) / 10000;
const tkey = (t) => { const r = r4(t); return Number.isInteger(r) ? r.toFixed(1) : String(r); };
const num = (v) => String(r4(v));

export function fxTag(e) {
  const base = String(e.family || e.name || "fx").normalize("NFKD").replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase().slice(0, 24) || "fx";
  const short = (String(e.id).replace(/[^a-z0-9]/gi, "").slice(-4) || "0000").toLowerCase();
  return `${base}_${short}`;
}

// ------------------------------------------------------------------ textures
// every sprite in one atlas, one row each (flipbooks run left to right)
export function spriteAtlas() {
  const rows = SPRITE_IDS.map((id) => ({ id, S: SPRITES[id], c: spriteCanvas(id) }));
  const W = Math.max(...rows.map((r) => r.c.width)), H = rows.reduce((s, r) => s + r.c.height, 0);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), at = {};
  let y = 0;
  for (const r of rows) { g.drawImage(r.c, 0, y); at[r.id] = { x: 0, y, w: r.S.w, h: r.S.h, frames: r.S.frames }; y += r.c.height; }
  return { canvas: c, W, H, at };
}
// a shape layer's texture: FADE_FRAMES copies side by side, each darker, colour already multiplied by alpha
// (additive draws black as nothing, so dark = see-through)
export function shapeStrip(l, ramp) {
  const src = shapeTexture(l.look, ramp, { lo: l.lo, hi: l.hi, seed: hashId(l.id), w: TEX_W, h: TEX_H, blend: "add" });
  const s = src.getContext("2d").getImageData(0, 0, TEX_W, TEX_H).data;
  const c = document.createElement("canvas"); c.width = TEX_W * FADE_FRAMES; c.height = TEX_H;
  const g = c.getContext("2d"), im = g.createImageData(c.width, c.height), d = im.data;
  for (let f = 0; f < FADE_FRAMES; f++) {
    const b = 1 - f / (FADE_FRAMES - 1);
    for (let y = 0; y < TEX_H; y++) for (let x = 0; x < TEX_W; x++) {
      const i = (y * TEX_W + x) * 4, o = (y * c.width + f * TEX_W + x) * 4, a = s[i + 3] / 255 * b;
      d[o] = Math.round(s[i] * a); d[o + 1] = Math.round(s[i + 1] * a); d[o + 2] = Math.round(s[i + 2] * a); d[o + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}
export const hashId = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % 997; }; // same as the preview

// ------------------------------------------------------------------ particles
const FACING = { camera: "rotate_xyz", motion: "direction_y", flat: "emitter_transform_xz", upright: "lookat_y", front: "direction_z" };
function direction(l) {
  const c = Math.tan(Math.min(89, Math.max(0, l.cone)) * Math.PI / 180), j = (k) => `math.random(${num(-k)}, ${num(k)})`;
  switch (l.dir) {
    case "out": return "outwards";
    case "in": return "inwards";
    case "up": return [j(c / 2), 1, j(c / 2)];
    case "down": return [j(c / 2), -1, j(c / 2)];
    case "fwd": return [`v.fx + ${j(c)}`, j(c), `v.fz + ${j(c)}`];
    case "back": return [`-v.fx + ${j(c)}`, j(c / 2), `-v.fz + ${j(c)}`];
    case "random": return [j(1), j(1), j(1)];
    default: return [0, 0, 0];
  }
}
function emitterShape(l, s) {
  const dir = direction(l), R = Math.max(0, l.radius * s);
  switch (l.shape) {
    case "sphere": case "line": return R > 0.001 ? ["minecraft:emitter_shape_sphere", { radius: r3(R), surface_only: false, direction: dir }] : ["minecraft:emitter_shape_point", { direction: dir === "outwards" || dir === "inwards" ? [j1(), j1(), j1()].map((x) => (dir === "inwards" ? `-(${x})` : x)) : dir }];
    case "shell": return ["minecraft:emitter_shape_sphere", { radius: r3(Math.max(0.01, R)), surface_only: true, direction: dir }];
    case "disc": return ["minecraft:emitter_shape_disc", { plane_normal: [0, 1, 0], radius: r3(Math.max(0.01, R)), surface_only: false, direction: dir }];
    case "ring": return ["minecraft:emitter_shape_disc", { plane_normal: [0, 1, 0], radius: r3(Math.max(0.01, R)), surface_only: true, direction: dir }];
    case "ringfront": return ["minecraft:emitter_shape_disc", { plane_normal: ["v.fx", 0, "v.fz"], radius: r3(Math.max(0.01, R)), surface_only: true, direction: dir }];
    case "discfront": return ["minecraft:emitter_shape_disc", { plane_normal: ["v.fx", 0, "v.fz"], radius: r3(Math.max(0.01, R)), surface_only: false, direction: dir }];
    case "box": return ["minecraft:emitter_shape_box", { offset: [0, r3(l.height * s / 2), 0], half_dimensions: [r3(Math.max(0.01, R)), r3(Math.max(0.01, l.height * s / 2)), r3(Math.max(0.01, R))], surface_only: false, direction: dir }];
    default: return ["minecraft:emitter_shape_point", { direction: dir === "outwards" || dir === "inwards" ? [j1(), j1(), j1()].map((x) => (dir === "inwards" ? `-(${x})` : x)) : dir }];
  }
}
const j1 = () => "math.random(-1, 1)";
const U = "(v.particle_age / v.particle_lifetime)";

export function particleJSON(id, l, e, atlas) {
  const s = e.size, ramp = ramps(e.theme), A = atlas.at[l.sprite] || atlas.at.glow;
  const C = {};
  const lifeMax = Math.max(0.05, l.life[1]);
  if (l.mode === "stream") {
    C["minecraft:emitter_rate_steady"] = { spawn_rate: "v.n", max_particles: Math.ceil(l.rate * lifeMax * 1.2) + 4 };
    C["minecraft:emitter_lifetime_once"] = { active_time: r3(Math.max(0.05, l.emit)) };
  } else {
    C["minecraft:emitter_rate_instant"] = { num_particles: "v.n" };
    C["minecraft:emitter_lifetime_once"] = { active_time: r3(lifeMax + 0.1) };
  }
  if (l.orbit) {
    C["minecraft:emitter_shape_point"] = { direction: [0, 1, 0] };
  } else {
    const [k, v] = emitterShape(l, s);
    C[k] = v;
  }
  C["minecraft:particle_lifetime_expression"] = { max_lifetime: `math.random(${num(l.life[0])}, ${num(lifeMax)})` };
  C["minecraft:particle_initial_spin"] = { rotation: l.randRot ? "math.random(0, 360)" : 0, rotation_rate: r3(l.spin || 0) };
  if (l.orbit) {
    // same path as the preview: angle a0 + orbit * age, radius pulled in or out over life, drift along the axis
    const rad = `(${num(l.radius * s)} * (0.55 + 0.45 * v.particle_random_2) * math.max(0, 1 + ${num(l.pull)} * ${U}))`;
    const ang = `(v.particle_random_1 * 360 + ${num(l.orbit)} * v.particle_age)`;
    const along = `((v.particle_random_3 - 0.5) * ${num(l.height * s)} + ${num(l.rise * s)} * v.particle_age)`;
    const c = `(math.cos${ang} * ${rad})`, sn = `(math.sin${ang} * ${rad})`;
    C["minecraft:particle_initial_speed"] = 0;
    C["minecraft:particle_motion_parametric"] = { relative_position: l.orbitAxis === "fwd"
      ? [`v.rx * ${c} + v.fx * ${along}`, sn, `v.rz * ${c} + v.fz * ${along}`]
      : [`v.rx * ${c} + v.fx * ${sn}`, along, `v.rz * ${c} + v.fz * ${sn}`] };
  } else {
    C["minecraft:particle_initial_speed"] = l.dir === "none" ? 0 : `math.random(${num(l.speed[0] * s)}, ${num(l.speed[1] * s)})`;
    C["minecraft:particle_motion_dynamic"] = { linear_acceleration: [0, r3(-l.gravity * s), 0], linear_drag_coefficient: r3(l.drag) };
    if (l.ground) C["minecraft:particle_motion_collision"] = { collision_drag: 4, coefficient_of_restitution: 0, collision_radius: 0.05 };
  }
  // size: full width in the preview, half-extents in the game
  const w = `(${num(l.size[0])} + ${num(l.size[1] - l.size[0])} * (1 - math.pow(1 - ${U}, 2))) * (${num(1 - l.sizeVar / 2)} + ${num(l.sizeVar)} * v.particle_random_4) * ${num(s / 2)}`;
  const bb = { size: [w, Math.abs(l.aspect - 1) < 1e-3 ? w : `${w} * ${num(l.aspect)}`], facing_camera_mode: FACING[l.facing] || "rotate_xyz" };
  if (l.facing === "motion") bb.direction = { mode: "derive_from_velocity", min_speed_threshold: 0.01 };
  if (l.facing === "front") bb.direction = { mode: "custom", custom_direction: ["v.fx", 0, "v.fz"] };
  bb.uv = A.frames > 1
    ? { texture_width: atlas.W, texture_height: atlas.H, flipbook: { base_UV: [A.x, A.y], size_UV: [A.w, A.h], step_UV: [A.w, 0], max_frame: A.frames, stretch_to_lifetime: true, loop: false } }
    : { texture_width: atlas.W, texture_height: atlas.H, uv: [A.x, A.y], uv_size: [A.w, A.h] };
  C["minecraft:particle_appearance_billboard"] = bb;
  const grad = {};
  for (const [u, hex, a] of particleColors(l, ramp)) {
    const [R, G, B] = hex2rgb(hex), h2 = (x) => Math.round(x).toString(16).padStart(2, "0").toUpperCase();
    grad[(Math.round(u * 1000) / 1000).toFixed(3)] = `#${h2(a * 255)}${h2(R)}${h2(G)}${h2(B)}`;
  }
  C["minecraft:particle_appearance_tinting"] = { color: { gradient: grad, interpolant: U } };
  return { format_version: "1.10.0", particle_effect: { description: { identifier: id,
    basic_render_parameters: { material: l.blend === "add" ? "particles_add" : "particles_blend", texture: `textures/${NS}/sprites` } }, components: C } };
}

// ------------------------------------------------------------------ the shape entity
function animationFor(e, parts, anim) {
  const bones = {}, k = 16 * e.size, len = effectLength(e);
  for (const p of parts) {
    const l = p.layer, a = l.start, b = Math.min(len, l.start + l.dur);
    const samples = [];
    for (let t = a; t < b - 1e-6; t += 0.05) samples.push(t);
    samples.push(b - 0.001);
    // scale: hidden before and after, sampled at 20 per second while it runs
    const sc = {}, ps = {};
    const at = (t) => { const s = shapeAt(l, t); return s ? [r3(s.radial), r3(s.axial), r3(s.radial)] : [0, 0, 0]; };
    let raw = samples.map((t) => [t, at(t)]);
    raw = dedupe(raw);
    if (a > 0.001) sc["0.0"] = [0, 0, 0];
    raw.forEach(([t, v], i) => { sc[tkey(t)] = i === 0 && a > 0.001 ? { pre: [0, 0, 0], post: v } : v; });
    sc[tkey(b)] = [0, 0, 0];
    const mv = l.move.some((x) => Math.abs(x) > 1e-6);
    if (mv) {
      ps[tkey(0)] = [0, 0, 0];
      if (a > 0.001) ps[tkey(a)] = [0, 0, 0];
      const T = b - a; ps[tkey(b)] = [r3(-l.move[0] * T * k), r3(l.move[1] * T * k), r3(-l.move[2] * T * k)];
    }
    const inner = { scale: sc };
    if (l.spin) inner.rotation = [0, `${num(l.spin)} * math.max(0, q.anim_time - ${num(a)})`, 0];
    bones[p.inner] = inner;
    if (mv) bones[p.outer] = { position: ps };
  }
  // the game gives a new entity its own body rotation; the root bone turns the model from that to the player's yaw
  bones.root = { rotation: [0, `q.property('${NS}:yaw') - q.body_y_rotation`, 0] };
  return { format_version: "1.10.0", animations: { [anim]: { loop: "hold_on_last_frame", animation_length: r4(len + 0.05), bones } } };
}
// drop samples that a straight line between their neighbours already gives
function dedupe(raw) {
  if (raw.length < 3) return raw;
  const out = [raw[0]];
  for (let i = 1; i < raw.length - 1; i++) {
    const A = out[out.length - 1], B = raw[i + 1], K = raw[i], u = (K[0] - A[0]) / (B[0] - A[0]);
    if (K[1].some((x, c) => Math.abs(A[1][c] + (B[1][c] - A[1][c]) * u - x) > 0.004)) out.push(K);
  }
  out.push(raw[raw.length - 1]);
  return out;
}
// brightness frame for a layer at q.life_time (Molang), matching shapeAt's alpha
function fadeExpr(l) {
  const t = `(q.life_time - ${num(l.start)})`;
  let a = `${num(l.opacity)}`;
  if (l.fadeIn > 0) a += ` * math.clamp(${t} / ${num(l.fadeIn)}, 0, 1)`;
  if (l.fadeOut > 0) a += ` * math.clamp((${num(l.dur)} - ${t}) / ${num(l.fadeOut)}, 0, 1)`;
  if (l.flicker) a += ` * (1 - ${num(l.flicker)} * (0.5 + 0.5 * math.sin(${t} * ${num(61 * 57.2958)} + ${num(l.start * 13 * 57.2958)}) * math.sin(${t} * ${num(23 * 57.2958)})))`;
  return `math.floor((1 - math.clamp(${a}, 0, 1)) * ${FADE_FRAMES - 1} + 0.5) / ${FADE_FRAMES}`;
}
function reachOf(e) {
  let m = 3;
  for (const l of e.layers) {
    if (!l.on) continue;
    const at = Math.hypot(l.at[0], l.at[2]) + Math.abs(l.at[1]);
    if (l.type === "shape") {
      const P = l.params || {}, ext = (P.length || 0) + (P.radius || 1) * Math.max(1, l.s1, l.s2) + (P.height || 0);
      m = Math.max(m, at + ext + Math.hypot(...l.move) * l.dur);
    } else if (l.type === "particles") m = Math.max(m, at + (l.length || 0) + l.radius + l.speed[1] * l.life[1]);
  }
  return m * e.size;
}

// ------------------------------------------------------------------ build one effect into an add-on file list
// opts.material: entity material for shapes ("charged_creeper" by default: vanilla's additive material with uv_anim)
export async function exportEffect(e, ctx, opts = {}) {
  const { add, json, RP, BP, canvasPNG } = ctx;
  const tag = opts.tag || fxTag(e), ramp = ramps(e.theme), s = e.size;
  const ev = [];
  const T = (t) => Math.max(0, Math.round(t * 20));
  // particles
  let pi = 0;
  for (const l of e.layers) {
    if (!l.on) continue;
    if (l.type === "pixel") {
      // one texture per piece; each atlas row is a flipbook played by one particle, rows chained by the script
      const F = await pixelFrames(l.src), A = pixelAtlas(F, l.mount), pl = pixelPlace(l, A), M = MOUNTS[l.mount] || MOUNTS.upright;
      const xi = pi++, texPath = `textures/${NS}/${tag}/px${xi}`, fps = A.fps * (l.speed || 1);
      add(`${RP}/${texPath}.png`, await canvasPNG(A.canvas));
      // crossed mounts: one fixed plane per normal (direction_z with a custom normal); others: one plane
      const crossed = l.mount === "cross" || l.mount === "beam";
      const planes = crossed ? crossPlanes(l.mount, l.planes || 3) : [null];
      const vec = (w) => [`v.rx * ${num(w[0])} + v.fx * ${num(w[2])}`, r4(w[1]), `v.rz * ${num(w[0])} + v.fz * ${num(w[2])}`];
      // travel (blocks per second, local): the particle flies; each row starts where the piece has got to
      const mv = l.move || [0, 0, 0], mvLen = Math.hypot(mv[0], mv[1], mv[2]), mvDir = mvLen > 1e-4 ? vec(mv.map((x) => x / mvLen)) : null;
      for (let r = 0; r < A.rows; r++) {
        const nf = Math.min(A.cap, A.frames - r * A.cap), life = nf / fps;
        planes.forEach((w, pk) => {
          const id = `${NS}:${tag}_px${xi}_${r}${crossed ? `_${pk}` : ""}`;
          const bb = { size: [r4((pl.w * s) / 2), r4((pl.h * s) / 2)], facing_camera_mode: crossed ? "direction_z" : M.mode,
            uv: { texture_width: A.canvas.width, texture_height: A.canvas.height,
              flipbook: { base_UV: [0, r * A.ch], size_UV: [A.cw, A.ch], step_UV: [A.cw, 0], max_frame: nf, frames_per_second: r3(fps), loop: false } } };
          if (crossed) bb.direction = { mode: "custom", custom_direction: vec(w) };
          else if (M.dir) bb.direction = { mode: "custom", custom_direction: l.mount === "wall" ? ["v.fx", 0, "v.fz"] : ["v.fx", 0, "v.fz"] };
          add(`${RP}/particles/${NS}/${id.split(":")[1]}.json`, json({ format_version: "1.10.0", particle_effect: {
            description: { identifier: id, basic_render_parameters: { material: "particles_blend", texture: texPath } },
            components: {
              "minecraft:emitter_rate_instant": { num_particles: 1 },
              "minecraft:emitter_lifetime_once": { active_time: r3(life + 0.05) },
              "minecraft:emitter_shape_point": { offset: [0, 0, 0], direction: mvLen > 1e-4 ? mvDir : [0, 1, 0] },
              "minecraft:particle_lifetime_expression": { max_lifetime: r3(life) },
              "minecraft:particle_initial_speed": mvLen > 1e-4 ? r3(mvLen * s) : 0,
              "minecraft:particle_motion_dynamic": {},
              "minecraft:particle_appearance_billboard": bb,
              "minecraft:particle_appearance_tinting": { color: [1, 1, 1, r3((l.opacity ?? 1) * (crossed ? 0.85 : 1))] },
            } } }));
          for (let k = 0; k < Math.max(1, l.loops); k++) {
            const t0 = l.start + (k * A.dur + (r * A.cap) / A.fps) / (l.speed || 1), dt = t0 - l.start;
            ev.push({ t: T(t0), k: "p", id, o: pl.c.map((x, j) => r3((x + mv[j] * dt) * s)), n: 1 });
          }
        });
      }
      continue;
    }
    if (l.type === "particles") {
      const id = `${NS}:${tag}_p${pi}`;
      add(`${RP}/particles/${NS}/${tag}_p${pi}.json`, json(particleJSON(id, l, e, ctx.atlas)));
      pi++;
      const total = l.mode === "stream" ? l.rate : l.count;
      if (l.shape === "line" && !l.orbit) {
        // a line is a row of small emitters along the way the player faces
        const n = Math.max(1, Math.min(l.mode === "stream" ? 24 : Math.max(1, Math.round(l.count)), Math.ceil(l.length / 1.6)));
        for (let i = 0; i < n; i++) ev.push({ t: T(l.start), k: "p", id, o: [l.at[0] * s, l.at[1] * s, (l.at[2] + (i + 0.5) / n * l.length) * s].map(r3), n: r3(total / n) });
      } else ev.push({ t: T(l.start), k: "p", id, o: l.at.map((x) => r3(x * s)), n: r3(total) });
    } else if (l.type === "light") {
      const pts = [];
      if (l.line > 0) for (let z = 0; z <= l.line + 1e-6; z += 3) pts.push([l.at[0], l.at[1], l.at[2] + z]);
      else pts.push(l.at);
      for (const p of pts) ev.push({ t: T(l.start), k: "l", o: p.map((x) => r3(x * s)), lv: Math.max(1, Math.min(15, Math.round(l.level))), d: T(l.dur), f: T(l.fadeOut) });
    } else if (l.type === "shake") {
      ev.push({ t: T(l.start), k: "s", i: r3(Math.min(4, l.strength)), d: r3(Math.max(0.05, l.dur)) });
    } else if (l.type === "flash") {
      const c = l.color === "black" ? [0, 0, 0] : l.color === "white" ? [1, 1, 1] : hex2rgb(ramp[2]).map((x) => x / 255);
      // camera fade has no strength: a weak flash is a shorter one
      const hold = Math.max(0, l.dur * 0.3 * l.strength), out = Math.max(0.05, l.dur * (0.4 + 0.6 * l.strength));
      ev.push({ t: T(l.start), k: "f", c: c.map(r3), a: 0.02, h: r3(hold), b: r3(out) });
    }
  }
  // shapes
  const R = shapeRig(e, ramp, toThree);
  let ent = null;
  if (R.parts.length) {
    ent = `${NS}:${tag}`;
    const geoId = `geometry.${NS}.${tag}`, anim = `animation.${NS}.${tag}`;
    const bones = R.bones.map((b) => {
      const o = { name: b.name, pivot: b.pivot.map(r3) };
      if (b.parent) o.parent = b.parent;
      if (b.rot && b.rot.some((x) => x)) o.rotation = b.rot.map(r3);
      if (b.mesh) {
        // unlit: one shared normal keeps the file small
        const pm = polyJSON(b.mesh, 1, 1);
        pm.normals = [[0, 1, 0]];
        pm.polys = pm.polys.map((q) => q.map((c) => [c[0], 0, c[2]]));
        pm.positions = pm.positions.map((v) => v.map(r3)); pm.uvs = pm.uvs.map((u) => u.map(r4));
        o.poly_mesh = pm;
      }
      return o;
    });
    const bound = Math.min(128, Math.ceil(reachOf(e) * 2 + 4));
    add(`${RP}/models/entity/${NS}/${tag}.geo.json`, JSON.stringify({ format_version: "1.16.0", "minecraft:geometry": [{
      description: { identifier: geoId, texture_width: TEX_W * FADE_FRAMES, texture_height: TEX_H, visible_bounds_width: bound, visible_bounds_height: bound, visible_bounds_offset: [0, 1, 0] }, bones }] }));
    add(`${RP}/animations/${NS}/${tag}.animation.json`, json(animationFor(e, R.parts, anim)));
    const textures = {}, rcs = {}, rcIds = [], seen = new Map();
    for (let i = 0; i < R.parts.length; i++) {
      const p = R.parts[i], l = p.layer;
      // identical textures (flat looks) are written once
      const png = await canvasPNG(shapeStrip(l, ramp));
      let key = png.length + ":"; for (let j = 0; j < png.length; j += 97) key += png[j].toString(36);
      if (!seen.has(key)) { seen.set(key, `textures/${NS}/${tag}/s${i}`); add(`${RP}/textures/${NS}/${tag}/s${i}.png`, png); }
      textures[`s${i}`] = seen.get(key);
      const rc = `controller.render.${NS}.${tag}.s${i}`;
      rcIds.push(rc);
      rcs[rc] = { geometry: "Geometry.default", materials: [{ "*": "Material.add" }], textures: [`Texture.s${i}`],
        part_visibility: [{ "*": false }, { root: true }, { [p.outer]: true }, { [p.inner]: true }],
        uv_anim: { offset: [fadeExpr(l), l.scroll ? `${num(-l.scroll)} * q.life_time` : 0], scale: [r4(1 / FADE_FRAMES), 1] }, ignore_lighting: true };
    }
    add(`${RP}/render_controllers/${NS}/${tag}.render_controllers.json`, json({ format_version: "1.8.0", render_controllers: rcs }));
    add(`${RP}/entity/${NS}/${tag}.entity.json`, json({ format_version: "1.10.0", "minecraft:client_entity": { description: {
      identifier: ent, materials: { add: opts.material || "charged_creeper" }, textures, geometry: { default: geoId },
      animations: { main: anim }, scripts: { animate: ["main"] }, render_controllers: rcIds } } }));
    const life = effectLength(e) + 1;
    add(`${BP}/entities/${NS}/${tag}.json`, json({ format_version: "1.20.80", "minecraft:entity": {
      description: { identifier: ent, is_spawnable: false, is_summonable: true, is_experimental: false,
        properties: { [`${NS}:yaw`]: { type: "float", range: [-1000.5, 1000.5], default: 0.001, client_sync: true } } },
      component_groups: { [`${NS}:gone`]: { "minecraft:instant_despawn": {} } },
      components: {
        "minecraft:physics": { has_gravity: false, has_collision: false },
        "minecraft:collision_box": { width: 0.1, height: 0.1 },
        "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage: false }] },
        "minecraft:pushable": { is_pushable: false, is_pushable_by_piston: false },
        "minecraft:knockback_resistance": { value: 1 },
        "minecraft:timer": { time: r3(life + 1), looping: false, time_down_event: { event: `${NS}:end` } },
        "minecraft:type_family": { family: [`${NS}_fx`, "inanimate"] },
      },
      events: { [`${NS}:end`]: { add: { component_groups: [`${NS}:gone`] } } } } }));
  }
  ev.sort((a, b) => a.t - b.t);
  return { tag, ent, len: T(effectLength(e)), ev };
}

// ------------------------------------------------------------------ runtime script
// the part of the runtime that plays one exported effect; shared by effect add-ons and animation skills.
// needs world/system/MolangVariableMap/BlockPermutation imported by the script that embeds it.
export function runtimeCore() {
  return `
function bfxLightPerm(lv) {
  try { return BlockPermutation.resolve("minecraft:light_block_" + lv); } catch (e) { }
  try { return BlockPermutation.resolve("minecraft:light_block", { block_light_level: lv }); } catch (e) { }
  return null;
}
const bfxIsLight = (b) => !!b && b.typeId.indexOf("light_block") >= 0;
function bfxLight(dim, at, lv, d, f) {
  let b;
  try { b = dim.getBlock({ x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) }); } catch (e) { return; }
  if (!b || !b.isAir) return;
  const p = bfxLightPerm(lv);
  if (!p) return;
  try { b.setPermutation(p); } catch (e) { return; }
  const loc = b.location;
  // fade: step the level down over the last f ticks, then back to air
  const steps = Math.max(0, Math.min(lv - 1, Math.floor(f / 2)));
  for (let i = 1; i <= steps; i++) {
    system.runTimeout(() => { try { const c = dim.getBlock(loc); const q = bfxLightPerm(Math.max(1, Math.round(lv * (1 - i / (steps + 1))))); if (bfxIsLight(c) && q) c.setPermutation(q); } catch (e) { } }, Math.max(1, d - f + Math.round(i * f / (steps + 1))));
  }
  system.runTimeout(() => { try { const c = dim.getBlock(loc); if (bfxIsLight(c)) c.setType("minecraft:air"); } catch (e) { } }, Math.max(1, d));
}
// play effect F for player p from position base, facing yawDeg; done() when it ends.
// o: { off: [right, up, forward] blocks, yaw: extra degrees, follow: true to stay with the player as they move }
function bfxPlay(p, F, base0, yawDeg0, done, o) {
  o = o || {};
  const dim = p.dimension, yawDeg = yawDeg0 + (o.yaw || 0), yaw = yawDeg * Math.PI / 180, off = o.off || [0, 0, 0];
  const rx = -Math.cos(yaw), rz = -Math.sin(yaw), fx = -Math.sin(yaw), fz = Math.cos(yaw);
  const y0 = yawDeg0 * Math.PI / 180, rx0 = -Math.cos(y0), rz0 = -Math.sin(y0), fx0 = -Math.sin(y0), fz0 = Math.cos(y0);
  // the effect's origin: the offset is in the player's own frame (right, up, forward when it started)
  const origin = () => { const b = o.follow && p.isValid ? p.location : base0; return { x: b.x + rx0 * off[0] + fx0 * off[2], y: b.y + off[1], z: b.z + rz0 * off[0] + fz0 * off[2] }; };
  let base = origin();
  const at = (q) => ({ x: base.x + rx * q[0] + fx * q[2], y: base.y + q[1], z: base.z + rz * q[0] + fz * q[2] });
  const near = () => { try { return dim.getPlayers({ location: base, maxDistance: 64 }); } catch (e) { return [p]; } };
  let ent = null;
  if (F.ent) {
    try {
      for (const old of dim.getEntities({ type: F.ent, location: base, maxDistance: 8 })) old.remove();
      try { ent = dim.spawnEntity(F.ent, base, { initialRotation: yawDeg }); } catch (e) { ent = dim.spawnEntity(F.ent, base); }
      try { ent.setProperty("${NS}:yaw", yawDeg); } catch (e) { }
      try { ent.setRotation({ x: 0, y: yawDeg }); } catch (e) { }
    } catch (e) { ent = null; }
  }
  let t = 0, i = 0, job = null;
  const stop = () => {
    if (job !== null) system.clearRun(job);
    try { if (ent && ent.isValid) ent.remove(); } catch (e) { }
    if (done) done();
  };
  const step = () => {
    if (o.follow) { base = origin(); try { if (ent && ent.isValid) ent.teleport(base); } catch (e) { } }
    while (i < F.ev.length && F.ev[i].t <= t) {
      const e = F.ev[i++];
      try {
        if (e.k === "p") {
          const m = new MolangVariableMap();
          m.setFloat("variable.fx", fx); m.setFloat("variable.fz", fz); m.setFloat("variable.rx", rx); m.setFloat("variable.rz", rz); m.setFloat("variable.n", e.n);
          dim.spawnParticle(e.id, at(e.o), m);
        } else if (e.k === "l") bfxLight(dim, at(e.o), e.lv, e.d, e.f);
        else if (e.k === "s") { for (const q of near()) q.runCommand("camerashake add @s " + e.i + " " + e.d + " positional"); }
        else if (e.k === "f") { for (const q of near()) q.camera.fade({ fadeTime: { fadeInTime: e.a, holdTime: e.h, fadeOutTime: e.b }, fadeColor: { red: e.c[0], green: e.c[1], blue: e.c[2] } }); }
      } catch (x) { }
    }
    if (t >= F.len + 10) { stop(); return false; }
    t++;
    return true;
  };
  if (step()) job = system.runInterval(() => { try { step(); } catch (e) { stop(); } }, 1);
}
`;
}

export function runtimeJS(data) {
  return `// Bedrock Studio effects. @minecraft/server ${SERVER}
import { world, system, MolangVariableMap, BlockPermutation } from "@minecraft/server";

const S = ${JSON.stringify(data)};
const busy = new Set();
${runtimeCore()}
function play(p, tag) {
  const F = S.fx[tag];
  if (!F || !p || !p.isValid) return;
  const key = p.id + tag;
  if (busy.has(key)) return;
  busy.add(key);
  bfxPlay(p, F, { ...p.location }, p.getRotation().y, () => busy.delete(key));
}

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id !== "${NS}:play") return;
  const src = ev.sourceEntity;
  if (src && src.typeId === "minecraft:player") play(src, ev.message.trim());
});
${data.item ? `world.afterEvents.itemUse.subscribe((ev) => { const it = ev.itemStack; if (it && S.items[it.typeId]) play(ev.source, S.items[it.typeId]); });` : ""}
`;
}

export function manifestJSON(kind, name, desc, u, mu, version, deps, script) {
  const m = { format_version: 2, header: { name, description: desc, uuid: u, version, min_engine_version: MIN_ENGINE },
    modules: [{ type: kind, uuid: mu, version }] };
  if (script) m.modules.push({ type: "script", language: "javascript", uuid: script, version, entry: "scripts/main.js" });
  if (deps) m.dependencies = deps;
  return m;
}
export { SERVER, MIN_ENGINE, TEX_W, TEX_H };

// ------------------------------------------------------------------ a whole add-on
// list: [{ e, opts }]; fns: extra functions { "path": ["line", ...] }; pack: { rp, rpm, bp, bpm, script } uuids
export async function buildFxPack({ name, list, fns = {}, pack, version = [1, 0, 0], customMaterials = null, items = false }) {
  const { zip } = await import("../zip.js");
  const folder = String(name).replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "") || "Effects";
  const RP = `${folder}_RP`, BP = `${folder}_BP`, files = [];
  const add = (n, d) => files.push({ name: n, data: d });
  const json = (o) => JSON.stringify(o, null, 1);
  const canvasPNG = async (c) => new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/png"))).arrayBuffer());
  const atlas = spriteAtlas();
  const ctx = { add, json, RP, BP, canvasPNG, atlas };
  const data = { fx: {} }, tags = [];
  const itemTex = {};
  for (const { e, opts } of list) {
    const r = await exportEffect(e, ctx, opts || {});
    data.fx[r.tag] = { ent: r.ent, len: r.len, ev: r.ev };
    tags.push(r.tag);
    add(`${BP}/functions/${NS}/${r.tag}.mcfunction`, `scriptevent ${NS}:play ${r.tag}\n`);
    if (items) {
      // an item that plays the effect when used; /function bfx/<tag>_item gives it
      const iid = `${NS}:${r.tag}`, tex = `${NS}_${r.tag}`;
      (data.items = data.items || {})[iid] = r.tag;
      itemTex[tex] = { textures: `textures/items/${tex}` };
      add(`${RP}/textures/items/${tex}.png`, await canvasPNG(itemIcon(ramps(e.theme))));
      add(`${BP}/items/${NS}/${r.tag}.json`, json({ format_version: "1.21.40", "minecraft:item": {
        description: { identifier: iid, menu_category: { category: "equipment" } },
        components: { "minecraft:icon": { textures: { default: tex } }, "minecraft:display_name": { value: String(e.name || r.tag).slice(0, 40) }, "minecraft:max_stack_size": 1 } } }));
      add(`${BP}/functions/${NS}/${r.tag}_item.mcfunction`, `give @s ${iid}\n`);
    }
  }
  if (items) { data.item = true; add(`${RP}/textures/item_texture.json`, json({ resource_pack_name: folder, texture_name: "atlas.items", texture_data: itemTex })); }
  for (const [p, lines] of Object.entries(fns)) add(`${BP}/functions/${p}.mcfunction`, lines.join("\n") + "\n");
  add(`${RP}/textures/${NS}/sprites.png`, await canvasPNG(atlas.canvas));
  if (customMaterials) add(`${RP}/materials/entity.material`, json({ materials: { version: "1.0.0", ...customMaterials } }));
  add(`${BP}/scripts/main.js`, runtimeJS(data));
  add(`${RP}/manifest.json`, json(manifestJSON("resources", `${name} RP`, "Bedrock Studio effects", pack.rp, pack.rpm, version)));
  add(`${BP}/manifest.json`, json(manifestJSON("data", `${name} BP`, "Bedrock Studio effects", pack.bp, pack.bpm, version,
    [{ uuid: pack.rp, version }, { module_name: "@minecraft/server", version: SERVER }], pack.script)));
  for (const f of files) if (f.name.endsWith(".json")) JSON.parse(f.data);
  return { bytes: zip(files), files, tags, data };
}

// a 16x16 glowing diamond in the effect's colours
function itemIcon(c) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 16;
  const g = cv.getContext("2d");
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
    if (d < 7) { g.fillStyle = d < 2.5 ? c[4] : d < 4.5 ? c[3] : d < 6 ? c[2] : c[1]; g.fillRect(x, y, 1, 1); }
  }
  return cv;
}
