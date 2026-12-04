// The effect library: families of effects built from reusable pieces, each available in every colour theme.
// Every family is a function of options (power, length...) that returns layers; the user can then change
// any number of any layer. Directional effects fire along +z (the caster's facing), ground effects sit on y = 0.
import { newLayer } from "./model.js";

// ------------------------------------------------------------------ pieces
const P = (o) => newLayer("particles", o), Sh = (o) => newLayer("shape", o);
export const kit = {
  // light on the floor round a point
  light: (start, dur, at = [0, 1, 0], level = 13, line = 0) => newLayer("light", { name: "แสงที่พื้น", start, dur, at, level, line }),
  shake: (start, dur, strength = 0.5) => newLayer("shake", { name: "กล้องสั่น", start, dur, strength }),
  flash: (start, dur = 0.18, strength = 0.55, color = "white") => newLayer("flash", { name: "แฟลช", start, dur, strength, color }),
  // flat glow pool on the floor
  groundGlow: (start, dur, radius = 2.5, at = [0, 0.05, 0]) => P({ name: "แสงฟุ้งพื้น", sprite: "disc", start, at, mode: "burst", count: 1, shape: "point", dir: "none", speed: [0, 0],
    life: [dur, dur], size: [radius * 2, radius * 2.2], sizeVar: 0, facing: "flat", randRot: false, colorFrom: 0.75, colorTo: 0.5, fadeIn: 0.12, fadeOut: 0.35 }),
  // magic circle on the floor
  rune: (start, dur, radius = 1.8, spin = 40, at = [0, 0.06, 0]) => P({ name: "วงเวทพื้น", sprite: "rune", start, at, mode: "burst", count: 1, shape: "point", dir: "none", speed: [0, 0],
    life: [dur, dur], size: [radius * 1.6, radius * 2], sizeVar: 0, facing: "flat", randRot: true, spin, colorFrom: 0.95, colorTo: 0.7, fadeIn: 0.15, fadeOut: 0.25 }),
  // expanding ring on the floor
  floorRing: (start, radius = 4, life = 0.6, at = [0, 0.08, 0], sprite = "shock") => P({ name: "วงคลื่นพื้น", sprite, start, at, mode: "burst", count: 1, shape: "point", dir: "none", speed: [0, 0],
    life: [life, life], size: [0.4, radius * 2], sizeVar: 0, facing: "flat", colorFrom: 1, colorTo: 0.55, fadeIn: 0, fadeOut: 0.6 }),
  // sparks flying out of a point
  sparks: (start, at, n = 40, speed = [5, 12], o = {}) => P({ name: "ประกายไฟ", sprite: "spark", start, at, mode: "burst", count: n, shape: "sphere", radius: 0.2, dir: "out", speed,
    gravity: 9, drag: 2.2, life: [0.35, 0.8], size: [0.09, 0.03], aspect: 5, sizeVar: 0.6, facing: "motion", colorFrom: 1, colorTo: 0.5, fadeIn: 0, fadeOut: 0.5, ...o }),
  // twinkling stars that hang in the air
  stars: (start, at, n = 14, radius = 1.6, o = {}) => P({ name: "ดาวประกาย", sprite: "star4", start, at, mode: "burst", count: n, shape: "sphere", radius, dir: "random", speed: [0.2, 1],
    drag: 1.5, life: [0.5, 1.2], size: [0.55, 0.05], sizeVar: 0.7, randRot: false, spin: 90, colorFrom: 1, colorTo: 0.7, fadeIn: 0.1, fadeOut: 0.6, ...o }),
  // soft motes drifting up
  motes: (start, dur, at, radius = 1.2, o = {}) => P({ name: "ละอองแสง", sprite: "dot", start, at, mode: "stream", rate: 30, emit: dur, shape: "disc", radius, dir: "up", cone: 12, speed: [0.6, 1.8],
    drag: 0.4, life: [0.6, 1.4], size: [0.12, 0.04], sizeVar: 0.6, colorFrom: 0.95, colorTo: 0.6, fadeIn: 0.2, fadeOut: 0.5, ...o }),
  // energy pulled in toward a point
  gather: (start, dur, at, radius = 2.4, o = {}) => P({ name: "พลังดูดเข้า", sprite: "spark", start, at, mode: "stream", rate: 70, emit: dur, shape: "shell", radius, dir: "in",
    speed: [radius * 1.6, radius * 2.4], drag: 0, life: [0.32, 0.42], size: [0.08, 0.03], aspect: 6, sizeVar: 0.5, facing: "motion", colorFrom: 0.6, colorTo: 1, fadeIn: 0.3, fadeOut: 0.15, ...o }),
  // motes circling a point
  orbiters: (start, dur, at, radius = 1, speed = 420, o = {}) => P({ name: "วงโคจร", sprite: "ember", start, at, mode: "stream", rate: 40, emit: dur, orbit: speed, radius, height: 0.5, pull: -0.7,
    life: [0.5, 0.8], size: [0.16, 0.05], sizeVar: 0.5, colorFrom: 1, colorTo: 0.65, fadeIn: 0.15, fadeOut: 0.3, ...o }),
  smoke: (start, at, n = 10, o = {}) => P({ name: "ควัน", sprite: "smoke", blend: "blend", start, at, mode: "burst", count: n, shape: "disc", radius: 0.6, dir: "out", speed: [1, 2.6], drag: 1.6,
    gravity: -0.4, life: [0.9, 1.6], size: [0.9, 2.2], sizeVar: 0.5, spin: 30, neutral: true, colorFrom: 0.55, colorTo: 0.3, fadeIn: 0.1, fadeOut: 0.6, ...o }),
  dust: (start, at, n = 16, o = {}) => P({ name: "ฝุ่นพื้น", sprite: "smoke", blend: "blend", start, at, mode: "burst", count: n, shape: "ring", radius: 0.6, dir: "out", cone: 6, speed: [3, 6], drag: 2.6,
    gravity: -0.3, life: [0.6, 1.1], size: [0.6, 1.6], sizeVar: 0.5, spin: 40, neutral: true, colorFrom: 0.6, colorTo: 0.35, fadeIn: 0.05, fadeOut: 0.6, ...o }),
  // a 3D ball of energy: hot core + plasma shell
  orb: (start, dur, at, radius = 0.5, o = {}) => [
    Sh({ name: "แกนลูกพลัง", geom: "sphere", params: { radius: radius * 0.6, sides: 16, rings: 10 }, look: "core", lo: 0.7, start, dur, at, s0: 0.2, grow: Math.min(1, dur * 0.6), spin: 120, fadeIn: 0.05, fadeOut: 0.12, ...(o.core || {}) }),
    Sh({ name: "เปลือกพลังงาน", geom: "sphere", params: { radius, sides: 20, rings: 12 }, look: "energy", lo: 0.35, scroll: 1.2, start, dur, at, s0: 0.2, grow: Math.min(1, dur * 0.6), spin: -200, opacity: 0.85, fadeIn: 0.05, fadeOut: 0.15, ...(o.shell || {}) }),
  ],
  // thin 3D rings spinning round a point on different axes
  gyro: (start, dur, at, radius = 0.8, o = {}) => [[0, 0, 0], [60, 0, 0], [-60, 60, 0]].map((tilt, i) => Sh({ name: `วงหมุน ${i + 1}`, geom: "torus", params: { radius, thickness: 0.03, sides: 40, rings: 6 },
    look: "core", lo: 0.5, hi: 0.95, start: start + i * 0.08, dur: dur - i * 0.08, at, tilt, s0: 0.3, grow: 0.3, spin: 320 * (i % 2 ? -1 : 1), fadeIn: 0.1, fadeOut: 0.15, ...o })),
  // a 3D shockwave ring travelling outward on the floor
  shockRing: (start, at = [0, 0.15, 0], radius = 4, life = 0.55, o = {}) => Sh({ name: "คลื่นกระแทก 3 มิติ", geom: "torus", params: { radius, thickness: 0.07, sides: 48, rings: 6 }, look: "core", lo: 0.45, hi: 0.95,
    start, dur: life, at, s0: 0.05, s1: 1, s2: 1.1, grow: life, shrink: 0, ease: "out", fadeIn: 0, fadeOut: life * 0.7, ...o }),
  // a dome of air pushed out from the floor
  domeWave: (start, at = [0, 0, 0], radius = 3.5, life = 0.5, o = {}) => Sh({ name: "โดมคลื่น", geom: "dome", params: { radius, height: 0.6, sides: 32, rings: 8 }, look: "rim", lo: 0.3, hi: 0.9,
    start, dur: life, at, s0: 0.05, s1: 1, grow: life, shrink: 0, s2: 1, fadeIn: 0, fadeOut: life * 0.8, opacity: 0.7, ...o }),
};


