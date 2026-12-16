// Bake the same equirectangular terrain for the atlas and globe at build time.
// No height maps, network tiles or noise generation on the player's device.
import { crc32, deflateSync } from 'node:zlib';
import { villages } from './landscapes.mjs';

function chunk(name, data) {
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length);
  result.write(name, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), data.length + 8);
  return result;
}

function noise(x, y) {
  const a = Math.floor(x),
    b = Math.floor(y);
  const u = x - a,
    v = y - b;
  const s = u * u * (3 - 2 * u),
    t = v * v * (3 - 2 * v);
  return (
    (1 - t) * ((1 - s) * hash(a, b) + s * hash(a + 1, b)) +
    t * ((1 - s) * hash(a, b + 1) + s * hash(a + 1, b + 1))
  );
}
function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5;
}

const palettes = [
  [95, 162, 103],
  [208, 151, 68],
  [182, 213, 222],
  [203, 131, 134],
  [202, 116, 62],
  [125, 106, 168],
];
const deep = [15, 50, 73],
  sea = [26, 91, 110],
  surf = [76, 170, 166];
const white = [213, 242, 205],
  beach = [255, 216, 138],
  cliff = [99, 77, 60];
const width = 1800,
  height = 1200;
export function bakeAtlas() {
  const heights = new Float32Array(width * height);
  const biome = new Uint8Array(heights.length);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const idx = j * width + i,
        x = i / 1.5,
        y = j / 1.5;
      const u = x + noise(x / 67, y / 62) * 70 + noise(x / 21, y / 18) * 27;
      const v = y + noise(x / 53 + 147, y / 49) * 64 + noise(x / 15, y / 14) * 19;
      let dist = Infinity;
      for (const village of villages) {
        const dx = u - village.atlas[0],
          dy = v - village.atlas[1];
        const d = dx * dx + dy * dy;
        if (d < dist) {
          dist = d;
          biome[idx] = village.biome;
        }
      }
      const shape =
        95 -
        Math.sqrt(dist) +
        29 * noise(x / 26, y / 24) +
        13 * noise(x / 10, y / 8) +
        6 * noise(x / 4, y / 4);
      const edge = Math.min(x, 1200 - x, y, 800 - y);
      heights[idx] = Math.min(shape, edge * 2 - 56 + noise(x / 17, y / 13) * 48);
    }
  }
  const pixels = Buffer.alloc(height * (width * 3 + 1));
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i,
        h = heights[k],
        out = 1 + j * (3 * width + 1) + i * 3;
      const base =
        h < -27
          ? deep
          : h < -6
            ? sea
            : h < -3
              ? surf
              : h < 0
                ? white
                : h < 3
                  ? cliff
                  : h < 9
                    ? beach
                    : palettes[biome[k]];
      const near = h < -27 ? sea : h < -6 ? surf : base;
      const mix = h < -27 ? Math.max(0, (h + 82) / 55) : h < -6 ? (h + 27) / 21 : 0;
      const relief =
        (heights[k + 1] ?? h) +
        (heights[k + width] ?? h) -
        (heights[k - 1] ?? h) -
        (heights[k - width] ?? h);
      let shade = hash(i, j) * 6 + noise(i / 50, j / 41) * 8;
      if (h > 9)
        shade +=
          6 +
          Math.max(-26, Math.min(27, relief * 1.45)) +
          noise(i / 17, j / 15) * 15 +
          Math.sin(h * 0.23) * 4;
      if (h < -12 && (i % 150 === 0 || j % 150 === 0)) shade += 12;
      if (Math.abs(h + 16) < 1) shade += 18;
      for (let c = 0; c < 3; c++)
        pixels[out + c] = Math.max(0, Math.min(255, base[c] * (1 - mix) + near[c] * mix + shade));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
