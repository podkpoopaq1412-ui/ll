// Project data model. Everything here is plain JSON so it saves, undoes and backs up as text.
import { uid, uuid4, deepClone, isNum, clamp } from "./util.js";
import { JOINTS } from "./rigs.js";
import { cleanParts } from "./parts.js";

// 2: characters live in p.actors (each with its own rig, skin and tracks); p.active is the one being edited.
export const SCHEMA = 2;

export const actorOf = (p) => (p.actors.find((a) => a.id === p.active) || p.actors[0]);
export const T = (p) => actorOf(p).tracks;          // tracks of the actor being edited

export function newActor(role = "player", opts = {}) {
  return {
    id: role === "player" ? "a_player" : uid("a_"), name: opts.name || (role === "player" ? "ผู้เล่น" : "ตัวแสดง"), role,
    rig: opts.rig || { kind: "base", base: opts.base === "alex" ? "alex" : "steve", joints: { ...(opts.joints || {}) } },
    skin: { png: opts.png || null },
    // where the actor stands, relative to the player at the start (blocks; x = left, z = forward), and its yaw
    place: role === "player" ? { x: 0, y: 0, z: 0, yaw: 0 } : { x: 0, y: 0, z: 2.2, yaw: 180 },
    items: [],
    tracks: {},
    expr: {},
  };
}

// An imported model held in a hand or attached to any bone. at = point in the actor's model coords.
export function newItem(geo, png, src, bone, at, rot = [0, 0, 0]) {
  return { id: uid("i_"), name: String(src || geo.name).slice(0, 40), geo, png: png || null, bone, at: [...at], rot: [...rot], scale: 1 };
}

export const EASE_LINEAR = { n: "linear", p: [0, 0, 1, 1] };

export const TRIGGERS = [
  { id: "use", label: "แตะใช้ไอเทม" },
  { id: "swing", label: "ฟันโดยถือไอเทม" },
  { id: "hold", label: "กดค้างไอเทม" },
  { id: "sneak", label: "ย่อตัวขณะถือไอเทม" },
  { id: "function", label: "คำสั่ง /function อย่างเดียว" },
];

export function newProject(name = "สกิลใหม่", body = {}) {
  const now = Date.now();
  const player = newActor("player", body);
  return {
    schema: SCHEMA, id: uid("p_"), name, created: now, modified: now,
    fps: 20, length: 40, loop: false,
    actors: [player], active: player.id,
    holds: [],
    camera: { on: false, fov: false, keys: [] },
    events: [],
    sounds: {},
    trigger: { type: "use", item: name },
    pack: { rp: uuid4(), bp: uuid4(), rpm: uuid4(), bpm: uuid4(), script: uuid4(), version: 0 },
  };
}

// Repair anything missing or out of range so old or hand-edited backups still open.
export function normalize(p) {
  const d = newProject(p && p.name ? String(p.name) : "สกิล");
  const o = Object.assign(d, deepClone(p || {}));
  o.schema = SCHEMA;
  o.name = String(o.name || "สกิล").slice(0, 60);
  o.fps = clamp(Math.round(Number(o.fps) || 20), 1, 60);
  o.length = clamp(Math.round(Number(o.length) || 40), 1, 6000);
  o.loop = !!o.loop;
  // schema 1 had one player rig on the project itself
  if (!p || !Array.isArray(p.actors) || !p.actors.length) {
    const old = (p && p.skin) || {};
    o.actors = [newActor("player", { base: old.slim ? "alex" : "steve", png: old.png })];
    o.actors[0].tracks = deepClone((p && p.tracks) || {});
  }
  delete o.skin; delete o.tracks;
  o.actors = o.actors.filter((a) => a && typeof a === "object").map((a, i) => cleanActor(a, i));
  if (!o.actors.some((a) => a.role === "player")) o.actors[0].role = "player";
  if (!o.actors.some((a) => a.id === o.active)) o.active = o.actors[0].id;
  o.holds = (Array.isArray(o.holds) ? o.holds : []).filter((s) => s && isNum(s.s) && isNum(s.e) && s.e > s.s)
    .map((s) => ({ id: s.id || uid("h_"), s: Math.round(s.s), e: Math.round(s.e), n: clamp(Math.round(s.n || 2), 2, 12) }))
    .sort((a, b) => a.s - b.s);
  const c = o.camera || {};
  o.camera = {
    on: !!c.on, fov: !!c.fov,
    keys: (Array.isArray(c.keys) ? c.keys : []).filter((k) => k && isNum(k.f) && Array.isArray(k.p) && k.p.every(isNum))
      .map((k) => ({ id: k.id || uid("c_"), f: Math.round(k.f), p: k.p.map(Number), yaw: Number(k.yaw) || 0, pitch: clamp(Number(k.pitch) || 0, -89.9, 89.9),
        fov: clamp(Number(k.fov) || 70, 10, 150), e: cleanEase(k.e) }))
      .sort((a, b) => a.f - b.f).filter((k, i, a) => i === 0 || a[i - 1].f !== k.f),
  };
  o.events = (Array.isArray(o.events) ? o.events : []).filter((e) => e && isNum(e.f) && EVENT_DEFAULTS[e.type])
    .map((e) => ({ ...deepClone(EVENT_DEFAULTS[e.type]), ...e, id: e.id || uid("e_"), f: Math.round(e.f) }));
  o.sounds = o.sounds && typeof o.sounds === "object" ? o.sounds : {};
  const trg = o.trigger || {};
  o.trigger = { type: TRIGGERS.some((t) => t.id === trg.type) ? trg.type : "use", item: String(trg.item || o.name).slice(0, 40) };
  o.pack = Object.assign({ rp: uuid4(), bp: uuid4(), rpm: uuid4(), bpm: uuid4(), script: uuid4(), version: 0 }, o.pack || {});
  return o;
}

