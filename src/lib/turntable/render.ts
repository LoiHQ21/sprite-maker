import { paintStride } from "./stride";
import type { Clothing } from "./fabric";
import { camera, inks, project, sample, type Point, type Volume } from "./volume";
import { pose, segmentAt, skin, type Fit, type Motion } from "./pose";

export const passes = ["Color", "Sources", "Depth", "Normals", "Parts"] as const;
export type Pass = typeof passes[number];
export type Frame = { yaw: number; tilt: number; phase: number; motion: Motion; fit: Fit; clothing?: Clothing };
const colors = inks.map(hex => [1,3,5].map(i => parseInt(hex.slice(i, i + 2), 16)));

export function voxelPoint(index: number, size: number): Point {
  const half = (size - 1) / 2;
  return { x: index % size - half, y: Math.floor(index / size) % size - half, z: Math.floor(index / (size * size)) - half };
}

// The projected hull is usually a few pixels wider or narrower than the
// registered art, especially at a swinging hand or foot. Fit depth and tracking
// to the visible drawing. Extend the closest projected sample into uncovered
// pixels, including details that do not touch the rest of the silhouette.
function fitSurface(surface: Int32Array, depth: Float32Array, from: Int8Array, size: number) {
  let missing = 0;
  for (let i = 0; i < from.length; i++) if (from[i] >= 0 && surface[i] < 0) missing++;
  if (missing) {
    const queue = new Uint32Array(surface.length);
    let head = 0, tail = 0;
    for (let i = 0; i < surface.length; i++) if (surface[i] >= 0) queue[tail++] = i;
    const extend = (p: number, q: number) => {
      if (surface[q] >= 0) return;
      surface[q] = surface[p];
      depth[q] = depth[p];
      if (from[q] >= 0) missing--;
      queue[tail++] = q;
    };
    while (head < tail && missing) {
      const p = queue[head++];
      if (p % size) extend(p,p-1);
      if (p % size < size-1) extend(p,p+1);
      if (p >= size) extend(p,p-size);
      if (p + size < surface.length) extend(p,p+size);
    }
  }
  for (let i = 0; i < surface.length; i++) if (from[i] < 0) {
    surface[i] = -1;
    depth[i] = -Infinity;
  }
}

