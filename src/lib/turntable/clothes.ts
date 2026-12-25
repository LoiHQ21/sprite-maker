import type { Raster } from "./volume";

export const garments = ["Body", "Headwear", "Top", "Bottoms", "Boots"] as const;
const [BODY, CAP, TOP, PANTS, BOOTS] = [0, 1, 2, 3, 4];

function checkImage({ width, height, data }: Raster, mask?: Uint8Array) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      data.length !== width * height * 4 || (mask && mask.length !== width * height)) {
    throw new Error("Sprite and clothing mask dimensions must match.");
  }
}

// Manhattan distance in the sprite palette, independent of alpha.
function difference(data: Uint8ClampedArray, a: number, b: number) {
  a *= 4; b *= 4;
  return Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]);
}

// A gradient may drift through many colours. Limit both the local step and
// the distance from the seed so a connected sleeve cannot swallow a face.
function flood(image: Raster, seed: number, queue: Int32Array, accept: (pixel: number) => boolean, tolerance: number) {
  const { width, height, data } = image;
  let count = 1;
  queue[0] = seed;
  function consider(q: number, p: number) {
    if (data[q * 4 + 3] && difference(data, q, p) <= tolerance &&
      difference(data, q, seed) <= tolerance * 1.6 && accept(q)) queue[count++] = q;
  }
  for (let i = 0; i < count; i++) {
    const p = queue[i], x = p % width;
    if (x) consider(p - 1, p);
    if (x < width - 1) consider(p + 1, p);
    if (p >= width) consider(p - width, p);
    if (p < width * (height - 1)) consider(p + width, p);
  }
  return count;
}

/** Fill just the connected patch of this colour in the current garment. */
export function fillGarment(image: Raster, mask: Uint8Array, seed: number, garment: number) {
  checkImage(image, mask);
  const next = mask.slice(), previous = mask[seed];
  if (!Number.isInteger(seed) || !image.data[seed * 4 + 3] || previous === garment ||
      !Number.isInteger(garment) || garment < 0 || garment >= garments.length) return next;
  next[seed] = garment;
  flood(image, seed, new Int32Array(mask.length), p => {
    if (next[p] !== previous) return false;
    next[p] = garment;
    return true;
  }, 48);
  return next;
}

type Region = {
  count: number; left: number; right: number; top: number; bottom: number;
  r: number; g: number; b: number; votes: number[];
};

