import { expect, test } from "bun:test";
import type { Asset } from "../src/lib/types";
import { sheetPreview } from "../src/lib/sheet-preview";

const assets = [{ id: "a", width: 16, height: 10 }, { id: "b", width: 96, height: 48 }] as Asset[];
const frames = [{ assetId: "a", offsetX: -1, offsetY: 2 }, { assetId: "b" }, { assetId: "a" }];
const grid = { layout: "grid", frameWidth: 32, frameHeight: 32, columns: 2, padding: 3, spacing: 2, scale: 2, alignment: "bottom_center" } as const;

test("sheet previews match native grid packing with scaling, alignment and offsets", () => {
  const preview = sheetPreview(frames, assets, grid);
  expect(preview.width).toBe(72);
  expect(preview.height).toBe(72);
  expect(preview.cells?.map(c => [c.left, c.top, c.w, c.h])).toEqual([[10, 27, 16, 10], [37, 19, 32, 16], [11, 59, 16, 10]]);
  expect(sheetPreview(frames, assets, { ...grid, layout: "horizontal" }).rows).toBe(1);
  expect(sheetPreview(frames, assets, { ...grid, layout: "vertical" }).cols).toBe(1);
  expect(sheetPreview(frames, assets, { ...grid, columns: 8 }).cols).toBe(3);
});

test("unavailable and invalid sheets surface an actionable message", () => {
  expect(sheetPreview(frames, [], grid).error).toContain("frame 1");
  expect(sheetPreview([], assets, grid).error).toContain("Add frames");
  expect(sheetPreview(frames, assets, { ...grid, frameWidth: 4096, scale: 8 }).error).toContain("32,768");
  expect(sheetPreview(frames, assets, { ...grid, padding: NaN }).error).toContain("padding");
});
