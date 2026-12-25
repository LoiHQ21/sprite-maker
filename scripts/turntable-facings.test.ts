import { describe, expect, test } from "bun:test";
import { synthesize } from "../src/lib/turntable/facings";
import { mannequin, standardBody } from "../src/lib/turntable/mannequin";
import { reconstruct, type Raster } from "../src/lib/turntable/volume";
import { ranger } from "./fixtures/ranger";

function pixelsOf(view: Raster, rgb: number) {
  const result: number[] = [];
  for (let p = 0; p < view.width * view.height; p++) {
    const i = p * 4;
    const color = (view.data[i] << 16) + (view.data[i + 1] << 8) + view.data[i + 2];
    if (view.data[i + 3] && color === rgb) result.push(p);
  }
  return result;
}

function bounds(view: Raster, test: (p: number) => boolean) {
  let left = Infinity, right = -Infinity;
  for (let p = 0; p < view.width * view.height; p++) {
    if (test(p) && view.data[p * 4 + 3]) {
      left = Math.min(left, p % view.width);
      right = Math.max(right, p % view.width);
    }
  }
  return { center: (left + right) / 2, width: right - left + 1 };
}

describe("one-image facings", () => {
  test("an asymmetric, non-square front stays exact, and every opaque pixel retains its original index", () => {
    const front = ranger();
    const original = front.data.slice();
    const { views, maps } = synthesize(front);
    expect(front.data).toEqual(original);
    expect(views).toHaveLength(8);
    expect(maps).toHaveLength(8);
    expect(views[0].data).toEqual(original);
    expect(new Set(views.map(v => v.data.join())).size).toBe(8);
    for (const [angle, view] of views.entries()) {
      expect([view.width, view.height]).toEqual([front.width, front.height]);
      const map = maps[angle];
      expect(map).toBeInstanceOf(Int32Array);
      expect(map.length).toBe(front.width * front.height);
      expect(map.every((p, i) => {
        const a = view.data[4 * i + 3];
        if (!a) return p === -1;
        return a === 255 && p >= 0 && original[p * 4 + 3] === 255 &&
          (angle !== 0 || p === i) &&
          [0, 1, 2].every(channel => view.data[i * 4 + channel] === original[p * 4 + channel]);
      })).toBe(true);
    }
    expect(synthesize(front).maps).toEqual(maps);
  });

  test("eyes shift toward the leading edge, hair covers the rear, and the chest clasp stays on the front", () => {
    const { views } = synthesize(ranger());
    const eyes = views.map(view => pixelsOf(view, 0x172239));
    const clasp = views.map(view => pixelsOf(view, 0xffcf28));
    const eyeCenter = (i: number) => eyes[i].reduce((sum, p) => sum + p % views[i].width, 0) / eyes[i].length;
    expect(eyeCenter(2)).toBeGreaterThan(eyeCenter(1));
    expect(eyeCenter(1)).toBeGreaterThan(eyeCenter(0));
    expect(eyeCenter(0)).toBeGreaterThan(eyeCenter(7));
    expect(eyeCenter(7)).toBeGreaterThan(eyeCenter(6));
    for (const i of [3, 4, 5]) {
      expect(eyes[i]).toHaveLength(0);
      expect(clasp[i]).toHaveLength(0);
      expect(pixelsOf(views[i], 0xa04733).length).toBeGreaterThan(pixelsOf(views[0], 0xa04733).length);
    }
    for (const i of [0, 1, 7]) expect(clasp[i].length).toBeGreaterThan(0);
  });

  test("Pip keeps a silhouette, a single visible sleeve in profile, directional toes and an unmarked back", () => {
    const pip = mannequin(standardBody)[0];
    const { views, maps } = synthesize(pip);
    const feet = views.map(view => bounds(view, p => Math.floor(p / view.width) >= 62));
    expect(feet[2].center).toBeGreaterThan(feet[0].center);
    expect(feet[6].center).toBeLessThan(feet[0].center);
    for (const i of [2, 6]) {
      expect(feet[i].width).toBeLessThan(feet[0].width);
      expect(pixelsOf(views[i], 0x3ae0d0).length).toBeGreaterThan(0);
      const sleeve = maps[i][43 * pip.width + 40];
      expect(sleeve).toBeGreaterThan(0);
      expect(i === 2 ? sleeve % 80 < 32 : sleeve % 80 > 48).toBe(true);
    }
    for (const i of [3, 4, 5]) {
      expect(pixelsOf(views[i], 0x3ae0d0)).toHaveLength(0);
      expect(pixelsOf(views[i], 0xb5ffe5)).toHaveLength(0);
    }
    const model = reconstruct(views, 64, 0);
    expect(model.views.length).toBe(8);
    expect(model.voxels.length).toBeGreaterThan(300);
  });

  test("planes retain hidden limbs in body-space order and recompose every rendered facing", () => {
    const front = ranger();
    const { planes, maps, fit } = synthesize(front);
    expect(fit.neck).toBeGreaterThan(40);
    expect(fit.neck).toBeLessThan(55);
    expect(fit.hips).toBeGreaterThan(70);
    expect(fit.hips).toBeLessThan(88);
    expect(fit.shoulders).toBeGreaterThan(35);
    expect(fit.shoulders).toBeLessThan(60);
    expect(planes).toHaveLength(8);
    for (const [angle, layers] of planes.entries()) {
      expect(layers.length).toBe(6);
      for (const layer of layers) {
        expect(layer.length).toBe(front.width * front.height);
        expect(layer.some(p => p >= 0)).toBe(true);
        expect(layer.every(p => p === -1 || front.data[p * 4 + 3] === 255)).toBe(true);
      }
      const arm = angle > 0 && angle < 4 ? 3 : 2;
      const farArm = arm === 3 ? 2 : 3;
      const composite = new Int32Array(maps[angle].length).fill(-1);
      for (const part of [farArm, farArm + 2, arm + 2, 1, arm, 0]) {
        layers[part].forEach((p, i) => { if (p >= 0) composite[i] = p; });
      }
      expect(maps[angle]).toEqual(composite);
      if (angle === 2 || angle === 6) {
        for (const limb of [arm, arm + 2]) {
          expect(layers[limb].some((p, i) => {
            const hidden = layers[farArm + limb - arm][i];
            return hidden >= 0 && p >= 0 && p !== hidden && maps[angle][i] === p;
          })).toBe(true);
        }
      }
    }
    const x = (p: number) => p % front.width;
    expect(planes[0][2].every(p => p === -1 || x(p) > 10)).toBe(true);
    expect(planes[0][3].every(p => p === -1 || x(p) < 11)).toBe(true);
    expect(planes[0][4].every(p => p === -1 || x(p) > 10)).toBe(true);
    expect(planes[0][5].every(p => p === -1 || x(p) < 11)).toBe(true);
  });

  test("rejects invalid or empty images, and thresholds partial alpha consistently", () => {
    const front = ranger();
    expect(() => synthesize({ ...front, width: 0 })).toThrow("dimensions");
    expect(() => synthesize({ ...front, height: 3 })).toThrow("dimensions");
    front.data.fill(0);
    expect(() => synthesize(front)).toThrow("visible");
    front.data.set([90, 30, 5, 63, 91, 31, 6, 64], 88);
    const { maps, views } = synthesize(front);
    for (let i = 0; i < views.length; i++) {
      expect(views[i].data[23 * 4 + 3]).toBe(255);
      expect(views[i].data[22 * 4 + 3]).toBe(0);
      expect(maps[i][23]).toBe(23);
    }
  });
});
