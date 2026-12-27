<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Clapperboard, FileImage, FolderOpen, LoaderCircle, X } from "lucide-svelte";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { api } from "$lib/api";
  import { errorMessage, type Animation } from "$lib/types";
  import { encodeFrame, outputs, planClips, type Output } from "$lib/turntable/clips";
  import { drawFrame, putPixels, type Outfit } from "$lib/turntable/preview";
  import { pieces } from "$lib/turntable/single";
  import { garments } from "$lib/turntable/clothes";
  import { parts } from "$lib/turntable/pose";
  import { passes, type Frame, type Pass } from "$lib/turntable/render";
  import type { Volume } from "$lib/turntable/volume";
  import type { LoadedLayer } from "$lib/turntable/wardrobe";

  let { workspaceId, worktreeId, name, model, frame, layers, outfit, initialPass, initialPart, fps, steps, stops, autoSave = false, onClose, onSaved }: {
    workspaceId: string; worktreeId?: string; name: string; model: Volume; frame: Frame; layers: LoadedLayer[];
    autoSave?: boolean; outfit: Outfit; initialPass: Pass; initialPart: number; fps: number; steps: number; stops: number;
    onClose: () => void; onSaved: (clips: Animation[]) => Promise<void>;
  } = $props();

  let dialog: HTMLDialogElement;
  let mode = $state<Output>(untrack(() => frame.motion === "Still" ? "Turn" : "8-way"));
  let label = $state(untrack(() => (name + " " + (frame.motion === "Still" ? "Turn" : frame.motion)).slice(0,96)));
  let count = $state(untrack(() => stops || 16));
  let pass = $state<Pass>(untrack(() => initialPass));
  let part = $state(untrack(() => initialPart));
  let busy = $state(false), error = $state(""), saved = $state("");
  let percent = $state(0);
  const clips = $derived(planClips(frame, mode, count, steps));
  const columns = $derived(clips[0].frames.length);
  const total = $derived(columns * clips.length);
  let isolate = $state(0), exportedCount = $state(0);
  const available = $derived(pieces(model.views));
  const layer = $derived(pass === "Color" && !part ? isolate : 0);
  const noGear = $derived(!layers.length && !(available & ~(frame.clothing?.hidden ?? 0)));
  const canSave = $derived(!busy && !!label.trim() && !(part === 0 && pass === "Color" && outfit === "Gear" && !layer && noGear));
  onMount(() => {
    dialog.showModal();
    if (autoSave) void save(false);
  });

  function raster(pose: Frame, selected = layer) {
    if (selected === -1) return drawFrame(model, pose, [], "Body").pixels;
    if (selected === -2) {
      const clothing = { hidden: 30, dyes: [] };
      return drawFrame(model, {...pose, clothing}, layers, "Gear").pixels;
    }
    if (!selected) return drawFrame(model, pose, layers, outfit, pass, part).pixels;
    const clothing = { dyes: pose.clothing?.dyes ?? [], hidden: 30 & ~(1 << selected) };
    return drawFrame(model, { ...pose, clothing }, [], "Gear").pixels;
  }

  function thumbnail(canvas: HTMLCanvasElement, pose: Frame) {
    $effect(() => { putPixels(canvas, raster(pose), model.size); });
  }
  async function save(sheet: boolean, separate = false) {
    if (!canSave) return;
    busy = true;
    error = saved = "";
    percent = exportedCount = 0;
    let done = 0;
    const targets = separate
      ? [-1, ...garments.map((_, i) => i).filter(i => available & (1 << i)), ...(layers.length ? [-2] : [])]
      : [layer];
    try {
      for (const id of targets) {
        const encoded: { suffix: string; frames: string[] }[] = [];
        for (const clip of clips) {
          const frames: string[] = [];
          for (const pose of clip.frames) {
            frames.push(encodeFrame(raster(pose, id)));
            percent = Math.round(++done / (total * targets.length) * 100);
            if (done % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
          }
          encoded.push({ suffix: clip.suffix, frames });
        }
        const suffix = id === -1 ? "Body" : id === -2 ? "Attachments" : garments[id];
        const name = id ? label.trim().slice(0, 80) + " " + suffix : label.trim();
        const input = { workspaceId, worktreeId, name, fps, size: model.size, clips: encoded };
        if (sheet) {
          const exported = await api.exportTurntableSheet(input);
          saved = exported.pngPath;
          exportedCount++;
        } else {
          await onSaved(await api.saveTurntable(input));
        }
      }
    } catch (e) { error = errorMessage(e); }
    finally { busy = false; }
  }
</script>

<dialog bind:this={dialog} oncancel={e => { e.preventDefault(); if (!busy) onClose(); }} aria-label="Render turntable">
  <header><strong>Render sprites</strong><button aria-label="Close" disabled={busy} onclick={onClose}><X size={15}/></button></header>
  <fieldset disabled={busy}>
    <label>Name<input maxlength="96" bind:value={label}/></label>
    <div class="options">
      {#each outputs as item}
        <button class:chosen={mode===item} onclick={()=>mode=item}>
          <b>{item === "Turn" ? "360° turn" : item === "Motion" ? "Current view" : "8 directions"}</b>
          <small>{item === "Turn" ? "Rotate this pose" : item === "Motion" ? frame.yaw.toFixed(1) + "° · " + frame.motion : "One row per facing"}</small>
        </button>
      {/each}
    </div>
    <div class="bar">
      <label>Pass<select bind:value={pass}>{#each passes as item}<option>{item}</option>{/each}</select></label>
      <label>Part<select bind:value={part}>{#each parts as item,i}<option value={i}>{item}</option>{/each}</select></label>
      {#if mode==="Turn"}<label>Angles<select bind:value={count}>{#each [8,16,32,64] as n}<option value={n}>{n}</option>{/each}</select></label>{/if}
      <span>{model.size} × {model.size} px · {fps} fps · {total} frame{total===1?"":"s"}</span>
    </div>
    {#if available && !part && pass === "Color"}
      <label class="layer">Layer
        <select aria-label="Layer" bind:value={isolate} onchange={()=>saved=""}>
          <option value={0}>{outfit}</option>
          {#each garments as garment, id}
            {#if available & (1 << id)}<option value={id}>{garment} only</option>{/if}
          {/each}
        </select>
      </label>
    {/if}
    <div class="strip">
      {#key clips}
        {#each clips.length === 1 ? clips[0].frames.slice(0,8) : clips.map(c=>c.frames[0]) as pose}
          <canvas use:thumbnail={pose}></canvas>
        {/each}
      {/key}
    </div>
    <p>{model.size * columns} × {model.size * clips.length} px sheet · {part ? parts[part] : pass === "Color" ? (layer ? garments[layer] : outfit) : pass} · {clips.length === 8 ? "S, SE, E, NE, N, NW, W, SW" : "Left to right"}</p>
    {#if !part && pass==="Color" && outfit==="Gear" && !layer && noGear}<p class="error">Add a visible item in Gear to render equipment.</p>{/if}
  </fieldset>
  <div class="result" aria-live="polite">
  {#if error}<p class="error" role="alert">{error}</p>
  {:else if busy}<span><LoaderCircle size={14}/> Rendering {percent}%</span>
  {:else if saved}<button class="saved" onclick={()=>revealItemInDir(saved).catch(e=>error=errorMessage(e))}><FolderOpen size={14}/> {exportedCount > 1 ? "Show " + exportedCount + " exported sheets" : "Show exported sheet"}</button>
  {:else}<p>Save editable drafts to Animate or write a transparent PNG and JSON to the project’s exports folder.</p>{/if}
  </div>
  <footer>
    {#if available && !part && pass === "Color"}
      <button disabled={!canSave} title="One matching sheet per garment, plus body and visible attachments" onclick={()=>save(true,true)}>Export layers</button>
    {/if}
    <button disabled={!canSave} onclick={()=>save(true)}><FileImage size={14}/> Export sheet</button>
    <button class="primary" disabled={!canSave} onclick={()=>save(false)}><Clapperboard size={14}/> Save {clips.length===1?"animation":"8 animations"}</button>
  </footer>
</dialog>

<style>
  dialog { padding:18px; width:min(510px,92vw); color:var(--text); background:var(--surface); border:1px solid var(--border-strong); border-radius:12px; font-size:12px; }
  dialog::backdrop { background:#000a; }
  fieldset { padding:0; margin:0; min-width:0; border:0; }
  header,footer,.options,.bar,.strip,button,label, .result span { display:flex; gap:8px; align-items:center; }
  header { font-size:15px; justify-content:space-between; margin-bottom:18px; }
  header button { padding:5px; background:none; border:none; }
  button,select,input { font:inherit; padding:8px 11px; color:var(--text); background:var(--bg); border:1px solid var(--border); border-radius:6px; }
  button,select { cursor:pointer; }
  button:hover,.chosen { border-color:var(--accent); }
  .chosen { background:var(--accent-dim); }
  .primary { color:var(--bg); background:var(--accent); font-weight:600; }
  button:disabled { opacity:.6; cursor:default; }
  input,.options button { min-width:0; flex:1; }
  .options { margin:14px 0; }
  .options button { flex-direction:column; align-items:start; gap:5px; }
  small,p,label,.bar { color:var(--muted); font-size:11px; }
  .bar,footer { flex-wrap:wrap; }
  .layer { margin-top:10px; }
  .bar span { margin-left:auto; }
  .strip { margin-top:12px; background:var(--preview); border-radius:6px; padding:8px; gap:0; }
  canvas { width:12.5%; image-rendering:pixelated; }
  p { line-height:1.5; }
  .error { color:#e97c72; }
  .saved { color:var(--accent); }
  footer { justify-content:flex-end; margin-top:16px; }
  .result { min-height:36px; display:flex; align-items:center; }
  .result p { margin:0; }
  .result span { color:var(--muted); }
</style>
