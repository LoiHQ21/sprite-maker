import type { Raster } from "./volume";

// The six saturated corners of the RGB cube are deliberately far apart.
// Keep this order in sync with garments in clothes.ts. Zero means body.
export const maskColors = ["#00ffff", "#ffff00", "#ff0000", "#00ff00", "#0000ff"];

export function maskPrompt(): string {
  const [body, hat, top, pants, shoes] = maskColors;
  return `Recolor the supplied 1024 × 1024 reference image as a flat semantic clothing mask.
Keep the identical 4-column, 2-row grid of eight views. Each cell is 256 × 512. Trace the exact original pixels of each figure in place. Preserve each silhouette, pose, facing, size, alignment, gaps and blank margins. Never move, rescale, mirror, redraw, add or delete a figure.
Replace every visible pixel, including highlights, shadows and outlines, with exactly ONE solid color for its visible part:
• Cyan ${body} — body, face, ears, exposed skin, hands, hair, beard, tail, or permanent mechanical parts.
• Yellow ${hat} — removable headwear such as hat, hood, helmet or crown. Keep ordinary hair cyan and include any badge on the hat in yellow.
• Red ${top} — shirt, tunic, jacket, sleeves, gloves, chest armor, cloak, shoulder gear or backpack. Buttons, straps and buckles belong to their garment.
• Green ${pants} — pants, shorts, skirt, belt or lower-body armor.
• Blue ${shoes} — footwear, shoes or boots. Keep bare feet cyan.
Use the same class for the same garment from all eight directions, including its back. Use only visible classes. A hidden or missing item gets no pixels. Do not invent anatomy or clothing.
Keep every background pixel and gap solid magenta #ff00ff. Crisp pixel edges only. No black outlines, shading, gradients, antialiasing, texture, text, borders, labels or legend. Output only the recolored square image.`;
}

type Box = { left: number; top: number; width: number; height: number };
type Field = Box & { stride: number; labels: Uint8Array };
type Registered = {
  view: Raster;
  box: Box;
  labels: Uint8Array;
  support: Float32Array;
  fractions: number[];
  swatches: Map<number, number[]>;
  inks: Map<number, number>;
};

function bounds(width: number, height: number, occupied: (p: number) => boolean, trim = 0): Box {
  const columns = new Uint32Array(width), rows = new Uint32Array(height);
  for (let p = 0; p < width * height; p++) if (occupied(p)) {
    columns[p % width]++;
    rows[Math.floor(p / width)]++;
  }
  function span(counts: Uint32Array) {
    let start = 0, end = counts.length, sum = 0;
    while (start < end && (sum += counts[start]) <= trim) start++;
    sum = 0;
    while (end > start && (sum += counts[end-1]) <= trim) end--;
    // Preserve a contiguous thin tip such as an antenna or a pointed hat.
    while (start > 0 && counts[start-1]) start--;
    while (end < counts.length && counts[end]) end++;
    return { start, size: end-start };
  }
  const x = span(columns), y = span(rows);
  return { left: x.start, top: y.start, width: x.size, height: y.size };
}

// Internally use one-based class indices so gaps have their own zero value.
const corner = [0, 5, 4, 1, 3, 0, 2, 0];
function decode(sheet: Raster, angle: number): Field | string {
  const { width: w, height: h, data } = sheet;
  const col = angle % 4, row = angle >> 2;
  const left = Math.floor(col*w/4), top = Math.floor(row*h/2);
  const width = Math.floor((col+1)*w/4)-left, height = Math.floor((row+1)*h/2)-top;
  const labels = new Uint8Array(width * height);
  let total = 0, colored = 0, strong = 0, edges = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = ((top+y)*w+left+x)*4;
    if (data[i+3] < 128) continue;
    const r = data[i], g = data[i+1], b = data[i+2];
    // Pick the nearest saturated corner, allowing the small channel offsets
    // common after image generation and compression. Ignore the matte.
    const code = (r>>7)*4 + (g>>7)*2 + (b>>7);
    if (code === 5) continue;
    total++;
    const label = corner[code];
    if (!label || Math.max(r,g,b)-Math.min(r,g,b) < 100) continue;
    const distance = Math.min(r,255-r)**2 + Math.min(g,255-g)**2 + Math.min(b,255-b)**2;
    if (distance > 150**2) continue;
    if (distance <= 94**2) strong++;
    const p = y*width+x;
    labels[p] = label;
    if (x && labels[p-1] && labels[p-1] !== label) edges++;
    if (y && labels[p-width] && labels[p-width] !== label) edges++;
    colored++;
  }
  if (colored < 12 || colored < width*height*.001) return "No usable mask in this cell.";
  if (colored < total*.57 || strong < colored*.35 || edges > colored*.6)
    return "The mask colors were unclear.";
  // Trim a few stray pixels before fitting the model's drawing to the art.
  const box = bounds(width, height, p => !!labels[p], Math.floor(colored*.001));
  if (box.width < 3 || box.height < 4 || colored > width*height*.82)
    return "The mask does not contain a separate figure.";
  return { ...box, stride: width, labels };
}

