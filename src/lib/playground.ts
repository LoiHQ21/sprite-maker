import type { Animation } from "./types";
import { directions } from "./turntable/volume";

export type Playback = { id: string; name: string; clips: Animation[] };

/** Turntable names each facing "<name>-S", "<name>-SE", etc. Keep partial
 * sets playable individually and never pair sprites from different collections. */
export function playbackOptions(animations: Animation[]): Playback[] {
  const families = new Map<string, { name: string; faces: Animation[][] }>();
  const playable = animations.filter(animation => animation.frames.length);
  for (const clip of playable) {
    const match = clip.name.trim().match(/^(.+)-(NE|NW|SE|SW|N|S|E|W)$/i);
    if (!match) continue;
    const name = match[1];
    const key = JSON.stringify([clip.workspaceId, clip.worktreeId, name]);
    const family = families.get(key) ?? { name, faces: directions.map((): Animation[] => []) };
    family.faces[directions.indexOf(match[2].toUpperCase())].push(clip);
    families.set(key, family);
  }

  const byClip = new Map<string, Playback>();
  for (const { name, faces } of families.values()) {
    // Repeated renders can have identical names. Match each direction in
    // creation order. Uneven duplicate counts are ambiguous, so leave them alone.
    const count = faces[0].length;
    if (!count || faces.some(face => face.length !== count)) continue;
    for (const face of faces) face.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (let i = 0; i < count; i++) {
      const clips = faces.map(face => face[i]);
      const entry = { id: clips[0].id, name: count === 1 ? name : `${name} (${i + 1})`, clips };
      for (const clip of clips) byClip.set(clip.id, entry);
    }
  }
  const ordered = new Map<string, Playback>();
  for (const clip of playable) {
    const entry = byClip.get(clip.id) ?? { id: clip.id, name: clip.name, clips: [clip] };
    ordered.set(entry.id, entry);
  }
  return [...ordered.values()];
}

/** Screen coordinates point down. Zero degrees faces south and +90 faces east. */
export function facingIndex(dx: number, dy: number, previous: number) {
  if (!dx && !dy) return previous;
  return (Math.round(Math.atan2(dx, dy) * 4 / Math.PI) + 8) % 8;
}

export function activeClip(item: Playback | undefined, facing: number, locked: number | null) {
  return item?.clips[locked ?? facing] ?? item?.clips[0];
}

/** Center at fit or below. When zoomed in, follow the sprite as it approaches an edge. */
export function cameraOffset(position: number, viewport: number, zoom: number) {
  const spare = viewport * (1 - zoom);
  return zoom <= 1 ? spare / 2 : Math.max(spare, Math.min(0, viewport * (.5 - position * zoom)));
}

// A static, low-resolution backdrop drawn once, independently of sprite playback.
export function drawClearing(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const { width, height } = canvas;
  let seed = 417;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function block(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function oval(x: number, y: number, w: number, h: number, color: string) {
    for (let i = -h; i <= h; i++) {
      const dx = Math.round(w * Math.sqrt(1 - i * i / (h * h)));
      block(x - dx, y + i, 2 * dx + 1, 1, color);
    }
  }
  // Break up the field with small tonal patches, grass and wildflowers.
  block(0, 0, width, height, "#467b59");
  for (let i = 0; i < 160; i++) {
    oval(random() * width, random() * height, 6 + 12 * random(), 2 + Math.floor(random() * 6),
      random() < .5 ? "#50855b" : "#3f7558");
  }
  for (let i = 0; i < 1350; i++) {
    const x = random() * width, y = random() * height;
    block(x, y, 1 + random() * 3, 1, random() < .5 ? "#5a8d60" : "#396d54");
    if (random() < .12) {
      block(x, y - 1, 1, 2, "#75a75b");
      block(x - 2, y - 1, 1, 1, "#75a75b");
      if (random() < .24) block(x, y - 2, 2, 1, random() < .5 ? "#ffc67a" : "#f5efd1");
    }
  }
  // Worn flagstones through the center of the glade.
  for (let x = -8; x < width; x += 15) {
    const y = height * .55 + Math.sin(x / 40) * 5;
    for (let j = -1; j <= 1; j++) {
      if (j && random() < .5) continue;
      const px = x + (j ? 7 : 0), py = y + j * 7, w = 7 + random() * 6;
      block(px + 1, py + 1, w - 2, 5, "#426b54");
      block(px, py + 1, w, 3, "#7b9267");
      block(px + 1, py, w - 2, 5, "#7b9267");
      block(px + 2, py, w - 5, 1, "#98a675");
    }
  }
  function pine(x: number, y: number, size: number) {
    oval(x, y + 1, size, 3, "#244c42");
    block(x - 2, y - 9, 5, 10, "#432f37");
    block(x - 2, y - 9, 2, 9, "#926445");
    for (let tier = 0; tier < 3; tier++) {
      const w = size - tier * 2, base = y - 4 - tier * 6;
      for (let j = 0; j < w + 4; j++) {
        const half = Math.floor(w * j / (w + 4)) + (j % 3 === 0 ? 1 : 0);
        const top = base - w - 4 + j;
        block(x - half, top, 2 * half + 1, 1, j > w ? "#173d3b" : "#22544a");
        if (j <= w) block(x - half, top, half + 1, 1, tier === 2 ? "#438059" : "#306950");
        if (j < w && j % 3 === 1) block(x - half, top, 2, 1, "#6b9954");
      }
    }
  }
  for (let y = 10; y <= height + 25; y += 13) {
    for (let x = 1; x < width + 8; x += 13 + random() * 10) {
      const border = Math.min(x, width - x) < 15 && Math.abs(y - height * .55) > 31;
      if (y < 26 || y > height || (border && random() > .4)) {
        pine(x, y + random() * 9, 8 + Math.floor(random() * 6));
      }
    }
  }
}
