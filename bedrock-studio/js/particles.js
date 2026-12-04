// Particle effects: one editable model -> in-app preview (same physics) and a Bedrock particle JSON + texture.
// Only components already proven in game: instant emitters, sphere/disc/point shapes, speed, lifetime,
// linear acceleration + drag, ground collision, size and colour over life, additive or blended material.
import * as THREE from "./three.module.js";

export const TEXTURES = [
  { id: "soft", label: "จุดนุ่ม" }, { id: "spark", label: "ประกายดาว" },
  { id: "smoke", label: "ควัน" }, { id: "ring", label: "วงแหวน" },
];

export const FX_PRESETS = [
  { id: "burst", label: "ระเบิดประกาย", fx: { count: 40, life: 0.5, lifeVar: 0.4, speed: 5, speedVar: 0.5, shape: "sphere", radius: 0.1, dir: "out", cone: 35,
    gravity: 6, drag: 3, size0: 0.14, size1: 0.02, color0: "#ffe08a", color1: "#ff6a2a", alpha0: 1, alpha1: 1, tex: "spark", blend: "glow", collide: false, bounce: 0.2, flat: false, off: [1.2, 1.2, 0] } },
  { id: "dust", label: "ฝุ่นพื้น", fx: { count: 26, life: 1.2, lifeVar: 0.4, speed: 2.4, speedVar: 0.5, shape: "disc", radius: 0.5, dir: "out", cone: 35,
    gravity: -0.4, drag: 2.6, size0: 0.45, size1: 1.4, color0: "#d8d0c4", color1: "#8f877c", alpha0: 0.75, alpha1: 0, tex: "smoke", blend: "smoke", collide: true, bounce: 0.1, flat: false, off: [0, 0.1, 0] } },
  { id: "ring", label: "วงแหวนพลัง", fx: { count: 1, life: 0.45, lifeVar: 0, speed: 0, speedVar: 0, shape: "point", radius: 0, dir: "out", cone: 35,
    gravity: 0, drag: 0, size0: 0.3, size1: 3.2, color0: "#7ff3ff", color1: "#3a8bff", alpha0: 1, alpha1: 0, tex: "ring", blend: "glow", collide: false, bounce: 0, flat: true, off: [0, 0.06, 0] } },
  { id: "rise", label: "ออร่าลอยขึ้น", fx: { count: 30, life: 1, lifeVar: 0.5, speed: 1.4, speedVar: 0.6, shape: "disc", radius: 0.6, dir: "up", cone: 15,
    gravity: -1, drag: 1, size0: 0.1, size1: 0, color0: "#9ffcff", color1: "#4a7dff", alpha0: 1, alpha1: 1, tex: "soft", blend: "glow", collide: false, bounce: 0, flat: false, off: [0, 0.2, 0] } },
  { id: "streak", label: "เส้นพุ่ง", fx: { count: 24, life: 0.35, lifeVar: 0.3, speed: 9, speedVar: 0.4, shape: "point", radius: 0, dir: "cone", cone: 25,
    gravity: 0, drag: 4, size0: 0.09, size1: 0.01, color0: "#ffffff", color1: "#ffd15a", alpha0: 1, alpha1: 1, tex: "soft", blend: "glow", collide: false, bounce: 0, flat: false, off: [0.8, 1.2, 0] } },
];

export const presetFx = (id) => JSON.parse(JSON.stringify((FX_PRESETS.find((p) => p.id === id) || FX_PRESETS[0]).fx));

