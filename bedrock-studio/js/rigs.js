// Character rigs as plain data (no three.js), in Bedrock geometry terms: bones with absolute pivots, cubes with
// box UV ({uv:[u,v], mirror}) or per-face UV ({faces:{north:[u,v,w,h], ...}}), sizes in model units (1/16 block).
//
// Base bodies are the vanilla player rig (Steve wide arms / Alex slim arms). Joints never change a vanilla bone:
// they only move half of a limb's cubes into a new child bone (forearm, shin, chest). So everything animated on
// vanilla bones means the same thing in game, and the extra joint bones are additions on top.

export const FACES = ["north", "south", "east", "west", "up", "down"];
export const VANILLA = ["root", "waist", "body", "head", "rightArm", "leftArm", "rightLeg", "leftLeg"];
export const PLAYER_SCALE = 0.9375 / 16;
export const ENTITY_SCALE = 1 / 16;

export const BASES = [
  { id: "steve", label: "Steve", sub: "แขนกว้าง 4px" },
  { id: "alex", label: "Alex", sub: "แขนเล็ก 3px" },
];
export const JOINTS = [
  { id: "elbowR", label: "ศอกขวา" }, { id: "elbowL", label: "ศอกซ้าย" },
  { id: "kneeR", label: "เข่าขวา" }, { id: "kneeL", label: "เข่าซ้าย" },
  { id: "chest", label: "อก" },
];
export const ALL_JOINTS = Object.fromEntries(JOINTS.map((j) => [j.id, true]));

const BASE_LABEL = {
  root: "ทั้งตัว", waist: "สะโพก", body: "ลำตัว", chest: "อก", head: "หัว",
  rightArm: "แขนขวา", leftArm: "แขนซ้าย", rightLeg: "ขาขวา", leftLeg: "ขาซ้าย",
  rightForearm: "แขนล่างขวา", leftForearm: "แขนล่างซ้าย", rightShin: "หน้าแข้งขวา", leftShin: "หน้าแข้งซ้าย",
};

// Box UV -> the six face rectangles. Mirror flips every face and swaps east/west, like the game.
export function boxFaces(c) {
  const [u, v] = c.uv || [0, 0], [w, h, d] = c.s.map((x) => Math.round(x * 1e4) / 1e4);
  const F = { up: [u + d, v, w, d], down: [u + d + w, v, w, d], east: [u, v + d, d, h], north: [u + d, v + d, w, h],
    west: [u + d + w, v + d, d, h], south: [u + 2 * d + w, v + d, w, h] };
  if (!c.mirror) return F;
  const fl = (r) => [r[0] + r[2], r[1], -r[2], r[3]];
  return { up: fl(F.up), down: fl(F.down), east: fl(F.west), west: fl(F.east), north: fl(F.north), south: fl(F.south) };
}
export const cubeFaces = (c) => (c.faces ? c.faces : boxFaces(c));

// Cut a cube across y. Side faces keep their own rows of the texture, so a skin still lines up on both halves.
function splitY(c, y) {
  const F = cubeFaces(c), top = c.o[1] + c.s[1], hu = top - y, hb = y - c.o[1];
  const side = (r, off, hh) => [r[0], r[1] + off, r[2], hh];
  const part = (o, hgt, off) => ({ o, s: [c.s[0], hgt, c.s[2]], inf: c.inf || 0,
    faces: { up: F.up, down: F.down, east: side(F.east, off, hgt), west: side(F.west, off, hgt), north: side(F.north, off, hgt), south: side(F.south, off, hgt) } });
  return [part([c.o[0], y, c.o[2]], hu, 0), part([c.o[0], c.o[1], c.o[2]], hb, hu)];
}

// smooth joints: 3 model units of limb split into 5 slices (6 hinges)
export const BEND = { half: 1.5, slices: 5 };

