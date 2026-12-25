<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { open } from "@tauri-apps/plugin-dialog";
  import { ArrowRight, FileImage, Footprints, Search, Upload, X } from "lucide-svelte";
  import { api, assetUrl } from "$lib/api";
  import { errorMessage, type Asset } from "$lib/types";
  import { directions, sizes, type Raster, type Sources } from "$lib/turntable/volume";
  import { loadSources, singleImage, emptySlots, type Slot } from "$lib/turntable/sources";
  import { defaultPrep, loadCut, prepare, saveCut, suggestedSize, type Preparation, type SingleSetup } from "$lib/turntable/single";
  import { synthesize } from "$lib/turntable/facings";
  import { detectGrid } from "$lib/turntable/pixel-grid";
  import { putPixels } from "$lib/turntable/preview";
  import ClothingEditor from "./ClothingEditor.svelte";

  let {workspaceId, worktreeId, assets, initial, previous, onApply, onImported, onClose}: {
    workspaceId:string; worktreeId?:string; assets:Asset[]; initial?:Slot[]; previous?:SingleSetup;
    onApply:(slots:Slot[], name:string, single:SingleSetup, quick:boolean)=>void;
    onImported:(items:Asset[])=>void; onClose:()=>void;
  } = $props();

  let dialog: HTMLDialogElement;
  let busy = $state(false), error = $state(""), search = $state("");
  let slots = $state<Slot[]>(emptySlots());
  let settings = $state<Preparation>({...defaultPrep});
  let raw = $state.raw<Sources>([]);
  let front = $state.raw<Raster>();
  let mask = $state.raw<Uint8Array>(new Uint8Array());
  let views = $state.raw<Raster[]>([]);
  let grid = $state(1), name = $state("");
  let saved: SingleSetup | undefined;
  const filtered = $derived(assets.filter(a=>a.name.toLowerCase().includes(search.toLowerCase().trim())));
  const editing = $derived(!!previous && slots[0]?.assetId === initial?.[0]?.assetId);

  onMount(() => {
    dialog.showModal();
    if (initial?.[0]) void select($state.snapshot(initial), assets, untrack(()=>previous));
    return () => dialog.close();
  });

  async function importOne() {
    busy = true;
    error = "";
    try {
      const path = await open({multiple:false,title:"Choose a front-facing character",filters:[{name:"Character",extensions:["png","webp"]}]});
      if (!path) return;
      const asset = await api.importAsset(workspaceId, path, "characters");
      if (worktreeId) await api.linkAssetToWorktree(worktreeId, asset.id);
      onImported([asset]);
      await select([singleImage(asset.id), ...emptySlots().slice(1)], [asset]);
    } catch (e) { error = errorMessage(e); }
    finally { busy = false; }
  }
  async function select(next:Slot[], files:Asset[], recipe?:SingleSetup) {
    busy = true;
    error = "";
    try {
      const loaded = await loadSources(next, files, true);
      const image = loaded[0]!;
      grid = detectGrid(image);
      name = files.find(a=>a.id===next[0]?.assetId)?.name ?? "Character";
      slots = next;
      raw = loaded;
      saved = recipe;
      let suggested = defaultPrep.size;
      if (!recipe) {
        try { suggested = suggestedSize(image); } catch { /* refresh shows how to adjust the grid. */ }
      }
      settings = recipe ? {size:recipe.size,grid:recipe.grid,maxColors:recipe.maxColors,removeBackground:recipe.removeBackground}
        : {...defaultPrep, size:suggested};
      refresh();
    } catch(e) { error = errorMessage(e); }
    finally { busy = false; }
  }
  function refresh() {
    error = "";
    try {
      const prepared = raw.map((sprite,i)=> sprite && prepare(sprite, i ? {...settings,grid:0} : settings));
      const image = prepared[0]!;
      const estimated = synthesize(image);
      views = estimated.views.map((v,i)=>prepared[i] ?? v);
      mask = loadCut(image, saved);
      front = image;
    } catch(e) {
      error = errorMessage(e);
      front = undefined;
      views = [];
    }
  }
  function thumb(canvas:HTMLCanvasElement, view:Raster) {
    putPixels(canvas, view.data, view.width);
    canvas.style.width = view.width * Math.max(1, Math.floor(80 / view.width)) + "px";
  }
  function apply(quick:boolean) {
    if (front && !error) onApply($state.snapshot(slots),name,saveCut($state.snapshot(settings),front,mask),quick);
  }
