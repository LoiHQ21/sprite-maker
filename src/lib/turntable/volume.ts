import type { Fit } from "./pose";
import { detectGrid } from "./pixel-grid";

// x points right, y down, z toward the front drawing. Positive yaw turns S to E.
export const directions = ["S", "SE", "E", "NE", "N", "NW", "W", "SW"];
export const inks = ["#ff826d", "#ffb457", "#e7da67", "#89d669", "#40d7bd", "#63b7fa", "#a391ff", "#ef83cd"];
export const sizes = [32, 48, 64, 96, 128];
export type Fabric = {
  labels: Uint8Array; lining: Uint8ClampedArray; planes?: Int32Array[]; fit?: Fit;
  ownPlanes?: boolean; aiView?: boolean;
};
export type Raster = { width: number; height: number; data: Uint8ClampedArray; fabric?: Fabric };
export type Sources = (Raster | null)[];
export const radians = Math.PI / 180;
export const wrap = (angle: number) => ((angle % 360) + 360) % 360;
export const snap = (angle: number, stops: number) =>
  wrap(stops ? Math.round(angle * stops / 360) * 360 / stops : angle);

export function camera(yaw: number, tilt: number) {
  return { c: Math.cos(yaw * radians), s: Math.sin(yaw * radians),
    ct: Math.cos(tilt * radians), st: Math.sin(tilt * radians) };
}

export type Camera = ReturnType<typeof camera>;
export type Point = { x: number; y: number; z: number };
export function project({ x, y, z }: Point, cam: Camera, size: number) {
  const depth = z * cam.c - x * cam.s;
  return {
    x: x * cam.c + z * cam.s + size / 2,
    y: y * cam.ct + depth * cam.st + size / 2,
    z: depth * cam.ct - y * cam.st,
  };
}

export function bounds(image: Raster) {
  const { width, height, data } = image;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[4 * (y * width + x) + 3] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw new Error("A view has no visible pixels. Check its cell and transparency.");
  return { left, top, w: right - left + 1, h: bottom - top + 1 };
}

export type View = {
  index: number; fabric?: Fabric; pixels: Uint8ClampedArray; cam: Camera;
  depth: Float32Array; samples: Int32Array;
};

// Keep the width of profiles. Register each drawing by its height and center, then
// leave the same margin in all views for the feet and the airborne poses.
function register(sources: Sources, size: number, tilt: number): View[] {
  const boxes = sources.map(image => image && bounds(image));
  const ratio = Math.max(1, ...boxes.map(b => b ? b.w / b.h : 0));
  // Don't inflate native pixel clusters to a fractional multiple on a bigger canvas.
  // Generated drawings already share a common registration, including asymmetries.
  const native = sources.map((image, i) => !image || image.fabric ? Infinity
    : Math.round(boxes[i]!.h / Math.max(1, detectGrid(image))));
  const height = Math.min(Math.round(size * .72 / ratio), ...native);
  if (height < 4) throw new Error("Views are too wide. Check the number of sheet columns.");
  const views: View[] = [];
  sources.forEach((image, index) => {
    const b = boxes[index];
    if (!image || !b) return;
    const aligned = image.fabric && image.width === size && image.height === size;
    const h = aligned ? size : height;
    const w = aligned ? size : Math.max(1, Math.round(h * b.w / b.h));
    const pixels = new Uint8ClampedArray(size * size * 4);
    const samples = new Int32Array(size * size).fill(-1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const src = aligned ? (y * size + x) * 4 : 4 * ((b.top + Math.floor((y + .5) * b.h / h)) * image.width
          + b.left + Math.floor((x + .5) * b.w / w));
        if (image.data[src + 3] < 128) continue;
        const dst = (y + Math.floor((size - h) / 2)) * size + x + Math.floor((size - w) / 2);
        pixels.set(image.data.subarray(src, src + 4), dst * 4);
        pixels[dst * 4 + 3] = 255;
        samples[dst] = dst;
      }
    }
    if (!samples.some(i => i >= 0)) throw new Error(`View ${directions[index]} lost all detail. Increase resolution.`);
    views.push({ index, fabric: aligned ? image.fabric : undefined, pixels, samples, depth: new Float32Array(size * size).fill(-Infinity), cam: camera(index * 45, tilt) });
  });
  if (new Set(views.map(v => v.index % 4)).size < 2)
    throw new Error("Choose at least two views from different axes, such as front and right.");
  return views;
}

