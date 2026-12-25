import { describe, expect, test } from "bun:test";
import { registerPlanes } from "../src/lib/turntable/ai-planes";
import { synthesize } from "../src/lib/turntable/facings";
import { fitSkeleton } from "../src/lib/turntable/pose";
import { drawFrame } from "../src/lib/turntable/preview";
import { render } from "../src/lib/turntable/render";
import { buildFacings, defaultPrep, prepare, replaceCut, replaceView, saveCut } from "../src/lib/turntable/single";
import { inks, reconstruct, type Raster } from "../src/lib/turntable/volume";
import { ranger } from "./fixtures/ranger";

const size = 48, count = size * size;
const settings = { ...defaultPrep, size };
const front = prepare(ranger(),settings);
const local = synthesize(front);
const frontLabels = new Uint8Array(count).fill(3);
const ownLabels = new Uint8Array(count).fill(2);
const start = saveCut(settings,front,frontLabels);

function custom(view: Raster): Raster {
  const data = view.data.slice();
  // Alter the hair, give the silhouette a one-pixel crest, and leave a
  // transparent cutout. No changes to the original front palette.
  for (let i = 0; i < count*4; i += 4) {
    if (data[i] === 160 && data[i+1] === 71) data.set([51,85,162],i);
  }
  data.set([255,207,40,255], (10*size+24)*4);
  data.fill(0,(13*size+24)*4,(13*size+25)*4);
  return { width:size, height:size, data };
}

const edited = local.views.map(custom);
let saved = start;
for (let i = 1; i < 8; i++) {
  saved = replaceView(saved,i,edited[i]);
  saved = replaceCut(saved,i,edited[i],ownLabels,"ai");
}
const facings = buildFacings(front,frontLabels,[],saved);
const model = reconstruct(facings,size,0);
const fit = fitSkeleton(model);

describe("custom stride planes", () => {
  test("assigns one owner to every new pixel and retains only hidden front samples behind that drawing", () => {
    const i = 2, layers = local.planes[i], raw = layers.map(layer => layer.slice());
    const result = registerPlanes(edited[i], local.maps[i], layers);
    expect(layers).toEqual(raw);
    expect(result[0][10*size+24]).toBe(10*size+24);
    let hidden = 0;
    for (let p = 0; p < count; ++p) {
      const owners = result.filter(layer => layer[p] === p);
      expect(owners.length).toBe(edited[i].data[p*4+3] ? 1 : 0);
      for (const [part, layer] of result.entries()) {
        const src = layer[p];
        if (src === -1 || src === p) continue;
        expect(src).toBe(count + layers[part][p]);
        expect(front.data[(src-count)*4+3]).toBe(255);
        expect(edited[i].data[p*4+3]).toBe(255);
        hidden++;
      }
    }
    expect(hidden).toBeGreaterThan(20);
  });

  test("the neutral idle and rest pose equal the edited drawing byte for byte in all seven new angles", () => {
    for (let i = 1; i < 8; i++) {
      expect(facings[i].fabric?.ownPlanes).toBe(true);
      for (const motion of ["Still","Idle"] as const) {
        const frame = render(model,{ motion, fit, yaw:i*45, tilt:0, phase:0 });
        expect(frame.pixels).toEqual(edited[i].data.slice());
        expect(frame.samples.every((src,p) => src === (edited[i].data[p*4+3] ? p : -1))).toBe(true);
        expect(frame.from.every((angle,p) => angle === (edited[i].data[p*4+3] ? i : -1))).toBe(true);
      }
    }
  });

  test("walking and running expose the far limbs with correct source indices, colors and garment masks", () => {
    for (const motion of ["Walk","Run"] as const) for (const direction of [2,6]) {
      let exposed = 0;
      const frames = new Set<string>();
      for (let step = 0; step < 8; step++) {
        const frame = { motion, fit, yaw:direction*45, tilt:0, phase:step/8 };
        const { pixels, from, samples } = render(model,frame);
        const sources = render(model,frame,"Sources");
        const isolated = drawFrame(model,{ ...frame, clothing:{ hidden:1<<2, dyes:[] } },[],"Gear");
        const bitmap = new Uint32Array(pixels.buffer);
        const primary = new Uint32Array(edited[direction].data.buffer);
        const hidden = new Uint32Array(front.data.buffer);
        frames.add(bitmap.join());
        expect(sources.from).toEqual(from);
        expect(sources.samples).toEqual(samples);
        expect(from.some(i => i===direction)).toBe(true);
        expect(bitmap.every((pixel,p) => {
          const angle = from[p], src = samples[p];
          if (!pixel) return angle===-1 && src===-1;
          if (angle!==direction && angle!==0) return false;
          const swatch = (sources.pixels[p*4]<<16) | (sources.pixels[p*4+1]<<8) | sources.pixels[p*4+2];
          if (swatch !== parseInt(inks[angle].slice(1),16)) return false;
          if (!angle) exposed++;
          return (angle ? primary : hidden)[src] === pixel && isolated.pixels[p*4+3] === (angle ? 0 : 255);
        })).toBe(true);
      }
      expect(exposed).toBeGreaterThan(0);
      expect(frames.size).toBeGreaterThan(3);
    }
  });

  test("uses a supplied angle's own pixels after mask edits and preserves prior behavior without a mask", () => {
    const supplied = [null,null,edited[2]];
    const cut = replaceCut(start,2,edited[2],ownLabels,"manual");
    const raw = buildFacings(front,frontLabels,supplied,start);
    const masked = buildFacings(front,frontLabels,supplied,cut);
    expect(raw[2].fabric?.planes).toBeUndefined();
    expect(masked[2].fabric?.ownPlanes).toBe(true);
    expect(masked[3].fabric?.ownPlanes).toBeUndefined();
    expect(masked[3].fabric?.planes).toEqual(local.planes[3]);
  });
});