// ------------------------------------------------------------------ bigger pieces built from the kit
const HEAD = [0, 1.62, 0.3], CHEST = [0, 1.1, 0.4];
const DIRV = { fwd: [0, 0, 1], up: [0, 1, 0], down: [0, -1, 0] };
const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const P2 = (o) => newLayer("particles", o), S2 = (o) => newLayer("shape", o);
export const big = {
  // a layered beam: white core out to a faint haze, flowing streaks, spirals, pulse rings, a churning head
  beam(c, end, at, L, k = 1, o = {}) {
    const axis = o.axis || "fwd", tilt = o.tilt || [0, 0, 0], dur = end - c, grow = o.grow ?? 0.14, shrink = o.shrink ?? 0.38, D = DIRV[axis] || DIRV.fwd;
    const B = (name, radius, look, lo, hi, op, scroll, x = {}) => S2({ name, geom: "tube", params: { radius: radius * k, tip: o.tip ?? 1, length: L, sides: 20, rings: 10 }, axis, tilt, at, look, lo, hi, scroll, opacity: op,
      start: c, dur, extend: true, grow, shrink, s1: 1, s2: 0, fadeIn: 0, fadeOut: 0.3, ...x });
    const out = [B("แกนลำแสง", 0.3, "core", 0.92, 1, 1, 0), B("ลำแสงชั้นใน", 0.52, "glow", 0.62, 0.86, 0.75, -2.2), B("ลำแสงไหล", 0.8, "streaks", 0.36, 0.78, 0.8, -3.4)];
    if (!o.thin) out.push(B("เปลือกพลังงาน", 1.15, "energy", 0.18, 0.58, 0.55, -1.6), B("ไอรอบลำแสง", 1.6, "glow", 0.06, 0.34, 0.32, -0.8, { flicker: 0.15 }));
    const ns = o.spirals ?? 2;
    for (let i = 0; i < ns; i++) out.push(S2({ name: `เกลียวพลัง ${i + 1}`, geom: "spiral", params: { radius: 1.0 * k, grow: o.flare ?? 1, length: L, turns: L / 3.2, thickness: 0.07 * Math.max(0.7, k), sides: 6, steps: Math.min(120, Math.round(L * 5)) },
      axis, at, tilt: [tilt[0], tilt[1], (tilt[2] || 0) + (i * 360) / ns], look: "streaks", lo: 0.55, scroll: -4, spin: 260, start: c + 0.04, dur: dur - 0.04, extend: true, grow: grow + 0.02, shrink: Math.max(0.1, shrink - 0.06), s2: 0, fadeIn: 0, fadeOut: 0.3 }));
    for (let i = 0; i < (o.pulses ?? 4); i++) out.push(S2({ name: `วงพัลส์ ${i + 1}`, geom: "torus", params: { radius: 1.3 * k, thickness: 0.05 * Math.max(0.8, k), sides: 40, rings: 6 }, axis, tilt, at, look: "core", lo: 0.5, hi: 0.95,
      start: c + i * (dur / ((o.pulses ?? 4) + 1)), dur: L / 40 + 0.15, move: D.map((x) => x * 40), s0: 0.5, s1: 1.4, grow: 0.3, shrink: 0, s2: 1.4, fadeIn: 0, fadeOut: 0.3 }));
    if (o.head !== false) {
      const T = add3(at, D, L);
      out.push(S2({ name: "หัวลำแสง", geom: "sphere", params: { radius: 1.4 * k, sides: 20, rings: 12 }, look: "energy", lo: 0.3, hi: 0.9, scroll: -2.5, spin: 300, at: T, start: c + 0.1, dur: dur - 0.1, s0: 0.3, s1: 1, grow: 0.15, shrink: 0.35, s2: 0, flicker: 0.2, opacity: 0.9, fadeOut: 0.25 }),
        S2({ name: "แกนหัวลำแสง", geom: "sphere", params: { radius: 0.85 * k, sides: 16, rings: 10 }, look: "core", lo: 0.85, at: T, start: c + 0.1, dur: dur - 0.1, s0: 0.3, grow: 0.15, shrink: 0.35, s2: 0, flicker: 0.3, fadeOut: 0.25 }),
        kit.sparks(c + 0.15, T, 24, [5, 12], { name: "ประกายปะทะ", mode: "stream", rate: 50 * k, emit: Math.max(0.1, dur - 0.4), dir: "random", gravity: 6 }),
        kit.light(c + 0.12, dur, T, 15));
      if (axis !== "up") out.push(kit.floorRing(c + 0.15, 4 * k, 0.7, [T[0], 0.08, T[2]]), kit.dust(c + 0.15, [T[0], 0.1, T[2]], 12, { name: "ฝุ่นปลายลำแสง", radius: 1.2 }));
    }
    out.push(S2({ name: "ลูกพลังปากลำแสง", geom: "sphere", params: { radius: 0.62 * k, sides: 20, rings: 12 }, look: "energy", lo: 0.4, scroll: -3, spin: 240, at, start: c, dur, s0: 1.5, s1: 1, grow: 0.2, shrink: 0.35, s2: 0, flicker: 0.25, fadeOut: 0.2 }),
      P2({ name: "ประกายข้างลำแสง", sprite: "spark", start: c + 0.1, at, mode: "stream", rate: 70 * k, emit: Math.max(0.1, dur - 0.3), shape: axis === "fwd" ? "line" : "sphere", length: L, radius: 1.1 * k, dir: "out", speed: [1.5, 4],
        drag: 1.5, life: [0.25, 0.5], size: [0.1, 0.03], aspect: 5, facing: "motion", colorFrom: 1, colorTo: 0.6, fadeIn: 0.1, fadeOut: 0.4, ...(axis === "fwd" ? {} : { at: add3(at, D, L / 2), radius: L / 2 }) }),
      kit.light(c, dur + 0.1, add3(at, D, Math.min(2, L / 2)), 15), kit.light(c + 0.1, dur, add3(at, D, L / 2), 14));
    if (axis === "fwd") out.push(P2({ name: "แสงพื้นตามลำแสง", sprite: "disc", start: c + 0.05, at: [at[0], 0.05, at[2]], mode: "burst", count: Math.max(4, Math.round(L * 0.6)), shape: "line", length: L, radius: 0, dir: "none", speed: [0, 0],
      life: [dur - 0.1, dur], size: [3.4 * k, 3.8 * k], sizeVar: 0.15, facing: "flat", randRot: false, colorFrom: 0.55, colorTo: 0.35, fadeIn: 0.08, fadeOut: 0.3 }));
    return out;
  },
  // a charge: magic circle, glow, orb with spinning rings, energy pulled in, motes circling
  charge(dur, at = H, k = 1, o = {}) {
    return [kit.rune(0, dur + (o.hold ?? 0.3), 1.8 * k, 35), kit.groundGlow(0.05, dur + 0.3, 3 * k), kit.light(0, dur + 0.2, [0, 1.2, 0.4], 12),
      ...kit.orb(0.05, dur + 0.1, at, 0.5 * k, { core: { s0: 0.1 }, shell: { s0: 0.1 } }), ...kit.gyro(0.2, dur, at, 0.62 * k),
      kit.gather(0.1, Math.max(0.2, dur - 0.2), at, 2.6 * k), kit.orbiters(0.15, Math.max(0.2, dur - 0.15), at, 1.1 * k, 480, { orbitAxis: o.axis || "fwd" }),
      P2({ name: "ไอพลังรอบตัว", sprite: "spark", start: 0.1, at: [0, 0.1, 0], mode: "stream", rate: 45, emit: dur + 0.2, shape: "ring", radius: 0.75, dir: "up", cone: 6, speed: [2.2, 4.2], drag: 0.6,
        life: [0.35, 0.6], size: [0.1, 0.03], aspect: 7, facing: "motion", colorFrom: 0.95, colorTo: 0.55, fadeIn: 0.2, fadeOut: 0.4 })];
  },
  // the moment of release: flashes, shake, ground shock
  release(c, len, k = 1) {
    return [kit.flash(c, 0.16, 0.6), kit.flash(c + 0.05, 0.08, 0.85, "black"), kit.shake(c, len, 0.55 * k), kit.shockRing(c, [0, 0.12, 0], 5 * k, 0.6), kit.domeWave(c, [0, 0, 0], 4 * k, 0.55), kit.dust(c, [0, 0.1, 0], 16, { dir: "out" })];
  },
  // a pillar of light rising from the ground
  pillar(start, dur, at, r = 1, height = 12, o = {}) {
    const T = (name, radius, look, lo, hi, op, scroll, x = {}) => S2({ name, geom: "tube", params: { radius: radius * r, tip: o.tip ?? 1, length: height, sides: 20, rings: 10 }, at, look, lo, hi, scroll, opacity: op,
      start, dur, extend: true, grow: 0.2, shrink: 0.35, s1: 1, s2: 0, spin: o.spin ?? 0, fadeIn: 0, fadeOut: 0.3, ...x });
    return [T("แกนเสาแสง", 0.35, "core", 0.9, 1, 1, 0), T("เสาแสงไหล", 0.7, "streaks", 0.35, 0.8, 0.85, -2.5), T("เปลือกเสา", 1.05, "energy", 0.15, 0.55, 0.6, -1.2, { spin: 60 }),
      T("ไอเสา", 1.5, "fade", 0.05, 0.35, 0.4, -0.5),
      kit.floorRing(start, 4 * r, 0.6, [at[0], 0.08, at[2]]), kit.groundGlow(start, dur + 0.2, 2.6 * r, [at[0], 0.05, at[2]]),
      P2({ name: "ประกายลอยขึ้น", sprite: "spark", start, at: [at[0], 0.2, at[2]], mode: "stream", rate: 60 * r, emit: dur, shape: "disc", radius: r, dir: "up", cone: 8, speed: [5, 10], drag: 0.3, life: [0.5, 1], size: [0.12, 0.04], aspect: 6, facing: "motion", colorFrom: 1, colorTo: 0.6, fadeIn: 0.1, fadeOut: 0.4 }),
      kit.light(start, dur, [at[0], 1.5, at[2]], 15), kit.light(start + 0.05, dur, [at[0], 5, at[2]], 13)];
  },
  // a lightning strike from the sky onto a point on the ground
  bolt(start, at, k = 1, seed = 1, o = {}) {
    const len = o.len ?? 14, dur = o.dur ?? 0.45;
    const L = (name, th, look, lo, op, sd, d = 0) => S2({ name, geom: "bolt", params: { length: len, thickness: th * k, zig: 0.9 * k, steps: 16, seed: sd }, at, look, lo, opacity: op, start: start + d, dur, s0: 1, s1: 1, s2: 1, grow: 0, shrink: 0, fadeIn: 0, fadeOut: dur * 0.6, flicker: 0.5 });
    return [L("สายฟ้าแกน", 0.08, "core", 0.9, 1, seed), L("สายฟ้าเรือง", 0.28, "glow", 0.35, 0.6, seed), L("สายฟ้ากิ่ง", 0.05, "core", 0.8, 0.9, seed + 7, 0.06),
      kit.flash(start, 0.1, 0.5), kit.shockRing(start, [at[0], 0.12, at[2]], 3 * k, 0.4), kit.sparks(start, [at[0], 0.3, at[2]], 30, [4, 10], { dir: "out", gravity: 10 }),
      kit.floorRing(start, 3.2 * k, 0.5, [at[0], 0.08, at[2]]), kit.light(start, dur + 0.2, [at[0], 1.5, at[2]], 15)];
  },
  // a sword arc in front of the caster
  slash(start, at, o = {}) {
    const r = o.radius ?? 2.2, tilt = o.tilt || [0, 0, 0], dur = o.dur ?? 0.35, arc = o.arc ?? 160;
    const C = (name, width, look, lo, op, x = {}) => S2({ name, geom: "crescent", params: { radius: r, width, arc, steps: 36 }, axis: "fwd", tilt, at, look, lo, opacity: op, start, dur, s0: 0.7, s1: 1, s2: 1.08, grow: 0.07, shrink: dur * 0.6, fadeIn: 0, fadeOut: dur * 0.6, move: o.move || [0, 0, 0], ...x });
    return [C("แนวฟันแกน", 0.16, "core", 0.9, 1), C("แนวฟันเรือง", 0.55, "edges", 0.35, 0.85), C("รอยฟันจาง", 0.9, "fade", 0.15, 0.45, { s2: 1.2, start: start + 0.02 }),
      P2({ name: "ประกายตามดาบ", sprite: "spark", start, at: add3(at, [0, 0, r * 0.5]), mode: "burst", count: 24, shape: "sphere", radius: r * 0.6, dir: "fwd", cone: 50, speed: [3, 9], drag: 3, life: [0.2, 0.45], size: [0.1, 0.03], aspect: 5, facing: "motion", colorFrom: 1, colorTo: 0.55, fadeIn: 0, fadeOut: 0.5 })];
  },
  // spikes bursting out of the ground in a ring
  spikes(start, at, n = 8, R = 2.2, len = 2.2, o = {}) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 360, x = at[0] + Math.cos((a * Math.PI) / 180) * R, z = at[2] + Math.sin((a * Math.PI) / 180) * R;
      out.push(S2({ name: `หนาม ${i + 1}`, geom: "shard", params: { radius: 0.28 * (o.k || 1), length: len * (0.75 + 0.5 * ((i * 37) % 10) / 10), sides: 6 }, at: [x, 0, z], tilt: [Math.sin((a * Math.PI) / 180) * 18, 0, -Math.cos((a * Math.PI) / 180) * 18],
        look: o.look || "scales", lo: 0.3, hi: 0.95, start: start + (i % 3) * 0.03, dur: o.dur ?? 1.4, s0: 0, s1: 1, s2: 0, grow: 0.12, shrink: 0.3, ease: "back", fadeIn: 0, fadeOut: 0.3 }));
    }
    out.push(kit.dust(start, [at[0], 0.1, at[2]], 14, { radius: R }), kit.shake(start, 0.4, 0.5), kit.floorRing(start, R * 2, 0.5, [at[0], 0.08, at[2]]));
    return out;
  },
  // a spinning column of wind/fire/water
  tornado(start, dur, at, r = 1.2, height = 6, o = {}) {
    const out = [];
    for (let i = 0; i < 3; i++) out.push(S2({ name: `เกลียวพายุ ${i + 1}`, geom: "spiral", params: { radius: r * 0.45, grow: 3.2, length: height, turns: 2.5, thickness: 0.12 * r, sides: 6, steps: 80 }, at, tilt: [0, i * 120, 0],
      look: o.look || "streaks", lo: 0.25, hi: 0.85, scroll: -2, spin: 540 + i * 60, start: start + i * 0.05, dur: dur - i * 0.05, s0: 0.2, s1: 1, s2: 0.2, grow: 0.35, shrink: 0.4, opacity: 0.85, fadeIn: 0.1, fadeOut: 0.35 }));
    out.push(S2({ name: "แกนพายุ", geom: "tube", params: { radius: r * 0.35, tip: 3.4, length: height, sides: 16, rings: 8 }, at, look: "energy", lo: 0.15, hi: 0.6, scroll: -1.5, spin: 400, opacity: 0.55, start, dur, s0: 0.2, s1: 1, s2: 0.2, grow: 0.35, shrink: 0.4, fadeIn: 0.1, fadeOut: 0.35 }),
      kit.dust(start, [at[0], 0.1, at[2]], 14, { radius: r, dir: "out" }),
      P2({ name: "ละอองหมุน", sprite: o.sprite || "dot", start, at: [at[0], 0.3, at[2]], mode: "stream", rate: 50, emit: dur - 0.2, orbit: 420, orbitAxis: "up", radius: r * 1.6, height: 0.5, rise: height / 1.2, pull: 0.4, life: [0.8, 1.2], size: [0.18, 0.06], sizeVar: 0.5, colorFrom: 0.9, colorTo: 0.5, fadeIn: 0.15, fadeOut: 0.4 }),
      kit.light(start, dur, [at[0], 1.2, at[2]], 12));
    return out;
  },
  // flames: a flickering stream of flame sprites rising from a disc
  flames(start, dur, at, r = 0.8, o = {}) {
    return [P2({ name: "เปลวไฟ", sprite: "flame", start, at, mode: "stream", rate: o.rate ?? 40, emit: dur, shape: "disc", radius: r, dir: "up", cone: 10, speed: [1.5, 3.2], drag: 0.8, gravity: -1.5, life: [0.45, 0.8],
      size: [0.9 * (o.k || 1), 0.4 * (o.k || 1)], aspect: 1.5, sizeVar: 0.5, facing: "upright", randRot: false, colorFrom: 0.95, colorTo: 0.4, fadeIn: 0.1, fadeOut: 0.4 }),
      P2({ name: "ถ่านไฟลอย", sprite: "ember", start, at, mode: "stream", rate: 18, emit: dur, shape: "disc", radius: r, dir: "up", cone: 25, speed: [1.5, 4], drag: 0.6, gravity: -0.6, life: [0.7, 1.4], size: [0.1, 0.03], sizeVar: 0.5, colorFrom: 1, colorTo: 0.5, fadeIn: 0.1, fadeOut: 0.5 })];
  },
  // a floating dome / bubble of energy
  shield(start, dur, at, r = 2.2, o = {}) {
    return [S2({ name: "โล่พลัง", geom: "sphere", params: { radius: r, sides: 24, rings: 14 }, at, look: o.look || "scales", lo: 0.15, hi: 0.7, scroll: -0.4, spin: 20, opacity: 0.7, start, dur, s0: 0.2, s1: 1, s2: 1.15, grow: 0.3, shrink: 0.3, ease: "back", fadeIn: 0.05, fadeOut: 0.3 }),
      S2({ name: "ขอบโล่", geom: "sphere", params: { radius: r * 1.02, sides: 24, rings: 14 }, at, look: "rim", lo: 0.3, hi: 1, opacity: 0.6, start, dur, s0: 0.2, s1: 1, s2: 1.15, grow: 0.3, shrink: 0.3, ease: "back", fadeIn: 0.05, fadeOut: 0.3 }),
      kit.shockRing(start, [at[0], 0.1, at[2]], r * 1.3, 0.5), kit.light(start, dur, [at[0], 1.5, at[2]], 12)];
  },
  // a flat crescent wave that flies forward along the ground
  crescentWave(start, at, speed = 16, o = {}) {
    const dur = o.dur ?? 1.1, r = o.radius ?? 2.6;
    const C = (name, width, look, lo, op) => S2({ name, geom: "crescent", params: { radius: r, width, arc: 120, steps: 36 }, axis: "fwd", tilt: o.tilt || [0, 0, 0], at, look, lo, opacity: op, start, dur, move: [0, 0, speed], s0: 0.4, s1: 1, s2: 1.3, grow: 0.15, shrink: 0.3, fadeIn: 0, fadeOut: 0.3 });
    return [C("คลื่นดาบแกน", 0.35, "core", 0.9, 1), C("คลื่นดาบเรือง", 1.1, "edges", 0.3, 0.8),
      P2({ name: "ฝุ่นตามคลื่น", sprite: "smoke", blend: "blend", start: start + 0.05, at: [at[0], 0.1, at[2] + 1], mode: "burst", count: 14, shape: "line", length: Math.min(24, speed * dur * 0.8), radius: 0.6, dir: "up", cone: 40, speed: [1, 2.5], drag: 1.5, life: [0.5, 1], size: [0.6, 1.4], sizeVar: 0.5, neutral: true, colorFrom: 0.6, colorTo: 0.35, fadeIn: 0.05, fadeOut: 0.6 })];
  },
  // fast rings fired forward
  ringVolley(start, at, n = 5, gap = 0.12, o = {}) {
    return Array.from({ length: n }, (_, i) => S2({ name: `วงคลื่น ${i + 1}`, geom: "torus", params: { radius: o.r ?? 1.1, thickness: 0.07, sides: 40, rings: 6 }, axis: "fwd", at, look: "core", lo: 0.45, hi: 0.95,
      start: start + i * gap, dur: 0.6, move: [0, 0, o.speed ?? 22], s0: 0.3, s1: 1.6, grow: 0.5, shrink: 0, s2: 1.6, fadeIn: 0, fadeOut: 0.4 }));
  },
  // an energy ball flying forward
  orbShot(start, at, speed = 18, dur = 0.9, k = 1) {
    const mv = [0, 0, speed];
    return [S2({ name: "ลูกพลังพุ่ง", geom: "sphere", params: { radius: 0.45 * k, sides: 16, rings: 10 }, at, look: "core", lo: 0.85, start, dur, move: mv, s0: 0.3, grow: 0.08, shrink: 0.1, s2: 0, flicker: 0.2, fadeOut: 0.1 }),
      S2({ name: "เปลือกลูกพลังพุ่ง", geom: "sphere", params: { radius: 0.8 * k, sides: 16, rings: 10 }, at, look: "energy", lo: 0.3, hi: 0.85, scroll: -3, spin: 500, start, dur, move: mv, s0: 0.3, grow: 0.08, shrink: 0.1, s2: 0, opacity: 0.8, fadeOut: 0.1 }),
      S2({ name: "หางลูกพลัง", geom: "tube", params: { radius: 0.5 * k, tip: 0.05, length: 3.5, sides: 12, rings: 4 }, axis: "back", at, look: "fade", lo: 0.3, hi: 0.9, scroll: -2, start, dur, move: mv, s0: 0.3, grow: 0.15, shrink: 0.1, s2: 0, opacity: 0.8, fadeOut: 0.1 }),
      kit.sparks(start + dur - 0.05, add3(at, [0, 0, speed * dur]), 30, [4, 10]), kit.floorRing(start + dur - 0.05, 3 * k, 0.5, [at[0], 0.08, at[2] + speed * dur]),
      kit.light(start + dur - 0.05, 0.4, add3(at, [0, 0, speed * dur]), 14)];
  },
};

