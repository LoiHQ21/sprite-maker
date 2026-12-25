<script lang="ts">
  import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, FlipHorizontal2, Images, Plus, Shield, Sword, Trash2 } from "lucide-svelte";
  import type { Animation, Asset } from "$lib/types";
  import { emptySlots, type Slot } from "$lib/turntable/sources";
  import { anchors, loadLayers, newLayer, type Layer } from "$lib/turntable/wardrobe";
  import TurntableSources from "./TurntableSources.svelte";

  let {
    layers = $bindable(), assets, workspaceId, worktreeId, animations, onImported,
  }: {
    layers: Layer[];
    assets: Asset[];
    workspaceId: string;
    worktreeId?: string;
    animations: Animation[];
    onImported: (assets: Asset[]) => void;
  } = $props();

  let selection = $state("");
  let picker = $state<Layer | "new" | null>(null);
  const index = $derived(Math.max(0, layers.findIndex(layer => layer.id === selection)));
  const selected = $derived(layers[index]);

  function add(layer: Layer) {
    layers = [layer, ...layers];
    selection = layer.id;
  }

  function patch(layer: Layer, change: Partial<Layer>) {
    layers = layers.map(item => item.id === layer.id ? { ...item, ...change } : item);
  }

  function remove(layer: Layer) {
    const next = layers.filter(item => item.id !== layer.id);
    if (selected.id === layer.id) selection = (next[index] ?? next[index - 1])?.id ?? "";
    layers = next;
  }

  function move(delta: number) {
    const next = layers.slice();
    next.splice(index, 1);
    next.splice(index + delta, 0, selected);
    selection = selected.id;
    layers = next;
  }

  function assign(slots: Slot[], name: string) {
    if (picker === "new") add(newLayer(name, slots));
    else if (picker) patch(picker, { slots, preset: undefined, name, visible: true });
    picker = null;
  }

  function thumbnail(layer: Layer) {
    return (canvas: HTMLCanvasElement) => {
      let active = true;
      loadLayers([{ ...layer, visible: true }], assets).then(([loaded]) => {
        const image = loaded.sources.find(view => view);
        const ctx = canvas.getContext("2d");
        if (!active || !image || !ctx) return;
        canvas.width = image.width;
        canvas.height = image.height;
        const pixels = ctx.createImageData(image.width, image.height);
        pixels.data.set(image.data);
        ctx.putImageData(pixels, 0, 0);
      }).catch(() => {
        // The parent surfaces source errors. Leave the missing layer editable.
        if (active) canvas.title = "Missing view. Replace the artwork.";
      });
      return () => { active = false; };
    };
  }
</script>