function paletteRegions(image: Raster) {
  const { width, height, data } = image;
  const ids = new Int32Array(width * height).fill(-1);
  const queue = new Int32Array(ids.length);
  const regions: Region[] = [];
  for (let seed = 0; seed < ids.length; seed++) {
    if (ids[seed] !== -1 || !data[seed * 4 + 3]) continue;
    const id = regions.length;
    ids[seed] = id;
    const count = flood(image, seed, queue, p => {
      if (ids[p] !== -1) return false;
      ids[p] = id;
      return true;
    }, 50);
    let left = width, top = height, right = 0, bottom = 0, r = 0, g = 0, b = 0;
    for (let i = 0; i < count; i++) {
      const p = queue[i], x = p % width, y = Math.floor(p / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      r += data[p * 4]; g += data[p * 4 + 1]; b += data[p * 4 + 2];
    }
    regions.push({ count, left, right, top, bottom, r:r/count, g:g/count, b:b/count, votes:[0,0,0,0,0] });
  }
  return { ids, regions };
}

function silhouette(image: Raster, regions: Region[]) {
  const { width, height, data } = image;
  const rows = new Uint32Array(height), sums = new Float64Array(height);
  let peak = 0;
  for (let p = 0; p < width * height; p++) {
    if (!data[p * 4 + 3]) continue;
    const y = Math.floor(p / width);
    peak = Math.max(peak, ++rows[y]);
    sums[y] += p % width;
  }
  if (!peak) return;
  // Disregard isolated sparkles and thin antennae when measuring the figure.
  const first = rows.findIndex(n => n >= peak * .39);
  const last = rows.findLastIndex(n => n >= peak * .23);
  const h = last - first + 1;
  const row = (fraction: number) => first + Math.round(fraction * h);
  const midpoints = [];
  for (let y = row(.15); y <= row(.8); y++) if (rows[y]) midpoints.push(sums[y] / rows[y]);
  midpoints.sort((a,b) => a-b);
  const cx = midpoints[Math.floor(midpoints.length/2)] ?? sums[first] / rows[first];

  // Strong palette edges across the chest matter more than a change in a
  // dangling arm. The transition is measured between adjacent occupied rows.
  const changes = new Float32Array(height);
  for (let y = first + 1; y <= last; y++) {
    let overlap = 0, sum = 0;
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (!data[4*p+3] || !data[4*(p-width)+3]) continue;
      const weight = Math.abs(x - cx) < peak * .25 ? 2 : 1;
      sum += weight * Math.min(1, difference(data, p, p-width) / 180);
      overlap += weight;
    }
    changes[y] = sum / Math.max(overlap, peak * .25);
  }
  // Find likely boundaries locally. A neck tends to narrow between the
  // jaw and shoulders, while cuffs often widen compared with the ankles.
  function seam(center: number, radius: number, kind: "neck" | "waist" | "ankle" | "brim") {
    let cut = Math.round(center), best = -Infinity;
    const span = Math.max(1, Math.round(.055*h));
    for (let y = Math.max(first+1, Math.ceil(center-radius)); y <= Math.min(last, center+radius); y++) {
      const above = rows[Math.max(first, y-span)];
      const below = rows[Math.min(last, y+span)];
      const narrow = (Math.min(above,below) - Math.min(rows[y-1], rows[y])) / peak;
      const flare = (below - above) / peak;
      const shape = kind === "neck" ? 1.4 * narrow + .16 * flare - (above < .32*peak ? .65 : 0)
        : kind === "ankle" ? .6 * flare : kind === "brim" ? -.6 * flare : .4 * narrow;
      const score = changes[y] + shape - .62 * ((y - center) / radius) ** 2;
      if (score > best) { best = score; cut = y; }
    }
    return Math.min(last,cut);
  }
  // Pick the strongest face-sized warm cluster near the central head area.
  // Ignore warm hats touching the crown and broad coat panels lower down.
  const face = regions.filter(r => warm(r) && r.top >= first + h*.06 && r.bottom <= first + h*.49 &&
      r.bottom >= first + h*.15 && r.bottom-r.top+1 <= h*.29 &&
      Math.abs((r.left+r.right)/2-cx) < peak*.32 && r.count >= Math.max(2, peak*.075))
    .sort((a,b) => b.count*b.r - a.count*a.r)[0];
  let neck = seam(row(.35), Math.max(1,h*.18), "neck");
  if (face) neck = Math.max(neck, face.bottom+1);

  // A dark, centred face inside a hood or visor can create a stronger edge
  // than the collar below it. Never bisect that region to position the neck.
  if (!face) for (const r of regions) {
    if (r.top < neck && r.bottom >= neck && r.top >= first+.12*h && r.bottom < first+.52*h &&
      r.left < cx && r.right > cx && r.count > peak*.6 && r.r+r.g+r.b < 240)
      neck = r.bottom+1;
  }
  // Include the shell below a dark visor through the narrowest row before
  // the shoulders. A single mislabelled jaw pixel can otherwise be sampled
  // for a large part of the rear view.
  const antenna = first - rows.findIndex(Boolean) >= h*.09;
  if (!face && antenna) {
    const limit = Math.min(neck+Math.round(h*.08), row(.5));
    for (let y = neck; y <= limit; y++) {
      if (rows[y] && rows[y] <= rows[y-1] && rows[y] < rows[y+1]) {
        neck = y+1;
        break;
      }
    }
  }
  const torso = last+1-neck;
  const waist = seam(neck + torso*.4, Math.max(1,torso*.18), "waist");
  const legs = last+1-waist;
  const ankle = seam(waist + legs*.64, Math.max(1,legs*.24), "ankle");
  const brim = seam(first + (neck-first)*.44, Math.max(1,(neck-first)*.28), "brim");
  return { first, antenna, face, h, peak, rows, changes, cx, neck, waist, ankle, brim };
}

function warm({ r,g,b }: Region) {
  return r > 42 && r > g + 8 && g < r*.93 && g > b - 8 && r > b + 12 && g >= .44*r && b > .19*r;
}

function closeTone(a: Region, b: Region) {
  // Compare hue relative to brightness, permitting the artist's shadow ramp.
  return Math.abs(a.r - b.r) < 95 && Math.abs(a.g/a.r - b.g/b.r) < .14 && Math.abs(a.b/a.r - b.b/b.r) < .16;
}

/**
 * Estimate an editable garment mask from one upright, front-facing sprite.
 * Only visible pixels receive labels. The source drawing remains untouched.
 */
