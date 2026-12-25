import type { AnimationFrame, Asset, FrameAlignment, SpriteSheetLayout } from "./types";

type SheetOptions = {
  frameWidth: number; frameHeight: number; columns: number; layout: SpriteSheetLayout;
  padding: number; spacing: number; alignment: FrameAlignment; scale: number;
};

// Match layout_dimensions, fit_image, frame_offset and checked_sheet_edge in
// jobs/spritesheet.rs. Use unscaled coordinates for the SVG viewBox.
export function sheetPreview(frames: AnimationFrame[], assets: Asset[], options: SheetOptions) {
  const { frameWidth, frameHeight, padding, spacing, layout, alignment, scale } = options;
  if (!frames.length) return { error: "Add frames in Animate to preview this sheet." };
  const valid = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (![frameWidth, frameHeight].every(n => valid(n, 1, 4096)))
    return { error: "Set the cell width and height to 1–4096 whole pixels." };
  if (![padding, spacing].every(n => valid(n, 0, 128)))
    return { error: "Set padding and spacing to 0–128 whole pixels." };
  if (layout === "grid" && !valid(options.columns, 1, 64))
    return { error: "Set the column count to a whole number from 1 to 64." };
  const cols = layout === "vertical" ? 1 : layout === "horizontal" ? frames.length : Math.min(options.columns, frames.length);
  const rows = Math.ceil(frames.length / cols);
  const edge = (count: number, cell: number) => count * cell + (count - 1) * spacing + padding * 2;
  const width = edge(cols, frameWidth), height = edge(rows, frameHeight);
  if (Math.max(width, height) * scale > 32768)
    return { error: "The sheet exceeds 32,768 px. Reduce the scale or change the layout." };
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  const cells = [];
  for (const [i, frame] of frames.entries()) {
    const asset = byId.get(frame.assetId);
    if (!asset) return { error: "Missing artwork for frame " + (i + 1) + ". Check its source in Animate." };
    const ratio = Math.min(1, frameWidth / asset.width, frameHeight / asset.height);
    const w = Math.max(1, Math.floor(asset.width * ratio)), h = Math.max(1, Math.floor(asset.height * ratio));
    const x = padding + (i % cols) * (frameWidth + spacing);
    const y = padding + Math.floor(i / cols) * (frameHeight + spacing);
    const dx = alignment === "top_left" ? 0 : Math.floor((frameWidth - w) / 2);
    const dy = alignment === "top_left" ? 0 : alignment === "center" ? Math.floor((frameHeight - h) / 2) : frameHeight - h;
    cells.push({ asset, x, y, w, h, left: x + dx + (frame.offsetX ?? 0), top: y + dy + (frame.offsetY ?? 0) });
  }
  return { cells, cols, rows, width, height, error: null };
}