{#snippet slider(layer: Layer, key: "x" | "y" | "scale", label: string, min: number, max: number)}
  <div class="slider">
    <span>{label}</span>
    <input type="range" aria-label={label} {min} {max} value={layer[key]}
      oninput={event => patch(layer, { [key]: event.currentTarget.valueAsNumber })} />
    <input type="number" aria-label={label + " percent"} {min} {max} value={layer[key]}
      onchange={event => {
        const input = event.currentTarget;
        const value = input.value ? Math.min(max, Math.max(min, Math.round(input.valueAsNumber))) : layer[key];
        input.value = String(value);
        patch(layer, { [key]: value });
      }} />
  </div>
{/snippet}

<div class="wardrobe">
  <button class="add" onclick={() => picker = "new"}><Plus size={13}/> Add piece</button>
  <div class="samples">
    <span>Try</span>
    <button onclick={() => add(newLayer("Shield", undefined, "shield"))}><Shield size={12}/> Shield</button>
    <button onclick={() => add(newLayer("Saber", undefined, "saber"))}><Sword size={12}/> Saber</button>
  </div>
  {#if !selected}
    <p>Attach a transparent sprite to a joint. Add more views to change the artwork as the character turns.</p>
  {:else}
    <div class="stack">
      {#each layers as layer (layer.id)}
        <div class="piece" class:active={selected.id === layer.id}>
          <button class="icon" title={(layer.visible ? "Hide " : "Show ") + layer.name}
            onclick={() => patch(layer, { visible: !layer.visible })}>
            {#if layer.visible}<Eye size={13}/>{:else}<EyeOff size={13}/>{/if}
          </button>
          <button class="select" class:hidden={!layer.visible} title={layer.name}
            aria-pressed={selected.id === layer.id} onclick={() => selection = layer.id}>
            <canvas {@attach thumbnail(layer)} aria-hidden="true"></canvas>
            <span>{layer.name}<small>{layer.anchor}</small></span>
          </button>
          <button class="icon delete" title={"Remove " + layer.name} onclick={() => remove(layer)}><Trash2 size={12}/></button>
        </div>
      {/each}
    </div>
    <div class="actions">
      <button class="wide" onclick={() => picker = selected} title="Replace or assign directional artwork">
        <Images size={12}/> {selected.preset ? "Replace" : "Views · " + selected.slots.filter(Boolean).length}
      </button>
      <button class="icon" title="Duplicate piece"
        onclick={() => add({ ...selected, id: crypto.randomUUID(), name: selected.name + " copy", visible: true })}>
        <Copy size={12}/>
      </button>
      <button class="icon" title="Move up" disabled={index === 0} onclick={() => move(-1)}><ArrowUp size={12}/></button>
      <button class="icon" title="Move down" disabled={index === layers.length - 1} onclick={() => move(1)}><ArrowDown size={12}/></button>
    </div>
    <label>Name<input value={selected.name} maxlength="64" onchange={event => {
      const name = event.currentTarget.value.trim() || selected.name;
      event.currentTarget.value = name;
      patch(selected, { name });
    }} /></label>
    <label>Attach to
      <select value={selected.anchor} onchange={event => patch(selected, { anchor: event.currentTarget.value as Layer["anchor"] })}>
        {#each anchors as anchor}<option>{anchor}</option>{/each}
      </select>
    </label>
    <div class="actions">
      <label class="wide">Depth
        <select value={selected.depth} onchange={event => patch(selected, { depth: event.currentTarget.value as Layer["depth"] })}>
          <option value="auto">Auto</option>
          <option value="front">In front</option>
          <option value="back">Behind</option>
        </select>
      </label>
      <button class="icon" title="Flip artwork horizontally" aria-pressed={selected.mirror}
        onclick={() => patch(selected, { mirror: !selected.mirror })}><FlipHorizontal2 size={13}/></button>
    </div>
    <label class="follow">
      <input type="checkbox" checked={selected.follow ?? false}
        onchange={event => patch(selected, { follow: event.currentTarget.checked })} />
      Rotate with joint
    </label>
    {@render slider(selected, "scale", "Size", 1, 150)}
    {@render slider(selected, "x", "X", -100, 100)}
    {@render slider(selected, "y", "Y", -100, 100)}
    <p>Size and offsets use a percentage of the frame. Auto depth puts gear on the far side behind the body.</p>
  {/if}
</div>

{#if picker}
  <TurntableSources {workspaceId} {worktreeId} {assets} {animations} {onImported}
    slots={picker === "new" ? emptySlots() : picker.slots} allowSingle
    title={picker === "new" ? "Add a wardrobe piece" : "Edit piece views"}
    onApply={assign} onClose={() => picker = null} />
{/if}

<style>
  .wardrobe { display:grid; grid-template-columns:minmax(0,1fr); gap:6px; font-size:11px; color:var(--muted); }
  button,input,select { font:inherit; color:inherit; min-width:0; margin:0; }
  button,input:not([type=range]),select { border:1px solid var(--border); background:var(--surface); border-radius:5px; height:25px; padding:0 5px; }
  button { display:flex; align-items:center; justify-content:center; gap:5px; cursor:pointer; }
  button:disabled { opacity:.35; cursor:default; }
  button:hover:not(:disabled) { background:var(--surface-hover); color:var(--text); }
  .add,button.icon[aria-pressed=true] { background:var(--accent-dim); color:var(--accent); border-color:color-mix(in srgb,var(--accent) 42%,transparent); }
  .samples,.actions { display:flex; align-items:center; gap:4px; }
  .samples button,.wide { flex:1; min-width:0; }
  .samples span { padding-right:3px; }
  .icon { flex:0 0 24px; padding:0; }
  .stack { display:grid; grid-template-columns:minmax(0,1fr); gap:3px; }
  .piece { display:flex; gap:2px; align-items:center; padding:3px 1px; border:1px solid transparent; border-radius:5px; background:var(--surface); }
  .piece.active { border-color:var(--accent); color:var(--text); background:var(--accent-dim); }
  .piece button { background:transparent; border:0; }
  .piece .delete:hover { color:#ec796e; }
  .select { flex:1; justify-content:flex-start; height:30px; padding:0; text-align:left; }
  .select span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .hidden { opacity:.5; }
  canvas { width:24px; height:24px; object-fit:contain; image-rendering:pixelated; }
  small { display:block; font-size:10px; color:var(--muted); }
  label,.slider { display:grid; grid-template-columns:47px minmax(0,1fr); gap:4px; align-items:center; }
  .follow { display:flex; gap:6px; min-height:19px; cursor:pointer; }
  .follow input { width:auto; height:auto; cursor:pointer; }
  .slider { grid-template-columns:28px minmax(0,1fr) 45px; }
  input,select { width:100%; color:var(--text); accent-color:var(--accent); }
  input[type=range] { cursor:pointer; }
  input[type=number] { font-variant-numeric:tabular-nums; padding:0 2px; }
  p { font-size:10px; line-height:1.5; margin:1px 0; }
</style>
