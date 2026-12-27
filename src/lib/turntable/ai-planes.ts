import type { Raster } from "./volume";

// A custom drawing owns every visible sample. The local geometric estimate
// provides only its bone assignment and the pixels hidden beneath it.
//   -1                    empty
//   [0, count)            address in this facing
//   [count, 2 * count)    occluded address in the front drawing
export function registerPlanes(view: Raster, visible: Int32Array, planes: Int32Array[]): Int32Array[] {
  const { width, height, data } = view;
  const count = width * height;
  if (!count || data.length !== count * 4 || visible.length !== count ||
      planes.length !== 6 || planes.some(layer => layer.length !== count))
    throw new Error("Use six body planes matching the custom drawing.");

  // The composited source address identifies the visible limb at overlaps.
  // Occasionally two layers read the same outline texel. Break that tie in
  // favor of the limb with greater visible support in this facing.
  const support = planes.map(layer => {
    let pixels = 0;
    for (let p = 0; p < count; p++) if (layer[p] >= 0 && layer[p] === visible[p]) pixels++;
    return pixels;
  });
  const owner = new Int8Array(count).fill(-1), queue = new Uint32Array(count);
  let head = 0, tail = 0;
  for (let p = 0; p < count; p++) {
    if (visible[p] < 0) continue;
    for (let part = 0; part < planes.length; part++) {
      if (planes[part][p] === visible[p] && (owner[p] < 0 || support[part] > support[owner[p]]))
        owner[p] = part;
    }
    if (owner[p] >= 0) queue[tail++] = p;
  }
  if (!tail) throw new Error("The reference has no visible body parts.");

  // Flood the native grid from all visible parts at once. New silhouettes
  // and detached details inherit the nearest bone, never its color.
  function assign(p: number, part: number) {
    if (owner[p] >= 0) return;
    owner[p] = part;
    queue[tail++] = p;
  }
  while (head < tail) {
    const p = queue[head++];
    if (p % width) assign(p-1, owner[p]);
    if (p % width < width-1) assign(p+1, owner[p]);
    if (p >= width) assign(p-width, owner[p]);
    if (p + width < count) assign(p+width, owner[p]);
  }

  // A toe beside a narrow gap can inherit the other boot's plane. If its
  // only edge-connected neighbours are on the opposite leg, keep it with
  // them so separating the feet cannot leave a floating pixel.
  const original = owner.slice();
  for (let p = 0; p < count; ++p) {
    if (original[p] < 4 || data[p*4+3] < 128) continue;
    const opposite = original[p] === 4 ? 5 : 4;
    let adjacent = 0;
    for (const q of [p-1,p+1,p-width,p+width]) {
      if (q < 0 || q >= count || Math.abs(q % width - p % width) > 1 || data[q*4+3] < 128) continue;
      if (original[q] === original[p]) { adjacent = 0; break; }
      if (original[q] === opposite) adjacent++;
    }
    if (adjacent >= 2) owner[p] = opposite;
  }

  const output = planes.map(() => new Int32Array(count).fill(-1));
  for (let p = 0; p < count; p++) {
    if (data[p*4+3] < 128) continue;
    output[owner[p]][p] = p;
    if (visible[p] < 0) continue;
    for (let part = 0; part < planes.length; part++) {
      const source = planes[part][p];
      if (part !== owner[p] && source >= 0) output[part][p] = count + source;
    }
  }
  return output;
}
