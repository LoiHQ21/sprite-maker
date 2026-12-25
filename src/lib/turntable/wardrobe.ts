import { detectGrid } from "./pixel-grid";
import type { Asset } from "../types";
import { transform, type Skeleton } from "./pose";
import { emptySlots, loadSources, type Slot } from "./sources";
import { directions, project, wrap, type Camera, type Raster, type Sources } from "./volume";

export const anchors = ["Head", "Chest", "Back", "Hips", "Left hand", "Right hand", "Left foot", "Right foot"] as const;
type Anchor = typeof anchors[number];
type Sample = "shield" | "saber";

// Positions and longest edge are percentages of the frame, so a 32px setup
// stays aligned when rendered at 128px. The top entry is drawn on top.
export type Layer = {
  id: string; name: string; visible: boolean; slots: Slot[]; preset?: Sample;
  anchor: Anchor; depth: "auto" | "front" | "back"; mirror: boolean; follow?: boolean;
  x: number; y: number; scale: number;
};
export type LoadedLayer = Layer & { sources: Sources };

export function isLayer(value: unknown): value is Layer {
  if (!value || typeof value !== "object") return false;
  const layer = value as Layer;
  return typeof layer.id === "string" && !!layer.id && typeof layer.name === "string" &&
    typeof layer.visible === "boolean" && typeof layer.mirror === "boolean" &&
    (layer.follow === undefined || typeof layer.follow === "boolean") &&
    anchors.includes(layer.anchor) && ["auto", "front", "back"].includes(layer.depth) &&
    [layer.scale, layer.x, layer.y].every(Number.isFinite) && layer.scale > 0 && layer.scale <= 150 &&
    Math.abs(layer.x) <= 100 && Math.abs(layer.y) <= 100 &&
    Array.isArray(layer.slots) && layer.slots.length === directions.length &&
    (layer.preset === undefined ? layer.slots.some(Boolean) : ["saber", "shield"].includes(layer.preset)) &&
    layer.slots.every(slot => slot === null || (slot && typeof slot.assetId === "string" &&
      [slot.columns, slot.rows, slot.cell].every(Number.isSafeInteger) &&
      slot.columns > 0 && slot.rows > 0 && slot.cell >= 0 && slot.cell < slot.columns * slot.rows &&
      (slot.mirror === undefined || typeof slot.mirror === "boolean")));
}

export function newLayer(name: string, slots: Slot[] = emptySlots(), preset?: Sample): Layer {
  return {
    id: crypto.randomUUID(), name, visible: true, slots, preset,
    anchor: preset === "shield" ? "Left hand" : preset === "saber" ? "Right hand" : "Head",
    x: 0, y: preset === "saber" ? -12 : 0, scale: preset === "shield" ? 26 : 34,
    depth: "auto", mirror: false, follow: false,
  };
}

// Original sample gear for trying attachments before importing artwork.
function sprite(rows: string[]): Raster {
  const palette = ["000000", "211f36", "8b4860", "ff9458", "ffda7b", "fff5c0",
    "85304f", "e04950", "ff7660", "185674", "28c4c6", "c4fff6"];
  const data = new Uint8ClampedArray(rows.join("").length * 4);
  Array.from(rows.join("")).forEach((pixel, i) => {
    if (pixel === ".") return;
    const rgb = parseInt(palette[parseInt(pixel, 16)], 16);
    data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], i * 4);
  });
  return { width: rows[0].length, height: rows.length, data };
}

const samples = {
  shield: sprite([
    ".....111.....",
    "...1154511...",
    ".11543834511.",
    "1543888777341",
    "1438874777631",
    "1438745477631",
    "143745b547631",
    "1436745477631",
    ".13677477621.",
    ".14677776631.",
    "..136776631..",
    "...1366631...",
    "....13431....",
    ".....131.....",
    "......1......",
  ]),
  saber: sprite([
    "...1...",
    "..1b1..",
    "..1ba1.",
    ".1bba1.",
    ".1ba91.",
    ".1ba91.",
    ".1ba91.",
    ".1ba91.",
    ".1ba91.",
    ".1ba91.",
    ".1ba91.",
    ".1ba91.",
    "11ba911",
    "1411141",
    "1547431",
    ".13331.",
    "..121..",
    "..141..",
    "..121..",
    "..141..",
    "...1...",
  ]),
};