function cleanTracks(t0) {
  const tr = {};
  for (const [b, t] of Object.entries(t0 || {})) {
    if (!t || b.length > 64) continue;
    const clean = (arr) => (Array.isArray(arr) ? arr : [])
      .filter((k) => k && isNum(k.f) && Array.isArray(k.v) && k.v.length === 3 && k.v.every(isNum))
      .map((k) => ({ f: Math.round(k.f), v: k.v.map(Number), e: cleanEase(k.e) }))
      .sort((x, y) => x.f - y.f)
      .filter((k, i, a) => i === 0 || a[i - 1].f !== k.f);
    const rot = clean(t.rot), pos = clean(t.pos);
    if (rot.length || pos.length) tr[b] = { rot, pos };
  }
  return tr;
}

function cleanActor(a, i) {
  const role = a.role === "player" ? "player" : "actor";
  const d = newActor(role);
  const rig = a.rig && a.rig.kind === "custom" && a.rig.geo && Array.isArray(a.rig.geo.bones)
    ? { kind: "custom", geo: a.rig.geo, src: String(a.rig.src || "") }
    : { kind: "base", base: a.rig && a.rig.base === "alex" ? "alex" : "steve",
      joints: Object.fromEntries(JOINTS.map((j) => [j.id, !!(a.rig && a.rig.joints && a.rig.joints[j.id])])) };
  Object.assign(rig, cleanParts(a.rig));
  const expr = {};
  for (const f of rig.faces) {
    const ks = (a.expr && Array.isArray(a.expr[f.id]) ? a.expr[f.id] : []).filter((k) => k && isNum(k.f) && isNum(k.i))
      .map((k) => ({ f: Math.max(0, Math.round(k.f)), i: clamp(Math.round(k.i), 0, f.bones.length - 1) })).sort((x, y) => x.f - y.f)
      .filter((k, j, arr) => j === 0 || arr[j - 1].f !== k.f);
    if (ks.length) expr[f.id] = ks;
  }
  const pl = a.place || {};
  const n3 = (v, def) => (Array.isArray(v) && v.length === 3 && v.every(isNum) ? v.map(Number) : [...def]);
  return {
    id: String(a.id || (i === 0 ? d.id : uid("a_"))), name: String(a.name || d.name).slice(0, 40), role, rig,
    skin: { png: a.skin && typeof a.skin.png === "string" ? a.skin.png : null },
    place: role === "player" ? { x: 0, y: 0, z: 0, yaw: 0 }
      : { x: clamp(Number(pl.x) || 0, -64, 64), y: clamp(Number(pl.y) || 0, -64, 64), z: clamp(isNum(pl.z) ? pl.z : 2.2, -64, 64), yaw: isNum(pl.yaw) ? ((pl.yaw % 360) + 360) % 360 : 180 },
    items: (Array.isArray(a.items) ? a.items : []).filter((it) => it && it.geo && Array.isArray(it.geo.bones)).slice(0, 8).map((it) => ({
      id: String(it.id || uid("i_")), name: String(it.name || "item").slice(0, 40), geo: it.geo, png: typeof it.png === "string" ? it.png : null,
      bone: String(it.bone || "rightArm"), at: n3(it.at, [0, 0, 0]), rot: n3(it.rot, [0, 0, 0]), scale: clamp(Number(it.scale) || 1, 0.05, 20) })),
    tracks: cleanTracks(a.tracks),
    expr,
  };
}

