import { describe, expect, test } from "bun:test";
import { mannequin, standardBody } from "../src/lib/turntable/mannequin";
import { defaultFit, pose, transform } from "../src/lib/turntable/pose";
import { drawFrame } from "../src/lib/turntable/preview";
import { camera, project, reconstruct, type Raster } from "../src/lib/turntable/volume";
import { dress, isLayer, loadLayers, newLayer, trimGear, type LoadedLayer } from "../src/lib/turntable/wardrobe";

const size = 64;
const model = reconstruct(mannequin(standardBody), size, 0);
const still = pose(model, defaultFit, "Still", 0);
const blank = () => new Uint8ClampedArray(size * size * 4);
const red = [255, 0, 0, 255], blue = [0, 0, 255, 255];
const row = (...pixels: number[][]): Raster =>
  ({ width: pixels.length, height: 1, data: Uint8ClampedArray.from(pixels.flat()) });
const piece = (opts: Partial<LoadedLayer> = {}): LoadedLayer =>
  ({ ...newLayer("Glove"), anchor: "Left hand", scale: 1, sources: [row(red)], ...opts });
const paint = (layers: LoadedLayer[], yaw = 0, pixels = blank()) => {
  dress(pixels, layers, still, camera(yaw, 0), size, yaw);
  return pixels;
};
const occupied = (pixels: Uint8ClampedArray) => {
  const colors = [];
  for (let i = 0; i < pixels.length; i += 4)
    if (pixels[i + 3]) colors.push([...pixels.slice(i, i + 4)]);
  return colors;
};

describe("turntable wardrobe", () => {
  test("validates saved gear and guards out-of-bounds sheet cells", () => {
    const custom = newLayer("Helmet");
    custom.slots[0] = { assetId: "helm", columns: 4, rows: 2, cell: 7 };
    expect(isLayer(JSON.parse(JSON.stringify(custom)))).toBe(true);
    expect(isLayer(newLayer("Shield", undefined, "shield"))).toBe(true);
    expect(isLayer({ ...custom, id: "" })).toBe(false);
    expect(isLayer({ ...custom, slots: null })).toBe(false);
    expect(isLayer({ ...custom, scale: Infinity })).toBe(false);
    custom.slots[0].cell = 8;
    expect(isLayer(custom)).toBe(false);
    custom.slots[0].cell = -1;
    expect(isLayer(custom)).toBe(false);
  });

  test("trims transparent cell padding to center the visible piece", () => {
    const rough = { width: 7, height: 6, data: new Uint8ClampedArray(7 * 6 * 4) };
    rough.data.set([...red, ...blue], 4 * (7 * 3 + 1));
    expect(trimGear(rough)).toEqual(row(red, blue));
    expect(() => trimGear(row([0, 0, 0, 0]))).toThrow("empty");
  });

  test("rejects corrupt slots and missing assets, but ignores hidden items", async () => {
    const invalid = newLayer("Hat", []);
    await expect(loadLayers([invalid], [])).rejects.toThrow("Hat");
    const missing = newLayer("Cap");
    missing.slots[2] = { assetId: "absent", columns: 1, rows: 1, cell: 0 };
    await expect(loadLayers([missing], [])).rejects.toThrow("E view is missing");
    expect(await loadLayers([{ ...missing, visible: false }], [])).toEqual([]);
  });

  test("follows the projected wrist under rotation, tilt and motion", () => {
    const cam = camera(37, 23);
    for (const phase of [0, .25, .75]) {
      const rig = pose(model, defaultFit, "Wave", phase);
      const wrist = rig.segments[3];
      const { x, y } = project(transform(wrist.end, wrist), cam, size);
      const pixels = blank();
      dress(pixels, [piece()], rig, cam, size, 37);
      const start = 4 * (Math.floor(y) * size + Math.floor(x));
      expect([...pixels.slice(start, start + 4)]).toEqual(red);
    }
  });

  test("selects the nearest view across zero and can mirror its pixels", () => {
    const views = [row(red), null, row(blue), null, null, null, null, row(blue)];
    expect(occupied(paint([piece({ sources: views })], -10))).toEqual([red]);
    expect(occupied(paint([piece({ sources: views })], 310))).toEqual([blue]);
    expect(occupied(paint([piece({ sources: [row(red, blue)], scale: 3, mirror: true })]))).toEqual([blue, red]);
    expect(occupied(paint([piece({ x: 100 })]))).toEqual([]);
  });

  test("optional joint rotation swings both the artwork and its offset around the hand", () => {
    const rig = pose(model, defaultFit, "Strike", .5);
    const cam = camera(90, 0);
    const arm = rig.segments[7];
    const wrist = project(transform(arm.end, arm), cam, size);
    const layer = piece({ anchor: "Right hand", scale: 10, y: -10, sources: [row(red, red, red, red, red, red)] });
    expect(layer.follow).toBe(false);
    const positions = (item: LoadedLayer) => {
      const pixels = blank(), points = [];
      dress(pixels, [item], rig, cam, size, 90);
      for (let i = 0; i < size * size; i++)
        if (pixels[i * 4 + 3]) points.push({ x: i % size, y: Math.floor(i / size) });
      return points;
    };
    const upright = positions(layer), swung = positions({ ...layer, follow: true });
    expect(new Set(upright.map(point => point.y)).size).toBe(1);
    expect(new Set(swung.map(point => point.y)).size).toBeGreaterThan(3);
    expect(swung.every(point => point.x > wrist.x)).toBe(true);
    expect(paint([{ ...layer, follow: true }])).toEqual(paint([layer]));
  });

  test("respects layer order and snaps semi-transparent gear to a single solid pixel", () => {
    for (const depth of ["front", "back"] as const) {
      const upper = piece({ depth });
      const lower = piece({ depth, sources: [row(blue)] });
      expect(occupied(paint([upper, lower]))).toEqual([red]);
      expect(occupied(paint([{ ...upper, visible: false }, lower]))).toEqual([blue]);
    }
    const translucent = piece({ sources: [row([0, 0, 255, 128])] });
    expect(occupied(paint([piece({ sources: [row([255,0,255,127])] })]))).toEqual([]);
    expect(occupied(paint([piece({ depth: "back" })], 0, paint([translucent])))).toEqual([blue]);
  });

  test("auto hides a far hand but keeps the near hand visible", () => {
    const opaque = blank().fill(255);
    expect(paint([piece()], 90, opaque.slice())).toEqual(opaque);
    expect(paint([piece()], 270, opaque.slice())).not.toEqual(opaque);
    expect(paint([piece({ depth: "front" })], 90, opaque.slice())).not.toEqual(opaque);
  });

  test("built-in gear renders on its own and over the original character", async () => {
    const layers = await loadLayers([newLayer("Shield", undefined, "shield"), newLayer("Saber", undefined, "saber")], []);
    const frame = { yaw: 0, tilt: 0, fit: defaultFit, phase: .5, motion: "Strike" as const };
    const body = drawFrame(model, frame, layers, "Body").pixels;
    const gear = drawFrame(model, frame, layers, "Gear").pixels;
    const outfit = drawFrame(model, frame, layers, "Dressed").pixels;
    expect(occupied(gear).length).toBeGreaterThan(0);
    expect(occupied(gear).length).toBeLessThan(occupied(body).length);
    expect(outfit).not.toEqual(body);
    expect(outfit).not.toEqual(gear);
  });
});
