<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Box, ChevronLeft, ChevronRight, Clapperboard, ImagePlus, Pause, Play, RotateCcw, RotateCw, Scan, ZoomIn, ZoomOut } from "lucide-svelte";
  import { api } from "$lib/api";
  import { errorMessage, type Animation, type Asset, type ProviderStatus } from "$lib/types";
  import { directions, inks, sizes, snap, wrap, type View, type Volume } from "$lib/turntable/volume";
  import { defaultFit, fitSkeleton, motions, parts, type Fit, type Motion } from "$lib/turntable/pose";
  import { passes, type Frame, type Pass } from "$lib/turntable/render";
  import { standardBody, mannequin, type Body } from "$lib/turntable/mannequin";
  import { grids, guessGrid, sheetCells, directionalSets, emptySlots, singleImage, loadSources, type Slot } from "$lib/turntable/sources";
  import { isLayer, loadLayers, type Layer, type LoadedLayer } from "$lib/turntable/wardrobe";
  import { putPixels, type Outfit } from "$lib/turntable/preview";
  import { cleanClothing, type Clothing } from "$lib/turntable/fabric";
  import { pieces, type SingleSetup } from "$lib/turntable/single";
  import { garments } from "$lib/turntable/clothes";
  import OneImage from "./OneImage.svelte";
  import TurntableStage from "./TurntableStage.svelte";
  import TurntableSources from "./TurntableSources.svelte";
  import TurntableSave from "./TurntableSave.svelte";
  import TurntableWardrobe from "./TurntableWardrobe.svelte";

  let { workspaceId, worktreeId, assets, animations, imageProviders = [], onImported, onSaved, onError, onPrompt, initialAsset, onConsumed }: {
    imageProviders?: ProviderStatus[]; initialAsset?: Asset; onConsumed?: () => void;
    workspaceId: string; worktreeId?: string; assets: Asset[]; animations: Animation[];
    onImported: (assets: Asset[]) => void; onSaved: (clips: Animation[]) => Promise<void>;
    onError: (message: string) => void; onPrompt: (draft: string, columns: 4 | 8) => void;
  } = $props();

  type Setup = {
    name: string; slots: Slot[]; layers: Layer[]; body: Body; fit: Fit | null;
    single?: SingleSetup; clothing?: Clothing;
    size: number; sourceTilt: number; tilt: number; motion: Motion; steps: number; fps: number;
  };
  const key = $derived("turntable:v1:" + workspaceId + ":" + (worktreeId ?? "general"));
  const modes = ["Stage", "Compare", "Field"] as const;
  const tabs = ["Motion", "Design", "Gear"] as const;
  const outfits: Outfit[] = ["Dressed", "Body", "Gear"];

  let setup = $state<Setup>({
    name: "Pip", slots: emptySlots(), body: { ...standardBody }, layers: [], fit: null,
    size: 64, sourceTilt: 0, tilt: 8, motion: "Idle", steps: 12, fps: 12,
  });
  let sourceDraft = $state<Slot[]>();
  let ready = $state(false), building = $state(false), dressing = $state(false);
  let issue = $state(""), gearIssue = $state("");
  let model = $state.raw<Volume>();
  let layers = $state.raw<LoadedLayer[]>([]);
  let tab = $state<(typeof tabs)[number]>("Motion");
  let mode = $state<(typeof modes)[number]>("Stage");
  let outfit = $state<Outfit>("Dressed");
  let pass = $state<Pass>("Color"), part = $state(0), bones = $state(false);
  let dialog = $state<"sources" | "save" | "single" | null>(null);
  let quickSave = $state(false);
  const present = $derived(pieces(model?.views ?? []));
  const aiCount = $derived(model?.views.filter(v=>v.fabric?.aiView).length ?? 0);
  const editingCut = $derived(setup.single && JSON.stringify(sourceDraft?.[0]) === JSON.stringify(setup.slots[0]));
  let zoom = $state(1), yaw = $state(22.5), stops = $state(0);
  let spinning = $state(false), playing = $state(true), moving = $state(false);
  let index = $state(0), smooth = $state(false);
  const sample = $derived(!setup.slots.some(Boolean));
  const autoFit = $derived(model ? fitSkeleton(model) : defaultFit);
  const fit = $derived(setup.fit ?? autoFit);
  const field = $derived(mode === "Field");
  const motion = $derived(field && moving ? "Walk" : setup.motion);
  const phase = $derived(motion === "Still" ? 0 : (smooth ? index : Math.floor(index)) / setup.steps);
  const frame = $derived<Frame>({ yaw: snap(yaw, stops), tilt: setup.tilt,
    motion, phase, fit, clothing: setup.clothing });
  const status = $derived(issue || (outfit === "Body" ? "" : gearIssue));

  onMount(() => {
    let alive = true;
    if (initialAsset) {
      const asset = initialAsset;
      const set = directionalSets(assets).find(s=>s.slots.some(slot=>slot?.assetId===asset.id));
      sourceDraft = set?.slots ?? [singleImage(asset.id), ...emptySlots().slice(1)];
      const grid = grids[guessGrid(asset)];
      if (!set && grid) {
        const [cols, rows] = grid;
        const cells = sheetCells(asset.id, cols, rows, 0);
        if (cells.length % 8 === 0) sourceDraft = cells.filter((_, i) => i % (cells.length / 8) === 0);
      }
      onConsumed?.();
    }
    api.getSetting(key).then(value => {
      if (!alive || !value) return;
      const saved = value as Setup;
      if (Array.isArray(saved.slots) && saved.slots.length === 8 && Array.isArray(saved.layers) && saved.layers.every(isLayer) &&
          sizes.includes(saved.size) && motions.includes(saved.motion) && saved.body && saved.steps > 0 && saved.steps <= 16) {
        setup = saved;
        if (saved.single) { stops = 8; yaw = 0; }
      }
    }).catch(e => onError(errorMessage(e))).finally(() => { if (alive) { ready = true; if(sourceDraft) dialog = sourceDraft.filter(Boolean).length === 1 ? "single" : "sources"; } });
    return () => { alive = false; };
  });

  // Store only the editable recipe. Pixels are always re-read from the project.
  $effect(() => {
    if (!ready) return;
    const recipe = $state.snapshot(setup);
    const id = key;
    const write = () => api.setSetting(id, recipe).catch(e => onError(errorMessage(e)));
    const timer = setTimeout(write, 250);
    return () => clearTimeout(timer);
  });
  onMount(() => () => {
    if (ready) void api.setSetting(key, $state.snapshot(setup)).catch(e => onError(errorMessage(e)));
  });

  $effect(() => {
    if (!ready) return;
    const slots = $state.snapshot(setup.slots);
    const body = $state.snapshot(setup.body);
    const single = $state.snapshot(setup.single);
    const tilt = setup.sourceTilt, size = setup.size;
    const files = untrack(() => assets);
    let cancelled = false, worker: Worker | undefined;
    building = true;
    issue = "";
    function fail(message: string) {
      if (!cancelled) { issue = message; quickSave = false; building = false; model = undefined; }
      worker?.terminate();
    }
    const timer = setTimeout(async () => {
      try {
        const sources = slots.some(Boolean) ? await loadSources(slots, files, !!single) : mannequin(body);
        if (cancelled) return;
        worker = new Worker(new URL("../turntable/build.worker.ts", import.meta.url), { type: "module" });
        worker.onerror = e => fail(e.message || "Could not start the reconstruction worker.");
        worker.onmessage = ({ data }: MessageEvent<{ volume?: Volume; error?: string }>) => {
          if (cancelled) return;
          if (!data.volume) return fail(data.error || "No figure found");
          model = data.volume;
          building = false;
          worker?.terminate();
        };
        worker.postMessage({ sources, size, tilt, single });
      } catch (e) { fail(errorMessage(e)); }
    }, 85);
    return () => { cancelled = true; clearTimeout(timer); worker?.terminate(); };
  });

  $effect(() => {
    let cancelled = false;
    dressing = true;
    gearIssue = "";
    loadLayers(setup.layers, assets).then(value => {
      if (!cancelled) layers = value;
    }).catch(e => {
      if (!cancelled) { layers = []; gearIssue = errorMessage(e); }
    }).finally(() => { if (!cancelled) dressing = false; });
    return () => { cancelled = true; };
  });

  $effect(() => {
    const rotate = spinning && !field, advance = (playing || moving) && motion !== "Still";
    if (dialog || (!rotate && !advance)) return;
    let task = 0, last = performance.now();
    function tick(now: number) {
      const seconds = Math.min(.1, (now - last) / 1000);
      last = now;
      if (rotate) yaw = wrap(yaw + 50 * seconds);
      if (advance) index = (index + seconds * setup.fps) % setup.steps;
      task = requestAnimationFrame(tick);
    }
    task = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(task);
  });

  $effect(() => {
    if (!quickSave || building || dressing || !model) return;
    if (status) { quickSave = false; return; }
    dialog = "save";
  });

  function turn(angle: number, pitch = setup.tilt) {
    spinning = false; yaw = wrap(angle); setup.tilt = pitch;
  }
  function assign(slots: Slot[], name: string) {
    setup.single = undefined; setup.clothing = undefined;
    sourceDraft = undefined; setup.slots = slots; setup.name = name; setup.sourceTilt = 0; setup.fit = null;
    pass = "Color"; outfit = "Dressed"; part = 0; dialog = null; turn(0, 0);
  }
  function editSingle(next?: Slot[]) {
    sourceDraft = next;
    dialog = "single";
  }

  function applySingle(slots: Slot[], name: string, single: SingleSetup, quick: boolean) {
    const same = setup.single && JSON.stringify(slots[0]) === JSON.stringify(setup.slots[0]);
    if (!same) {
      setup.fit = null;
      setup.clothing = cleanClothing();
      // Keep any hand-positioned attachments so switching characters is reversible.
      setup.layers = setup.layers.map(layer => ({ ...layer, visible: false }));
      setup.sourceTilt = 0;
    }
    setup.slots = slots;
    setup.single = single;
    setup.name = name;
    setup.size = single.size;
    if (!same || quick) {
      setup.motion = "Walk";
      setup.steps = setup.fps = 12;
      setup.tilt = setup.sourceTilt;
      turn(0);
      index = 0; playing = true; stops = 8; mode = "Stage"; tab = "Motion";
      bones = false; part = 0; pass = "Color"; outfit = "Dressed";
    }
    sourceDraft = undefined;
    dialog = null;
    building = true;
    quickSave = quick;
  }

  function step(delta: number) {
    playing = false;
    index = (Math.floor(index) + delta + setup.steps) % setup.steps;
  }
  function thumbnail(canvas: HTMLCanvasElement, view: View) {
    putPixels(canvas, view.pixels, Math.sqrt(view.pixels.length / 4));
  }
  function changeTab(value: typeof tab) {
    tab = value;
    if (tab === "Gear") { part = 0; pass = "Color"; outfit = "Dressed"; }
  }
