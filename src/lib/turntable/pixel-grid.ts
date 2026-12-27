import type { Raster } from "./volume";

type Options = { removeBackground?: boolean; maxColors?: number; grid?: number };
type Bounds = { left: number; top: number; width: number; height: number };

function check({ width, height, data }: Raster) {
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 4096) ||
      data.length !== width * height * 4) {
    throw new Error("Use a valid image up to 4096 × 4096 pixels.");
  }
}

// Only remove a matte when the perimeter agrees on a color. Flood from all
// four sides so touching the edge doesn't split the background into islands.
function silhouette({ width, height, data }: Raster, remove: boolean) {
  const count = width * height;
  const mask = new Uint8Array(count);
  for (let p = 0; p < count; p++) mask[p] = Number(data[4 * p + 3] >= 128);
  if (!remove) return mask;
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, count - width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, (y + 1) * width - 1);
  const opaque = border.filter(p => mask[p]);
  if (opaque.length < border.length * .85) return mask;
  const [r, g, b] = [0, 1, 2].map(c =>
    opaque.map(p => data[p * 4 + c]).sort((a, b) => a - b)[opaque.length >> 1]);
  const difference = (p: number) => Math.max(Math.abs(data[p*4] - r), Math.abs(data[p*4+1] - g), Math.abs(data[p*4+2] - b));
  const exact = opaque.filter(p => difference(p) === 0).length >= .85 * border.length;
  // A clean perimeter on a large generated image can hide a nearly white
  // matte around the character. Preserve exact shades on native sprite sizes.
  let tolerance = exact && Math.max(width, height) <= 128 ? 0 : 12;
  // Keep the strict flood for low-contrast art that would disappear entirely.
  if (exact && tolerance && !mask.some((ink,p) => ink && difference(p) > tolerance)) tolerance = 0;
  if (!exact && opaque.filter(p => difference(p) <= tolerance).length < border.length * .85) return mask;
  // Each matching pixel is enqueued once.
  const queue = new Uint32Array(count);
  let head = 0, tail = 0;
  function visit(p: number) {
    if (!mask[p] || difference(p) > tolerance) return;
    mask[p] = 0;
    queue[tail++] = p;
  }
  for (const p of opaque) visit(p);
  while (head < tail) {
    const p = queue[head++];
    if (p % width) visit(p - 1);
    if (p % width !== width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p + width < count) visit(p + width);
  }
  return mask;
}

function bounds(image: Raster, mask: Uint8Array): Bounds | undefined {
  const { width, height } = image;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!mask[y * width + x]) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (left > right) return;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

// A resampler can spread one original color boundary across several adjacent
// scan lines. Counting those lines independently can halve the inferred pitch.
// Group strong runs into weighted centers before looking for this wider grid.
function softenedPitch(lines: Uint32Array) {
  const span = lines.length;
  if (span < 24) return 0;
  const threshold = Math.max(1, Math.max(...lines) * .02);
  const peaks: { center: number; weight: number }[] = [];
  let soft = 0;
  for (let i = 1; i < span;) {
    if (lines[i] < threshold) { ++i; continue; }
    let mass = 0, sum = 0;
    const start = i;
    while (i < span && lines[i] >= threshold) {
      mass += lines[i];
      sum += lines[i] * i;
      ++i;
    }
    if (i - start > 1) ++soft;
    peaks.push({ center: sum / mass, weight: mass });
  }
  if (peaks.length < 5 || soft < peaks.length * .5) return 0;
  const total = peaks.reduce((sum, p) => sum + p.weight, 0);
  for (let cells = Math.ceil(peaks.length * .8); cells <= span / 5; cells++) {
    const step = span / cells;
    let matches = 0, weight = 0;
    for (const { center, weight: w } of peaks) {
      if (Math.abs(center - Math.round(center / step) * step) <= Math.min(3, step * .21)) {
        ++matches;
        weight += w;
      }
    }
    if (matches >= peaks.length * .8 && weight >= total * .9) return step;
  }
  return 0;
}

