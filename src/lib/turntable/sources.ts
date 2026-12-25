import { assetUrl } from "../api";
import type { Asset } from "../types";
import { directions, sizes, type Sources } from "./volume";

export type Slot = { assetId: string; columns: number; rows: number; cell: number; mirror?: boolean } | null;

// In turntable order, a positive rotation takes the front view toward screen right.
export const emptySlots = (): Slot[] => directions.map(() => null);
export const singleImage = (assetId: string): NonNullable<Slot> => ({ assetId, columns: 1, rows: 1, cell: 0 });

// Include the dimensions of the two Turntable export modes. Eight-way
// motion sheets have one row per facing and a shared pose in each column.
export const grids = [
  [8, 1], [4, 2], [2, 4], [1, 8], [4, 1], [2, 2], [1, 4], [3, 4],
  [16, 1], [32, 1], [64, 1], [4, 8], [6, 8], [8, 8], [10, 8], [12, 8], [16, 8],
];

export function guessGrid(asset: Asset) {
  const matches = ([x, y]: number[]) => asset.width * y === asset.height * x && asset.width % x === 0;
  // A 4×2 turnaround and a 16×8 walk share an aspect ratio. Prefer regular
  // turnarounds for art that did not come from the native sheet exporter.
  if (asset.name.startsWith("turn-") && sizes.includes(asset.height / 8)) {
    const motion = grids.findIndex(grid => grid[1] === 8 && matches(grid));
    if (motion >= 0) return motion;
  }
  return grids.findIndex(grid => grid[0] !== grid[1] && matches(grid));
}

export function sheetCells(assetId: string, columns: number, rows: number, pose: number) {
  const directional = rows === 8 && columns > 1;
  return Array.from({ length: directional ? 8 : columns * rows }, (_, i) => ({
    assetId, columns, rows, cell: directional ? i * columns + Math.min(pose, columns - 1) : i,
  }));
}

/** Four drawings map to the cardinal directions. Eight drawings include diagonals. */
export function distributeViews(views: Slot[]): Slot[] {
  if (views.length !== 4 && views.length !== 8) throw new Error("Choose four or eight views.");
  const result = emptySlots();
  views.forEach((view, index) => result[index * (8 / views.length)] = view);
  return result;
}

export function mirrorMissing(slots: Slot[]): Slot[] {
  return slots.map((slot, index) => {
    const other = slots[(8 - index) % 8];
    return slot || !other ? slot : { ...other, mirror: !other.mirror };
  });
}

export function hasDistinctAxes(slots: Slot[]): boolean {
  return slots.some((a, i) => a && slots.some((b, j) => b && i % 4 !== j % 4 &&
    (a.assetId !== b.assetId || a.columns !== b.columns || a.rows !== b.rows || a.cell !== b.cell)));
}

const aliases = [
  ["s", "south", "front", "down"], ["se", "southeast", "frontright", "downright"],
  ["e", "east", "right"], ["ne", "northeast", "backright", "upright"],
  ["n", "north", "back", "up"], ["nw", "northwest", "backleft", "upleft"],
  ["w", "west", "left"], ["sw", "southwest", "frontleft", "downleft"],
];

/** Match a whole facing suffix, keeping different poses and frame numbers separate. */
export function directionalSets(assets: Asset[]) {
  const groups = new Map<string, { name: string; slots: Slot[] }>();
  for (const asset of assets) {
    const stem = asset.name.replace(/[-_. ]+\d+$/, "");
    const suffix = stem.match(/(?:^|[-_. ])((?:front|back|up|down)[-_ ](?:left|right)|(?:north|south)[-_ ](?:east|west)|[a-z]+)$/i);
    if (!suffix) continue;
    const facing = suffix[1].toLowerCase().replace(/[-_ ]/g, "");
    const index = aliases.findIndex(names => names.includes(facing));
    if (index < 0) continue;
    const folder = asset.relativePath.replace(/[^/\\]+$/, "");
    const base = stem.slice(0, suffix.index) || folder.split(/[/\\]/).at(-2) || "Turntable";
    const name = base + asset.name.slice(stem.length);
    const key = folder + name.toLowerCase();
    const group = groups.get(key) ?? { name, slots: emptySlots() };
    group.slots[index] ??= singleImage(asset.id);
    groups.set(key, group);
  }
  return [...groups.values()].filter(group => hasDistinctAxes(group.slots));
}

