// Default skin (an original design, not a Mojang skin) and loading the user's own 64x64 / 64x32 PNG.

function boxFaces(u, v, w, h, d) {
  return { up: [u + d, v, w, d], down: [u + d + w, v, w, d], right: [u, v + d, d, h], front: [u + d, v + d, w, h],
    left: [u + d + w, v + d, d, h], back: [u + 2 * d + w, v + d, w, h] };
}

export function defaultSkin(slim = false) {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  const fill = (r, col) => { g.fillStyle = col; g.fillRect(r[0], r[1], r[2], r[3]); };
  const SK = "#d9a98a", SK2 = "#c4937a", HAIR = slim ? "#5a2f2a" : "#2b2420", SUIT = "#272c36", SUIT2 = "#20242c", TRIM = slim ? "#ff8a9e" : "#3fd3c2", PANTS = "#1c2027", BOOT = "#121418";
  const aw = slim ? 3 : 4;
  // head
  const H = boxFaces(0, 0, 8, 8, 8);
  for (const k of Object.keys(H)) fill(H[k], SK);
  fill(H.up, HAIR); fill(H.back, HAIR);
  for (const k of ["right", "left"]) { fill([H[k][0], H[k][1], 8, 3], HAIR); fill([H[k][0] + (k === "right" ? 0 : 5), H[k][1] + 3, 3, 2], HAIR); }
  const F = H.front;
  fill([F[0], F[1], 8, 2], HAIR); fill([F[0], F[1] + 2, 1, 1], HAIR); fill([F[0] + 7, F[1] + 2, 1, 1], HAIR);
  fill([F[0] + 1, F[1] + 4, 2, 1], "#f4f6f8"); fill([F[0] + 5, F[1] + 4, 2, 1], "#f4f6f8");
  fill([F[0] + 2, F[1] + 4, 1, 1], "#1f6f8b"); fill([F[0] + 5, F[1] + 4, 1, 1], "#1f6f8b");
  fill([F[0] + 3, F[1] + 6, 2, 1], SK2);
  if (slim) { for (const k of ["right", "left"]) fill([H[k][0], H[k][1], 8, 7], HAIR); fill([F[0], F[1] + 2, 1, 5], HAIR); fill([F[0] + 7, F[1] + 2, 1, 5], HAIR); }
  // body
  const B = boxFaces(16, 16, 8, 12, 4);
  for (const k of Object.keys(B)) fill(B[k], SUIT);
  fill([B.front[0] + 3, B.front[1], 2, 12], TRIM); fill([B.front[0], B.front[1] + 11, 8, 1], SUIT2);
  fill([B.back[0], B.back[1] + 11, 8, 1], SUIT2);
  // arms (right at 40,16 ; left at 32,48)
  for (const [u, v] of [[40, 16], [32, 48]]) {
    const A = boxFaces(u, v, aw, 12, 4);
    for (const k of Object.keys(A)) fill(A[k], SUIT);
    for (const k of ["front", "back", "right", "left"]) { fill([A[k][0], A[k][1] + 8, A[k][2], 1], TRIM); fill([A[k][0], A[k][1] + 9, A[k][2], 3], SK); }
    fill(A.down, SK);
  }
  // legs (right at 0,16 ; left at 16,48)
  for (const [u, v] of [[0, 16], [16, 48]]) {
    const L = boxFaces(u, v, 4, 12, 4);
    for (const k of Object.keys(L)) fill(L[k], PANTS);
    for (const k of ["front", "back", "right", "left"]) fill([L[k][0], L[k][1] + 9, L[k][2], 3], BOOT);
    fill(L.down, BOOT);
  }
  return c;
}

// Legacy 64x32 skins have no left arm/leg: copy the right ones across (mirrored, as the game does).
function upgradeLegacy(img) {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0);
  const mirrorBox = (su, sv, du, dv, w, h, d) => {
    const src = boxFaces(su, sv, w, h, d), dst = boxFaces(du, dv, w, h, d);
    const pairs = [["up", "up"], ["down", "down"], ["right", "left"], ["front", "front"], ["left", "right"], ["back", "back"]];
    for (const [a, b] of pairs) {
      const [sx, sy, sw, sh] = src[a], [dx, dy] = dst[b];
      g.save(); g.translate(dx + sw, dy); g.scale(-1, 1);
      g.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      g.restore();
    }
  };
  mirrorBox(0, 16, 16, 48, 4, 12, 4);
  mirrorBox(40, 16, 32, 48, 4, 12, 4);
  return c;
}

// Any texture: skins of 64x64, 64x32 (upgraded) or HD (128 ... 1024+), or a model's own texture of any size.
export function loadTexture(dataUrl, { skin = true } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (skin && img.width === 64 && img.height === 32) { resolve(upgradeLegacy(img)); return; }
      if (img.width > 4096 || img.height > 4096) { reject(new Error(`ภาพใหญ่เกิน 4096 (ไฟล์นี้ ${img.width}x${img.height})`)); return; }
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      c.getContext("2d").drawImage(img, 0, 0); resolve(c);
    };
    img.onerror = () => reject(new Error("เปิดไฟล์ภาพไม่ได้"));
    img.src = dataUrl;
  });
}

// Neutral grey checker for an imported model that came without a texture.
export function placeholderTexture(w = 64, h = 64) {
  const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h);
  const g = c.getContext("2d");
  const k = Math.max(2, Math.round(c.width / 32));
  g.fillStyle = "#a7aebb"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#8b93a3";
  for (let y = 0; y < c.height; y += k) for (let x = ((y / k) % 2) * k; x < c.width; x += 2 * k) g.fillRect(x, y, k, k);
  return c;
}

export function loadSkinDataURL(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.width === 64 && img.height === 64) {
        const c = document.createElement("canvas"); c.width = 64; c.height = 64;
        c.getContext("2d").drawImage(img, 0, 0); resolve(c);
      } else if (img.width === 64 && img.height === 32) resolve(upgradeLegacy(img));
      else reject(new Error(`สกินต้องเป็นขนาด 64x64 (ไฟล์นี้ ${img.width}x${img.height})`));
    };
    img.onerror = () => reject(new Error("เปิดไฟล์ภาพไม่ได้"));
    img.src = dataUrl;
  });
}