// Resample relative to the two silhouettes, independent of sheet margins,
// generated scale and translation. Vote rather than blend categorical colors.
function resample(field: Field, w: number, h: number) {
  const labels = new Uint8Array(w*h), support = new Float32Array(w*h);
  const votes = new Uint8Array(6);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    votes.fill(0);
    let best = 0;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const u = field.left + Math.floor((x+(i+.5)/3)*field.width/w);
      const v = field.top + Math.floor((y+(j+.5)/3)*field.height/h);
      const label = field.labels[v*field.stride+u];
      if (label && ++votes[label] > votes[best]) best = label;
    }
    labels[y*w+x] = best;
    support[y*w+x] = votes[best]/9;
  }
  return { labels, support };
}

// Align a narrow strip at a time. Search a few pixels around the predicted
// row, penalizing large shifts. Only original alpha participates in this fit,
// so the model cannot erase a hand or create pixels outside the silhouette.
function align(view: Raster, box: Box, field: Field) {
  const { width: w, height: h, left, top } = box;
  const scaled = resample(field, w, h);
  const labels = new Uint8Array(view.width*view.height);
  const support = new Float32Array(labels.length);
  const original = new Uint8Array(w*h);
  const index = (x: number, y: number) => (y+top)*view.width+x+left;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    original[y*w+x] = +!!view.data[index(x,y)*4+3];
  const rx = Math.min(5, Math.ceil(w*.08)), ry = Math.min(6, Math.ceil(h*.07));
  let covered = 0, visible = 0, predicted = 0;
  for (let y = 0; y < h; y++) {
    let best = Infinity, sx = 0, sy = 0;
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
      if (y+dy < 0 || y+dy >= h) continue;
      let cost = (Math.abs(dx)+Math.abs(dy)) * Math.max(1.5,w*.08);
      for (let row = Math.max(0,y-1); row <= Math.min(h-1,y+1) && cost < best; row++) {
        for (let x = 0; x < w; x++) {
          const occupied = x+dx >= 0 && x+dx < w && !!scaled.labels[(row+dy)*w+x+dx];
          if (!!original[row*w+x] !== occupied) cost += row === y ? 2 : 1;
        }
      }
      if (cost < best) { best = cost; sx = dx; sy = dy; }
    }
    for (let x = 0; x < w; x++) {
      const p = index(x,y), q = (y+sy)*w+x+sx;
      if (scaled.labels[y*w+x]) predicted++;
      if (!original[y*w+x]) continue;
      visible++;
      if (x+sx < 0 || x+sx >= w || !scaled.labels[q]) continue;
      labels[p] = scaled.labels[q];
      support[p] = scaled.support[q];
      covered++;
    }
  }
  return { labels, support, overlap: covered/Math.max(visible,predicted), covered };
}

// Match the same paint at a similar height. The height band distinguishes
// repeated inks in hair, boots and outlines. Each view casts at most one vote.
function swatch(view: Raster, box: Box, p: number) {
  const { data, width } = view;
  const y = Math.floor(p/width)-box.top;
  // Native figures are at most 92 rows tall on the largest 128px canvas.
  // Avoid merging neighboring rows across a narrow cuff or belt.
  const band = Math.floor(96*(y+.5)/box.height);
  const paint = ((data[p*4]>>4)<<8) | ((data[p*4+1]>>4)<<4) | (data[p*4+2]>>4);
  return paint*96 + band;
}