// ------------------------------------------------------------------ families
// cat: ปล่อยพลัง | ชาร์จ | ระเบิด | คลื่น | ฟัน | สายฟ้า | ธาตุ | แสง/เวท | ลม | ออร่า | เบ็ดเตล็ด
export const CATS = ["ปล่อยพลัง", "ชาร์จ", "ระเบิด", "คลื่น", "ฟัน", "สายฟ้า", "ธาตุ", "แสง/เวท", "ลม", "ออร่า", "เบ็ดเตล็ด"];
const H = [0, 1.25, 0.6];             // the hands, held out in front
export const FAMILIES = [];
const fam = (id, label, cat, pose, build, desc = "", theme = null) => FAMILIES.push({ id, label, cat, pose, build, desc, theme });
const R = big;
// The showcase: charge between the hands, then a long beam with spiralling streams, pulse rings and a ground blast.
fam("energy_wave", "คลื่นพลังสุดแรง", "ปล่อยพลัง", "beam", (o = {}) => {
  const L = o.length || 22, c = 1.55, end = c + 1.9;
  const beam = (name, radius, look, lo, hi, op, scroll, extra = {}) => Sh({ name, geom: "tube", params: { radius, tip: 1, length: L, sides: 20, rings: 10 }, axis: "fwd", at: H, look, lo, hi, scroll, opacity: op,
    start: c, dur: end - c, extend: true, grow: 0.14, shrink: 0.38, s1: 1, s2: 0, fadeIn: 0, fadeOut: 0.3, ...extra });
  const T = [H[0], H[1], H[2] + L];   // the beam's far end
  return [
    // charge
    kit.rune(0, end + 0.2, 1.9, 35), kit.groundGlow(0.05, end + 0.3, 3.2), kit.light(0, end + 0.2, [0, 1.2, 0.6], 12),
    ...kit.orb(0.05, c + 0.12, H, 0.55, { core: { s0: 0.1 }, shell: { s0: 0.1 } }),
    ...kit.gyro(0.2, c - 0.05, H, 0.62),
    kit.gather(0.1, c - 0.25, H, 2.6),
    kit.orbiters(0.15, c - 0.2, H, 1.1, 480, { orbitAxis: "fwd" }),
    P({ name: "ไอพลังรอบตัว", sprite: "spark", start: 0.1, at: [0, 0.1, 0], mode: "stream", rate: 45, emit: end, shape: "ring", radius: 0.75, dir: "up", cone: 6, speed: [2.2, 4.2], drag: 0.6,
      life: [0.35, 0.6], size: [0.1, 0.03], aspect: 7, facing: "motion", colorFrom: 0.95, colorTo: 0.55, fadeIn: 0.2, fadeOut: 0.4 }),
    // release: layers from a white-hot core out to a faint deep-coloured haze, so the beam reads as a volume
    kit.flash(c, 0.16, 0.6), kit.flash(c + 0.05, 0.08, 0.85, "black"), kit.shake(c, end - c + 0.2, 0.65),
    beam("แกนลำแสง", 0.3, "core", 0.92, 1, 1, 0),
    beam("ลำแสงชั้นใน", 0.52, "glow", 0.62, 0.86, 0.75, -2.2),
    beam("ลำแสงไหล", 0.8, "streaks", 0.36, 0.78, 0.8, -3.4),
    beam("เปลือกพลังงาน", 1.15, "energy", 0.18, 0.58, 0.55, -1.6),
    beam("ไอรอบลำแสง", 1.6, "glow", 0.06, 0.34, 0.32, -0.8, { flicker: 0.15 }),
    P({ name: "แสงพื้นตามลำแสง", sprite: "disc", start: c + 0.05, at: [0, 0.05, H[2]], mode: "burst", count: 14, shape: "line", length: L, radius: 0, dir: "none", speed: [0, 0],
      life: [end - c - 0.1, end - c], size: [3.4, 3.8], sizeVar: 0.15, facing: "flat", randRot: false, colorFrom: 0.55, colorTo: 0.35, fadeIn: 0.08, fadeOut: 0.3 }),
    // the head: a churning ball of energy where the beam ends
    Sh({ name: "หัวลำแสง", geom: "sphere", params: { radius: 1.5, sides: 20, rings: 12 }, look: "energy", lo: 0.3, hi: 0.9, scroll: -2.5, spin: 300, at: T, start: c + 0.1, dur: end - c - 0.1,
      s0: 0.3, s1: 1, grow: 0.15, shrink: 0.35, s2: 0, flicker: 0.2, opacity: 0.9, fadeOut: 0.25 }),
    Sh({ name: "แกนหัวลำแสง", geom: "sphere", params: { radius: 0.9, sides: 16, rings: 10 }, look: "core", lo: 0.85, at: T, start: c + 0.1, dur: end - c - 0.1, s0: 0.3, grow: 0.15, shrink: 0.35, s2: 0, flicker: 0.3, fadeOut: 0.25 }),
    ...[0, 0.3, 0.6, 0.9, 1.2].map((d, i) => Sh({ name: `คลื่นปลายลำแสง ${i + 1}`, geom: "torus", params: { radius: 1, thickness: 0.07, sides: 36, rings: 6 }, axis: "fwd", at: T, look: "core", lo: 0.5, hi: 0.95,
      start: c + 0.14 + d, dur: 0.42, s0: 1, s1: 3.6, grow: 0.42, shrink: 0, s2: 3.6, tilt: [0, 0, i * 37], fadeIn: 0, fadeOut: 0.32 })),
    kit.floorRing(c + 0.15, 5, 0.7, [T[0], 0.08, T[2]]),
    kit.sparks(c + 0.15, T, 30, [6, 14], { name: "ประกายปะทะ", mode: "stream", rate: 60, emit: end - c - 0.4, dir: "back", cone: 70, gravity: 6 }),
    kit.dust(c + 0.15, [T[0], 0.1, T[2]], 14, { name: "ฝุ่นปลายลำแสง", radius: 1.4 }),
    ...[0, 180].map((ph, i) => Sh({ name: `เกลียวพลัง ${i + 1}`, geom: "spiral", params: { radius: 1.0, grow: 1, length: L, turns: L / 3.2, thickness: 0.07, sides: 6, steps: 160 }, axis: "fwd", at: H,
      tilt: [0, 0, ph], look: "streaks", lo: 0.55, scroll: -4, spin: 260, start: c + 0.04, dur: end - c - 0.04, extend: true, grow: 0.16, shrink: 0.32, s2: 0, fadeIn: 0, fadeOut: 0.3 })),
    ...[0, 0.22, 0.44, 0.66, 0.88].map((d, i) => Sh({ name: `วงพัลส์ ${i + 1}`, geom: "torus", params: { radius: 1.3, thickness: 0.05, sides: 40, rings: 6 }, axis: "fwd", at: H, look: "core", lo: 0.5, hi: 0.95,
      start: c + d, dur: 0.5, move: [0, 0, 32], s0: 0.5, s1: 1.4, grow: 0.5, shrink: 0, s2: 1.4, fadeIn: 0, fadeOut: 0.35 })),
    Sh({ name: "ลูกพลังปากลำแสง", geom: "sphere", params: { radius: 0.62, sides: 20, rings: 12 }, look: "energy", lo: 0.4, hi: 1, scroll: -3, spin: 240, at: H, start: c, dur: end - c, s0: 1.5, s1: 1, grow: 0.2, shrink: 0.35, s2: 0, flicker: 0.25, fadeOut: 0.2 }),
    kit.shockRing(c, [0, 0.12, 0], 5.5, 0.6), kit.domeWave(c, [0, 0, 0], 4.5, 0.55),
    Sh({ name: "วงกระแทกหน้ามือ", geom: "torus", params: { radius: 3.4, thickness: 0.045, sides: 40, rings: 6 }, axis: "fwd", at: [H[0], H[1], H[2] + 0.4], look: "core", lo: 0.45, hi: 0.85, start: c, dur: 0.45, s0: 0.118, s1: 1, grow: 0.45, shrink: 0, s2: 1, fadeOut: 0.35 }),
    kit.sparks(c, [H[0], H[1], H[2] + 0.5], 70, [8, 18], { dir: "fwd", cone: 40, gravity: 4 }),
    P({ name: "ประกายข้างลำแสง", sprite: "spark", start: c + 0.1, at: H, mode: "stream", rate: 90, emit: end - c - 0.3, shape: "line", length: L, radius: 1.1, dir: "out", speed: [1.5, 4],
      drag: 1.5, life: [0.25, 0.5], size: [0.1, 0.03], aspect: 5, facing: "motion", colorFrom: 1, colorTo: 0.6, fadeIn: 0.1, fadeOut: 0.4 }),
    P({ name: "ประกายปลายลำแสง", sprite: "star4", start: c + 0.12, at: [H[0], H[1], H[2] + L], mode: "stream", rate: 35, emit: end - c - 0.35, shape: "sphere", radius: 1.2, dir: "random", speed: [3, 8],
      drag: 2, life: [0.25, 0.5], size: [0.9, 0.1], sizeVar: 0.6, randRot: false, colorFrom: 1, colorTo: 0.7, fadeIn: 0, fadeOut: 0.5 }),
    kit.dust(c, [0, 0.1, 0], 18, { dir: "back", cone: 50 }),
    kit.light(c, end - c + 0.1, [0, 1.3, 2], 15, 0), kit.light(c + 0.1, end - c, [0, 1.3, L * 0.5], 15), kit.light(c + 0.12, end - c, [0, 1.3, L - 1], 15),
    // after
    kit.stars(end - 0.25, [0, 1.3, L * 0.45], 26, L * 0.45, { shape: "line", length: 1, radius: 0.9, at: [0, 1.25, 1.5], life: [0.6, 1.4] }),
    kit.smoke(end - 0.35, [0, 0.2, 0.8], 8),
  ];
}, "ชาร์จพลังระหว่างมือ แล้วปล่อยลำแสง 3 มิติยาวพร้อมเกลียวพลัง วงพัลส์ และคลื่นกระแทกพื้น");

