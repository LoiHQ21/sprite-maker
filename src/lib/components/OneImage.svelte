<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { open } from "@tauri-apps/plugin-dialog";
  import { ArrowRight, FileImage, Footprints, Search, Sparkles, Upload, X } from "lucide-svelte";
  import { api, assetUrl } from "$lib/api";
  import { errorMessage, type Asset, type ProviderStatus } from "$lib/types";
  import { bounds, directions, sizes, type Raster, type Sources } from "$lib/turntable/volume";
  import { loadSources, singleImage, emptySlots, type Slot } from "$lib/turntable/sources";
  import { changeAngle, defaultPrep, prepare, replaceCut, startDraft, suggestedSize, type Preparation, type SingleSetup } from "$lib/turntable/single";
  import { maskKind, reviewViews } from "$lib/turntable/ai-flow";
  import AiRefine from "./AiRefine.svelte";
  import { detectGrid } from "$lib/turntable/pixel-grid";
  import ClothingEditor from "./ClothingEditor.svelte";

  let {workspaceId, worktreeId, assets, imageProviders, initial, previous, onApply, onImported, onClose}: {
    workspaceId:string; worktreeId?:string; assets:Asset[]; imageProviders:ProviderStatus[]; initial?:Slot[]; previous?:SingleSetup;
    onApply:(slots:Slot[], name:string, single:SingleSetup, quick:boolean)=>void;
    onImported:(items:Asset[])=>void; onClose:()=>void;
  } = $props();

  let dialog: HTMLDialogElement;
  let busy = $state(false), error = $state(""), search = $state("");
  let slots = $state<Slot[]>(emptySlots());
  let settings = $state<Preparation>({...defaultPrep});
  let raw = $state.raw<Sources>([]);
  let front = $state.raw<Raster>();
  let mode = $state<"Mask" | "Original" | "Suit">("Mask");
  let prepared = $state.raw<Sources>([]);
  let draft = $state.raw<SingleSetup>();
  let undo = $state.raw<SingleSetup>();
  let initialDraft: SingleSetup | undefined;
  let discard = $state<"close" | "change">();
  let notes = $state("");
  // Save the cut and its origin together. Local masks have no cut, and
  // restoring that state lets them track subsequent front-view changes.
  type Cut = Pick<SingleSetup,"labels"|"source"|"kind"> | undefined;
  type History = { past: Cut[]; future: Cut[] };
  let histories = $state.raw<History[]>([]);
  let facing = $state(0), revision = $state(0), ai = $state(false), refining = $state(false);
  const history = $derived(histories[facing] ?? {past:[],future:[]});
  const newerEdits = $derived(directions.filter((_,i)=>histories[i]?.past.length));
  const pending = $derived(busy || refining);
  const views = $derived(front && draft ? reviewViews(prepared, draft) : []);
  const changed = $derived(draft && (draft.kind || draft.angles?.some(Boolean)));
  const kind = $derived(draft && maskKind(draft,facing));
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
      saved = recipe ? $state.snapshot(recipe) : undefined;
      notes = saved?.notes ?? "";
      ai = false;
      undo = undefined;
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
    histories = [];
    error = "";
    try {
      prepared = raw.map((sprite,i)=> sprite && prepare(sprite, i ? {...settings,grid:0} : settings));
      const image = prepared[0]!;
      undo = undefined;
      facing = 0;
      mode = "Mask";
      revision++;
      draft = startDraft(prepared, $state.snapshot(settings), saved);
      initialDraft = draft;
      front = image;
    } catch(e) {
      error = errorMessage(e);
      front = undefined;
      draft = undefined;
    }
  }
  function update(next: SingleSetup, first = true) {
    if (first) undo = draft;
    histories = [];
    draft = next;
    revision++;
  }
  function resetFacing(keepDrawing = false) {
    if (!draft) return;
    if (facing) {
      const image = draft.angles?.[facing]?.image;
      update(changeAngle(draft,facing,keepDrawing && image ? {image} : undefined));
    }
    else {
      const local = startDraft(prepared, $state.snapshot(settings));
      update({ ...draft, kind:undefined, labels:local.labels });
    }
  }
  function currentCut(saved: SingleSetup): Cut {
    if (facing) return saved.angles?.[facing]?.cut;
    const {labels,source,kind} = saved;
    return {labels,source,kind};
  }
  function record(next: History) {
    const copy = histories.slice();
    copy[facing] = next;
    histories = copy;
  }
  function editMask(value: Uint8Array) {
    if (!draft || refining) return;
    record({past:[...history.past.slice(-31),currentCut(draft)],future:[]});
    draft = replaceCut(draft,facing,views[facing],value,"manual");
  }
  function travel(back: boolean) {
    if (!draft || refining) return;
    const {past,future} = history;
    const stack = back ? past : future;
    if (!stack.length) return;
    const cut = stack.at(-1), current = currentCut(draft);
    record(back ? {past:past.slice(0,-1),future:[...future,current]}
      : {past:[...past,current],future:future.slice(0,-1)});
    if (!facing) draft = {...draft,...cut};
    else {
      const image = draft.angles?.[facing]?.image;
      draft = changeAngle(draft,facing,image || cut ? {image,cut} : undefined);
    }
  }
  function hasUnsavedChanges() {
    if (!draft || !initialDraft) return false;
    if (notes.trim() !== (initialDraft.notes ?? "")) return true;
    if (draft === initialDraft) return false;
    if (draft.kind !== initialDraft.kind || draft.labels !== initialDraft.labels) return true;
    // An undone local edit leaves an empty slot, equivalent to an absent one.
    for (let i=1; i<directions.length; i++) {
      const before = initialDraft.angles?.[i], now = draft.angles?.[i];
      if (before?.image !== now?.image || before?.cut?.kind !== now?.cut?.kind ||
          before?.cut?.labels !== now?.cut?.labels) return true;
    }
    return false;
  }
  function requestExit(action:"close"|"change") {
    if (pending) return;
    if (hasUnsavedChanges()) discard = action;
    else leave(action);
  }
  function leave(action:"close"|"change") {
    discard = undefined;
    if (action === "close") { onClose(); return; }
    raw = [];
    front = undefined;
    draft = undefined;
    error = "";
  }
  function thumb(canvas:HTMLCanvasElement, view:Raster) {
    const {left, top, w, h} = bounds(view);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(view.width,view.height);
    pixels.data.set(view.data);
    ctx.putImageData(pixels,-left,-top);
    const scale = Math.max(1, Math.floor(Math.min(82/w,58/h)*window.devicePixelRatio)) / window.devicePixelRatio;
    canvas.style.width = w*scale + "px";
  }
  function apply(quick:boolean) {
    if (front && draft && !pending && !error) onApply($state.snapshot(slots),name,{...draft,notes:notes.trim() || undefined},quick);
  }
