import { describe, expect, test } from "bun:test";
import { detectGrid, prepareSprite } from "../src/lib/turntable/pixel-grid";
import { mannequin, standardBody } from "../src/lib/turntable/mannequin";
import type { Raster } from "../src/lib/turntable/volume";

function image(width: number, height: number, paint: (x: number, y: number) => number[]): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x,y), (y * width + x) * 4);
  return { width, height, data };
}
function read(frame: Raster, x: number, y: number) {
  const index = (y * frame.width + x) * 4;
  return [...frame.data.slice(index, index + 4)];
}
function colors(frame: Raster) {
  return new Set(new Uint32Array(frame.data.buffer).filter(c => !!c));
}
const white = [255,255,255,255], red = [226,49,14,255], clear = [0,0,0,0];
const original = image(8, 12, (x,y) => (x + y) % 2 ? red : white);
function enlarge(scale: number) {
  return image(8 * scale + 9, 12 * scale + 7, (x,y) => {
    x -= 2; y -= 3;
    return x < 0 || y < 0 || x >= 8 * scale || y >= 12 * scale ? clear :
      read(original, Math.floor((x+.5)/scale), Math.floor((y+.5)/scale));
  });
}

describe("single-view pixel grid", () => {
  test("keeps native pixels 1:1 with centered transparent padding on larger canvases", () => {
    const out = prepareSprite(original, 64);
    expect(detectGrid(original)).toBe(1);
    expect(out.width).toBe(64);
    expect(read(out,27,26)).toEqual(clear);
    expect(read(out,28,25)).toEqual(clear);
    expect(read(out,28,26)).toEqual(white);
    expect(read(out,29,26)).toEqual(red);
    expect(read(out,35,37)).toEqual(white);
    expect(read(out,36,37)).toEqual(clear);
  });

  test("collapses integer upscales with arbitrary padding and fractional mixed-width runs", () => {
    const expected = prepareSprite(original,32);
    for (const scale of [2, 2.5, 3, 3.5, 4, 11, 23]) {
      const source = enlarge(scale);
      expect(detectGrid(source)).toBe(scale);
      expect(prepareSprite(source,32).data).toEqual(expected.data);
    }
  });

  test("recovers an asymmetrically cropped sprite after a noninteger enlargement", () => {
    const robot = mannequin(standardBody)[0];
    const out = prepareSprite(robot,128);
    const scale = 3.75;
    const up = image(robot.width * scale, robot.height * scale, (x,y) =>
      read(robot, Math.floor((x+.5)/scale), Math.floor((y+.5)/scale)));
    expect(detectGrid(up)).toBeCloseTo(scale, 2);
    expect(prepareSprite(up,128).data).toEqual(out.data);
  });

  test("permits explicit grid overrides when a drawing has no interior edges", () => {
    const src = image(30,30,(x,y) => x >= 3 && x < 27 && y >= 3 && y < 27 ? white : clear);
    expect(detectGrid(src)).toBe(1);
    const keep = prepareSprite(src,64,{ grid:1 }), small = prepareSprite(src,64,{ grid:4 });
    expect(keep.data.filter(c => c === 255).length).toBe(24*24*4);
    expect(small.data.filter(c => c === 255).length).toBe(6*6*4);
  });

  test("removes only edge-connected matte pixels, leaving white details and the input untouched", () => {
    const src = image(20,20,(x,y) => x<4 || y<4 || x>=16 || y>=16 || (x===8 && y===8) ? white : red);
    const before = src.data.slice();
    const cut = prepareSprite(src,32,{ grid:1 });
    const kept = prepareSprite(src,32,{ grid:1, removeBackground:false });
    expect(read(cut,9,10)).toEqual(clear);
    expect(read(cut,10,10)).toEqual(red);
    expect(read(cut,14,14)).toEqual(white);
    expect(read(kept,9,10)).toEqual(white);
    expect(src.data).toEqual(before);
  });

  test("preserves nonuniform backgrounds and makes partially transparent pixels binary", () => {
    const src = image(8,8,(x,y) => [x*30, y*30, 29, x===2 ? 127 : 128]);
    const out = prepareSprite(src,16,{ maxColors:0 });
    expect(read(out,4,4)).toEqual([0,0,29,255]);
    expect(read(out,6,7)).toEqual(clear);
    expect(read(out,11,11)).toEqual([210,210,29,255]);
    expect(out.data.every((v,i)=>i%4!==3 || !v || v===255)).toBe(true);
  });

  test("downsamples high-resolution artwork, fits to 72%, and chooses a compact original palette", () => {
    const src = image(320,640,(x,y)=>[x%256, y%256, (x+y)%256, 255]);
    const all = colors(src);
    const out = prepareSprite(src,64);
    expect(read(out,32,8)).toEqual(clear);
    expect(read(out,32,9)[3]).toBe(255);
    expect(read(out,32,54)[3]).toBe(255);
    expect(read(out,32,55)).toEqual(clear);
    expect(colors(out).size).toBe(32);
    expect([...colors(out)].every(c => all.has(c))).toBe(true);
    expect(colors(prepareSprite(src,64,{ maxColors:4 })).size).toBe(4);
    expect(colors(prepareSprite(src,64,{ maxColors:0 })).size).toBeGreaterThan(32);
  });

  test("reports empty and malformed artwork instead of silently returning a blank", () => {
    expect(()=>prepareSprite(image(8,8,()=>clear),64)).toThrow("No visible");
    expect(()=>prepareSprite(image(8,8,()=>white),64)).toThrow("background removal");
    expect(()=>prepareSprite({ ...original, width:4097 },64)).toThrow("4096");
  });
});
