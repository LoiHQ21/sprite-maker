import { describe, expect, test } from "bun:test";
import { ranger } from "./fixtures/ranger";
import { planClips } from "../src/lib/turntable/clips";
import { drawFrame } from "../src/lib/turntable/preview";
import { fitSkeleton, motions } from "../src/lib/turntable/pose";
import { defaultPrep, loadCut, prepare, restoreFacings, saveCut, suggestedSize, pieces } from "../src/lib/turntable/single";
import { directions, reconstruct, type Sources } from "../src/lib/turntable/volume";
import { loadLayers, newLayer } from "../src/lib/turntable/wardrobe";

const original = ranger();
const settings = { ...defaultPrep, size: suggestedSize(original) };
const front = prepare(original, settings);
const mask = loadCut(front);
const saved = saveCut(settings, front, mask);
const sources: Sources = [original, ...Array(7).fill(null)];
const model = reconstruct(restoreFacings(sources, saved), settings.size, 0);
const start = { yaw: 0, tilt: 0, motion: "Walk" as const, phase: 0, fit: fitSkeleton(model) };
const pixels = (data: Uint8ClampedArray) => new Uint32Array(data.buffer);
const colors = new Set(pixels(original.data));
const binary = (v: Uint8ClampedArray) => v.every((c,i) => i % 4 !== 3 || !c || c === 255);

describe("single drawing to game assets", () => {
  test("chooses enough space to preserve the original and keeps replacement views", () => {
    expect(settings.size).toBe(48);
    expect(pixels(front.data).filter(Boolean)).toEqual(pixels(original.data).filter(Boolean));
    expect(model.views.map(v => v.index)).toEqual(directions.map((_,i) => i));
    expect(pieces(model.views)).toBe(28);
    const custom = ranger();
    const i = custom.data.findIndex((v,j) => j%4===3 && !!v);
    custom.data[i-2] = 240;
    const set = sources.slice();
    set[4] = custom;
    const rebuilt = restoreFacings(set, saved);
    expect(rebuilt[4].data).toEqual(prepare(custom, settings).data);
    expect(rebuilt[4].fabric?.planes).toBeUndefined();
    expect(rebuilt[0].data).toEqual(front.data);
  });

  test("mask edits survive a settings round trip and changing the original refits it", () => {
    const painted = mask.map(id => id===2 ? 1 : id);
    const data = JSON.parse(JSON.stringify(saveCut(settings, front, painted)));
    expect(loadCut(front, data)).toEqual(painted);
    expect(loadCut(front, {...data,labels:"corrupt"})).toEqual(mask);
    const updated = { ...front, data:front.data.slice() };
    updated.data[updated.data.findIndex(n=>n>0)] ^= 8;
    expect(loadCut(updated, data)).toEqual(loadCut(updated));
    const rebuilt = restoreFacings(sources, data);
    expect(pieces(rebuilt)).toBe(26);
    expect(original.data).toEqual(ranger().data);
  });

  test("all eight walks reuse only native palette entries and have distinct strides", () => {
    const rows = planClips(start, "8-way", 8, 12);
    const first = new Set<string>();
    for (const row of rows) {
      const frames = row.frames.map(frame=>drawFrame(model, frame, [], "Dressed").pixels);
      expect(frames.every(p => binary(p) && pixels(p).every(c=>colors.has(c)))).toBeTrue();
      expect(new Set(frames.map(p=>p.join())).size).toBeGreaterThan(3);
      first.add(frames[0].join());
    }
    expect(first.size).toBe(8);
  });

  test("every facing and a tilted turn keep binary coverage for all motions", () => {
    for (const motion of motions) for (const yaw of [...directions.map((_,i)=>45*i), 33.75]) {
      const frame = {...start, motion, yaw, tilt:yaw===33.75?14:0, phase:.37};
      const p = drawFrame(model, frame, [], "Dressed").pixels;
      expect(p.some(Boolean) && binary(p) && pixels(p).every(c=>colors.has(c))).toBeTrue();
    }
  });

  test("a neutral body and isolated garments plus the visible equipment recompose exactly", async () => {
    const layers = await loadLayers([newLayer("Shield",undefined,"shield"),newLayer("Saber",undefined,"saber")],[]);
    for (const motion of ["Walk","Still","Strike"] as const) for (const yaw of [0,45,90,180,270,312]) {
      const dyes = ["","","#ff0000"];
      const pose = {...start, yaw, motion, phase:.31, clothing:{hidden:0,dyes}};
      const dressed = drawFrame(model, pose, layers, "Dressed").pixels;
      const body = drawFrame(model, pose, layers, "Body").pixels;
      const merged = pixels(body);
      for (const id of [2,3,4,0]) {
        const clothing = {hidden:30 & ~(1<<id),dyes};
        const piece = drawFrame(model, {...pose,clothing}, id ? [] : layers, "Gear").pixels;
        expect(binary(piece)).toBeTrue();
        pixels(piece).forEach((color,i)=>{ if(color) merged[i]=color; });
      }
      expect(body).toEqual(dressed);
    }
  });
});
