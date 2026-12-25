<script lang="ts">
  import { Eraser, RotateCcw } from "lucide-svelte";
  import { api } from "$lib/api";
  import { errorMessage, type AssetVersion, type BrushStamp } from "$lib/types";

  let {
    assetId,
    strokes,
    busy = false,
    versions = [],
    onApplied,
    onError,
    onNotice,
  }: {
    assetId: string;
    strokes: BrushStamp[];
    busy?: boolean;
    versions?: AssetVersion[];
    onApplied: () => void | Promise<void>;
    onError: (message: string) => void;
    onNotice?: (message: string) => void;
  } = $props();

  let working = $state(false);

  const previous = $derived(versions.find(version =>
    version.assetId === assetId && !version.selected && version.available
  ));

  async function erase() {
    if (!strokes.length) {
      onError("Brush over an area in the preview first.");
      return;
    }
    working = true;
    try {
      const result = await api.paintFrameAlpha({ assetId, strokes, mode: "erase" });
      onNotice?.(`Erased the selection. ${result.opaquePixelCount} opaque pixels remain.`);
      await onApplied();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      working = false;
    }
  }

  async function restoreLast() {
    if (!previous) {
      onError("No previous version is available.");
      return;
    }
    working = true;
    try {
      await api.restoreAssetVersion(assetId, previous.id);
      onNotice?.("Restored previous version.");
      await onApplied();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      working = false;
    }
  }
</script>

<div class="cleanup-toolbar">
  <button disabled={busy || working || !strokes.length} onclick={erase}><Eraser size={14} /> Apply eraser</button>
  <button disabled={busy || working || !previous} onclick={restoreLast}><RotateCcw size={14} /> Restore previous</button>
</div>

<style>
  .cleanup-toolbar { display:flex; gap:8px; flex-wrap:wrap }
  button {
    display:flex;
    align-items:center;
    justify-content:center;
    flex:auto;
    min-height:32px;
    gap:6px;
    padding:5px 8px;
    border:1px solid var(--border);
    border-radius:7px;
    background:var(--surface);
    color:var(--text);
    font:inherit;
    cursor:pointer;
  }
  button:hover:enabled { background:var(--surface-hover); border-color:var(--border-strong) }
  button:disabled { opacity:.45; cursor:default }
</style>
