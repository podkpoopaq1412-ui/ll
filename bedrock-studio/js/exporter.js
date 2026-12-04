// Builds the .mcaddon: resource pack + behavior pack, using only mechanisms tested in game (Lab v1-v3):
// script playAnimation on the player, free camera set every tick (0.05 s linear ease), setFov, camera fade,
// /camerashake, dimension/player playSound with .ogg, spawnParticle, itemUse / playerSwingStart /
// itemStartUse / playerButtonInput (Sneak) / scriptevent triggers. @minecraft/server 2.6.0, game 1.26.10+.
import { bakeChannel, bakeCamera } from "./evaluate.js";
import { eventSeconds } from "./model.js";
import { VANILLA as BONES, boneLabel, rigDef } from "./rigs.js";
import { buildActors } from "./export-actors.js";

const playerOf = (p) => p.actors.find((a) => a.role === "player") || p.actors[0];
const playerTracks = (p) => { const t = playerOf(p).tracks, o = {}; for (const b of BONES) if (t[b]) o[b] = t[b]; return o; };
import { bedrockParticle, textureCanvas } from "./particles.js";
import { zip, utf8 } from "./zip.js";
import { exportEffect, spriteAtlas, runtimeCore, fxTag, NS as BFX } from "./fx/export.js";
import { normalizeEffect } from "./fx/model.js";
import * as store from "./store.js";
import { slugify } from "./util.js";

const NS = "bstudio";
const MIN_ENGINE = [1, 26, 10];
const SERVER = "2.6.0";

export function names(p) {
  const short = (p.id.replace(/[^a-z0-9]/gi, "").slice(-4) || "0000").toLowerCase();
  const tag = `${slugify(p.name)}_${short}`;
  const folder = `${slugify(p.name, "skill")}_${short}`;
  return { tag, folder, anim: `animation.${NS}.${tag}`, item: `${NS}:${tag}`, fn: tag };
}

export function isOggVorbis(u8) {
  if (!u8 || u8.length < 64) return false;
  if (!(u8[0] === 0x4f && u8[1] === 0x67 && u8[2] === 0x67 && u8[3] === 0x53)) return false;
  for (let i = 0; i < Math.min(u8.length - 7, 200); i++) {
    if (u8[i] === 1 && u8[i + 1] === 0x76 && u8[i + 2] === 0x6f && u8[i + 3] === 0x72 && u8[i + 4] === 0x62 && u8[i + 5] === 0x69 && u8[i + 6] === 0x73) return true;
  }
  return false;
}

const timeKey = (t) => { const s = (Math.round(t * 10000) / 10000).toFixed(4).replace(/0+$/, ""); return s.endsWith(".") ? s + "0" : s; };
const tickOf = (p, f) => Math.round((f / p.fps) * 20);
const hexRGB = (s) => { const n = parseInt(String(s).replace("#", ""), 16) || 0; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => Math.round(v * 1000) / 1000); };

