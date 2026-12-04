// Skill moves: whole effects composed the way VFX artists build them - anticipation (gather, rune, charge),
// contact (flash, shake), body (pixel art on world-locked crossed planes), secondary (sparks, dust, debris) and
// dissipation (smoke, embers, ground light fading). Built from pixelfx art (recoloured by the chosen palette),
// the studio's particle pieces and real ground light. Every layer stays editable after it is added.
import { newLayer } from "./model.js";
import { kit } from "./recipes.js";
import { pxDefaults } from "./pixel.js";

export const COMBO_CATS = ["ปล่อยพลัง", "ฟันดาบ", "ระเบิด", "ธาตุ", "เวทมนตร์", "ออร่า"];
// palette -> colour theme of the particle pieces
export const PAL_THEME = { fire: "fire", ember: "fire", lava: "inferno", ice: "ice", water: "ocean", electric: "volt", volt: "volt", poison: "toxic",
  holy: "holy", heal: "nature", arcane: "arcane", shadow: "void", blood: "blood", earth: "sun", stone: "shadow", gold: "sun", leaf: "nature",
  metal: "ice", bone: "holy", neon: "cyber", cyber: "cyber", matrix: "toxic", candy: "sakura", night: "shadow", smoke: "shadow", dust: "sun", wood: "sun" };

const H = [0, 1.25, 0.6];   // the hands
const K = 20;               // art pixels per block

export const COMBOS = [];
const combo = (id, label, cat, pose, pal, main, build, desc) => COMBOS.push({ id, label, cat, pose, pal, main, build, desc });

// a pixel piece; P is the pixelfx module, o.pal overrides every piece's palette
function piece(P, o, id, over = {}) {
  const m = P.FX[id].meta, d = pxDefaults(id, m);
  return newLayer("pixel", { name: m.name, src: { kind: "pfx", id, palette: over.pal !== undefined ? over.pal : o.pal ?? null, seed: over.seed || 0, light: over.light ?? 1, flip: false },
    mount: over.mount || d.mount, planes: over.planes || 3, at: over.at || d.at, len: m.duration, loops: over.loops || 1, scale: over.scale || 1,
    start: over.start || 0, speed: over.speed || 1, opacity: over.opacity ?? 1, move: over.move || [0, 0, 0] });
}
// how far ahead the art of a directional piece reaches (blocks)
const reach = (P, id, scale = 1, frac = 0.85) => { const m = P.FX[id].meta; return ((m.size[0] - m.origin[0]) * frac * scale) / K; };
const ahead = (z, y = 0, x = 0) => [x, y, z];