</script>

<dialog bind:this={dialog} aria-label="One image to eight directions" oncancel={e=>{e.preventDefault();if(!busy)onClose();}}>
  <header>
    <div><small>TURNTABLE · LOCAL</small><h2>One image to eight directions</h2></div>
    {#if raw.length}<button disabled={busy} onclick={()=>{raw=[]; front=undefined; error=""; views=[]}}>Change image</button>{/if}
    <button class="icon" aria-label="Close" disabled={busy} onclick={onClose}><X size={16}/></button>
  </header>
  <div class="content">
    {#if !raw.length}
      <section class="start">
        <FileImage size={32}/>
        <b>Choose a full-body front view</b>
        <p>Start with a standing character, feet apart and arms clear of the torso.<br/>A transparent or plain background works best.</p>
        <button class="primary" disabled={busy} onclick={importOne}><Upload size={14}/> Import PNG or WebP</button>
      </section>
      {#if assets.length}
        <label class="search"><Search size={14}/><input type="search" aria-label="Search project artwork" placeholder="Find a project sprite" bind:value={search}/></label>
        <div class="tiles">
          {#each filtered as asset (asset.id)}
            <button disabled={busy} title={asset.name} onclick={()=>select([singleImage(asset.id), ...emptySlots().slice(1)], assets)}>
              <img src={assetUrl(asset.path)} alt="" loading="lazy" crossorigin="anonymous"/><span>{asset.name}</span>
            </button>
          {/each}
        </div>
      {/if}
    {:else}
      <div class="split">
        <div>
          <h3>Clothing mask</h3>
          {#if front}
            {#key front}
              <ClothingEditor image={front} {mask} onChange={value=>{mask=value; saved=saveCut($state.snapshot(settings),front!,value);}}/>
            {/key}
          {:else}
            <p>Adjust the pixel settings or try another drawing.</p>
          {/if}
        </div>
        <div>
          <h3>True pixel grid</h3>
          <fieldset>
            <label>Frame<select aria-label="Frame" bind:value={settings.size} onchange={refresh}>{#each sizes as n}<option value={n}>{n} × {n} px</option>{/each}</select></label>
            <label>Source pixels<select aria-label="Source pixels" bind:value={settings.grid} onchange={refresh}>
              <option value={0}>Auto · {+grid.toFixed(2)}×</option>
              {#each [1,2,3,4,5,6,8,10,12,16] as pitch}<option value={pitch}>{pitch}×</option>{/each}
            </select></label>
            <label>Palette<select aria-label="Palette" bind:value={settings.maxColors} onchange={refresh}>
              {#each [8,16,24,32,48,64,128,0] as colors}<option value={colors}>{colors ? colors+" colors" : "Original"}</option>{/each}
            </select></label>
            <label>Remove plain background<input type="checkbox" bind:checked={settings.removeBackground} onchange={refresh}/></label>
          </fieldset>
          <p>Smaller frames reduce detail. Larger ones keep native pixels and add padding. Settings can reset the mask.</p>
          <h3>Facing preview</h3>
          <div class="facing">
            {#each views as view,i (view)}
              <div class:original={!!slots[i]}>
                <canvas use:thumb={view}></canvas><span>{directions[i]}</span>
              </div>
            {/each}
          </div>
          <p>Highlighted views are yours. The others are estimates. Use <b>Set views</b> to supply a missing detail or replace an angle.</p>
          <p>Check the mask, then try <b>Gear</b> to hide or recolor pieces. A neutral suit fills the covered areas.</p>
        </div>
      </div>
    {/if}
  </div>
  {#if error}<div class="error" role="alert">{error}</div>{/if}
  <footer>
    <span>{busy ? "Opening artwork…" : front ? name : "Your original file stays unchanged."}</span>
    <button disabled={busy} onclick={onClose}>Cancel</button>
    {#if raw.length}
      <button disabled={!front||busy} onclick={()=>apply(false)}>{editing?"Apply changes":"Preview walk"}<ArrowRight size={14}/></button>
      <button disabled={!front||busy} class="primary" onclick={()=>apply(true)}><Footprints size={15}/> Save 8 walks</button>
    {/if}
  </footer>
</dialog>

<style>
  dialog { width:min(866px,95vw); max-height:94vh; padding:0; color:var(--text); background:var(--surface); border:1px solid var(--border-strong); border-radius:14px; font-size:12px; }
  dialog[open] { display:flex; flex-direction:column; }
  dialog::backdrop { background:#060812b8; }
  header, footer,button,label,.search { display:flex; align-items:center; gap:8px; }
  header,footer { padding:14px 18px; }
  header { border-bottom:1px solid var(--border); }
  header div,footer span { flex:1; min-width:0; }
  footer { border-top:1px solid var(--border); }
  footer span,.tiles span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; color:var(--muted); }
  .content { overflow:auto; padding:18px; }
  h2,h3,p { margin:0; }
  h2 { font-size:17px; margin-top:4px; }
  h3,small { font-size:10px; letter-spacing:.1em; text-transform:uppercase; font-weight:700; }
  small,.original,.start :global(svg) { color:var(--accent); }
  h3 { margin-bottom:11px; }
  p { color:var(--muted); font-size:12px; line-height:1.55; }
  p b { color:var(--text); }
  p+h3 { margin-top:19px; }
  button,select,.search { background:var(--preview); color:var(--text); border:1px solid var(--border); border-radius:7px; font:inherit; cursor:pointer; padding:0 10px; height:32px; justify-content:center; }
  button:hover,select:hover { border-color:var(--accent); }
  button:disabled { cursor:default; opacity:.5; }
  .primary { background:var(--accent); color:var(--bg); font-weight:700; }
  .primary :global(svg) { color:inherit; }
  .icon { border:0; background:none; padding:0 5px; }
  .start { display:grid; justify-items:center; gap:13px; padding:36px 12px; text-align:center; background:var(--preview); border:1px dashed var(--border-strong); border-radius:11px; }
  .start b { font-size:16px; }
  .search { margin:18px 0 12px; color:var(--muted); }
  .search input { width:100%; background:none; border:0; color:var(--text); font:inherit; }
  .tiles { display:grid; grid-template-columns:repeat(auto-fill,minmax(102px,1fr)); gap:8px; max-height:35vh; overflow:auto; }
  .tiles button { height:115px; padding:6px; flex-direction:column; }
  .tiles span { max-width:100%; }
  img { max-width:100%; height:76px; object-fit:contain; image-rendering:pixelated; }
  .split { display:grid; grid-template-columns:minmax(0,1.06fr) minmax(0,1fr); gap:24px; }
  fieldset { margin:0; padding:2px 12px; background:var(--sidebar); border:1px solid var(--border); border-radius:9px; }
  label { justify-content:space-between; margin:7px 0; }
  select { height:27px; min-width:110px; }
  input { accent-color:var(--accent); }
  .split p { margin:9px 0; }
  .facing { display:grid; grid-template-columns:repeat(4,1fr); gap:6px; }
  .facing div { text-align:center; background:var(--preview); padding:4px; border-radius:7px; border:1px solid var(--border); font-size:10px; }
  .facing .original { border-color:var(--accent); }
  canvas { image-rendering:pixelated; display:block; margin:auto; max-width:100%; width:auto; max-height:80px; }
  .error { color:var(--danger,#ff9489); padding:10px 18px; }
  @media(max-width:740px){ .split{grid-template-columns:1fr} }
</style>