function register(view: Raster, field: Field): Registered | string {
  const box = bounds(view.width, view.height, p => !!view.data[4*p+3]);
  const stretch = (field.width*box.height)/(field.height*box.width);
  if (!box.width || !box.height || stretch < .46 || stretch > 2.1)
    return "The figure proportions changed too much.";
  const { labels, support, overlap, covered } = align(view,box,field);
  if (overlap < .64) return "The mask did not line up with this drawing.";
  const fractions = [0,0,0,0,0], heights = [0,0,0,0,0];
  const swatches = new Map<number, number[]>();
  const inks = new Map<number, number>();
  for (let p = 0; p < labels.length; p++) {
    if (!labels[p]) continue;
    const label = labels[p]-1;
    fractions[label]++;
    heights[label] += (Math.floor(p/view.width)-box.top+.5)/box.height;
    const key = swatch(view,box,p);
    const ink = Math.floor(key/96);
    inks.set(ink, (inks.get(ink) ?? 0) | (1 << label));
    let votes = swatches.get(key);
    if (!votes) swatches.set(key, votes = [0,0,0,0,0]);
    votes[label] += support[p];
  }
  for (let k = 0; k < 5; k++) {
    heights[k] /= Math.max(1,fractions[k]);
    fractions[k] /= covered;
  }
  if (fractions.filter(v => v > .012).length < 2) return "No separate clothing regions were found.";
  if ((fractions[1] > .04 && heights[1] > .54) ||
      (fractions[2] > .08 && (heights[2] < .16 || heights[2] > .84)) ||
      (fractions[3] > .06 && heights[3] < .4) ||
      (fractions[4] > .04 && heights[4] < .58) ||
      (fractions[2] > .08 && fractions[3] > .08 && heights[2] > heights[3]+.04))
    return "The garment positions were inconsistent.";
  return { view, box, labels, support, fractions, swatches, inks };
}

function differs(candidate: Registered, peers: Registered[]) {
  // Reject an isolated swap of the model's legend. Do not require identical
  // areas, as backpacks, long hair and hidden limbs vary with the direction.
  let different = 0;
  for (const peer of peers) {
    const delta = peer.fractions.reduce((sum,n,k) => sum + Math.abs(n-candidate.fractions[k]), 0);
    if (delta > 1.1) different++;
  }
  return different >= 3 && different >= (peers.length-1)*.8;
}

function agreement(key: number, peers: Registered[]) {
  const counts = [0,0,0,0,0];
  let total = 0;
  for (const { swatches, inks } of peers) {
    // A common outline ink can describe both a hand and the adjacent
    // belt in the same row. Never use that as evidence across views.
    const ink = inks.get(Math.floor(key/96)) ?? 0;
    if (ink & (ink-1)) continue;
    const votes = swatches.get(key);
    if (!votes) continue;
    const best = Math.max(...votes);
    if (best < .8 || best < votes.reduce((a,b) => a+b)*.78) continue;
    counts[votes.indexOf(best)]++;
    total++;
  }
  const high = Math.max(...counts);
  return high >= 3 && high >= total*.8 ? counts.indexOf(high) : -1;
}

// A collar sometimes inherits a few body pixels from the chin above. Restore
// the local garment only if this ink is exclusively clothing in most other
// views and never exclusively body. Leave shared outlines alone.
function garmentInks(peers: Registered[]) {
  const count = new Map<number,number>();
  for (const { inks } of peers) for (const [ink,classes] of inks) {
    if (classes === 1) count.set(ink,-Infinity);
    else if (!(classes & 1)) count.set(ink,(count.get(ink) ?? 0)+1);
  }
  return new Set([...count].filter(([,n]) => n >= 4 && n > peers.length/2).map(([ink]) => ink));
}

// If the model paints a button cyan in every view, same-height voting alone
// reinforces the wrong class. Gather evidence across heights too, but only
// for inks almost exclusively used on clothes. A local label and an adjacent
// model garment must both support filling an apparent hole.
function trimInks(cells: Registered[]) {
  const tally = new Map<number,{ views:number; body:number; total:number }>();
  for (const { swatches, inks } of cells) {
    for (const [ink, bits] of inks) {
      if (!tally.has(ink)) tally.set(ink,{views:0,body:0,total:0});
      if (bits & ~1) tally.get(ink)!.views++;
    }
    for (const [key,votes] of swatches) {
      const sample = tally.get(Math.floor(key/96))!;
      sample.body += votes[0];
      sample.total += votes.reduce((sum,n) => sum+n,0);
    }
  }
  return new Set([...tally].filter(([,v]) =>
    v.views >= 4 && v.total >= 24 && v.body <= .05*v.total).map(([ink])=>ink));
}

