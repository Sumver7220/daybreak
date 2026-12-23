// 產生 Daybreak 圖示（public/icon-192.png、icon-512.png）。純 Node，不裝套件。
// PNG 的其餘部分（chunk 結構、CRC32）自己寫，約 40 行。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = process.argv[2] ?? 'public';

/* ── PNG 編碼 ── */

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;    // bit depth
  ihdr[9] = 6;    // RGBA
  // 10-12 都是 0：壓縮、濾波、非交錯

  // 每條掃描線前面要加一個濾波器位元組，這裡一律用 0（不濾波）
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const src = y * size * 4;
    const dst = y * (size * 4 + 1);
    raw[dst] = 0;
    rgba.copy(raw, dst + 1, src, src + size * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ── 圖形：白底圓角方塊，地平線上升起半個紫色太陽 ── */

const BG = [0xFF, 0xFF, 0xFF];
const SUN = [0x8E, 0x5C, 0xF7];     // 跟介面的 --purple 同色
const LINE = [0x1D, 0x1D, 0x1F];

function roundRectDist(x, y, cx, cy, halfW, halfH, r) {
  const dx = Math.max(Math.abs(x - cx) - (halfW - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (halfH - r), 0);
  return Math.hypot(dx, dy) - r;
}

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  const S = 4;
  const c = size / 2;
  const inset = size * 0.055;
  const half = size / 2 - inset;
  const radius = half * 0.45;

  const horizon = c + size * 0.1;           // 地平線高度
  const sunR = size * 0.22;
  const lineH = size * 0.05;
  const lineW = size * 0.56;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0, sun = 0, line = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const X = x + (sx + 0.5) / S, Y = y + (sy + 0.5) / S;
          if (roundRectDist(X, Y, c, c, half, half, radius) > 0) continue;
          bg++;
          if (roundRectDist(X, Y, c, horizon, lineW / 2, lineH / 2, lineH / 2) <= 0) line++;
          else if (Y < horizon - lineH * 0.9 && Math.hypot(X - c, Y - horizon) <= sunR) sun++;
        }
      }
      if (bg === 0) continue;
      const t = S * S, ls = line / bg, ss = sun / bg;
      const mix = (i) => Math.round(BG[i] * (1 - ls - ss) + LINE[i] * ls + SUN[i] * ss);
      const o = (y * size + x) * 4;
      px[o] = mix(0); px[o + 1] = mix(1); px[o + 2] = mix(2); px[o + 3] = Math.round(bg / t * 255);
    }
  }
  return px;
}
/* ── 輸出 web app 圖示（Chrome 安裝成 app 時用） ── */

fs.mkdirSync(OUT, { recursive: true });
for (const size of [192, 512]) {
  fs.writeFileSync(path.join(OUT, `icon-${size}.png`), encodePNG(size, render(size)));
}
console.log(`圖示已產生：${OUT}/icon-192.png、icon-512.png`);
