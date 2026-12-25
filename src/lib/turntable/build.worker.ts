import { reconstruct, type Sources } from "./volume";

self.onmessage = ({ data }: MessageEvent<{ sources: Sources; size: number; tilt: number }>) => {
  try {
    self.postMessage({ volume: reconstruct(data.sources, data.size, data.tilt) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Could not fit the drawings" });
  }
};
