<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { open } from "@tauri-apps/plugin-dialog";
  import { ArrowLeftRight, Check, Clapperboard, FlipHorizontal2, Grid2X2, Images, Plus, RotateCcw, Search, Trash2, Upload, WandSparkles, X } from "lucide-svelte";
  import { api, assetUrl } from "$lib/api";
  import { errorMessage, type Animation, type Asset } from "$lib/types";
  import { directions, inks } from "$lib/turntable/volume";
  import { grids, guessGrid, sheetCells, cellBounds, directionalSets, distributeViews, emptySlots, hasDistinctAxes, mirrorMissing, singleImage, viewPrompt, type Slot } from "$lib/turntable/sources";

  let {
    workspaceId, worktreeId, assets, animations, slots, onApply, onClose, onImported, onPrompt,
    onSingle, keepSingle = false, title = "Set up source views", allowSingle = false,
  }: {
    workspaceId: string;
    worktreeId?: string;
    assets: Asset[];
    animations: Animation[];
    slots: Slot[];
    onApply: (slots: Slot[], name: string) => void;
    onClose: () => void;
    onImported: (assets: Asset[]) => void;
    onPrompt?: (draft: string, columns: 4 | 8) => void;
    onSingle?: (slots:Slot[])=>void; keepSingle?:boolean;
    title?: string;
    allowSingle?: boolean;
  } = $props();

  const modes = [
    { label: "Sprites", icon: Images },
    { label: "Sheet", icon: Grid2X2 },
    { label: "Animation", icon: Clapperboard },
    { label: "Prompt", icon: WandSparkles },
  ] as const;
  const labels = ["Front", "Front right", "Right", "Back right", "Back", "Back left", "Left", "Front left"];
  const map = [5, 4, 3, 6, -1, 2, 7, 0, 1];

  let dialog: HTMLDialogElement;
  let draft = $state<Slot[]>(untrack(() => directions.map((_, i) => slots[i] ?? null)));
  let selected = $state(0);
  let swapping = $state(false);
  let importing = $state(false);
  let problem = $state("");
  let mode = $state<(typeof modes)[number]["label"]>("Sprites");
  let search = $state("");
  let subject = $state("a clockwork courier with a teal satchel");
  let style = $state("16-bit pixel art, crisp outlines and a limited palette");
  let promptColumns = $state<4 | 8>(4);
  let sheetId = $state("");
  let grid = $state(0);
  let pose = $state(0);
  let animationId = $state("");
  const byId = $derived(new Map(assets.map(asset => [asset.id, asset])));
  const visible = $derived(assets.filter(asset => asset.name.toLowerCase().includes(search.trim().toLowerCase())));
  const sets = $derived(directionalSets(visible));
  const sheet = $derived(byId.get(sheetId) ?? assets[0]);
  const animation = $derived(animations.find(item => item.id === animationId) ?? animations[0]);
  const [columns, rows] = $derived(grids[grid]);
  const invalidGrid = $derived(sheet && (sheet.width % columns !== 0 || sheet.height % rows !== 0));
  const count = $derived(draft.filter(Boolean).length);
  const current = $derived(draft[selected]);
  const mirrored = $derived(mirrorMissing(draft));
  const solo = $derived(!!onSingle && !!draft[0] && (count===1 || keepSingle));
  const issue = $derived.by(() => {
    for (const slot of draft) {
      if (!slot) continue;
      const asset = byId.get(slot.assetId);
      if (!asset) return "Replace or remove the missing views.";
      try { cellBounds(asset.width, asset.height, slot); }
      catch (error) { return errorMessage(error); }
    }
    if (solo) return "";
    if (allowSingle) return count ? "" : "Assign at least one view.";
    return hasDistinctAxes(draft) ? "" : "Choose two distinct angles, such as front and right.";
  });

  const frames = $derived.by(() => {
    if (mode === "Animation") return animation?.frames.map(frame => singleImage(frame.assetId)) ?? [];
    if (mode !== "Sheet" || !sheet || invalidGrid) return [];
    return sheetCells(sheet.id, columns, rows, pose);
  });

  function chooseSheet(asset: Asset) {
    sheetId = asset.id;
    const layout = guessGrid(asset);
    pose = 0;
    grid = Math.max(0, layout);
    return layout >= 0;
  }

  onMount(() => {
    dialog.showModal();
    const previousSheet = draft.find(slot => slot && slot.columns * slot.rows > 1);
    if (previousSheet) {
      sheetId = previousSheet.assetId;
      pose = previousSheet.cell % previousSheet.columns;
      grid = Math.max(0, grids.findIndex(([x, y]) => previousSheet.columns === x && previousSheet.rows === y));
      mode = "Sheet";
    } else if (sheet) chooseSheet(sheet);
    const modal = dialog;
    return () => modal.close();
  });

  function replace(views: Slot[]) {
    draft = views.slice();
    selected = Math.max(0, views.indexOf(null));
    swapping = false;
  }

  function assign(view: Slot) {
    draft[selected] = view;
    swapping = false;
    if (view) {
      const next = directions.map((_, i) => (selected + i + 1) % 8).find(i => !draft[i]);
      if (next !== undefined) selected = next;
    }
  }

  function pick(index: number) {
    if (swapping) [draft[index], draft[selected]] = [draft[selected], draft[index]];
    selected = index;
    swapping = false;
  }

  function apply() {
    const first = draft.find(slot => slot);
    if (issue || !first) return;
    const matched = sets.find(set => set.slots.some(view => view?.assetId === first.assetId));
    const name = matched?.name ?? byId.get(first.assetId)?.name ?? "Turntable";
    if (solo) onSingle?.($state.snapshot(draft));
    else onApply($state.snapshot(draft), name);
  }

  async function importImages() {
    importing = true;
    problem = "";
    const imported: Asset[] = [];
    try {
      const paths = await open({ multiple: true, title: "Import source views", filters: [{ name: "Sprites", extensions: ["png", "webp"] }] });
      if (!paths?.length) return;
      for (const path of paths) {
        const asset = await api.importAsset(workspaceId, path, "characters");
        imported.push(asset);
        if (worktreeId) await api.linkAssetToWorktree(worktreeId, asset.id);
      }
    } catch (error) {
      problem = errorMessage(error);
    } finally {
      importing = false;
      if (imported.length) {
        onImported(imported);
        search = "";
        mode = "Sprites";
        const first = imported[0];
        const matched = directionalSets(imported);
        if (imported.length === 1) {
          if (chooseSheet(first) && !allowSingle && (first.width >= 2 * first.height || first.height >= 4 * first.width || grids[grid][1] === 8)) mode = "Sheet";
          else assign(singleImage(first.id));
        } else if (!count && matched.length === 1) replace(matched[0].slots);
        else if (!count && [4, 8].includes(imported.length)) replace(distributeViews(imported.map(asset => singleImage(asset.id))));
      }
    }
  }
