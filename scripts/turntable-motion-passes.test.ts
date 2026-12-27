import { describe, expect, test } from "bun:test";
import { ranger } from "./fixtures/ranger";
import { fitSkeleton, type Motion } from "../src/lib/turntable/pose";
import { render } from "../src/lib/turntable/render";
import { defaultPrep, prepare, replaceView, startDraft, restoreFacings } from "../src/lib/turntable/single";
import { directions, inks, reconstruct } from "../src/lib/turntable/volume";

const size = 48;
const original = ranger();
const raw = [original, ...Array(7).fill(null)];
const settings = { ...defaultPrep, size };
const front = prepare(original, settings);
const draft = startDraft([front], settings);
const local = restoreFacings(raw, draft);
const south = local[0];
const back = { ...local[4], data:local[4].data.slice() };
// A user-edited crest must survive all inspection passes, even when it
// extends beyond the voxel hull carved from the other seven views.
const top = Math.floor(back.data.findIndex((byte,i)=>i%4===3 && !!byte) / (4*size));
const p = (top-1)*size + size/2;
back.data.set(south.data.subarray((p+size)*4,(p+size+1)*4),p*4);
const custom = replaceView(draft,4,back);
const model = reconstruct(restoreFacings(raw, custom), size, 0);
const fit = fitSkeleton(model);
const floor = model.bottom + (size-1)/2;

describe("motion preview and export registration", () => {
  test("sources, depth, normals and parts follow the same drawing and sampled pixels", () => {
    expect(model.views[4].fabric?.ownPlanes).toBe(true);
    for (const motion of ["Still","Walk","Run","Idle"] as const) for (const angle of [0,2,4,7]) {
      const frame = { yaw:angle*45, tilt:0, phase:.25, motion, fit };
      const color = render(model,frame);
      if (angle===4 && motion==="Still") expect(color.pixels[p*4+3]).toBe(255);
      for (const pass of ["Sources","Depth","Normals","Parts"] as const) {
        const result = render(model,frame,pass);
        expect(result.surface).toEqual(color.surface);
        expect(result.from).toEqual(color.from);
        expect(result.samples).toEqual(color.samples);
        expect(result.from.every((src,i)=>result.pixels[4*i+3]===color.pixels[4*i+3] &&
          (result.surface[i]>=0)===(src>=0))).toBe(true);
      }
    }
  });

  test("the six visible parts tile the original pose and match its Parts colors", () => {
    const poses: [Motion,number,number][] = [
      ["Still",180,0], ["Walk",0,0], ["Run",90,0], ["Idle",180,0], ["Walk",180,0], ["Wave",22.5,8],
    ];
    for (const [motion,yaw,tilt] of poses) {
      const frame = { yaw, tilt, phase:.375, motion, fit };
      const color = render(model,frame);
      const labels = render(model,frame,"Parts").pixels;
      const merged = new Uint32Array(size*size);
      for (let part = 1; part <= 6; part++) {
        const isolated = new Uint32Array(render(model,frame,"Color",part).pixels.buffer);
        const ink = parseInt(inks[part].slice(1),16);
        expect(isolated.every((pixel,p)=>{
          const id = labels[4*p]<<16 | labels[4*p+1]<<8 | labels[4*p+2];
          if (!pixel) return id!==ink;
          if (id!==ink || merged[p]) return false;
          merged[p]=pixel;
          return true;
        })).toBe(true);
      }
      expect(merged).toEqual(new Uint32Array(color.pixels.buffer));
    }
  });

  test("weight stays on the baseline in every walk and only runs have a flight phase", () => {
    for (const motion of ["Walk", "Run"] as const) for (const [i] of directions.entries()) {
      const heights = Array.from({length:12},(_,step)=>{
        const {pixels} = render(model,{fit,yaw:i*45,tilt:0,motion,phase:step/12});
        return Math.floor(new Uint32Array(pixels.buffer).findLastIndex(Boolean)/size);
      });
      expect(Math.max(...heights)).toBe(floor);
      expect(Math.min(...heights)<floor).toBe(motion==="Run");
    }
  });
});
