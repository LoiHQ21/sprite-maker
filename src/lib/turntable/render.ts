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
  // Width of the projected voxel along each screen axis. Axis-aligned
  // drawings remain sharp while 45° views need a wider footprint.
  const span = Math.abs(cam.c) + Math.abs(cam.s);
  const dx = (span - 1) / 2 + .04;
  const dy = (Math.abs(cam.ct) + span * Math.abs(cam.st) - 1) / 2 + .08;
  const coverage = new Float32Array(size * size).fill(-Infinity);
  for (const p of voxels) {
    const point = voxelPoint(p, size);
    const segment = segmentAt(rig, point.x, point.y);
    if (part && rig.segments[segment].part !== part) continue;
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
  if (frame.motion !== "Still" && !part) {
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
    if (pass === "Color") continue;
    pixels[i + 3] = 255;
    if (pass === "Sources") pixels.set(colors[from[dst]], i);
    if (pass === "Parts") pixels.set(colors[rig.segments[segmentAt(rig, x, y)].part], i);
    if (pass === "Depth") pixels.fill(128 + depth[dst] * 255 / size, i, i + 3);
    if (pass === "Normals") {
      const neighbor = (offset: number) => Number.isFinite(depth[dst + offset]) ? depth[dst + offset] : depth[dst];
      const nx = neighbor(-1) - neighbor(1), ny = neighbor(size) - neighbor(-size);
      const scale = 127 / Math.hypot(nx, ny, 2);
      pixels[i] = 128 + nx * scale;
      pixels[i + 1] = 128 + ny * scale;
      pixels[i + 2] = 128 + 2 * scale;
    }
  }
  // Preserve the artist's drawing at an exact source angle in the rest pose.
  // The fitted surface remains available for point tracking.
  if (frame.motion === "Still" && frame.tilt === model.tilt && !part && (pass === "Color" || pass === "Sources")) {
    const match = views.find((_, i) => costs[i] < 1e-10);
    if (match) {
      pixels.set(match.pixels);
      samples.set(match.samples);
      for (let i = 0; i < from.length; i++) {
        from[i] = match.samples[i] < 0 ? -1 : match.index;
        if (from[i] >= 0 && pass === "Sources") pixels.set(colors[match.index], i * 4);
      }
    }
  }
  if ((pass === "Color" || pass === "Sources") && !part && !frame.tilt && !model.tilt &&
      (frame.motion === "Walk" || frame.motion === "Run" || frame.motion === "Idle")) {
    const match = views.find((_, i) => costs[i] < 1e-10);
    const planes = match?.fabric?.planes;
    const custom = match?.fabric?.ownPlanes ? match : undefined;
    if (planes && (pass === "Color" || custom)) {
      paintStride(planes, views[0], size, cam, rig, pixels, from, samples, custom);
      if (pass === "Sources") {
        for (let p = 0; p < from.length; ++p) if (from[p] >= 0) pixels.set(colors[from[p]], p * 4);
      }
    }
  }
  return { pixels, surface, from, samples, rig, cam };
}
