import type { Volume } from "./volume";
import type { Outfit } from "./preview";

// Each bit is a category in the front mask. Tints are optional and never alter
// the image or the mask. All samples of a palette entry get the same dye.
export type Clothing = { hidden: number; dyes: string[] };
export const cleanClothing = (): Clothing => ({ hidden: 0, dyes: [] });

export function shadeClothing(model: Volume, pixels: Uint8ClampedArray, from: Int8Array,
  samples: Int32Array, clothing: Clothing | undefined, outfit: Outfit) {
  const byIndex = new Map(model.views.map(view => [view.index, view.fabric]));
  const dyes = clothing?.dyes.map(hex => hex && /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : null);
  for (let i = 0; i < from.length; ++i) {
    if (from[i] < 0) continue;
    const fabric = byIndex.get(from[i]);
    const src = samples[i];
    const id = fabric?.labels[src] ?? 0;
    const dst = 4 * i;
    const hidden = !!((clothing?.hidden ?? 0) & (1 << id));
    if (outfit === "Gear" && (!id || hidden)) {
      pixels.fill(0, dst, dst + 4);
    } else if (fabric && id && (outfit === "Body" || hidden)) {
      for (let c = 0; c < 3; c++) pixels[dst + c] = fabric.lining[4 * src + c];
    } else if (id && dyes?.[id] != null) {
      const dye = dyes[id]!;
      const value = Math.max(pixels[dst], pixels[dst + 1], pixels[dst + 2]);
      for (let c = 0; c < 3; c++) pixels[dst + c] = ((dye >> (16 - c * 8)) & 255) * value / 255;
    }
  }
}
