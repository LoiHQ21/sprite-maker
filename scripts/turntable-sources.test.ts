import { describe, expect, test } from "bun:test";
import { grids, guessGrid, sheetCells, cellBounds, checkSilhouette, directionalSets, distributeViews, emptySlots, hasDistinctAxes, loadSources, mirrorMissing, singleImage, viewPrompt } from "../src/lib/turntable/sources";
import type { Asset } from "../src/lib/types";

describe("turntable source assignment", () => {
  test("maps four cells to cardinals and eight to consecutive angles", () => {
    const views = Array.from({ length: 8 }, (_, cell) => ({ assetId: "strip", columns: 8, rows: 1, cell }));
    expect(distributeViews(views)).toEqual(views);
    const cardinal = distributeViews(views.slice(0, 4));
    expect(cardinal.map(slot => slot?.cell ?? null)).toEqual([0, null, 1, null, 2, null, 3, null]);
    expect(hasDistinctAxes(cardinal)).toBe(true);
    expect(() => distributeViews(views.slice(1))).toThrow(/four or eight/);
  });

  test("requires independent drawings on two non-opposite axes", () => {
    const slots = emptySlots();
    slots[0] = singleImage("front");
    slots[4] = singleImage("back");
    expect(hasDistinctAxes(slots)).toBe(false);
    slots[4] = null;
    slots[2] = { ...singleImage("front"), mirror: true };
    expect(hasDistinctAxes(slots)).toBe(false);
    slots[2] = singleImage("right");
    expect(hasDistinctAxes(slots)).toBe(true);
  });

  test("mirrors only absent lateral views and preserves the originals", () => {
    const slots = emptySlots();
    slots[0] = singleImage("front");
    slots[1] = singleImage("front-right");
    slots[2] = singleImage("right");
    slots[6] = singleImage("left");
    slots[5] = { ...singleImage("back-right"), mirror: true };
    const result = mirrorMissing(slots);
    expect(result[7]).toEqual({ ...slots[1], mirror: true });
    expect(result[3]).toEqual({ ...slots[5], mirror: false });
    expect(result[6]).toEqual(slots[6]);
    expect(result[4]).toBeNull();
    expect(slots[7]).toBeNull();
    expect(mirrorMissing(result)).toEqual(result);
  });

  test("matches direction suffixes within a folder and pose", () => {
    const asset = (name: string, folder = "characters") =>
      ({ id: name, name, relativePath: `assets/${folder}/${name}.png` }) as Asset;
    const sets = directionalSets([
      asset("Bee_red_S_02"), asset("bee_red_front-right_02"), asset("Bee_red_right_02"),
      asset("Bee_red_W_01"), asset("Bee_red_N_02", "creatures"), asset("Bee_red_Sunset_02"),
    ]);
    expect(sets).toHaveLength(1);
    expect(sets[0].slots.map(slot => slot?.assetId ?? null)).toEqual([
      "Bee_red_S_02", "bee_red_front-right_02", "Bee_red_right_02", null, null, null, null, null,
    ]);
  });

  test("groups bare direction names by their folder on Windows", () => {
    const assets = ["front", "left", "north-east", "back_right", "south-west"].map(name =>
      ({ id: name, name, relativePath: `assets\\characters\\Bee\\${name}.png` }) as Asset);
    const [set] = directionalSets(assets);
    expect(set.name).toBe("Bee");
    expect(set.slots[0]?.assetId).toBe("front");
    expect(set.slots[3]?.assetId).toBe("north-east");
    expect(set.slots[6]?.assetId).toBe("left");
    expect(set.slots[7]?.assetId).toBe("south-west");
  });

  test("slices a rectangular sheet in row-major order and rejects ambiguous cells", () => {
    const cell = { assetId: "sheet", columns: 4, rows: 2, cell: 6 };
    expect(cellBounds(128, 96, cell)).toEqual({ x: 64, y: 48, width: 32, height: 48 });
    expect(() => cellBounds(129, 96, cell)).toThrow(/equal cells/);
    expect(() => cellBounds(128, 96, { ...cell, cell: 8 })).toThrow();
    expect(() => cellBounds(128, 96, { ...cell, rows: 0 })).toThrow();
  });

  test("validates foreground and empty space using the renderer's alpha threshold", () => {
    const rgba = (a: number, b: number) => new Uint8ClampedArray([0, 0, 0, a, 255, 255, 255, b]);
    expect(() => checkSilhouette(rgba(0, 63))).toThrow(/empty/);
    expect(() => checkSilhouette(rgba(64, 255))).toThrow(/transparent background/);
    expect(() => checkSilhouette(rgba(63, 64))).not.toThrow();
  });

  test("names the missing source direction before trying to draw it", async () => {
    const slots = emptySlots();
    slots[5] = singleImage("gone");
    await expect(loadSources(slots, [])).rejects.toThrow("NW view is missing");
  });
});

test("turnaround prompt keeps the same angle order for the sheet and strip", () => {
  for (const columns of [4, 8] as const) {
    const prompt = viewPrompt("a courier", "pixel art", columns);
    expect(prompt.startsWith("/sprite ")).toBeTrue();
    expect(prompt).toContain(columns === 4 ? "256x128" : "512x64");
    expect(prompt).toContain("a courier");
    expect(prompt).toContain("pixel art");
    expect([...prompt.matchAll(/\(([NSEW]+)\)/g)].map(match => match[1])).toEqual(["S","SE","E","NE","N","NW","W","SW"]);
  }
});

test("reopens eight-way exports at the same pose in every row", () => {
  const image = { name: "turn-scout-walk-ff11abcd", width: 768, height: 512 } as Asset;
  expect(grids[guessGrid(image)]).toEqual([12, 8]);
  expect(sheetCells("id", 12, 8, 5).map(cell => cell.cell)).toEqual([5, 17, 29, 41, 53, 65, 77, 89]);
  expect(grids[guessGrid({ ...image, width: 1024 })]).toEqual([16, 8]);
  expect(grids[guessGrid({ ...image, width: 1024, name: "character" })]).toEqual([4, 2]);
  expect(guessGrid({ ...image, width: 64, height: 64 })).toBe(-1);
  expect(grids[guessGrid({ ...image, width: 2048, height: 64 })]).toEqual([32, 1]);
});

test("native batch stems preserve facing and pose even after a repeated render", () => {
  const files = ["abcde123", "abcde456"].flatMap(id => ["s", "se", "e", "ne", "n", "nw", "w", "sw"].map(face => {
    const name = `turn-pip-walk-${id}-${face}_01`;
    return { id: name, name, relativePath: "assets/characters/" + name + ".png" } as Asset;
  }));
  const sets = directionalSets(files);
  expect(sets).toHaveLength(2);
  expect(sets[1].slots.map(slot => slot?.assetId)).toEqual(files.slice(8).map(file => file.id));
});