// The vanilla player rig plus the joints asked for.
export function baseRig(base = "steve", joints = {}, { bend = false } = {}) {
  const slim = base === "alex";
  const a = slim ? 3 : 4, py = slim ? 21.5 : 22, ay = slim ? 11.5 : 12, rx = slim ? -7 : -8;
  const B = (name, parent, pivot, cubes = []) => ({ name, parent, pivot, cubes });
  const L = (o, s, uv, inf = 0) => ({ o, s, uv, inf });
  const bones = [
    B("root", null, [0, 0, 0]),
    B("waist", "root", [0, 12, 0]),
    B("body", "waist", [0, 24, 0], [L([-4, 12, -2], [8, 12, 4], [16, 16]), L([-4, 12, -2], [8, 12, 4], [16, 32], 0.25)]),
    B("head", "body", [0, 24, 0], [L([-4, 24, -4], [8, 8, 8], [0, 0]), L([-4, 24, -4], [8, 8, 8], [32, 0], 0.5)]),
    B("rightArm", "body", [-5, py, 0], [L([rx, ay, -2], [a, 12, 4], [40, 16]), L([rx, ay, -2], [a, 12, 4], [40, 32], 0.25)]),
    B("leftArm", "body", [5, py, 0], [L([4, ay, -2], [a, 12, 4], [32, 48]), L([4, ay, -2], [a, 12, 4], [48, 48], 0.25)]),
    B("rightLeg", "root", [-1.9, 12, 0], [L([-3.9, 0, -2], [4, 12, 4], [0, 16]), L([-3.9, 0, -2], [4, 12, 4], [0, 32], 0.25)]),
    B("leftLeg", "root", [1.9, 12, 0], [L([-0.1, 0, -2], [4, 12, 4], [16, 48]), L([-0.1, 0, -2], [4, 12, 4], [0, 48], 0.25)]),
  ];
  const by = Object.fromEntries(bones.map((b) => [b.name, b]));
  const split = (src, name, y, pivot, outer = 1) => {
    if (bend) return splitBend(src, name, y, pivot, outer);
    const halves = by[src].cubes.map((c) => splitY(c, y));
    by[src].cubes = halves.map((x) => x[0]);
    const nb = B(name, src, pivot, halves.map((x) => x[1]));
    bones.splice(bones.indexOf(by[src]) + 1, 0, nb);
    by[name] = nb;
    return nb;
  };
  // A smooth joint: thin slices between the two halves, each turning an equal share of the joint's rotation, so the
  // limb curves instead of opening a gap. The hinges sit on the outside of the natural bend (back of the elbow, front
  // of the knee), so that side stays closed while the inside folds into itself. Outer-layer pieces are given their
  // real size instead of an inflate, so neighbouring slices never overlap and flicker.
  const range = (c, lo, hi) => {
    const top = c.o[1] + c.s[1];
    let x = { ...c };
    if (hi < top - 1e-6) x = splitY(x, hi)[1];
    if (lo > x.o[1] + 1e-6) x = splitY(x, lo)[0];
    return x;
  };
  // keep: which end caps stay (the cut ends would show as stacked plates when bent); ins: a hair thinner per slice so
  // the flat sides of neighbouring slices never sit in one plane and flicker where they fold over each other
  const piece = (c, lo, hi, padTop, padBot, keep, ins) => {
    const x = range(c, lo, hi), f = c.inf || 0, faces = { ...x.faces };
    if (!keep.up) delete faces.up;
    if (!keep.down) delete faces.down;
    const o = [x.o[0] - f + ins, x.o[1] - padBot * f, x.o[2] - f + ins], sz = [x.s[0] + 2 * f - 2 * ins, x.s[1] + (padTop + padBot) * f, x.s[2] + 2 * f - 2 * ins];
    return { ...x, faces, inf: 0, o, s: sz };
  };
  const splitBend = (src, name, y, pivot, outer) => {
    const Z = BEND.half, K = BEND.slices, t = (2 * Z) / K, orig = by[src].cubes, e = 0.012;
    const base = orig.find((c) => !c.inf) || orig[0], hz = outer > 0 ? base.o[2] + base.s[2] : base.o[2];
    by[src].cubes = orig.map((c) => piece(c, y + Z, 1e9, 1, 0, { up: true, down: false }, 0));
    let parent = src, at = bones.indexOf(by[src]) + 1;
    const names = [];
    for (let i = 0; i < K; i++) {
      const hi = y + Z - i * t, lo = hi - t, sn = `${name}_bend${i + 1}`;
      const sb = B(sn, parent, [pivot[0], hi, hz], orig.map((c) => piece(c, lo, hi, 0, 0, {}, e * (i + 1))));
      sb.bendOf = name;
      bones.splice(at++, 0, sb); by[sn] = sb; names.push(sn); parent = sn;
    }
    const nb = B(name, parent, [pivot[0], y - Z, hz], orig.map((c) => piece(c, -1e9, y - Z, 0, 1, { up: false, down: true }, e * (K + 1))));
    nb.bend = names;
    bones.splice(at, 0, nb); by[name] = nb;
    return nb;
  };
  const cut = ay + 6;
  if (joints.chest) {
    // upper torso moves to a chest bone that now carries the head and arms
    const halves = by.body.cubes.map((c) => splitY(c, 18));
    by.body.cubes = halves.map((x) => x[1]);
    const ch = B("chest", "body", [0, 18, 0], halves.map((x) => x[0]));
    bones.splice(bones.indexOf(by.body) + 1, 0, ch);
    by.chest = ch;
    for (const n of ["head", "rightArm", "leftArm"]) by[n].parent = "chest";
  }
  if (joints.elbowR) split("rightArm", "rightForearm", cut, [rx + a / 2, cut, 0]);
  if (joints.elbowL) split("leftArm", "leftForearm", cut, [4 + a / 2, cut, 0]);
  if (joints.kneeR) split("rightLeg", "rightShin", 6, [-1.9, 6, 0], -1);
  if (joints.kneeL) split("leftLeg", "leftShin", 6, [1.9, 6, 0], -1);

  const jointed = (n) => !!by[n];
  const labels = { ...BASE_LABEL };
  if (jointed("rightForearm")) labels.rightArm = "ต้นแขนขวา";
  if (jointed("leftForearm")) labels.leftArm = "ต้นแขนซ้าย";
  if (jointed("rightShin")) labels.rightLeg = "ต้นขาขวา";
  if (jointed("leftShin")) labels.leftLeg = "ต้นขาซ้าย";
  if (jointed("chest")) labels.body = "ท้อง";
  // IK chains: the end point is where the hand or foot is, in absolute model coords
  const ik = [
    { id: "handR", label: "มือขวา", bones: jointed("rightForearm") ? ["rightArm", "rightForearm"] : ["rightArm"], end: [rx + a / 2, ay, 0], pole: "back" },
    { id: "handL", label: "มือซ้าย", bones: jointed("leftForearm") ? ["leftArm", "leftForearm"] : ["leftArm"], end: [4 + a / 2, ay, 0], pole: "back" },
    { id: "footR", label: "เท้าขวา", bones: jointed("rightShin") ? ["rightLeg", "rightShin"] : ["rightLeg"], end: [-1.9, 0, 0], pole: "front" },
    { id: "footL", label: "เท้าซ้าย", bones: jointed("leftShin") ? ["leftLeg", "leftShin"] : ["leftLeg"], end: [1.9, 0, 0], pole: "front" },
  ];
  return { kind: "base", texW: 64, texH: 64, scale: PLAYER_SCALE, bones, labels, ik, slim };
}

