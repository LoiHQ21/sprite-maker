import type { Skeleton } from "./pose";
import type { Camera, View } from "./volume";

// At a compass angle we have a complete drawing, including the limbs behind
// the torso. Move whole pixel runs with the bones. This keeps eye and outline
// clusters intact and avoids switching cameras across a moving sleeve.
export function paintStride(planes: Int32Array[], front: View, size: number, cam: Camera,
  rig: Skeleton, pixels: Uint8ClampedArray, from: Int8Array, samples: Int32Array, custom?: View) {
  pixels.fill(0);
  from.fill(-1);
  samples.fill(-1);
  const torso = rig.segments[0], head = rig.segments[1];
  const rise = torso.offset.y - torso.origin.y;
  const idle = !rig.segments[2].pitch && !rig.segments[3].pitch;
  // Breathing stays legible on even a 16px figure. Keep the soles planted.
  const bounce = Math.round(idle ? rise * Math.max(1, 35 / (rig.segments[5].end.y - head.end.y)) : rise);
  const half = (size - 1) / 2;
  const far = cam.s < -1e-6 ? 1 : 0;
  const profile = Math.abs(cam.c) < .95;
  const order = profile ? [4 + far, 5 - far, 2 + far, 1, 0, 3 - far] : [4, 5, 1, 0, 2, 3];

  for (const part of order) {
    const plane = planes[part];
    const second = part % 2 ? 4 : 0;
    const start = (part < 4 ? 2 : 4) + second;
    const upper = rig.segments[start], lower = rig.segments[start + 1];
    const elbow = upper.end.y;
    let prior = -1;
    for (let row = 0; row < size; row++) {
      const y = row - half;
      let xShift = 0, yShift = bounce;
      if (part < 2) {
        // Rigid head and torso keep the original facial features and emblem.
        const lean = part ? (rig.neck - rig.hips) * .5 * Math.sin(torso.pitch)
          : head.offset.z + (head.end.y - rig.neck) * .65 * Math.sin(head.pitch);
        xShift = Math.round(lean * cam.s);
      } else {
        if (idle && part >= 4 && y >= elbow) yShift = 0;
        const bone = y < elbow ? upper : lower;
        const d = y - bone.origin.y;
        xShift = Math.round((bone.offset.z + d * Math.sin(bone.pitch)) * cam.s);
        // Hold widths through the swing and keep a visible leading shoe,
        // even when the knee points almost straight at the camera.
        const shorten = (bone.origin.y + torso.offset.y - torso.origin.y - bone.offset.y)
          + d * (1 - Math.cos(bone.pitch));
        const extent = upper.end.y - upper.origin.y;
        yShift -= Math.round(Math.max(0, Math.min(extent * .8, shorten * .7)));
        // A small vertical stride reads as forward motion from the front and back.
        if (!idle && part >= 4) yShift += Math.round(
          cam.c * Math.sin(upper.pitch) * Math.max(0, y - upper.origin.y) * .4);
      }
      const destY = row + yShift;
      if (destY < 0 || destY >= size) continue;
      for (let x = 0; x < size; ++x) {
        const address = plane[row * size + x];
        const col = x + xShift;
        if (address < 0 || col < 0 || col >= size) continue;
        const hidden = custom && address >= size * size;
        const source = custom && !hidden ? custom : front;
        const src = hidden ? address - size * size : address;
        for (let r = prior < 0 ? destY : Math.min(prior + 1, destY); r <= destY; ++r) {
          const dst = r * size + col;
          // A hidden sample fills a newly exposed gap only. It must never
          // paint over a pixel supplied by this facing.
          if (hidden && from[dst] === custom.index) continue;
          from[dst] = source.index;
          samples[dst] = src;
          for (let c = 0; c < 4; ++c) pixels[dst * 4 + c] = source.pixels[src * 4 + c];
        }
      }
      prior = destY;
    }
  }
}