// ------------------------------------------------------------------ checks before export
export function check(p, sounds) {
  const out = [];
  const hasKeys = Object.values(playerTracks(p)).some((t) => t.rot.length || t.pos.length);
  const pl = playerOf(p), def = rigDef(pl.rig);
  const extra = Object.keys(pl.tracks).filter((b) => !BONES.includes(b) && (pl.tracks[b].rot.length || pl.tracks[b].pos.length));
  if (extra.length) out.push({ level: "warn", msg: `ตัวผู้เล่นในเกมมีแค่กระดูกหลัก ท่าของ ${extra.map((b) => boneLabel(def, b)).join(", ")} จะไม่ขยับในเกม (ข้อศอก/เข่าของผู้เล่นรอทดสอบในเกมก่อน)` });
  const castKeys = p.actors.some((a) => a.role !== "player" && (Object.values(a.tracks).some((t) => t.rot.length || t.pos.length) || Object.keys(a.expr || {}).length));
  if ((pl.rig.parts || []).length) out.push({ level: "warn", msg: "ชิ้นส่วนเพิ่ม/หน้าขยับได้ของตัวผู้เล่นยังไม่ขึ้นในเกม (ผู้เล่นใช้สกินของตัวเอง) ใช้กับตัวแสดงเสริมได้" });
  if (pl.items.length && p.trigger.type === "function") out.push({ level: "warn", msg: "สั่งด้วย /function ไม่มีไอเทมให้ถือ ของในมือผู้เล่นจะไม่ขึ้นในเกม" });
  if (pl.items.length > 1) out.push({ level: "warn", msg: "ผู้เล่นถือได้ชิ้นเดียวในเกม จะใช้ชิ้นแรก" });
  if (pl.items.some((it) => it.bone !== "rightArm")) out.push({ level: "warn", msg: "ในเกมของในมือผู้เล่นติดกับมือขวาเสมอ" });
  for (const a of p.actors) if (a.role !== "player" && !Object.keys(a.tracks).length && !Object.keys(a.expr || {}).length) out.push({ level: "warn", msg: `${a.name} ยังไม่มีท่า จะยืนนิ่งตลอดคัตซีน` });
  if (pl.rig.kind === "custom") out.push({ level: "warn", msg: "ตัวผู้เล่นใช้โมเดลนำเข้า ในเกมจะส่งออกเฉพาะกระดูกที่ชื่อตรงกับตัวผู้เล่นปกติ" });
  const hasCam = p.camera.on && p.camera.keys.length > 0;
  if (!hasKeys && !hasCam && !p.events.length && !castKeys) out.push({ level: "error", msg: "ยังไม่มีอะไรให้ส่งออก: ใส่คีย์ท่า กล้อง หรือเหตุการณ์อย่างน้อย 1 อย่าง" });
  if (p.camera.on && !p.camera.keys.length) out.push({ level: "warn", msg: "เปิดกล้องคัตซีนไว้แต่ยังไม่มีคีย์กล้อง จะไม่ส่งออกกล้อง" });
  for (const e of p.events) {
    const at = `เหตุการณ์ที่เฟรม ${e.f}`;
    if (e.type === "sound") {
      if (!e.sid || !p.sounds[e.sid]) out.push({ level: "error", msg: `${at}: ยังไม่ได้เลือกไฟล์เสียง` });
      else if (!isOggVorbis(sounds.get(e.sid))) out.push({ level: "error", msg: `${at}: ไฟล์เสียงไม่ใช่ .ogg (Vorbis) ที่เกมอ่านได้` });
    }
    if (e.type === "particle" && !e.fx) out.push({ level: "error", msg: `${at}: อนุภาคยังไม่มีค่า` });
    if (e.type === "effect" && !e.fxId) out.push({ level: "error", msg: `${at}: ยังไม่ได้เลือกเอฟเฟค` });
    if (e.f > p.length) out.push({ level: "warn", msg: `${at}: อยู่หลังจบท่า สกิลจะยาวขึ้นตามเหตุการณ์นี้` });
  }
  const secs = p.length / p.fps;
  if (secs > 60) out.push({ level: "warn", msg: `ท่ายาว ${secs.toFixed(1)} วินาที ไฟล์จะใหญ่ขึ้น` });
  for (const h of p.holds) if (h.e > p.length) out.push({ level: "warn", msg: "ช่วงกระตุกเลยท้ายท่า ส่วนเกินจะถูกตัด" });
  if (p.trigger.type !== "function" && !p.trigger.item.trim()) out.push({ level: "warn", msg: "ชื่อไอเทมว่าง จะใช้ชื่อสกิลแทน" });
  return out;
}

// ------------------------------------------------------------------ pieces
export function animationJSON(p, n, tracks = playerTracks(p), id = n.anim, allow = BONES, hold = false, def = null) {
  const bones = {};
  for (const b of allow) {
    const t = tracks[b];
    if (!t) continue;
    const entry = {};
    for (const [ch, key] of [["rot", "rotation"], ["pos", "position"]]) {
      if (!t[ch].length) continue;
      const baked = bakeChannel(p, t[ch]);
      if (baked.length === 1) { entry[key] = baked[0].v || baked[0].post; continue; }
      // keys like "1.0" (never "1"): integer-like keys would jump to the front of a JS object and break time order
      const kf = {};
      for (const k of baked) kf[timeKey(k.t)] = k.v ? k.v : { pre: k.pre, post: k.post };
      entry[key] = kf;
    }
    if (Object.keys(entry).length) bones[b] = entry;
  }
  // smooth joints: the slices and the joint each turn an equal share
  for (const b of (def && def.bones) || []) {
    const e = b.bend && b.bend.length && bones[b.name] && bones[b.name].rotation;
    if (!e) continue;
    const n1 = b.bend.length + 1, part = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === "number" ? Math.round((x / n1) * 1000) / 1000 : `(${x})/${n1}`)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, part(x)])) : v);
    const r = part(e);
    bones[b.name].rotation = r;
    for (const sl of b.bend) bones[sl] = { rotation: r };
  }
  const a = { loop: hold ? "hold_on_last_frame" : false, animation_length: Math.round((p.length / p.fps) * 10000) / 10000, bones };
  return { format_version: "1.10.0", animations: { [id]: a } };
}

