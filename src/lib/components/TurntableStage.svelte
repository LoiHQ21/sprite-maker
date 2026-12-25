<script lang="ts">
  import { directions, inks, project, radians, wrap, type Volume } from "$lib/turntable/volume";
  import { drawFrame, drawOverlay, putPixels, type Outfit } from "$lib/turntable/preview";
  import type { Frame, Pass } from "$lib/turntable/render";
  import type { LoadedLayer } from "$lib/turntable/wardrobe";
  import { Crosshair, Move, MousePointer2 } from "lucide-svelte";

  let { model, frame, layers, outfit, pass, part, bones, mode, zoom, onRotate, onMove, onPart, active }: {
    model: Volume; frame: Frame; layers: LoadedLayer[]; outfit: Outfit; pass: Pass; part: number; bones: boolean;
    mode: "Stage" | "Compare" | "Field"; zoom: number; active: boolean;
    onRotate: (yaw: number, tilt: number) => void; onMove: (yaw: number | null) => void; onPart: (part: number) => void;
  } = $props();

  let scene: HTMLDivElement, preview: HTMLCanvasElement, overlay: HTMLCanvasElement;
  let original = $state<HTMLCanvasElement>();
  let marker = $state(-1);
  let width = $state(0), height = $state(0);
  let density = $state(1);
  let offset = $state({ x: 0, y: 0 });
  let pos = $state({ x: .5, y: .5 });
  let grab: { x: number; y: number; yaw: number; tilt: number } | undefined;
  let hover = $state(-1);
  const field = $derived(mode === "Field");
  const compare = $derived(mode === "Compare");
  const rendered = $derived(drawFrame(model, frame, layers, outfit, pass, part));
  const nearest = $derived(model.views.reduce((best, v) =>
    Math.cos((frame.yaw - v.index * 45) * Math.PI / 180) > Math.cos((frame.yaw - best.index * 45) * Math.PI / 180) ? v : best));
  // Each texel spans an integer number of physical pixels, even at noninteger
  // desktop scale factors. Snap the origin too, including during field movement.
  const desired = $derived(Math.min(height * .91, width * (compare ? .49 : .92)) * zoom * (field ? .38 : 1));
  const magnification = $derived(Math.max(1, Math.round(desired * density / model.size)));
  const side = $derived(model.size * magnification / density);
  $effect(() => {
    if (!width || !height || !density) return;
    const { x, y } = scene.getBoundingClientRect();
    offset = { x, y };
  });
  const origin = (center: number, start: number) => Math.round((center - side / 2 + start) * density) / density - start + "px";
  const floorY = $derived(project({ x: 0, y: model.bottom + 1, z: 0 }, rendered.cam, model.size).y / model.size);
  $effect(() => { putPixels(preview, rendered.pixels, model.size); });
  $effect(() => { drawOverlay(overlay, rendered, model.size, bones, marker); });
  $effect(() => { if (compare && original) putPixels(original, nearest.pixels, model.size); });

  function pixel(event: PointerEvent) {
    const rect = preview.getBoundingClientRect();
    const x = Math.floor((event.clientX - rect.left) * model.size / rect.width);
    const y = Math.floor((event.clientY - rect.top) * model.size / rect.height);
    return x < 0 || x >= model.size || y < 0 || y >= model.size ? -1 : x + y * model.size;
  }
  function down(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (field || event.button !== 0) return;
    grab = { x: event.clientX, y: event.clientY, yaw: frame.yaw, tilt: frame.tilt };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent) {
    hover = pixel(event);
    if (grab) onRotate(wrap(grab.yaw + event.clientX - grab.x), Math.max(-30, Math.min(65, grab.tilt + Math.round((grab.y - event.clientY) / 3))));
  }
  function up(event: PointerEvent) {
    if (!grab) return;
    if (Math.hypot(event.clientX - grab.x, event.clientY - grab.y) < 4) {
      const p = pixel(event);
      if (pass === "Parts") {
        const rgb = rendered.pixels.subarray(p * 4, p * 4 + 3);
        const selected = inks.findIndex(hex => parseInt(hex.slice(1), 16) === rgb[0] * 65536 + rgb[1] * 256 + rgb[2]);
        onPart(part || selected < 0 ? 0 : selected);
      } else marker = rendered.surface[p] ?? -1;
    }
    grab = undefined;
  }

  // Keep field movement independent of render FPS. Arrow keys and WASD face
  // the same camera-relative directions as the drawing strip.
  $effect(() => {
    if (!field || !active) return;
    const keys = new Set<string>();
    let task = 0, last = 0, moving = false;
    const clamp = (n: number) => Math.min(.86, Math.max(.14, n));
    function tick(now: number) {
      const speed = Math.min(50, now - last) * .00045;
      last = now;
      const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
      const x = held("d", "arrowright") - held("a", "arrowleft");
      const y = held("s", "arrowdown") - held("w", "arrowup");
      if (x || y) {
        const d = speed / Math.hypot(x, y);
        pos = { x: clamp(pos.x + x * d), y: clamp(pos.y + y * d) };
        onMove(wrap(Math.atan2(x, y) * 180 / Math.PI));
        moving = true;
      } else if (moving) { moving = false; onMove(null); }
      task = requestAnimationFrame(tick);
    }
    function key(event: KeyboardEvent) {
      const name = event.key.toLowerCase();
      if (event.type === "keyup") { keys.delete(name); return; }
      if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement)?.matches("input,select,textarea")) return;
      if (["w","a","s","d","arrowleft","arrowright","arrowup","arrowdown"].includes(name)) {
        event.preventDefault(); keys.add(name);
      }
    }
    const blur = () => keys.clear();
    window.addEventListener("keydown", key); window.addEventListener("keyup", key); window.addEventListener("blur", blur);
    task = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(task);
      window.removeEventListener("keydown", key); window.removeEventListener("keyup", key); window.removeEventListener("blur", blur);
      if (moving) onMove(null);
    };
  });
