<script lang="ts">
  import { Bot, Check, ChevronLeft, ChevronRight, Pause, Play, Wand2, X, Pencil, Tags } from "lucide-svelte";
  import { assetUrl } from "$lib/api";
  import { clampCanvasPoint, moveSuggestionPoint, pointByName } from "$lib/rig-draft";
  import type { Asset, ProviderStatus, RigBone, RigPoint, RigSuggestion } from "$lib/types";

  let {
    masterAsset, bones, points, suggestion, selectedPointId, scale, stageImage,
    playing, previewPaths, previewIndex, previewBusy, rendering, suggesting, aiBusy,
    agentProviders, aiProviderId, aiMotion, fitBusy, poseCount, onExitPreview, onStep,
    onAddPoint, onUpdatePoint, onSelectPoint, onSuggestion, onScale, onPreview, onTogglePlay,
    onAutoSuggest, onAiSuggest, onAiProvider, onAiMotion, onApplySuggestion, onDismissSuggestion,
  }: {
    masterAsset?: Asset;
    bones: RigBone[];
    points: RigPoint[];
    suggestion?: RigSuggestion;
    selectedPointId?: string;
    scale: number;
    stageImage?: string;
    playing: boolean;
    previewPaths: string[];
    previewIndex: number;
    previewBusy: boolean;
    rendering: boolean;
    suggesting: boolean;
    aiBusy: boolean;
    agentProviders: ProviderStatus[];
    aiProviderId?: string;
    aiMotion: string;
    fitBusy: boolean;
    poseCount: number;
    onExitPreview: () => void;
    onStep: (delta: number) => void;
    onAddPoint: (x: number, y: number) => void;
    onUpdatePoint: (id: string, patch: Partial<RigPoint>) => void;
    onSelectPoint: (id: string) => void;
    onSuggestion: (value: RigSuggestion) => void;
    onScale: (value: number) => void;
    onPreview: () => void;
    onTogglePlay: () => void;
    onAutoSuggest: () => void;
    onAiSuggest: () => void;
    onAiProvider: (id: string) => void;
    onAiMotion: (value: string) => void;
    onApplySuggestion: () => void;
    onDismissSuggestion: () => void;
  } = $props();

  let dragging: { kind: "point" | "ghost"; id: string } | undefined;

  let width = $state(0), height = $state(0);
  let names = $state(false);
  let showAi = $state(false);
  const zoom = $derived(scale || (masterAsset
    ? Math.max(.01, Math.min((width - 52) / masterAsset.width, (height - 52) / masterAsset.height, 16)) : 1));
  const preview = $derived(!!previewPaths.length);
  const busy = $derived(aiBusy || suggesting || rendering || previewBusy);
  const visiblePoints = $derived(suggestion?.points ?? points);
  const visibleBones = $derived(suggestion?.bones ?? bones);
  const tip = $derived(preview ? "Previewing rendered frames. Return to Edit to adjust joints."
    : suggestion ? "Drag the dashed joints to fit the sprite, then apply."
    : !points.length ? "Use Auto place to fit a skeleton, or click the sprite to add joints."
    : !bones.length ? "Place two joints, then connect them in Bones."
    : !poseCount ? "Drag joints to adjust. Create an idle loop or add poses."
    : poseCount === 1 ? "Add a second pose with a different rotation or position."
    : "Preview the motion, then render to save it as an animation.");

  function stageCoordinates(event: PointerEvent) {
    const stage = event.currentTarget as HTMLElement;
    const rect = stage.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  }
  function onStagePointerDown(event: PointerEvent) {
    if (event.target !== event.currentTarget || event.button !== 0 || suggestion || preview) return;
    if (!masterAsset) return;
    const { x, y } = stageCoordinates(event);
    const point = clampCanvasPoint(x, y, masterAsset.width, masterAsset.height);
    onAddPoint(point.x, point.y);
  }
  function beginDrag(kind: "point" | "ghost", id: string, event: PointerEvent) {
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    dragging = { kind, id };
    if (kind === "point") onSelectPoint(id);
  }
  function onStagePointerMove(event: PointerEvent) {
    if (!dragging || !masterAsset) return;
    const { x, y } = clampCanvasPoint(
      (event.clientX - (event.currentTarget as HTMLElement).getBoundingClientRect().left) / zoom,
      (event.clientY - (event.currentTarget as HTMLElement).getBoundingClientRect().top) / zoom,
      masterAsset.width,
      masterAsset.height,
    );
    if (dragging.kind === "point") onUpdatePoint(dragging.id, { x, y });
    else if (suggestion) onSuggestion(moveSuggestionPoint(suggestion, dragging.id, x, y));
  }
  function endDrag() { dragging = undefined; }