// Center the visible part of the artwork, even when a gear sprite occupies
// only a small corner of a character-sized cell. Bound retained texture memory.
export function trimGear(image: Raster): Raster {
  let left = image.width, top = image.height, right = 0, bottom = 0;
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] < 64) continue;
    const x = (i >> 2) % image.width, y = Math.floor((i >> 2) / image.width);
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.min(y, top);
    bottom = Math.max(y, bottom);
  }
  const w = right - left + 1, h = bottom - top + 1;
  if (w < 1 || h < 1) throw new Error("The selected piece is empty.");
  const ratio = Math.min(1 / Math.max(1, detectGrid(image)), 256 / Math.max(w, h));
  const width = Math.max(1, Math.round(w * ratio)), height = Math.max(1, Math.round(h * ratio));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = top + Math.floor((y + .5) * h / height);
    for (let x = 0; x < width; x++) {
      const src = (row * image.width + left + Math.floor((x + .5) * w / width)) * 4;
      data.set(image.data.subarray(src, src + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

// Controls replace the layer while retaining its slot list. Reuse decoded
// artwork during slider drags, and release it when those slots are replaced.
const cache = new WeakMap<Slot[], { key: string; task: Promise<Sources> }>();
async function artwork({ slots, preset }: Layer, assets: Asset[]): Promise<Sources> {
  if (preset === "saber" || preset === "shield") return [samples[preset]];
  if (!Array.isArray(slots) || slots.length !== directions.length || !slots.some(Boolean))
    throw new Error("Assign at least one gear view.");
  const key = JSON.stringify(slots.map(slot => {
    if (!slot) return null;
    const file = assets.find(asset => asset.id === slot.assetId);
    return [slot, file?.path, file?.fileSize, file?.createdAt];
  }));
  const previous = cache.get(slots);
  if (previous?.key === key) return previous.task;
  const task = loadSources(slots, assets).then(views => views.map(image => image && trimGear(image)));
  cache.set(slots, { key, task });
  try {
    return await task;
  } catch (error) {
    if (cache.get(slots)?.task === task) cache.delete(slots);
    throw error;
  }
}

export async function loadLayers(layers: Layer[], assets: Asset[]): Promise<LoadedLayer[]> {
  return Promise.all(layers.filter(layer => layer.visible).map(async layer => {
    try {
      return { ...layer, sources: await artwork(layer, assets) };
    } catch (error) {
      throw new Error(`${layer.name} — ${error instanceof Error ? error.message : String(error)}`);
    }
  }));
}

function attach(anchor: Anchor, rig: Skeleton, cam: Camera) {
  const torso = rig.segments[0];
  if (anchor === "Chest" || anchor === "Back" || anchor === "Hips") {
    const y = anchor === "Hips" ? rig.hips : (rig.neck + rig.hips) / 2;
    const z = anchor === "Back" ? -(rig.hips - rig.neck) / 2 : 0;
    return { point: transform({ x: 0, y, z }, torso), bone: torso, behind: anchor === "Back" && cam.c > 0 };
  }
  // The terminal segment of each limb ends at its hand or foot.
  const part = { Head: 1, "Left hand": 3, "Right hand": 4, "Left foot": 5, "Right foot": 6 }[anchor];
  const bone = rig.segments.findLast(segment => segment.part === part) ?? rig.segments[1];
  const point = transform(bone.end, bone);
  // Use the horizontal camera axis. Tilting down must not hide both boots.
  const behind = part !== 1 && point.z * cam.c - point.x * cam.s < -.01;
  return { point, behind, bone };
}

function swing(bone: Skeleton["segments"][number], cam: Camera) {
  // Project pitch and roll onto the viewing axis. This avoids sudden flips
  // when a bone points into the camera. Held tools point up from the grip
  // and swing outwards with the hand as the arm extends.
  const angle = (bone.roll * cam.c - bone.pitch * cam.s) * cam.ct;
  return bone.part === 3 || bone.part === 4 ? -angle : angle;
}

function nearestView(views: Sources, yaw: number) {
  let best: Raster | null = null;
  let gap = Infinity;
  for (const [index, view] of views.entries()) {
    const delta = Math.abs(wrap(yaw - index * 45 + 180) - 180);
    if (view && delta < gap) { gap = delta; best = view; }
  }
  return best;
}

function stamp(pixels: Uint8ClampedArray, size: number, image: Raster, layer: Layer,
  anchor: { x: number; y: number }, behind: boolean, angle: number, occluders?: Int8Array) {
  const scale = size * layer.scale / (100 * Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale)), h = Math.max(1, Math.round(image.height * scale));
  const c = Math.cos(angle), s = Math.sin(angle);
  // Rotate offsets with the artwork so the pivot stays at the joint.
  const cx = Math.round(anchor.x + (layer.x * c - layer.y * s) * size / 100 - w / 2) + w / 2;
  const cy = Math.round(anchor.y + (layer.y * c + layer.x * s) * size / 100 - h / 2) + h / 2;
  const halfW = (Math.abs(c * w) + Math.abs(s * h)) / 2;
  const halfH = (Math.abs(c * h) + Math.abs(s * w)) / 2;
  for (let y = Math.max(0, Math.floor(cy - halfH)); y < Math.min(size, cy + halfH); y++) {
    for (let x = Math.max(0, Math.floor(cx - halfW)); x < Math.min(size, cx + halfW); x++) {
      const dx = x + .5 - cx, dy = y + .5 - cy;
      const column = Math.floor((dx * c + dy * s + w / 2) * image.width / w);
      const row = Math.floor((dy * c - dx * s + h / 2) * image.height / h);
      if (column < 0 || column >= image.width || row < 0 || row >= image.height) continue;
      const src = (row * image.width + (layer.mirror ? image.width - 1 - column : column)) * 4;
      const dst = (y * size + x) * 4;
      // One sample per logical pixel, including rotated clothing. Preserve
      // occlusion when exporting the gear overlay without the body.
      if (image.data[src + 3] < 128 ||
        (behind && (pixels[dst + 3] || (occluders && occluders[dst / 4] >= 0)))) continue;
      for (let c = 0; c < 3; c++) pixels[dst + c] = image.data[src + c];
      pixels[dst + 3] = 255;
    }
  }
}

export function dress(pixels: Uint8ClampedArray, layers: LoadedLayer[], rig: Skeleton,
  cam: Camera, size: number, yaw: number, occluders?: Int8Array): void {
  // Rear pieces go under the existing alpha, nearest first. Front pieces go
  // over it in reverse order. This also works on a transparent outfit pass.
  for (const rear of [true, false]) {
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[rear ? i : layers.length - 1 - i];
      if (!layer.visible) continue;
      const { point, behind, bone } = attach(layer.anchor, rig, cam);
      if ((layer.depth === "auto" ? behind : layer.depth === "back") !== rear) continue;
      const view = nearestView(layer.sources, yaw);
      if (view) stamp(pixels, size, view, layer, project(point, cam, size), rear, layer.follow ? swing(bone, cam) : 0, occluders);
    }
  }
}