// ---------------- ปล่อยพลัง (energy release)
fam("twin_beam", "ลำแสงคู่", "ปล่อยพลัง", "beam", () => { const c = 0.9, e = c + 1.4; return [...R.charge(c, H, 0.8), ...R.release(c, 1.5, 0.8),
  ...R.beam(c, e, [-0.45, 1.25, 0.6], 18, 0.55, { thin: true, spirals: 1, pulses: 2, head: false }), ...R.beam(c, e, [0.45, 1.25, 0.6], 18, 0.55, { thin: true, spirals: 1, pulses: 2 })]; }, "สองลำแสงจากสองมือ ยิงไกล");
fam("spiral_cannon", "ปืนใหญ่เกลียวพลัง", "ปล่อยพลัง", "beam", () => { const c = 1.3, e = c + 2; return [...R.charge(c, H, 1.1), ...R.release(c, 2.2, 1.1), ...R.beam(c, e, H, 24, 1.15, { spirals: 4, pulses: 6, flare: 1.6 })]; }, "ลำแสงใหญ่พันด้วยเกลียวพลังสี่เส้น");
fam("finger_laser", "เลเซอร์ปลายนิ้ว", "ปล่อยพลัง", "push", () => { const c = 0.45, e = c + 0.7; return [kit.groundGlow(0, e, 1.6), ...kit.orb(0, c + 0.05, H, 0.22), kit.gather(0, c, H, 1.4), kit.flash(c, 0.08, 0.4), kit.shake(c, 0.6, 0.25),
  ...R.beam(c, e, H, 26, 0.28, { thin: true, spirals: 0, pulses: 3, grow: 0.06, shrink: 0.2 })]; }, "เส้นแสงบางพุ่งเร็ว ไกล");
fam("mega_cannon", "ปืนใหญ่พลังมหาศาล", "ปล่อยพลัง", "beam", () => { const c = 2.0, e = c + 2.6; return [...R.charge(c, H, 1.5), kit.motes(0.2, c, [0, 0.2, 0], 2.4), kit.stars(c - 0.3, H, 20, 1.6), ...R.release(c, 2.8, 1.5), ...R.beam(c, e, H, 30, 1.9, { spirals: 3, pulses: 6, flare: 1.3 })]; }, "ชาร์จนาน ลำแสงกว้างเกือบสองบล็อก");
fam("burst_blast", "ระเบิดพลังระยะใกล้", "ปล่อยพลัง", "push", () => { const c = 0.6, e = c + 0.7; return [...R.charge(c, H, 0.9), ...R.release(c, 0.9, 1), ...R.beam(c, e, H, 7, 1.6, { tip: 2.2, spirals: 2, pulses: 3, grow: 0.08, shrink: 0.3 }),
  kit.sparks(c, add3(H, [0, 0, 3]), 60, [8, 16], { dir: "fwd", cone: 55 })]; }, "พลังพุ่งออกเป็นกรวยกว้างระยะสั้น");
fam("sky_beam", "ลำแสงทะลุฟ้า", "ปล่อยพลัง", "raise", () => { const c = 1.0, e = c + 1.8; return [...R.charge(c, [0, 2.4, 0], 1, { axis: "up" }), ...R.release(c, 2, 1), ...R.beam(c, e, [0, 2.4, 0], 30, 1, { axis: "up", spirals: 3, pulses: 5 })]; }, "ชูมือยิงลำแสงขึ้นฟ้า");
fam("judgment_beam", "ลำแสงพิพากษา", "ปล่อยพลัง", "raise", () => { const t = [0, 0, 7], c = 1.1, e = c + 1.6; return [kit.rune(0, e + 0.3, 3, 25, [t[0], 0.06, t[2]]), kit.groundGlow(0, e + 0.3, 3.6, [t[0], 0.05, t[2]]), kit.motes(0, c, [t[0], 0.2, t[2]], 2.6),
  ...R.beam(c, e, [t[0], 26, t[2]], 26, 1.3, { axis: "down", spirals: 2, pulses: 4, head: false }), kit.flash(c, 0.15, 0.6), kit.shake(c, 1.6, 0.7), kit.shockRing(c + 0.05, [t[0], 0.12, t[2]], 6, 0.7),
  kit.domeWave(c + 0.05, [t[0], 0, t[2]], 4.5, 0.6), kit.sparks(c + 0.05, [t[0], 0.4, t[2]], 60, [6, 14], { dir: "out" }), kit.dust(c + 0.05, [t[0], 0.1, t[2]], 18, { radius: 1.5 }), kit.light(c, 1.6, [t[0], 1.5, t[2]], 15)]; }, "ลำแสงตกจากฟ้าลงจุดข้างหน้า");
fam("rapid_orbs", "ลูกพลังรัวเร็ว", "ปล่อยพลัง", "push", () => { const out = [kit.groundGlow(0, 1.8, 1.8), kit.light(0, 1.6, [0, 1.2, 0.6], 11)];
  for (let i = 0; i < 5; i++) out.push(...R.orbShot(0.15 + i * 0.22, [(i % 2 ? 0.35 : -0.35), 1.25 + (i % 3) * 0.1, 0.8], 20, 0.8, 0.6), kit.flash(0.15 + i * 0.22, 0.05, 0.15));
  return out; }, "ยิงลูกพลังห้าลูกรัวๆ");