function refine(candidate: Registered, peers: Registered[], local: Uint8Array, trim: Set<number>) {
  const { view, box, labels, support } = candidate;
  const { data, width, height } = view;
  const result = new Uint8Array(labels.length);
  const clothing = garmentInks(peers);
  const consensus = new Map<number, number>();
  const votes = new Float32Array(5);
  for (let p = 0; p < labels.length; p++) {
    if (!data[p*4+3]) continue;
    votes.fill(0);
    votes[local[p]] = .12;
    if (labels[p]) votes[labels[p]-1] += support[p];
    // Snap uncertain edges and close holes using only nearby original colors.
    // Adjacent but differently colored hands and sleeves stay independent.
    const x = p%width, y = Math.floor(p/width);
    for (let j = Math.max(y-1,0); j <= Math.min(height-1,y+1); j++) {
      for (let i = Math.max(x-1,0); i <= Math.min(width-1,x+1); i++) {
        const q = j*width+i;
        if (p === q || !labels[q]) continue;
        const distance = Math.abs(data[4*p]-data[4*q]) + Math.abs(data[4*p+1]-data[4*q+1]) +
          Math.abs(data[4*p+2]-data[4*q+2]);
        if (distance <= 64) votes[labels[q]-1] += support[q]*(1-distance/80)*.16;
      }
    }
    const key = swatch(view,box,p);
    let shared = consensus.get(key);
    if (shared === undefined) {
      shared = agreement(key, peers);
      consensus.set(key, shared);
    }
    if (shared >= 0) votes[shared] += shared === local[p] ? 2.25 : 1.12;
    result[p] = votes.indexOf(Math.max(...votes));
    const ink = Math.floor(key/96);
    if (!result[p] && clothing.has(ink)) result[p] = local[p];
    if (!result[p] && trim.has(ink)) {
      const nearby = [0,0,0,0,0];
      for (let j=Math.max(0,y-2);j<=Math.min(height-1,y+2);j++) {
        for (let i=Math.max(0,x-2);i<=Math.min(width-1,x+2);i++) {
          const q = j*width+i;
          if (q !== p && labels[q]) nearby[labels[q]-1]++;
        }
      }
      const k = nearby.indexOf(Math.max(...nearby));
      if (k && nearby[k] >= 4 && (k === local[p] || nearby[k] >= 3*nearby[0])) result[p] = k;
    }
  }
  return result;
}

/** Recover editable, native-resolution masks. A bad cell only affects its own angle. */
export function recoverMasks(sheet: Raster, views: Raster[], local: Uint8Array[]): {
  masks: Uint8Array[];
  issues: string[];
  accepted: boolean[];
} {
  if (views.length !== 8 || local.length !== 8 || views.some((v,i) =>
    !v || !local[i] || v.width*v.height !== local[i].length || v.data.length !== 4*local[i].length))
    throw new Error("Supply eight drawings with matching clothing masks.");
  const valid = sheet.width >= 12 && sheet.height >= 8 && sheet.data.length === sheet.width*sheet.height*4;
  const cells = views.map((view,i) => {
    if (!valid) return "The generated sheet was unreadable.";
    const field = decode(sheet,i);
    return typeof field === "string" ? field : register(view,field);
  });
  const candidates = cells.filter((cell): cell is Registered => typeof cell !== "string");
  const issues = cells.map(cell => typeof cell === "string" ? cell :
    differs(cell,candidates) ? "These colors conflict with the other views." : "");
  const accepted = issues.map(issue => !issue);
  const usable = cells.filter((cell,i): cell is Registered => accepted[i] && typeof cell !== "string");
  const trim = trimInks(usable);
  const masks = cells.map((cell,i) => {
    if (typeof cell !== "string" && accepted[i])
      return refine(cell,usable.filter(peer => peer !== cell),local[i],trim);
    return local[i].map((label,p) => views[i].data[p*4+3] && label < 5 ? label : 0);
  });
  return { masks, issues, accepted };
}