export type Volume = {
  size: number; tilt: number; views: View[]; voxels: Uint32Array; count: number;
  top: number; bottom: number; halfWidth: Float32Array;
};

// Reprojection lookup shared by carving, occlusion testing and texture selection.
export function sample(view: View, x: number, y: number, z: number, size: number) {
  const { c, s, ct, st } = view.cam;
  const u = Math.floor(x * c + z * s + size / 2);
  const v = Math.floor(y * ct + (z * c - x * s) * st + size / 2);
  return u < 0 || v < 0 || u >= size || v >= size ? -1 : view.samples[v * size + u];
}

// An orthographic visual hull. Strict intersection can lose details when opposite
// drawings disagree. Allow one dissenting silhouette out of six or more.
export function reconstruct(sources: Sources, size: number, tilt: number): Volume {
  if (!sizes.includes(size) || sources.length !== 8 || !Number.isFinite(tilt) || Math.abs(tilt) > 45)
    throw new Error("Invalid turntable dimensions or source tilt.");
  const views = register(sources, size, tilt);
  const half = (size - 1) / 2;
  const plane = size * size;
  const occupied = new Uint8Array(plane * size);
  const halfWidth = new Float32Array(size);
  const tolerance = views.length >= 6 ? 1 : 0;
  let count = 0, top = size, bottom = -1;
  for (let j = 0; j < size; j++) {
    const y = j - half;
    for (let k = 0; k < size; k++) {
      const z = k - half;
      for (let i = 0; i < size; i++) {
        const x = i - half;
        let misses = 0;
        for (const view of views) {
          if (sample(view, x, y, z, size) < 0 && ++misses > tolerance) break;
        }
        if (misses > tolerance) continue;
        occupied[k * plane + j * size + i] = 1;
        count++;
        top = Math.min(top, j);
        bottom = Math.max(bottom, j);
        halfWidth[j] = Math.max(halfWidth[j], Math.abs(x));
      }
    }
  }
  if (!count) throw new Error("The silhouettes don't overlap. Check the view order, pose and drawing tilt.");

  // Render only the shell. Keep each view's frontmost depth so hidden surfaces
  // don't steal colors from the foreground when the figure turns.
  const shell: number[] = [];
  for (let p = 0; p < occupied.length; p++) {
    if (!occupied[p]) continue;
    const i = p % size, j = Math.floor(p / size) % size, k = Math.floor(p / plane);
    if (i && i < size - 1 && j && j < size - 1 && k && k < size - 1 &&
      occupied[p - 1] && occupied[p + 1] && occupied[p - size] && occupied[p + size] &&
      occupied[p - plane] && occupied[p + plane]) continue;
    shell.push(p);
    const x = i - half, y = j - half, z = k - half;
    for (const v of views) {
      const slot = sample(v, x, y, z, size);
      if (slot < 0) continue;
      const { c, s, ct, st } = v.cam;
      v.depth[slot] = Math.max(v.depth[slot], (z * c - x * s) * ct - y * st);
    }
  }
  // The single-image skeleton is registered to the original drawing.
  // A narrow crest or outstretched hand can be absent from the carved hull.
  const front = views[0];
  if (front.fabric?.fit) {
    top = size;
    bottom = -1;
    halfWidth.fill(0);
    for (let p = 0; p < plane; p++) {
      if (front.samples[p] < 0) continue;
      const y = Math.floor(p / size);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      halfWidth[y] = Math.max(halfWidth[y], Math.abs(p % size - half));
    }
  }
  return { size, tilt, views, count, voxels: Uint32Array.from(shell), top: top - half, bottom: bottom - half, halfWidth };
}
