import { describe, expect, test } from "bun:test";
import { ranger } from "./fixtures/ranger";
import { applySheet, guideFor, lockedAngles, reviewViews } from "../src/lib/turntable/ai-flow";
import { contactSheet } from "../src/lib/turntable/ai-guide";
import { maskColors } from "../src/lib/turntable/ai-masks";
import { defaultPrep, prepare, replaceCut, replaceView, restoreFacings, startDraft } from "../src/lib/turntable/single";
import { directions, type Sources } from "../src/lib/turntable/volume";

const prep = { ...defaultPrep, size:48 };
const raw:Sources = [ranger(), ...Array(7).fill(null)];
const front = prepare(raw[0]!, prep);
const prepared = [front,...raw.slice(1)];
const initial = startDraft(prepared, prep);
const local = reviewViews(prepared, initial);
const sheet = contactSheet(local);
const legend = maskColors.map(color => [1,3,5].map(c=>parseInt(color.slice(c,c+2),16)));
const masks = contactSheet(local.map(view => {
  const data = view.data.slice();
  view.fabric!.labels.forEach((id,p)=>{ if (data[p*4+3]) data.set(legend[id],4*p); });
  return { ...view, data };
}));

describe("AI turnaround workflow", () => {
  test("each request includes all eight references and identifies protected drawings", () => {
    const selected = prepared.slice();
    selected[4] = local[4];
    const pinned = replaceCut(initial, 6, local[6], local[6].fabric!.labels, "manual");
    const fixed = lockedAngles("views", selected, pinned, []);
    expect(fixed).toEqual([true,false,false,false,true,false,true,false]);
    const {guide,prompt} = guideFor("views",local,fixed,"Yellow buckle");
    expect(guide.width).toBe(1024);
    expect(guide.height).toBe(1024);
    expect(prompt).toContain("S, N, W");
    expect(prompt).toContain("Yellow buckle");
    const result = applySheet("views",sheet,local,pinned,fixed);
    expect(result.count).toBe(5);
    expect(result.next.angles?.[4]).toBeNull();
    expect(result.next.angles?.[6]).toEqual(pinned.angles?.[6]);
    expect(()=>replaceView(initial,0,front)).toThrow("locked");
    expect(initial.angles).toBeUndefined();
  });

  test("clean drawings and editable labels survive a save and reopen without a provider", () => {
    const result = applySheet("views", sheet, local, initial, lockedAngles("views",prepared,initial,[]));
    expect(result.count).toBe(7);
    const ready = reviewViews(prepared,result.next);
    const pass = applySheet("masks", masks, ready, result.next, lockedAngles("masks",prepared,result.next,[]));
    expect(pass.count).toBe(8);
    const saved = JSON.parse(JSON.stringify(pass.next));
    const restored = restoreFacings(raw,saved);
    expect(restored.filter(v=>v.fabric?.aiView)).toHaveLength(7);
    expect(restored[0].data).toEqual(front.data);
    const review = reviewViews(prepared,startDraft(prepared,prep,saved));
    restored.forEach((v,i)=>{
      expect(v.data).toEqual(ready[i].data);
      expect(v.fabric?.labels).toEqual(review[i].fabric!.labels);
      expect(v.fabric?.labels.length).toBe(48*48);
      expect(v.data.every((c,j)=>j%4!==3 || c===0 || c===255)).toBeTrue();
    });
  });

  test("a one-facing retry and a failed result leave the other drawings intact", () => {
    const pins = directions.map((_,i)=>i!==3);
    const fixed = lockedAngles("views",prepared,initial,pins);
    const result = applySheet("views",sheet,local,initial,fixed);
    expect(result.count).toBe(1);
    const next = applySheet("masks",masks,local,result.next,lockedAngles("masks",prepared,result.next,pins));
    expect(next.count).toBe(1);
    expect(next.next.angles?.filter(Boolean)).toHaveLength(1);
    const failed = applySheet("views",{...sheet,data:new Uint8ClampedArray(sheet.data.length)},local,next.next,fixed);
    expect(failed.count).toBe(0);
    expect(failed.next).toBe(next.next);
    expect(failed.issues.filter(Boolean)).toHaveLength(1);
    expect(()=>applySheet("views",masks,local,next.next,fixed)).toThrow("clothing mask");
    expect(applySheet("masks",sheet,local,next.next,fixed).count).toBe(0);
  });

  test("painted labels, replaced art and malformed saved data take precedence over old AI results", () => {
    const ai = replaceView(replaceView(initial,4,local[4]),3,local[3]);
    const labels = local[4].fabric!.labels.map(id=>id===2 ? 1 : id);
    const painted = replaceCut(ai,4,local[4],labels,"manual");
    const fixed = lockedAngles("masks",prepared,painted,[]);
    expect(fixed[4]).toBeTrue();
    const accepted = applySheet("masks",masks,local,painted,fixed);
    expect(accepted.count).toBe(7);
    expect(restoreFacings(raw,accepted.next)[4].fabric!.labels).toEqual(labels);
    const updated = prepared.slice();
    updated[4] = front;
    const fresh = startDraft(updated,prep,painted);
    expect(fresh.angles?.[4]).toBeNull();
    expect(fresh.angles?.[3]?.image).toBeDefined();
    const stale = startDraft([local[1],...prepared.slice(1)],prep,painted);
    expect(stale.angles).toBeUndefined();
    const broken = JSON.parse(JSON.stringify(painted));
    broken.angles[4] = { image:"corrupt", cut:{source:0,labels:""} };
    expect(startDraft(prepared,prep,broken).angles?.[4]).toBeNull();
    expect(restoreFacings(raw,broken)[4].data).toEqual(local[4].data);
  });
});