// Find the coarsest regular lattice that explains the edges. A nearest-neighbor
// resize to a fractional pitch (e.g. 3.5) alternates 3- and 4-pixel runs, so
// we fit a number of cells across the span instead of taking a GCD of runs.
function pitch(lines: Uint32Array) {
  const span = lines.length;
  const edges: number[] = [];
  let total = 0;
  for (let i = 1; i < span; i++) {
    if (lines[i]) edges.push(i);
    total += lines[i];
  }
  if (edges.length < 2) return 0;
  for (let cells = Math.max(3, Math.ceil(edges.length * .65)); cells <= span / 1.8; cells++) {
    const step = span / cells;
    // Cropping a rescaled drawing trims up to half a pixel from either
    // end. Fit origin and pitch from the edges to recover that phase.
    let n = 0, sum = 0, squares = 0, error = 0, product = 0;
    for (const edge of edges) {
      const d = edge - Math.round(edge / step) * step;
      if (Math.abs(d) > 1) continue;
      n++; sum += edge; squares += edge * edge;
      error += d; product += d * edge;
    }
    if (n < edges.length * .8) continue;
    const slope = (n * product - sum * error) / (n * squares - sum * sum);
    const start = (error - slope * sum) / n;
    if (Math.abs(start) > .65 || Math.abs(start + slope * span) > .65) continue;
    let matches = 0, support = 0;
    for (const edge of edges) {
      const adjusted = edge - start - slope * edge;
      if (Math.abs(adjusted - Math.round(adjusted / step) * step) <= .57) {
        matches++;
        support += lines[edge];
      }
    }
    // Dense high-resolution edges also line up by chance at very small
    // pitches. Require agreement on both edge count and edge strength.
    if (matches >= .8 * edges.length && support >= .85 * total) return step;
  }
  return 1;
}

function measure(image: Raster, mask: Uint8Array, box: Bounds) {
  const { width, data } = image;
  const columns = new Uint32Array(box.width), rows = new Uint32Array(box.height);
  let transitions = 0, reversals = 0;
  function edge(a: number, b: number) {
    if (mask[a] !== mask[b]) return true;
    if (!mask[a]) return false;
    return Math.abs(data[4*a] - data[4*b]) >= 12 || Math.abs(data[4*a+1] - data[4*b+1]) >= 12 ||
      Math.abs(data[4*a+2] - data[4*b+2]) >= 12;
  }
  for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
    const p = (y + box.top) * width + x + box.left;
    if (x && edge(p, p - 1)) {
      columns[x]++;
      transitions++;
      if (x > 1 && !edge(p, p - 2)) reversals++;
    }
    if (y && edge(p, p - width)) {
      rows[y]++;
      transitions++;
      if (y > 1 && !edge(p, p - 2 * width)) reversals++;
    }
  }
  // Frequent A-B-A runs are true one-pixel lines, not blurred transitions.
  if (reversals > transitions * .3) return { x: 1, y: 1 };
  const x = softenedPitch(columns) || pitch(columns), y = softenedPitch(rows) || pitch(rows);
  // One axis can have long unbroken bands or no transitions at all.
  const step = x && y ? Math.min(x, y) : x || y || 1;
  return { x: x && x < step * 1.2 ? x : step, y: y && y < step * 1.2 ? y : step };
}

export function detectGrid(image: Raster): number {
  check(image);
  const mask = silhouette(image, true);
  const box = bounds(image, mask);
  if (!box) return 1;
  // Registration normalizes by height, so preserve the vertical pitch
  // rather than rounding mixed runs to a whole-number enlargement.
  return measure(image, mask, box).y;
}

// For a recovered lattice, the center sample is unaffected by uneven runs.
// When shrinking to fit, decide opacity by coverage and choose the original
// opaque color closest to the area mean instead of inventing blended colors.
function resample(image: Raster, mask: Uint8Array, box: Bounds, output: Raster, w: number, h: number, native: boolean) {
  const { width, data } = image;
  const ox = Math.floor((output.width - w) / 2), oy = Math.floor((output.height - h) / 2);
  // A soft source transition can include the exact average of its neighboring
  // swatches. Prefer a broad flat color to that thin blended edge. Quantize
  // only while counting votes, and write actual artwork RGB in the final pass.
  const counts = new Uint32Array(512);
  const bucket = (p: number) => (data[p*4] >> 5) * 64 + (data[p*4+1] >> 5) * 8 + (data[p*4+2] >> 5);
  let filled = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dest = ((oy + y) * output.width + ox + x) * 4;
    if (native) {
      const i = box.left + Math.floor((x + .5) * box.width / w);
      const j = box.top + Math.floor((y + .5) * box.height / h);
      const p = j * width + i;
      if (mask[p]) {
        output.data.set(data.subarray(p*4, p*4+3), dest);
        output.data[dest+3] = 255;
        filled++;
      }
      continue;
    }
    const x0 = box.left + Math.round(x * box.width / w), x1 = box.left + Math.round((x+1) * box.width / w);
    const y0 = box.top + Math.round(y * box.height / h), y1 = box.top + Math.round((y+1) * box.height / h);
    let count = 0, r = 0, g = 0, b = 0, most = 0;
    const vote = (x1 - x0) * (y1 - y0) >= 9;
    if (vote) counts.fill(0);
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const p = j * width + i;
      if (!mask[p]) continue;
      if (vote) most = Math.max(most, ++counts[bucket(p)]);
      r += data[p*4]; g += data[p*4+1]; b += data[p*4+2]; count++;
    }
    if (count * 2 < (x1 - x0) * (y1 - y0)) continue;
    r /= count; g /= count; b /= count;
    let closest = Infinity, source = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const p = j * width + i;
      if (!mask[p]) continue;
      if (vote && counts[bucket(p)] < most) continue;
      const cost = (data[p*4] - r) ** 2 + (data[p*4+1] - g) ** 2 + (data[p*4+2] - b) ** 2;
      if (cost < closest) { closest = cost; source = p * 4; }
    }
    output.data.set(data.subarray(source, source + 3), dest);
    output.data[dest + 3] = 255;
    filled++;
  }
  if (!filled) throw new Error("No detail survived. Try a smaller pixel grid or a larger canvas.");
}

