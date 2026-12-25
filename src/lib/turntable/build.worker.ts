import { restoreFacings, type SingleSetup } from "./single";
import { reconstruct, type Sources } from "./volume";

self.onmessage = ({ data }: MessageEvent<{ sources: Sources; size: number; tilt: number; single?: SingleSetup }>) => {
  try {
    const views = data.single ? restoreFacings(data.sources, data.single) : data.sources;
    self.postMessage({ volume: reconstruct(views, data.size, data.tilt) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Could not fit the drawings" });
  }
};