function skillData(p, n, ids, cast = { actors: [] }) {
  const cam = bakeCamera(p);
  const ev = [];
  let end = Math.round((p.length / p.fps) * 20);
  for (const e of p.events) {
    const t = tickOf(p, e.f);
    end = Math.max(end, t + Math.ceil(eventSeconds(e) * 20));
    if (e.type === "shake") ev.push({ t, k: "shake", i: +e.intensity.toFixed(3), s: +e.seconds.toFixed(3), m: e.mode === "positional" ? "positional" : "rotational" });
    if (e.type === "fade") ev.push({ t, k: "fade", a: +e.fin.toFixed(3), h: +e.hold.toFixed(3), b: +e.fout.toFixed(3), c: hexRGB(e.color) });
    if (e.type === "sound") ev.push({ t, k: "sound", id: ids.sound.get(e.sid), v: +e.volume.toFixed(3), pi: +e.pitch.toFixed(3), m: e.mode === "player" ? "player" : "world" });
    if (e.type === "particle") ev.push({ t, k: "fx", id: ids.fx.get(e.id), o: e.fx.off.map((v) => +(+v).toFixed(3)) });
    if (e.type === "effect" && ids.bfx && ids.bfx.has(e.id)) { const F = ids.bfx.get(e.id); ev.push({ t, k: "bfx", tag: F.tag, o: F.o }); end = Math.max(end, t + F.len + 2); }
  }
  if (cam.length) end = Math.max(end, cam.length - 1);
  return { tag: n.tag, anim: Object.keys(playerTracks(p)).length ? n.anim : null, item: n.item, trigger: p.trigger.type,
    end, cam, fov: !!(p.camera.on && p.camera.fov && cam.length), ev: ev.sort((a, b) => a.t - b.t), actors: cast.actors,
    bfx: ids.bfx ? Object.fromEntries([...ids.bfx.values()].map((F) => [F.tag, { ent: F.ent, len: F.len, ev: F.ev }])) : {} };
}