type Color = { rgb: number[]; count: number; key: number };
function colorBox(colors: Color[]) {
  let score = 0, channel = 0;
  const weight = colors.reduce((sum, color) => sum + color.count, 0);
  const mean = [0,1,2].map(c => colors.reduce((sum, color) => sum + color.count * color.rgb[c], 0) / weight);
  for (let c = 0; c < 3; c++) {
    const variance = colors.reduce((sum, color) => sum + color.count * (color.rgb[c] - mean[c]) ** 2, 0);
    if (variance > score) { score = variance; channel = c; }
  }
  return { colors, score, channel, weight, mean };
}

// Weighted median cut, keeping a representative from the actual artwork.
// Leave existing compact palettes byte-for-byte intact. No dithering.
function reducePalette({ data }: Raster, limit: number) {
  const histogram = new Map<number, Color>();
  const key = (p: number) => data[p] * 65536 + data[p+1] * 256 + data[p+2];
  for (let p = 0; p < data.length; p += 4) {
    if (!data[p+3]) continue;
    const id = key(p), color = histogram.get(id);
    if (color) color.count++;
    else histogram.set(id, { key: id, count: 1, rgb: [data[p], data[p+1], data[p+2]] });
  }
  if (histogram.size <= limit) return;
  const boxes = [colorBox([...histogram.values()])];
  while (boxes.length < limit) {
    boxes.sort((a, b) => b.score - a.score);
    const { colors, channel, weight } = boxes.shift()!;
    colors.sort((a, b) => a.rgb[channel] - b.rgb[channel]);
    let split = 0, mass = 0;
    while (mass < weight / 2 && split < colors.length - 1) mass += colors[split++].count;
    boxes.push(colorBox(colors.slice(0, split)), colorBox(colors.slice(split)));
  }
  const palette = new Map<number, number[]>();
  for (const { colors, mean } of boxes) {
    const cost = (c: Color) => c.rgb.reduce((d, value, i) => d + (value - mean[i]) ** 2, 0);
    const best = colors.reduce((a, b) => cost(a) <= cost(b) ? a : b);
    for (const color of colors) palette.set(color.key, best.rgb);
  }
  for (let p = 0; p < data.length; p += 4) if (data[p+3]) data.set(palette.get(key(p))!, p);
}

export function prepareSprite(image: Raster, size: number, options: Options = {}): Raster {
  check(image);
  if (!Number.isInteger(size) || size < 1 || size > 4096) throw new Error("Choose a valid canvas size.");
  const { grid = 0, maxColors = 32, removeBackground = true } = options;
  if (!Number.isFinite(grid) || grid < 0 || (grid > 0 && grid < 1)) throw new Error("Choose a valid pixel grid.");
  if (!Number.isInteger(maxColors) || maxColors < 0 || maxColors > 256) throw new Error("Choose a palette size from 0 to 256.");
  const mask = silhouette(image, removeBackground);
  const box = bounds(image, mask);
  if (!box) throw new Error("No visible artwork. Check transparency or turn off background removal.");
  const cell = grid ? { x: grid, y: grid } : measure(image, mask, box);
  const columns = Math.max(1, Math.round(box.width / cell.x)), rows = Math.max(1, Math.round(box.height / cell.y));
  // Never magnify native pixels. One block in the source becomes one pixel
  // in the rig, so posing a limb cannot split a larger replicated pixel.
  const scale = Math.min(1, Math.round(size * .72) / Math.max(columns, rows));
  const output = { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
  resample(image, mask, box, output, Math.max(1, Math.round(columns * scale)), Math.max(1, Math.round(rows * scale)), scale === 1);
  if (maxColors) reducePalette(output, maxColors);
  return output;
}