fam("great_orb", "ลูกพลังยักษ์", "ปล่อยพลัง", "raise", () => { const c = 1.6, A = [0, 3.2, 0]; return [...R.charge(c, A, 1.6, { axis: "up" }), ...kit.orb(0.05, c, A, 1.2), kit.flash(c, 0.1, 0.4), ...R.orbShot(c, A, 9, 1.6, 2.4), kit.shake(c + 1.55, 0.6, 0.8),
  kit.shockRing(c + 1.55, [0, 0.12, 14], 7, 0.8), kit.domeWave(c + 1.55, [0, 0, 14], 6, 0.7)]; }, "รวมพลังเหนือหัวเป็นลูกยักษ์ แล้วขว้างไปข้างหน้า");

// ---------------- ชาร์จ (charge)
fam("charge_orb", "ชาร์จลูกพลัง", "ชาร์จ", "beam", () => [...R.charge(2.2, H, 1.1), kit.stars(2.0, H, 18, 1.4), kit.flash(2.2, 0.1, 0.3)], "รวมพลังเป็นลูกระหว่างมือ");
fam("charge_aura", "ชาร์จออร่าเต็มตัว", "ชาร์จ", "ground", () => [kit.rune(0, 2.6, 2.2, 30), kit.groundGlow(0, 2.6, 3.4), ...R.flames(0.1, 2.3, [0, 0.1, 0], 0.7, { k: 1.4, rate: 60 }), kit.motes(0.1, 2.4, [0, 0.1, 0], 1.5),
  R.pillar(0.2, 2.2, [0, 0, 0], 0.9, 5)[2], kit.dust(0.1, [0, 0.1, 0], 14), kit.shake(0.1, 2.4, 0.25), kit.light(0, 2.6, [0, 1.2, 0], 14)], "ออร่าลุกโชนรอบตัว พื้นสั่น");
fam("charge_rings", "วงแหวนชาร์จ", "ชาร์จ", "raise", () => { const out = [kit.groundGlow(0, 2.4, 2.6), kit.light(0, 2.4, [0, 1, 0], 12)];
  for (let i = 0; i < 5; i++) out.push(Sh({ name: `วงชาร์จ ${i + 1}`, geom: "torus", params: { radius: 1.6, thickness: 0.05, sides: 40, rings: 6 }, at: [0, 0.1, 0], look: "core", lo: 0.5, hi: 0.95, start: i * 0.4, dur: 0.9, move: [0, 2.4, 0], s0: 1.4, s1: 0.4, grow: 0.9, shrink: 0, s2: 0.4, fadeIn: 0.1, fadeOut: 0.3 }));
  out.push(kit.motes(0, 2.2, [0, 0.1, 0], 1.3), ...kit.orb(1.6, 0.8, [0, 2.6, 0], 0.5)); return out; }, "วงแหวนลอยขึ้นรวมเป็นลูกพลังบนหัว");
fam("charge_vortex", "พายุดูดพลัง", "ชาร์จ", "raise", () => [...R.tornado(0, 2.4, [0, 0, 0], 1.6, 4, { look: "energy" }), kit.gather(0.1, 2.1, [0, 1.2, 0], 3.2), ...kit.orb(0.3, 2.1, [0, 1.3, 0], 0.4), kit.shake(0, 2.4, 0.2)], "พลังหมุนวนดูดเข้าตัว");
fam("charge_spark", "ชาร์จไฟฟ้า", "ชาร์จ", "beam", () => { const out = [...R.charge(1.8, H, 0.9)]; for (let i = 0; i < 4; i++) out.push(Sh({ name: `สายฟ้าเล็ก ${i + 1}`, geom: "bolt", params: { length: 1.6, thickness: 0.03, zig: 0.4, steps: 8, seed: i + 3 }, at: H, tilt: [i * 90, i * 45, 30], look: "core", lo: 0.85, start: 0.3 + i * 0.35, dur: 0.18, s0: 1, s2: 1, grow: 0, shrink: 0, flicker: 0.6, fadeOut: 0.1 }));
  return out; }, "ชาร์จลูกพลังมีสายฟ้าแลบรอบ", "volt");
fam("charge_pillar", "เสาพลังชาร์จ", "ชาร์จ", "raise", () => [...R.pillar(0.2, 2.2, [0, 0, 0], 1.1, 14), kit.rune(0, 2.5, 2.4, 40), kit.shake(0.2, 2.2, 0.3)], "เสาแสงพุ่งขึ้นรอบตัวตอนชาร์จ");

// ---------------- ระเบิด (explosions)
fam("nova", "โนวา", "ระเบิด", "ground", () => { const c = 0.5; return [kit.groundGlow(0, c + 0.8, 2.6), ...kit.orb(0, c, [0, 1, 0], 0.6), kit.gather(0, c, [0, 1, 0], 2.5), ...R.release(c, 0.8, 1.2),
  Sh({ name: "ทรงกลมระเบิด", geom: "sphere", params: { radius: 1, sides: 24, rings: 14 }, at: [0, 0.6, 0], look: "energy", lo: 0.3, hi: 1, scroll: -2, start: c, dur: 0.7, s0: 0.3, s1: 5, grow: 0.6, shrink: 0, s2: 5.5, fadeOut: 0.5, opacity: 0.85 }),
  kit.sparks(c, [0, 0.8, 0], 70, [8, 18]), kit.stars(c + 0.1, [0, 1, 0], 18, 3), kit.smoke(c + 0.2, [0, 0.4, 0], 12, { radius: 2 })]; }, "ระเบิดทรงกลมพลังรอบตัว");
fam("mega_blast", "ระเบิดมหาประลัย", "ระเบิด", "raise", () => { const T = [0, 0, 8], c = 0.4; return [kit.flash(c, 0.2, 0.8), kit.flash(c + 0.08, 0.1, 0.9, "black"), kit.shake(c, 1.6, 1.4),
  Sh({ name: "ลูกไฟระเบิด", geom: "sphere", params: { radius: 1, sides: 24, rings: 14 }, at: [T[0], 1, T[2]], look: "energy", lo: 0.35, hi: 1, scroll: -2.5, spin: 120, start: c, dur: 1.4, s0: 0.2, s1: 6, grow: 0.5, shrink: 0.6, s2: 7, fadeOut: 0.6 }),
  Sh({ name: "แกนระเบิด", geom: "sphere", params: { radius: 1, sides: 20, rings: 12 }, at: [T[0], 1, T[2]], look: "core", lo: 0.85, start: c, dur: 0.6, s0: 0.2, s1: 3.5, grow: 0.3, shrink: 0.3, s2: 0, fadeOut: 0.3 }),
  kit.shockRing(c, [T[0], 0.15, T[2]], 12, 1), kit.domeWave(c, [T[0], 0, T[2]], 9, 0.9), R.pillar(c, 1.2, T, 2.6, 22, {})[1],
  kit.sparks(c, [T[0], 1, T[2]], 90, [10, 24], { gravity: 12 }), kit.smoke(c + 0.3, [T[0], 1, T[2]], 18, { radius: 3, size: [2, 4] }), kit.dust(c, [T[0], 0.1, T[2]], 22, { radius: 3 }),
  kit.light(c, 1.6, [T[0], 2, T[2]], 15), kit.light(c, 1.4, [T[0] + 4, 1, T[2]], 13), kit.light(c, 1.4, [T[0] - 4, 1, T[2]], 13)]; }, "ระเบิดยักษ์ข้างหน้า แสงพุ่งขึ้นฟ้า", "fire");
fam("star_burst", "ดาวระเบิด", "ระเบิด", "raise", () => [...kit.orb(0, 0.5, [0, 2.2, 0], 0.5), kit.flash(0.5, 0.1, 0.4), kit.stars(0.5, [0, 2.2, 0], 40, 3.5, { speed: [3, 7] }), kit.sparks(0.5, [0, 2.2, 0], 50, [6, 14], { sprite: "star4", aspect: 1, facing: "camera", size: [0.4, 0.05] }),
  Sh({ name: "วงดาว", geom: "torus", params: { radius: 4, thickness: 0.05, sides: 40, rings: 6 }, axis: "fwd", at: [0, 2.2, 0], look: "core", lo: 0.5, hi: 0.95, start: 0.5, dur: 0.6, s0: 0.075, s1: 1, grow: 0.6, shrink: 0, s2: 1, fadeOut: 0.45 }), kit.light(0.5, 0.8, [0, 2.2, 0], 15)], "ประกายดาวกระจายเหนือหัว", "holy");
fam("ring_burst", "ระเบิดวงแหวนซ้อน", "ระเบิด", "ground", () => { const out = [kit.flash(0.2, 0.1, 0.4), kit.shake(0.2, 0.8, 0.6), kit.light(0.2, 1, [0, 1, 0], 15)];
  [[0, 0, 0], [90, 0, 0], [45, 45, 0], [-45, 45, 0]].forEach((tilt, i) => out.push(Sh({ name: `วงระเบิด ${i + 1}`, geom: "torus", params: { radius: 5, thickness: 0.07, sides: 48, rings: 6 }, at: [0, 1, 0], tilt, look: "core", lo: 0.45, hi: 0.95, start: 0.2 + i * 0.06, dur: 0.7, s0: 0.04, s1: 1, grow: 0.7, shrink: 0, s2: 1, fadeOut: 0.5 })));
  out.push(kit.sparks(0.2, [0, 1, 0], 60, [8, 16])); return out; }, "วงแหวน 3 มิติหลายวงขยายออกทุกทิศ");
fam("implosion", "ยุบตัวแล้วระเบิด", "ระเบิด", "ground", () => [kit.gather(0, 1, [0, 1, 0], 4.5, { rate: 140 }), Sh({ name: "ทรงกลมยุบ", geom: "sphere", params: { radius: 1, sides: 20, rings: 12 }, at: [0, 1, 0], look: "rim", lo: 0.3, start: 0, dur: 1, s0: 4, s1: 0.3, grow: 1, ease: "in", shrink: 0, s2: 0.3, fadeIn: 0.2, fadeOut: 0, opacity: 0.8 }),
  ...R.release(1, 0.9, 1.1), Sh({ name: "ระเบิดออก", geom: "sphere", params: { radius: 1, sides: 24, rings: 14 }, at: [0, 1, 0], look: "energy", lo: 0.3, start: 1, dur: 0.6, s0: 0.3, s1: 5.5, grow: 0.5, shrink: 0, s2: 6, fadeOut: 0.45 }), kit.sparks(1, [0, 1, 0], 70, [10, 20])], "พลังถูกดูดเข้าจุดเดียวแล้วระเบิด", "void");
