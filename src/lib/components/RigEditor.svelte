<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { confirmDialog } from "$lib/confirm-dialog";
  import { listen } from "@tauri-apps/api/event";
  import { Bone, Box, Clapperboard, Copy, ImagePlus, Plus, Save, Search, Sparkles, Trash2, Activity } from "lucide-svelte";
  import { api, assetUrl } from "$lib/api";
  import RigInspector from "$lib/components/RigInspector.svelte";
  import RigStage from "$lib/components/RigStage.svelte";
  import {
    addBone as draftAddBone, addContact as draftAddContact, addFrame as draftAddFrame, addPoint as draftAddPoint,
    cloneRigDraft, cloneSuggestionDraft, duplicateFrame, removeFrame, currentInput, nextPreviewTick, removeBone as draftRemoveBone,
    removeContact as draftRemoveContact, removePoint as draftRemovePoint,
    setTransform as draftSetTransform, updateBone as draftUpdateBone, updateContact as draftUpdateContact,
    updateFrame as draftUpdateFrame, updatePoint as draftUpdatePoint,
  } from "$lib/rig-draft";
  import { errorMessage, RIG_MORPHOLOGIES, type Animation, type Asset, type JobEvent, type ProviderStatus, type Rig, type RigBone, type RigFitReport, type RigFrame, type RigMorphology, type RigPoint, type RigPointKind, type RigSuggestion } from "$lib/types";

  let { workspaceId, worktreeId, assets, rigs, providers, selectedRigId, linkedAnimationNameForRig, linkedAnimationIdForRig, initialAssetId, onRigs, onSelected, onRendered, onPolish, onError, onNotice, onImport, onOpenTurntable }: {
    onImport?: () => void; onOpenTurntable?: () => void;
    workspaceId: string; worktreeId?: string; assets: Asset[]; rigs: Rig[]; providers: ProviderStatus[]; selectedRigId?: string;
    linkedAnimationNameForRig?: (rigId: string) => string | undefined; linkedAnimationIdForRig?: (rigId: string) => string | undefined; initialAssetId?: string; onRigs: (rigs: Rig[]) => void; onSelected: (id?: string) => void;
    onRendered: (animation: Animation, assetIds: string[]) => void;
    onPolish: (animation: Animation, assetIds: string[]) => void; onError: (message: string) => void; onNotice: (message: string) => void;
  } = $props();

  let loadedRigId = $state<string | undefined>();
  let rigId = $state<string | undefined>();
  let name = $state("New rig");
  let morphology = $state<RigMorphology>("biped");
  let fps = $state(8);
  let looping = $state(true);
  let masterAssetId = $state<string | undefined>();
  let points = $state<RigPoint[]>([]);
  let bones = $state<RigBone[]>([]);
  let frames = $state<RigFrame[]>([]);
  let selectedPointId = $state<string | undefined>();
  let selectedBoneId = $state<string | undefined>();
  let frameIndex = $state(0);
  let panelTab = $state<"points" | "bones" | "frames">("points");
  let scale = $state(0);
  let search = $state("");
  let choosingNew = $state(false);
  let confirmDelete = $state<HTMLDialogElement>();
  let openedAssetId: string | undefined;
  let previewVersion = 0;
  let fitVersion = 0;
  let saving = $state(false);
  let rendering = $state(false);
  let warnings = $state<string[]>([]);
  let suggestion = $state<RigSuggestion>();
  let suggesting = $state(false);
  let aiBusy = $state(false);
  let aiMotion = $state("");
  let aiProviderId = $state<string | undefined>();
  let previewPaths = $state<string[]>([]);
  let previewIndex = $state(0);
  let playing = $state(false);
  let previewBusy = $state(false);
  let idCounter = 0;
  const nextId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${++idCounter}`;
  let fit = $state<RigFitReport>();
  let fitBusy = $state(false);
  let interpolateBusy = $state(false);
  let pendingInterpolateJob = $state<{ jobId: string; animationId: string; fromIndex: number; insertedCount: number } | undefined>();

  async function reloadInterpolatedAnimation(animationId: string, assetIds: string[], fromIndex: number, insertedCount: number) {
    const animations = await api.listAnimations(workspaceId, worktreeId);
    const animation = animations.find(item => item.id === animationId);
    if (!animation) {
      onError("Could not find the linked animation after inserting the new frames.");
      return;
    }
    const linkedIds = assetIds.length
      ? assetIds
      : animation.frames.slice(fromIndex + 1, fromIndex + 1 + insertedCount).map(frame => frame.assetId);
    await refreshRigs();
    onRendered(animation, linkedIds);
  }

  const masterAsset = $derived(assets.find(asset => asset.id === masterAssetId));
  const agentProviders = $derived(providers.filter(provider => provider.kind === "agent" && ["ready", "detected"].includes(provider.status)));
  const selectedPoint = $derived(points.find(point => point.id === selectedPointId));
  const selectedFrame = $derived(frames[frameIndex]);
  const showingPreview = $derived(previewPaths.length > 0 && previewIndex < previewPaths.length);
  const stageImage = $derived(showingPreview ? previewPaths[previewIndex] : masterAsset?.path);
  const pointKinds: RigPointKind[] = ["joint", "anchor", "contact", "pivot"];

  const busy = $derived(saving || rendering || aiBusy || suggesting || previewBusy || interpolateBusy);
  const requiredBones = $derived(["object","amorphous"].includes(morphology) ? 1 : 2);
  const canRender = $derived(!!masterAsset && bones.length >= requiredBones && frames.length > 1 && !suggestion && !busy);
  const filtered = $derived(assets.filter(asset => asset.name.toLowerCase().includes(search.trim().toLowerCase())));
  const linked = $derived(rigId ? linkedAnimationNameForRig?.(rigId) : undefined);

  $effect(() => {
    // A deliberate New must not immediately reopen the first saved rig.
    const id = selectedRigId ?? (!choosingNew && !initialAssetId ? rigs[0]?.id : undefined);
    const target = rigs.find(item => item.id === id);
    if (target) {
      if (target.id !== loadedRigId) loadRig(target);
      return;
    }
    if (initialAssetId && initialAssetId !== openedAssetId) {
      openedAssetId = initialAssetId;
      resetDraftFields();
      masterAssetId = initialAssetId;
    } else if (!masterAssetId && assets.length === 1) {
      masterAssetId = assets[0].id;
    }
  });
  $effect(() => {
    const id = masterAsset?.id;
    fit = undefined;
    const ticket = ++fitVersion;
    fitBusy = !!id;
    if (id) void runFit(id, ticket);
  });
  $effect(() => {
    if (!playing || !previewPaths.length) return;
    const timer = window.setTimeout(() => {
      const tick = nextPreviewTick(previewIndex, previewPaths.length, looping);
      previewIndex = tick.previewIndex; playing = tick.playing;
    }, 1000 / fps);
    return () => window.clearTimeout(timer);
  });

  function draftSnapshot() {
    return { id: rigId, workspaceId, worktreeId, assetId: masterAssetId, name, morphology, fps: Number(fps), looping, points, bones, frames };
  }
  let savedRig = $state("");
  function markSaved() {
    savedRig = untrack(() => JSON.stringify(draftSnapshot()));
  }
  export async function canLeave() {
    if (saving || rendering) return false;
    const edited = savedRig ? savedRig !== JSON.stringify(draftSnapshot())
      : points.length || bones.length || frames.length || name !== "New rig";
    return !edited || confirmDialog("Your current rig has unsaved changes.", {
      title: "Discard changes?", okLabel: "Discard changes", cancelLabel: "Keep editing"
    });
  }
  async function switchRig(menu: HTMLSelectElement) {
    const next = menu.value;
    if (!await canLeave()) { menu.value = rigId ?? ""; return; }
    choosingNew = false;
    onSelected(next);
  }
  function loadRig(rig: Rig) {
    panelTab = "points"; scale = 0; previewIndex = 0;
    const draft = cloneRigDraft(rig);
    loadedRigId = draft.loadedRigId; rigId = draft.rigId; name = draft.name; morphology = draft.morphology; fps = draft.fps; looping = draft.looping;
    masterAssetId = draft.masterAssetId; points = draft.points; bones = draft.bones; frames = draft.frames;
    markSaved();
    frameIndex = 0; selectedPointId = undefined; selectedBoneId = undefined; previewPaths = []; playing = false; suggestion = undefined; warnings = [];
  }
  function resetDraftFields() {
    savedRig = "";
    loadedRigId = undefined; rigId = undefined; name = "New rig"; morphology = "biped"; fps = 8; looping = true;
    masterAssetId = undefined; points = []; bones = []; frames = []; frameIndex = 0; selectedPointId = undefined; selectedBoneId = undefined;
    previewPaths = []; playing = false; suggestion = undefined; warnings = []; fit = undefined;
  }
  function startNewDraft() {
    choosingNew = true;
    openedAssetId = undefined;
    resetDraftFields();
    panelTab = "points"; scale = 0; previewIndex = 0; search = "";
    onSelected(undefined);
  }
  async function refreshRigs(select?: string) { onRigs(await api.listRigs(workspaceId, worktreeId)); if (select) onSelected(select); }
  function invalidatePreview() { previewVersion++; if (previewPaths.length) { previewPaths = []; playing = false; previewIndex = 0; } }

  function selectPose(index: number) {
    frameIndex = index;
    if (previewPaths.length === frames.length) {
      playing = false;
      previewIndex = index;
    }
  }

  function stepPreview(delta: number) {
    playing = false;
    previewIndex = (previewIndex + delta + previewPaths.length) % previewPaths.length;
    if (previewPaths.length === frames.length) frameIndex = previewIndex;
  }

  function chooseSource(id: string) {
    masterAssetId = id;
    scale = 0;
    suggestion = undefined;
    warnings = [];
    invalidatePreview();
    if (name === "New rig") name = (masterAsset?.name ?? "New") + " rig";
  }

  function addPointAt(x: number, y: number) {
    panelTab = "points";
    const result = draftAddPoint(points, x, y, nextId);
    points = result.points; selectedPointId = result.point.id; invalidatePreview();
  }
  function updatePoint(id: string, patch: Partial<RigPoint>) {
    const old = points.find(point => point.id === id)?.name;
    const label = patch.name;
    if (label && old && old !== label) {
      bones = bones.map(bone => ({ ...bone, startPoint: bone.startPoint === old ? label : bone.startPoint,
        endPoint: bone.endPoint === old ? label : bone.endPoint }));
    }
    points = draftUpdatePoint(points, id, patch);
    invalidatePreview();
  }
  function removePoint(id: string) {
    const result = draftRemovePoint(points, bones, id);
    points = result.points; bones = result.bones;
    if (selectedPointId === id) selectedPointId = undefined;
    invalidatePreview();
  }
  function addBone() {
    const result = draftAddBone(points, bones, nextId);
    if (!result) { onError("Add at least two points before creating a bone"); return; }
    // The native renderer recognises body movement by the core bone names.
    if (!bones.length && ["biped", "quadruped", "winged"].includes(morphology)) result.bone.name = "torso";
    if (morphology === "serpentine" && bones.length < 2) result.bone.name = bones.length ? "tail" : "head";
    bones = result.bones; selectedBoneId = result.bone.id; panelTab = "bones"; invalidatePreview();
  }
  function updateBone(id: string, patch: Partial<RigBone>) {
    const old = bones.find(bone => bone.id === id)?.name;
    const label = patch.name;
    if (label && old && old !== label) {
      bones = bones.map(bone => bone.parent === old ? { ...bone, parent: label } : bone);
      frames = frames.map(frame => ({ ...frame,
        transforms: frame.transforms.map(t => t.bone === old ? { ...t, bone: label } : t),
        contacts: frame.contacts.map(c => c.bone === old ? { ...c, bone: label } : c),
      }));
    }
    bones = draftUpdateBone(bones, id, patch);
    invalidatePreview();
  }
  function removeBone(id: string) {
    const result = draftRemoveBone(bones, frames, id);
    bones = result.bones; frames = result.frames;
    if (selectedBoneId === id) selectedBoneId = undefined;
    invalidatePreview();
  }
  function addFrame() { frames = draftAddFrame(frames); frameIndex = frames.length - 1; invalidatePreview(); }
  function updateFrame(index: number, patch: Partial<RigFrame>) { frames = draftUpdateFrame(frames, index, patch); invalidatePreview(); }
  function setTransform(frameIndexValue: number, boneName: string, patch: Partial<{ rotate: number; dx: number; dy: number }>) {
    frames = draftSetTransform(frames, frameIndexValue, boneName, patch); invalidatePreview();
  }
  function addContact(frameIndexValue: number) { frames = draftAddContact(frames, frameIndexValue, bones); invalidatePreview(); }
  function updateContact(frameIndexValue: number, index: number, patch: Partial<{ bone: string; x: number; y: number; bend: number }>) {
    frames = draftUpdateContact(frames, frameIndexValue, index, patch); invalidatePreview();
  }
  function removeContact(frameIndexValue: number, index: number) { frames = draftRemoveContact(frames, frameIndexValue, index); invalidatePreview(); }

  async function runFit(assetId: string, ticket: number) {
    try {
      const result = await api.analyzeRigFit(assetId);
      if (ticket !== fitVersion) return;
      fit = result;
      // A saved rig's anatomy is a user choice, even when the detector disagrees.
      if (!rigId && !points.length && result.detections[0]) morphology = result.detections[0].morphology;
    } catch (error) {
      if (ticket === fitVersion) onError(errorMessage(error));
    } finally { if (ticket === fitVersion) fitBusy = false; }
  }
  function useMorphologyTemplate(value: RigMorphology) { morphology = value; void autoSuggest(); }

  async function autoSuggest() {
    if (!masterAsset) return;
    suggesting = true;
    invalidatePreview();
    try {
      suggestion = fit?.recommended.morphology === morphology
        ? fit.recommended : await api.suggestRigPoints(masterAsset.id, morphology);
    } catch (error) { onError(errorMessage(error)); } finally { suggesting = false; }
  }

  async function aiSuggest() {
    if (!masterAsset) { onError("Choose a source sprite first"); return; }
    const providerId = aiProviderId ?? agentProviders[0]?.id;
    if (!providerId) { onError("No signed-in agent provider is available. Check Settings."); return; }
    invalidatePreview();
    aiBusy = true;
    try {
      suggestion = await api.aiSuggestRigPoints({ assetId: masterAsset.id, morphology, motion: aiMotion.trim() || undefined, providerId });
      onNotice(`${providerId} suggested ${suggestion.points.length} points${suggestion.frames.length ? ` and ${suggestion.frames.length} pose frames` : ""} — review, then apply`);
    } catch (error) { onError(errorMessage(error)); } finally { aiBusy = false; }
  }
  function applySuggestion() {
    if (!suggestion) return;
    const draft = cloneSuggestionDraft(suggestion);
    morphology = draft.morphology; points = draft.points; bones = draft.bones;
    if (draft.frames.length) { frames = draft.frames; frameIndex = 0; }
    selectedPointId = undefined; selectedBoneId = undefined;
    panelTab = draft.frames.length ? "frames" : "points";
    suggestion = undefined; invalidatePreview(); onNotice("Suggestion applied to the canvas");
  }
  function dismissSuggestion() { suggestion = undefined; }

  // Give a newly fitted skeleton a short, editable loop. Keep lower limbs in
  // place, sway the torso and counter-rotate its children. Never replace poses.
  async function startIdle() {
    if (!bones.length || frames.length || suggestion || busy) return;
    frames = Array.from({ length: 8 }, (_, i) => {
      const t = i * Math.PI / 4;
      const wave = Math.sin(t);
      const transforms = bones.map((bone, index) => {
        const label = bone.name.toLowerCase();
        const arm = /arm|wing/.test(label);
        const grounded = /leg|shin|thigh|foot|paw/.test(label);
        const alternate = /head|tail|segment_b/.test(label) || (index > 0 && !bone.parent);
        const rotate = grounded ? 0 : arm ? Math.sin(t - .6) * 8 * (label.endsWith("_r") ? -1 : 1)
          : wave * (alternate ? -5 : 4);
        return { bone: bone.name, rotate: Math.round(rotate * 10) / 10, dx: 0, dy: 0, scaleX: 1, scaleY: 1 };
      });
      return { phase: "Idle", hold: false, rootDx: 0, rootDy: 0, transforms, contacts: [] };
    });
    panelTab = "frames";
    frameIndex = 0;
    await preview();
    playing = previewPaths.length > 1;
  }

  async function preview() {
    if (!masterAsset || !bones.length) { onError("Add at least one bone before previewing"); return; }
    previewBusy = true;
    const ticket = ++previewVersion;
    try {
      const paths = await api.renderRigPreview(currentInput(draftSnapshot()));
      if (ticket !== previewVersion) return;
      previewPaths = paths;
      previewIndex = 0;
    }
    catch (error) { onError(errorMessage(error)); } finally { previewBusy = false; }
  }
  async function save() {
    saving = true;
    try { const rig = await api.saveRig(currentInput(draftSnapshot())); loadedRigId = rig.id; rigId = rig.id; markSaved(); await refreshRigs(rig.id); onNotice("Rig saved"); }
    catch (error) { onError(errorMessage(error)); } finally { saving = false; }
  }
  async function removeRig() {
    if (!rigId) return;
    try { await api.deleteRig(rigId); await refreshRigs(); startNewDraft(); onNotice("Rig deleted"); }
    catch (error) { onError(errorMessage(error)); }
  }
  async function renderAnimation() {
    if (!masterAsset || !bones.length) { onError("Add at least one bone before rendering"); return; }
    rendering = true;
    try { warnings = await api.validateRigSpec(currentInput(draftSnapshot())); const result = await api.renderRigAnimation(currentInput(draftSnapshot())); await refreshRigs(); onRendered(result.animation, result.assetIds); }
    catch (error) { onError(errorMessage(error)); } finally { rendering = false; }
  }
  async function renderAnimationInBetweens(fromIndex: number, toIndex: number, steps: number) {
    const animationId = rigId ? linkedAnimationIdForRig?.(rigId) : undefined;
    if (!animationId) {
      onError("Link this rig to an animation before inserting rendered frames.");
      return;
    }
    interpolateBusy = true;
    try {
      const result = await api.interpolateRigAnimationFrames({
        rig: currentInput(draftSnapshot()),
        fromIndex,
        toIndex,
        steps,
        animationId,
        workspaceId,
        worktreeId,
      });
      if (result.jobId) {
        pendingInterpolateJob = {
          jobId: result.jobId,
          animationId,
          fromIndex,
          insertedCount: steps,
        };
        onNotice(`Queued ${steps} in-between frames.`);
      } else {
        await reloadInterpolatedAnimation(animationId, result.assetIds, fromIndex, result.insertedCount);
      }
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      interpolateBusy = false;
    }
  }
  onMount(() => {
    const unlistenPromise = listen<JobEvent>("job-event", async ({ payload }) => {
      const pending = pendingInterpolateJob;
      if (!pending || payload.job.kind !== "rig_interpolate_render" || payload.job.id !== pending.jobId) return;
      if (payload.job.status === "completed") {
        pendingInterpolateJob = undefined;
        await reloadInterpolatedAnimation(
          pending.animationId,
          [],
          pending.fromIndex,
          pending.insertedCount,
        );
      }
      if (payload.job.status === "failed") {
        pendingInterpolateJob = undefined;
        onError(payload.job.errorMessage ?? "Rendered in-between job failed");
      }
      if (payload.job.status === "cancelled") {
        pendingInterpolateJob = undefined;
        onNotice("Rendered in-between job cancelled");
      }
    });
    return () => {
      void unlistenPromise.then(unlisten => unlisten());
    };
  });

  async function interpolateKeyframes(fromIndex: number, toIndex: number, steps: number) {
    if (!masterAsset || fromIndex >= toIndex) {
      onError("Choose two pose frames where A comes before B");
      return;
    }
    interpolateBusy = true;
    try {
      const result = await api.interpolateRigFrames({
        rig: currentInput(draftSnapshot()),
        fromIndex,
        toIndex,
        steps,
      });
      frames = result.frames;
      frameIndex = fromIndex + 1;
      previewPaths = result.previewPaths;
      previewIndex = 0;
      onNotice(`Inserted ${result.insertedCount} interpolated pose frame(s) between ${fromIndex + 1} and ${toIndex + 1}`);
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      interpolateBusy = false;
    }
  }

  async function polishWithAi() {
    if (!masterAsset || !bones.length) { onError("Add at least one bone before polishing"); return; }
    rendering = true;
    try { warnings = await api.validateRigSpec(currentInput(draftSnapshot())); const result = await api.renderRigAnimation(currentInput(draftSnapshot())); await refreshRigs(); onPolish(result.animation, result.assetIds); }
    catch (error) { onError(errorMessage(error)); } finally { rendering = false; }
  }
</script>

<section class="rig-editor">
  <header>
    <h1>Rig</h1>
    {#if rigs.length}
      <select class="saved" value={rigId ?? ""} aria-label="Saved rigs" disabled={busy}
        onchange={event => switchRig(event.currentTarget)}>
        {#if !rigId}<option value="" disabled>Unsaved rig</option>{/if}
        {#each rigs as rig}
          <option value={rig.id}>{rig.name}{linkedAnimationNameForRig?.(rig.id) ? " · linked" : ""}</option>
        {/each}
      </select>
    {/if}
    {#if rigId || masterAsset}
      <button onclick={async () => { if (await canLeave()) startNewDraft(); }} disabled={busy} title="Start a new rig. Save any changes first."><Plus size={14}/> New</button>
      <button onclick={save} disabled={busy || !!suggestion || !name.trim()} title="Save joints, bones and poses to this project">
        <Save size={14}/>{saving ? "Saving…" : "Save"}
      </button>
      {#if rigId}
        <button class="danger" disabled={busy} onclick={() => confirmDelete?.showModal()} title="Delete saved rig"><Trash2 size={14}/></button>
      {/if}
    {/if}
    <span class="spacer"></span>
    {#if masterAsset}
      <button onclick={polishWithAi} disabled={!canRender} title="Render poses locally and prepare an AI polish request in Create">
        <Sparkles size={14}/> Polish with AI
      </button>
      <button class="primary" onclick={renderAnimation} disabled={!canRender} title="Render two or more distinct poses into an animation">
        <Clapperboard size={14}/>{rendering ? "Rendering…" : "Render animation"}
      </button>
    {/if}
  </header>

  {#if !masterAsset}
    <div class="start">
      <div class="chooser">
        <div class="intro">
          <div class="emblem"><Bone size={23}/></div>
          <h2>{assets.length ? "Choose a source sprite" : "Start with one sprite"}</h2>
          <p>Use a transparent image with clearly separated limbs. Place joints, adjust poses and preview a loop before rendering.</p>
        </div>
        <div class="choices">
          {#if assets.length}
            <label class="search"><Search size={14}/><input placeholder="Search sprites" aria-label="Search sprites" bind:value={search}/></label>
          {/if}
          {#if onImport}<button class="primary" onclick={() => onImport?.()}><ImagePlus size={14}/> Import sprite</button>{/if}
          {#if onOpenTurntable}<button onclick={() => onOpenTurntable?.()} title="Use multiple sprite views or try a sample character"><Box size={14}/> Open turntable</button>{/if}
        </div>
        {#if assets.length}
          <div class="gallery">
            {#each filtered as asset (asset.id)}
              <button class="tile" title={asset.relativePath} onclick={() => chooseSource(asset.id)}>
                <img src={assetUrl(asset.path)} loading="lazy" alt=""/>
                <span>{asset.name}</span><small>{asset.width} × {asset.height}</small>
              </button>
            {:else}
              <p>No sprites match this search.</p>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <div class="body">
      <aside class="setup">
        <h3>Source sprite</h3>
        <div class="sprite">
          <img src={assetUrl(masterAsset.path)} alt=""/>
          <span title={masterAsset.name}>{masterAsset.name}<small>{masterAsset.width} × {masterAsset.height} px</small></span>
        </div>
        <select aria-label="Source sprite" value={masterAssetId} disabled={busy}
          title="Change the image and keep this rig. Use New for a different skeleton."
          onchange={event => chooseSource(event.currentTarget.value)}>
          {#each assets as asset}<option value={asset.id}>{asset.name}</option>{/each}
        </select>
        <label>Rig name<input bind:value={name}/></label>
        <label>Body shape
          <select bind:value={morphology} disabled={fitBusy || busy || !!suggestion} title="Choose a shape for Auto place">
            {#each RIG_MORPHOLOGIES as entry}<option value={entry.id}>{entry.label}</option>{/each}
          </select>
        </label>
        {#if fitBusy}
          <p>Checking the silhouette…</p>
        {:else if fit}
          <details>
            <summary>Fit details{fit.warnings.length ? ` · ${fit.warnings.length} notes` : ""}</summary>
            <p>Try a different template by selecting a match.</p>
            {#each fit.detections.slice(0, 3) as detection}
              <button class="match" title={detection.reasoning} disabled={busy || !!suggestion} onclick={() => useMorphologyTemplate(detection.morphology)}>
                {detection.morphology}<strong>{Math.round(detection.confidence * 100)}%</strong>
              </button>
            {/each}
            <p>Bones cover {Math.round(fit.capsuleFit * 100)}% of the silhouette.</p>
            {#each fit.warnings as warning}<p class="warning">{warning}</p>{/each}
          </details>
        {:else}
          <button onclick={() => { fitBusy = true; void runFit(masterAsset!.id, ++fitVersion); }}>Check fit again</button>
        {/if}
        <h3>Playback</h3>
        <div class="pair">
          <label>FPS<input type="number" min="1" max="60" value={fps} title="Frames per second"
            onchange={event => fps = Math.max(1, Math.min(60, Math.round(Number(event.currentTarget.value) || 8)))}/></label>
          <label><input type="checkbox" bind:checked={looping}/>Loop</label>
        </div>
        <h3>Poses · {frames.length}</h3>
        {#if bones.length > 0 && bones.length < requiredBones}
          <p class="warning">Connect a second bone in Bones to render this body shape.</p>
        {/if}
        {#if !frames.length}
          <button class="idle" disabled={!bones.length || !!suggestion || busy} onclick={startIdle} title="Add eight editable poses and play the result">
            <Activity size={15}/> Create idle loop
          </button>
          <p>{bones.length ? "Start with a gentle sway, or build your own motion in Poses." : "Place and apply joints to unlock an editable idle loop."}</p>
        {:else}
          <button onclick={() => panelTab = "frames"}>Edit poses</button>
          <div class="pair buttons">
            <button onclick={() => { frames = duplicateFrame(frames, frameIndex); frameIndex++; panelTab = "frames"; invalidatePreview(); }}
              title="Copy selected pose after itself"><Copy size={13}/> Duplicate</button>
            <button class="danger" title="Remove selected pose" onclick={() => {
              const result = removeFrame(frames, frameIndex, frameIndex);
              frames = result.frames; frameIndex = result.frameIndex; invalidatePreview();
            }}><Trash2 size={13}/></button>
          </div>
          <p>Pose {frameIndex + 1} of {frames.length}. {frames.length < 2 ? "Create a second pose to render." : "Move a body bone and one other bone for a visible loop."}</p>
        {/if}
        {#if linked}<p>Used by {linked}</p>{/if}
        {#each warnings as warning}<p class="warning">{warning}</p>{/each}
      </aside>

      <RigStage {masterAsset} {bones} {points} {suggestion} {selectedPointId} {scale} {stageImage} {playing}
        {previewPaths} {previewIndex} {previewBusy} {rendering} {suggesting} {aiBusy} {agentProviders} {aiProviderId} {aiMotion}
        {fitBusy} poseCount={frames.length} onExitPreview={invalidatePreview}
        onStep={stepPreview}
        onAddPoint={addPointAt} onUpdatePoint={updatePoint} onSelectPoint={id => { selectedPointId=id; panelTab="points"; }}
        onSuggestion={value => suggestion=value} onScale={value => scale=value} onPreview={preview}
        onTogglePlay={() => playing=!playing} onAutoSuggest={autoSuggest} onAiSuggest={aiSuggest}
        onAiProvider={id => aiProviderId=id} onAiMotion={value => aiMotion=value}
        onApplySuggestion={applySuggestion} onDismissSuggestion={dismissSuggestion}/>

      <div class="inspector" inert={!!suggestion}>
        <RigInspector {panelTab} {points} {bones} {frames} {selectedPointId} {selectedBoneId} {frameIndex}
          {selectedPoint} {selectedFrame} {pointKinds} {interpolateBusy} onTab={tab => panelTab = tab}
          onSelectPoint={id => selectedPointId = id} onSelectBone={id => selectedBoneId = id} onSelectFrame={selectPose}
          onUpdatePoint={updatePoint} onRemovePoint={removePoint} onAddBone={addBone} onUpdateBone={updateBone}
          onRemoveBone={removeBone} onAddFrame={addFrame} onUpdateFrame={updateFrame} onSetTransform={setTransform}
          onAddContact={addContact} onUpdateContact={updateContact} onRemoveContact={removeContact}
          onInterpolate={interpolateKeyframes} onRenderInBetweens={renderAnimationInBetweens}/>
      </div>
    </div>
  {/if}
</section>

<dialog bind:this={confirmDelete} aria-label="Delete rig">
  <h2>Delete {name}?</h2>
  <p>This removes the saved joints, bones and poses from this rig.</p>
  <div class="choices">
    <button onclick={() => confirmDelete?.close()}>Cancel</button>
    <button class="danger" onclick={() => { confirmDelete?.close(); void removeRig(); }}>Delete rig</button>
  </div>
</dialog>

<style>
  .rig-editor { height:100%; min-width:0; display:grid; grid-template-rows:auto minmax(0,1fr); color:var(--text); background:var(--bg); font-size:12px; }
  header,.choices,.pair,.pair label,.search,.sprite,button { display:flex; align-items:center; gap:7px; }
  header { min-height:54px; padding:10px 16px; border-bottom:1px solid var(--border); flex-wrap:wrap; }
  h1,h2,h3,p { margin:0; }
  h1 { margin-right:8px; font-size:16px; }
  h2 { font-size:20px; font-weight:650; }
  h3 { font-size:11px; font-weight:650; color:var(--muted); }
  .spacer { flex:1; }
  .saved { width:clamp(120px,18vw,240px); }
  input,select,button { height:30px; min-width:0; background:var(--surface); color:var(--text); border:1px solid var(--border); border-radius:7px; padding:0 9px; font:inherit; font-size:12px; }
  button { justify-content:center; }
  select,button { cursor:pointer; }
  select:disabled,button:disabled { opacity:.46; cursor:default; }
  button:hover:not(:disabled) { border-color:var(--border-strong); background:var(--surface-hover); }
  button.primary { background:var(--accent); color:var(--bg); font-weight:650; }
  button.primary:hover:not(:disabled) { background:var(--accent); filter:brightness(1.07); }
  button.danger { color:#df8775; }
  p,small { line-height:1.5; color:var(--muted); font-size:11px; }
  .start { display:flex; overflow:auto; padding:32px; }
  .chooser { width:min(740px,100%); margin:auto; }
  .intro { text-align:center; display:grid; justify-items:center; gap:12px; }
  .intro p { max-width:420px; font-size:13px; }
  .emblem { color:var(--accent); background:var(--accent-dim); padding:14px; border-radius:11px; }
  .choices { margin-top:24px; justify-content:center; flex-wrap:wrap; }
  .search { flex:1; min-width:150px; position:relative; }
  .search :global(svg) { position:absolute; left:10px; color:var(--muted); }
  .search input { width:100%; padding-left:30px; }
  .gallery { display:grid; grid-template-columns:repeat(auto-fill,minmax(125px,1fr)); gap:10px; margin:14px 0; }
  .tile { display:grid; grid-template-columns:minmax(0,1fr); text-align:left; height:auto; padding:8px; gap:3px; }
  img { object-fit:contain; background:var(--preview); image-rendering:pixelated; border-radius:5px; }
  .tile img { width:100%; height:100px; padding:7px; margin-bottom:4px; }
  .tile span,.sprite span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .body { min-height:0; display:grid; grid-template-columns:clamp(190px,18vw,235px) minmax(0,1fr) clamp(252px,24vw,310px); }
  aside { min-height:0; padding:16px 13px; background:var(--sidebar); border-right:1px solid var(--border); overflow:auto; }
  aside h3:not(:first-child) { margin:16px 0 10px; padding-top:15px; border-top:1px solid var(--border); }
  .sprite { margin:10px 0; }
  .sprite img { width:40px; height:40px; flex:none; padding:3px; }
  .sprite small { display:block; }
  aside label { display:grid; gap:5px; min-width:0; color:var(--muted); font-size:11px; margin-top:12px; }
  aside input,aside select,aside button { width:100%; font-size:11px; }
  aside select,aside input { background:var(--bg); }
  .pair { justify-content:space-between; }
  .pair label { margin-top:0; }
  .pair input[type=number] { width:54px; }
  .pair input[type=checkbox] { width:14px; height:14px; accent-color:var(--accent); }
  .pair.buttons { margin-top:6px; }
  .pair.buttons .danger { width:34px; }
  aside p,details { margin-top:9px; }
  details { background:var(--bg); padding:9px; border-radius:6px; }
  summary { cursor:pointer; color:var(--muted); font-size:11px; }
  .match { justify-content:space-between; margin-top:5px; padding:0 6px; }
  .match strong { font-size:10px; }
  .idle:not(:disabled) { background:var(--accent-dim); color:var(--accent); }
  .warning { color:#dcaa63; }
  .inspector { min-height:0; }
  .inspector[inert] { opacity:.55; }
  .inspector :global(.panel nav button) { font-size:12px; letter-spacing:normal; height:40px; }
  .inspector :global(.panel nav) { height:40px; }
  .inspector :global(.panel-body .hint) { color:var(--muted); font-size:11px; }
  dialog { max-width:min(400px,90vw); padding:22px; background:var(--surface); color:var(--text); border:1px solid var(--border-strong); border-radius:9px; }
  dialog p { font-size:13px; margin-top:10px; }
  dialog::backdrop { background:#0009; }
</style>
