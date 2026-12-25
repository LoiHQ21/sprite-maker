<script lang="ts">
  import type { BackgroundJob, MotionBatchProgressEntry, MotionPreset } from "$lib/types";

  const categories = ["locomotion", "combat", "reaction", "interaction"] as const;

  let {
    presets,
    selectedIds,
    missingIds = [],
    activeCategory = "locomotion",
    search = "",
    onlyMissing = false,
    busy = false,
    active = false,
    needsConversation = false,
    job,
    entries = [],
    disabled = false,
    onToggle,
    onSelectAllMissing,
    onCategory,
    onSearch,
    onOnlyMissing,
    onQueue,
  }: {
    presets: MotionPreset[];
    selectedIds: string[];
    missingIds?: string[];
    activeCategory?: string;
    search?: string;
    onlyMissing?: boolean;
    busy?: boolean;
    active?: boolean;
    needsConversation?: boolean;
    job?: BackgroundJob;
    entries?: MotionBatchProgressEntry[];
    disabled?: boolean;
    onToggle: (id: string) => void;
    onSelectAllMissing: () => void;
    onCategory: (category: string) => void;
    onSearch: (value: string) => void;
    onOnlyMissing: (value: boolean) => void;
    onQueue: () => void;
  } = $props();

  const queuedCount = $derived(selectedIds.filter(id => !onlyMissing || missingIds.includes(id)).length);
  const filtered = $derived(
    presets.filter(preset => {
      if (preset.category !== activeCategory) return false;
      if (onlyMissing && !missingIds.includes(preset.id)) return false;
      if (!search.trim()) return true;
      const query = search.trim().toLowerCase();
      return preset.label.toLowerCase().includes(query) || preset.motion.includes(query);
    }),
  );
</script>

<div class="motion-batch">
  <strong>Motion batch</strong>
  <div class="tabs">
    {#each categories as category}
      <button class:active={activeCategory === category} aria-pressed={activeCategory === category} onclick={() => onCategory(category)}>{category}</button>
    {/each}
  </div>
  <input class="search" type="search" placeholder="Filter this category" aria-label="Filter motion presets" value={search} oninput={(event) => onSearch(event.currentTarget.value)} />
  <label class="check"><input type="checkbox" checked={onlyMissing} onchange={(event) => onOnlyMissing(event.currentTarget.checked)} /> Only missing motions ({missingIds.length})</label>
  <button class="link" type="button" disabled={!missingIds.length} onclick={onSelectAllMissing}>Select all missing motions</button>
  <div class="preset-grid">
    {#each filtered as preset}
      <label class="preset-check" class:missing={missingIds.includes(preset.id)}>
        <input type="checkbox" checked={selectedIds.includes(preset.id)} onchange={() => onToggle(preset.id)} />
        <span>{preset.label}</span>
        <small>{preset.frameCount}f</small>
      </label>
    {:else}
      <p>No matching motions in this category.</p>
    {/each}
  </div>
  {#if needsConversation}<p class="warn">Start a chat to generate motions that need a new starting pose.</p>{/if}
  <button class="wide" disabled={disabled || busy || active || !queuedCount} onclick={onQueue}>{active ? "Motion batch running…" : `Queue motion batch (${queuedCount})`}</button>
  {#if active && job}
    <article class="contract-job"><div><strong>{job.stage}</strong><span>{Math.round(job.progress * 100)}%</span></div><i><b style={`width:${job.progress * 100}%`}></b></i></article>
  {/if}
  {#if entries.length}
    <table class="batch-table">
      <thead><tr><th>Motion</th><th>Facing</th><th>Phase</th><th>Status</th></tr></thead>
      <tbody>
        {#each entries as entry}
          <tr class={entry.status}><td>{entry.motion}</td><td>{entry.facing?.toUpperCase() ?? "—"}</td><td>{entry.phase}</td><td>{entry.status}{#if entry.message}<small>{entry.message}</small>{/if}</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}
</div>

<style>
  .motion-batch {
    display:flex;
    flex-direction:column;
    gap:9px;
    margin-top:6px;
    padding-top:12px;
    border-top:1px solid var(--border);
  }
  .tabs { display:grid; grid-template-columns:1fr 1fr; gap:4px }
  button,.search {
    min-width:0;
    min-height:30px;
    background:var(--surface);
    border:1px solid var(--border);
    border-radius:7px;
    color:var(--text);
    font:inherit;
    padding:5px 8px;
  }
  button { cursor:pointer }
  button:enabled:hover { background:var(--surface-hover); border-color:var(--border-strong) }
  button:disabled { opacity:.45; cursor:default }
  .tabs button { text-transform:capitalize; color:var(--muted) }
  .tabs button.active { color:var(--accent); background:var(--accent-dim) }
  .search { background:var(--bg) }
  .check,.preset-check { display:flex; align-items:center; gap:6px }
  input[type="checkbox"] { accent-color:var(--accent); margin:0 }
  .link { align-self:flex-start; padding:0; min-height:20px; border:none; background:transparent; color:var(--accent) }
  .link:enabled:hover { background:none; text-decoration:underline }
  .preset-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px }
  .preset-check { padding:6px; border-radius:6px; border:1px solid var(--border); cursor:pointer }
  .preset-check.missing { border-color:#c89a4b55 }
  .preset-check span { flex:1; overflow-wrap:anywhere }
  .preset-check small { color:var(--muted); font-size:11px }
  p { margin:0; color:var(--muted); grid-column:1/-1 }
  .warn { color:#e8a75b }
  .wide { min-height:32px }
  .contract-job div { display:flex; justify-content:space-between; margin-bottom:6px }
  .contract-job i { display:block; height:4px; background:var(--border); border-radius:2px; overflow:hidden }
  .contract-job b { display:block; height:100%; background:var(--accent) }
  .batch-table { width:100%; table-layout:fixed; border-collapse:collapse; font-size:11px }
  .batch-table th,.batch-table td { border-bottom:1px solid var(--border); padding:4px 2px; text-align:left; overflow-wrap:anywhere }
  .batch-table small { display:block; color:var(--muted); font-size:11px }
</style>
