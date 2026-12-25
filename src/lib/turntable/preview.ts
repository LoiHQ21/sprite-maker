import { shadeClothing } from "./fabric";
import { project, type Volume } from "./volume";
import { render, voxelPoint, type Frame, type Pass } from "./render";
import { segmentAt, skin, transform } from "./pose";
import { dress, type LoadedLayer } from "./wardrobe";

export type Outfit = "Dressed" | "Body" | "Gear";
export function drawFrame(model: Volume, frame: Frame, layers: LoadedLayer[], outfit: Outfit, pass: Pass = "Color", part = 0) {
  const result = render(model, frame, pass, part);
  if (pass === "Color") {
    if (model.views[0]?.fabric || outfit === "Gear")
      shadeClothing(model, result.pixels, result.from, result.samples, frame.clothing, outfit);
    if (!part && outfit !== "Body")
      dress(result.pixels, layers, result.rig, result.cam, model.size, frame.yaw,
        outfit === "Gear" ? result.from : undefined);
  }
  return result;
}

export function putPixels(canvas: HTMLCanvasElement, pixels: Uint8ClampedArray, size: number) {
  if (canvas.width !== size) canvas.width = size;
  if (canvas.height !== size) canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const data = ctx.createImageData(size, size);
  data.data.set(pixels);
  ctx.putImageData(data, 0, 0);
}

export function drawOverlay(canvas: HTMLCanvasElement, result: ReturnType<typeof render>, size: number, bones: boolean, marker: number) {
  const { rig, cam } = result;
  const ctx = canvas.getContext("2d")!;
  const scale = canvas.width / size;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  function dot(x: number, y: number, color: string, radius: number) {
    ctx.beginPath();
    ctx.arc(x * scale, y * scale, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#102127";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (bones) for (const segment of rig.segments) {
    const a = project(segment.offset, cam, size);
    const b = project(transform(segment.end, segment), cam, size);
    const color = ["#cff162", "#ffb961", "#66e6ff"][segment.part < 3 ? 0 : segment.part % 2 + 1];
    ctx.beginPath();
    ctx.moveTo(a.x * scale, a.y * scale);
    ctx.lineTo(b.x * scale, b.y * scale);
    ctx.strokeStyle = "#102127";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    dot(a.x, a.y, color, 8);
    dot(b.x, b.y, color, 8);
  }
  if (marker >= 0) {
    const pos = voxelPoint(marker, size);
    const tracked = project(skin(pos, rig, segmentAt(rig, pos.x, pos.y)), cam, size);
    const axis = project({ x: 0, y: tracked.y, z: 0 }, cam, size);
    ctx.strokeStyle = "#ff528d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(axis.x * scale, axis.y * scale);
    ctx.lineTo(tracked.x * scale, tracked.y * scale);
    ctx.stroke();
    dot(tracked.x, tracked.y, "#ff528d", 12);
  }
}
