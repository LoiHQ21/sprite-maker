import { directions } from "./volume";
import type { Frame } from "./render";

export const outputs = ["Turn", "Motion", "8-way"] as const;
export type Output = typeof outputs[number];

// A turn samples the current pose around the camera. A motion samples one
// complete period in a fixed view. Never repeat the first frame at the end.
export function planClips(frame: Frame, mode: Output, stops: number, steps: number) {
  const count = mode === "Turn" ? stops : frame.motion === "Still" ? 1 : steps;
  return (mode === "8-way" ? directions : [""]).map((suffix, index) => ({
    suffix,
    frames: Array.from({ length: count }, (_, i) => ({
      ...frame,
      yaw: mode === "8-way" ? index * 45 : mode === "Turn" ? i * 360 / stops : frame.yaw,
      phase: mode === "Turn" ? frame.phase : i / count,
    })),
  }));
}

export function encodeFrame(bytes: Uint8ClampedArray) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 4096)
    binary += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(binary);
}
