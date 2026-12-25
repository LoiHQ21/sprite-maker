import { describe, expect, test } from "bun:test";
import { encodeFrame, planClips } from "../src/lib/turntable/clips";
import { mannequin, standardBody } from "../src/lib/turntable/mannequin";
import { fitSkeleton, motions, pose, segmentAt, skin } from "../src/lib/turntable/pose";
import { render, voxelPoint, type Frame } from "../src/lib/turntable/render";
import { directions, project, reconstruct, sizes, snap, type Sources } from "../src/lib/turntable/volume";

const sources = mannequin(standardBody);
const model = reconstruct(sources, 48, 0);
const fit = fitSkeleton(model);
const still: Frame = { fit, phase: 0, yaw: 0, tilt: 0, motion: "Still" };
const walk: Frame = { ...still, yaw: 21, tilt: 9, phase: .25, motion: "Walk" };
const opaque = (pixels: Uint8ClampedArray) => pixels.filter((v, i) => i % 4 === 3 && v > 0).length;

describe("reconstructing the visible shell", () => {
  test("rejects opposite views alone, empty cells and invalid dimensions", () => {
    const sparse: Sources = sources.map((image, i) => i % 4 === 0 ? image : null);
    expect(() => reconstruct(sparse, 48, 0)).toThrow("different axes");
    sparse[2] = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
    expect(() => reconstruct(sparse, 48, 0)).toThrow("no visible pixels");
    expect(() => reconstruct(sources, 4000, 0)).toThrow("dimensions");
    expect(() => reconstruct(sources, 64, NaN)).toThrow("tilt");
  });

  test("two projections carve a solid with an indexable shell at each supported resolution", () => {
    const pair = sources.map((image, i) => i === 0 || i === 2 ? image : null);
    for (const size of sizes) {
      const solid = reconstruct(pair, size, 0);
      expect(solid.count).toBeGreaterThan(solid.voxels.length);
      expect(solid.voxels.length).toBeGreaterThan(size);
      expect(solid.count).toBeLessThan(size ** 3);
      for (const view of solid.views) {
        expect(view.depth.some(Number.isFinite)).toBe(true);
      }
    }
  });

  test("aligned stills preserve the registered drawing and the exact source ID", () => {
    for (const view of model.views) {
      const { pixels, from } = render(model, { ...still, yaw: view.index * 45 });
      expect(pixels).toEqual(view.pixels.slice());
      expect(from.every((v, i) => v === (pixels[4 * i + 3] ? view.index : -1))).toBe(true);
    }
  });

  test("a new angle projects geometry, samples source colors and tracks a surface landmark", () => {
    const result = render(model, walk);
    const palette = new Set(model.views.flatMap(view => Array.from(new Uint32Array(view.pixels.buffer))));
    expect(new Uint32Array(result.pixels.buffer).every(c => palette.has(c))).toBe(true);
    expect(new Set(result.from).size).toBeGreaterThan(2);
    expect(opaque(result.pixels)).toBeGreaterThan(100);
    for (const view of model.views) expect(result.pixels).not.toEqual(view.pixels);
    const index = result.surface.findIndex(i => i >= 0);
    const p = voxelPoint(result.surface[index], model.size);
    const point = project(skin(p, result.rig, segmentAt(result.rig, p.x, p.y)), result.cam, model.size);
    expect(Math.abs(point.x - index % model.size - .5)).toBeLessThan(2);
    expect(Math.abs(point.y - Math.floor(index / model.size) - .5)).toBeLessThan(2);
  });

  test("depth, normals, parts and provenance share the same silhouette", () => {
    const color = render(model, walk);
    for (const pass of ["Sources", "Normals", "Parts", "Depth"] as const) {
      const { pixels, surface } = render(model, walk, pass);
      expect(surface).toEqual(color.surface);
      expect(opaque(pixels)).toBe(opaque(color.pixels));
      expect(pixels).not.toEqual(color.pixels);
      if (pass === "Depth") expect(pixels.every((c, i) => i % 4 >= 2 || c === pixels[i + 1])).toBe(true);
    }
    const head = render(model, walk, "Color", 1);
    expect(opaque(head.pixels)).toBeGreaterThan(20);
    expect(opaque(head.pixels)).toBeLessThan(opaque(color.pixels));
  });
});

describe("posing and rendering clips", () => {
  test("biped fits have ordered joints and loop back without a discontinuity", () => {
    expect(fit.neck).toBeLessThan(fit.hips);
    for (const motion of motions) {
      const start = pose(model, fit, motion, 0), end = pose(model, fit, motion, 1);
      for (const [i, segment] of start.segments.entries()) {
        expect(segment.pitch).toBeCloseTo(end.segments[i].pitch);
        expect(segment.roll).toBeCloseTo(end.segments[i].roll);
        expect(segment.offset.y).toBeCloseTo(end.segments[i].offset.y);
      }
    }
    expect(render(model, walk).pixels).not.toEqual(render(model, { ...walk, phase: .75 }).pixels);
    expect(render(model, walk).pixels).toEqual(render(model, walk).pixels);
  });

  test("8-way rows follow the studio order with a common cycle", () => {
    const rows = planClips(walk, "8-way", 32, 12);
    expect(rows.map(row => row.suffix)).toEqual(directions);
    rows.forEach((row, i) => {
      expect(row.frames.length).toBe(12);
      expect(row.frames.every((frame, j) => frame.yaw === i * 45 && frame.phase === j / 12)).toBe(true);
    });
    expect(planClips(still, "8-way", 8, 12).every(row => row.frames.length === 1)).toBe(true);
  });

  test("turns freeze the chosen pose and never duplicate the endpoint", () => {
    const turn = planClips(walk, "Turn", 64, 12)[0].frames;
    expect(new Set(turn.map(f => f.yaw)).size).toBe(64);
    expect(turn.every(f => f.phase === walk.phase && f.yaw < 360)).toBe(true);
    const motion = planClips(walk, "Motion", 32, 6)[0].frames;
    expect(motion.map(f => f.yaw)).toEqual(Array(6).fill(walk.yaw));
    expect(snap(-2, 8)).toBe(0);
    expect(snap(44.9, 8)).toBe(45);
    expect(snap(-2, 0)).toBe(358);
  });

  test("base64 transfer is lossless across chunks at the maximum resolution", () => {
    const data = new Uint8ClampedArray(128 * 128 * 4).map((_, i) => i % 256);
    expect(Uint8ClampedArray.from(atob(encodeFrame(data)).split(""), c => c.charCodeAt(0))).toEqual(data);
  });
});
