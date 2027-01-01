// Akusma, A Cortina: gera os ícones PNG sem dependências (só Node).
// Corre no `npm install` (postinstall), incluindo na CI, para o logo
// novo não depender de PNG versionados. Equivalente ao gerar-logo.py.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const AMBER = [245, 181, 68], WHITE = [255, 255, 255], BLACK = [10, 10, 12];

function crc32(buf) {
  let table = crc32.t;
  if (!table) {
    table = crc32.t = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++)
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Centro horizontal de cada dobra à altura y (coordenadas 0-100),
// curvas quadráticas iguais às do gerar-logo.py.
const FOLDS = [[16, 24, 16], [32, 40, 32], [84, 76, 84], [68, 60, 68]];
function foldX([a, b, c], y) {
  const t = Math.min(1, Math.max(0, (y - 8) / 84));
  return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
}

function render(size) {
  const SS = 3, S = size * SS;
  const acc = new Float32Array(size * size * 4);
  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      // azulejo arredondado, marca com margem de 14%
      const u = px / S * 100, v = py / S * 100;
      const r = 22.5, cx = Math.min(Math.max(u, r), 100 - r), cy = Math.min(Math.max(v, r), 100 - r);
      if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) continue;
      let col = BLACK;
      const x = (u - 14) / 0.72, y = (v - 14) / 0.72;
      if (x >= 0 && x <= 100 && y >= 0 && y <= 100) {
        if (y >= 8 && y <= 92 && FOLDS.some(f => Math.abs(x - foldX(f, y)) <= 3.25)) col = WHITE;
        // play âmbar na fresta: triângulo (44,34) (63,50) (44,66)
        if (x >= 44 && x <= 63) {
          const half = 16 * (1 - (x - 44) / 19);
          if (Math.abs(y - 50) <= half) col = AMBER;
        }
      }
      const o = ((py / SS | 0) * size + (px / SS | 0)) * 4;
      acc[o] += col[0]; acc[o + 1] += col[1]; acc[o + 2] += col[2]; acc[o + 3] += 255;
    }
  }
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < acc.length; i++) rgba[i] = Math.round(acc[i] / (SS * SS));
  return png(size, rgba);
}

const root = path.join(__dirname, '..');
const jobs = [
  ['src-tauri/icons/icon.png', 1024],
  ['src-tauri/icons/32x32.png', 32],
  ['src-tauri/icons/128x128.png', 128],
  ['src-tauri/icons/128x128@2x.png', 256],
  ['src/icon-192.png', 192],
  ['src/icon-512.png', 512],
];
for (const [rel, size] of jobs) {
  const dest = path.join(root, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, render(size));
  console.log('ícone gerado:', rel, size + 'x' + size);
}