export function cleanEase(e) {
  if (e && Array.isArray(e.p) && e.p.length === 4 && e.p.every(isNum)) {
    return { n: String(e.n || "custom").slice(0, 30), p: [clamp(e.p[0], 0, 1), clamp(e.p[1], -2, 3), clamp(e.p[2], 0, 1), clamp(e.p[3], -2, 3)] };
  }
  return { ...EASE_LINEAR, p: [...EASE_LINEAR.p] };
}

// ------------------------------------------------------------------ keys
export function track(p, bone, ch, create = false) {
  const tr = T(p);
  if (!tr[bone]) { if (!create) return []; tr[bone] = { rot: [], pos: [] }; }
  return tr[bone][ch];
}
export function keyAt(keys, f) { return keys.find((k) => k.f === f) || null; }

export function setKey(p, bone, ch, f, v) {
  const keys = track(p, bone, ch, true);
  const k = keyAt(keys, f);
  if (k) { k.v = [...v]; return k; }
  const nk = { f, v: [...v], e: cleanEase(null) };
  // a new key in the middle of a segment inherits that segment's curve
  const prev = [...keys].reverse().find((x) => x.f < f);
  if (prev) nk.e = cleanEase(prev.e);
  keys.push(nk); keys.sort((a, b) => a.f - b.f);
  return nk;
}
export function removeKey(p, bone, ch, f) {
  const t = T(p)[bone];
  if (!t) return;
  t[ch] = t[ch].filter((k) => k.f !== f);
  if (!t.rot.length && !t.pos.length) delete T(p)[bone];
}
// Move keys by df frames. Moved keys replace anything they land on.
export function moveKeys(p, sel, df) {
  if (!df) return sel;
  const out = [];
  const byTrack = new Map();
  for (const s of sel) { const id = `${s.bone}|${s.ch}`; if (!byTrack.has(id)) byTrack.set(id, []); byTrack.get(id).push(s.f); }
  for (const [id, fs] of byTrack) {
    const [bone, ch] = id.split("|");
    const keys = track(p, bone, ch);
    const moving = keys.filter((k) => fs.includes(k.f));
    const staying = keys.filter((k) => !fs.includes(k.f));
    for (const k of moving) k.f = clamp(k.f + df, 0, p.length);
    const landed = new Set(moving.map((k) => k.f));
    const merged = staying.filter((k) => !landed.has(k.f)).concat(moving)
      .sort((a, b) => a.f - b.f).filter((k, i, a) => i === 0 || a[i - 1].f !== k.f);
    T(p)[bone][ch] = merged;
    for (const k of moving) out.push({ bone, ch, f: k.f });
  }
  return out;
}

export function allKeyFrames(p, bone = null) {
  const s = new Set();
  for (const b of bone ? [bone] : Object.keys(T(p))) {
    const t = T(p)[b]; if (!t) continue;
    for (const k of t.rot) s.add(k.f);
    for (const k of t.pos) s.add(k.f);
  }
  return [...s].sort((a, b) => a - b);
}

// ------------------------------------------------------------------ events
export const EVENT_TYPES = [
  { id: "particle", label: "อนุภาค" },
  { id: "shake", label: "สั่นกล้อง" },
  { id: "fade", label: "เฟดจอ" },
  { id: "sound", label: "เสียง" },
  { id: "effect", label: "เอฟเฟคของฉัน" },
];
export const EVENT_DEFAULTS = {
  shake: { type: "shake", intensity: 0.5, seconds: 0.6, mode: "rotational" },
  fade: { type: "fade", fin: 0.25, hold: 0.3, fout: 0.4, color: "#000000" },
  sound: { type: "sound", sid: null, volume: 1, pitch: 1, mode: "world" },
  particle: { type: "particle", fx: null },        // fx filled from a particle preset
  effect: { type: "effect", fxId: null, name: "", len: 1, off: [0, 0, 0], yaw: 0, scale: 1, follow: false },   // a project from the Effects Studio, played from where the skill started
};

export function eventSeconds(e) {
  if (e.type === "shake") return e.seconds;
  if (e.type === "fade") return e.fin + e.hold + e.fout;
  if (e.type === "particle" && e.fx) return e.fx.life * (1 + e.fx.lifeVar / 2);
  if (e.type === "effect") return Math.max(0.2, e.len || 1);
  return 0.5;
}

export function lastUsedFrame(p) {
  let m = 0;
  for (const a of p.actors) for (const t of Object.values(a.tracks)) for (const k of [...t.rot, ...t.pos]) m = Math.max(m, k.f);
  for (const k of p.camera.keys) m = Math.max(m, k.f);
  for (const e of p.events) m = Math.max(m, e.f);
  return m;
}
