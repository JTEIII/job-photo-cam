import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function png(size, paint) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = paint(x, y, size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function paint(x, y, size) {
  const nx = x / size;
  const ny = y / size;
  const bg = [18, 42, 66, 255];
  const amber = [232, 156, 48, 255];
  const white = [245, 247, 250, 255];
  const lens = [18, 42, 66, 255];

  const inRoundRect = (x0, y0, x1, y1, r) => {
    if (nx < x0 || nx > x1 || ny < y0 || ny > y1) return false;
    const cx = nx < x0 + r ? x0 + r : nx > x1 - r ? x1 - r : nx;
    const cy = ny < y0 + r ? y0 + r : ny > y1 - r ? y1 - r : ny;
    const dx = nx - cx;
    const dy = ny - cy;
    return dx * dx + dy * dy <= r * r || (nx >= x0 + r && nx <= x1 - r) || (ny >= y0 + r && ny <= y1 - r);
  };

  if (inRoundRect(0.18, 0.32, 0.82, 0.78, 0.08)) {
    const dx = nx - 0.5;
    const dy = ny - 0.56;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.13) return d < 0.07 ? amber : lens;
    if (inRoundRect(0.38, 0.24, 0.62, 0.36, 0.04)) return white;
    return white;
  }
  if (inRoundRect(0.38, 0.24, 0.62, 0.36, 0.04)) return white;
  return bg;
}

mkdirSync(join(root, "public/icons"), { recursive: true });
for (const size of [180, 192, 512]) {
  const buf = png(size, paint);
  if (size === 180) writeFileSync(join(root, "public/apple-touch-icon.png"), buf);
  else writeFileSync(join(root, `public/icons/icon-${size}.png`), buf);
}
console.log("Wrote PWA icons");
