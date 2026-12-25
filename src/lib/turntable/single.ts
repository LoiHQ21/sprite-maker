import { registerPlanes } from "./ai-planes";
import { encodeFrame } from "./clips";
import { segmentClothes, undress } from "./clothes";
import { synthesize } from "./facings";
import { prepareSprite } from "./pixel-grid";
import { sizes, type Raster, type Sources } from "./volume";

export type Preparation = { size: number; maxColors: number; grid: number; removeBackground: boolean };
type Cut = { labels: string; source: number; kind?: "ai" | "manual" };
type Angle = { image?: string; cut?: Cut };
export type SingleSetup = Preparation & Cut & { angles?: (Angle | null)[]; notes?: string };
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
function pack(sprite: Raster, mask: Uint8Array): Cut {
  return { source: fingerprint(sprite), labels: btoa(String.fromCharCode(...mask)) };
}
export function saveCut(settings: Preparation, front: Raster, mask: Uint8Array): SingleSetup {
  const { size, grid, removeBackground, maxColors } = settings;
  return { size, grid, removeBackground, maxColors, ...pack(front, mask) };
}

function readCut(view: Raster, saved?: Cut) {
  if (saved && typeof saved.labels === "string" && saved.labels.length <= 22000 && saved.source === fingerprint(view)) {
    try {
      const mask = Uint8Array.from(atob(saved.labels), c => c.charCodeAt(0));
      if (mask.length === view.width * view.height && mask.every(id => id <= 4)) return mask;
    } catch { /* Older or damaged masks can be rebuilt from the source. */ }
  }
}
export function loadCut(front: Raster, saved?: SingleSetup) {
  return readCut(front, saved) ?? segmentClothes(front);
}

// Store only accepted pixels and labels. No provider credentials, guide images,
// or API responses are required to reopen the project or export animations.
export function changeAngle(saved: SingleSetup, index: number, angle?: Angle): SingleSetup {
  const angles = saved.angles?.slice() ?? Array(8).fill(null);
  angles[index] = angle ?? null;
  return { ...saved, angles };
}

export function replaceView(saved: SingleSetup, index: number, view: Raster): SingleSetup {
  if (!index) throw new Error("The front view is locked.");
  return changeAngle(saved, index, { image: encodeFrame(view.data) });
}

export function replaceCut(saved: SingleSetup, index: number, view: Raster, mask: Uint8Array, kind: Cut["kind"]): SingleSetup {
  const cut = { ...pack(view, mask), kind };
  if (!index) return { ...saved, ...cut };
  return changeAngle(saved, index, { ...saved.angles?.[index], cut });
}

function readImage(front: Raster, encoded?: string) {
  const { width, height } = front;
  if (typeof encoded !== "string" || encoded.length !== 4 * Math.ceil(front.data.length / 3)) return;
  try {
    const data = Uint8ClampedArray.from(atob(encoded), c => c.charCodeAt(0));
    if (data.length !== front.data.length || !data.some(Boolean)) return;
    const colors = new Set(new Uint32Array(front.data.buffer, front.data.byteOffset, width * height));
    if (!new Uint32Array(data.buffer).every((pixel,i) => !pixel || (data[4*i+3] === 255 && colors.has(pixel)))) return;
    return { width, height, data };
  } catch { /* A broken cell falls back independently. */ }
}

export function startDraft(prepared: Sources, settings: Preparation, saved?: SingleSetup): SingleSetup {
  const front = prepared[0]!;
  const local = segmentClothes(front);
  if (!saved || saved.size !== front.width || !readCut(front, saved)) return saveCut(settings, front, local);
  // Legacy projects did not record which labels were hand painted.
  const kind = saved.kind ?? (saved.labels !== pack(front, local).labels ? "manual" : undefined);
  const draft = { ...saved, ...settings, kind, angles: Array<Angle | null>(8).fill(null) };
  if (Array.isArray(saved.angles)) {
    const generated = synthesize(front).views;
    for (let i = 1; i < 8; i++) {
      const entry = saved.angles[i];
      if (!entry) continue;
      const ai = !prepared[i] && readImage(front, entry.image);
      const view = prepared[i] || ai || generated[i];
      const cut = readCut(view, entry.cut) && entry.cut;
      if (ai || cut) draft.angles[i] = { image: ai ? entry.image : undefined, cut };
    }
  }
  return draft;
}

// Both the visible garment and the replacement fabric follow the exact same
// sampled point. Rebuilding a second hull for an isolated garment would leave
// gaps at moving joints and change the pose of the underlying character.
export function buildFacings(front: Raster, mask: Uint8Array, overrides: Sources = [], saved?: SingleSetup): Raster[] {
  const { views, maps, planes, fit } = synthesize(front);
  const lining = undress(front, mask);
  const angles = saved && saved.source === fingerprint(front) ? saved.angles : undefined;
  return views.map((image, angle) => {
    const entry = angle ? angles?.[angle] : undefined;
    const ai = !overrides[angle] && readImage(front, entry?.image);
    const target = (angle && overrides[angle]) || ai || image;
    const edited = readCut(target, entry?.cut);
    if (edited || target !== image) {
      const labels = edited ?? segmentClothes(target);
      const rig = (ai || edited) ? {
        planes: registerPlanes(target, maps[angle], planes[angle]), ownPlanes: true, aiView: !!ai, fit,
      } : {};
      return { ...target, fabric: { labels, lining: undress(target, labels).data, ...rig } };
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
  return buildFacings(front, loadCut(front, saved), prepared, saved);
}

export function pieces(sources: { fabric?: Raster["fabric"] }[]) {
  let present = 0;
  for (const { fabric } of sources) if (fabric)
    for (const id of fabric.labels) if (id) present |= 1 << id;
  return present;
}