// ---------------- ปล่อยพลัง
combo("ultimate_wave", "คลื่นพลังทำลายล้าง", "ปล่อยพลัง", "beam", "arcane", "arcane/arcane-beam", (P, o) => {
  const c = 1.5, S = 2.2, end = H[2] + reach(P, "arcane/arcane-beam", S, 0.75);
  return [
    kit.rune(0, c + 2.6, 2.2, 40), kit.groundGlow(0.05, c + 2.6, 3.4), kit.gather(0.1, c - 0.2, H, 3), kit.light(0, c + 2.6, [0, 1.2, 0.5], 13),
    piece(P, o, "arcane/spell-charge", { at: H, scale: 1.6, loops: Math.ceil(c / 1.6), mount: "cross" }),
    kit.flash(c, 0.14, 0.7), kit.flash(c + 0.06, 0.08, 0.9, "black"), kit.shake(c, 2.6, 0.7),
    piece(P, o, "arcane/arcane-beam", { at: H, scale: S, loops: 2, start: c, planes: 3 }),
    piece(P, o, "explosions/plasma-explosion", { at: ahead(end, 1.3), scale: 1.7, start: c + 0.1 }),
    piece(P, o, "explosions/plasma-explosion", { at: ahead(end, 1.3), scale: 1.3, start: c + 1.1, seed: 3 }),
    kit.sparks(c + 0.05, ahead(end, 1.3), 50, [8, 18]), kit.dust(c, [0, 0.1, 0], 18, { dir: "back", cone: 50 }),
    kit.light(c, 2.5, ahead(end / 2, 1.3), 15, end / 2), kit.light(c + 0.1, 2.4, ahead(end, 1.3), 15),
    kit.smoke(c + 2.2, [0, 0.5, 1], 8),
  ];
}, "ชาร์จพลังเวทที่มือ แล้วปล่อยลำแสงยักษ์ ระเบิดซ้อนสองจังหวะที่ปลาย");
combo("dragon_breath", "ลมหายใจมังกร", "ปล่อยพลัง", "push", "fire", "fire/fire-breath", (P, o) => [
  piece(P, o, "fire/flame-pillar", { at: [0, 0, 0], scale: 0.6, mount: "cross", speed: 2.4 }),
  kit.shake(0.4, 2.2, 0.4), kit.flash(0.4, 0.1, 0.35),
  piece(P, o, "fire/fire-breath", { at: H, scale: 2.4, loops: 3, start: 0.4 }),
  piece(P, o, "fire/flamethrower", { at: [0, 1.1, 0.6], scale: 1.6, loops: 2, start: 0.55, planes: 2 }),
  kit.light(0.4, 4.5, ahead(4, 1.2), 15, 8), kit.smoke(1.5, ahead(6, 1.5), 12, { radius: 2, gravity: -1.5 }),
], "พ่นไฟเป็นกรวยยาวไปข้างหน้า ควันลอยตามหลัง");
combo("hydro_cannon", "ปืนใหญ่น้ำ", "ปล่อยพลัง", "beam", "water", "water/water-jet", (P, o) => {
  const end = H[2] + reach(P, "water/water-jet", 2.4, 0.8);
  return [kit.rune(0, 3, 1.8, 30), piece(P, o, "water/water-orb", { at: H, scale: 1.4, loops: 1, speed: 2.5 }),
    kit.flash(0.9, 0.08, 0.3), kit.shake(0.9, 1.8, 0.45),
    piece(P, o, "water/water-jet", { at: H, scale: 2.4, loops: 2, start: 0.9 }),
    piece(P, o, "water/splash", { at: ahead(end, 0), scale: 1.8, start: 1.0 }),
    piece(P, o, "water/wave-crash", { at: ahead(end - 1, 0), scale: 1.3, start: 1.6, mount: "beam" }),
    kit.light(0.9, 2.2, ahead(end / 2, 1.2), 12, end / 2)];
}, "ลูกน้ำรวมตัวที่มือ ยิงน้ำแรงดันสูง กระแทกเป็นคลื่น");
combo("thunder_cannon", "ปืนใหญ่สายฟ้า", "ปล่อยพลัง", "beam", "volt", "lightning/chain-lightning", (P, o) => [
  piece(P, o, "lightning/charge-up", { at: [0, 0, 0], scale: 1.2 }),
  kit.flash(1.6, 0.1, 0.6), kit.flash(1.66, 0.06, 0.8, "black"), kit.shake(1.6, 1.2, 0.8),
  piece(P, o, "lightning/chain-lightning", { at: H, scale: 2.2, start: 1.6 }),
  piece(P, o, "lightning/zap-hit", { at: ahead(9, 1.3), scale: 2, start: 1.75 }),
  piece(P, o, "lightning/thunderclap", { at: ahead(10, 0), scale: 1.4, start: 1.8 }),
  kit.light(1.6, 1.2, ahead(5, 1.2), 15, 6),
], "ชาร์จไฟฟ้ารอบตัว ปล่อยสายฟ้าลูกโซ่ยิงไกล ฟ้าผ่าที่ปลาย");

