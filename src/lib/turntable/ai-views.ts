import { directions, type Raster } from "./volume";

type Box = { left: number; top: number; w: number; h: number; count: number };
class Rejected extends Error {}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
const rgb = (data: Uint8ClampedArray, i: number) => (data[i] << 16) | (data[i+1] << 8) | data[i+2];

function bounds({ data, width, height }: Raster): Box {
  let left = width, right = -1, top = height, bottom = -1, count = 0;
  for (let p = 0; p < width * height; p++) {
    if (data[p*4+3] < 128) continue;
    const x = p % width, y = Math.floor(p / width);
    left = Math.min(x, left); right = Math.max(x, right);
    top = Math.min(y, top); bottom = Math.max(y, bottom);
    count++;
  }
  if (!count) throw new Rejected("The cell is blank.");
  return { left, top, w: right - left + 1, h: bottom - top + 1, count };
}

function crop(sheet: Raster, index: number): Raster {
  const x = index % 4, y = index >> 2;
  const left = Math.round(x * sheet.width / 4), top = Math.round(y * sheet.height / 2);
  const width = Math.round((x+1) * sheet.width / 4) - left;
  const height = Math.round((y+1) * sheet.height / 2) - top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let j = 0; j < height; ++j) {
    const i = ((top + j) * sheet.width + left) * 4;
    data.set(sheet.data.subarray(i, i + width*4), j * width*4);
  }
  return { data, width, height };
}

// Sample inside the margins, away from any lines a generator added at the
// tile edges. Estimate the local matte independently for each drawing.
function foreground({ width, height, data }: Raster, nativeHeight: number, palette: ReturnType<typeof frontPalette>) {
  const area = width * height;
  const mask = new Uint8Array(area), queue = new Uint32Array(area);
  const probes: number[] = [];
  const dx = Math.max(1, Math.round(width * .04)), dy = Math.max(1, Math.round(height * .03));
  for (let y = dy; y < height - dy; y++) {
    probes.push(y * width + dx, (y+1) * width - dx - 1);
  }
  for (let x = dx; x < width - dx; x++) {
    probes.push(dy * width + x, (height - dy - 1) * width + x);
  }
  const opaque = probes.filter(p => data[p*4+3] >= 128);
  const transparent = opaque.length < probes.length * .45;
  const [r,g,b] = [0,1,2].map(c =>
    opaque.map(p => data[p*4+c]).sort((a,b) => a-b)[opaque.length >> 1] ?? 0);
  const key = !transparent && Math.min(r,b) - g > 115;
  const delta = (p: number) => Math.max(Math.abs(data[p*4]-r), Math.abs(data[p*4+1]-g), Math.abs(data[p*4+2]-b));
  const noise = opaque.map(delta).sort((a,b) => a-b)[Math.floor(opaque.length * .65)] ?? 0;
  if (!transparent && noise > 42) throw new Rejected("Background is inconsistent. Use transparency or solid magenta.");
  const threshold = clamp(noise * 2 + 3, 5, key ? 60 : 28);
  let head = 0, tail = 0;
  for (let p = 0; p < area; ++p) {
    if (data[p*4+3] < 128) continue;
    // Chroma key also clears enclosed gaps between limbs. On a neutral
    // background retain enclosed whites (eyes) and darks (outlines).
    if (key && (delta(p) <= threshold ||
      (Math.min(data[p*4], data[p*4+2]) - data[p*4+1] > 118 && Math.abs(data[p*4] - data[p*4+2]) < 67 &&
       !palette.exact.has(rgb(data,p*4))))) continue;
    mask[p] = !transparent && !key && delta(p) <= threshold ? 2 : 1;
  }
  function clear(p: number) {
    if (mask[p] !== 2) return;
    mask[p] = 0;
    queue[tail++] = p;
  }
  if (!transparent && !key) {
    for (const p of probes) clear(p);
    while (head < tail) {
      const p = queue[head++];
      if (p % width) clear(p - 1);
      if (p % width < width - 1) clear(p + 1);
      if (p >= width) clear(p - width);
      if (p + width < area) clear(p + width);
    }
  }

  // Remove long contact-sheet separators before finding the character. A
  // connected border must not turn the whole tile into one giant component.
  const rows = new Uint32Array(height), cols = new Uint32Array(width);
  for (let p = 0; p < area; ++p) if (mask[p]) {
    rows[Math.floor(p / width)]++;
    cols[p % width]++;
  }
  for (let p = 0; p < area; ++p) {
    const x = p % width, y = Math.floor(p / width);
    if ((Math.min(x, width-1-x) < width*.1 && cols[x] > height*.9) ||
        (Math.min(y, height-1-y) < height*.1 && rows[y] > width*.9)) mask[p] = 0;
  }

  // Eight-connected components preserve diagonal one-pixel details. Ignore
  // stray specks, captions and shadows when registering the feet.
  const components: Box[] = [];
  const labels = new Uint32Array(area);
  head = tail = 0;
  for (let start = 0; start < area; start++) {
    if (!mask[start] || labels[start]) continue;
    const id = components.length + 1;
    let left = width, right = -1, top = height, bottom = -1, count = 0;
    queue[tail++] = start;
    labels[start] = id;
    while (head < tail) {
      const p = queue[head++], x = p % width, y = Math.floor(p / width);
      left = Math.min(x,left); right = Math.max(x,right);
      top = Math.min(y,top); bottom = Math.max(y,bottom);
      count++;
      for (let j = Math.max(0,y-1); j <= Math.min(height-1,y+1); j++) {
        for (let i = Math.max(0,x-1); i <= Math.min(width-1,x+1); i++) {
          const q = j * width + i;
          if (!mask[q] || labels[q]) continue;
          labels[q] = id;
          queue[tail++] = q;
        }
      }
    }
    components.push({ left, top, w: right-left+1, h: bottom-top+1, count });
  }
  const main = components.reduce<Box | undefined>((a,b) => !a || b.count > a.count ? b : a, undefined);
  if (!main || main.count < 16 || main.h < height * .08) throw new Rejected("The cell is blank or too small to read.");
  const keep = [false];
  const pixelArea = (main.h / nativeHeight) ** 2;
  for (const piece of components) {
    const xGap = Math.max(0, piece.left-main.left-main.w, main.left-piece.left-piece.w);
    const yGap = Math.max(0, piece.top-main.top-main.h, main.top-piece.top-piece.h);
    if (piece !== main && piece.count >= main.count * .45 && piece.h > main.h * .7 && !yGap) {
      throw new Rejected("More than one figure in this cell.");
    }
    keep.push(piece === main || (piece.count >= Math.max(4, pixelArea * .6) && piece.w < piece.h * 4 &&
      Math.hypot(xGap, yGap) <= main.h * .07));
  }
  for (let p = 0; p < area; p++) data[4*p+3] = keep[labels[p]] ? 255 : 0;
}

