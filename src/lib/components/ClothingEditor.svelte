<script lang="ts">
  import { Eraser, PaintBucket, Pencil, Redo2, RotateCcw, Undo2 } from "lucide-svelte";
  import { fillGarment, garments, segmentClothes, undress } from "$lib/turntable/clothes";
  import { bounds, type Raster } from "$lib/turntable/volume";

  let { image, mask, onChange, mode = $bindable("Mask") }: {
    image: Raster;
    mode?: "Mask" | "Original" | "Suit";
    mask: Uint8Array;
    onChange: (next: Uint8Array) => void;
  } = $props();

  const colors = ["#adb9ca", "#ffbf57", "#49dab7", "#a597ff", "#fa789b"];
  const tints = colors.map(hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)));
  const modes = ["Mask", "Original", "Suit"] as const;
  const box = $derived(bounds(image));
  let garment = $state(2);
  let fill = $state(false);
  let diameter = $state(3);
  let canvas = $state<HTMLCanvasElement>();
  let availableWidth = $state(0);
  let availableHeight = $state(0);
  let density = $state(1);
  // Use whole device pixels so the artwork and the mask always share the same grid.
  const zoom = $derived.by(() => {
    const fit = Math.min(availableWidth/(box.w+4), availableHeight/(box.h+4));
    return Math.floor(fit*density)/density || fit;
  });
  let past = $state.raw<Uint8Array[]>([]);
  let future = $state.raw<Uint8Array[]>([]);
  let cursor = $state<{ x: number; y: number }>();
  let stroke: { pointer: number; label: number; pixels: Uint8Array; x: number; y: number } | undefined;

  // The parent keys this editor by direction and revision. Brush edits
  // can rebuild the raster object without resetting this direction's undo stack.
  function paint(pixels: Uint8Array) {
    const ctx = canvas?.getContext("2d");
    if (!ctx || !canvas) return;
    const { width, height, data } = mode === "Suit" ? undress(image, pixels) : image;
    const frame = ctx.createImageData(width, height);
    frame.data.set(data);
    if (mode === "Mask") {
      for (let p = 0; p < pixels.length; p++) {
        const label = pixels[p];
        if (!data[p*4+3]) continue;
        const tint = tints[label];
        const opacity = label ? .67 : .18;
        for (let channel = 0; channel < 3; channel++) {
          const i = p*4+channel;
          frame.data[i] = tint[channel]*opacity + data[i]*(1-opacity);
        }
      }
    }
    ctx.putImageData(frame, 0, 0);
  }

  $effect(() => { paint(mask); });

  function commit(next: Uint8Array) {
    if (!next.some((value, i) => value !== mask[i])) return;
    past = [...past.slice(-31), mask.slice()];
    future = [];
    onChange(next);
  }

  function travel(back: boolean) {
    const source = back ? past : future;
    const next = source.at(-1);
    if (!next || stroke) return;
    if (back) {
      future = [...future, mask.slice()];
      past = past.slice(0,-1);
    } else {
      past = [...past, mask.slice()];
      future = future.slice(0,-1);
    }
    onChange(next);
  }

  function coordinates(event: PointerEvent) {
    const rect = canvas!.getBoundingClientRect();
    return {
      x: Math.floor((event.clientX - rect.left) * image.width / rect.width),
      y: Math.floor((event.clientY - rect.top) * image.height / rect.height),
    };
  }

  function move(event: PointerEvent) {
    const { x, y } = coordinates(event);
    cursor = { x, y };
    if (!stroke || stroke.pointer !== event.pointerId) return;
    const { width, height, data } = image;
    const dx = x - stroke.x, dy = y - stroke.y;
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy));
    const radius = (diameter-1)/2;
    for (let step = 1; step <= steps; step++) {
      const cx = Math.round(stroke.x+dx*step/steps), cy = Math.round(stroke.y+dy*step/steps);
      for (let j = Math.max(0,cy-radius); j <= Math.min(height-1,cy+radius); j++) {
        for (let i = Math.max(0,cx-radius); i <= Math.min(width-1,cx+radius); i++) {
          const pixel = j*width+i;
          if (data[4*pixel+3] && (i-cx)**2+(j-cy)**2 <= (diameter/2)**2)
            stroke.pixels[pixel] = stroke.label;
        }
      }
    }
    stroke.x = x;
    stroke.y = y;
    paint(stroke.pixels);
  }

  function begin(event: PointerEvent) {
    if (!canvas || stroke || (event.button !== 0 && event.button !== 2)) return;
    const { x, y } = coordinates(event);
    const label = event.button === 2 ? 0 : garment;
    if (mode === "Original") mode = "Mask";
    if (fill) {
      commit(fillGarment(image, mask, y*image.width+x, label));
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    stroke = { pointer:event.pointerId, label, pixels:mask.slice(), x, y };
    move(event);
  }

  function end(event: PointerEvent) {
    if (!stroke || stroke.pointer !== event.pointerId) return;
    if (event.type === "pointerup") {
      move(event);
      commit(stroke.pixels);
    } else paint(mask);
    stroke = undefined;
    cursor = undefined;
  }
</script>

<svelte:window bind:devicePixelRatio={density}/>

<div class="clothes">
  <div class="views">
    {#each modes as name}
      <button aria-pressed={mode === name} onclick={() => mode = name}>{name}</button>
    {/each}
    <span class="space"></span>
    <button class="icon" title="Undo mask edit" onclick={() => travel(true)} disabled={!past.length}><Undo2 size={14}/></button>
    <button class="icon" title="Redo mask edit" onclick={() => travel(false)} disabled={!future.length}><Redo2 size={14}/></button>
    <button class="icon" title="Reset to automatic mask" onclick={() => commit(segmentClothes(image))}><RotateCcw size={14}/></button>
  </div>
  <div class="preview" bind:clientWidth={availableWidth} bind:clientHeight={availableHeight}>
    <div class="sheet" style:left={`calc(50% - ${(box.left + box.w/2)*zoom}px)`}
      style:top={`calc(50% - ${(box.top + box.h/2)*zoom}px)`} style:width={`${image.width*zoom}px`} style:height={`${image.height*zoom}px`}>
      <canvas width={image.width} height={image.height} bind:this={canvas} aria-label="Clothing mask"
        onpointerdown={begin} onpointermove={move} onpointerup={end} onpointercancel={end} onlostpointercapture={end}
        onpointerleave={() => cursor = undefined} oncontextmenu={event => event.preventDefault()}></canvas>
      {#if cursor}
        <span class="cursor" class:fill
          style:left={`${(cursor.x+.5)*100/image.width}%`} style:top={`${(cursor.y+.5)*100/image.height}%`}
          style:width={`${100*(fill ? 1 : diameter)/image.width}%`}
          style:border-color={colors[garment]}></span>
      {/if}
    </div>
  </div>
  <div class="targets">
    {#each garments as name, id}
      <button aria-pressed={garment === id} style:--ink={colors[id]} title={id ? "Paint " + name : "Erase clothing and restore body"}
        onclick={() => { garment = id; mode = "Mask"; }}>
        <i></i>{name}
      </button>
    {/each}
  </div>
  <div class="tools">
    <button aria-pressed={!fill} onclick={() => fill = false} title="Paint a region by hand"><Pencil size={13}/> Brush</button>
    <button aria-pressed={fill} onclick={() => fill = true} title="Fill adjacent pixels of similar colour"><PaintBucket size={13}/> Fill</button>
    <button class="icon" aria-pressed={garment === 0} onclick={() => { garment = 0; mode = "Mask"; fill = false; }} title="Erase to body"><Eraser size={14}/></button>
    <input aria-label="Brush diameter" type="range" min="1" max="15" step="2" bind:value={diameter} disabled={fill}/>
    <span>{diameter} px</span>
  </div>
  <p>{fill ? "Click a colour patch to fill it." : "Drag to paint."} Right-click or choose Body to erase.</p>
</div>

<style>
  .clothes { display:grid; grid-template-rows:auto minmax(118px,1fr) auto auto auto; gap:7px; min-width:0; width:100%; height:100%; max-height:430px; min-height:300px; background:var(--surface); color:var(--text); font-size:11px; }
  .views,.tools,.targets,button { display:flex; gap:4px; align-items:center; }
  .space { flex:1; }
  button { min-width:0; border:1px solid transparent; background:transparent; border-radius:6px; height:27px; justify-content:center; padding:0 6px; cursor:pointer; color:var(--muted); font:inherit; }
  button:disabled { opacity:.38; cursor:default; }
  button:hover:not(:disabled) { background:var(--surface-hover); color:var(--text); }
  button[aria-pressed=true] { color:var(--accent); border-color:color-mix(in srgb,var(--accent) 40%,transparent); background:var(--accent-dim); }
  .icon { width:26px; padding:0; }
  .preview { position:relative; overflow:hidden; container-type:size; background:repeating-conic-gradient(var(--checker) 0 25%, var(--preview) 0 50%) 50% / 18px 18px; border:1px solid var(--border); border-radius:7px; }
  .sheet { position:absolute; cursor:crosshair; }
  canvas { display:block; width:100%; height:100%; touch-action:none; image-rendering:pixelated; }
  .cursor { position:absolute; pointer-events:none; transform:translate(-50%,-50%); min-width:4px; aspect-ratio:1; border-radius:50%; border:1px solid; box-shadow:0 0 0 1px #151625; }
  .cursor.fill { border-radius:0; }
  .targets { justify-content:space-between; gap:1px; }
  .targets button { flex:1 1 auto; padding:0 3px; font-size:10px; }
  .targets button[aria-pressed=true] { color:var(--text); background:color-mix(in srgb,var(--ink) 15%,transparent); border-color:var(--ink); }
  i { display:block; width:8px; height:8px; background:var(--ink); border-radius:2px; }
  input { flex:1; min-width:32px; accent-color:var(--accent); height:4px; cursor:pointer; }
  .tools span { width:32px; text-align:right; }
  p { margin:0; font-size:10px; color:var(--muted); line-height:1.5; }
</style>