</script>

<svelte:window bind:devicePixelRatio={density}/>
<div class="scene" class:field bind:this={scene} bind:clientWidth={width} bind:clientHeight={height}
  style:--side={side + "px"} style:--native={model.size + "px"} style:--scale={magnification / density}>
  <button class="orbit" aria-label="Rotate figure by dragging or using arrow keys" onpointerdown={down} onpointermove={move}
    onpointerup={up} onpointercancel={()=>grab=undefined} onlostpointercapture={()=>grab=undefined} onpointerleave={()=>hover=-1}
    onkeydown={event=>{ if (!field && ["ArrowLeft","ArrowRight"].includes(event.key)) onRotate(frame.yaw + (event.key === "ArrowRight" ? 15 : -15), frame.tilt); }}>
    {#if compare}
      <span class="figure" style:left={origin(width * .25, offset.x)} style:top={origin(height / 2, offset.y)}>
        <span class="platform" style:top="86%"></span>
        <canvas bind:this={original}></canvas>
      </span>
      <span class="caption" style:left="25%">Input · {directions[nearest.index]}</span>
      <span class="caption" style:left="75%">Reconstruction</span>
    {/if}
    <span class="figure" style:left={origin(width * (field ? pos.x : compare ? .75 : .5), offset.x)}
      style:top={origin(height * (field ? pos.y : .5), offset.y)}>
      <span class="platform" style:top={floorY * 100 + "%"} style:height={(field ? 9 : 12 + Math.abs(frame.tilt) * .48) + "%"}>
        {#if !field}
          {#each directions as _, i}
            {@const angle = (frame.yaw - i * 45) * radians}
            <i class:front={i===0} style:left={50 + Math.sin(angle) * 44 + "%"} style:top={50 + Math.cos(angle) * 44 + "%"}></i>
          {/each}
        {/if}
      </span>
      <canvas bind:this={preview} aria-label="Rendered pixels"></canvas>
      <canvas bind:this={overlay} width="800" height="800"></canvas>
    </span>
  </button>
  <div class="info">
    <strong>{Number(frame.yaw.toFixed(1))}°</strong><span> / </span>{frame.tilt}° tilt
    {#if rendered.from[hover] >= 0 && !field}
      {@const index = rendered.from[hover]}
      <span class="source" style:color={inks[index]}>{directions[index]} pixel</span>
    {/if}
  </div>
  <div class="help">
    {#if field}<Move size={12}/> WASD or arrows to walk
    {:else if marker >= 0 && !compare}<button onclick={()=>marker=-1}><Crosshair size={12}/> Clear tracking point</button>
    {:else if !compare}<MousePointer2 size={11}/> Drag to orbit · Click to {pass === "Parts" ? "isolate a part" : "track a point"}{/if}
  </div>
</div>

<style>
  .scene { min-width:0; min-height:0; position:relative; overflow:hidden; background:radial-gradient(ellipse at 50% 60%, #30383e, #1d2228 68%, #191c21); color:#cbd3dc; }
  .scene:before { content:""; position:absolute; inset:0; background-image:radial-gradient(#dbe9ff1c 1px,transparent 1px); background-size:20px 20px; }
  .scene.field { background:repeating-conic-gradient(#354b43 0 25%,#394f46 0 50%) 0 0/80px 80px; }
  .field .orbit { cursor:default; }
  .orbit { background:transparent; border:0; padding:0; position:absolute; inset:0; width:100%; height:100%; touch-action:none; cursor:grab; user-select:none; color:inherit; }
  .orbit:active { cursor:grabbing; }
  .figure { position:absolute; width:var(--side); height:var(--side); pointer-events:none; }
  canvas { position:absolute; inset:0; width:100%; height:100%; }
  /* Keep native canvas dimensions in layout. Resizing the layout box rounds
     fractional CSS widths before composition at e.g. 175% desktop scale. */
  canvas:first-of-type { image-rendering:pixelated; width:var(--native); height:var(--native); transform-origin:0 0; transform:scale(var(--scale)); }
  .platform { position:absolute; left:50%; transform:translate(-50%, -50%); width:78%; height:15%; background:radial-gradient(ellipse,#11171c 0%, #323c43 42%,#3c464e 75%); border-radius:50%; border:1px solid #66757f; box-shadow:0 6px #1c2228,0 7px #444e55,0 16px 21px #0005; }
  .platform:after { content:""; position:absolute; inset:10%; border:1px solid #ffffff26; border-radius:50%; }
  i { position:absolute; width:1.6%; height:6%; background:#87949d; transform:translate(-50%,-50%); border-radius:1px; }
  i.front { background:#c1e257; width:3%; height:9%; }
  .field .platform { background:#19262388; box-shadow:none; border:0; width:50%; }
  .field .platform:after { display:none; }
  .info,.help,.caption { position:absolute; font-size:11px; color:#aab6c0; display:flex; align-items:center; gap:6px; pointer-events:none; }
  .info { top:15px; left:17px; font-variant-numeric:tabular-nums; }
  strong,.caption { color:#eef3f6; font-weight:600; }
  .help,.caption { bottom:12px; left:50%; transform:translateX(-50%); white-space:nowrap; }
  .help button,.source { pointer-events:auto; display:flex; align-items:center; gap:6px; color:inherit; background:#161a1f; font:inherit; border:1px solid #45515a; border-radius:6px; cursor:pointer; padding:5px 9px; }
  .source { pointer-events:none; margin-left:3px; }
</style>