// Rig description for an actor's stored rig settings: the body (vanilla or imported) plus any added parts.
export function rigDef(rig) {
  let def;
  if (rig && rig.kind === "custom" && rig.geo) {
    const g = rig.geo;
    def = { kind: "custom", texW: g.texW || 64, texH: g.texH || 64, scale: g.scale || ENTITY_SCALE, bones: g.bones, labels: {}, ik: autoIK(g.bones), name: g.name };
  } else def = baseRig(rig && rig.base === "alex" ? "alex" : "steve", (rig && rig.joints) || {}, { bend: true });
  def.baseTexH = def.texH;
  const parts = (rig && rig.parts) || [];
  if (!parts.length && !(rig && rig.extH)) return def;
  const names = new Set(def.bones.map((b) => b.name));
  const added = [];
  for (const p of parts) {
    if (names.has(p.name)) continue;
    names.add(p.name);
    added.push({ name: p.name, parent: p.parent, pivot: p.pivot, rot: p.rot, part: p.id, kind: p.kind,
      cubes: p.cubes.map((c) => ({ o: c.o, s: c.s, inf: c.inf || 0, uv: c.uv })) });
  }
  for (const b of added) if (!b.parent || !names.has(b.parent)) b.parent = def.bones[0].name;
  const labels = { ...def.labels };
  for (const p of parts) labels[p.name] = p.label || p.name;
  return { ...def, bones: [...def.bones, ...added], labels, texH: def.texH + (rig.extH || 0) };
}

export const boneLabel = (def, name) => (def && def.labels && def.labels[name]) || name;

// Imported models: guess limb chains from common bone names so IK works on Blockbench rigs too.
function autoIK(bones) {
  const by = Object.fromEntries(bones.map((b) => [b.name.toLowerCase(), b]));
  const kids = (n) => bones.filter((b) => b.parent && b.parent.toLowerCase() === n.toLowerCase());
  const lowest = (b) => {
    let y = Infinity, x = b.pivot[0], z = b.pivot[2];
    for (const c of b.cubes) if (c.o[1] < y) { y = c.o[1]; x = c.o[0] + c.s[0] / 2; z = c.o[2] + c.s[2] / 2; }
    return y === Infinity ? null : [x, y, z];
  };
  const out = [];
  for (const [id, label, names, pole] of [["handR", "มือขวา", ["rightarm", "right_arm", "armr", "arm_r"], "back"], ["handL", "มือซ้าย", ["leftarm", "left_arm", "arml", "arm_l"], "back"],
    ["footR", "เท้าขวา", ["rightleg", "right_leg", "legr", "leg_r"], "front"], ["footL", "เท้าซ้าย", ["leftleg", "left_leg", "legl", "leg_l"], "front"]]) {
    const up = names.map((n) => by[n]).find(Boolean);
    if (!up) continue;
    const low = kids(up.name).find((k) => k.cubes.length);
    const endBone = low || up;
    const end = lowest(endBone);
    if (end) out.push({ id, label, bones: low ? [up.name, low.name] : [up.name], end, pole });
  }
  return out;
}

// Size of the stored model, for warnings.
export function rigStats(def) {
  let cubes = 0;
  for (const b of def.bones) cubes += b.cubes.length;
  return { bones: def.bones.length, cubes };
}