</script>

<div class="workspace">
  <div class="toolbar">
    {#if preview}
      <button onclick={onExitPreview}><Pencil size={13}/> Edit</button>
    {:else}
      <button class:primary={!points.length} onclick={onAutoSuggest} disabled={busy || fitBusy || !!suggestion}
        title="Match a skeleton to the source silhouette locally">
        <Wand2 size={14}/>{suggesting ? "Placing…" : "Auto place"}
      </button>
      <button aria-pressed={showAi} onclick={() => showAi = !showAi} disabled={busy || !!suggestion}
        title="Ask a connected provider to suggest joints and motion"><Bot size={15}/> Ask AI</button>
    {/if}
    <span class="spacer"></span>
    {#if !preview}
      <button class="icon" aria-pressed={names} title="Toggle joint names" onclick={() => names = !names}><Tags size={14}/></button>
    {/if}
    <select aria-label="Zoom" value={scale} onchange={event => onScale(Number(event.currentTarget.value))}>
      <option value={0}>Fit</option>
      {#each [1,2,3,4,6,8,12,16] as value}<option {value}>{value}×</option>{/each}
    </select>
  </div>
  {#if showAi && !preview && !suggestion}
    <div class="ai">
      {#if agentProviders.length}
        <select value={aiProviderId ?? agentProviders[0].id} aria-label="AI provider" disabled={aiBusy} onchange={event => onAiProvider(event.currentTarget.value)}>
          {#each agentProviders as provider}<option value={provider.id}>{provider.name}</option>{/each}
        </select>
        <input aria-label="Motion intent" placeholder="Optional motion, e.g. a walk cycle" value={aiMotion} oninput={event => onAiMotion(event.currentTarget.value)} disabled={aiBusy}/>
        <button onclick={() => { onAiSuggest(); showAi = false; }} disabled={busy}>{aiBusy ? "Asking…" : "Suggest"}</button>
      {:else}
        <p>Connect a provider in Settings to ask for poses. Auto place works offline.</p>
      {/if}
    </div>
  {/if}

  <div class="canvas" bind:clientWidth={width} bind:clientHeight={height}>
    {#if masterAsset}
      <div class="stage" class:preview class:ghosting={!!suggestion}
        style:width={masterAsset.width * zoom + "px"} style:height={masterAsset.height * zoom + "px"}
        onpointerdown={onStagePointerDown} onpointermove={onStagePointerMove} onpointerup={endDrag} onpointercancel={endDrag} role="presentation">
        {#if stageImage}<img src={assetUrl(stageImage)} alt={masterAsset.name} draggable="false"/>{/if}
        {#if !preview}
          <svg width="100%" height="100%" viewBox={`0 0 ${masterAsset.width} ${masterAsset.height}`} preserveAspectRatio="none">
            {#each visibleBones as bone (bone.id)}
              {@const start = pointByName(visiblePoints, bone.startPoint, bone.id)}
              {@const end = pointByName(visiblePoints, bone.endPoint, bone.id)}
              <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} class="shadow"/>
              <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} class:near={bone.z >= 7} class:far={bone.z <= 3}/>
              {#if names}<circle cx={start.x} cy={start.y} r={bone.radius} class="capsule"/>{/if}
            {/each}
            {#each visiblePoints as point (point.id)}
              <circle cx={point.x} cy={point.y} r={5 / zoom} class="point" class:ghost={!!suggestion}
                class:selected={!suggestion && point.id === selectedPointId} class:contact={point.kind === "contact"}
                role="button" tabindex="-1" aria-label={point.name} onpointerdown={event => beginDrag(suggestion ? "ghost" : "point", point.id, event)}>
                <title>{point.name} · Drag to move</title>
              </circle>
              {#if names || (!suggestion && point.id === selectedPointId)}
                <text x={point.x + 7 / zoom} y={point.y - 5 / zoom} style:font-size={11 / zoom + "px"}>{point.name}</text>
              {/if}
            {/each}
          </svg>
        {/if}
      </div>
    {/if}
  </div>

  <div class="footer">
    {#if aiBusy || previewBusy}
      <p aria-live="polite">{aiBusy ? "Waiting for the provider to suggest joints and poses…" : "Rendering a preview…"}</p>
    {:else}
      <p>{tip}</p>
    {/if}
    {#if suggestion}
      <div class="review">
        <div class="counts">
          {suggestion.points.length} joints · {suggestion.bones.length} bones
          {#if suggestion.frames.length} · {suggestion.frames.length} poses{/if}
        </div>
        <button onclick={onDismissSuggestion}><X size={13}/> Dismiss</button>
        <button class="primary" onclick={onApplySuggestion}><Check size={13}/> Apply</button>
      </div>
      {#if points.length}<p>Applying replaces existing joints and bones{suggestion.frames.length ? " and poses" : ""}.</p>{/if}
      {#if suggestion.reasoning}<details><summary>How the fit was chosen</summary><p>{suggestion.reasoning}</p></details>{/if}
    {:else}
      <div class="review">
        <span class="counts">{points.length} joints · {bones.length} bones</span>
        {#if preview}
          <button class="icon" onclick={() => onStep(-1)} title="Previous frame"><ChevronLeft size={14}/></button>
          <span>{previewIndex + 1} / {previewPaths.length}</span>
          <button class="icon" onclick={() => onStep(1)} title="Next frame"><ChevronRight size={14}/></button>
          <button onclick={onTogglePlay} disabled={previewPaths.length < 2}>
            {#if playing}<Pause size={13}/> Pause{:else}<Play size={13}/> Play{/if}
          </button>
        {:else}
          <button disabled={!bones.length || busy} onclick={onPreview} title="Render a preview without saving an animation">
            <Play size={13}/> Preview
          </button>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .workspace { min-width:0; min-height:0; display:flex; flex-direction:column; font-size:12px; }
  .toolbar,.review,.ai,button { display:flex; align-items:center; gap:6px; }
  .toolbar,.ai { padding:9px 12px; border-bottom:1px solid var(--border); flex-wrap:wrap; }
  .spacer,.counts,.ai input { flex:1; }
  input,select,button { height:29px; min-width:0; background:var(--surface); color:var(--text); border-radius:7px; font:inherit; font-size:11px; border:1px solid var(--border); padding:0 9px; }
  button,select { cursor:pointer; }
  button:hover:not(:disabled) { background:var(--surface-hover); }
  .icon { width:29px; padding:0; justify-content:center; }
  button[aria-pressed=true] { color:var(--accent); background:var(--accent-dim); }
  button.primary { background:var(--accent); color:var(--bg); font-weight:650; }
  button.primary:hover:not(:disabled) { background:var(--accent); filter:brightness(1.08); }
  button:disabled { opacity:.45; cursor:default; }
  .canvas { flex:1; min-height:0; overflow:auto; display:flex; padding:24px; background:var(--preview); }
  .stage { position:relative; flex:none; margin:auto; touch-action:none; cursor:crosshair; outline:1px solid var(--border-strong);
    background:repeating-conic-gradient(var(--checker) 0 25%, var(--preview) 0 50%) 50% / 22px 22px; }
  .stage.preview,.stage.ghosting { cursor:default; }
  .stage.ghosting { outline:1px dashed var(--accent); outline-offset:3px; }
  img,svg { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
  img { object-fit:fill; image-rendering:pixelated; }
  svg { overflow:visible; }
  svg line,svg circle,svg text { vector-effect:non-scaling-stroke; }
  line { stroke:#71e2c7; stroke-width:2px; }
  line.shadow { stroke:#0f1126b3; stroke-width:4px; }
  .near { stroke:#c8e462; }
  .far { stroke:#9cb7f4; }
  .capsule { fill:#69d2c522; stroke:#69d2c566; }
  .point { fill:#64e1ce; stroke:#131824; stroke-width:1.6px; cursor:grab; pointer-events:all; }
  .point:hover,.point.selected { stroke:white; stroke-width:2px; }
  .point.contact { fill:#ffbb73; }
  .point.ghost { fill:#131824bc; stroke:#aaffdf; stroke-width:2px; stroke-dasharray:3 1.8; }
  text { fill:white; stroke:#121722; stroke-width:3px; paint-order:stroke; }
  .footer { border-top:1px solid var(--border); padding:11px 13px; }
  .review { margin-top:9px; flex-wrap:wrap; }
  .counts,p,details { font-size:11px; color:var(--muted); line-height:1.5; margin:0; }
  details { margin-top:6px; max-height:95px; overflow:auto; }
  summary { cursor:pointer; }
</style>