fam("meteor", "อุกกาบาตตก", "ระเบิด", "raise", () => { const T = [0, 0, 8], st = 0.2, hit = 1.0; return [kit.rune(0, hit + 0.2, 3, 30, [T[0], 0.06, T[2]]),
  Sh({ name: "อุกกาบาต", geom: "sphere", params: { radius: 0.9, sides: 16, rings: 10 }, at: [T[0] - 6, 18, T[2] - 4], look: "energy", lo: 0.4, scroll: -3, spin: 400, start: st, dur: hit - st, move: [7.5, -22.5, 5], s0: 1, s1: 1, s2: 1, grow: 0, shrink: 0, fadeOut: 0.02 }),
  Sh({ name: "หางอุกกาบาต", geom: "tube", params: { radius: 0.8, tip: 0.1, length: 6, sides: 12, rings: 4 }, axis: "up", tilt: [-12, 0, -18], at: [T[0] - 6, 18, T[2] - 4], look: "fade", lo: 0.3, scroll: -3, start: st, dur: hit - st, move: [7.5, -22.5, 5], s0: 1, s2: 1, grow: 0, shrink: 0, fadeOut: 0.02 }),
  kit.flash(hit, 0.15, 0.7), kit.shake(hit, 1, 1.2), kit.shockRing(hit, [T[0], 0.15, T[2]], 9, 0.9), kit.domeWave(hit, [T[0], 0, T[2]], 6, 0.7),
  Sh({ name: "ลูกไฟปะทะ", geom: "sphere", params: { radius: 1, sides: 20, rings: 12 }, at: [T[0], 0.5, T[2]], look: "energy", lo: 0.35, start: hit, dur: 0.9, s0: 0.5, s1: 4, grow: 0.3, shrink: 0.5, s2: 4.5, fadeOut: 0.5 }),
  kit.sparks(hit, [T[0], 0.5, T[2]], 80, [8, 20], { gravity: 14 }), kit.smoke(hit + 0.2, [T[0], 0.5, T[2]], 16, { radius: 2.5, size: [1.5, 3.5] }), kit.dust(hit, [T[0], 0.1, T[2]], 20, { radius: 2.5 }), kit.light(hit, 1.2, [T[0], 1.5, T[2]], 15)]; }, "ลูกไฟตกจากฟ้าลงเป้าหมาย", "fire");

// ---------------- คลื่น (waves)
fam("ground_wave", "คลื่นกระแทกพื้น", "คลื่น", "ground", () => [kit.flash(0.1, 0.08, 0.3), kit.shake(0.1, 0.7, 0.8), kit.shockRing(0.1, [0, 0.12, 0], 8, 0.8), kit.shockRing(0.25, [0, 0.12, 0], 6, 0.7),
  Sh({ name: "กำแพงคลื่น", geom: "band", params: { radius: 8, height: 0.9, sides: 48 }, at: [0, 0, 0], look: "fade", lo: 0.25, start: 0.1, dur: 0.8, s0: 0.06, s1: 1, grow: 0.8, shrink: 0, s2: 1, fadeOut: 0.6, opacity: 0.8 }),
  kit.floorRing(0.1, 9, 0.8), kit.dust(0.1, [0, 0.1, 0], 24, { speed: [6, 10] }), kit.light(0.1, 0.8, [0, 1, 0], 14)], "ทุบพื้นให้คลื่นแผ่ออกรอบตัว");
fam("crescent_wave", "คลื่นดาบพุ่ง", "คลื่น", "slash", () => [...R.slash(0, [0, 1.1, 0.4], { radius: 1.8, tilt: [0, 0, 8] }), ...R.crescentWave(0.12, [0, 0.9, 1.2], 18), kit.shake(0.1, 0.4, 0.4)], "ฟันแล้วคลื่นดาบพุ่งไปข้างหน้า");
fam("sonic_rings", "คลื่นเสียงวงแหวน", "คลื่น", "push", () => [kit.groundGlow(0, 1.2, 1.6), ...R.ringVolley(0.1, H, 6, 0.13), kit.shake(0.1, 0.9, 0.3), kit.sparks(0.1, H, 20, [4, 9], { dir: "fwd", cone: 35 })], "ยิงวงคลื่นต่อเนื่องไปข้างหน้า", "ocean");
fam("quake_line", "แผ่นดินแยก", "คลื่น", "ground", () => { const out = [kit.shake(0.1, 1.2, 1)]; for (let i = 0; i < 8; i++) { const z = 1.5 + i * 1.6, t = 0.1 + i * 0.07;
  out.push(Sh({ name: `หินแตก ${i + 1}`, geom: "shard", params: { radius: 0.4, length: 1.3 + (i % 3) * 0.4, sides: 5 }, at: [(i % 2 ? 0.4 : -0.4), 0, z], tilt: [(i % 2 ? 15 : -15), 0, (i % 2 ? -14 : 14)], look: "scales", lo: 0.2, hi: 0.8, start: t, dur: 1, s0: 0, s1: 1, s2: 0, grow: 0.1, shrink: 0.3, ease: "back", fadeOut: 0.25 }),
    kit.dust(t, [0, 0.1, z], 6, { radius: 0.5 })); }
  out.push(P({ name: "แสงรอยแยก", sprite: "disc", start: 0.1, at: [0, 0.05, 1.5], mode: "burst", count: 10, shape: "line", length: 12, radius: 0, dir: "none", speed: [0, 0], life: [0.9, 1.1], size: [1.6, 2], facing: "flat", colorFrom: 0.8, colorTo: 0.4, fadeIn: 0.1, fadeOut: 0.5 }), kit.light(0.2, 1, [0, 1, 6], 13));
  return out; }, "พื้นแยกเป็นแนวยาวไปข้างหน้า", "inferno");
fam("tidal_dome", "คลื่นโดมซ้อน", "คลื่น", "ground", () => [0, 0.2, 0.4].flatMap((d, i) => [kit.domeWave(0.1 + d, [0, 0, 0], 4 + i * 2, 0.6), kit.shockRing(0.1 + d, [0, 0.12, 0], 4.5 + i * 2, 0.6)]).concat([kit.shake(0.1, 0.9, 0.6), kit.dust(0.1, [0, 0.1, 0], 18), kit.light(0.1, 0.9, [0, 1, 0], 13)]), "โดมคลื่นสามชั้นแผ่ออก", "ocean");

// ---------------- ฟัน (slashes)
fam("slash_arc", "ฟันโค้ง", "ฟัน", "slash", () => [...R.slash(0, [0, 1.1, 0.5], { tilt: [0, 0, 18] }), kit.shake(0.02, 0.25, 0.3)], "รอยฟันโค้งเฉียงด้านหน้า");
fam("cross_slash", "ฟันกากบาท", "ฟัน", "slash", () => [...R.slash(0, [0, 1.2, 0.6], { tilt: [0, 0, 40] }), ...R.slash(0.16, [0, 1.2, 0.6], { tilt: [0, 0, -40] }), kit.flash(0.18, 0.06, 0.3), kit.shake(0.16, 0.3, 0.45),
  kit.sparks(0.18, [0, 1.2, 2.2], 30, [5, 12])], "ฟันสองครั้งเป็นรูปกากบาท");
fam("spin_slash", "ฟันหมุนรอบตัว", "ฟัน", "slash", () => [Sh({ name: "วงดาบแกน", geom: "torus", params: { radius: 2.2, thickness: 0.05, sides: 48, rings: 6 }, at: [0, 1, 0], look: "core", lo: 0.85, start: 0, dur: 0.4, s0: 0.6, s1: 1, s2: 1.15, spin: -900, grow: 0.08, shrink: 0.25, fadeOut: 0.25 }),
  Sh({ name: "วงดาบเรือง", geom: "band", params: { radius: 2.2, height: 0.25, sides: 48 }, at: [0, 0.88, 0], look: "edges", lo: 0.3, start: 0, dur: 0.4, s0: 0.6, s1: 1, s2: 1.15, spin: -900, grow: 0.08, shrink: 0.25, fadeOut: 0.25, opacity: 0.8 }),
  kit.sparks(0.05, [0, 1, 0], 40, [5, 11], { shape: "ring", radius: 2, dir: "out" }), kit.shake(0, 0.3, 0.35), kit.floorRing(0.05, 3, 0.4)], "ฟันวงกลม 360 องศา");
fam("flying_slash", "ดาบบินไกล", "ฟัน", "slash", () => [...R.slash(0, [0, 1.1, 0.5], { radius: 1.8, tilt: [0, 0, -12] }), ...R.slash(0.06, [0, 1.1, 1], { radius: 2.3, tilt: [0, 0, -12], dur: 1, move: [0, 0, 22] })], "รอยฟันพุ่งไกลไปข้างหน้า");
fam("slash_storm", "พายุดาบ", "ฟัน", "slash", () => { const out = [kit.shake(0, 1.1, 0.35)]; const T = [[0, 0, 30], [0, 0, -35], [0, 0, 80], [0, 0, 5], [0, 0, -70], [0, 0, 50]];
  T.forEach((tilt, i) => out.push(...R.slash(i * 0.12, [(i % 2 ? 0.4 : -0.4), 1.2 + (i % 3) * 0.2, 2.5], { radius: 1.6, tilt, dur: 0.28 }))); out.push(kit.sparks(0.3, [0, 1.3, 2.8], 50, [4, 10])); return out; }, "ฟันรัวหลายทิศ");
fam("rising_slash", "ฟันเสยขึ้นฟ้า", "ฟัน", "slash", () => [...R.slash(0, [0, 0.6, 0.6], { radius: 2.4, tilt: [-75, 0, 0], arc: 140 }), ...R.pillar(0.08, 0.6, [0, 0, 1.4], 0.4, 8), kit.shake(0.05, 0.3, 0.5)], "ฟันเสยแนวตั้งพร้อมเสาแสง");

// ---------------- สายฟ้า (lightning)
fam("thunder_strike", "ฟ้าผ่า", "สายฟ้า", "raise", () => [kit.rune(0, 0.7, 2, 40, [0, 0.06, 6]), ...R.bolt(0.45, [0, 0, 6], 1.2, 3), ...R.bolt(0.6, [0, 0, 6], 0.8, 9), kit.shake(0.45, 0.5, 0.9)], "เรียกฟ้าผ่าลงข้างหน้า", "volt");
fam("chain_lightning", "สายฟ้าลูกโซ่", "สายฟ้า", "push", () => { const out = []; [[0, 4], [2.5, 7], [-2, 9.5], [1.5, 12]].forEach(([x, z], i) => out.push(...R.bolt(0.1 + i * 0.12, [x, 0, z], 0.8, i + 2, { len: 10, dur: 0.35 })));
  out.push(kit.shake(0.1, 0.7, 0.6), kit.flash(0.1, 0.05, 0.3)); return out; }, "ฟ้าผ่ากระโดดต่อเนื่องไปข้างหน้า", "volt");
fam("thunder_beam", "ลำแสงสายฟ้า", "สายฟ้า", "push", () => { const c = 0.5, e = c + 1.1; const out = [...R.charge(c, H, 0.7), ...R.release(c, 1.2, 0.8), ...R.beam(c, e, H, 20, 0.7, { thin: true, spirals: 0, pulses: 3 })];
  for (let i = 0; i < 5; i++) out.push(Sh({ name: `สายฟ้าพัน ${i + 1}`, geom: "bolt", params: { length: 20, thickness: 0.05, zig: 0.7, steps: 24, seed: i * 5 + 1 }, axis: "fwd", at: H, look: "core", lo: 0.85, start: c + i * 0.18, dur: 0.22, s0: 1, s2: 1, grow: 0, shrink: 0, flicker: 0.5, fadeOut: 0.12 }));
  return out; }, "ลำแสงมีสายฟ้าพันรอบ", "volt");
fam("storm_field", "ทุ่งพายุฟ้า", "สายฟ้า", "raise", () => { const out = [kit.groundGlow(0, 2.2, 6), kit.shake(0.2, 2, 0.4)]; const pts = [[3, 4], [-4, 5], [5, -2], [-3, -4], [0, 8], [6, 7]];
  pts.forEach(([x, z], i) => out.push(...R.bolt(0.25 + i * 0.28, [x, 0, z], 0.9, i + 11, { len: 12, dur: 0.35 }))); return out; }, "ฟ้าผ่าลงรอบๆ หลายจุด", "volt");
