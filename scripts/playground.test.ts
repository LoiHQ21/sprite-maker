import { describe, expect, test } from "bun:test";
import { activeClip, cameraOffset, facingIndex, playbackOptions } from "../src/lib/playground";
import type { Animation } from "../src/lib/types";

function clip(name: string, worktreeId = "hero", createdAt = "2026-01-01"): Animation {
  return { id: [worktreeId, name, createdAt].join("/"), name, workspaceId: "project", worktreeId, createdAt,
    updatedAt: createdAt, looping: true, frames: [{ assetId: name }], fps: 12 };
}
function rig(date?: string) {
  return ["W", "S", "NE", "E", "SE", "NW", "N", "SW"].map(suffix => clip("Red-Fox Walk-" + suffix, "hero", date));
}

describe("Playground", () => {
  test("routes eight movement directions to a single Turntable set", () => {
    const options = playbackOptions([...rig(), clip("Jump")]);
    expect(options.map(entry => entry.name)).toEqual(["Red-Fox Walk", "Jump"]);
    const moves = [[0,1], [1,1], [1,0], [1,-1], [0,-1], [-1,-1], [-1,0], [-1,1]];
    expect(moves.map(([dx,dy]) => activeClip(options[0], facingIndex(dx,dy,0), null)?.name.split("-").at(-1)))
      .toEqual(["S", "SE", "E", "NE", "N", "NW", "W", "SW"]);
  });

  test("holds the last facing at rest and allows a single direction to be locked", () => {
    const [item, single] = playbackOptions([...rig(), clip("Idle")]);
    expect(facingIndex(0,0,6)).toBe(6);
    expect(activeClip(item, 6, 0)?.name).toBe("Red-Fox Walk-S");
    expect(activeClip(item, 6, null)?.name).toBe("Red-Fox Walk-W");
    expect(activeClip(single, 6, null)?.name).toBe("Idle");
    expect(activeClip(undefined, 6, null)).toBeUndefined();
  });

  test("does not combine unrelated collections, incomplete sets or empty clips", () => {
    const mixed = rig().slice(1);
    const empty = { ...rig()[0], frames: [] };
    const separate = clip("Red-Fox Walk-W", "other");
    const options = playbackOptions([...mixed, empty, separate, clip("Run-North")]);
    expect(options).toHaveLength(9);
    expect(options.every(entry => entry.clips.length === 1)).toBe(true);
    expect(playbackOptions([empty])).toEqual([]);
  });

  test("keeps repeated renders together even after a clip is edited", () => {
    const first = rig("2026-01-01"), second = rig("2026-02-01");
    const options = playbackOptions([first[0], ...second, ...first.slice(1)]);
    expect(options).toHaveLength(2);
    expect(options[0].clips.every(clip => first.includes(clip))).toBe(true);
    expect(options[1].clips.every(clip => second.includes(clip))).toBe(true);
  });

  test("leaves each clip selectable when duplicate names make a set ambiguous", () => {
    const clips = [...rig(), rig("2026-02-01")[0]];
    expect(playbackOptions(clips).map(entry => entry.clips)).toEqual(clips.map(clip => [clip]));
  });

  test("recognizes lowercase compass suffixes and rounds click targets to the nearest direction", () => {
    const [set] = playbackOptions(rig().map(clip => ({ ...clip, name: clip.name.toLowerCase() })));
    expect(activeClip(set, facingIndex(1, -4, 0), null)?.name).toBe("red-fox walk-n");
    expect(activeClip(set, facingIndex(-3, 2, 0), null)?.name).toBe("red-fox walk-sw");
  });

  test("camera centers the entire room at fit, then tracks without showing past its edges", () => {
    expect(cameraOffset(.1, 720, 1)).toBe(0);
    expect(cameraOffset(.8, 720, .75)).toBe(90);
    expect(cameraOffset(0, 720, 1.5)).toBe(0);
    expect(cameraOffset(.5, 720, 1.5)).toBe(-180);
    expect(cameraOffset(1, 720, 1.5)).toBe(-360);
  });
});
