import type { Raster } from "./volume";

export function encodeGuide(guide: Raster): string {
  const canvas = document.createElement("canvas");
  canvas.width = guide.width;
  canvas.height = guide.height;
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(guide.width, guide.height);
  pixels.data.set(guide.data);
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL("image/png").split(",")[1];
}

export async function decodeSheet(input: File | string): Promise<Raster> {
  const max = 8 * 1024 * 1024;
  const invalid = new Error("Use a single PNG with four columns and two rows, up to 2048 px per side and 8 MB.");
  if (typeof input === "string" ? input.length > 4 * Math.ceil(max / 3) : input.size > max) throw invalid;
  const blob = typeof input === "string"
    ? new Blob([Uint8Array.from(atob(input), c => c.charCodeAt(0))], {type:"image/png"}) : input;
  const header = new DataView(await blob.slice(0, 24).arrayBuffer());
  if (header.byteLength < 24 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(12) !== 0x49484452) throw invalid;
  const w = header.getUint32(16), h = header.getUint32(20);
  if (w < 32 || h < 32 || w > 2048 || h > 2048) throw invalid;
  const bitmap = await createImageBitmap(blob).catch(() => { throw invalid; });
  try {
    if (bitmap.width !== w || bitmap.height !== h) throw invalid;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, 0, 0);
    return { width:w, height:h, data:ctx.getImageData(0, 0, w, h).data };
  } finally {
    bitmap.close();
  }
}