fam("lightning_aura", "ออร่าสายฟ้า", "สายฟ้า", "ground", () => { const out = [kit.groundGlow(0, 2, 2.4), kit.motes(0, 1.9, [0, 0.1, 0], 1, { sprite: "spark", aspect: 4, facing: "motion" }), kit.light(0, 2, [0, 1, 0], 13)];
  for (let i = 0; i < 10; i++) out.push(Sh({ name: `ประกายสายฟ้า ${i + 1}`, geom: "bolt", params: { length: 2.4, thickness: 0.03, zig: 0.5, steps: 10, seed: i + 21 }, at: [Math.cos(i * 2.3) * 0.6, 0, Math.sin(i * 2.3) * 0.6], tilt: [Math.sin(i) * 25, i * 40, Math.cos(i) * 25], look: "core", lo: 0.85, start: 0.05 + i * 0.18, dur: 0.15, s0: 1, s2: 1, grow: 0, shrink: 0, flicker: 0.6, fadeOut: 0.08 }));
  return out; }, "สายฟ้าแลบรอบตัวต่อเนื่อง", "volt");

// ---------------- ธาตุ (elements)
fam("flame_pillar", "เสาเพลิง", "ธาตุ", "raise", () => [...R.pillar(0.1, 1.6, [0, 0, 4], 1.2, 9, { spin: 120 }), ...R.flames(0.1, 1.5, [0, 0.1, 4], 1.3, { k: 1.6, rate: 70 }), kit.shake(0.1, 1.4, 0.5), kit.smoke(0.8, [0, 2, 4], 10, { gravity: -2 })], "เสาไฟพุ่งจากพื้นข้างหน้า", "fire");
fam("fire_tornado", "ทอร์นาโดเพลิง", "ธาตุ", "raise", () => [...R.tornado(0.1, 2.6, [0, 0, 5], 1.6, 8, { sprite: "ember" }), ...R.flames(0.1, 2.4, [0, 0.1, 5], 1.4, { k: 1.4, rate: 50 }), kit.shake(0.1, 2.4, 0.3)], "พายุไฟหมุนข้างหน้า", "fire");
fam("ice_spikes", "หนามน้ำแข็ง", "ธาตุ", "ground", () => [...R.spikes(0.15, [0, 0, 0], 10, 2.4, 2.6, { look: "glow" }), kit.floorRing(0.15, 6, 0.8, [0, 0.08, 0], "ring"), kit.stars(0.2, [0, 1, 0], 16, 2.4), kit.light(0.15, 1.3, [0, 1, 0], 12)], "หนามน้ำแข็งงอกจากพื้นรอบตัว", "ice");
fam("frost_nova", "ระเบิดน้ำแข็ง", "ธาตุ", "ground", () => [...R.spikes(0.2, [0, 0, 0], 12, 3.2, 1.6, { look: "glow", dur: 1.6 }), ...R.spikes(0.3, [0, 0, 0], 8, 1.6, 2.4, { look: "glow", dur: 1.5 }), kit.shockRing(0.2, [0, 0.1, 0], 6, 0.6), kit.flash(0.2, 0.08, 0.3),
  kit.smoke(0.25, [0, 0.4, 0], 12, { blend: "add", colorFrom: 0.8, colorTo: 0.4, radius: 2 })], "ระเบิดความเย็นแตกเป็นคริสตัล", "ice");
fam("earth_spikes", "หนามหินพุ่ง", "ธาตุ", "ground", () => { const out = [kit.shake(0.1, 1, 0.9)]; for (let i = 0; i < 6; i++) out.push(...R.spikes(0.1 + i * 0.1, [0, 0, 2 + i * 1.8], 3, 0.6, 1.5 + i * 0.2, { look: "scales", dur: 1.1 }).filter((l) => l.type === "shape"), kit.dust(0.1 + i * 0.1, [0, 0.1, 2 + i * 1.8], 5, { radius: 0.6 }));
  return out; }, "หินแหลมผุดเป็นแนวไปข้างหน้า", "nature");
fam("water_spiral", "เกลียวน้ำ", "ธาตุ", "raise", () => [...R.tornado(0.1, 2.2, [0, 0, 0], 1.3, 5, { look: "streaks", sprite: "dot" }), kit.floorRing(0.1, 5, 1.2, [0, 0.08, 0], "ring"), kit.motes(0.1, 2, [0, 0.1, 0], 2)], "น้ำหมุนเป็นเกลียวรอบตัว", "ocean");
fam("poison_cloud", "หมอกพิษ", "ธาตุ", "ground", () => [kit.groundGlow(0, 3, 4, [0, 0.05, 5]), P({ name: "หมอกพิษ", sprite: "smoke", blend: "blend", start: 0.1, at: [0, 0.3, 5], mode: "stream", rate: 22, emit: 2.4, shape: "disc", radius: 2.5, dir: "up", cone: 40, speed: [0.3, 1], drag: 1, gravity: -0.2,
  life: [1.2, 2], size: [1.5, 3.2], sizeVar: 0.5, spin: 20, colorFrom: 0.5, colorTo: 0.2, fadeIn: 0.25, fadeOut: 0.5 }), P({ name: "ฟองพิษ", sprite: "ring", start: 0.1, at: [0, 0.2, 5], mode: "stream", rate: 14, emit: 2.4, shape: "disc", radius: 2.4, dir: "up", speed: [0.8, 1.6], life: [0.6, 1.1], size: [0.15, 0.35], colorFrom: 0.9, colorTo: 0.6, fadeIn: 0.1, fadeOut: 0.3 }),
  kit.light(0.1, 2.6, [0, 1, 5], 9)], "หมอกพิษลอยฟุ้งข้างหน้า", "toxic");
fam("leaf_storm", "พายุใบไม้", "ธาตุ", "raise", () => [...R.tornado(0.1, 2.4, [0, 0, 0], 1.8, 4.5, { sprite: "petal" }), P({ name: "ใบไม้ปลิว", sprite: "petal", blend: "blend", start: 0.1, at: [0, 0.5, 0], mode: "stream", rate: 30, emit: 2.2, orbit: 300, orbitAxis: "up", radius: 2.6, height: 2.5, rise: 1, life: [0.9, 1.4], size: [0.25, 0.2], spin: 240, colorFrom: 0.7, colorTo: 0.5, fadeIn: 0.1, fadeOut: 0.3 })], "ใบไม้หมุนเป็นพายุ", "nature");

// ---------------- แสง/เวท (light & magic)
fam("magic_circle", "วงเวทอัญเชิญ", "แสง/เวท", "raise", () => [kit.rune(0, 2.6, 3.2, 25), kit.rune(0.2, 2.4, 2, -45, [0, 0.07, 0]), kit.groundGlow(0, 2.6, 4), kit.motes(0.1, 2.4, [0, 0.1, 0], 2.8),
  Sh({ name: "ม่านแสง", geom: "band", params: { radius: 3.2, height: 2.5, sides: 48 }, look: "fade", lo: 0.15, hi: 0.7, scroll: -0.5, start: 0.2, dur: 2.2, s0: 0, s1: 1, s2: 1, grow: 0.4, shrink: 0.4, opacity: 0.6, fadeOut: 0.4 }), kit.light(0, 2.6, [0, 1, 0], 13)], "วงเวทใหญ่บนพื้นกับม่านแสง", "arcane");
fam("holy_pillar", "เสาแสงศักดิ์สิทธิ์", "แสง/เวท", "raise", () => [...R.pillar(0.2, 1.8, [0, 0, 0], 1.3, 26), kit.stars(0.3, [0, 3, 0], 24, 2.4), P({ name: "ขนนกลอยลง", sprite: "feather", blend: "blend", start: 0.4, at: [0, 6, 0], mode: "stream", rate: 10, emit: 1.4, shape: "disc", radius: 2.4, dir: "down", speed: [0.6, 1.2], life: [1.4, 2], size: [0.3, 0.25], spin: 60, colorFrom: 0.9, colorTo: 0.8, fadeIn: 0.2, fadeOut: 0.4 })], "แสงจากฟ้าลงมาที่ตัว ขนนกโปรย", "holy");
fam("heal_aura", "ออร่าฟื้นฟู", "แสง/เวท", "idle", () => [kit.rune(0, 2.2, 1.8, 20), kit.groundGlow(0, 2.2, 2.6), kit.motes(0, 2, [0, 0.1, 0], 1.2, { sprite: "star4", size: [0.25, 0.05], randRot: false }),
  ...[0, 0.5, 1].map((d) => Sh({ name: "วงฟื้นฟู", geom: "torus", params: { radius: 1, thickness: 0.04, sides: 40, rings: 6 }, at: [0, 0.1, 0], look: "core", lo: 0.5, hi: 0.95, start: d, dur: 1, move: [0, 2.2, 0], s0: 1.2, s1: 0.6, grow: 1, shrink: 0, s2: 0.6, fadeIn: 0.15, fadeOut: 0.4 })), kit.light(0, 2.2, [0, 1, 0], 12)], "วงแสงอ่อนๆ ลอยขึ้นรอบตัว", "nature");
fam("portal", "ประตูมิติ", "แสง/เวท", "push", () => { const A = [0, 1.6, 3.2]; return [Sh({ name: "กรอบประตู", geom: "torus", params: { radius: 1.6, thickness: 0.12, sides: 48, rings: 8 }, axis: "fwd", at: A, look: "energy", lo: 0.35, scroll: -2, spin: 200, start: 0, dur: 3, s0: 0, s1: 1, s2: 0, grow: 0.4, shrink: 0.4, ease: "back", fadeOut: 0.3 }),
  Sh({ name: "ม่านมิติ", geom: "disc", params: { radius: 1.55, inner: 0, sides: 40, rings: 6 }, axis: "fwd", at: A, look: "energy", lo: 0.1, hi: 0.6, scroll: -1, spin: -150, start: 0.1, dur: 2.8, s0: 0, s1: 1, s2: 0, grow: 0.4, shrink: 0.4, opacity: 0.8, fadeOut: 0.3 }),
  kit.gather(0.2, 2.4, A, 2.6, { shape: "ringfront", radius: 2.4 }), kit.light(0, 3, A, 13)]; }, "เปิดประตูมิติหมุนวนข้างหน้า", "arcane");
fam("shield_dome", "โล่บาเรีย", "แสง/เวท", "raise", () => [...R.shield(0.1, 2.6, [0, 0, 0], 2.4), kit.rune(0, 2.8, 2.4, 20), kit.sparks(0.1, [0, 1.2, 0], 30, [3, 8])], "โดมโล่พลังครอบตัว");
fam("rune_burst", "อักษรเวทแตก", "แสง/เวท", "raise", () => [kit.rune(0, 1, 2.4, 120), kit.gather(0, 0.8, [0, 1, 0], 2.5), kit.flash(0.9, 0.1, 0.4), kit.shockRing(0.9, [0, 0.1, 0], 6, 0.6),
  P({ name: "อักษรลอยกระจาย", sprite: "rune", start: 0.9, at: [0, 1, 0], mode: "burst", count: 16, shape: "sphere", radius: 0.5, dir: "out", speed: [3, 6], drag: 2, life: [0.6, 1], size: [0.6, 0.3], spin: 90, colorFrom: 1, colorTo: 0.6, fadeOut: 0.5 }), kit.light(0, 1.6, [0, 1, 0], 13)], "วงเวทหมุนเร็วแล้วแตกเป็นอักษรลอย", "arcane");
