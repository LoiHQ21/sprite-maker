<script lang="ts">
  import { onMount } from "svelte";
  import { open } from "@tauri-apps/plugin-dialog";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { Search, Upload, RefreshCw, Image, Box, FolderOpen, Trash2, WandSparkles, Play } from "lucide-svelte";
  import { confirmAndDeleteAsset } from "$lib/asset-removal";
  import { api, assetUrl } from "$lib/api";
  import { buildSpriteGroups, type SpriteGroup } from "$lib/sprite-groups";
  import { errorMessage, type Animation, type Asset, type AssetPack } from "$lib/types";

  let { startImport=false, onImportStarted, onCreate, onTurntable, workspaceId, worktreeId, assets, animations, packs = [], packId = "", category, selectedAssetId, onAssets, onSelect, onOpen, onPack, onLinked, onDeleted, onError }: {
    startImport?: boolean; onImportStarted:()=>void; onCreate:()=>void; onTurntable:()=>void;
    workspaceId: string; worktreeId?: string; assets: Asset[]; animations: Animation[]; packs?: AssetPack[]; packId?: string; category?: string; selectedAssetId?: string;
    onAssets: (assets: Asset[]) => void; onSelect: (asset: Asset) => void; onOpen: (group: SpriteGroup) => void | Promise<void>; onLinked?: () => void | Promise<void>; onDeleted?: () => void | Promise<void>; onError: (message: string) => void;
    onPack?: (packId: string) => void;
  } = $props();
  let search = $state("");
  let importing = $state(false);
  let importCategory = $state("characters");
  let refreshing = $state(false);
  let deletingId = $state<string>();
  let activeCategory = $state("assets");

  $effect(() => {
    if (category) activeCategory = category;
    if (activeCategory !== "assets") importCategory = activeCategory;
  });

  let sort = $state("recent");
  let grouped = $state(true);
  let groups = $derived(grouped ? buildSpriteGroups(assets, animations)
    : assets.map((asset): SpriteGroup=>({id:asset.id, name:asset.name, category:asset.category, preview:asset, frames:[asset]})));
  onMount(()=>{if(startImport){onImportStarted();void importFile();}});
  let packFiles = $derived(new Set(packs.find(pack => pack.id === packId)?.files ?? []));
  let activePack = $derived(packs.find(pack => pack.id === packId));
  let filtered = $derived(groups.filter(group => (activeCategory === "assets" || group.category === activeCategory) && (!packId || group.frames.some(asset => packFiles.has(asset.relativePath))) && (group.name.toLowerCase().includes(search.toLowerCase()) || group.frames.some(asset => asset.name.toLowerCase().includes(search.toLowerCase())))));
  const results = $derived([...filtered].sort((a,b)=>sort==="recent" ? b.preview.createdAt.localeCompare(a.preview.createdAt) : a.name.localeCompare(b.name,undefined,{numeric:true})));
  let counts = $derived(Object.fromEntries(["characters","creatures","terrain","props","effects"].map(value => [value, groups.filter(group => group.category === value).length])));
  let heading = $derived(activeCategory === "assets" ? "All sprites" : activeCategory[0].toUpperCase() + activeCategory.slice(1));

  async function refresh() {
    refreshing = true;
    try { onAssets(await api.scanAssets(workspaceId)); }
    catch (error) { onError(errorMessage(error)); }
    finally { refreshing = false; }
  }

  async function importFile() {
    importing = true;
    const added: Asset[] = [];
    try {
      const paths = await open({ multiple: true, directory: false, title: "Import sprites", filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp"] }] });
      for (const path of paths ?? []) {
        const asset = await api.importAsset(workspaceId, path, importCategory);
        added.push(asset);
        if (worktreeId) await api.linkAssetToWorktree(worktreeId, asset.id);
      }
    } catch (error) { onError(errorMessage(error)); }
    finally {
      importing = false;
      if (added.length) {
        activeCategory = importCategory;
        onPack?.(""); search = "";
        onAssets([...assets, ...added]);
        onSelect(added[0]);
        try { await onLinked?.(); } catch (e) { onError(errorMessage(e)); }
      }
    }
  }

  function drag(event: DragEvent, asset: Asset) {
    event.dataTransfer?.setData("application/x-sprite-studio-asset", asset.id);
    event.dataTransfer?.setData("text/plain", asset.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "copy";
  }

  async function removeAsset(asset: Asset) {
    if (deletingId) return;
    deletingId = asset.id;
    try {
      if (await confirmAndDeleteAsset(asset)) {
        await onDeleted?.();
      }
    } catch (error) { onError(errorMessage(error)); }
    finally { deletingId = undefined; }
  }
</script>

<section class="browser">
  <header>
    <div><h1>{activePack?.name ?? "Sprites"}</h1><small>{results.length} shown · {assets.length} project files</small></div>
    <button class="icon" onclick={refresh} title="Rescan project files" disabled={refreshing}><RefreshCw size={15}/></button>
    <select bind:value={importCategory} aria-label="Import to" title="Import destination">
      {#each ["characters","creatures","terrain","props","effects"] as item}<option value={item}>Into {item}</option>{/each}
    </select>
    <button onclick={importFile} disabled={importing}><Upload size={14}/>{importing?"Importing…":"Import"}</button>
    <button class="primary" onclick={onCreate}><WandSparkles size={14}/> Create</button>
  </header>
  <div class="filters">
    <label><Search size={14}/><input type="search" aria-label="Search sprites" placeholder="Search sprites" bind:value={search}/></label>
    <select bind:value={activeCategory} aria-label="Category">
      {#each ["assets","characters","creatures","terrain","props","effects"] as item}
        <option value={item}>{item==="assets"?"All categories":item[0].toUpperCase()+item.slice(1)} ({counts[item]})</option>
      {/each}
    </select>
    {#if packs.length || packId}
      <select value={packId} onchange={e=>onPack?.(e.currentTarget.value)} aria-label="Filter by pack">
        <option value="">All packs</option>
        {#each packs as pack}<option value={pack.id}>{pack.name}</option>{/each}
      </select>
    {/if}
    <select bind:value={sort} aria-label="Sort sprites"><option value="recent">Newest</option><option value="name">Name</option></select>
    <button class:active={grouped} aria-pressed={grouped} onclick={()=>grouped=!grouped} title="Group related frames as a single animation">Group frames</button>
  </div>
  {#if results.length}
    <div class="grid">
      {#each results as group (group.id)}
        <article class:selected={group.frames.some(asset => asset.id === selectedAssetId)}>
          <button class="asset" draggable="true" ondragstart={e=>drag(e,group.preview)} onclick={()=>group.frames.length===1?onSelect(group.preview):onOpen(group)}
            ondblclick={()=>{if(group.frames.length===1)onOpen(group);}} title={group.name}>
            <div class="thumb"><img loading="lazy" src={assetUrl(group.preview.path)} alt=""/>
              {#if group.frames.length>1}<span class="badge"><Play size={10}/>{group.frames.length} frames</span>{/if}
            </div>
            <div class="info"><strong>{group.name}</strong><small>{group.preview.width} × {group.preview.height} · {group.category}</small></div>
          </button>
          <div class="actions">
            <button class="icon" title="Reveal on disk" onclick={()=>revealItemInDir(group.preview.path)}><FolderOpen size={14}/></button>
            {#if group.frames.length===1}
              <button class="icon" title="Remove from project" disabled={!!deletingId} onclick={()=>removeAsset(group.preview)}><Trash2 size={14}/></button>
            {/if}
          </div>
        </article>
      {/each}
    </div>
  {:else}
    <div class="empty">
      <Image size={28}/>
      {#if assets.length}
        <h2>No matches in {heading}</h2>
        <button onclick={()=>{search="";activeCategory="assets";onPack?.("");}}>Clear filters</button>
      {:else}
        <h2>Add your first sprite</h2>
        <p>Import one or more images, create a sprite in chat, or try animating the sample robot.</p>
        <div><button onclick={importFile}><Upload size={14}/> Import images</button><button onclick={onTurntable}><Box size={14}/> Try turntable</button></div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .browser { height:100%; display:flex; flex-direction:column; font-size:12px; }
  header,.filters,label,button,.actions,.badge,.empty,.empty>div { display:flex; align-items:center; gap:8px; }
  header,.filters { padding:14px 18px; flex-wrap:wrap; }
  header { border-bottom:1px solid var(--border); }
  header div { flex:1; min-width:100px; }
  h1 { font-size:16px; margin:0; }
  h1,strong,small { display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
  small { color:var(--muted); font-size:11px; margin-top:4px; }
  button,select,label { color:var(--muted); background:var(--surface); font:inherit; border-radius:8px; border:1px solid var(--border); padding:0 11px; height:33px; }
  button,select { cursor:pointer; }
  button:hover,select:hover { color:var(--text); background:var(--surface-hover); }
  button.primary { background:var(--accent); color:var(--bg); font-weight:650; }
  button.active { background:var(--accent-dim); color:var(--accent); }
  select { max-width:160px; }
  label { min-width:130px; flex:1; }
  input { flex:1; min-width:0; background:none; color:var(--text); border:0; font:inherit; }
  button.icon { width:32px; padding:0; justify-content:center; }
  .grid { min-height:0; overflow:auto; display:grid; align-content:start; grid-template-columns:repeat(auto-fill,minmax(174px,1fr)); padding:4px 18px 20px; gap:12px; }
  article { position:relative; min-width:0; }
  .asset { display:block; text-align:left; width:100%; padding:0; height:auto; border-radius:10px; overflow:hidden; background:var(--sidebar); color:var(--text); }
  .asset:hover { border-color:var(--border-strong); }
  .selected .asset { border-color:var(--accent); }
  .thumb { height:146px; position:relative; display:grid; place-items:center; background:repeating-conic-gradient(var(--checker) 0 25%,var(--preview) 0 50%) 0 0/18px 18px; }
  img { width:100%; height:128px; object-fit:contain; image-rendering:pixelated; }
  .badge { background:#101318dd; padding:5px 7px; border-radius:6px; font-size:10px; color:white; position:absolute; top:8px; left:8px; }
  .info { padding:12px; }
  .actions { position:absolute; top:8px; right:8px; opacity:0; gap:4px; }
  .actions button { width:26px; height:27px; }
  article:focus-within .actions,article:hover .actions { opacity:1; }
  .empty { flex:1; flex-direction:column; text-align:center; justify-content:center; color:var(--muted); }
  h2 { color:var(--text); margin:12px 0 0; font-size:18px; }
  p { line-height:1.6; max-width:320px; margin:0 0 10px; }
</style>