// ---------------- ฟันดาบ
combo("crescent_cross", "ฟันจันทร์เสี้ยวคู่", "ฟันดาบ", "slash", "ice", "melee/double-slash", (P, o) => [
  piece(P, o, "melee/double-slash", { at: [0, 1.0, 0.3], scale: 2.2, planes: 3 }),
  piece(P, o, "impacts/crit-hit", { at: ahead(3.2, 1.2), scale: 1.6, start: 0.35 }),
  kit.flash(0.38, 0.06, 0.4), kit.shake(0.35, 0.35, 0.6), kit.sparks(0.38, ahead(3, 1.3), 30, [6, 12]), kit.light(0.3, 0.6, ahead(2.5, 1.2), 13),
], "ฟันกากบาทขนาดใหญ่ กระแทกคริติคอลกลางกากบาท");
combo("moon_reaper", "เคียวจันทร์มรณะ", "ฟันดาบ", "slash", "shadow", "melee/scythe-reap", (P, o) => [
  piece(P, o, "shadow/curse", { at: [0, 0, 0], scale: 1.4, speed: 2 }),
  piece(P, o, "melee/scythe-reap", { at: [0, 1.0, 0.3], scale: 2.4, start: 0.5 }),
  piece(P, o, "shadow/shadow-tendrils", { at: ahead(3.5, 0), scale: 1.4, start: 0.9 }),
  kit.shake(0.8, 0.5, 0.6), kit.flash(0.8, 0.08, 0.5, "black"), kit.light(0.5, 1.8, ahead(2.5, 1), 9),
], "ปลุกคำสาปแล้วฟันเคียวยักษ์ หนวดเงาโผล่จากพื้น");
combo("tempest_spin", "พายุดาบหมุน", "ฟันดาบ", "slash", "electric", "melee/spin-slash", (P, o) => [
  piece(P, o, "melee/spin-slash", { at: [0, 0.9, 0], scale: 2.2, mount: "cross", planes: 2 }),
  piece(P, o, "melee/spin-slash", { at: [0, 0.9, 0], scale: 2.2, mount: "cross", planes: 2, start: 0.35, seed: 2 }),
  piece(P, o, "impacts/heavy-landing", { at: [0, 0, 0], scale: 1.6, start: 0.7 }),
  kit.shake(0.05, 1.0, 0.45), kit.floorRing(0.7, 5, 0.6), kit.dust(0.7, [0, 0.1, 0], 20), kit.light(0, 1.4, [0, 1, 0], 13),
], "หมุนฟันรอบตัวสองรอบ ปิดท้ายด้วยแรงกระแทกพื้น");
combo("heaven_cleave", "ผ่าฟ้าแยกดิน", "ฟันดาบ", "slash", "holy", "melee/heavy-cleave", (P, o) => [
  piece(P, o, "melee/heavy-cleave", { at: [0, 0.9, 0.3], scale: 2.4 }),
  piece(P, o, "nature/quake", { at: ahead(1.5, 0), scale: 1.6, mount: "beam", start: 1.0 }),
  piece(P, o, "holy/smite", { at: ahead(5, 0), scale: 1.4, start: 1.0 }),
  kit.flash(1.0, 0.1, 0.6), kit.shake(1.0, 0.9, 1.1), kit.dust(1.0, ahead(3, 0.1), 22, { radius: 1.5 }), kit.light(1.0, 1.6, ahead(5, 1), 15, 4),
], "ฟันลงพื้นสุดแรง พื้นแยกเป็นแนว แสงศักดิ์สิทธิ์ผ่าลงปลายทาง");

