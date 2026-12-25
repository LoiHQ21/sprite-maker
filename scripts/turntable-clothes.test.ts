import { describe, expect, test } from "bun:test";
import { fillGarment, garments, segmentClothes, undress } from "../src/lib/turntable/clothes";
import type { Raster } from "../src/lib/turntable/volume";
import { ranger } from "./fixtures/ranger";

function person(scale = 1, skin = 0xffc994, hat = true): Raster {
  const size = 40*scale;
  const data = new Uint8ClampedArray(size*size*4);
  function rect(x: number, y: number, w: number, h: number, ink: number) {
    for (let j = y*scale; j < (y+h)*scale; j++)
      for (let i = x*scale; i < (x+w)*scale; i++)
        data.set([ink>>16, (ink>>8)&255, ink&255, 255], 4*(i+j*size));
  }
  rect(14,4,12,10,0x412c2d); // hair framing the face
  rect(16,6,8,8,skin);
  rect(17,9,1,2,0x202430);
  rect(22,9,1,2,0x202430);
  if (hat) {
    rect(14,3,12,3,0x3849ac);
    rect(12,6,16,1,0x293b91);
  }
  rect(18,14,4,1,skin);
  rect(12,15,16,5,0x3fbc84);
  rect(15,20,10,4,0x3fbc84);
  rect(12,20,2,4,skin);
  rect(26,20,2,4,skin);
  rect(15,24,10,3,0x625092);
  rect(15,27,4,6,0x625092);
  rect(21,27,4,6,0x625092);
  rect(14,33,5,4,0x85421b);
  rect(21,33,5,4,0x85421b);
  return {width:size,height:size,data};
}

describe("single-image clothing masks", () => {
  test("classifies the named regions and leaves face, side hair and hands untouched", () => {
    for (const scale of [1,2,3]) for (const skin of [0xffc994,0x834b32]) {
      const personImage = person(scale,skin);
      const original = personImage.data.slice();
      const labels = segmentClothes(personImage);
      const label = (x: number, y: number) => garments[labels[scale*(personImage.width*y+x)]];
      expect(label(16,4)).toBe("Headwear");
      expect(label(19,10)).toBe("Body");
      expect(label(14,10)).toBe("Body");
      expect(label(13,21)).toBe("Body");
      expect(label(27,23)).toBe("Body");
      expect(label(16,22)).toBe("Top");
      expect(label(22,30)).toBe("Bottoms");
      expect(label(17,35)).toBe("Boots");
      expect(personImage.data).toEqual(original);
      expect(segmentClothes(personImage)).toEqual(labels);
    }
  });

  test("keeps a continuous natural hair region instead of assuming everyone wears a hat", () => {
    const input = person(1,0xfeb58d,false);
    expect(segmentClothes(input)).not.toContain(1);
  });

  test("preserves the ranger's shaded hands, chin, and hair around the tunic", () => {
    const image = ranger();
    const labels = segmentClothes(image);
    const at = (x: number, y: number) => garments[labels[y * image.width + x]];
    expect(at(10,5)).toBe("Body");
    expect(at(10,13)).toBe("Body");
    expect(at(5,19)).toBe("Body");
    expect(at(4,20)).toBe("Body");
    expect(at(16,19)).toBe("Body");
    expect(at(10,16)).toBe("Top");
    expect(at(10,20)).toBe("Bottoms");
    expect(at(7,25)).toBe("Boots");
  });

  test("handles empty and sparse sources safely", () => {
    const blank = { width:32,height:32,data:new Uint8ClampedArray(32*32*4) };
    expect(segmentClothes(blank)).toEqual(new Uint8Array(32*32));
    blank.data.set([255,220,60,255],0);
    expect(segmentClothes(blank)).toEqual(new Uint8Array(32*32));
    expect(() => undress(blank,new Uint8Array(1))).toThrow("dimensions");
  });

  test("replaces only assigned pixels with opaque neutral fabric and preserves source alpha", () => {
    const original = person();
    const mask = segmentClothes(original);
    const before = original.data.slice();
    const {data} = undress(original,mask);
    let covered = 0;
    for (let i=0; i<mask.length; i++) {
      if (data[4*i+3] !== before[4*i+3]) throw Error("alpha changed");
      if (!mask[i]) {
        if (!data.subarray(4*i,4*i+4).every((v,k) => v === before[4*i+k])) throw Error("body changed");
      } else {
        if (!(data[4*i] < data[4*i+1] && data[4*i+1] < data[4*i+2])) throw Error("missing blue-grey fabric");
        covered++;
      }
    }
    expect(covered).toBeGreaterThan(100);
    expect(original.data).toEqual(before);
    expect(undress(original,new Uint8Array(mask.length)).data).toEqual(before);
  });

  test("fill respects boundaries, disconnected islands, alpha, and earlier corrections", () => {
    const input = person();
    const mask = segmentClothes(input);
    const here = (x:number,y:number) => y*input.width+x;
    mask[here(16,29)] = 1;
    const next = fillGarment(input,mask,here(16,30),2);
    expect(next[here(16,28)]).toBe(2);
    expect(next[here(16,29)]).toBe(1);
    expect(mask[here(16,30)]).toBe(3);
    const shoe = fillGarment(input,mask,here(15,35),0);
    expect(shoe[here(17,36)]).toBe(0);
    expect(shoe[here(23,36)]).toBe(4);
    expect(fillGarment(input,mask,0,2)).toEqual(mask.slice());
  });
});