</script>

{#snippet thumbnail(slot: Slot)}
  {@const asset = slot && byId.get(slot.assetId)}
  <span class="preview">
    {#if asset && slot}
      {@const ratio = asset.width * slot.rows / (asset.height * slot.columns)}
      <span class="crop" class:flip={slot.mirror} style:aspect-ratio={ratio} style:width={`min(100%, ${ratio * 100}cqh)`}>
        <img src={assetUrl(asset.path)} alt="" loading="lazy" crossorigin="anonymous" draggable="false"
          style:width={`${slot.columns * 100}%`} style:height={`${slot.rows * 100}%`}
          style:left={`${-100 * (slot.cell % slot.columns)}%`} style:top={`${-100 * Math.floor(slot.cell / slot.columns)}%`} />
      </span>
    {:else if slot}
      <span class="missing">Missing</span>
    {:else}
      <Plus size={16} />
    {/if}
  </span>
{/snippet}

<dialog bind:this={dialog} aria-labelledby="views-title" oncancel={event => { event.preventDefault(); if (!importing) onClose(); }}>
  <header>
    <div>
      <p class="eyebrow">TURNTABLE</p>
      <h2 id="views-title">{title}</h2>
      <p>{onSingle ? "Assign a front drawing to S for automatic angles, or add your own views." : "Use the same pose in every view, with a transparent background."}</p>
    </div>
    <button onclick={importImages} disabled={importing} title="Add PNG or WebP files to project assets">
      <Upload size={13}/>{importing ? "Importing…" : "Import images"}
    </button>
    <button class="close" aria-label="Close" onclick={onClose} disabled={importing}><X size={16}/></button>
  </header>
  <div class="panels">
    <section class="library" aria-label="Choose source art">
      <nav>
        {#each modes.filter(item => item.label !== "Prompt" || onPrompt) as item}
          {@const Icon = item.icon}
          <button aria-pressed={mode === item.label} onclick={() => mode = item.label}><Icon size={13}/>{item.label}</button>
        {/each}
      </nav>
      {#if mode === "Prompt" && onPrompt}
        <div class="prompt scroll">
          <strong>Draft an eight-view turnaround</strong>
          <p>Review the prompt in Chat before sending it. When your PNG is ready, open Sheet and choose the same grid.</p>
          <label>Character<input bind:value={subject} /></label>
          <label>Art style<input bind:value={style} /></label>
          <label>Sheet layout
            <select bind:value={promptColumns}>
              <option value={4}>4 × 2 · 256 × 128 px</option>
              <option value={8}>8 × 1 · 512 × 64 px</option>
            </select>
          </label>
          <div class="order" style:grid-template-columns={`repeat(${promptColumns}, 1fr)`}>
            {#each directions as d, i}<span class="direction"><i style:background={inks[i]}></i>{d}</span>{/each}
          </div>
          <button disabled={!subject.trim() || !style.trim() || importing} onclick={() => onPrompt?.(viewPrompt(subject, style, promptColumns), promptColumns)}>
            <WandSparkles size={13}/>Draft in chat
          </button>
        </div>
      {:else if mode === "Sprites"}
        <label class="search"><Search size={13}/><input type="search" aria-label="Search sprites" placeholder="Search project sprites" bind:value={search}/></label>
        <div class="scroll">
          {#each sets as set}
            <button class="set" title="Assign matching filenames to their directions" onclick={() => replace(set.slots)}>
              <span>{set.name}</span><strong>Match {set.slots.filter(Boolean).length} views</strong>
            </button>
          {/each}
          <div class="tiles">
            {#each visible as asset (asset.id)}
              <button class="tile" title={`${asset.name} · ${asset.width} × ${asset.height}`} onclick={() => assign(singleImage(asset.id))}>
                {@render thumbnail(singleImage(asset.id))}
                <span>{asset.name}</span>
              </button>
            {/each}
          </div>
          {#if !visible.length}<p class="empty">{assets.length ? "No matching sprites." : "Import images to use your own art."}</p>{/if}
        </div>
      {:else}
        {#if mode === "Sheet" && sheet}
          <select aria-label="Source sheet" value={sheet.id} onchange={e => chooseSheet(assets[e.currentTarget.selectedIndex])}>
            {#each assets as asset}<option value={asset.id}>{asset.name} · {asset.width} × {asset.height}</option>{/each}
          </select>
          <select aria-label="Sheet grid" bind:value={grid} onchange={()=>pose=0}>
            {#each grids as [x,y], i}
              <option value={i}>{x} × {y} · {x === 3 ? "RPG character" : y === 8 && x > 1 ? "8 directions" : `${x*y} views`}</option>
            {/each}
          </select>
          {#if rows === 8 && columns > 1}
            <select aria-label="Pose column" bind:value={pose}>
              {#each Array(columns) as _, i}<option value={i}>Pose {i+1} of {columns} · same column in each row</option>{/each}
            </select>
          {/if}
          {#if invalidGrid}<p class="missing">The grid must divide this image evenly.</p>{/if}
        {:else if mode === "Animation" && animation}
          <select aria-label="Source animation" value={animation.id} onchange={e => animationId = e.currentTarget.value}>
            {#each animations as item}<option value={item.id}>{item.name} · {item.frames.length} frames</option>{/each}
          </select>
        {:else}
          <p class="empty">{mode === "Sheet" ? "Import a sheet to choose its cells." : "No animations in this worktree."}</p>
        {/if}
        {#if frames.length}
          <div class="scroll">
            <div class="tiles" style:grid-template-columns={`repeat(${mode === "Sheet" && columns === 3 ? 3 : 4}, minmax(0, 1fr))`}>
              {#each frames as frame, i}
                <button class="tile" aria-label={`Assign frame ${i + 1}`} onclick={() => assign(frame)}>
                  {@render thumbnail(frame)}<span>{i + 1}</span>
                </button>
              {/each}
            </div>
          </div>
          {#if mode === "Sheet" && columns === 3}
            <button onclick={() => replace(distributeViews([frames[1], frames[7], frames[10], frames[4]]))}>Use middle column · S, W, E, N</button>
          {:else if [4,8].includes(frames.length)}
            <button onclick={() => replace(distributeViews(frames))}>Assign all · {frames.length === 4 ? "S, E, N, W" : directions.join(", ")}</button>
          {:else if frames.length % 8 === 0}
            <button onclick={() => replace(frames.filter((_, i) => i % (frames.length / 8) === 0))}>Sample 8 views · every {frames.length / 8} frames</button>
          {:else}
            <p>Choose a frame for each direction.</p>
          {/if}
        {/if}
      {/if}
    </section>
    <section class="compass" aria-label="Assign directions">
      <div class="bar">
        <strong>{swapping ? "Choose a view to swap" : `Assign to ${labels[selected]} · ${directions[selected]}`}</strong>
        <button class="link" disabled={!count} onclick={() => replace(emptySlots())}>Clear all</button>
      </div>
      <div class="map">
        {#each map as i}
          {#if i === -1}
            <div class="total"><strong>{count} / 8</strong><span>assigned</span></div>
          {:else}
            {@const slot = draft[i]}
            <button class="slot" aria-pressed={selected === i} aria-label={`${labels[i]} · ${directions[i]}`} onclick={() => pick(i)}
              title={`${labels[i]}${slot ? " · " + (byId.get(slot.assetId)?.name ?? "Missing") : ""}`}>
              {@render thumbnail(slot)}
              <span class="direction"><i style:background={inks[i]}></i>{directions[i]}{#if slot?.mirror}<FlipHorizontal2 size={11}/>{/if}</span>
            </button>
          {/if}
        {/each}
      </div>
      <div class="bar actions">
        <button disabled={!current} onclick={() => { if (current) draft[selected] = { ...current, mirror: !current.mirror }; }}><FlipHorizontal2 size={13}/>Flip</button>
        <button disabled={!current} aria-pressed={swapping} onclick={() => swapping = !swapping}><ArrowLeftRight size={13}/>{swapping ? "Cancel swap" : "Swap"}</button>
        <button disabled={!current} onclick={() => assign(null)}><Trash2 size={13}/>Remove</button>
      </div>
      <div class="bar actions">
        <button disabled={!count} title="Shift all views by 45 degrees" onclick={() => replace([draft[7], ...draft.slice(0, 7)])}><RotateCcw size={13}/>Shift 45°</button>
        <button disabled={!count} title="Reverse the order around the front view" onclick={() => replace([draft[0], ...draft.slice(1).reverse()])}>Reverse order</button>
        <button disabled={mirrored.every((view, i) => view === draft[i])} title="Fill missing left and right views by horizontal reflection" onclick={() => replace(mirrored)}>Mirror missing</button>
      </div>
    </section>
  </div>
  <footer>
    <p aria-live="polite" class:missing={problem}>{problem || issue || "Check the direction of each drawing before applying."}</p>
    <button disabled={importing} onclick={onClose}>Cancel</button>
    {#if onSingle && draft[0] && count>1 && !keepSingle}
      <button disabled={importing} onclick={()=>onSingle?.($state.snapshot(draft))}>Fill gaps &amp; separate</button>
    {/if}
    {#if solo && hasDistinctAxes(draft)}
      <button disabled={importing || !!issue} onclick={()=>onApply($state.snapshot(draft),byId.get(draft[0]!.assetId)?.name??"Turntable")}>Only originals</button>
    {/if}
    <button disabled={importing || !!issue} class="apply" onclick={apply}><Check size={14}/>{solo ? "Generate views" : "Use views"}</button>
  </footer>
</dialog>

<style>
  dialog {
    width: min(830px, calc(100vw - 40px));
    height: min(622px, calc(100vh - 40px));
    padding: 0;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 12px;
    box-shadow: 0 22px 80px #0008;
    font-size: 12px;
    color: var(--text);
  }
  dialog[open] { display: grid; grid-template-rows: auto minmax(0, 1fr) auto }
  dialog::backdrop { background: #0009 }
  header, footer, .bar, nav, button, .direction, .search {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  header, footer { padding: 16px 20px }
  header { border-bottom: 1px solid var(--border) }
  header > div, footer p { flex: 1 }
  footer { border-top: 1px solid var(--border) }
  p { margin: 0; line-height: 1.5; font-size: 11px; color: var(--muted) }
  .eyebrow { font-size: 9px; color: var(--accent); font-weight: 700; letter-spacing: .15em }
  h2 { font-size: 17px; margin: 3px 0 5px }
  button, select, .search {
    min-width: 0;
    min-height: 32px;
    border: 1px solid var(--border);
    background: var(--bg);
    border-radius: 6px;
    font: inherit;
    font-size: 11px;
    color: var(--muted);
    padding: 0 11px;
    justify-content: center;
    cursor: pointer;
  }
  button:hover:enabled, button[aria-pressed="true"] {
    background: var(--surface-hover);
    border-color: var(--border-strong);
    color: var(--text);
  }
  button:disabled { opacity: .45; cursor: default }
  .close, .link { background: transparent; border-color: transparent; padding: 0 7px }
  .apply, .apply:hover:enabled { background: var(--accent); color: #121704; font-weight: 700 }
  .apply:hover:enabled { filter: brightness(1.08) }
  .panels { display: grid; grid-template-columns: 1.1fr 1fr; min-height: 0 }
  section { min-height: 0; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 16px 20px }
  .library { border-right: 1px solid var(--border) }
  nav { background: var(--bg); padding: 3px; border-radius: 7px; gap: 2px }
  nav button { flex: 1; border: none; min-height: 28px; padding: 0 4px; gap: 4px }
  .prompt, .prompt label { display: grid; align-content: start; gap: 10px }
  .prompt label { color: var(--muted); font-size: 11px; gap: 5px }
  .prompt input { padding: 8px; background: var(--bg); border: 1px solid var(--border); color: var(--text); border-radius: 6px }
  .prompt button { color: var(--accent); font-weight: 600; background: var(--accent-dim); border-color: var(--accent-dim) }
  .order { display: grid; gap: 4px }
  .order span { padding: 5px 0; border-radius: 4px; background: var(--bg); color: var(--muted) }
  .search { cursor: text; padding: 0 9px }
  .search input { flex: 1; min-width: 0; border: none; background: transparent; font: inherit; color: var(--text); height: 25px }
  .search input::placeholder { color: var(--faint) }
  .scroll { overflow: auto; min-height: 0; padding: 3px; margin: -3px; flex: 1 }
  .tiles { display: grid; gap: 7px; grid-template-columns: repeat(4, minmax(0, 1fr)) }
  .tile, .slot { display: grid; padding: 4px; grid-template: minmax(0, 1fr) 16px / minmax(0, 1fr); gap: 4px }
  .tile { height: 90px }
  .tile > span:last-child, .set span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
  .set { width: 100%; justify-content: space-between; margin-bottom: 7px }
  .set strong { color: var(--accent); font-weight: 600; white-space: nowrap }
  .empty { text-align: center; margin: 40px 0 }
  .preview {
    container-type: size;
    height: 100%;
    width: 100%;
    display: grid;
    place-items: center;
    border-radius: 4px;
    background: repeating-conic-gradient(var(--checker) 0 25%, var(--preview) 0 50%) 0 0 / 16px 16px;
    color: var(--faint);
  }
  .crop { position: relative; overflow: hidden; display: block }
  .crop.flip { transform: scaleX(-1) }
  img { position: absolute; image-rendering: pixelated }
  .bar { justify-content: space-between }
  .bar strong { font-size: 12px }
  .actions button { flex: 1; padding: 0 5px }
  .map { display: grid; flex: 1; min-height: 0; grid-template: repeat(3, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr)); gap: 7px }
  .slot[aria-pressed="true"], .actions button[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-dim);
    box-shadow: 0 0 0 1px var(--accent);
    color: var(--text);
  }
  .direction { justify-content: center; font-weight: 600; font-size: 10px; gap: 5px }
  .direction i { width: 6px; height: 6px; border-radius: 50% }
  .total { display: grid; gap: 4px; place-content: center; text-align: center }
  .total strong { font-size: 17px }
  .total span { font-size: 11px; color: var(--muted) }
  .missing { color: #e88c6d; overflow-wrap: anywhere }
</style>
