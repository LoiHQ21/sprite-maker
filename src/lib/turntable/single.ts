import { segmentClothes, undress } from "./clothes";
import { synthesize } from "./facings";
import { prepareSprite } from "./pixel-grid";
import { sizes, type Raster, type Sources } from "./volume";

export type Preparation = { size: number; maxColors: number; grid: number; removeBackground: boolean };
export type SingleSetup = Preparation & { labels: string; source: number };
export const defaultPrep: Preparation = { size: 64, maxColors: 32, grid: 0, removeBackground: true };

export function prepare(image: Raster, settings: Preparation) {
  if (!sizes.includes(settings.size)) throw new Error("Unsupported sprite size.");
  return prepareSprite(image, settings.size, {
    maxColors: settings.maxColors, removeBackground: settings.removeBackground, grid: settings.grid || undefined,
  });
}

// Prefer enough room for the complete original sprite plus motion margins.
export function suggestedSize(image: Raster) {
  const full = prepare(image, { ...defaultPrep, size: 128, maxColors: 0 });
  let left = 128, right = 0, top = 128, bottom = 0;
  for (let i = 0; i < full.width * full.height; i++) if (full.data[i * 4 + 3]) {
    const x = i % 128, y = Math.floor(i / 128);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const length = 1 + Math.max(right - left, bottom - top);
  return sizes.find(n => Math.round(n * .72) >= length) ?? 128;
}

// Only keep the user's edits with a matching raster. A replacement file at
// the same path can have quite different features even at the same size.
function fingerprint(sprite: Raster) {
  let h = 0;
  for (const byte of sprite.data) h = Math.imul(h, 31) + byte | 0;
  return h;
}
export function saveCut(settings: Preparation, front: Raster, mask: Uint8Array): SingleSetup {
  return { ...settings, source: fingerprint(front), labels: btoa(String.fromCharCode(...mask)) };
}
export function loadCut(front: Raster, saved?: SingleSetup) {
  if (saved && typeof saved.labels === "string" && saved.labels.length <= 22000 && saved.source === fingerprint(front)) {
    try {
      const mask = Uint8Array.from(atob(saved.labels), c => c.charCodeAt(0));
      if (mask.length === front.width * front.height && mask.every(id => id <= 4)) return mask;
    } catch { /* Older or damaged masks can be rebuilt from the source. */ }
  }
  return segmentClothes(front);
}

// Both the visible garment and the replacement fabric follow the exact same
// sampled point. Rebuilding a second hull for an isolated garment would leave
// gaps at moving joints and change the pose of the underlying character.
export function buildFacings(front: Raster, mask: Uint8Array, overrides: Sources = []): Raster[] {
  const { views, maps, planes, fit } = synthesize(front);
  const lining = undress(front, mask);
  return views.map((image, angle) => {
    const custom = angle && overrides[angle];
    if (custom) {
      const labels = segmentClothes(custom);
      return { ...custom, fabric: { labels, lining: undress(custom, labels).data } };
    }
    const labels = new Uint8Array(image.width * image.height);
    const neutral = new Uint8ClampedArray(image.data.length);
    const map = maps[angle];
    for (let i = 0; i < map.length; ++i) {
      const p = map[i];
      if (p < 0 || !image.data[4 * i + 3]) continue;
      labels[i] = mask[p];
      if (labels[i]) neutral.set(lining.data.subarray(p * 4, p * 4 + 4), i * 4);
    }
    return { ...image, fabric: { labels, lining: neutral, planes: planes[angle], fit } };
  });
}

export function restoreFacings(sources: Sources, saved: SingleSetup) {
  if (!sources[0]) throw new Error("Choose a front drawing first.");
  const prepared = sources.map((sprite, i) => sprite && prepare(sprite, i ? { ...saved, grid: 0 } : saved));
  const front = prepared[0]!;
  return buildFacings(front, loadCut(front, saved), prepared);
}

export function pieces(sources: { fabric?: Raster["fabric"] }[]) {
  let present = 0;
  for (const { fabric } of sources) if (fabric)
    for (const id of fabric.labels) if (id) present |= 1 << id;
  return present;
}