export function scriptJS(data) {
  return `// Made with Bedrock Studio. @minecraft/server ${SERVER}, game ${MIN_ENGINE.join(".")}+
import { world, system, EasingType, EquipmentSlot, InputButton, MolangVariableMap, BlockPermutation } from "@minecraft/server";

const S = ${JSON.stringify(data)};
${Object.keys(data.bfx || {}).length ? runtimeCore() : ""}
const busy = new Set();
const D2R = Math.PI / 180;

function holding(p) {
  try { const it = p.getComponent("minecraft:equippable").getEquipment(EquipmentSlot.Mainhand); return !!it && it.typeId === S.item; }
  catch (e) { return false; }
}
// offset [forward, up, right] in blocks, turned to where the player faced when the skill started
function place(base, yaw, f, u, r) {
  return { x: base.x - Math.sin(yaw) * f - Math.cos(yaw) * r, y: base.y + u, z: base.z + Math.cos(yaw) * f - Math.sin(yaw) * r };
}
function camAt(base, yaw, c) {
  // camera samples are [x(left), y, z(forward), yaw, pitch, fov] relative to the player at yaw 0
  return { x: base.x + c[0] * Math.cos(yaw) - c[2] * Math.sin(yaw), y: base.y + c[1], z: base.z + c[0] * Math.sin(yaw) + c[2] * Math.cos(yaw) };
}

// leftovers from a cutscene cut short (world closed mid-skill)
function sweep(dim, at) {
  for (const a of S.actors) { try { for (const e of dim.getEntities({ type: a.type, location: at, maxDistance: 96 })) e.remove(); } catch (x) { } }
}

function run(p) {
  if (!p || busy.has(p.id)) return;
  busy.add(p.id);
  const base = { ...p.location }, yawDeg = p.getRotation().y, yaw = yawDeg * D2R, dim = p.dimension;
  // extra actors appear first; everything starts two ticks later so their models exist on screen before moving
  const cast = [];
  if (S.actors.length) {
    sweep(dim, base);
    for (const a of S.actors) {
      try {
        const e = dim.spawnEntity(a.type, camAt(base, yaw, a.o));
        e.setRotation({ x: 0, y: yawDeg + a.yaw });
        cast.push([e, a]);
      } catch (x) { }
    }
  }
  let t = 0, ei = 0, lastFov = null, job = null;
  const stop = () => {
    if (job !== null) system.clearRun(job);
    for (const [e] of cast) { try { if (e.isValid) e.remove(); } catch (x) { } }
    busy.delete(p.id);
  };
  // tick 0 runs right away so the camera and events line up with the animation start
  const step = () => {
    try {
      if (!p.isValid) { stop(); return false; }
      if (S.cam.length && t < S.cam.length) {
        const c = S.cam[t];
        const opt = { location: camAt(base, yaw, c), rotation: { x: c[4], y: yawDeg + c[3] } };
        if (t > 0) opt.easeOptions = { easeTime: 0.05, easeType: EasingType.Linear };
        p.camera.setCamera("minecraft:free", opt);
        if (S.fov && c[5] !== lastFov) { p.camera.setFov({ fov: c[5], easeOptions: { easeTime: 0.05, easeType: EasingType.Linear } }); lastFov = c[5]; }
      }
      while (ei < S.ev.length && S.ev[ei].t <= t) {
        const e = S.ev[ei++];
        try {
          if (e.k === "shake") p.runCommand(\`camerashake add @s \${e.i} \${e.s} \${e.m}\`);
          else if (e.k === "fade") p.camera.fade({ fadeTime: { fadeInTime: e.a, holdTime: e.h, fadeOutTime: e.b }, fadeColor: { red: e.c[0], green: e.c[1], blue: e.c[2] } });
          else if (e.k === "sound") { if (e.m === "player") p.playSound(e.id, { volume: e.v, pitch: e.pi }); else dim.playSound(e.id, p.location, { volume: e.v, pitch: e.pi }); }
          else if (e.k === "fx") dim.spawnParticle(e.id, place(base, yaw, e.o[0], e.o[1], e.o[2]));
          else if (e.k === "bfx" && S.bfx[e.tag]) bfxPlay(p, S.bfx[e.tag], base, yawDeg, null, e.o);
        } catch (x) { }
      }
      if (t >= S.end + 2) {
        if (S.cam.length) { try { p.camera.clear(); } catch (e) { } }
        if (S.fov) { try { p.runCommand("camera @s fov_clear 0.5 in_out_sine"); } catch (e) { } }
        stop();
        return false;
      }
      t++;
      return true;
    } catch (e) { stop(); return false; }
  };
  const go = () => {
    try { if (S.anim) p.playAnimation(S.anim, { blendOutTime: 0.15 }); } catch (e) { }
    for (const [e, a] of cast) { try { if (a.anim && e.isValid) e.playAnimation(a.anim, { blendOutTime: 0 }); } catch (x) { } }
    if (step()) job = system.runInterval(() => { step(); }, 1);
  };
  if (cast.length) system.runTimeout(go, 2); else go();
}

if (S.trigger === "use") world.afterEvents.itemUse.subscribe((ev) => { if (ev.itemStack && ev.itemStack.typeId === S.item) run(ev.source); });
if (S.trigger === "hold") world.afterEvents.itemStartUse.subscribe((ev) => { if (ev.itemStack && ev.itemStack.typeId === S.item) run(ev.source); });
if (S.trigger === "swing") world.afterEvents.playerSwingStart.subscribe((ev) => { if (holding(ev.player)) run(ev.player); });
if (S.trigger === "sneak") world.afterEvents.playerButtonInput.subscribe((ev) => { if (ev.newButtonState === "Pressed" && holding(ev.player)) run(ev.player); }, { buttons: [InputButton.Sneak] });
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id === "${NS}:run" && ev.message.trim() === S.tag && ev.sourceEntity && ev.sourceEntity.typeId === "minecraft:player") run(ev.sourceEntity);
});
`;
}

