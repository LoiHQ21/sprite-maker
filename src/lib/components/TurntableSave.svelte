<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Clapperboard, FileImage, FolderOpen, LoaderCircle, X } from "lucide-svelte";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { api } from "$lib/api";
  import { errorMessage, type Animation } from "$lib/types";
  import { encodeFrame, outputs, planClips, type Output } from "$lib/turntable/clips";
  import { drawFrame, putPixels, type Outfit } from "$lib/turntable/preview";
  import { parts } from "$lib/turntable/pose";
  import { passes, type Frame, type Pass } from "$lib/turntable/render";
  import type { Volume } from "$lib/turntable/volume";
  import type { LoadedLayer } from "$lib/turntable/wardrobe";

  let { workspaceId, worktreeId, name, model, frame, layers, outfit, initialPass, initialPart, fps, steps, stops, onClose, onSaved }: {
    workspaceId: string; worktreeId?: string; name: string; model: Volume; frame: Frame; layers: LoadedLayer[];
    outfit: Outfit; initialPass: Pass; initialPart: number; fps: number; steps: number; stops: number;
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
  const canSave = $derived(!busy && !!label.trim() && !(part === 0 && pass === "Color" && outfit === "Gear" && !layers.length));
  onMount(() => dialog.showModal());

  function thumbnail(canvas: HTMLCanvasElement, pose: Frame) {
    $effect(() => { putPixels(canvas, drawFrame(model, pose, layers, outfit, pass, part).pixels, model.size); });
  }
  async function save(sheet: boolean) {
    if (!canSave) return;
    busy = true;
    error = saved = "";
    percent = 0;
    let done = 0;
    try {
      const encoded: { suffix: string; frames: string[] }[] = [];
      for (const clip of clips) {
        const frames: string[] = [];
        for (const pose of clip.frames) {
          const { pixels } = drawFrame(model, pose, layers, outfit, pass, part);
          frames.push(encodeFrame(pixels));
          percent = Math.round(++done / total * 100);
          if (done % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
        }
        encoded.push({ suffix: clip.suffix, frames });
      }
      const input = { workspaceId, worktreeId, name: label.trim(), fps, size: model.size, clips: encoded };
      if (sheet) {
        const exported = await api.exportTurntableSheet(input);
        saved = exported.pngPath;
      } else {
        const animations = await api.saveTurntable(input);
        await onSaved(animations);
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
    <div class="strip">
      {#key clips}
        {#each clips.length === 1 ? clips[0].frames.slice(0,8) : clips.map(c=>c.frames[0]) as pose}
          <canvas use:thumbnail={pose}></canvas>
        {/each}
      {/key}
    </div>
    <p>{model.size * columns} × {model.size * clips.length} px sheet · {part ? parts[part] : pass === "Color" ? outfit : pass} · {clips.length === 8 ? "S, SE, E, NE, N, NW, W, SW" : "Left to right"}</p>
    {#if !part && pass==="Color" && outfit==="Gear" && !layers.length}<p class="error">Add a visible item in Gear to render equipment.</p>{/if}
    <p>Save editable drafts to Animate or write a transparent PNG and JSON to the project’s exports folder.</p>
  </fieldset>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if saved}<button class="saved" onclick={()=>revealItemInDir(saved).catch(e=>error=errorMessage(e))}><FolderOpen size={14}/> Show exported sheet</button>{/if}
  <footer>
    {#if busy}<span><LoaderCircle size={14}/> Rendering {percent}%</span>{/if}
    <button disabled={!canSave} onclick={()=>save(true)}><FileImage size={14}/> Export sheet</button>
    <button class="primary" disabled={!canSave} onclick={()=>save(false)}><Clapperboard size={14}/> Save {clips.length===1?"animation":"8 animations"}</button>
  </footer>
</dialog>

<style>
  dialog { padding:18px; width:min(510px,92vw); color:var(--text); background:var(--surface); border:1px solid var(--border-strong); border-radius:12px; font-size:12px; }
  dialog::backdrop { background:#000a; }
  fieldset { padding:0; margin:0; min-width:0; border:0; }
  header,footer,.options,.bar,.strip,button,label,footer span { display:flex; gap:8px; align-items:center; }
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
  .bar { flex-wrap:wrap; }
  .bar span { margin-left:auto; }
  .strip { margin-top:12px; background:var(--preview); border-radius:6px; padding:8px; gap:0; }
  canvas { width:12.5%; image-rendering:pixelated; }
  p { line-height:1.5; }
  .error { color:#e97c72; }
  .saved { color:var(--accent); }
  footer { justify-content:flex-end; margin-top:16px; }
  footer span { margin-right:auto; font-size:11px; }
</style>