export function segmentClothes(image: Raster): Uint8Array {
  checkImage(image);
  const { width, height } = image;
  const mask = new Uint8Array(width * height);
  const { ids, regions } = paletteRegions(image);
  const shape = silhouette(image, regions);
  if (!shape || shape.h < 6) return mask;
  const { face, first, antenna, h, peak, rows, changes, cx, neck, waist, ankle, brim } = shape;
  const middle = (r: Region) => (r.left+r.right)/2;
  const crown = regions.filter(r => r.top <= first+(brim-first)*.6 && r.bottom >= first &&
    r.bottom < neck && Math.abs(middle(r)-cx) < peak*.28);
  const skin = (r: Region) => face && warm(r) && closeTone(face,r) && r.bottom-r.top < .22*h && r.right-r.left < .38*peak;
  const exposed = regions.map(skin);
  // Artists often shift shadows toward red. Extend the face palette by one
  // adjacent shade on the chin and hands, without following it into a coat.
  if (face) for (let p=0; p<ids.length; p++) {
    const id = ids[p];
    if (id === -1 || exposed[id]) continue;
    const r = regions[id];
    if (!warm(r) || r.r > face.r || r.r < face.r*.57 || r.bottom-r.top > h*.12 ||
        (r.top > neck && Math.abs(middle(r)-cx) < peak*.25)) continue;
    for (const q of [p-width, p+width, p%width ? p-1 : -1, (p+1)%width ? p+1 : -1]) {
      if (ids[q] >= 0 && skin(regions[ids[q]])) { exposed[id] = true; break; }
    }
  }
  const mainCap = crown.sort((a,b) => b.count-a.count)[0];
  const naturalHair = mainCap && ((warm(mainCap) && mainCap.r < 180) || Math.max(mainCap.r,mainCap.g,mainCap.b) < 100 ||
    (mainCap.r >= mainCap.g && mainCap.g > mainCap.b * 1.4));
  let brimWidth = 0;
  for (let y = Math.max(first,brim-3); y <= brim+2; y++)
    brimWidth = Math.max(brimWidth,rows[y] - rows[Math.min(neck,y + Math.max(1,Math.round(.05*h)))]);
  // Conservative on ambiguous hair. A broad lip or a separate coloured band
  // is stronger evidence for a hat than simply occupying the top of the head.
  const hat = mainCap && mainCap.bottom <= brim + .04*h && !skin(mainCap) && (face || !antenna || brimWidth >= peak*.2) &&
    (brimWidth >= peak*.17 || (!naturalHair && changes[brim] > .46 && mainCap.count >= peak*.42) ||
      (brimWidth >= peak*.12 && changes[brim] > .35 && mainCap.r > 170));
  const hair = regions.map(r => r.top < neck-.05*h && r.bottom >= neck && r.bottom < waist+.04*h &&
    r.right-r.left < peak*.4 && Math.abs(middle(r)-cx) > .13*peak);

  for (let p=0; p<ids.length; p++) {
    const id = ids[p];
    if (id === -1) continue;
    const region = regions[id], y = Math.floor(p/width), side = Math.abs(p%width-cx)/peak;
    let label = y < neck ? (hat && y < brim ? CAP : BODY)
      : y < waist ? TOP : y < ankle ? PANTS : BOOTS;
    if (hair[id] || (exposed[id] && (y < neck + .05*h || side > .22 || y > waist + .06*h))) label = BODY;
    // Sleeves and gloves can end below a belt, outside the leg silhouette.
    if (label === PANTS && side > .33 && y < waist + .08*h && region.top < waist) label = TOP;
    mask[p] = label;
    region.votes[label]++;
  }

  // Keep small connected colour patches together across a seam. Long outlines
  // and single-colour jumpsuits still need the geometric cuts.
  const winners = regions.map(r => r.votes.indexOf(Math.max(...r.votes)));
  for (let p=0; p<ids.length; p++) {
    const id = ids[p];
    if (id === -1) continue;
    const r = regions[id], label = winners[id];
    if (r.bottom-r.top <= h*.28 && r.votes[label] >= r.count*.6) mask[p] = label;
  }
  return mask;
}

/**
 * Cover garment pixels with a blue-grey fabric base, retaining the original
 * outline and alpha. No hidden anatomy is inferred or painted.
 */
export function undress(image: Raster, mask: Uint8Array): Raster {
  checkImage(image, mask);
  const { width, height } = image;
  const data = new Uint8ClampedArray(image.data);
  const palette = [[32,39,57], [51,62,82], [74,89,112], [99,116,140], [146,164,183]];
  const depth = new Uint16Array(mask.length);
  const band = Math.max(1,Math.round(Math.min(width,height)/42));
  // Distance to the silhouette, not to individual mask seams. This keeps
  // shading continuous when adjacent pieces are switched off together.
  for (let i=0; i<depth.length; i++) {
    if (!data[i*4+3]) continue;
    depth[i] = 1+Math.min(i%width ? depth[i-1] : 0, i>=width ? depth[i-width] : 0);
  }
  for (let i=depth.length-1; i>=0; i--) {
    depth[i] = Math.min(depth[i], 1+(i%width+1<width ? depth[i+1] : 0), 1+(depth[i+width] ?? 0));
  }
  for (let i=0; i<depth.length; i++) {
    if (!depth[i] || !mask[i]) continue;
    const x = i%width;
    const right = x+1<width ? depth[i+1] : 0, below = depth[i+width] ?? 0;
    const light = (right+below) - ((x ? depth[i-1] : 0) + (depth[i-width] ?? 0));
    const seam = mask[i-width] && mask[i-width] !== mask[i];
    const tone = depth[i] === 1 ? 0 : seam ? 1 : depth[i] <= band+1 ? (light > 0 ? 4 : 1)
      : light > 0 ? 3 : light < -1 ? 1 : 2;
    data.set(palette[tone], i*4);
  }
  return {width,height,data};
}