// ------------------------------------------------------------------ textures (32x32, drawn here)
export function textureCanvas(id) {
  const S = 32, c = document.createElement("canvas");
  c.width = S; c.height = S;
  const g = c.getContext("2d"), img = g.createImageData(S, S);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const noise = [];
  for (let i = 0; i < 64; i++) noise.push(rnd());
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5 - S / 2) / (S / 2), dy = (y + 0.5 - S / 2) / (S / 2), r = Math.hypot(dx, dy);
    let a = 0;
    if (id === "soft") a = Math.pow(Math.max(0, 1 - r), 1.6);
    else if (id === "spark") {
      const rays = Math.max(0, 1 - Math.abs(dx) * 7) * Math.max(0, 1 - Math.abs(dy)) + Math.max(0, 1 - Math.abs(dy) * 7) * Math.max(0, 1 - Math.abs(dx));
      a = Math.min(1, rays * 0.85 + Math.pow(Math.max(0, 1 - r), 2.4));
    } else if (id === "smoke") {
      const ang = Math.atan2(dy, dx), n = noise[Math.floor(((ang + Math.PI) / (2 * Math.PI)) * 16) % 16] * 0.25;
      a = Math.pow(Math.max(0, 1 - r / (0.82 + n)), 1.3) * 0.9;
    } else if (id === "ring") a = Math.pow(Math.max(0, 1 - Math.abs(r - 0.78) / 0.14), 1.2);
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ------------------------------------------------------------------ Bedrock JSON
const hex = (s) => { const n = parseInt(String(s).replace("#", ""), 16) || 0; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const r3 = (v) => Math.round(v * 1000) / 1000;

export function bedrockParticle(ident, texPath, fx) {
  const T = "(v.particle_age / v.particle_lifetime)";
  const c0 = hex(fx.color0), c1 = hex(fx.color1);
  const col = [0, 1, 2].map((i) => `${r3(c0[i])} + ${r3(c1[i] - c0[i])} * ${T}`);
  col.push(`${r3(fx.alpha0)} + ${r3(fx.alpha1 - fx.alpha0)} * ${T}`);
  const size = `${r3(fx.size0)} + ${r3(fx.size1 - fx.size0)} * ${T}`;
  const comps = {
    "minecraft:emitter_rate_instant": { num_particles: Math.max(1, Math.round(fx.count)) },
    "minecraft:emitter_lifetime_once": { active_time: 0.05 },
  };
  const k = Math.tan(Math.max(1, Math.min(80, fx.cone)) * Math.PI / 180);
  const dirVec = fx.dir === "up" ? [0, 1, 0] : fx.dir === "cone" ? [`math.random(-${r3(k)}, ${r3(k)})`, 1, `math.random(-${r3(k)}, ${r3(k)})`] : "outwards";
  if (fx.shape === "sphere") comps["minecraft:emitter_shape_sphere"] = { radius: r3(Math.max(0.01, fx.radius)), direction: dirVec };
  else if (fx.shape === "disc") comps["minecraft:emitter_shape_disc"] = { plane_normal: [0, 1, 0], radius: r3(Math.max(0.01, fx.radius)), direction: dirVec };
  else comps["minecraft:emitter_shape_point"] = { direction: dirVec === "outwards" ? ["math.random(-1, 1)", "math.random(-1, 1)", "math.random(-1, 1)"] : dirVec };
  comps["minecraft:particle_initial_speed"] = fx.speed ? `${r3(fx.speed)} * (1 - ${r3(fx.speedVar / 2)} + v.particle_random_1 * ${r3(fx.speedVar)})` : 0;
  comps["minecraft:particle_lifetime_expression"] = { max_lifetime: `${r3(fx.life)} * (1 - ${r3(fx.lifeVar / 2)} + v.particle_random_2 * ${r3(fx.lifeVar)})` };
  comps["minecraft:particle_motion_dynamic"] = { linear_acceleration: [0, r3(-fx.gravity), 0], linear_drag_coefficient: r3(fx.drag) };
  if (fx.collide) comps["minecraft:particle_motion_collision"] = { enabled: true, collision_drag: 2, coefficient_of_restitution: r3(fx.bounce), collision_radius: 0.05 };
  comps["minecraft:particle_appearance_billboard"] = { size: [size, size], facing_camera_mode: fx.flat ? "emitter_transform_xz" : "rotate_xyz",
    uv: { texture_width: 32, texture_height: 32, uv: [0, 0], uv_size: [32, 32] } };
  comps["minecraft:particle_appearance_tinting"] = { color: col };
  return { format_version: "1.10.0", particle_effect: {
    description: { identifier: ident, basic_render_parameters: { material: fx.blend === "glow" ? "particles_add" : "particles_blend", texture: texPath } },
    components: comps } };
}

// ------------------------------------------------------------------ preview
const VERT = `
attribute float size; attribute vec4 tint;
varying vec4 vTint;
uniform float scale;
void main() {
  vTint = tint;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * scale / max(0.05, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map; varying vec4 vTint;
void main() {
  vec4 t = texture2D(map, gl_PointCoord);
  gl_FragColor = vec4(t.rgb * vTint.rgb, t.a * vTint.a);
  if (gl_FragColor.a < 0.01) discard;
}`;
const FLAT_FRAG = FRAG;

function rng(seed) { let s = (seed * 9301 + 49297) % 233280 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// Deterministic: the same event shows the same particles at a given time, so scrubbing works.
export function simulate(fx, seed, age) {
  const R = rng(seed), out = [];
  const n = Math.max(1, Math.min(400, Math.round(fx.count)));
  const k = Math.tan(Math.max(1, Math.min(80, fx.cone)) * Math.PI / 180);
  for (let i = 0; i < n; i++) {
    const r1 = R(), r2 = R(), a = R(), b = R(), c = R();
    const life = fx.life * (1 - fx.lifeVar / 2 + r2 * fx.lifeVar);
    if (age < 0 || age > life) continue;
    // spawn point + direction
    let p = [0, 0, 0], d;
    if (fx.shape === "sphere") {
      const th = a * 2 * Math.PI, ph = Math.acos(2 * b - 1), rr = fx.radius * Math.cbrt(c);
      d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
      p = d.map((x) => x * rr);
    } else if (fx.shape === "disc") {
      const th = a * 2 * Math.PI, rr = fx.radius * Math.sqrt(b);
      d = [Math.cos(th), 0, Math.sin(th)];
      p = [d[0] * rr, 0, d[2] * rr];
    } else {
      const th = a * 2 * Math.PI, ph = Math.acos(2 * b - 1);
      d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
    }
    if (fx.dir === "up") d = [0, 1, 0];
    else if (fx.dir === "cone") { d = [(a * 2 - 1) * k, 1, (c * 2 - 1) * k]; }
    const L = Math.hypot(d[0], d[1], d[2]) || 1;
    const sp = fx.speed * (1 - fx.speedVar / 2 + r1 * fx.speedVar);
    let v = d.map((x) => (x / L) * sp);
    // integrate like the game: v' = a - drag * v, ground at y = -offset (the player's feet)
    const dt = 1 / 60, ground = -fx.off[1];
    let t = 0;
    while (t + dt <= age) {
      v = [v[0] - fx.drag * v[0] * dt, v[1] + (-fx.gravity - fx.drag * v[1]) * dt, v[2] - fx.drag * v[2] * dt];
      p = [p[0] + v[0] * dt, p[1] + v[1] * dt, p[2] + v[2] * dt];
      if (fx.collide && p[1] < ground + 0.05) {
        p[1] = ground + 0.05;
        if (v[1] < 0) v[1] = -v[1] * fx.bounce;
        v[0] *= Math.max(0, 1 - 2 * dt); v[2] *= Math.max(0, 1 - 2 * dt);
      }
      t += dt;
    }
    const u = age / life;
    const c0 = hex(fx.color0), c1 = hex(fx.color1);
    out.push({ p, size: fx.size0 + (fx.size1 - fx.size0) * u,
      col: [c0[0] + (c1[0] - c0[0]) * u, c0[1] + (c1[1] - c0[1]) * u, c0[2] + (c1[2] - c0[2]) * u, fx.alpha0 + (fx.alpha1 - fx.alpha0) * u] });
  }
  return out;
}

// One Points object per texture/blend pair, refilled every frame.
export class ParticlePreview {
  constructor(scene) {
    this.scene = scene;
    this.layers = new Map();
    this.flat = new THREE.Group();
    scene.add(this.flat);
    this.flatPool = [];
    this.texCache = new Map();
  }
  tex(id) {
    if (!this.texCache.has(id)) {
      const t = new THREE.CanvasTexture(textureCanvas(id));
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
      this.texCache.set(id, t);
    }
    return this.texCache.get(id);
  }
  layer(texId, blend) {
    const key = `${texId}|${blend}`;
    if (!this.layers.has(key)) {
      const g = new THREE.BufferGeometry();
      const m = new THREE.ShaderMaterial({
        uniforms: { map: { value: this.tex(texId) }, scale: { value: 600 } },
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
        blending: blend === "glow" ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const pts = new THREE.Points(g, m);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.layers.set(key, pts);
    }
    return this.layers.get(key);
  }
  // items: [{ fx, seed, age, origin:[x,y,z] }]
  update(items, viewportHeight, fovDeg) {
    const buckets = new Map();
    let flatUsed = 0;
    for (const it of items) {
      const parts = simulate(it.fx, it.seed, it.age);
      if (it.fx.flat) {
        for (const q of parts) {
          let m = this.flatPool[flatUsed];
          if (!m) {
            m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
            m.rotation.x = -Math.PI / 2; this.flat.add(m); this.flatPool.push(m);
          }
          m.material.map = this.tex(it.fx.tex);
          m.material.blending = it.fx.blend === "glow" ? THREE.AdditiveBlending : THREE.NormalBlending;
          m.material.color.setRGB(q.col[0], q.col[1], q.col[2]); m.material.opacity = Math.max(0, q.col[3]);
          m.material.needsUpdate = true;
          m.position.set(it.origin[0] + q.p[0], it.origin[1] + q.p[1], it.origin[2] + q.p[2]);
          m.scale.setScalar(Math.max(0.001, q.size)); m.visible = true;
          flatUsed++;
        }
        continue;
      }
      const key = `${it.fx.tex}|${it.fx.blend}`;
      if (!buckets.has(key)) buckets.set(key, []);
      const b = buckets.get(key);
      for (const q of parts) b.push([it.origin[0] + q.p[0], it.origin[1] + q.p[1], it.origin[2] + q.p[2], Math.max(0, q.size), ...q.col]);
    }
    for (let i = flatUsed; i < this.flatPool.length; i++) this.flatPool[i].visible = false;
    // world size -> pixels: size(blocks) * H / (2 tan(fov/2)) / depth
    const scale = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
    for (const [key, pts] of this.layers) { pts.visible = false; pts.material.uniforms.scale.value = scale; }
    for (const [key, arr] of buckets) {
      const [texId, blend] = key.split("|");
      const pts = this.layer(texId, blend);
      const pos = new Float32Array(arr.length * 3), size = new Float32Array(arr.length), tint = new Float32Array(arr.length * 4);
      arr.forEach((a, i) => { pos.set(a.slice(0, 3), i * 3); size[i] = a[3]; tint.set(a.slice(4, 8), i * 4); });
      const g = pts.geometry;
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("size", new THREE.BufferAttribute(size, 1));
      g.setAttribute("tint", new THREE.BufferAttribute(tint, 4));
      g.computeBoundingSphere();
      pts.visible = arr.length > 0;
    }
  }
}
export { FLAT_FRAG };
