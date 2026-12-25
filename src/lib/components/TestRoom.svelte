<script lang="ts">
  import { ArrowRight, Box, Crosshair, Gamepad2, Grid3X3, Minus, Pause, Play, Plus, RotateCcw } from "lucide-svelte";
  import { assetUrl } from "$lib/api";
  import { activeClip, cameraOffset, drawClearing, facingIndex, playbackOptions, type Playback } from "$lib/playground";
  import { directions } from "$lib/turntable/volume";
  import type { Animation, Asset } from "$lib/types";

  let { animations, assets, selectedAnimation, active = true, onOpenTurntable }: {
    animations: Animation[]; assets: Asset[]; selectedAnimation?: Animation; active?: boolean;
    onOpenTurntable?: () => void;
  } = $props();

  const options = $derived(playbackOptions(animations));
  const sprites = $derived(new Map(assets.map(asset => [asset.id, asset])));
  let selection = $state<string>();
  const item = $derived(options.find(option => option.id === selection) ??
    options.find(option => option.clips.some(clip => clip.id === selectedAnimation?.id)) ?? options[0]);
  let facing = $state<number>();
  let locked = $state<number | null>(null);
  const angle = $derived(facing ?? Math.max(0, item?.clips.findIndex(clip => clip.id === selectedAnimation?.id) ?? 0));
  const clip = $derived(activeClip(item, angle, locked));
  const attack = $derived(options.find(entry => /attack|strike/i.test(entry.name)));
  const dodge = $derived(options.find(entry => /dodge/i.test(entry.name)));

  let playing = $state(true), phase = $state(0), fps = $state(0);
  const count = $derived(clip?.frames.length ?? 0);
  const index = $derived(Math.min(count - 1, Math.floor(phase * count + 1e-6)));
  const frame = $derived(clip?.frames[index]);
  const sprite = $derived(frame && sprites.get(frame.assetId));

  let speed = $state(130), scale = $state(2), zoom = $state(1);
  let backdrop = $state("Forest"), grid = $state(false), pivot = $state(false), bounds = $state(false);
  let viewportWidth = $state(0), viewportHeight = $state(0);
  let density = $state(1);
  let viewport = $state<HTMLDivElement>();
  let offset = $state({ x: 0, y: 0 });
  $effect(() => {
    if (!viewport || !viewportWidth || !viewportHeight || !density) return;
    const { x, y } = viewport.getBoundingClientRect();
    offset = { x, y };
  });
  const snap = (px: number, start = 0) => Math.round((px + start) * density) / density - start;
  let x = $state(.5), y = $state(.61);
  let target = $state<{ x: number; y: number }>();
  let scene = $state<HTMLButtonElement>();
  const held = new Set<string>();
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

  // Positions are fractions of the whole room. At fit the room always occupies
  // the available space, with a consistent 360-unit vertical movement range.
  const width = $derived(snap(viewportWidth * zoom)), height = $derived(snap(viewportHeight * zoom));
  const unit = $derived(height / 360);
  // Keep the simulation continuous but display only whole device pixels.
  // A frame larger than the room even at 1× must be reduced to fit.
  const ratio = $derived.by(() => {
    if (!sprite) return 1;
    const fit = Math.floor(density * Math.min(width / sprite.width, height / sprite.height));
    const desired = Math.min(1, 60 / Math.max(sprite.width, sprite.height)) * scale * unit;
    return fit ? clamp(Math.round(desired * density), 1, fit) / density : desired;
  });
  const w = $derived((sprite?.width ?? 0) * ratio), h = $derived((sprite?.height ?? 0) * ratio);
  const dx = $derived((frame?.offsetX ?? 0) * ratio), dy = $derived((frame?.offsetY ?? 0) * ratio);
  const clampX = (px: number) => clamp(px, w / 2 - dx, width - w / 2 - dx);
  const clampY = (py: number) => clamp(py, h - dy, height - dy);
  const left = $derived(clampX(x * width));
  const top = $derived(clampY(y * height));

  // Draw the field to match this viewport rather than stretching a fixed
  // landscape with a different aspect ratio.
  function backdropCanvas(canvas: HTMLCanvasElement) {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const pixel = Math.max(1, Math.round(height * density / 200)) / density;
      canvas.width = Math.ceil(width / pixel);
      canvas.height = Math.ceil(height / pixel);
      canvas.style.width = canvas.width * pixel + "px";
      canvas.style.height = canvas.height * pixel + "px";
      drawClearing(canvas);
    });
    observer.observe(canvas.parentElement!);
    return { destroy: () => observer.disconnect() };
  }

  $effect(() => {
    if (!active || !playing || !clip || !frame || count <= 1) return;
    const duration = fps ? 1000 / fps : frame.durationMs || 1000 / clip.fps;
    const next = index + 1;
    const timer = window.setTimeout(() => {
      if (next < count) phase = next / count;
      else if (clip?.looping) phase = 0;
      else playing = false;
    }, duration);
    return () => clearTimeout(timer);
  });

  function choose(option: Playback, keepDirection = false) {
    selection = option.id;
    if (!keepDirection) { facing = 0; locked = null; }
    phase = 0;
    playing = true;
    scene?.focus();
  }
  function reset() {
    x = .5; y = .61; phase = 0; facing = 0; locked = null; target = undefined;
    playing = true; speed = 130; scale = 2; zoom = 1; fps = 0;
    backdrop = "Forest"; grid = false; pivot = false; bounds = false;
    held.clear();
    scene?.focus();
  }
  function walkTo(e: MouseEvent) {
    if (!scene || !e.detail || !width || !height) return;
    const rect = scene.getBoundingClientRect();
    target = { x: clampX(e.clientX - rect.left) / width, y: clampY(e.clientY - rect.top) / height };
  }

  $effect(() => {
    if (!active || !item) return;
    const movement = ["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright"];
    function down(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open], .backdrop")) return;
      const control = e.target as HTMLElement;
      const key = e.key.toLowerCase();
      // Keep arrows available for sliders and selects. WASD can resume movement
      // immediately after a change to one of the room's controls.
      if (control.matches("input, select, textarea, [contenteditable=true]")) {
        if (!control.matches(".playground input[type=range], .playground select") || !/^[wasd]$/.test(key)) return;
        scene?.focus();
      }
      if (key === " " && control.matches("button") && control !== scene) return;
      if (movement.includes(key)) {
        e.preventDefault(); target = undefined; held.add(key);
      } else if (!e.repeat) {
        const action = key === " " ? attack : key === "shift" ? dodge : undefined;
        if (action) { e.preventDefault(); choose(action, true); }
      }
    }
    const up = (e: KeyboardEvent) => held.delete(e.key.toLowerCase());
    const stop = () => { held.clear(); target = undefined; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);

    let last = performance.now(), task = 0;
    const pressed = (a: string, b: string) => Number(held.has(a) || held.has(b));
    function tick(now: number) {
      const step = speed * unit * Math.min(50, now - last) / 1000;
      last = now;
      if ((held.size || target) && width && height) {
        if (document.querySelector("dialog[open], .backdrop")) stop();
        const mx = target ? target.x * width - left : pressed("d", "arrowright") - pressed("a", "arrowleft");
        const my = target ? target.y * height - top : pressed("s", "arrowdown") - pressed("w", "arrowup");
        const distance = Math.hypot(mx, my);
        if (distance) {
          facing = facingIndex(mx, my, angle);
          const amount = target ? Math.min(1, step / distance) : step / distance;
          const nx = clampX(left + mx * amount);
          const ny = clampY(top + my * amount);
          if (target && (amount === 1 || (left === nx && top === ny))) target = undefined;
          x = nx / width;
          y = ny / height;
        } else target = undefined;
      }
      task = requestAnimationFrame(tick);
    }
    task = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(task); stop();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
    };
  });