// ---------------- ระเบิด
combo("meteor_rain", "อุกกาบาตถล่ม", "ระเบิด", "raise", "fire", "fire/meteor", (P, o) => {
  const hit = 0.62;   // fire/meteor strikes the floor 0.62 s in: flash, shake and the blast land on that frame
  return [
    kit.rune(0, hit + 0.25, 3, 60, [0, 0.06, 8]), kit.groundGlow(0, hit + 0.4, 4, [0, 0.05, 8]),
    piece(P, o, "fire/meteor", { at: ahead(8, 0), scale: 1.7 }),
    kit.flash(hit, 0.12, 0.8), kit.flash(hit + 0.05, 0.06, 0.6, "black"), kit.shake(hit, 1.0, 1.4),
    piece(P, o, "explosions/small-explosion", { at: ahead(8, 0), scale: 1.6, start: hit - 0.02, speed: 1.8 }),
    piece(P, o, "fire/fire-ring", { at: ahead(8, 0), scale: 1.4, start: hit + 0.08, speed: 1.4, mount: "cross" }),
    kit.sparks(hit, ahead(8, 0.6), 60, [8, 18], { gravity: 14 }), kit.dust(hit, ahead(8, 0.1), 20, { radius: 2 }),
    kit.light(hit, 2.4, ahead(8, 1.5), 15),
  ];
}, "อุกกาบาตตกจากฟ้าลงเป้าข้างหน้า กระแทกพร้อมแฟลชและระเบิดไฟทันที");
combo("dark_nova", "ดาวดับมืด", "ระเบิด", "raise", "shadow", "shadow/dark-explosion", (P, o) => [
  piece(P, o, "explosions/implosion", { at: ahead(6, 1.5), scale: 1.6 }),
  piece(P, o, "shadow/dark-explosion", { at: ahead(6, 0), scale: 1.6, start: 1.5 }),
  kit.flash(1.5, 0.12, 0.85, "black"), kit.shake(1.5, 1.4, 1.1), kit.gather(0, 1.4, ahead(6, 1.5), 4.5), kit.light(1.5, 2, ahead(6, 1.5), 10),
], "ทุกอย่างถูกดูดเข้าจุดเดียว แล้วระเบิดมืดยักษ์");
combo("plasma_storm", "พายุพลาสมา", "ระเบิด", "push", "arcane", "explosions/plasma-explosion", (P, o) => [
  piece(P, o, "explosions/plasma-explosion", { at: ahead(5, 1.4, -2), scale: 1.3 }),
  piece(P, o, "explosions/plasma-explosion", { at: ahead(7, 1.6, 2), scale: 1.4, start: 0.3, seed: 2 }),
  piece(P, o, "explosions/plasma-explosion", { at: ahead(9, 1.5, 0), scale: 1.9, start: 0.6, seed: 4 }),
  piece(P, o, "scifi/emp-blast", { at: ahead(9, 0), scale: 1.6, start: 0.8 }),
  kit.shake(0, 1.6, 0.7), kit.light(0, 2.2, ahead(7, 1.3), 14),
], "ระเบิดพลาสมาสามลูกไล่ลึกเข้าไป ปิดด้วยคลื่น EMP");
combo("mega_blast", "ระเบิดมหาประลัย", "ระเบิด", "raise", "fire", "explosions/big-explosion", (P, o) => [
  piece(P, o, "explosions/big-explosion", { at: ahead(10, 0), scale: 1.5 }),
  kit.flash(0.2, 0.2, 0.9), kit.shake(0.2, 2.2, 1.5), kit.light(0.2, 4, ahead(10, 2), 15), kit.light(0.3, 3.5, ahead(10, 6), 15),
], "ระเบิดยักษ์โดมขาว ลูกไฟพุ่งเป็นเห็ด");

