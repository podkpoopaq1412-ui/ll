// Colour themes for effects. Each ramp runs dark -> deep -> main -> light -> hot (the white-ish core).
// Effects are drawn in white and tinted, or baked from these ramps, so any effect takes any theme.
export const THEMES = [
  { id: "azure", label: "ฟ้าพลังงาน", c: ["#06143e", "#1f55ff", "#3fbdff", "#b8f2ff", "#ffffff"] },
  { id: "holy", label: "ทองศักดิ์สิทธิ์", c: ["#3a2000", "#c98a12", "#ffd34d", "#fff2b0", "#ffffff"] },
  { id: "fire", label: "ไฟ", c: ["#2a0700", "#c42a00", "#ff7a12", "#ffd45a", "#fff8e0"] },
  { id: "inferno", label: "ไฟนรก", c: ["#1a0000", "#7a0010", "#e0102e", "#ff6a3a", "#ffe2c8"] },
  { id: "ice", label: "น้ำแข็ง", c: ["#041a32", "#2a7fd0", "#8fd8ff", "#e2f8ff", "#ffffff"] },
  { id: "volt", label: "สายฟ้า", c: ["#120c3a", "#3a5cff", "#7fe0ff", "#f2ffa0", "#ffffff"] },
  { id: "arcane", label: "เวทม่วง", c: ["#14053a", "#6a2ad0", "#b070ff", "#eacbff", "#ffffff"] },
  { id: "void", label: "หลุมดำ", c: ["#040006", "#2a0040", "#8a10c0", "#ff4fd8", "#ffd4f4"], dark: true },
  { id: "toxic", label: "พิษ", c: ["#081604", "#3a8a10", "#9aff2a", "#e8ffb0", "#ffffff"] },
  { id: "nature", label: "ใบไม้", c: ["#041a0c", "#1f8a40", "#5ee080", "#c8ffd0", "#ffffff"] },
  { id: "blood", label: "เลือด", c: ["#160003", "#6a0010", "#d01030", "#ff7080", "#ffdade"] },
  { id: "sakura", label: "ซากุระ", c: ["#36091f", "#d04a8a", "#ff9ac8", "#ffe2f0", "#ffffff"] },
  { id: "sun", label: "ดวงอาทิตย์", c: ["#341600", "#ff9a00", "#ffe04a", "#fffbe0", "#ffffff"] },
  { id: "ocean", label: "มหาสมุทร", c: ["#021820", "#0a7a8a", "#3ae0d0", "#c2fff4", "#ffffff"] },
  { id: "cyber", label: "ไซเบอร์", c: ["#10002a", "#ff2a9a", "#2af0ff", "#c8ffff", "#ffffff"] },
  { id: "shadow", label: "เงามืด", c: ["#000000", "#120e1c", "#3e3260", "#9a88d0", "#e6dcff"], dark: true },
];
export const themeOf = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

// hex helpers
export const hex2rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgb2hex = (r, g, b) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); };
// a colour from a ramp at 0..1 (0 = dark, 1 = hot)
export function rampAt(c, t) {
  t = Math.max(0, Math.min(1, t)) * (c.length - 1);
  const i = Math.min(c.length - 2, Math.floor(t));
  return mix(c[i], c[i + 1], t - i);
}