</script>

<svelte:window bind:devicePixelRatio={density}/>
<section class="playground">
  <header>
    <h1>Playground</h1>
    {#if item}
      <select class="picker" aria-label="Animation" value={item.id} onchange={e=>choose(options[e.currentTarget.selectedIndex])}>
        {#each options as option}
          <option value={option.id}>{option.name}{option.clips.length===8?" · 8 directions":""}</option>
        {/each}
      </select>
      <div class="zoom">
        <button onclick={()=>zoom-=.25} disabled={zoom<=.75} aria-label="Zoom out"><Minus size={13}/></button>
        <button onclick={()=>zoom=1} title="Fit room">{zoom===1?"Fit":Math.round(zoom*100)+"%"}</button>
        <button onclick={()=>zoom+=.25} disabled={zoom>=1.5} aria-label="Zoom in"><Plus size={13}/></button>
      </div>
      <button onclick={reset}><RotateCcw size={14}/> Reset</button>
    {/if}
  </header>
  {#if item && clip}
    <div class="workspace">
      <div class="stage">
        <div class="viewport" bind:this={viewport} bind:clientWidth={viewportWidth} bind:clientHeight={viewportHeight}>
          <button class="scene" bind:this={scene} class:light={backdrop==="Light"} onclick={walkTo} aria-label="Click to move"
            style:width={width+"px"} style:height={height+"px"}
            style:left={snap(cameraOffset(width ? left/width : .5, viewportWidth, zoom), offset.x)+"px"}
            style:top={snap(cameraOffset(height ? (top-h/2)/height : .5, viewportHeight, zoom), offset.y)+"px"}>
            {#if backdrop==="Forest"}<canvas use:backdropCanvas></canvas>{/if}
            {#if grid}<span class="grid" style:background-size={`${32*unit}px ${32*unit}px`}></span>{/if}
            {#if target}<span class="target" style:left={target.x*100+"%"} style:top={target.y*100+"%"}></span>{/if}
            <span class="actor" style:left={snap(left)+"px"} style:top={snap(top)+"px"}>
              {#if sprite}
                <img src={assetUrl(sprite.path)} alt={sprite.name} class:bounds width={sprite.width} height={sprite.height} style:--scale={ratio}
                  style:left={snap(dx-w/2)+"px"} style:top={snap(dy-h)+"px"} draggable="false"/>
              {:else}
                <span class="missing">Missing frame {index+1}</span>
              {/if}
              {#if pivot}<Crosshair size={19}/>{/if}
            </span>
          </button>
        </div>
        <div class="transport">
          <button class="play" disabled={count<2} aria-label={playing?"Pause":"Play"} onclick={()=>{
            if (!playing && index===count-1) phase=0;
            playing=!playing;
          }}>{#if playing}<Pause size={14}/>{:else}<Play size={14}/>{/if}</button>
          <strong title={clip.name}>{clip.name}</strong>
          <input type="range" min="0" max={count-1} disabled={count===1} value={index}
            aria-label="Frame" oninput={e=>{playing=false;phase=+e.currentTarget.value/count;}}/>
          <span>{index+1} / {count}</span>
        </div>
        <div class="keys">
          <kbd>WASD</kbd><span>Move with keys, arrows or a click</span>
          {#if attack}<button onclick={()=>choose(attack,true)}><kbd>Space</kbd> Attack</button>{/if}
          {#if dodge}<button onclick={()=>choose(dodge,true)}><kbd>Shift</kbd> Dodge</button>{/if}
        </div>
      </div>
      <aside>
        {#if item.clips.length===8}
          <h2>Facing <span>{locked===null?"Auto":"Locked"} · {directions[locked ?? angle]}</span></h2>
          <div class="compass">
            {#each [5,4,3,6,-1,2,7,0,1] as dir}
              {#if dir===-1}
                <button aria-pressed={locked===null} onclick={()=>locked=null}>Auto</button>
              {:else}
                {@const option = item.clips[dir]}
                {@const first = sprites.get(option.frames[0].assetId)}
                <button aria-label={"Lock "+directions[dir]} title={option.name} class:current={dir===(locked??angle)}
                  aria-pressed={dir===locked} onclick={()=>locked=dir}>
                  {#if first}<img src={assetUrl(first.path)} alt=""/>{/if}
                  {directions[dir]}
                </button>
              {/if}
            {/each}
          </div>
          <p>{locked===null?"Click a view to lock its direction.":"Choose Auto to follow movement."}</p>
        {/if}
        <h2>Playback</h2>
        <label>Move speed <span>{speed} px/s</span><input type="range" min="40" max="300" step="10" bind:value={speed}/></label>
        <label>Sprite scale <span>{scale}×</span><input type="range" min="1" max="6" step=".5" bind:value={scale}/></label>
        <label>Frame rate
          <select bind:value={fps}>
            <option value={0}>Default · {clip.fps}</option>
            {#each [6,8,10,12,16,20,24,30] as rate}<option value={rate}>{rate} fps</option>{/each}
          </select>
        </label>
        <h2>Room</h2>
        <label>Backdrop<select bind:value={backdrop}><option>Forest</option><option>Dark</option><option>Light</option></select></label>
        <div class="tools">
          <button aria-pressed={grid} onclick={()=>grid=!grid}><Grid3X3 size={15}/>Grid</button>
          <button aria-pressed={pivot} onclick={()=>pivot=!pivot}><Crosshair size={15}/>Pivot</button>
          <button aria-pressed={bounds} onclick={()=>bounds=!bounds}><Box size={15}/>Bounds</button>
        </div>
      </aside>
    </div>
  {:else}
    <div class="empty">
      <canvas use:backdropCanvas></canvas>
      <div class="card">
        <Gamepad2 size={30}/>
        <h2>Try your character in motion</h2>
        <p>Save an animation in Turntable, then come back to walk around. Save all eight directions to turn as you move.</p>
        {#if onOpenTurntable}<button onclick={onOpenTurntable}>Open Turntable <ArrowRight size={15}/></button>{/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .playground { height:100%; display:grid; grid-template-rows:64px minmax(0,1fr); font-size:12px; color:var(--text); }
  header, button, .zoom, .transport, .keys, label, .tools, aside h2 { display:flex; align-items:center; gap:8px; }
  header { padding:0 20px; border-bottom:1px solid var(--border) }
  h1, h2, p { margin:0 }
  h1 { font-size:16px; letter-spacing:-.03em; margin-right:12px }
  button, select { color:var(--muted); font:inherit; min-width:0; height:32px; border:1px solid var(--border); border-radius:8px; background:var(--surface); padding:0 10px; cursor:pointer; justify-content:center }
  button:hover:enabled, select:hover { color:var(--text); border-color:var(--border-strong); background:var(--surface-hover) }
  button:disabled, input:disabled { opacity:.45; cursor:default }
  button[aria-pressed=true], .play { color:var(--accent); border-color:color-mix(in srgb,var(--accent) 42%, transparent); background:var(--accent-dim) }
  .picker { max-width:40%; width:310px; color:var(--text) }
  .zoom { margin-left:auto; gap:0; border:1px solid var(--border); border-radius:8px; background:var(--surface) }
  .zoom button { width:32px; height:30px; padding:0; background:transparent; border:0 }
  .zoom button:nth-child(2) { width:50px; font-variant-numeric:tabular-nums }
  .workspace { display:grid; grid-template-columns:minmax(0,1fr) clamp(230px,20vw,260px); min-height:0 }
  .stage { display:grid; grid-template-rows:minmax(0,1fr) 52px auto; padding:18px 18px 14px; min-height:0; min-width:0 }
  .viewport, .empty { position:relative; overflow:hidden; background:var(--preview); border-radius:12px }
  .scene { position:absolute; padding:0; border:none; border-radius:0; cursor:crosshair; overflow:hidden; isolation:isolate; touch-action:manipulation; }
  .scene, .scene:hover:enabled { background:#20252e }
  .scene.light, .scene.light:hover:enabled { background:#e5e8ed; --grid:#464f6560 }
  .scene:focus-visible { outline-offset:-3px }
  canvas, .grid { position:absolute; inset:0; width:100%; height:100%; image-rendering:pixelated; }
  .grid { background-image:linear-gradient(var(--grid,#ffffff38) 1px,transparent 1px),linear-gradient(90deg,var(--grid,#ffffff38) 1px,transparent 1px) }
  .actor { position:absolute; width:0; height:0; color:#ffcc61 }
  .actor img { position:absolute; image-rendering:pixelated; transform-origin:0 0; transform:scale(var(--scale)) }
  .actor :global(svg) { position:absolute; left:-9px; top:-9px; filter:drop-shadow(0 1px 1px #111) }
  .bounds { outline:calc(1px / var(--scale)) solid #63d8ff; box-shadow:0 0 0 calc(2px / var(--scale)) #15455e }
  .missing, .target { position:absolute; transform:translate(-50%,-50%); white-space:nowrap; background:var(--sidebar); padding:6px 8px; border-radius:6px }
  .target { border:2px solid #fff9; border-radius:50%; background:transparent }
  .transport { gap:12px; font-variant-numeric:tabular-nums; color:var(--muted) }
  .play { width:32px; padding:0; flex-shrink:0 }
  .transport strong { max-width:38%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--text); font-weight:600 }
  .transport span { min-width:45px; text-align:right }
  .transport input { flex:1; min-width:40px }
  input[type=range] { accent-color:var(--accent); height:5px; margin:5px 0; width:100%; cursor:pointer }
  .keys { color:var(--muted); flex-wrap:wrap; min-height:26px }
  .keys button { padding:0 6px; background:transparent; border:none; height:26px }
  kbd { padding:3px 5px; border:1px solid var(--border-strong); background:var(--surface); border-radius:5px; font:inherit; font-size:11px; letter-spacing:.05em }
  aside { padding:18px; min-height:0; overflow:auto; background:var(--sidebar); border-left:1px solid var(--border) }
  aside h2 { justify-content:space-between; font-size:13px; padding-top:16px; margin:18px 0 13px; border-top:1px solid var(--border) }
  aside h2:first-child { margin-top:0; padding-top:0; border:none }
  aside span { color:var(--text); font-weight:500; font-size:12px; font-variant-numeric:tabular-nums }
  label { justify-content:space-between; flex-wrap:wrap; margin:13px 0; color:var(--muted) }
  select { height:31px; padding:0 7px }
  aside select { color:var(--text); width:110px }
  .compass { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px }
  .compass button { height:clamp(39px,6vh,56px); font-size:11px; padding:0; gap:2px }
  .compass img { width:31px; height:31px; object-fit:contain; image-rendering:pixelated }
  .compass .current { border-color:var(--accent); color:var(--accent) }
  p { line-height:1.5; margin-top:8px; color:var(--muted) }
  .tools { gap:5px }
  .tools button { flex:1; height:52px; padding:0; flex-direction:column; gap:4px }
  .empty { margin:18px; display:grid; place-items:center; isolation:isolate }
  .empty canvas { z-index:-1; opacity:.75 }
  .card { display:grid; justify-items:center; padding:28px; width:min(88%,390px); text-align:center; border-radius:14px; background:var(--sidebar); box-shadow:0 16px 60px #06121955 }
  .card h2 { font-size:18px; margin-top:12px; letter-spacing:-.03em }
  .card p { font-size:13px; margin:10px 0 18px }
  .card button { background:var(--accent); color:var(--bg); font-weight:650; height:36px; padding:0 14px }
  .card button:hover:enabled { background:var(--accent); color:var(--bg); filter:brightness(1.08) }
  @media(max-height:780px) {
    .playground { grid-template-rows:55px minmax(0,1fr) }
    aside { padding:14px 15px }
    aside h2 { padding-top:11px; margin:12px 0 10px }
    label { margin:10px 0 }
  }
</style>