// ---------------- ธาตุ
combo("glacier_burst", "ระเบิดธารน้ำแข็ง", "ธาตุ", "ground", "ice", "ice/frost-nova", (P, o) => [
  piece(P, o, "ice/frost-nova", { at: [0, 0, 0], scale: 1.6 }),
  piece(P, o, "ice/ice-spikes", { at: [0, 0, 1], scale: 1.6, start: 1.2, mount: "beam" }),
  piece(P, o, "ice/snowflake-burst", { at: [0, 1.6, 0], scale: 1.4, start: 1.0 }),
  kit.shake(1.2, 0.6, 0.6), kit.light(0.8, 2.6, [0, 1, 0], 12),
], "เกล็ดหิมะหมุนรอบตัว ระเบิดเป็นวงน้ำแข็ง หนามพุ่งไปข้างหน้า");
combo("earth_fang", "เขี้ยวพสุธา", "ธาตุ", "ground", "earth", "nature/earth-spike", (P, o) => [
  piece(P, o, "impacts/heavy-landing", { at: [0, 0, 0], scale: 1.5 }),
  piece(P, o, "nature/earth-spike", { at: [0, 0, 1], scale: 1.8, start: 0.25, mount: "beam" }),
  piece(P, o, "nature/boulder", { at: [0, 0, 2], scale: 1.4, start: 0.6, mount: "beam" }),
  kit.shake(0.2, 1.4, 1.1), kit.dust(0.25, ahead(4, 0.1), 20, { radius: 2 }), kit.light(0.2, 1.5, ahead(3, 1), 11),
], "ทุบพื้น หินแหลมพุ่งเป็นแนว ก้อนหินกลิ้งตาม");
combo("inferno_pillars", "เสาเพลิงนรกสามต้น", "ธาตุ", "raise", "lava", "fire/flame-pillar", (P, o) => [
  piece(P, o, "fire/flame-pillar", { at: ahead(4, 0, -1.5), scale: 1.1, speed: 1.3 }),
  piece(P, o, "fire/flame-pillar", { at: ahead(6.5, 0, 1.5), scale: 1.2, start: 0.35, speed: 1.3, seed: 2 }),
  piece(P, o, "fire/flame-pillar", { at: ahead(9, 0), scale: 1.4, start: 0.7, speed: 1.3, seed: 3 }),
  kit.shake(0.3, 3.5, 0.5), kit.light(0.3, 3.6, ahead(4, 1.2, -1.5), 15), kit.light(0.6, 3.4, ahead(6.5, 1.2, 1.5), 15), kit.light(1, 3.2, ahead(9, 1.2), 15),
], "เสาไฟพุ่งจากพื้นสามต้นไล่ไปข้างหน้า");
combo("cyclone", "พายุไซโคลน", "ธาตุ", "raise", "leaf", "nature/tornado", (P, o) => [
  piece(P, o, "nature/tornado", { at: ahead(3, 0), scale: 1.9, loops: 2, move: [0, 0, 3] }),
  piece(P, o, "nature/leaf-storm", { at: ahead(3, 0.5), scale: 1.6, loops: 2, move: [0, 0, 3] }),
  kit.shake(0, 3.8, 0.3), kit.dust(0, ahead(3, 0.1), 14, { radius: 1.6 }),
], "ทอร์นาโดใบไม้เคลื่อนไปข้างหน้า");
combo("inferno_orb", "ลูกไฟยักษ์พุ่ง", "ธาตุ", "push", "fire", "fire/fireball", (P, o) => [
  piece(P, o, "arcane/spell-charge", { at: H, scale: 1.2, pal: "fire", speed: 2 }),
  piece(P, o, "fire/fireball", { at: H, scale: 2.2, loops: 2, start: 0.8, move: [0, 0, 12] }),
  piece(P, o, "explosions/small-explosion", { at: ahead(H[2] + 12 * 2.4, 0), scale: 1.4, start: 0.8 + 2.4, speed: 1.6 }),
  kit.shake(3.2, 0.8, 1), kit.flash(3.2, 0.1, 0.5), kit.light(3.2, 2, ahead(H[2] + 12 * 2.4, 1.5), 15),
], "ชาร์จลูกไฟ ขว้างพุ่งไกล ระเบิดเมื่อถึงปลายทาง");

