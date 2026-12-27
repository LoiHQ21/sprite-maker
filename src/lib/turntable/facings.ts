import type { Fit } from "./pose";
import { directions, type Raster } from "./volume";

type Span = { l: number; r: number };
const length = ({ l, r }: Span) => r - l + 1;
const middle = ({ l, r }: Span) => (r + l) / 2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/**
 * Estimate a turnaround from a standing, front-facing sprite. Each horizontal
 * section is a stack of parts with separate lateral extent and assumed depth.
 * Rotate the sections in the ground plane, then resolve occlusion painter-style.
 * The integer maps are the actual drawing instructions: the same lookup works
 * for RGB, garment masks and any other per-pixel annotation on the front.
 */
export function synthesize(front: Raster): {
  views: Raster[]; maps: Int32Array[]; planes: Int32Array[][]; fit: Fit;
} {
  const { width: w, height: h, data } = front;
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0 || data.length !== w * h * 4)
    throw new Error("Invalid sprite dimensions.");

  const visible = (p: number) => data[p * 4 + 3] >= 64;
  const rgb = (p: number) => data[p * 4] * 65536 + data[p * 4 + 1] * 256 + data[p * 4 + 2];
  const light = (p: number) => (data[p * 4] * 3 + data[p * 4 + 1] * 6 + data[p * 4 + 2]) / 10;
  const identity = new Int32Array(w * h).fill(-1);
  const rows: Span[] = [];
  let top = h, bottom = -1, width = 0;
  for (let y = 0; y < h; y++) {
    const row = { l: w, r: -1 };
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!visible(p)) continue;
      identity[p] = p;
      row.l = Math.min(row.l, x);
      row.r = x;
    }
    rows.push(row);
    if (row.r < 0) continue;
    width = Math.max(width, length(row));
    top = Math.min(y, top);
    bottom = y;
  }
  if (bottom < top) throw new Error("The front view has no visible pixels.");

  const span = (y: number) => rows[y] && rows[y].r >= 0 ? length(rows[y]) : 0;
  const height = bottom - top + 1;
  const centers = rows.filter(row => length(row) >= width * .4).map(middle).sort((a, b) => a - b);
  const cx = centers[Math.floor(centers.length / 2)];
  const at = (y: number, x: number) => y * w + clamp(Math.round(x), 0, w - 1);
  const find = (lo: number, hi: number, rank: (i: number) => number) => {
    let best = lo, score = -Infinity;
    for (let i = lo; i <= hi; i++) {
      const value = rank(i);
      if (value > score) { best = i; score = value; }
    }
    return best;
  };

  // Ignore narrow decoration above the head when estimating body proportions.
  let crown = top;
  while (crown < top + height * .24 && span(crown) < width * .39) crown++;
  const unit = bottom - crown + 1;
  const line = (fraction: number) => Math.min(bottom, Math.round(crown + unit * fraction));
  const reach = Math.max(1, Math.round(unit * .09));
  const neck = find(line(.21), line(.55), y => {
    const trough = Math.min(span(y - reach), span(y + reach)) - span(y);
    return trough / width - .8 * Math.abs((y - crown) / unit - .39);
  });
  const waist = find(Math.max(neck + 1, line(.58)), line(.81), y => {
    const gap = visible(at(y, cx)) && !visible(at(y + 1, cx)) ? .25 : 0;
    return gap + (span(y) - span(y + 1)) / width - 1.35 * Math.abs((y - crown) / unit - .7);
  });
  const headH = Math.max(1, neck - crown + 1);
  const widest = (a: number, b: number) => rows.slice(a, b + 1).reduce((size, row) => Math.max(size, length(row)), 1);
  const headW = widest(crown, neck);
  const torsoW = widest(neck + 1, waist);

  // A persistent vertical change of color usually separates sleeve and tunic.
  // Prefer that boundary over simply allocating a fixed percentage to each arm.
  const seam = find(Math.max(1, Math.floor(torsoW * .21)), Math.ceil(torsoW * .35), d => {
    let changes = 0;
    for (let y = neck + 1; y <= waist; y++) for (const sign of [-1, 1]) {
      const a = at(y, cx + sign * d), b = a + sign;
      if (visible(a) && (!visible(b) || rgb(a) !== rgb(b))) changes++;
    }
    return changes / Math.max(1, waist - neck) - Math.abs(d / torsoW - .26) * 4;
  });
  let hands = waist;
  while (hands < line(.83) && span(hands + 1) > Math.max(seam * 2.55, torsoW * .69)) hands++;

  // A continuous outline is optional. Derive it from the art so unoutlined
  // sprites don't acquire a black border, and preserve the source palette.
  const rim = new Map<number, number>();
  for (let y = top; y <= bottom; y++) if (span(y)) {
    for (const x of [rows[y].l, rows[y].r]) {
      const color = rgb(at(y, x));
      rim.set(color, (rim.get(color) ?? 0) + 1);
    }
  }
  const [edge, frequency] = [...rim].sort((a, b) => b[1] - a[1])[0];
  const outlined = frequency > height * .9;
  const isEdge = (p: number) => outlined && rgb(p) === edge;

  // Helmet sides, ears and headphones project on top of the hair in profile.
  const cheek = Math.max(span(crown + Math.floor(headH * .19)), span(crown + Math.floor(headH * .83)));
  const ear = headW < 10 ? 0 : clamp(Math.round((headW - cheek) / 2), 0, Math.floor(headW * .18));
  const cranium = headW - 2 * ear;
  const cap = new Map<number, { p: number; score: number }>();
  for (let y = crown; y <= neck; y++) {
    const v = (y - crown) / headH;
    for (let x = rows[y].l; x <= rows[y].r; x++) {
      const p = at(y, x);
      const u = Math.abs(x - cx) * 2 / cranium;
      if (!visible(p) || isEdge(p) || u > .96 || (v > .22 && u < .72)) continue;
      const color = rgb(p);
      const weight = v < .1 ? .3 : v < .22 ? 1 : .6;
      cap.set(color, { p, score: (cap.get(color)?.score ?? 0) + weight });
    }
  }
  const hair = [...cap.values()].sort((a, b) => b.score - a.score);
  const base = hair[0]?.p;
  // Use a second shade from the same material for the receding side.
  const shade = hair.find(({ p, score }) => {
    if (base == null || score < hair[0].score * .09) return false;
    const d = light(base) - light(p);
    return d > 12 && d < 105 && [0, 1, 2].every(k => Math.abs(data[base * 4 + k] - data[p * 4 + k] - d) < 46);
  })?.p ?? base;

  // The crown may belong to a hat. Look at the temples independently,
  // excluding outline shades, the center of the face and the ears.
  const close = (p: number, q: number, limit: number) =>
    [0,1,2].every(k => Math.abs(data[p*4+k] - data[q*4+k]) <= limit);
  const ink = identity.find(p => p >= 0 && rgb(p) === edge)!;
  const rimPixel = (p: number) => outlined && close(p, ink, 20);
  function material(y0: number, y1: number, near: number, far: number) {
    const samples = new Map<number, { p: number; count: number }>();
    let total = 0;
    for (let y = y0; y <= y1; y++) for (let x = rows[y].l; x <= rows[y].r; x++) {
      const d = Math.abs(x - cx), p = at(y,x);
      if (d < near || d > far || !visible(p) || rimPixel(p)) continue;
      const key = rgb(p);
      const prev = samples.get(key);
      if (prev) prev.count++;
      else samples.set(key, {p, count:1});
      total++;
    }
    const ranked = [...samples.values()].sort((a,b) => b.count - a.count);
    const best = ranked[0];
    if (!best || best.count < Math.max(5, total * .24)) return;
    const shadow = ranked.find(({p,count}) => count >= best.count*.12 &&
      close(best.p,p,42) && light(p) < light(best.p)-8);
    return { main: best.p, shade: shadow?.p ?? best.p };
  }
  let brim = crown;
  const temple = headH >= 14 ? material(crown + Math.floor(headH*.42),
    crown + Math.floor(headH*.72), cranium*.31, cranium*.46) : undefined;
  if (temple !== undefined && base !== undefined && !close(temple.main,base,48)) {
    for (let y = crown; y < crown + headH*.48; y++) {
      let count = 0;
      for (let x = rows[y].l; x <= rows[y].r; x++) {
        const p = at(y,x);
        if (visible(p) && close(p,base,28)) count++;
      }
      if (count > span(y)*.28) brim = y+1;
    }
  }
  const hairUnderHat = brim > crown + headH*.22 ? temple : undefined;
  // A one-column flank sample can alternate between sleeve outlines,
  // buttons and straps. Pick established jacket fabric for the hidden back.
  const bodyH = waist - neck;
  const cloth = seam >= 6 && bodyH >= 12 && rim.size > 1
    ? material(neck + Math.round(bodyH*.2), waist - Math.round(bodyH*.22), seam*.32, seam*.8)
    : undefined;
  // Use jacket outline samples here, so the garment follows the body even
  // when it shares its darkest ink with the helmet or hair.
  const jacketEdge = cloth && identity.subarray((neck+1)*w, (waist+1)*w)
    .find(p => p >= 0 && Math.abs(p%w-cx) <= seam && isEdge(p));

  // Sample a horizontal interval. If the source has a small transparent gap,
  // find a pixel on this very part instead of pulling in an adjacent limb.
  function pick(y: number, row: Span, t: number) {
    const x = clamp(Math.round(row.l + t * (row.r - row.l)), row.l, row.r);
    const p = at(y, x);
    if (visible(p)) return p;
    for (let d = 1; d < length(row); d++) {
      if (x - d >= row.l && visible(p - d)) return p - d;
      if (x + d <= row.r && visible(p + d)) return p + d;
    }
    return -1;
  }

  // Match pose.ts part IDs minus one. Positive X on the input is the
  // character's left. Keep every limb before compositing, including the
  // occluded far arm and leg, so motion can reveal them again.
  const planes = directions.map(() =>
    Array.from({ length: 6 }, () => new Int32Array(w * h).fill(-1)));
  const head = 0, torso = 1;
  const armPart = (sign: number) => sign > 0 ? 2 : 3;
  const legPart = (sign: number) => sign > 0 ? 4 : 5;
  const fraction = (y: number) => Math.round(100 * (y + .5 - top) / Math.max(1, height - 1));
  const fit = {
    neck: clamp(fraction(neck), 15, 55),
    hips: clamp(fraction(waist), 58, 88),
    shoulders: clamp(Math.round((seam + .5) * 200 / torsoW), 35, 95),
  };

  function rotate(index: number) {
    const layers = planes[index];
    if (index === 0) {
      for (let y = top; y <= bottom; y++) for (let x = rows[y].l; x <= rows[y].r; x++) {
        const p = at(y, x);
        if (!visible(p)) continue;
        const d = x - cx;
        const part = y <= neck ? head : y <= hands && Math.abs(d) > seam ? armPart(d)
          : y <= waist ? torso : legPart(d);
        layers[part][p] = p;
      }
      return identity;
    }
    const map = new Int32Array(w * h).fill(-1);
    const side = index === 2 || index === 6;
    const back = index >= 3 && index <= 5;
    const turn = index === 4 ? 0 : index < 4 ? 1 : -1;
    const across = index === 4 ? -1 : side ? 0 : back ? -.71 : .71;

    for (let y = top; y <= bottom; y++) {
      if (!span(y)) continue;
      const row = rows[y];
      const paint = (part: number, axis: number, size: number, sample: (u: number, boundary: boolean) => number) => {
        const count = Math.max(1, Math.round(size));
        // Round half-pixel ties toward the facing side to avoid a one-pixel
        // shift between opposing profiles on an even-sized canvas.
        const start = axis - (count - 1) / 2;
        const left = turn < 0 ? -Math.round(-start) : Math.round(start);
        for (let k = 0; k < count; k++) {
          const x = left + k;
          if (x < 0 || x >= w) continue;
          const p = sample((k + .5) / count, k === 0 || k === count - 1);
          if (p >= 0) {
            layers[part][y * w + x] = p;
            map[y * w + x] = p;
          }
        }
      };

      if (y < crown) {
        // Preserve thin antennae, crests and similar top attachments.
        const center = cx + (middle(row) - cx) * across - turn * headW * .04;
        paint(head, center, span(y), t => pick(y, row, back ? 1 - t : t));
        continue;
      }

      if (y <= neck) {
        const v = (y - crown + .5) / headH;
        const extras = Math.max(0, Math.round((span(y) - cranium) / 2));
        const skull = { l: row.l + extras, r: row.r - extras };
        const facial = v > .2;
        const depth = side ? .91 : turn ? .99 : 1;
        const nose = side && cranium > 9 && v > .58 && v < .74 ? Math.max(1, Math.round(cranium * .05)) : 0;
        const center = cx + (middle(skull) - cx) * across + turn * nose * .5;
        const breadth = Math.max(1, Math.round(length(skull) * depth));
        paint(head, center, breadth + nose, (u, boundary) => {
          const x = (turn === -1 ? 1 - u : u) * (1 + nose / breadth);
          if (boundary && isEdge(at(y, row.l))) return at(y, row.l);
          if (hairUnderHat !== undefined) {
            if (boundary && outlined) return at(y,row.l);
            if (y < brim && (back || side)) return base!;
            if (y < brim) return pick(y, skull, u);
            if (y === brim && outlined) return ink;
          }
          if (!facial || base == null) return pick(y, skull, back ? 1 - u : u);
          // Only the visible portion of the face wraps toward the leading
          // edge. A profile exposes one eye, a rear quarter exposes neither.
          const start = side ? .54 : .245;
          if (!back && x >= start) {
            const t = Math.min(1, (x - start) / (1 - start));
            const a = side ? .135 + t * .35 : .075 + t * .847;
            // Stretch the side silhouette without shearing pupil rows.
            const sourceX = cx + turn * (a - .5) * (cranium - 1);
            return pick(y, skull, (sourceX - skull.l) / Math.max(1, length(skull) - 1));
          }
          const dim = .12 + .2 * Math.max(0, v - .45) + (back ? .12 : 0);
          const fringe = .84 + (ear > 2 ? .012 : .06) * Math.cos(2 * Math.PI * 3 * u);
          if (hairUnderHat) return u > 1 - dim || v > fringe ? hairUnderHat.shade : hairUnderHat.main;
          if (u > 1 - dim || v > fringe || (v > .76 && u < .08)) return shade ?? base;
          return base;
        });
        if (extras && (turn || ear > 2)) {
          const sign = turn ? [-turn] : [-1, 1];
          for (const s of sign) {
            const band = s < 0 ? { l: row.l, r: skull.l } : { l: skull.r, r: row.r };
            const pos = cx + s * (turn ? cranium * .46 : (cranium + extras - 1) * .5) * across;
            paint(head, pos, extras * (side ? 2.25 : turn ? 1.45 : 1), (u, boundary) => {
              if (turn && boundary && outlined && extras > 1) return at(y, s < 0 ? row.l : row.r);
              return pick(y, band, back ? 1 - u : u);
            });
          }
        }
        continue;
      }

      const body = { l: Math.max(row.l, Math.ceil(cx - seam)), r: Math.min(row.r, Math.floor(cx + seam)) };
      // The far sleeve is behind the shirt. The near one covers it, including
      // around the waist, where hands can extend down over the trousers.
      const sleeve = (sign: number) => {
        if (y > hands) return;
        const arm = sign < 0 ? { l: row.l, r: body.l - 1 } : { l: body.r + 1, r: row.r };
        if (length(arm) <= 0) return;
        const swing = clamp((y - neck) / (hands - neck) - .5, 0, .5);
        const pos = cx + (middle(arm) - cx) * across + turn * swing * length(arm) * .52;
        paint(armPart(sign), pos, length(arm) * (side ? 1.12 : 1), (t, boundary) => {
          const outside = at(y, sign < 0 ? arm.l : arm.r);
          if (boundary && outlined && length(arm) > 3 && isEdge(outside)) return outside;
          return pick(y, arm, back ? 1 - t : t);
        });
      };
      const drawLeg = (sign: number) => {
        const clip = y <= hands ? body : row;
        const leg = sign < 0 ? { l: clip.l, r: Math.floor(cx) } : { l: Math.ceil(cx), r: clip.r };
        while (leg.l <= leg.r && !visible(at(y, leg.l))) leg.l++;
        while (leg.r >= leg.l && !visible(at(y, leg.r))) leg.r--;
        if (leg.l > leg.r) return;
        const foot = clamp((y - bottom + unit * .115) / (unit * .045), 0, 1);
        const angle = side ? 1 : turn ? .66 : 0;
        const toe = angle * foot * length(leg) * .44;
        const pos = cx + (middle(leg) - cx) * across + turn * toe * .58;
        paint(legPart(sign), pos, length(leg) + toe, t => pick(y, leg, back ? 1 - t : t));
      };
      const near = turn === 1 ? -1 : 1;
      sleeve(-near);
      if (y <= waist && body.l <= body.r) {
        const position = (y - neck) / Math.max(1, waist - neck);
        const chest = Math.min(1, 4 * position, 5 * (1 - position));
        const breadth = side ? 1 + .18 * chest : 1;
        paint(torso, cx - (side ? turn * chest * seam * .12 : 0), length(body) * breadth, (u, boundary) => {
          const x = turn === -1 ? 1 - u : u;
          if (boundary && isEdge(at(y, row.l))) return at(y, row.l);
          // Fill the back with fabric from the tunic flanks, excluding
          // the central region where fasteners and emblems tend to sit.
          if (cloth !== undefined && (back || side) && position > .14 && position < .86) {
            if (boundary && jacketEdge !== undefined) return jacketEdge;
            return x < .13 || x > .79 || position > .78 ? cloth.shade : cloth.main;
          }
          if (back) return pick(y, body, u < .5 ? .895 - u * .15 : .105 + (1 - u) * .15);
          const t = side ? .11 + x * .095 : Math.max(.1, (x - .21) * 1.03);
          return pick(y, body, turn === 1 ? t : 1 - t);
        });
      } else {
        drawLeg(-near);
        drawLeg(near);
      }
      sleeve(near);
    }
    return map;
  }

  const maps = directions.map((_, index) => rotate(index));
  const views = maps.map(map => {
    const pixels = new Uint8ClampedArray(data.length);
    for (let i = 0; i < map.length; i++) if (map[i] >= 0) {
      const source = map[i] * 4;
      for (let k = 0; k < 3; k++) pixels[i * 4 + k] = data[source + k];
      pixels[i * 4 + 3] = 255;
    }
    return { width: w, height: h, data: pixels };
  });
  return { views, maps, planes, fit };
}