</script>

<dialog bind:this={dialog} aria-label="One image to eight directions" oncancel={e=>{e.preventDefault();if(discard)discard=undefined;else requestExit("close");}}>
  <header inert={!!discard}>
    <div><small>TURNTABLE · TRUE PIXEL</small><h2>One image to eight directions</h2></div>
    {#if raw.length}<button disabled={pending} onclick={()=>requestExit("change")}>Change image</button>{/if}
    <button class="icon" aria-label="Close" disabled={pending} onclick={()=>requestExit("close")}><X size={16}/></button>
  </header>
  <div class="content" inert={!!discard}>
    {#if !raw.length}
      <section class="start">
        <FileImage size={32}/>
        <b>Choose a full-body front view</b>
        <p>Start with a standing character, feet apart and arms clear of the torso.<br/>A transparent or plain background works best.</p>
        <button class="primary" disabled={pending} onclick={importOne}><Upload size={14}/> Import PNG or WebP</button>
      </section>
      {#if assets.length}
        <label class="search"><Search size={14}/><input type="search" aria-label="Search project artwork" placeholder="Find a project sprite" bind:value={search}/></label>
        <div class="tiles">
          {#each filtered as asset (asset.id)}
            <button disabled={pending} title={asset.name} onclick={()=>select([singleImage(asset.id), ...emptySlots().slice(1)], assets)}>
              <img src={assetUrl(asset.path)} alt="" loading="lazy" crossorigin="anonymous"/><span>{asset.name}</span>
            </button>
          {/each}
        </div>
      {/if}
    {:else}
      <div class="split">
        <div inert={refining}>
          <div class="heading">
            <h3>Clothing mask · {directions[facing]}</h3>
            {#if draft && front}
              <span>{kind==="ai"?"AI mask":kind==="manual"?"Hand painted":"Automatic"}</span>
              {#if kind}<button class="small" onclick={()=>resetFacing(true)} title="Use automatic labels and unlock this mask">Reset mask</button>{/if}
              {#if draft.angles?.[facing]?.image}
                <button class="small" onclick={()=>resetFacing()} title="Restore this direction and mask to the local result">Reset {directions[facing]}</button>
              {/if}
            {/if}
          </div>
          {#if front && draft}
            {#key revision + "-" + facing}
              <ClothingEditor bind:mode image={views[facing]} mask={views[facing].fabric!.labels} onChange={editMask}
                undo={history.past.length ? ()=>travel(true) : undefined}
                redo={history.future.length ? ()=>travel(false) : undefined}
                reset={kind ? ()=>resetFacing(true) : undefined}/>
            {/key}
          {:else}
            <p>Adjust the pixel settings or try another drawing.</p>
          {/if}
        </div>
        <div>
          <div class="tabs">
            <button disabled={refining} aria-pressed={!ai} onclick={()=>ai=false}>True pixel grid</button>
            <button disabled={!front||refining} aria-pressed={ai} onclick={()=>ai=true}><Sparkles size={14}/> AI refinement</button>
          </div>
          <div hidden={!ai}>
            {#if front && draft}
              <AiRefine {workspaceId} {imageProviders} {draft} {prepared} {views} {facing} bind:notes bind:busy={refining} onResult={update}/>
            {/if}
          </div>
          <div hidden={ai}>
          <fieldset disabled={!!changed}>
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
          {#if changed}
            <div class="heading">
              <span>Grid locked to your edits</span>
              <button class="small" onclick={()=>{saved=undefined;update(startDraft(prepared,$state.snapshot(settings)))}}>Reset all edits</button>
            </div>
          {:else}
            <p>Keep the original grid or adjust the pixel size first. Use <b>AI refinement</b> to redraw missing views and separate garments.</p>
          {/if}
          </div>
          <div class="heading">
            <h3>Select a direction</h3>
            {#if undo}
              <button disabled={pending || !!newerEdits.length} class="small"
                title={newerEdits.length ? "Undo newer mask edits first on " + newerEdits.join(", ") : "Restore the previous drawings and masks"}
                onclick={()=>{draft=undo;undo=undefined;histories=[];revision++;}}>Undo last pass</button>
            {/if}
          </div>
          <div class="facing">
            {#each views as view,i (view)}
              {@const origin = slots[i] ? "Original" : draft?.angles?.[i]?.image ? "AI" : "Local"}
              <button disabled={pending} aria-pressed={facing===i} aria-label={"Edit "+directions[i]+" · "+origin} onclick={()=>facing=i}>
                <canvas use:thumb={view}></canvas><span><b>{directions[i]}</b> · {origin}</span>
              </button>
            {/each}
          </div>
          <p>Check the back and sides. Use <b>Set views</b> to supply your own drawing or <b>Gear</b> to hide and recolor clothes.</p>
        </div>
      </div>
    {/if}
  </div>
  {#if error}<div class="error" role="alert">{error}</div>{/if}
  <footer>
    {#if discard}
    <span role="alert">Discard the unsaved changes to this character?</span>
    <button onclick={()=>leave(discard!)}>Discard changes</button>
    <button class="primary" onclick={()=>discard=undefined}>Keep editing</button>
    {:else}
    <span>{busy ? "Opening artwork…" : refining ? "Working on your character…" : front ? name : "Your original file stays unchanged."}</span>
    <button disabled={pending} onclick={()=>requestExit("close")}>Cancel</button>
    {#if raw.length}
      <button disabled={!front||pending} onclick={()=>apply(false)}>{editing?"Apply changes":"Preview walk"}<ArrowRight size={14}/></button>
      <button disabled={!front||pending} class="primary" onclick={()=>apply(true)}><Footprints size={15}/> Save 8 walks</button>
    {/if}
    {/if}
  </footer>
</dialog>

<style>
  dialog { width:min(924px,95vw); max-height:94vh; padding:0; color:var(--text); background:var(--surface); border:1px solid var(--border-strong); border-radius:14px; font-size:12px; }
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
  small,.start :global(svg) { color:var(--accent); }
  .heading,.tabs { display:flex; align-items:center; gap:8px; min-height:30px; margin-bottom:6px; }
  .heading span { color:var(--muted); font-size:11px; }
  .heading h3 { margin-right:auto; }
  .heading .small { height:24px; font-size:11px; margin-left:auto; }
  .tabs button { flex:1; }
  button[aria-pressed=true] { color:var(--accent); border-color:var(--accent); background:var(--accent-dim); }
  p { color:var(--muted); font-size:12px; line-height:1.55; }
  p b { color:var(--text); }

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
  .facing { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; }
  .facing button { display:grid; grid-template-rows:1fr auto; justify-content:stretch; gap:2px; height:auto; min-height:74px; padding:4px; font-size:10px; }
  .facing span { color:var(--muted); }
  .facing b { color:var(--text); }
  .facing button[aria-pressed=true] span,.facing button[aria-pressed=true] b { color:var(--accent); }
  canvas { image-rendering:pixelated; display:block; margin:auto; max-width:100%; width:auto; }
  .error { color:var(--danger,#ff9489); padding:10px 18px; }
  @media(max-width:740px){ .split{grid-template-columns:1fr} }
</style>