// Reproject the nearest visible surface into the drawings. Prefer the camera
// facing us, but penalize samples that lay behind another limb in that view.
export function render(model: Volume, frame: Frame, pass: Pass = "Color", part = 0) {
  const { size, views, voxels } = model;
  const rig = pose(model, frame.fit, frame.motion, frame.phase);
  const cam = camera(frame.yaw, frame.tilt);
  const pixels = new Uint8ClampedArray(size * size * 4);
  const depth = new Float32Array(size * size).fill(-Infinity);
  const surface = new Int32Array(size * size).fill(-1);
  const from = new Int8Array(size * size).fill(-1);
  const samples = new Int32Array(size * size).fill(-1);
  const costs = views.map(v => 1 - (v.cam.c * cam.c + v.cam.s * cam.s));
  const match = frame.tilt === model.tilt ? views.find((_, i) => costs[i] < 1e-10) : undefined;
  const still = frame.motion === "Still" ? match : undefined;
  const planes = !frame.tilt && (still || frame.motion === "Walk" || frame.motion === "Run" || frame.motion === "Idle")
    ? match?.fabric?.planes : undefined;
  // Width of the projected voxel along each screen axis. Axis-aligned
  // drawings remain sharp while 45° views need a wider footprint.
  const span = Math.abs(cam.c) + Math.abs(cam.s);
  const dx = (span - 1) / 2 + .04;
  const dy = (Math.abs(cam.ct) + span * Math.abs(cam.st) - 1) / 2 + .08;
  const coverage = new Float32Array(size * size).fill(-Infinity);
  for (const p of voxels) {
    const point = voxelPoint(p, size);
    const segment = segmentAt(rig, point.x, point.y);
    const { x, y, z } = project(skin(point, rig, segment), cam, size);
    // Project a unit voxel with a small overlap to avoid cracks at oblique angles.
    const u = Math.floor(x), v = Math.floor(y);
    const left = Math.max(0, u - (x - u < dx ? 1 : 0));
    const right = Math.min(size - 1, u + (x - u > 1 - dx ? 1 : 0));
    const top = Math.max(0, v - (y - v < dy ? 1 : 0));
    const bottom = Math.min(size - 1, v + (y - v > 1 - dy ? 1 : 0));
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const dst = row * size + col;
        const priority = z - ((col + .5 - x) ** 2 + (row + .5 - y) ** 2) * 1.4;
        if (coverage[dst] >= priority) continue;
        coverage[dst] = priority;
        depth[dst] = z;
        surface[dst] = p;
      }
    }
  }

  // Seal one-pixel cracks in bent limbs from opposed samples at similar
  // depths. Leave gaps between separate objects and transparent borders.
  if (frame.motion !== "Still") {
    for (let i = size + 1; i < surface.length - size - 1; i++) {
      if (surface[i] >= 0 || i % size === 0 || i % size === size - 1) continue;
      for (const step of [1, size]) {
        const a = i - step, b = i + step;
        if (surface[a] < 0 || surface[b] < 0 || Math.abs(depth[a] - depth[b]) > size * .14) continue;
        const near = depth[a] > depth[b] ? a : b;
        surface[i] = surface[near];
        depth[i] = depth[near];
        break;
      }
    }
  }

  // Resolve visible samples and body part ownership once, before choosing a
  // diagnostic pass or isolating a part. Exported layers then align exactly
  // even at overlaps, including garments that move across the torso.
  const owners = new Uint8Array(surface.length);
  if (planes || still) {
    if (planes) paintStride(planes, views[0], size, cam, rig, frame.motion, pixels, from, samples, owners,
      match?.fabric?.ownPlanes ? match : undefined);
    if (still) {
      pixels.set(still.pixels);
      samples.set(still.samples);
      for (let i = 0; i < from.length; i++) from[i] = samples[i] < 0 ? -1 : still.index;
    }
    fitSurface(surface, depth, from, size);
  } else {
    for (let dst = 0; dst < surface.length; dst++) {
      if (surface[dst] < 0) continue;
      const { x, y, z } = voxelPoint(surface[dst], size);
      let score = Infinity;
      const i = dst * 4;
      for (let n = 0; n < views.length; n++) {
        if (costs[n] >= score) continue;
        const view = views[n];
        const src = sample(view, x, y, z, size);
        if (src < 0) continue;
        const { c, s, ct, st } = view.cam;
        const behind = view.depth[src] - ((z * c - x * s) * ct - y * st);
        const cost = costs[n] + Math.max(0, behind - .65) * .24;
        if (cost >= score) continue;
        score = cost;
        from[dst] = view.index;
        samples[dst] = src;
        if (pass === "Color") {
          const offset = src * 4;
          for (let j = 0; j < 4; j++) pixels[i + j] = view.pixels[offset + j];
        }
      }
    }
  }

  for (let dst = 0; dst < surface.length; dst++) {
    if (from[dst] < 0) continue;
    if ((part || pass === "Parts") && !owners[dst]) {
      const { x, y } = voxelPoint(surface[dst], size);
      owners[dst] = rig.segments[segmentAt(rig, x, y)].part;
    }
    if (part && owners[dst] !== part) {
      pixels.fill(0, dst * 4, dst * 4 + 4);
      surface[dst] = samples[dst] = from[dst] = -1;
      continue;
    }
    if (pass === "Color") continue;
    const i = dst * 4;
    pixels[i + 3] = 255;
    if (pass === "Sources") pixels.set(colors[from[dst]], i);
    if (pass === "Parts") pixels.set(colors[owners[dst]], i);
    if (pass === "Depth") pixels.fill(128 + depth[dst] * 255 / size, i, i + 3);
    if (pass === "Normals") {
      const neighbor = (offset: number) => Number.isFinite(depth[dst + offset]) ? depth[dst + offset] : depth[dst];
      const nx = (dst % size ? neighbor(-1) : depth[dst]) - (dst % size === size-1 ? depth[dst] : neighbor(1));
      const ny = neighbor(size) - neighbor(-size);
      const scale = 127 / Math.hypot(nx, ny, 2);
      pixels[i] = 128 + nx * scale;
      pixels[i + 1] = 128 + ny * scale;
      pixels[i + 2] = 128 + 2 * scale;
    }
  }
  return { pixels, surface, from, samples, rig, cam };
}
