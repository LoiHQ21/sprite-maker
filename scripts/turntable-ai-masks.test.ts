import { describe, expect, test } from "bun:test";
import { contactSheet } from "../src/lib/turntable/ai-guide";
import { maskColors, maskPrompt, recoverMasks } from "../src/lib/turntable/ai-masks";
import { segmentClothes } from "../src/lib/turntable/clothes";
import { synthesize } from "../src/lib/turntable/facings";
import { mannequin, standardBody } from "../src/lib/turntable/mannequin";
import type { Raster } from "../src/lib/turntable/volume";
import { ranger } from "./fixtures/ranger";

function rgb(color: string) {
  return [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
}
const paints = maskColors.map(rgb);
type Paint = (angle: number, label: number, x: number, y: number) => number[] | null;

// Make a mock model response in memory, including independent position and
// scale drift in each cell. Labels are independent of the local classifier.
function sheet(views: Raster[], labels: Uint8Array[], paint: Paint = (_,k) => paints[k], bend = false) {
  const width = 1024, height = 1024;
  const data = new Uint8ClampedArray(width*height*4);
  for (let p = 0; p < data.length; p+=4) data[p] = data[p+2] = data[p+3] = 255;
  views.forEach((view,i) => {
    const sx = Math.floor(212/view.width) + i%2;
    const sy = Math.floor(230/view.width) + i%3;
    const left = (i%4)*256 + Math.floor((256-view.width*sx)/2) + 3*(i-4);
    const top = (i>>2)*512 + Math.floor((512-view.height*sy)/2) - 8*(i-4);
    for (let p = 0; p < labels[i].length; p++) {
      if (!view.data[p*4+3]) continue;
      const x = p%view.width, y = Math.floor(p/view.width);
      const ink = paint(i,labels[i][p],x,y);
      if (!ink) continue;
      const shift = bend && y >= 15 && y < 21 ? sx : 0;
      for (let v = 0; v < sy; v++) for (let u = 0; u < sx; u++) {
        const j = ((top+y*sy+v)*width+left+x*sx+u+shift)*4;
        data.set([...ink,255],j);
      }
    }
  });
  return { width, height, data };
}

function label(view: Raster, classify: (x: number, y: number) => number) {
  return Uint8Array.from({length:view.width*view.height}, (_,p) =>
    view.data[4*p+3] ? classify(p%view.width,Math.floor(p/view.width)) : 0);
}
function rangerLabels(view: Raster) {
  return label(view,(x,y) => y < 6 ? 1 : y < 14 || ((y === 19 || y === 20) && (x < 6 || x > 14))
    ? 0 : y < 20 ? 2 : y < 24 ? 3 : 4);
}
function score(view: Raster, mask: Uint8Array, truth: Uint8Array) {
  let total = 0, correct = 0;
  for (let p = 0; p < mask.length; p++) {
    if (!view.data[4*p+3]) {
      if (mask[p]) throw Error("Mask leaked outside the source.");
      continue;
    }
    total++;
    if (mask[p] === truth[p]) correct++;
  }
  return correct/total;
}

describe("AI clothing mask recovery", () => {
  test("the editing prompt and decoder share one unambiguous label palette", () => {
    const prompt = maskPrompt();
    expect(maskColors).toHaveLength(5);
    expect(new Set([...maskColors,"#ff00ff"]).size).toBe(6);
    for (const color of [...maskColors,"#ff00ff"]) expect(prompt).toContain(color);
    expect(prompt).toContain("4-column");
    expect(prompt).toContain("2-row");
  });

  test("registers eight translated and independently scaled views on the original alpha", () => {
    const views = mannequin(standardBody);
    const truth = views.map(view => label(view,(_,y) => y < 39 ? 0 : y < 53 ? 2 : y < 60 ? 3 : 4));
    const local = truth.map(mask => new Uint8Array(mask.length));
    const input = sheet(views,truth);
    const before = views[0].data.slice();
    const { masks, accepted, issues } = recoverMasks(input,views,local);
    expect(issues).toEqual(Array(8).fill(""));
    expect(accepted.every(Boolean)).toBe(true);
    for (let i = 0; i < 8; i++) {
      expect(score(views[i],masks[i],truth[i])).toBeGreaterThan(.99);
      expect(masks[i]).toBeInstanceOf(Uint8Array);
      expect(local[i].some(Boolean)).toBe(false);
    }
    expect(views[0].data).toEqual(before);
  });

  test("reads five classes despite altered colors and small local shifts", () => {
    const { views } = synthesize(ranger());
    const truth = views.map(rangerLabels);
    const input = sheet(views,truth,(_,k) => paints[k].map(c => c ? 216 : 29),true);
    input.data.set([255,0,0,255],0); // isolated speck at the cell boundary
    const result = recoverMasks(input,views,views.map(segmentClothes));
    expect(result.issues).toEqual(Array(8).fill(""));
    for (let i = 0; i < 8; i++) {
      expect(score(views[i],result.masks[i],truth[i])).toBeGreaterThan(.93);
      expect(new Set(result.masks[i]).size).toBe(5);
    }
  });

  test("the actual contact sheet round-trips every native ranger pixel", () => {
    const { views } = synthesize(ranger());
    const truth = views.map(rangerLabels);
    const encoded = views.map((view,i) => {
      const data = view.data.slice();
      for (let p = 0; p < truth[i].length; p++) if (data[p*4+3]) data.set(paints[truth[i][p]],p*4);
      return { ...view, data };
    });
    const result = recoverMasks(contactSheet(encoded),views,views.map(segmentClothes));
    expect(result.issues).toEqual(Array(8).fill(""));
    expect(result.masks).toEqual(truth);
  });

  test("a wrong legend in one otherwise clean mask does not contaminate its neighbors", () => {
    const views = Array.from({length:8},ranger);
    const truth = views.map(rangerLabels);
    const local = views.map(segmentClothes);
    const input = sheet(views,truth,(i,k,_,y) => paints[i !== 3 ? k : y <= 3 ? 1 : 2]);
    const result = recoverMasks(input,views,local);
    expect(result.accepted).toEqual([true,true,true,false,true,true,true,true]);
    expect(result.masks[3]).toEqual(local[3]);
    expect(result.masks[4]).toEqual(truth[4]);
  });

  test("repairs a mislabeled color patch using matching paint across other directions", () => {
    const views = Array.from({length:8},ranger);
    const truth = views.map(rangerLabels);
    const input = sheet(views,truth,(angle,k,x,y) =>
      angle === 2 && x >= 10 && x <= 11 && y >= 16 && y <= 17 ? paints[3] : paints[k]);
    const local = truth.map(v => v.slice());
    const result = recoverMasks(input,views,local);
    expect(result.accepted[2]).toBe(true);
    for (const y of [16,17]) for (const x of [10,11]) {
      const p = y*views[2].width+x;
      expect(result.masks[2][p]).toBe(2);
    }
    result.masks[2].fill(0);
    expect(local).toEqual(truth);
  });

  test("removes body color spilling onto the ranger's blue collar without moving the neck", () => {
    const views = Array.from({length:8},ranger);
    const truth = views.map(rangerLabels);
    const input = sheet(views,truth,(i,k,x,y) =>
      i < 3 && y === 14 && x >= 8 && x <= 13 ? paints[0] : paints[k]);
    const result = recoverMasks(input,views,views.map(segmentClothes));
    expect(result.accepted.every(Boolean)).toBe(true);
    for (let i = 0; i < 3; i++) {
      const offset = views[i].width*14;
      expect([...result.masks[i].slice(offset+8,offset+14)]).toEqual([2,2,0,0,2,2]);
    }
  });

  test("falls back per cell for omissions, one-color, off-palette and nonsensical predictions", () => {
    const views = Array.from({length:8},ranger);
    const truth = views.map(rangerLabels);
    const local = views.map(segmentClothes);
    const input = sheet(views,truth,(i,k,x,y) => {
      if (i === 1) return null;
      if (i === 2) return paints[0];
      if (i === 3) return [116,108,78];
      if (i === 4) return paints[k === 1 ? 4 : k === 4 ? 1 : k];
      if (i === 5 && y > 8) return null;
      if (i === 6) return paints[(x+y)%5];
      return paints[k];
    });
    const { masks, accepted, issues } = recoverMasks(input,views,local);
    expect(accepted).toEqual([true,false,false,false,false,false,false,true]);
    for (let i = 1; i < 7; i++) {
      expect(issues[i].length).toBeGreaterThan(0);
      expect(masks[i]).toEqual(local[i]);
      expect(masks[i]).not.toBe(local[i]);
    }
    expect(masks[0][3*views[0].width+10]).toBe(1);
    expect(masks[7][3*views[7].width+10]).toBe(1);
  });

  test("an unreadable sheet preserves editable local masks and bad source dimensions fail explicitly", () => {
    const views = Array.from({length:8},ranger);
    const local = views.map(segmentClothes);
    const blank = {width:0,height:0,data:new Uint8ClampedArray()};
    const result = recoverMasks(blank,views,local);
    expect(result.masks).toEqual(local);
    expect(result.accepted.some(Boolean)).toBe(false);
    expect(result.issues.every(Boolean)).toBe(true);
    expect(() => recoverMasks(blank,views.slice(1),local)).toThrow("eight");
    local[3] = new Uint8Array(5);
    expect(() => recoverMasks(blank,views,local)).toThrow("matching");
  });
});

test("repeated button holes stay on the jacket even when the model paints them as body in every direction", () => {
  const views = Array.from({length:8},ranger);
  const truth = views.map(rangerLabels);
  for (const v of views) {
    for (let p=0; p<v.width*v.height; p++) {
      if (v.data[p*4+3] && (truth[0][p]===1 || p===16*v.width+10))
        v.data.set([255,197,39],p*4);
    }
  }
  const model = sheet(views,truth,(_,id,x,y) => paints[x===10 && y===16 ? 0 : id]);
  const { masks, accepted } = recoverMasks(model,views,truth);
  expect(accepted.every(Boolean)).toBeTrue();
  for (const [i,v] of views.entries()) {
    expect(masks[i][16*v.width+10]).toBe(2);
    expect(masks[i][13*v.width+10]).toBe(0);
    expect(masks[i][4*v.width+10]).toBe(1);
  }
});
