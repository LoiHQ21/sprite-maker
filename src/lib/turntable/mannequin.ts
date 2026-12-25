// Original workshop mannequin. Its eight flat drawings go through exactly
// the same reconstruction path as imported artwork.
import { camera, directions, project, type Raster } from "./volume";

export const standardBody = { head: 100, shoulders: 100, legs: 100, suit: "#fba442" };
export type Body = typeof standardBody;

export function mannequin(body: Body): Raster[] {
  const size = 80;
  const suit = [1, 3, 5].map(i => parseInt(body.suit.slice(i, i + 2), 16));
  const dye = (amount: number) => suit.map(c => Math.round(c * amount)).join(",");
  const palette = [
    "27,26,46", "51,51,77", "83,88,117", "134,148,170",
    "175,187,201", "229,233,223", "255,250,226", dye(.54), dye(.78), dye(1),
    "255,218,133", "20,35,55", "28,60,74", "58,224,208", "181,255,229", "248,91,71"
  ].map(rgb => rgb.split(",").map(Number));
  const points: { x: number; y: number; z: number; ink: number }[] = [];
  function box(cx: number, cy: number, cz: number, w: number, h: number, d: number,
    ink: number, radius = 1, lit = true) {
    for (let y = -h; y <= h; y++) for (let z = -d; z <= d; z++) for (let x = -w; x <= w; x++) {
      const edge = Math.hypot(Math.max(0, Math.abs(x) - w + radius),
        Math.max(0, Math.abs(y) - h + radius), Math.max(0, Math.abs(z) - d + radius));
      if (edge > radius + .1 || (edge < radius - 1 && radius > 1)) continue;
      const light = lit ? (y <= -h + 1 ? 1 : y >= h - 1 || x >= w - 1 || z <= -d + 1 ? -1 : 0) : 0;
      points.push({ x: cx + x, y: cy + y, z: cz + z, ink: ink + light });
    }
  }
  const w = Math.round(13 * body.head / 100), arm = Math.round(12 * body.shoulders / 100);
  const foot = 10 + Math.round(13 * body.legs / 100);
  box(0, 4, -7, 8, 7, 4, 2, 2); // battery pack
  box(0, 3, -11, 5, 4, 1, 1, 1);
  for (const y of [1, 4]) box(0, y, -13, 3, 0, 0, 13, 0, false);
  box(0, 10, 0, 7, 3, 5, 2, 2);
  box(0, 4, 0, arm - 4, 6, 6, 9, 3);
  box(0, 3, 6, 4, 3, 1, 1);
  box(0, 3, 8, 2, 1, 0, 13, 0, false);
  box(0, -2, 0, arm - 3, 2, 7, 2, 2);
  for (const sign of [-1, 1]) {
    box(sign * arm, 6, 0, 3, 6, 4, 2, 2);
    box(sign * arm, 3, 0, 4, 4, 5, 5, 3);
    box(sign * arm, 11, 1, 3, 3, 4, 9, 2);
    box(sign * arm, 14, 2, 3, 2, 3, 1);
    box(sign * 5, Math.round((foot + 11) / 2), 0, 3, Math.ceil((foot - 10) / 2), 3, 2, 2);
    box(sign * 5, foot - 3, 0, 3, 3, 4, 5, 2);
    box(sign * 5, foot, 2, 4, 3, 6, 9, 2);
    box(sign * 5, foot + 2, 2, 4, 1, 6, 1);
  }
  box(0, -13, 0, w, 10, 10, 5, 5);
  box(0, -13, 7, w - 1, 7, 5, 1, 4);
  box(0, -13, 10, w - 2, 6, 3, 11, 3, false);
  box(0, -11, 13, w - 5, 2, 0, 12, 0, false);
  for (const sign of [-1, 1]) {
    const eye = sign * Math.round(w * .36);
    box(eye, -13, 14, 1, 3, 0, 13, 0, false);
    box(eye, -15, 15, 1, 1, 0, 14, 0, false);
    box(sign * w, -13, 0, 2, 5, 5, 2, 2);
    box(sign * (w + 2), -13, 0, 2, 4, 4, 9, 2);
    box(sign * (w + 4), -13, 0, 0, 2, 2, 8, 1, false);
    box(sign * 5, -13, -10, 1, 2, 0, 3, 0, false);
  }
  box(0, -24, -2, 3, 1, 3, 2);
  box(0, -27, -2, 1, 3, 1, 2);
  box(0, -31, -2, 3, 3, 3, 15, 3, false);
  box(-1, -32, 1, 1, 1, 0, 6, 0, false);

  return directions.map((_, i) => {
    const data = new Uint8ClampedArray(size * size * 4);
    const depth = new Float32Array(size * size).fill(-Infinity);
    const cam = camera(i * 45, 0);
    for (const point of points) {
      const { x, y, z } = project(point, cam, size);
      const p = Math.round(y) * size + Math.round(x);
      if (depth[p] > z) continue;
      depth[p] = z;
      data.set(palette[point.ink], 4 * p);
      data[p * 4 + 3] = 255;
    }
    for (let p = size; p < depth.length - size; p++) {
      if (Number.isFinite(depth[p])) continue;
      if ([-1, 1, -size, size].some(d => Number.isFinite(depth[p + d]))) {
        data.set(palette[0], p * 4);
        data[p * 4 + 3] = 255;
      }
    }
    return { data, width: size, height: size };
  });
}
