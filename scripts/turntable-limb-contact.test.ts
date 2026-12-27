import { expect, test } from "bun:test";
import { registerPlanes } from "../src/lib/turntable/ai-planes";
import { pose } from "../src/lib/turntable/pose";
import { paintStride } from "../src/lib/turntable/stride";
import { camera, reconstruct } from "../src/lib/turntable/volume";

test("a running arm whose sleeve starts below the neck stays connected through a full stride", () => {
  const size = 128, n = size*size;
  const data = new Uint8ClampedArray(n*4);
  const planes = Array.from({length:6},()=>new Int32Array(n).fill(-1));
  // From the back-right, a near sleeve touches the edge of the shirt.
  function fill(part:number, left:number, top:number, width:number, height:number) {
    for (let y=top; y<top+height; y++) for (let x=left; x<left+width; x++) {
      const p = y*size+x;
      planes[part][p] = p;
      data.set([128,32*part,128,255],4*p);
    }
  }
  fill(0,52,18,25,32);
  fill(1,55,50,16,29);
  fill(3,71,56,5,23);
  fill(4,56,79,14,31);
  const fabric = { labels:new Uint8Array(n), lining:data, fit:{neck:35,hips:66,shoulders:54} };
  const model = reconstruct(Array(8).fill({width:size,height:size,data,fabric}),size,0);
  const output = new Uint8ClampedArray(n*4), owners = new Uint8Array(n);
  for (let k=0; k<12; k++) {
    owners.fill(0);
    const rig = pose(model,fabric.fit,"Run",k/12);
    paintStride(planes,model.views[0],size,camera(135,0),rig,"Run",output,new Int8Array(n),new Int32Array(n),owners);
    // The arm still has thickness, and the sleeve meets the shirt.
    expect(owners.filter(id=>id===4).length).toBeGreaterThan(50);
    expect(owners.some((id,p)=>id===4 && owners[p-1]===2)).toBe(true);
  }
});

test("a single toe pixel that touches only the other boot moves with that boot", () => {
  const size=8, n=size*size;
  const data = new Uint8ClampedArray(n*4);
  const planes = Array.from({length:6},()=>new Int32Array(n).fill(-1));
  const map = new Int32Array(n).fill(-1);
  for (const [p,part] of [[26,5],[27,4],[34,5],[35,5],[29,4],[37,4]]) {
    map[p]=planes[part][p]=p;
    data.set([40,50,60,255],4*p);
  }
  const output=registerPlanes({width:size,height:size,data},map,planes);
  expect(output[5][27]).toBe(27);
  expect(output[4][29]).toBe(29);
  expect(output[4][37]).toBe(37);
});