function manifest(kind, name, desc, u, mu, version, deps, script) {
  const m = { format_version: 2, header: { name, description: desc, uuid: u, version, min_engine_version: MIN_ENGINE },
    modules: [{ type: kind, uuid: mu, version }] };
  if (script) m.modules.push({ type: "script", language: "javascript", uuid: script, version, entry: "scripts/main.js" });
  if (deps) m.dependencies = deps;
  return m;
}

async function canvasPNG(canvas) {
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

function iconCanvas(size, label, item) {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  if (item) {
    // 16x16 pixel icon: a small glowing diamond
    const px = (x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      if (d < 6.5) px(x, y, d < 2.5 ? "#e9fffb" : d < 4.5 ? "#3fd3c2" : "#1f7f78");
    }
    return c;
  }
  g.fillStyle = "#15181e"; g.fillRect(0, 0, size, size);
  g.fillStyle = "#3fd3c2"; g.beginPath(); g.moveTo(size / 2, 14); g.lineTo(size - 14, size / 2); g.lineTo(size / 2, size - 14); g.lineTo(14, size / 2); g.closePath(); g.fill();
  g.fillStyle = "#15181e"; g.font = `bold ${Math.round(size * 0.28)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(label.slice(0, 2).toUpperCase(), size / 2, size / 2 + 2);
  return c;
}

// ------------------------------------------------------------------ build
export async function build(p, sounds) {
  const n = names(p);
  const ver = [1, 0, (p.pack.version || 0) + 1];
  const RP = `${n.folder}_RP`, BP = `${n.folder}_BP`;
  const files = [];
  const add = (name, data) => files.push({ name, data: typeof data === "string" ? data : data });
  const json = (o) => JSON.stringify(o, null, 1);

  // particles + textures
  const ids = { sound: new Map(), fx: new Map() };
  const texUsed = new Set();
  p.events.filter((e) => e.type === "particle" && e.fx).forEach((e, i) => {
    const id = `${NS}:${n.tag}_fx${i}`;
    ids.fx.set(e.id, id);
    texUsed.add(e.fx.tex);
    add(`${RP}/particles/${n.tag}_fx${i}.json`, json(bedrockParticle(id, `textures/${NS}/${n.tag}/fx_${e.fx.tex}`, e.fx)));
  });
  for (const t of texUsed) add(`${RP}/textures/${NS}/${n.tag}/fx_${t}.png`, await canvasPNG(textureCanvas(t)));

  // sounds
  const defs = {};
  let si = 0;
  for (const sid of new Set(p.events.filter((e) => e.type === "sound" && e.sid).map((e) => e.sid))) {
    const id = `${NS}.${n.tag}.s${si}`;
    ids.sound.set(sid, id);
    add(`${RP}/sounds/${NS}/${n.tag}/s${si}.ogg`, sounds.get(sid));
    defs[id] = { category: "player", min_distance: 2.0, max_distance: 48.0, sounds: [{ name: `sounds/${NS}/${n.tag}/s${si}`, volume: 1.0 }] };
    si++;
  }
  if (si) add(`${RP}/sounds/sound_definitions.json`, json({ format_version: "1.20.20", sound_definitions: defs }));

  // animation
  if (Object.keys(playerTracks(p)).length) add(`${RP}/animations/${n.tag}.animation.json`, json(animationJSON(p, n)));
  // extra actors (entities) and the held item (attachable)
  const cast = await buildActors(p, { add, json, RP, BP, NS, n, canvasPNG, animJSON: (tracks, id, allow, hold, def) => animationJSON(p, n, tracks, id, allow, hold, def) });

  // item
  const itemName = (p.trigger.item || p.name).trim() || p.name;
  if (p.trigger.type !== "function") {
    add(`${RP}/textures/items/${NS}_${n.tag}.png`, await canvasPNG(iconCanvas(16, p.name, true)));
    add(`${RP}/textures/item_texture.json`, json({ resource_pack_name: n.folder, texture_name: "atlas.items",
      texture_data: { [`${NS}_${n.tag}`]: { textures: `textures/items/${NS}_${n.tag}` } } }));
    const comps = { "minecraft:icon": { textures: { default: `${NS}_${n.tag}` } }, "minecraft:display_name": { value: itemName }, "minecraft:max_stack_size": 1 };
    if (p.trigger.type === "hold") comps["minecraft:use_modifiers"] = { use_duration: 3600, movement_modifier: 1.0 };
    add(`${BP}/items/${n.tag}.json`, json({ format_version: "1.21.40", "minecraft:item": {
      description: { identifier: n.item, menu_category: { category: "equipment" } }, components: comps } }));
  }

  // effects from the Effects Studio: their particles, models and timelines go into this pack
  const fxEvents = p.events.filter((e) => e.type === "effect" && e.fxId);
  if (fxEvents.length) {
    ids.bfx = new Map();
    const atlas = spriteAtlas(), done = new Map();
    for (const e of fxEvents) {
      // one export per effect and size; position, direction and follow are applied when it plays
      const sc = Math.max(0.1, +(e.scale || 1)), key = `${e.fxId}|${sc.toFixed(2)}`;
      if (!done.has(key)) {
        let fp = null;
        try { fp = await store.loadProject(e.fxId); } catch (x) { fp = null; }
        if (!fp) throw new Error(`ไม่พบเอฟเฟค "${e.name}" (ถูกลบไปแล้ว?)`);
        const fe = normalizeEffect(fp);
        const tag = `${fxTag(fe)}${Math.abs(sc - 1) > 1e-3 ? `_s${Math.round(sc * 100)}` : ""}`;
        fe.size = (fe.size || 1) * sc;
        done.set(key, await exportEffect(fe, { add, json, RP, BP, canvasPNG, atlas }, { tag }));
      }
      ids.bfx.set(e.id, { ...done.get(key), o: { off: (e.off || [0, 0, 0]).map((v) => +(+v).toFixed(3)), yaw: +(+(e.yaw || 0)).toFixed(1), follow: !!e.follow } });
    }
    add(`${RP}/textures/${BFX}/sprites.png`, await canvasPNG(atlas.canvas));
  }
  const data = skillData(p, n, ids, cast);
  add(`${BP}/scripts/main.js`, scriptJS(data));
  // /function <tag> plays the skill, /function <tag>_item gives the skill item
  add(`${BP}/functions/${n.fn}.mcfunction`, `scriptevent ${NS}:run ${n.tag}\n`);
  if (p.trigger.type !== "function") add(`${BP}/functions/${n.fn}_item.mcfunction`, `give @s ${n.item}\n`);

  const icon = await canvasPNG(iconCanvas(128, p.name, false));
  add(`${RP}/pack_icon.png`, icon);
  add(`${BP}/pack_icon.png`, icon);
  add(`${RP}/manifest.json`, json(manifest("resources", `${p.name} RP`, "Bedrock Studio", p.pack.rp, p.pack.rpm, ver)));
  add(`${BP}/manifest.json`, json(manifest("data", `${p.name} BP`, `/function ${n.fn}`, p.pack.bp, p.pack.bpm, ver,
    [{ uuid: p.pack.rp, version: ver }, { module_name: "@minecraft/server", version: SERVER }], p.pack.script)));

  selfCheck(files, n);
  return { bytes: zip(files), files, names: n, version: ver, data };
}

// Last line of defence: every JSON parses, animation keys are only arrays or pre/post pairs in rising time order.
export function selfCheck(files, n) {
  for (const f of files) {
    if (!f.name.endsWith(".json")) continue;
    const o = JSON.parse(typeof f.data === "string" ? f.data : new TextDecoder().decode(f.data));
    if (f.name.includes("/animations/") && !f.name.includes("/animations/bfx/")) {   // effect animations carry Molang on purpose
      for (const a of Object.values(o.animations)) for (const [bone, ch] of Object.entries(a.bones)) {
        if (Object.keys(o.animations)[0] === n.anim && !BONES.includes(bone)) throw new Error(`bone ${bone}`);
        for (const v of Object.values(ch)) {
          if (Array.isArray(v)) { if (!v.every(Number.isFinite)) throw new Error("bad value"); continue; }
          let last = -1;
          for (const [t, k] of Object.entries(v)) {
            const tt = Number(t);
            if (!(tt > last)) throw new Error("key order");
            last = tt;
            const ok = Array.isArray(k) ? k.every(Number.isFinite) : (k.pre && k.post && !("lerp_mode" in k) && [...k.pre, ...k.post].every(Number.isFinite));
            if (!ok) throw new Error(`bad key ${bone} ${t}`);
          }
        }
      }
    }
  }
  return true;
}

export const fileName = (p) => `${slugify(p.name, "skill")}.mcaddon`;
