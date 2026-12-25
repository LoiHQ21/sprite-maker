import { bounds, directions, type Raster } from "./volume";

export type AiStep = "views" | "masks";
export const GUIDE_SIZE = 1024;

// Use identical integer expansion in each cell. Center visible bounds so the
// model can read a tiny 16px drawing without guessing where the next cell starts.
export function contactSheet(views: Raster[]): Raster {
  if (views.length !== 8) throw new Error("A guide needs eight directions.");
  const size = GUIDE_SIZE, width = size / 4, height = size / 2;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < data.length; i += 4) data[i] = data[i + 2] = data[i + 3] = 255;
  const boxes = views.map(bounds);
  const scale = Math.max(1, Math.floor(Math.min(
    (width - 28) / Math.max(...boxes.map(b=>b.w)), (height - 48) / Math.max(...boxes.map(b=>b.h)))));
  views.forEach((view, i) => {
    const { left, top, w, h } = boxes[i];
    const x0 = i%4 * width + Math.floor((width - scale * w) / 2);
    const y0 = (i>>2) * height + Math.floor((height - scale * h) / 2);
    for (let y = 0; y < scale*h; y++) for (let x = 0; x < scale*w; x++) {
      const p = ((top + Math.floor(y / scale)) * view.width + left + Math.floor(x / scale)) * 4;
      if (view.data[p+3]) {
        const dst = ((y0+y)*size + x0+x) * 4;
        for (let c=0;c<3;c++) data[dst+c] = view.data[p+c];
      }
    }
  });
  return { width: size, height: size, data };
}

export function reconstructionPrompt(locked:boolean[], details = "") {
  return [
    "Edit this square 4-column by 2-row sprite turnaround in place. The top-left front sprite is the identity master. All eight cells depict exactly that one character in the same standing pose.",
    "Keep the eight cell centers, original scale, proportions, clothing, facial features, hair, palette, outlines, foot height and pixel size. Use only the front sprite's colors. Keep a flat solid #ff00ff background, no grid lines, labels, shadows, gradients, lettering or extra art.",
    "The first row faces front (S), front-right (SE), right profile (E), back-right (NE). The second row faces back (N), back-left (NW), left profile (W), front-left (SW). Right means screen right. Keep this exact order. Show the whole figure with space around it.",
    "Fixed references to preserve exactly: " + directions.filter((_,i)=>!i || locked[i]).join(", ") + ".",
    "The other cells are rough geometric drafts. Reconstruct missing and occluded details there. Fix distorted hair, eyes, ears, clothing hems, hands, shoes and outlines. Make the back coherent with the front. Never put eyes, a face, or a chest badge on the back. Respect left/right asymmetry. Retain each garment when rotating. Use sharp, equally sized square pixels.",
    details.trim() ? "Character details to preserve: " + details.trim().slice(0,600) : "",
  ].filter(Boolean).join("\n");
}