fam("star_fall", "ฝนดาวตก", "แสง/เวท", "raise", () => { const out = [kit.groundGlow(0, 2.6, 5, [0, 0.05, 6]), kit.shake(0.4, 2, 0.3)];
  [[2, 5], [-2, 7], [0, 9], [3, 8], [-3, 4], [1, 6]].forEach(([x, z], i) => { const t = 0.3 + i * 0.3; out.push(Sh({ name: `ดาวตก ${i + 1}`, geom: "tube", params: { radius: 0.25, tip: 0.05, length: 3, sides: 10, rings: 3 }, axis: "down", tilt: [0, 0, 20], at: [x - 3, 12, z], look: "fade", lo: 0.4, start: t, dur: 0.4, move: [7.5, -30, 0], s0: 1, s2: 1, grow: 0, shrink: 0, fadeOut: 0.05 }),
    kit.stars(t + 0.4, [x, 0.3, z], 10, 1), kit.floorRing(t + 0.4, 2.4, 0.4, [x, 0.08, z])); });
  return out; }, "ดาวตกลงมาหลายดวงข้างหน้า", "holy");
fam("summon_circle", "วงอัญเชิญ", "แสง/เวท", "push", () => { const T = [0, 0, 4]; return [kit.rune(0, 2.4, 2.4, 40, [T[0], 0.06, T[2]]), kit.groundGlow(0, 2.4, 3, [T[0], 0.05, T[2]]), ...R.pillar(0.8, 1.2, T, 0.9, 10), kit.flash(0.8, 0.1, 0.4), kit.smoke(1.2, [T[0], 0.5, T[2]], 12, { radius: 1.2 })]; }, "วงเวทข้างหน้าแล้วเสาแสงพุ่งขึ้น", "arcane");

// ---------------- ลม (wind)
fam("tornado", "ทอร์นาโด", "ลม", "raise", () => [...R.tornado(0.1, 2.8, [0, 0, 6], 2, 9, { look: "streaks" }), kit.shake(0.1, 2.6, 0.35)], "พายุหมุนข้างหน้า");
fam("wind_blade", "ใบมีดลม", "ลม", "slash", () => [...R.slash(0, [0, 1.1, 0.5], { radius: 2, tilt: [0, 0, 5] }), ...R.crescentWave(0.08, [0, 1, 1], 22, { radius: 2, tilt: [0, 0, 5] }),
  P({ name: "เส้นลม", sprite: "streak", start: 0.08, at: [0, 1, 1], mode: "burst", count: 20, shape: "sphere", radius: 1.2, dir: "fwd", cone: 8, speed: [16, 24], drag: 1, life: [0.3, 0.6], size: [0.08, 0.04], aspect: 12, facing: "motion", colorFrom: 0.9, colorTo: 0.5, fadeOut: 0.5 })], "ใบมีดลมพุ่งไปข้างหน้า", "ocean");
fam("dash_trail", "พุ่งทะยาน", "ลม", "push", () => [P({ name: "เส้นความเร็ว", sprite: "streak", start: 0, at: [0, 1, 0], mode: "stream", rate: 80, emit: 0.5, shape: "box", radius: 0.8, height: 1.6, dir: "back", cone: 4, speed: [14, 20], life: [0.2, 0.4], size: [0.06, 0.03], aspect: 14, facing: "motion", colorFrom: 0.9, colorTo: 0.5, fadeOut: 0.5 }),
  ...R.ringVolley(0, [0, 1, 0.8], 3, 0.1, { r: 1.3, speed: -14 }), kit.dust(0, [0, 0.1, 0], 14, { dir: "back" }), kit.shake(0, 0.3, 0.3)], "เส้นความเร็วตอนพุ่งตัว");
fam("gust", "ลมกระโชก", "ลม", "push", () => [P({ name: "ลมพัด", sprite: "swirl", start: 0, at: [0, 1, 0.8], mode: "stream", rate: 30, emit: 0.6, shape: "discfront", radius: 0.8, dir: "fwd", cone: 15, speed: [8, 13], drag: 1.2, life: [0.4, 0.7], size: [0.5, 1.6], spin: 300, colorFrom: 0.8, colorTo: 0.4, fadeIn: 0.1, fadeOut: 0.5 }),
  ...R.ringVolley(0, H, 3, 0.15, { r: 0.9, speed: 16 }), kit.dust(0.1, [0, 0.1, 2], 12, { dir: "fwd", cone: 30 })], "ลมพัดแรงไปข้างหน้า");

// ---------------- ออร่า (auras)
fam("power_aura", "ออร่าพลังลุกโชน", "ออร่า", "ground", () => [...R.flames(0, 3, [0, 0.1, 0], 0.6, { k: 1.8, rate: 70 }), kit.groundGlow(0, 3, 2.4), ...R.pillar(0, 3, [0, 0, 0], 0.7, 3.2).slice(1, 3), kit.dust(0, [0, 0.1, 0], 12), kit.shake(0, 3, 0.15)], "ออร่าเปลวพลังท่วมตัว");
fam("spirit_aura", "ออร่าวิญญาณ", "ออร่า", "idle", () => [kit.groundGlow(0, 3, 2), P({ name: "วิญญาณลอย", sprite: "orb", start: 0, at: [0, 0.2, 0], mode: "stream", rate: 14, emit: 2.8, orbit: 160, orbitAxis: "up", radius: 1.1, height: 0.4, rise: 1.2, life: [1.2, 1.8], size: [0.35, 0.1], colorFrom: 0.9, colorTo: 0.5, fadeIn: 0.2, fadeOut: 0.5 }),
  kit.motes(0, 2.8, [0, 0.1, 0], 0.9), kit.light(0, 3, [0, 1, 0], 11)], "ลูกไฟวิญญาณลอยวนรอบตัว", "void");
fam("orbit_aura", "วงโคจรพลัง", "ออร่า", "idle", () => [...[[0, 0, 0], [70, 0, 0], [-70, 0, 0]].map((tilt, i) => Sh({ name: `วงโคจร ${i + 1}`, geom: "torus", params: { radius: 1.3, thickness: 0.03, sides: 48, rings: 6 }, at: [0, 1, 0], tilt, look: "core", lo: 0.65, start: i * 0.1, dur: 3, s0: 0, s1: 1, s2: 0, grow: 0.3, shrink: 0.3, spin: 200 + i * 80, fadeOut: 0.3 })),
  kit.orbiters(0, 2.8, [0, 1, 0], 1.3, 360, { orbitAxis: "up" }), kit.groundGlow(0, 3, 1.8)], "วงแหวนพลังหมุนรอบตัวสามแกน");
fam("awakening", "ปลุกพลัง", "ออร่า", "raise", () => [...R.charge(1.2, [0, 1, 0], 1.2, { axis: "up" }), ...R.release(1.2, 1.4, 1.4), ...R.pillar(1.2, 1.6, [0, 0, 0], 1.6, 30), ...R.flames(1.2, 1.8, [0, 0.1, 0], 0.7, { k: 2, rate: 60 }), kit.stars(1.3, [0, 2, 0], 30, 3)], "ระเบิดพลังตื่นขึ้น เสาแสงทะลุฟ้า");

// ---------------- เบ็ดเตล็ด (misc)
fam("teleport", "เทเลพอร์ต", "เบ็ดเตล็ด", "idle", () => [kit.rune(0, 1.2, 1.4, 90), ...R.pillar(0.2, 0.8, [0, 0, 0], 0.7, 4), kit.flash(0.6, 0.08, 0.5), kit.stars(0.6, [0, 1, 0], 20, 1.2), kit.smoke(0.6, [0, 0.5, 0], 8, { radius: 0.6 })], "แสงห่อตัวแล้วหายวับ", "arcane");
fam("level_up", "เลเวลอัป", "เบ็ดเตล็ด", "raise", () => [...[0, 0.25, 0.5].map((d) => Sh({ name: "วงเลเวลอัป", geom: "torus", params: { radius: 1.1, thickness: 0.05, sides: 40, rings: 6 }, at: [0, 0.1, 0], look: "core", lo: 0.65, start: d, dur: 0.9, move: [0, 2.6, 0], s0: 0.6, s1: 1.2, grow: 0.9, shrink: 0, s2: 1.2, fadeOut: 0.4 })),
  kit.stars(0.3, [0, 1.4, 0], 26, 1.6), kit.motes(0, 1.2, [0, 0.1, 0], 1), kit.light(0, 1.4, [0, 1, 0], 14)], "วงแสงลอยขึ้นพร้อมดาว", "holy");
fam("landing_impact", "ลงพื้นกระแทก", "เบ็ดเตล็ด", "ground", () => [kit.shake(0, 0.5, 1), kit.shockRing(0, [0, 0.12, 0], 5, 0.5), kit.floorRing(0, 6, 0.6), kit.dust(0, [0, 0.1, 0], 26, { speed: [5, 9] }),
  P({ name: "หินกระเด็น", sprite: "shard", blend: "blend", start: 0, at: [0, 0.2, 0], mode: "burst", count: 18, shape: "disc", radius: 0.8, dir: "up", cone: 50, speed: [4, 8], gravity: 18, life: [0.6, 1], size: [0.25, 0.2], spin: 400, neutral: true, colorFrom: 0.35, colorTo: 0.2, fadeOut: 0.3, ground: true })], "ลงพื้นจนฝุ่นและหินกระเด็น");
fam("sparkle", "ประกายวิบวับ", "เบ็ดเตล็ด", "idle", () => [kit.stars(0, [0, 1.2, 0], 30, 1.6, { life: [0.6, 1.4] }), kit.motes(0, 1.4, [0, 0.1, 0], 1.2, { sprite: "star4", size: [0.2, 0.05], randRot: false })], "ประกายเล็กๆ รอบตัว", "sakura");
fam("black_hole", "หลุมดำ", "เบ็ดเตล็ด", "push", () => { const A = [0, 1.8, 5]; return [Sh({ name: "จานพลังวน", geom: "torus", params: { radius: 2, thickness: 0.5, sides: 48, rings: 8 }, at: A, tilt: [18, 0, 0], look: "streaks", lo: 0.2, hi: 0.9, scroll: -2, spin: 260, start: 0, dur: 3, s0: 0, s1: 1, s2: 0, grow: 0.5, shrink: 0.5, fadeOut: 0.3 }),
  Sh({ name: "ขอบเหตุการณ์", geom: "sphere", params: { radius: 1, sides: 20, rings: 12 }, at: A, look: "rim", lo: 0.4, start: 0, dur: 3, s0: 0, s1: 1, s2: 0, grow: 0.5, shrink: 0.5, fadeOut: 0.3 }),
  kit.gather(0.1, 2.6, A, 4.5, { rate: 100 }), kit.shake(0.2, 2.6, 0.25), kit.light(0, 3, A, 10)]; }, "หลุมดำดูดทุกอย่างเข้าไป", "void");
fam("shockwave_punch", "หมัดคลื่นกระแทก", "เบ็ดเตล็ด", "push", () => [kit.flash(0.1, 0.06, 0.35), kit.shake(0.1, 0.4, 0.7), Sh({ name: "กรวยแรงกระแทก", geom: "tube", params: { radius: 0.3, tip: 6, length: 4, sides: 24, rings: 4 }, axis: "fwd", at: H, look: "rim", lo: 0.3, start: 0.1, dur: 0.4, s0: 0.3, s1: 1, s2: 1.2, grow: 0.12, shrink: 0.25, fadeOut: 0.3, opacity: 0.8 }),
  ...R.ringVolley(0.1, H, 3, 0.06, { r: 0.8, speed: 12 }), kit.sparks(0.1, add3(H, [0, 0, 0.5]), 30, [6, 12], { dir: "fwd", cone: 40 }), kit.dust(0.1, [0, 0.1, 1], 10, { dir: "fwd" })], "ต่อยแล้วคลื่นกระแทกพุ่งออก");