export function cellBounds(width: number, height: number, slot: NonNullable<Slot>) {
  const { columns, rows, cell } = slot;
  if (![columns, rows, cell].every(Number.isInteger) || columns < 1 || rows < 1 ||
      cell < 0 || cell >= columns * rows || width < columns || height < rows ||
      width % columns || height % rows) {
    throw new Error(`Choose a grid that divides the ${width} × ${height} image into equal cells.`);
  }
  const w = width / columns, h = height / rows;
  return { x: cell % columns * w, y: Math.floor(cell / columns) * h, width: w, height: h };
}

export function checkSilhouette(data: Uint8ClampedArray) {
  let foreground = false, background = false;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= 64) foreground = true;
    else background = true;
    if (foreground && background) return;
  }
  if (!foreground) throw new Error("This view is empty. Choose a cell containing the sprite.");
  throw new Error("This view has no transparent background. Remove the background first.");
}

async function decode(asset: Asset) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = assetUrl(asset.path);
  try {
    await image.decode();
  } catch {
    throw new Error("Could not read this sprite. Reimport it or choose another image.");
  }
  return image;
}

/** Decode each source once, even for sheet cells and mirrored pairs. */
export async function loadSources(slots: Slot[], assets: Asset[], allowOpaque = false): Promise<Sources> {
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  const images = new Map<string, Promise<HTMLImageElement>>();
  return Promise.all(slots.map(async (slot, index) => {
    if (!slot) return null;
    const asset = byId.get(slot.assetId);
    if (!asset) throw new Error(`${directions[index]} view is missing. Assign a replacement sprite.`);
    try {
      const source = images.get(asset.id) ?? decode(asset);
      images.set(asset.id, source);
      const image = await source;
      const rect = cellBounds(image.naturalWidth, image.naturalHeight, slot);
      const canvas = document.createElement("canvas");
      // Bound large reference images before allocating eight full-size RGBA buffers.
      const scale = Math.min(1, 2048 / Math.max(rect.width, rect.height));
      const width = canvas.width = Math.max(1, Math.round(rect.width * scale));
      const height = canvas.height = Math.max(1, Math.round(rect.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not open a canvas for this sprite.");
      ctx.imageSmoothingEnabled = false;
      if (slot.mirror) ctx.setTransform(-1, 0, 0, 1, width, 0);
      ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
      const { data } = ctx.getImageData(0, 0, width, height);
      if (!allowOpaque) checkSilhouette(data);
      return { width, height, data };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`${directions[index]} · ${asset.name} — ${detail}`);
    }
  }));
}

/** The /sprite route keeps the entire turnaround in one static asset. */
export function viewPrompt(subject: string, style: string, columns: 4 | 8) {
  const rows = 8 / columns;
  return [
    `/sprite Create one ${columns * 64}x${rows * 64} transparent PNG character turnaround of ${subject.trim()}.`,
    `Use ${style.trim()}.`,
    `Use ${columns} columns and ${rows === 1 ? "1 row" : "2 rows"} of equal 64-pixel square cells. Read left to right, then top to bottom.`,
    "Draw the facings in this order, starting with front (S), front-right (SE), right profile (E), back-right (NE), back (N), back-left (NW), left profile (W), front-left (SW). Right means screen right.",
    "Use the same relaxed standing pose throughout, arms slightly away from the body and feet apart. Rotate only the viewing angle. Keep an eye-level orthographic camera, identical proportions, costume, palette, scale and foot baseline.",
    "Center one full figure in each cell, with clear transparent padding on every side. Omit shadows, borders, text, guides and grid lines. Preserve the complete layout in the saved PNG.",
  ].join("\n");
}