// ---------------- เวทมนตร์
combo("judgment", "พิพากษาแห่งแสง", "เวทมนตร์", "raise", "holy", "holy/holy-pillar", (P, o) => [
  kit.rune(0, 3.6, 3, 25, [0, 0.06, 6]), kit.groundGlow(0, 3.6, 4, [0, 0.05, 6]),
  piece(P, o, "holy/holy-pillar", { at: ahead(6, 0), scale: 1.5 }),
  piece(P, o, "holy/feather-burst", { at: ahead(6, 1.5), scale: 1.4, start: 1.2 }),
  kit.flash(0.75, 0.1, 0.5), kit.shake(0.75, 1.2, 0.5), kit.light(0.7, 2.8, ahead(6, 1.5), 15), kit.stars(1, ahead(6, 3), 24, 2.5),
], "วงเวทข้างหน้า แสงจากฟ้าพุ่งลง ขนนกโปรยปราย");
combo("star_fall", "ฝนดาวตก", "เวทมนตร์", "raise", "arcane", "arcane/star-fall", (P, o) => [
  piece(P, o, "arcane/magic-circle-cast", { at: [0, 0, 0], scale: 1.2, speed: 1.5 }),
  piece(P, o, "arcane/star-fall", { at: ahead(6, 0, -2), scale: 1.4, start: 1.2 }),
  piece(P, o, "arcane/star-fall", { at: ahead(8, 0, 2), scale: 1.5, start: 1.5, seed: 2 }),
  piece(P, o, "arcane/mana-burst", { at: ahead(7, 1), scale: 1.6, start: 2.3 }),
  kit.shake(1.4, 2, 0.45), kit.light(1.2, 3, ahead(7, 1.5), 14),
], "ร่ายวงเวท ดาวตกลงสองจุด ระเบิดมานาปิดท้าย");
combo("black_hole", "หลุมดำกลืนกิน", "เวทมนตร์", "push", "shadow", "shadow/black-hole", (P, o) => [
  piece(P, o, "shadow/black-hole", { at: ahead(6, 0.4), scale: 1.3, loops: 2 }),
  piece(P, o, "shadow/soul-drain", { at: ahead(6, 0.5), scale: 1.4, loops: 2 }),
  kit.gather(0.1, 7.5, ahead(6, 1.8), 5, { rate: 110 }), kit.shake(0.2, 7.5, 0.3), kit.light(0, 8, ahead(6, 1.8), 9),
], "หลุมดำลอยข้างหน้า ดูดวิญญาณเข้าไป");
combo("time_stop", "หยุดเวลา", "เวทมนตร์", "raise", "gold", "arcane/time-stop", (P, o) => [
  piece(P, o, "arcane/time-stop", { at: [0, 0, 0], scale: 2 }),
  piece(P, o, "arcane/rune-circle", { at: [0, 0, 0], scale: 1.6, loops: 1 }),
  kit.flash(0.4, 0.15, 0.4), kit.shake(0.4, 0.3, 0.3), kit.light(0, 3.6, [0, 1, 0], 12),
], "นาฬิกาเวทหยุดเวลารอบตัว");

// ---------------- ออร่า
combo("awakening", "ปลุกพลังเทพ", "ออร่า", "raise", "gold", "lightning/charge-up", (P, o) => [
  piece(P, o, "lightning/charge-up", { at: [0, 0, 0], scale: 1.4 }),
  piece(P, o, "holy/sunburst", { at: [0, 1.4, 0], scale: 1.6, start: 2.0, loops: 1 }),
  piece(P, o, "shadow/shadow-flames", { at: [0, 0, 0], scale: 2, start: 2.0, loops: 2, pal: o.pal ?? "gold" }),
  kit.flash(2.0, 0.15, 0.7), kit.shake(0.2, 2, 0.25), kit.shake(2.0, 0.8, 0.9), kit.floorRing(2.0, 7, 0.8), kit.dust(2, [0, 0.1, 0], 22), kit.light(0, 6, [0, 1.2, 0], 15),
], "ชาร์จพลังจนพื้นสั่น แล้วระเบิดออร่าทองลุกท่วมตัว");
combo("dark_aura", "ออร่ามืด", "ออร่า", "idle", "shadow", "shadow/shadow-flames", (P, o) => [
  piece(P, o, "shadow/shadow-flames", { at: [0, 0, 0], scale: 1.9, loops: 3 }),
  piece(P, o, "shadow/necro-skulls", { at: [0, 0.3, 0], scale: 1.3, loops: 2, start: 0.6 }),
  kit.groundGlow(0, 7, 2.6), kit.light(0, 7, [0, 1, 0], 8),
], "เปลวเงาลุกรอบตัว หัวกะโหลกวนลอย");
