import { describe, expect, test } from "bun:test";
import { contactSheet } from "../src/lib/turntable/ai-guide";
import { recoverViews } from "../src/lib/turntable/ai-views";
import { synthesize } from "../src/lib/turntable/facings";
import { prepareSprite } from "../src/lib/turntable/pixel-grid";
import type { Raster } from "../src/lib/turntable/volume";
import { ranger } from "./fixtures/ranger";

const refs = synthesize(prepareSprite(ranger(),48)).views;
const locked = [true,false,false,false,false,false,false,false];
const blank = [255,0,255,255];

function fill(sheet: Raster, cell: number, x: number, y: number, w: number, h: number, color: number[]) {
  const left = cell % 4 * 256 + x, top = (cell >> 2) * 512 + y;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    sheet.data.set(color, ((top + j) * sheet.width + left + i) * 4);
  }
}

function palette(view: Raster) {
  return new Set(new Uint32Array(view.data.buffer).filter(pixel => !!pixel));
}

const frontColors = palette(refs[0]);
function verify(view: Raster) {
  expect([view.width,view.height]).toEqual([48,48]);
  expect(view.data.every((c,i) => i % 4 !== 3 || !c || c === 255)).toBe(true);
  expect([...palette(view)].every(c => frontColors.has(c))).toBe(true);
  const alpha = view.data.filter((_,i) => i%4===3);
  expect(Math.floor(alpha.indexOf(255)/48)).toBe(11);
  expect(Math.floor(alpha.lastIndexOf(255)/48)).toBe(35);
}

describe("AI turnaround recovery", () => {
  test("round-trips native pixel details and preserves the front and supplied angles by identity", () => {
    const sheet = contactSheet(refs);
    fill(sheet,0,0,0,256,512,blank);
    fill(sheet,6,0,0,256,512,blank);
    const original = sheet.data.slice();
    const result = recoverViews(sheet,refs,[false,false,false,false,false,false,true,false]);
    expect(result.views[0]).toBe(refs[0]);
    expect(result.views[6]).toBe(refs[6]);
    expect(result.accepted).toEqual([false,true,true,true,true,true,false,true]);
    expect(result.issues).toEqual(Array(8).fill(""));
    for (const [i,view] of result.views.entries()) {
      expect(view.data).toEqual(refs[i].data);
      verify(view);
    }
    expect(sheet.data.every((c,i) => c===original[i])).toBe(true);
  });

  test("cleans transparency and noisy white, dark and magenta mattes, preserving enclosed whites", () => {
    const sheet = contactSheet(refs);
    const mattes = [[0,0,0,0], [248,248,248,255], [8,8,8,255], [245,8,240,255]];
    for (let p = 0; p < sheet.width * sheet.height; p++) {
      const i = 4*p, x = p % sheet.width, y = Math.floor(p / sheet.width);
      if (sheet.data[i] !== 255 || sheet.data[i+1] !== 0 || sheet.data[i+2] !== 255) continue;
      const matte = mattes[Math.floor(x / 256)], noise = (x*3+y*5)%9 - 4;
      for (let c = 0; c < 3; c++) sheet.data[i+c] = matte[c] + noise;
      sheet.data[i+3] = matte[3];
    }
    for (let i = 0; i < 8; ++i) {
      fill(sheet,i,0,0,2,512,[32,16,32,255]);
      fill(sheet,i,0,0,256,2,[32,16,32,255]);
      fill(sheet,i,21,430,5,4,[245,198,127,255]);
    }
    const { views, accepted, issues } = recoverViews(sheet,refs,locked);
    expect(issues).toEqual(Array(8).fill(""));
    expect(accepted.slice(1).every(Boolean)).toBe(true);
    for (const [i,view] of views.entries()) {
      verify(view);
      expect(view.data).toEqual(refs[i].data);
    }
  });

  test("fits translated and differently sized figures on a 1254px sheet to the original baseline and palette", () => {
    const sheet = contactSheet(refs);
    const width = 1254, data = new Uint8ClampedArray(width * width * 4);
    for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
      const col = Math.floor(x*4/width), row = Math.floor(y*2/width);
      const factor = 1.01 + (col+row) * .04;
      const sx = Math.round((x - (col+.5)*width/4 + 6) / factor + 128);
      const sy = Math.round((y - (row+.5)*width/2 - 14) / factor + 256);
      const dst = 4 * (y * width + x);
      if (sx < 0 || sx >= 256 || sy < 0 || sy >= 512) {
        data.set(blank,dst);
      } else {
        const src = 4 * ((row*512+sy)*sheet.width + col*256+sx);
        for (let c=0;c<3;c++) data[dst+c] = sheet.data[src+c]+(x+y+c)%9-4;
        data[dst+3] = 240;
      }
    }
    const result = recoverViews({ width, height:width, data },refs,locked);
    expect(result.accepted.slice(1).every(Boolean)).toBe(true);
    for (const view of result.views) verify(view);
  });

  test("rejects blank, malformed and duplicate facings individually without discarding usable cells", () => {
    const drawings = refs.slice();
    drawings[4] = refs[0];
    drawings[7] = refs[1];
    const sheet = contactSheet(drawings);
    fill(sheet,2,0,0,256,512,blank);
    fill(sheet,3,0,0,256,512,blank);
    fill(sheet,3,15,220,230,64,[17,15,12,255]);
    const { views, accepted, issues } = recoverViews(sheet,refs,locked);
    expect(accepted).toEqual([false,true,false,false,false,true,true,false]);
    expect(issues[2]).toContain("blank");
    expect(issues[3]).toContain("proportions");
    expect(issues[4]).toContain("Duplicates");
    expect(issues[7]).toContain("Duplicates");
    for (const i of [2,3,4,7]) expect(views[i]).toBe(refs[i]);
  });

  test("keeps a suspicious back view available for review and flags a copied face", () => {
    const drawings = refs.slice();
    const back = refs[4].data.slice();
    back.set(refs[0].data.subarray(0,48*23*4));
    drawings[4] = { ...refs[4], data:back };
    const result = recoverViews(contactSheet(drawings), refs, locked);
    expect(result.accepted[4]).toBe(true);
    expect(result.issues[4]).toContain("front-facing");
    expect(result.views[4].data).toEqual(back);
  });

  test("detects copied front views even after registration to a different profile center", () => {
    const copies = recoverViews(contactSheet(refs.map(() => refs[0])), refs, locked);
    expect(copies.accepted.every(v => !v)).toBe(true);
    expect(copies.issues.slice(1).every(message => message.includes("Duplicates"))).toBe(true);
    const swapped = refs.slice();
    swapped[2] = refs[6];
    swapped[6] = refs[2];
    const result = recoverViews(contactSheet(swapped), refs, locked);
    expect(result.accepted[2]).toBe(true);
    expect(result.issues[2]).toContain("closer to W");
    expect(result.issues[6]).toContain("closer to E");
  });

  test("rejects corrupt raster metadata and inconsistent references before sampling", () => {
    const sheet = contactSheet(refs);
    expect(() => recoverViews({ ...sheet, width:512 },refs,locked)).toThrow("4 × 2");
    expect(() => recoverViews(sheet,refs.slice(1),locked)).toThrow("eight");
    expect(() => recoverViews(sheet,[ranger(), ...refs.slice(1)],locked)).toThrow("square");
  });
});