</script>

<section class="studio">
  <header>
    <Box size={17}/><h1>{setup.name}</h1>
    <span class="meta">{sample ? "Sample" : setup.single ? "True pixel" : "Custom"} · {model?.views.length ?? 0} views</span>
    <div class="spacer"></div>
    <button class="one" disabled={!ready} onclick={()=>editSingle()}>One image</button>
    <button disabled={!ready} onclick={()=>dialog="sources"}><ImagePlus size={14}/> Set views</button>
    <button class="primary" disabled={!model || building || dressing || !!status} onclick={()=>dialog="save"}><Clapperboard size={14}/> Render</button>
  </header>
  <div class="center">
    <div class="bar">
      <div class="group">
        {#each modes as item}<button class:chosen={mode===item} onclick={()=>mode=item}>{item}</button>{/each}
      </div>
      <div class="spacer"></div>
      <button class="icon" aria-label="Zoom out" disabled={zoom<=.5} onclick={()=>zoom-=.25}><ZoomOut size={14}/></button>
      <button class="icon" aria-label="Reset zoom" onclick={()=>zoom=1}>{Math.round(zoom*100)}%</button>
      <button class="icon" aria-label="Zoom in" disabled={zoom>=2.5} onclick={()=>zoom+=.25}><ZoomIn size={14}/></button>
      <select bind:value={pass} aria-label="Inspection pass" onchange={()=>part=0}>
        {#each passes as item}<option>{item}</option>{/each}
      </select>
    </div>
    <div class="stage">
      {#if model}
        {#key model}
          <TurntableStage {model} {frame} {layers} {outfit} {pass} {part} {bones} {mode} {zoom} active={!dialog}
            onRotate={turn} onMove={angle=>{moving=angle!==null;if(angle!==null)turn(angle);}} onPart={value=>part=value}/>
        {/key}
      {/if}
      {#if building || !ready}<span class="building">Fitting views…</span>{/if}
      {#if status}<div class="issue" role="alert">{status}<button onclick={()=>issue ? dialog="sources" : changeTab("Gear")}>{issue?"Edit views":"Check gear"}</button></div>{/if}
    </div>
    <div class="playback">
      <button class="icon" aria-label="Previous pose" onclick={()=>step(-1)}><ChevronLeft size={15}/></button>
      <button class="icon play" aria-label={playing?"Pause motion":"Play motion"} onclick={()=>playing=!playing}>{#if playing}<Pause size={14}/>{:else}<Play size={14}/>{/if}</button>
      <button class="icon" aria-label="Next pose" onclick={()=>step(1)}><ChevronRight size={15}/></button>
      <input aria-label="Pose" type="range" min="0" max={setup.steps-1} value={Math.floor(index)} oninput={e=>{playing=false;index=+e.currentTarget.value;}}/>
      <span>{Math.floor(index)+1} / {setup.steps}</span>
      <button class:chosen={smooth} onclick={()=>smooth=!smooth} title="Interpolate between poses in the preview">Smooth</button>
      <select aria-label="Frames per second" bind:value={setup.fps}>
        {#each [6,8,10,12,16,20,24,30] as fps}<option value={fps}>{fps} fps</option>{/each}
      </select>
    </div>
    <div class="strip">
      <div class="strip-title"><b>{setup.single ? "Eight directions" : "Source views"}</b><span>{setup.single ? setup.slots.filter(Boolean).length + " supplied · " + (aiCount ? aiCount+" AI · " : "") + (setup.slots.filter(s=>!s).length-aiCount) + " estimated · " + setup.size + " px" : model ? model.count.toLocaleString()+" voxels" : ""}</span></div>
      <div class="thumbs">
        {#key model}
          {#each directions as direction,i}
            {@const view=model?.views.find(v=>v.index===i)}
            <button class:current={Math.round(frame.yaw/45)%8===i} style:--ink={inks[i]} onclick={()=>turn(i*45)} title={direction+" · "+i*45+"°"}>
              {#if view}<canvas use:thumbnail={view}></canvas>{:else}<span>—</span>{/if}
              <small>{direction}</small>
            </button>
          {/each}
        {/key}
      </div>
    </div>
  </div>
  <aside>
    <nav>{#each tabs as item}<button class:current={tab===item} onclick={()=>changeTab(item)}>{item}</button>{/each}</nav>
    <div class="inspector">
      {#if tab === "Motion"}
        <h2>Camera</h2>
        <div class="row">
          <button class:chosen={spinning&&!field} disabled={field} onclick={()=>spinning=!spinning}><RotateCw size={13}/> Spin</button>
          <button onclick={()=>turn(0,setup.sourceTilt)}><RotateCcw size={13}/> Front</button>
        </div>
        <div class="group snap">
          {#each [0,8,16,32,64] as n}<button class:chosen={stops===n} onclick={()=>stops=n}>{n||"Free"}</button>{/each}
        </div>
        <label>Orbit <span>{Number(frame.yaw.toFixed(1))}°</span>
          <input type="range" min="0" max="360" step=".5" value={yaw} oninput={e=>turn(+e.currentTarget.value)}/>
        </label>
        <label>Tilt <span>{setup.tilt}°</span><input type="range" min="-30" max="65" bind:value={setup.tilt}/></label>
        <h2>Motion</h2>
        <div class="grid">
          {#each motions as item}
            <button class:chosen={motion===item} onclick={()=>{setup.motion=item;index=0;playing=true;}}>{item}</button>
          {/each}
        </div>
        <label>Poses per loop<select bind:value={setup.steps} onchange={()=>index=0}>{#each [4,6,8,10,12,16] as n}<option value={n}>{n}</option>{/each}</select></label>
        <h2>Inspect</h2>
        <label>Skeleton<input type="checkbox" bind:checked={bones}/></label>
        <label>Show<select bind:value={part}>{#each parts as item,i}<option value={i}>{item}</option>{/each}</select></label>
      {:else if tab === "Design"}
        <h2>Source drawings</h2>
        {#if sample}
          <p>Shape Pip here, or select Set views to use your own drawings.</p>
          <label>Suit color<input type="color" bind:value={setup.body.suit}/></label>
          {#each ["head","shoulders","legs"] as prop}
            {@const k=prop as "head"|"shoulders"|"legs"}
            <label>{prop[0].toUpperCase()+prop.slice(1)}<span>{setup.body[k]}%</span>
              <input type="range" min="75" max="125" bind:value={setup.body[k]}/>
            </label>
          {/each}
          <button onclick={()=>setup.body={...standardBody}}>Reset proportions</button>
        {:else}
          {#if setup.single}<button class="edit" onclick={()=>editSingle(setup.slots)}>Edit views, AI &amp; pixel grid</button>{/if}
          <label>Drawing tilt<span>{setup.sourceTilt}°</span><input type="range" min="0" max="45" bind:value={setup.sourceTilt}/></label>
          <p>Use 0° for level views. Increase for drawings seen from above.</p>
          <button onclick={()=>assign(emptySlots(),"Pip")}>Use sample robot</button>
        {/if}
        <h2>Skeleton fit</h2>
        <label>Show bones<input type="checkbox" bind:checked={bones}/></label>
        {#each [{label:"Neck height",id:"neck",min:15,max:55},{label:"Hip height",id:"hips",min:58,max:88},{label:"Arm boundary",id:"shoulders",min:35,max:95}] as control}
          {@const k=control.id as keyof Fit}
          <label>{control.label}<span>{fit[k]}%</span>
            <input type="range" min={control.min} max={control.max} value={fit[k]} oninput={e=>{bones=true;setup.fit={...fit,[k]:+e.currentTarget.value};}}/>
          </label>
        {/each}
        <button onclick={()=>setup.fit=null}><Scan size={13}/> Fit automatically</button>
        <p>Motion uses a biped skeleton. Use Still for objects or other body shapes.</p>
      {:else}
        <h2>Wardrobe</h2>
        <div class="group snap">
          {#each outfits as item}<button class:chosen={outfit===item} onclick={()=>outfit=item}>{item}</button>{/each}
        </div>
        {#if setup.single && setup.clothing}
          <h2>Separated clothing</h2>
          {#each garments as garment, id}
            {#if id && (present & (1 << id))}
              <div class="piece">
                <label><input type="checkbox" checked={!(setup.clothing.hidden & (1<<id))}
                  onchange={()=>{setup.clothing!.hidden ^= 1 << id; if(outfit==="Body")outfit="Dressed";}}/>{garment}</label>
                <input type="color" aria-label={"Dye "+garment} title="Recolor fabric"
                  value={setup.clothing.dyes[id] || "#74d9b6"}
                  oninput={e=>{setup.clothing!.dyes[id]=e.currentTarget.value; if(outfit==="Body")outfit="Dressed";}}/>
                <button class="icon" aria-label={"Reset "+garment+" dye"} disabled={!setup.clothing.dyes[id]}
                  onclick={()=>setup.clothing!.dyes[id]=""}><RotateCcw size={12}/></button>
              </div>
            {/if}
          {/each}
          {#if !present}<p>No clothing detected. Paint a mask to separate a piece.</p>{/if}
          <button class="edit" onclick={()=>editSingle(setup.slots)}>Edit clothing mask</button>
          <p>Hide a piece to reveal the fitted suit. Use Render → Export layers for separate sheets.</p>
          <h2>Attachments</h2>
        {/if}
        <TurntableWardrobe bind:layers={setup.layers} {assets} {workspaceId} {worktreeId} {animations} {onImported}/>
      {/if}
    </div>
    <footer>
      {#if setup.single}
        <button class="edit" onclick={()=>editSingle(setup.slots)}>True pixel · {setup.size} × {setup.size} px</button>
      {:else}
        <label>Canvas<select bind:value={setup.size}>{#each sizes as n}<option value={n}>{n} × {n} px</option>{/each}</select></label>
      {/if}
    </footer>
  </aside>
</section>

{#if dialog==="single"}
  <OneImage {imageProviders} {workspaceId} {worktreeId} {assets} initial={sourceDraft} previous={editingCut ? setup.single : undefined}
    {onImported} onApply={applySingle} onClose={()=>{sourceDraft=undefined;dialog=null;}}/>
{:else if dialog==="sources"}
  <TurntableSources {workspaceId} {worktreeId} {assets} {animations} slots={sourceDraft??setup.slots} onApply={assign} onSingle={editSingle} keepSingle={!!setup.single} {onImported} {onPrompt} onClose={()=>{sourceDraft=undefined;dialog=null;}}/>
{:else if dialog==="save" && model}
  <TurntableSave {workspaceId} {worktreeId} name={setup.name} {model} {frame} {layers} {outfit} initialPass={pass} initialPart={part} fps={setup.fps} steps={setup.steps} {stops} autoSave={quickSave} onClose={()=>{quickSave=false;dialog=null;}} {onSaved}/>
{/if}

<style>
  .one { color:var(--accent); background:var(--accent-dim); }
  .edit { width:100%; }
  .piece { display:flex; align-items:center; gap:6px; margin-bottom:8px; }
  .piece label { flex:1; justify-content:flex-start; margin:0; color:var(--text); }
  .piece input[type=color] { width:26px; height:22px; }
  .piece .icon { height:18px; }
  .studio { width:100%; height:100%; display:grid; grid-template-rows:52px minmax(0,1fr); grid-template-columns:minmax(0,1fr) clamp(212px,20vw,260px); color:var(--text); font-size:12px; }
  header,.bar,.group,.playback,.strip-title,.row,label,nav,button,.issue { display:flex; align-items:center; gap:7px; }
  header { grid-column:1/-1; padding:0 16px; border-bottom:1px solid var(--border); }
  h1 { font-size:14px; margin:0; max-width:36%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
  .meta,.strip-title span,.playback span,p { color:var(--muted); font-size:11px; }
  .meta { padding-left:6px; }
  .spacer { flex:1; }
  button,select { justify-content:center; background:var(--surface); color:var(--muted); font:inherit; font-size:11px; border:1px solid var(--border); padding:0 9px; height:29px; border-radius:6px; cursor:pointer; white-space:nowrap; }
  button:hover,select:hover { background:var(--surface-hover); color:var(--text); }
  button:disabled { opacity:.45; cursor:default; }
  button.chosen,.play { color:var(--accent); background:var(--accent-dim); border-color:color-mix(in srgb,var(--accent) 38%,transparent); }
  .primary,.primary:hover { background:var(--accent); color:var(--bg); font-weight:700; padding:0 14px; }
  .center { display:grid; grid-template-rows:46px minmax(0,1fr) 48px auto; min-height:0; min-width:0; }
  .bar,.playback { padding:0 14px; gap:5px; }
  .group { background:var(--preview); gap:2px; padding:3px; border-radius:7px; }
  .group button { height:25px; background:transparent; padding:0 10px; border:none; }
  .group .chosen,.group button:hover { background:var(--selected); color:var(--text); }
  .icon { background:transparent; border:0; padding:0 4px; min-width:24px; }
  .icon.play { background:var(--accent-dim); min-width:30px; }
  .stage { min-height:0; position:relative; display:grid; grid-template-rows:minmax(0,1fr); background:var(--preview); }
  .building,.issue { position:absolute; background:var(--surface); border:1px solid var(--border); padding:10px; border-radius:8px; left:50%; transform:translate(-50%,-50%); top:50%; }
  .issue { width:min(92%,410px); padding:16px; line-height:1.55; justify-content:space-between; }
  .issue button { color:var(--accent); }
  .playback input { margin:0 6px; flex:1; min-width:30px; }
  .playback span { font-variant-numeric:tabular-nums; min-width:43px; }
  input[type=range] { width:100%; height:4px; margin:4px 0; cursor:pointer; }
  input { accent-color:var(--accent); }
  input[type=color] { border:1px solid var(--border); border-radius:4px; padding:1px; background:transparent; cursor:pointer; }
  .strip { border-top:1px solid var(--border); padding:12px 16px 16px; }
  .strip-title { justify-content:space-between; margin-bottom:10px; font-size:11px; }
  .thumbs { display:grid; grid-template-columns:repeat(8,minmax(0,1fr)); gap:6px; }
  .thumbs button { height:clamp(60px,10vh,96px); padding:2px 0 6px; flex-direction:column; gap:1px; background:var(--preview); }
  .thumbs button.current,.thumbs button:hover { border-color:var(--ink); background:color-mix(in srgb,var(--ink) 10%,var(--preview)); }
  .thumbs canvas { image-rendering:pixelated; max-width:100%; max-height:calc(100% - 12px); aspect-ratio:1; width:auto; height:auto; }
  .thumbs small { color:var(--ink); font-size:10px; font-weight:600; }
  aside { display:grid; grid-template-rows:46px minmax(0,1fr) 52px; border-left:1px solid var(--border); background:var(--sidebar); min-height:0; }
  nav { justify-content:space-between; gap:0; border-bottom:1px solid var(--border); padding:0 8px; }
  nav button { background:none; border-radius:0; border:0; border-bottom:2px solid transparent; height:100%; flex:1; }
  nav .current { border-color:var(--accent); color:var(--text); font-weight:700; }
  .inspector { padding:14px; overflow-y:auto; }
  h2 { text-transform:uppercase; letter-spacing:.11em; color:var(--muted); font-size:10px; margin:20px 0 11px; padding-top:16px; border-top:1px solid var(--border); }
  h2:first-child { margin-top:1px; border:0; padding:0; }
  .row button,.snap button { flex:1; padding:0 4px; }
  .snap { margin:10px 0; }
  label { justify-content:space-between; flex-wrap:wrap; color:var(--muted); font-size:11px; margin:13px 0; }
  label span { color:var(--text); font-variant-numeric:tabular-nums; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:5px; }
  footer { border-top:1px solid var(--border); padding:0 14px; }
  footer label { margin:10px 0; }
  p { line-height:1.55; }
  @media(max-height:760px) {
    .strip { padding:8px 12px; }
    .strip-title { margin-bottom:6px; }
    .thumbs button { height:61px; }
  }
  @media(max-width:1150px) {
    .meta { display:none; }
    .playback,.bar { padding:0 7px; gap:3px; }
    .bar .group button { padding:0 7px; }
    .inspector { padding:12px; }
    .thumbs { gap:4px; }
  }
</style>