// Preserve exact swatches. Cache approximate nearest colors in a five-bit
// RGB cube so even a fully painted 1024px guide has a bounded lookup cost.
function frontPalette(front: Raster) {
  const colors: number[] = [], exact = new Map<number, number>();
  for (let i = 0; i < front.data.length; i += 4) {
    if (front.data[i+3] < 128) continue;
    const color = rgb(front.data,i);
    if (!exact.has(color)) { exact.set(color, colors.length); colors.push(color); }
  }
  const cache = new Int32Array(32768).fill(-1);
  function match(data: Uint8ClampedArray, i: number) {
    const known = exact.get(rgb(data, i));
    if (known !== undefined) return known;
    const r = data[i] >> 3, g = data[i+1] >> 3, b = data[i+2] >> 3;
    const slot = r * 1024 + g * 32 + b;
    if (cache[slot] >= 0) return cache[slot];
    let best = 0, distance = Infinity;
    for (let k = 0; k < colors.length; k++) {
      const c = colors[k];
      const d = 3*(r*8+4-(c>>16))**2 + 4*(g*8+4-(c>>8&255))**2 + 2*(b*8+4-(c&255))**2;
      if (d < distance) { best = k; distance = d; }
    }
    return cache[slot] = best;
  }
  return { colors, match, exact };
}

// Register against the locked front's crown and baseline. Horizontal extent
// comes from the new silhouette, centered on the corresponding local draft.
// Vote in palette space per native pixel, with extra weight at the center to
// retain single-pixel details and avoid inventing antialiased edge colors.
function normalize(tile: Raster, box: Box, front: Box, ref: Box, size: number, palette: ReturnType<typeof frontPalette>): Raster {
  const { colors, match } = palette;
  const h = front.h, w = Math.round(box.w * h / box.h);
  if (w < 2 || w > size || w < ref.w * .42 || w > ref.w * 1.95 || box.h < h * .8) {
    throw new Rejected("Scale or proportions do not match the standing pose.");
  }
  const left = clamp(ref.left + Math.round((ref.w-w)/2), 0, size-w);
  const data = new Uint8ClampedArray(size * size * 4);
  const votes = new Uint32Array(colors.length), used: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = box.left + Math.floor(x * box.w / w);
    const x1 = Math.max(x0+1, box.left + Math.floor((x+1) * box.w / w));
    const y0 = box.top + Math.floor(y * box.h / h);
    const y1 = Math.max(y0+1, box.top + Math.floor((y+1) * box.h / h));
    let covered = 0, total = 0, best = 0;
    used.length = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const src = (j * tile.width + i) * 4;
      const weight = Math.abs(2*i+1-x0-x1) < (x1-x0)*.5 && Math.abs(2*j+1-y0-y1) < (y1-y0)*.5 ? 3 : 1;
      total += weight;
      if (!tile.data[src+3]) continue;
      const color = match(tile.data,src);
      if (!votes[color]) used.push(color);
      votes[color] += weight;
      covered += weight;
      if (votes[color] > votes[best]) best = color;
    }
    for (const color of used) votes[color] = 0;
    if (covered < total * (y === 0 || y === h-1 ? .2 : .42)) continue;
    const dst = ((y + front.top) * size + x + left) * 4, color = colors[best];
    data[dst] = color >> 16; data[dst+1] = (color >> 8) & 255;
    data[dst+2] = color & 255; data[dst+3] = 255;
  }
  return { width:size, height:size, data };
}

function compare(a: Raster, b: Raster, end = a.height) {
  let both = 0, union = 0, same = 0;
  for (let i = 0; i < end * a.width * 4; i += 4) {
    const va = a.data[i+3] >= 128, vb = b.data[i+3] >= 128;
    if (va || vb) union++;
    if (!va || !vb) continue;
    both++;
    if (rgb(a.data,i) === rgb(b.data,i)) same++;
  }
  return { shape: both / (union || 1), likeness: same / (union || 1) };
}

// A copied profile can shift a few pixels when registered against asymmetric
// drafts. Compare relative to each silhouette rather than the canvas origin.
function similarity(a: Raster, b: Raster) {
  const aa = bounds(a), bb = bounds(b);
  let same = 0;
  for (let y = 0; y < Math.min(aa.h, bb.h); ++y) {
    for (let x = 0; x < Math.min(aa.w, bb.w); ++x) {
      const i = ((aa.top + y) * a.width + aa.left + x) * 4;
      const j = ((bb.top + y) * b.width + bb.left + x) * 4;
      if (a.data[i+3] >= 128 && b.data[j+3] >= 128 && rgb(a.data,i) === rgb(b.data,j)) same++;
    }
  }
  return same / Math.max(aa.count, bb.count);
}

/** Each accepted view is an independent native-grid replacement. A warning
 * on an accepted view asks for review. Rejections keep the exact local draft.
 * Locked views (always including S) are never replaced or flagged. */
export function recoverViews(sheet: Raster, references: Raster[], locked: boolean[]): {
  views: Raster[]; issues: string[]; accepted: boolean[];
} {
  const size = references[0]?.width;
  if (references.length !== 8 || !size || references.some(r => r.width !== size || r.height !== size || r.data.length !== size*size*4))
    throw new Error("Provide eight same-size square reference views.");
  if (![sheet.width,sheet.height].every(n => Number.isInteger(n) && n >= 16 && n <= 4096) ||
      sheet.data.length !== sheet.width * sheet.height * 4)
    throw new Error("Use a valid 4 × 2 sheet up to 4096 pixels per side.");
  const front = bounds(references[0]), palette = frontPalette(references[0]);
  const views = references.slice(), issues: string[] = Array(8).fill(""), accepted: boolean[] = Array(8).fill(false);
  const fixed = (i: number) => !i || locked[i];
  const candidates: (Raster | undefined)[] = [];
  for (let i = 0; i < 8; i++) {
    try {
      const tile = crop(sheet,i);
      foreground(tile,front.h,palette);
      const box = bounds(tile), ref = bounds(references[i]);
      const result = normalize(tile, box, front, ref, size, palette);
      const drawing = bounds(result);
      const shape = compare(result, references[i]).shape;
      const ratio = drawing.count / ref.count;
      if (shape < .33 || ratio < .38 || ratio > 2.1 || drawing.h < .85 * front.h)
        throw new Rejected("Silhouette is too different from the reference.");
      if (box.count > .98 * box.w * box.h && drawing.count > ref.count * 1.15)
        throw new Rejected("Could not separate the character from its background.");
      candidates[i] = result;
      if (fixed(i)) continue;
      if (box.left === 0 || box.top === 0 || box.left+box.w === tile.width || box.top+box.h === tile.height)
        issues[i] = "Check for cropping at the cell edge.";
      else if (shape < .58 || ratio < .66 || ratio > 1.5 || drawing.h !== front.h)
        issues[i] = "Review the silhouette and foot position.";
    } catch (e) {
      if (!(e instanceof Rejected)) throw e;
      if (!fixed(i)) issues[i] = e.message;
    }
  }
  for (let i = 1; i < 8; i++) {
    const result = candidates[i];
    if (!result || fixed(i)) continue;
    let duplicate = false;
    for (let j = 0; j < 8; j++) {
      if (!(fixed(j) || accepted[j])) continue;
      const generated = candidates[j];
      const match = Math.max(similarity(result,views[j]), fixed(j) && generated ? similarity(result,generated) : 0);
      if (match > .995) {
        issues[i] = "Duplicates the " + directions[j] + " view.";
        duplicate = true;
        break;
      }
      if (match > .90 && !issues[i]) issues[i] = "Very similar to " + directions[j] + ". Check the facing.";
    }
    if (duplicate) continue;
    if (i !== 4 && similarity(result, references[8-i]) > Math.max(.78, similarity(result, references[i]) + .20))
      issues[i] = "Looks closer to " + directions[8-i] + ". Check the facing.";
    if (i >= 3 && i <= 5) {
      const head = front.top + Math.round(front.h * .43);
      const copied = Math.max(compare(result, references[0], head).likeness,
        candidates[0] ? compare(result, candidates[0], head).likeness : 0);
      if (copied > .78 &&
          compare(references[i], references[0], head).likeness < .68)
        issues[i] = "Check for front-facing features on the back of the head.";
    }
    views[i] = result;
    accepted[i] = true;
  }
  return { views, issues, accepted };
}
