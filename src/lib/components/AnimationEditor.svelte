<script lang="ts">
  import { onMount, tick } from "svelte";
  import { confirmDialog } from "$lib/confirm-dialog";
  import { listen } from "@tauri-apps/api/event";
  import { open } from "@tauri-apps/plugin-dialog";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { Play, Pause, SkipBack, SkipForward, Plus, Copy, Trash2, ChevronLeft, ChevronRight,
    Ellipsis, ChevronDown, FileImage, ArrowDownToLine, Search, Pencil, Images, Upload,
    SlidersHorizontal, Box, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Save, Download, Clapperboard, Repeat2, FileKey2, ShieldCheck, Bone, FolderOpen, Move, RotateCcw, BadgeCheck, Layers, Scissors, Film, RefreshCw, Sparkles, X, Hammer, Eraser, Grid3x3, Package, Gauge, Paintbrush } from "lucide-svelte";
  import { api, assetUrl } from "$lib/api";
  import TemplateDialog from "$lib/components/TemplateDialog.svelte";
  import TemplateApplyDialog from "$lib/components/TemplateApplyDialog.svelte";
  import QualityPanel from "$lib/components/QualityPanel.svelte";
  import ContractRetryDialog from "$lib/components/ContractRetryDialog.svelte";
  import VideoImportWizard from "$lib/components/VideoImportWizard.svelte";
  import MotionBatchPanel from "$lib/components/MotionBatchPanel.svelte";
  import CharacterPackExportDialog from "$lib/components/CharacterPackExportDialog.svelte";
  import FrameCleanupToolbar from "$lib/components/FrameCleanupToolbar.svelte";
  import FrameMaskOverlay from "$lib/components/FrameMaskOverlay.svelte";
  import { errorMessage, type Animation, type AnimationDirectionMeta, type AnimationExportFormat, type AnimationFrame, type AnimationFrameScoreReport, type AnimationReviewStatus, type AnimationTemplate, type Asset, type AssetVersion, type BackgroundJob, type BrushStamp, type CharacterAnchorSummary, type CharacterContractReport, type FrameMode, type GenerationManifest, type HardenAnimationReport, type JobEvent, type MotionBatchProgressEntry, type MotionPreset, type ProductionScoreReport, type QualityCheck, type QualityReport, type RegionMaskRect, type SizeContractReport, type StripScoreReport, type TemplateApplication, type WorkspaceRigSpec } from "$lib/types";

  let { workspaceId, workspacePath, worktreeId, conversationId, assets, animations, templates, selectedAnimation, linkedRigId, active = true, onAnimations, onAssetsRefresh, onTemplates, onSelected, onOpenRig, onOpenTurntable, onTemplateApplication, onError, onNotice }: {
    workspaceId: string; workspacePath?: string; worktreeId?: string; conversationId?: string; assets: Asset[]; animations: Animation[]; templates: AnimationTemplate[]; selectedAnimation?: Animation;
    linkedRigId?: string; active?: boolean; onAnimations: (animations: Animation[]) => void; onAssetsRefresh?: () => void | Promise<void>;
    onTemplates: (templates: AnimationTemplate[]) => void; onSelected: (animation: Animation) => void; onOpenRig?: (rigId: string) => void; onOpenTurntable?: () => void;
    onTemplateApplication: (application:TemplateApplication)=>void; onError: (message: string) => void; onNotice: (message: string) => void;
  } = $props();
  let selectedPropId = $state<string | undefined>();
  let animationId = $state<string | undefined>();
  let name = $state("New animation");
  let fps = $state(10);
  let looping = $state(true);
  let frames = $state<AnimationFrame[]>([]);
  let activeFrame = $state(0);
  let playing = $state(false);
  let zoom = $state(0);
  let onionSkin = $state(false);
  let onionOpacity = $state(0.24);
  let saving = $state(false);
  let draggedIndex = $state<number | undefined>();
  let templateDialog = $state(false);
  let applyingTemplate = $state<AnimationTemplate>();
  let templateBusy = $state(false);
  let qualityOpen = $state(false);
  let qualityReport = $state<QualityReport>();
  let qualityJob = $state<BackgroundJob>();
  let repairing = $state(false);
  let optimizing = $state(false);
  let previewEpoch = $state(0);
  let generationManifest = $state<GenerationManifest | null>();
  let workspaceRigs = $state<WorkspaceRigSpec[]>([]);
  let alignerOpen = $state(false);
  let alignerSection = $state<"align" | "character" | "production" | "regen">("align");
  let maskTool = $state<"rect" | "brush" | "erase">("rect");
  let maskBrushRadius = $state(8);
  let savedSnapshot = $state("");
  const byId = $derived(new Map(assets.map(asset => [asset.id, asset])));
  const defaultDuration = $derived(Math.round(1000 / (fps > 0 ? fps : 10)));
  const dirty = $derived(snapshot(name, fps, looping, frames) !==
    (animationId ? savedSnapshot : snapshot("New animation", 10, true, [])));
  const editable = $derived(Boolean(animationId && !dirty && frames.length));
  const alignerAlignActive = $derived(editable && alignerOpen && alignerSection === "align");
  const alignerRegenActive = $derived(editable && alignerOpen && alignerSection === "regen");
  let reviewStatus = $state<AnimationReviewStatus>("draft");
  let sizeContract = $state<SizeContractReport>();
  let alignerBusy = $state(false);
  let pipelineBusy = $state(false);
  let contractRetryJob = $state<BackgroundJob>();
  let anchorSummaries = $state<CharacterAnchorSummary[]>([]);
  let showAlignGhosts = $state(true);
  let nudgeAllFrames = $state(false);
  let exportFormat = $state<AnimationExportFormat>("sprite-studio");
  let exportMetadataPreview = $state("");
  let characterContract = $state<CharacterContractReport>();
  let directionSetBusy = $state(false);
  let stripDialog = $state(false);
  let stripDialogMode = $state<"import" | "finalize">("import");
  let stripScore = $state<StripScoreReport>();
  let stripSourcePath = $state("");
  let videoWizardPath = $state<string>();
  let frameScoreReport = $state<AnimationFrameScoreReport>();
  let directionSetJob = $state<BackgroundJob>();
  let directionSet = $state<"4" | "8">("4");
  let directionMetas = $state<AnimationDirectionMeta[]>([]);
  let hardenCleanAlpha = $state(true);
  let hardenNormalize = $state(true);
  let hardenSnapGrid = $state(true);
  let hardenGridSize = $state(1);
  let hardenQueueRetry = $state(false);
  let lastHardenReport = $state<HardenAnimationReport>();
  let productionScore = $state<ProductionScoreReport>();

  let motionPresets = $state<MotionPreset[]>([]);
  let selectedMotionIds = $state<string[]>([]);
  let motionBatchBusy = $state(false);
  let motionBatchJob = $state<BackgroundJob>();
  let motionBatchEntries = $state<MotionBatchProgressEntry[]>([]);
  let motionBatchCategory = $state("locomotion");
  let motionBatchSearch = $state("");
  let motionOnlyMissing = $state(false);
  let missingMotionIds = $state<string[]>([]);
  let packExportOpen = $state(false);
  let regionX = $state(0);
  let regionY = $state(0);
  let regionW = $state(16);
  let regionH = $state(16);
  let regionPrompt = $state("");
  let regionRegenBusy = $state(false);
  let regionRegenJob = $state<BackgroundJob>();
  let maskRegions = $state<RegionMaskRect[]>([]);
  let maskBrushStrokes = $state<BrushStamp[]>([]);
  let cleanupBrushStrokes = $state<BrushStamp[]>([]);
  let maskOverlayMode = $state<"regen" | "erase">("regen");
  let currentAssetVersions = $state<AssetVersion[]>([]);
  let hardenQuantizePalette = $state(false);
  let hardenPaletteColorCount = $state(32);
  let paletteBusy = $state(false);
  const directionFacings = $derived(directionSet === "8"
    ? ["n", "ne", "e", "se", "s", "sw", "w", "nw"]
    : ["n", "e", "s", "w"]);
  const facingFromName = (animationName: string) => {
    const lower = animationName.toLowerCase();
    for (const facing of ["nw", "ne", "sw", "se", "n", "s", "e", "w"]) {
      if (lower.endsWith(`-${facing}`) || lower.includes(`_${facing}`)) return facing;
    }
    return undefined;
  };
  const inferDirectionFamily = (animationName: string) => {
    const lower = animationName.toLowerCase();
    for (const token of ["walk", "run", "idle", "attack", "hurt", "jump", "cast"]) {
      if (lower.includes(token)) return token;
    }
    const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return slug || "motion";
  };
  const metaForAnimation = (animation: Animation) => directionMetas.find(meta => meta.animationId === animation.id);
  const animationFamily = (animation: Animation) => metaForAnimation(animation)?.directionFamily ?? inferDirectionFamily(animation.name);
  const animationFacing = (animation: Animation) => metaForAnimation(animation)?.facing ?? facingFromName(animation.name);
  const currentDirectionFamily = $derived(animationId
    ? (directionMetas.find(meta => meta.animationId === animationId)?.directionFamily ?? inferDirectionFamily(name))
    : inferDirectionFamily(name));
  const facingIsFilled = (facing: string) => directionMetas.some(meta => meta.directionFamily === currentDirectionFamily && meta.facing === facing)
    || animations.some(animation => animationFamily(animation) === currentDirectionFamily && animationFacing(animation) === facing);
  const estimatePendingFacings = () => {
    const sourceFacing = animationFacing({ id: animationId ?? "", name, workspaceId, fps, looping, frames, createdAt: "", updatedAt: "" });
    const allFacings = directionSet === "8" ? ["n", "ne", "e", "se", "s", "sw", "w", "nw"] : ["n", "e", "s", "w"];
    return allFacings.filter(facing => facing !== sourceFacing && !facingIsFilled(facing));
  };
  const currentAnimationFacing = $derived(animationFacing({ id: animationId ?? "", name, workspaceId, fps, looping, frames, createdAt: "", updatedAt: "" }));
  const directionSetNeedsConversation = $derived(estimatePendingFacings().length > 0 && !conversationId);
  const facingHasContractIssue = (facing: string) => characterContract?.crossFacingViolations?.some(violation => violation.message.toLowerCase().includes(`facing ${facing}`)) ?? false;
  const facingMetaFor = (facing: string) => directionMetas.find(meta => meta.directionFamily === currentDirectionFamily && meta.facing === facing);
  const facingBadge = (facing: string) => {
    if (!facingIsFilled(facing)) return "pending";
    const meta = facingMetaFor(facing);
    if (meta?.mirroredFrom) return "mirrored";
    if (meta && meta.animationId !== animationId) return "ai";
    return "source";
  };
  const directionSetActive = $derived(Boolean(directionSetJob && animationId && directionSetJob.targetId === animationId && ["queued", "running", "analyzing"].includes(directionSetJob.status)));
  const motionBatchActive = $derived(Boolean(motionBatchJob && worktreeId && motionBatchJob.worktreeId === worktreeId && ["queued", "running", "analyzing"].includes(motionBatchJob.status)));
  const motionHasWestFacing = (motion: string) => directionMetas.some(meta => meta.directionFamily === motion && meta.facing === "w");
  const motionBatchNeedsConversation = $derived(selectedMotionIds.some(id => {
    const preset = motionPresets.find(entry => entry.id === id);
    return preset ? !motionHasWestFacing(preset.motion) : false;
  }) && !conversationId);

  function previewSrc(path: string) {
    const url = assetUrl(path);
    return previewEpoch ? `${url}${url.includes("?") ? "&" : "?"}v=${previewEpoch}` : url;
  }

  async function refreshAfterRepair(repaired: Animation) {
    await onAssetsRefresh?.();
    loadAnimation(repaired);
    previewEpoch += 1;
  }

  $effect(() => {
    if (!active || !workspaceId) return;
    void api.getGenerationManifest(workspaceId).then(value => generationManifest = value).catch(() => generationManifest = null);
    void api.listWorkspaceRigSpecs(workspaceId).then(value => workspaceRigs = value).catch(() => workspaceRigs = []);
    void api.listAnchors(workspaceId).then(value => anchorSummaries = value).catch(() => anchorSummaries = []);
    void refreshMotionPresets();
    if (worktreeId) { void refreshDirectionMeta(); void refreshMotionBatchJob(); }
  });
  // Loading the anchor list again from the effect that reads it would cause a fetch loop.
  $effect(() => {
    if (!active || !workspaceId || !worktreeId) return;
    void refreshProductionScore();
    void refreshMissingMotions();
    void refreshCharacterContract();
  });
  async function refreshMotionPresets() {
    try {
      const catalog = await api.listMotionPresets(workspaceId);
      motionPresets = catalog.presets.filter(preset => preset.enabled);
      if (!selectedMotionIds.length) selectedMotionIds = motionPresets.map(preset => preset.id);
    } catch { motionPresets = []; }
  }
  function toggleMotionPreset(id: string) {
    selectedMotionIds = selectedMotionIds.includes(id) ? selectedMotionIds.filter(value => value !== id) : [...selectedMotionIds, id];
  }
  async function refreshMissingMotions() {
    if (!worktreeId || !guideAnchor?.slug) { missingMotionIds = []; return; }
    try {
      const result = await api.listMissingMotions(workspaceId, worktreeId, guideAnchor.slug);
      missingMotionIds = result.missingPresetIds;
    } catch { missingMotionIds = []; }
  }
  function selectAllMissingMotions() {
    selectedMotionIds = [...new Set([...selectedMotionIds, ...missingMotionIds])];
  }
  function parseMotionBatchEntries(job: BackgroundJob) {
    if (!job.metadataJson) return [] as MotionBatchProgressEntry[];
    try {
      const parsed = JSON.parse(job.metadataJson) as { facingEntries?: MotionBatchProgressEntry[]; entries?: MotionBatchProgressEntry[] };
      if (parsed.facingEntries?.length) return parsed.facingEntries;
      return parsed.entries ?? [];
    } catch { return [] as MotionBatchProgressEntry[]; }
  }
  async function refreshMotionBatchJob() {
    if (!worktreeId) { motionBatchJob = undefined; motionBatchEntries = []; return; }
    try {
      const jobs = await api.listJobs(workspaceId, worktreeId);
      motionBatchJob = jobs.find(job => job.kind === "motion_batch" && job.worktreeId === worktreeId && ["queued", "running", "analyzing"].includes(job.status)) ?? motionBatchJob;
      if (motionBatchJob) motionBatchEntries = parseMotionBatchEntries(motionBatchJob);
    } catch { /* ignore */ }
  }
  async function handleMotionBatchJobFinished(job: BackgroundJob, failed = false) {
    motionBatchJob = job;
    motionBatchEntries = parseMotionBatchEntries(job);
    await onAssetsRefresh?.();
    await refreshDirectionMeta();
    onAnimations(await api.listAnimations(workspaceId, worktreeId));
    await refreshCharacterContract();
    await refreshProductionScore();
    if (!failed) onNotice(job.status === "completed" ? "Motion batch finished" : "Motion batch finished with issues");
  }
  async function queueMotionBatchJob() {
    if (!worktreeId || !guideAnchor?.slug || !selectedMotionIds.length) return;
    motionBatchBusy = true;
    try {
      const result = await api.queueMotionBatch({
        workspaceId,
        worktreeId,
        anchorSlug: guideAnchor.slug,
        motions: selectedMotionIds,
        set: directionSet,
        conversationId,
        hardenAfter: true,
        seedAnimationId: animationId,
        onlyMissing: motionOnlyMissing,
      });
      const jobs = await api.listJobs(workspaceId, worktreeId);
      motionBatchJob = jobs.find(job => job.id === result.jobId) ?? {
        id: result.jobId,
        projectId: workspaceId,
        worktreeId,
        kind: "motion_batch",
        targetType: "worktree",
        targetId: worktreeId,
        status: "queued",
        progress: 0,
        stage: "Queued",
        cancelRequested: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      motionBatchEntries = result.entries;
      onNotice(`Motion batch queued (job ${result.jobId}) — ${result.motions.join(", ")}`);
    } catch (error) { onError(errorMessage(error)); }
    finally { motionBatchBusy = false; }
  }
  async function refreshProductionScore() {
    if (!worktreeId) { productionScore = undefined; return; }
    try { productionScore = await api.getProductionScore(workspaceId, worktreeId, guideAnchor?.slug); }
    catch { productionScore = undefined; }
  }
  async function refreshDirectionMeta() {
    if (!worktreeId) { directionMetas = []; return; }
    try { directionMetas = await api.listDirectionMeta(workspaceId, worktreeId); }
    catch { directionMetas = []; }
  }

  const linkedWorkspaceRig = $derived(workspaceRigs.find(spec => generationManifest?.rig === spec.relativePath));
  const effectiveLinkedRigId = $derived(generationManifest?.rigId ?? linkedRigId);
  const nativeRigLabel = $derived(effectiveLinkedRigId ? "Native rig saved in Rig editor" : linkedWorkspaceRig ? `Workspace rig: ${linkedWorkspaceRig.name}` : undefined);

  async function revealWorkspaceRig() {
    if (!workspacePath || !linkedWorkspaceRig) return;
    const separator = workspacePath.includes("\\") ? "\\" : "/";
    const jsonPath = `${workspacePath}${workspacePath.endsWith(separator) ? "" : separator}${linkedWorkspaceRig.relativePath.replace(/\//g, separator)}`;
    try { await revealItemInDir(jsonPath); }
    catch (error) { onError(errorMessage(error)); }
  }

  $effect(() => {
    if (selectedAnimation && selectedAnimation.id !== selectedPropId) loadAnimation(selectedAnimation);
  });
  $effect(() => {
    if (!active || !playing || !frames.length) return;
    const duration = frames[activeFrame]?.durationMs ?? defaultDuration;
    const timer = window.setTimeout(() => {
      if (activeFrame < frames.length - 1) activeFrame += 1;
      else if (looping) activeFrame = 0;
      else playing = false;
    }, duration);
    return () => window.clearTimeout(timer);
  });

  let currentAsset = $derived(byId.get(frames[activeFrame]?.assetId));
  $effect(() => {
    clearMaskOverlay();
    if (!currentAsset) return;
    regionW = Math.max(4, Math.floor(currentAsset.width / 2));
    regionH = Math.max(4, Math.floor(currentAsset.height / 2));
    regionX = Math.max(0, Math.floor((currentAsset.width - regionW) / 2));
    regionY = Math.max(0, Math.floor((currentAsset.height - regionH) / 2));
  });
  let previousAsset = $derived(activeFrame > 0 ? byId.get(frames[activeFrame-1]?.assetId) : looping && frames.length > 1 ? byId.get(frames.at(-1)?.assetId ?? "") : undefined);
  let nextAsset = $derived(activeFrame < frames.length-1 ? byId.get(frames[activeFrame+1]?.assetId) : looping && frames.length > 1 ? byId.get(frames[0]?.assetId) : undefined);
  const frameAsset = (frame: AnimationFrame) => byId.get(frame.assetId);
  const frameSeverity = (index:number) => qualityReport?.checks.some(check=>check.frameIndex===index&&check.severity==="error"&&!check.ignored)?"error":qualityReport?.checks.some(check=>check.frameIndex===index&&check.severity==="warning"&&!check.ignored)?"warning":qualityReport?"good":"";
  let canOptimize = $derived(Boolean(animationId&&(
    qualityReport?.checks.some(check=>!check.ignored&&check.severity!=="info"&&["remove_duplicate","regenerate_transition"].includes(check.repairAction??"")) ||
    sizeContract?.violations.some(violation=>["motion_still","identity_drift","identity_warning"].includes(violation.code))
  )));
  const guideAnchor = $derived(anchorSummaries[0]);
  const guideFrameHeight = $derived(guideAnchor?.frameHeight ?? currentAsset?.height ?? 64);
  const guideBaselineY = $derived(guideAnchor?.baselineY ?? guideFrameHeight - 1);
  const guidePivotX = $derived(guideAnchor?.pivot.x ?? (currentAsset?.width ?? 64) / 2);

  const contractRetryActive = $derived(Boolean(contractRetryJob&&animationId&&contractRetryJob.targetId===animationId&&["queued","running","analyzing"].includes(contractRetryJob.status)));
  async function refreshContractRetryJob(id:string){try{const jobs=await api.listJobs(workspaceId,worktreeId);contractRetryJob=jobs.find(job=>job.kind==="contract_retry"&&job.targetId===id&&["queued","running","analyzing"].includes(job.status))??(contractRetryJob?.targetId===id?contractRetryJob:undefined);}catch{/* ignore */}}
  async function cancelContractRetryJob(){if(!contractRetryJob)return;pipelineBusy=true;try{contractRetryJob=await api.cancelJob(contractRetryJob.id);onNotice("Autonomous contract retry cancelled");}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  function loadAnimation(animation:Animation,preserveFrame=false){savedSnapshot = snapshot(animation.name, animation.fps, animation.looping, animation.frames); frameScoreReport=undefined; exportMetadataPreview="";const previousFrame=activeFrame;selectedPropId=animation.id;animationId=animation.id;name=animation.name;fps=animation.fps;looping=animation.looping;frames=animation.frames.map(frame=>({...frame}));reviewStatus=animation.reviewStatus ?? "draft";activeFrame=preserveFrame&&animation.frames.length?Math.min(previousFrame,animation.frames.length-1):0;playing=false;qualityReport=undefined;qualityJob=undefined;contractRetryJob=contractRetryJob?.targetId===animation.id?contractRetryJob:undefined;directionSetJob=directionSetJob?.targetId===animation.id?directionSetJob:undefined;sizeContract=undefined;characterContract=undefined;lastHardenReport=undefined;void loadQuality(animation.id);if(animation.id){void refreshContractRetryJob(animation.id);void refreshDirectionSetJob(animation.id);void refreshCharacterContract();}}
  async function refreshSizeContract(id:string){try{const report=await api.checkSizeContract(id); if(id===animationId)sizeContract=report;}catch(error){if(id===animationId)onError(errorMessage(error));}}
  async function refreshCharacterContract(){if(!workspaceId||!worktreeId||!guideAnchor)return;try{characterContract=await api.checkCharacterContract(workspaceId,worktreeId,guideAnchor?.slug);}catch(error){onError(errorMessage(error));}}
  async function mirrorEastFromWest(){if(!animationId||!guideAnchor?.slug)return;directionSetBusy=true;try{const result=await api.mirrorAnimation({animationId,targetFacing:"e",sourceFacing:"w",anchorSlug:guideAnchor.slug});await onAssetsRefresh?.();await refreshDirectionMeta();onAnimations(await api.listAnimations(workspaceId,worktreeId));sizeContract=result.contractReport;onNotice(`Mirrored animation created (${result.mirroredAnimationId})`);await refreshCharacterContract();}catch(error){onError(errorMessage(error));}finally{directionSetBusy=false;}}
  async function refreshDirectionSetJob(id:string){try{const jobs=await api.listJobs(workspaceId,worktreeId);directionSetJob=jobs.find(job=>job.kind==="direction_set"&&job.targetId===id&&["queued","running","analyzing"].includes(job.status))??(directionSetJob?.targetId===id?directionSetJob:undefined);}catch{/* ignore */}}
  async function handleDirectionSetJobFinished(job:BackgroundJob,failed=false){if(!animationId||job.targetId&&job.targetId!==animationId)return;directionSetJob=job;await onAssetsRefresh?.();await refreshDirectionMeta();const updated=await api.listAnimations(workspaceId,worktreeId);onAnimations(updated);await refreshCharacterContract();if(!failed)onNotice(job.status==="completed"?"Direction set finished — character contract refreshed":"Direction set finished with contract issues");}
  async function queueDirectionSetJob(){if(!animationId||!worktreeId||!guideAnchor?.slug)return;directionSetBusy=true;try{const motion=name.toLowerCase().includes("run")?"run":name.toLowerCase().includes("idle")?"idle":"walk";const result=await api.queueDirectionSet({workspaceId,worktreeId,sourceAnimationId:animationId,anchorSlug:guideAnchor.slug,motion,set:directionSet,conversationId});const jobs=await api.listJobs(workspaceId,worktreeId);directionSetJob=jobs.find(job=>job.id===result.jobId)??{id:result.jobId,projectId:workspaceId,worktreeId,kind:"direction_set",targetType:"animation",targetId:animationId,status:"queued",progress:0,stage:"Queued",cancelRequested:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};onNotice(result.pendingFacings.length?`Direction set queued (job ${result.jobId}). Pending facings: ${result.pendingFacings.join(", ")}`:`Direction set queued (job ${result.jobId})`);}catch(error){onError(errorMessage(error));}finally{directionSetBusy=false;}}
  async function runHarden(){if(!animationId)return;if(hardenQueueRetry&&!conversationId){onError("Start a chat to queue automatic repairs.");return;}pipelineBusy=true;try{const report=await api.hardenAnimation(animationId,guideAnchor?.slug,undefined,frames.length,conversationId,{cleanAlpha:hardenCleanAlpha,normalize:hardenNormalize,snapGrid:hardenSnapGrid,gridSize:hardenGridSize,queueContractRetry:hardenQueueRetry,quantizePalette:hardenQuantizePalette,paletteColorCount:hardenPaletteColorCount});sizeContract=report.contractReport;await onAssetsRefresh?.();const updated=await api.listAnimations(workspaceId,worktreeId);onAnimations(updated);const current=updated.find(animation=>animation.id===animationId);if(current){loadAnimation(current,true);onSelected(current);}lastHardenReport=report;await refreshDirectionMeta();if(report.jobId){const jobs=await api.listJobs(workspaceId,worktreeId);contractRetryJob=jobs.find(job=>job.id===report.jobId);}onNotice(`Production harden: ${report.steps.join(" → ")}${report.contractReport.passed?" · contract passed":" · review contract"}`);}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function runCleanAlpha(){if(!animationId)return;pipelineBusy=true;try{const report=await api.cleanAlphaAnimation(animationId);await onAssetsRefresh?.();previewEpoch+=1;onNotice(`Alpha cleanup: ${report.framesChanged}/${report.framesProcessed} frame(s) updated`);}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function runSnapGrid(){if(!animationId)return;pipelineBusy=true;try{const updated=await api.snapToPixelGrid(animationId,hardenGridSize);loadAnimation(updated,true);onSelected(updated);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshSizeContract(updated.id);onNotice(`Snapped frame offsets to ${hardenGridSize}px grid`);}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function queueRegionRegen(){if(!animationId||!conversationId){onError("Start a chat to regenerate a region.");return;}if(!currentAsset)return;const regions=maskRegions.length?maskRegions:[{x:regionX,y:regionY,width:regionW,height:regionH}];regionRegenBusy=true;try{const result=await api.queueRegionRegen({animationId,frameIndex:activeFrame,regions,brushStrokes:maskBrushStrokes,conversationId,prompt:regionPrompt.trim()||undefined});const jobs=await api.listJobs(workspaceId,worktreeId);regionRegenJob=jobs.find(job=>job.id===result.jobId)??{id:result.jobId,projectId:workspaceId,worktreeId,kind:"region_regen",targetType:"animation",targetId:animationId,status:"queued",progress:0,stage:"Queued",cancelRequested:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};onNotice(`Queued a repair for frame ${activeFrame+1}`);}catch(error){onError(errorMessage(error));}finally{regionRegenBusy=false;}}
  async function refreshCurrentAssetVersions() {
    const id = currentAsset?.id;
    currentAssetVersions = [];
    if (!id) return;
    const versions = await api.listAssetVersions(id).catch(() => []);
    if (id === currentAsset?.id) currentAssetVersions = versions;
  }
  async function runSharedPalette(){if(!workspaceId||!worktreeId)return;paletteBusy=true;try{const report=await api.quantizeWorktreePalette({workspaceId,worktreeId,anchorSlug:guideAnchor?.slug,colorCount:hardenPaletteColorCount});await onAssetsRefresh?.();previewEpoch+=1;onNotice(`Shared palette reduced ${report.uniqueColorsBefore} colors to ${report.uniqueColorsAfter} across ${report.framesTouched} frames.`);}catch(error){onError(errorMessage(error));}finally{paletteBusy=false;}}
  $effect(()=>{if(alignerRegenActive && maskOverlayMode==="erase")void refreshCurrentAssetVersions();});
  function openCharacterPackExport(){if(!worktreeId)return;menu=null;packExportOpen=true;}
  async function exportCharacterPack(options:{includeAnimatedPreviews:boolean}){if(!worktreeId)return;const destination=await open({directory:true,multiple:false,title:"Export character pack"});if(typeof destination!=="string")return;pipelineBusy=true;try{const result=await api.exportCharacterPack({workspaceId,worktreeId,destination,anchorSlug:guideAnchor?.slug,metadataFormat:exportFormat,includeAnimatedPreviews:options.includeAnimatedPreviews});onNotice(`Exported character pack (${result.animationCount} animation${result.animationCount===1?"":"s"})`);await revealItemInDir(result.manifestPath);packExportOpen=false;}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  const productionScoreTone = (score: number) => score >= 85 ? "good" : score >= 65 ? "warning" : "error";
  async function nudgeFrame(dx:number,dy:number,all=false){if(!animationId)return;alignerBusy=true;try{const updated=await api.nudgeAnimationFrames({animationId,deltas:[{frameIndex:activeFrame,offsetX:dx,offsetY:dy}],applyToAll:all});loadAnimation(updated,true);onSelected(updated);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshSizeContract(updated.id);}catch(error){onError(errorMessage(error));}finally{alignerBusy=false;}}
  async function resetActiveFrame(){const frame=frames[activeFrame];if(!frame)return;const offsetX=frame.offsetX ?? 0;const offsetY=frame.offsetY ?? 0;if(!offsetX && !offsetY)return;await nudgeFrame(-offsetX,-offsetY);}
  async function resetAlignment(){if(!animationId)return;alignerBusy=true;try{const updated=await api.resetAnimationAlignmentOffsets(animationId);loadAnimation(updated,true);onSelected(updated);onAnimations(await api.listAnimations(workspaceId,worktreeId));onNotice("Frame offsets reset");}catch(error){onError(errorMessage(error));}finally{alignerBusy=false;}}
  async function applyActiveOffsetToAll(){if(!animationId||!frames.length)return;const source=frames[activeFrame];const offsetX=source.offsetX ?? 0;const offsetY=source.offsetY ?? 0;alignerBusy=true;try{const updated=await api.nudgeAnimationFrames({animationId,deltas:frames.map((frame,index)=>({frameIndex:index,offsetX:offsetX-(frame.offsetX ?? 0),offsetY:offsetY-(frame.offsetY ?? 0)}))});loadAnimation(updated,true);onSelected(updated);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshSizeContract(updated.id);onNotice("Copied active frame offset to every frame");}catch(error){onError(errorMessage(error));}finally{alignerBusy=false;}}
  async function normalizeFrames(){if(!animationId)return;pipelineBusy=true;try{const updated=await api.normalizeAnimation({animationId,anchorSlug:guideAnchor?.slug,lockFirstFrame:true,sharedScale:true});await onAssetsRefresh?.();await refreshAfterRepair(updated);onSelected(updated);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshSizeContract(updated.id);onNotice("Normalized frames to anchor contract");}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function persistImportedFrames(assetIds: string[], label: string, warning?: string){await onAssetsRefresh?.();frames=[...frames,...assetIds.map(assetId=>({assetId}))];activeFrame=Math.max(0,frames.length-assetIds.length);if(animationId){const animation=await api.saveAnimation({id:animationId,workspaceId,worktreeId,name,fps:Number(fps),looping,frames});loadAnimation(animation,true);onSelected(animation);onAnimations(await api.listAnimations(workspaceId,worktreeId));}onNotice(warning?`Imported ${assetIds.length} ${label} — ${warning}`:`Imported ${assetIds.length} ${label}${animationId?" and saved":""}`);}
  async function importStrip(){const source=await open({multiple:false,title:"Import sprite strip",filters:[{name:"Image",extensions:["png","webp","jpg","jpeg"]}]});if(typeof source!=="string")return;pipelineBusy=true;try{stripScore=await api.scoreSpriteStrip({sourcePath:source,layout:"auto"});stripSourcePath=source;stripDialogMode="import";stripDialog=true;}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function importVideo(){const source=await open({multiple:false,title:"Import video frames",filters:[{name:"Video",extensions:["mp4","webm","mov","mkv","avi"]}]});if(typeof source!=="string")return;videoWizardPath=source;}
  async function confirmStripImport(frameCount:number,layout:string){if(!stripSourcePath)return;pipelineBusy=true;try{const result=await api.splitSpriteStrip({workspaceId,sourcePath:stripSourcePath,layout,frameCount,recoverForeground:true});const warning=result.warnings?.[0]??(result.suggestedFrameCount&&result.frameCountUsed&&result.suggestedFrameCount!==result.frameCountUsed?`Used ${result.frameCountUsed} frames (detected ${result.suggestedFrameCount})`:stripScore?.warnings?.[0]);await persistImportedFrames(result.assetIds,"frames from strip",warning);if(animationId)await refreshFrameScores(animationId);stripDialog=false;stripSourcePath="";}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function finalizeRegeneratedStrip(){if(!animationId)return;const source=await open({multiple:false,title:"Finalize regenerated strip",filters:[{name:"Image",extensions:["png","webp","jpg","jpeg"]}]});if(typeof source!=="string")return;pipelineBusy=true;try{stripScore=await api.scoreSpriteStrip({sourcePath:source,layout:"auto"});stripSourcePath=source;stripDialogMode="finalize";stripDialog=true;}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function confirmFinalizeStrip(frameCount:number,layout:string){if(!animationId||!stripSourcePath)return;pipelineBusy=true;try{const result=await api.finalizeContractRetry({animationId,sourcePath:stripSourcePath,frameCount,anchorSlug:guideAnchor?.slug,layout});sizeContract=result.finalReport;await onAssetsRefresh?.();const updated=await api.listAnimations(workspaceId,worktreeId);onAnimations(updated);const current=updated.find(animation=>animation.id===animationId);if(current){loadAnimation(current,true);onSelected(current);}await refreshFrameScores(animationId);onNotice(result.passed?"Regenerated strip passed the contract":result.nextStep ?? "Strip finalized — contract still has violations");stripDialog=false;stripSourcePath="";}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function completeVideoImport(assetIds:string[],options:{normalized:boolean;hardened:boolean;fps:number}){pipelineBusy=true;try{await persistImportedFrames(assetIds,`frames from video (${options.fps} FPS)`);if(animationId&&options.normalized){const updated=await api.normalizeAnimation({animationId,anchorSlug:guideAnchor?.slug,lockFirstFrame:true,sharedScale:true});await onAssetsRefresh?.();await refreshAfterRepair(updated);onSelected(updated);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshSizeContract(updated.id);}if(animationId&&options.hardened){const report=await api.hardenAnimation(animationId,guideAnchor?.slug,undefined,frames.length,conversationId,{cleanAlpha:hardenCleanAlpha,normalize:hardenNormalize,snapGrid:hardenSnapGrid,gridSize:hardenGridSize,queueContractRetry:hardenQueueRetry,quantizePalette:hardenQuantizePalette,paletteColorCount:hardenPaletteColorCount});lastHardenReport=report;sizeContract=report.contractReport;await onAssetsRefresh?.();}if(animationId)await refreshFrameScores(animationId);videoWizardPath=undefined;}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function refreshFrameScores(id:string){try{const report=await api.scoreAnimationFrames(id); if(id===animationId)frameScoreReport=report;}catch{if(id===animationId)frameScoreReport=undefined;}}
  async function applyContractRetry(regenerate=false){if(!animationId)return;pipelineBusy=true;try{const result=await api.retrySizeContract({animationId,anchorSlug:guideAnchor?.slug,conversationId:regenerate?conversationId:undefined,regenerate});sizeContract=result.finalReport;await onAssetsRefresh?.();const updated=await api.listAnimations(workspaceId,worktreeId);onAnimations(updated);const current=updated.find(animation=>animation.id===animationId);if(current){loadAnimation(current,true);onSelected(current);}if(result.passed){onNotice("Size contract passed after retry");}else if(result.generationRequestId){onNotice(`Strip regeneration started in chat. ${result.nextStep ?? ""}`);}else{onNotice(result.nextStep ?? "Contract retry finished — review violations");}}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function handleContractRetryJobFinished(job:BackgroundJob,queueQuality=true){if(!animationId||job.targetId&&job.targetId!==animationId)return;contractRetryJob=job;await onAssetsRefresh?.();const report=await api.checkSizeContract(animationId,guideAnchor?.slug);sizeContract=report;const updated=await api.listAnimations(workspaceId,worktreeId);onAnimations(updated);const current=updated.find(animation=>animation.id===animationId);if(current){loadAnimation(current,true);onSelected(current);}if(queueQuality&&job.status==="completed"){closeInspector();qualityOpen=true;qualityJob=await api.queueQualityAnalysis(animationId);}onNotice(report.passed?"Autonomous contract retry passed — quality analysis queued":job.errorMessage??"Autonomous contract retry finished — review violations");}
  async function queueAutonomousContractRetry(){if(!animationId||!conversationId){onError("Open a chat conversation before running autonomous contract retry");return;}pipelineBusy=true;try{const result=await api.queueContractRetry({animationId,conversationId,anchorSlug:guideAnchor?.slug});sizeContract=result.finalReport;if(result.jobId){const jobs=await api.listJobs(workspaceId,worktreeId);contractRetryJob=jobs.find(job=>job.id===result.jobId)??{id:result.jobId,projectId:workspaceId,worktreeId,kind:"contract_retry",targetType:"animation",targetId:animationId,status:"queued",progress:0,stage:"Queued",cancelRequested:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};if(["completed","failed","cancelled"].includes(contractRetryJob.status))await handleContractRetryJobFinished(contractRetryJob);}onNotice(result.nextStep ?? "Autonomous contract retry queued");}catch(error){onError(errorMessage(error));}finally{pipelineBusy=false;}}
  async function acceptAnimation(){if(!animationId)return;alignerBusy=true;try{const updated=await api.setAnimationReviewStatus(animationId,"accepted");loadAnimation(updated,true);onSelected(updated);onAnimations(await api.listAnimations(workspaceId,worktreeId));onNotice("Animation accepted for export");}catch(error){onError(errorMessage(error));}finally{alignerBusy=false;}}
  let exportBlocked = $derived(Boolean(sizeContract && !sizeContract.passed && reviewStatus !== "accepted"));
  function startNewAnimationDraft() { menu=null; frameScoreReport=undefined;exportMetadataPreview="";animationId=undefined;name="New animation";fps=10;looping=true;frames=[];reviewStatus="draft";sizeContract=undefined;contractRetryJob=undefined;alignerOpen=false;alignerSection="align";activeFrame=0;playing=false;qualityOpen=false;qualityReport=undefined;qualityJob=undefined; }
  function clearMaskOverlay() {
    maskRegions = [];
    maskBrushStrokes = [];
    cleanupBrushStrokes = [];
  }
  export async function canLeave() {
    if (saving) return false;
    return !dirty || confirmDialog("Your current animation has unsaved changes.", {
      title: "Discard changes?", okLabel: "Discard changes", cancelLabel: "Keep editing"
    });
  }

  async function chooseClip(animation?:Animation) {
    if (animation && animation.id === animationId) return;
    if (!await canLeave()) return;
    closeInspector();
    showLibrary("Clips");
    if (animation) { loadAnimation(animation); onSelected(animation); }
    else { startNewAnimationDraft(); await tick(); titleInput?.select(); }
  }
  function addFrame(assetId: string) { playing = false; frames = [...frames, {assetId}]; activeFrame = frames.length - 1; }
  function removeFrame(index: number) { playing = false; frames = frames.filter((_, i) => i !== index); activeFrame = Math.max(0, Math.min(activeFrame, frames.length - 1)); }
  function duplicate(index: number) { playing = false; frames = [...frames.slice(0,index+1), {...frames[index]}, ...frames.slice(index+1)]; activeFrame=index+1; }
  function move(from: number, to: number) { if(from===to||from<0||from>=frames.length||to<0||to>=frames.length)return;playing=false;const next=[...frames];const [item]=next.splice(from,1);next.splice(to,0,item);frames=next;activeFrame=to; }
  function drop(event: DragEvent, index?: number) {
    event.preventDefault();
    playing = false;
    if (draggedIndex !== undefined) { move(draggedIndex,index ?? frames.length-1); draggedIndex=undefined; return; }
    const id = event.dataTransfer?.getData("application/x-sprite-studio-asset") || event.dataTransfer?.getData("text/plain");
    if (id && assets.some(asset => asset.id === id)) {
      if(index === undefined) addFrame(id); else { frames=[...frames.slice(0,index),{assetId:id},...frames.slice(index)];activeFrame=index; }
    }
  }
  async function save() {
    saving=true;
    try {
      const animation=await api.saveAnimation({id:animationId,workspaceId,worktreeId,name,fps:Number(fps),looping,frames});
      selectedPropId = animation.id;
      animationId = animation.id;
      savedSnapshot = snapshot(animation.name, animation.fps, animation.looping, animation.frames);
      exportMetadataPreview = "";
      metadataOpen = false;
      qualityReport = undefined;
      reviewStatus = animation.reviewStatus ?? "draft";
      onSelected(animation);
      onAnimations(await api.listAnimations(workspaceId,worktreeId));
      void loadQuality(animation.id);
      onNotice("Animation saved");
    } catch(error){onError(errorMessage(error));throw error;} finally{saving=false;}
  }
  async function exportSheet() {
    if(!animationId){onError("Save the animation before exporting");return;}
    if(exportBlocked){onError("Review the size check before exporting.");return;}
    const destination=await open({directory:true,multiple:false,title:"Export spritesheet"});
    if(typeof destination!=="string")return;
    try{
      const result=await api.exportAnimation(animationId,destination,exportFormat);
      try{const response=await fetch(assetUrl(result.metadataPath));exportMetadataPreview=response.ok?await response.text():""; if(exportMetadataPreview){closeInspector();metadataOpen=true;}}catch{exportMetadataPreview="";}
      onNotice(`Exported ${result.width}×${result.height} spritesheet (${result.format})`);
      await revealItemInDir(result.pngPath);
    }
    catch(error){onError(errorMessage(error));}
  }
  async function exportGifPreview() {
    if(!animationId){onError("Save the animation before exporting");return;}
    if(exportBlocked){onError("Review the size check before exporting.");return;}
    const destination=await open({directory:true,multiple:false,title:"Export animated GIF preview"});
    if(typeof destination!=="string")return;
    try{
      const result=await api.exportAnimationPreview({animationId,destination,format:"gif"});
      onNotice(`Exported GIF preview (${result.frameCount} frame${result.frameCount===1?"":"s"}, ${result.width}×${result.height})`);
      await revealItemInDir(result.gifPath);
    }
    catch(error){onError(errorMessage(error));}
  }
  async function createTemplate(value:{name:string;intent:string;motionDescription:string;frameMode:FrameMode;minFrames:number;maxFrames:number;generationPrompt:string;negativePrompt:string}) {
    if(!animationId)return;
    templateBusy=true;
    try{await api.createAnimationTemplate(animationId,value.name,value.intent,value.motionDescription,value.frameMode,value.minFrames,value.maxFrames,value.generationPrompt,value.negativePrompt);onTemplates(await api.listAnimationTemplates(workspaceId));templateDialog=false;onNotice("Reusable motion template saved");}
    catch(error){onError(errorMessage(error));}finally{templateBusy=false;}
  }
  async function prepareTemplate(targetAssetId:string){if(!applyingTemplate)return;templateBusy=true;try{const application=await api.applyAnimationTemplate(applyingTemplate.id,targetAssetId);onTemplateApplication(application);applyingTemplate=undefined;onNotice(`Prepared ${application.motionPlan.selectedFrameCount}-frame template application`);}catch(error){onError(errorMessage(error));}finally{templateBusy=false;}}
  async function loadQuality(id: string) {
    void refreshSizeContract(id);
    void refreshFrameScores(id);
    void refreshProductionScore();
    try {
      const report = await api.getQualityReport(id);
      if (id === animationId) qualityReport = report ?? undefined;
    } catch (error) {
      if (id === animationId) onError(errorMessage(error));
    }
  }
  async function analyze(){if(!animationId){onError("Save the animation before analyzing it");return;}try{qualityOpen=true;void refreshFrameScores(animationId);qualityJob=await api.queueQualityAnalysis(animationId);onNotice("Quality analysis queued");}catch(error){onError(errorMessage(error));}}
  async function ignoreCheck(check:QualityCheck){try{await api.acknowledgeQualityCheck(check.id,true);if(animationId)await loadQuality(animationId);}catch(error){onError(errorMessage(error));}}
  async function repairCheck(check:QualityCheck){
    if(repairing||optimizing)return;
    if(check.frameIndex!==undefined)activeFrame=check.frameIndex;
    if(check.repairAction==="remove_duplicate"&&check.frameIndex!==undefined){
      removeFrame(check.frameIndex);
      if(animationId){
        saving=true;
        try{await save();onNotice(`Removed duplicate Frame ${check.frameIndex+1} and saved`);}
        catch(error){onError(errorMessage(error));}finally{saving=false;}
      }else{onNotice(`Removed duplicate Frame ${check.frameIndex+1} from the unsaved timeline`);}
      return;
    }
    if(animationId&&check.repairAction==="inspect_transparency"){
      repairing=true;qualityReport=undefined;
      try{const repaired=await api.repairAnimationTransparency(animationId);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshAfterRepair(repaired);onSelected(repaired);closeInspector();qualityOpen=true;qualityJob=await api.queueQualityAnalysis(animationId);onNotice("Repaired frame transparency and started re-analysis");}
      catch(error){onError(errorMessage(error));}finally{repairing=false;}return;
    }
    if(animationId&&["auto_align","add_padding","normalize_dimensions"].includes(check.repairAction??"")){
      repairing=true;qualityReport=undefined;
      try{const repaired=await api.repairAnimationAlignment(animationId);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshAfterRepair(repaired);onSelected(repaired);qualityOpen=true;qualityJob=await api.queueQualityAnalysis(repaired.id);onNotice("Created a preserved, aligned animation revision and started re-analysis");}
      catch(error){onError(errorMessage(error));}finally{repairing=false;}return;
    }
    if(animationId&&check.repairAction==="contract_auto_fix"){
      await applyContractRetry(false);
      return;
    }
    if(animationId&&check.repairAction==="regenerate_transition"){
      await optimizeFrames();
      return;
    }
    onNotice("Selected the affected frame. Regeneration guidance is available in the warning details.");
  }
  async function optimizeFrames(){if(!animationId||repairing||optimizing)return;optimizing=true;qualityReport=undefined;try{const result=await api.optimizeAnimationFrames(animationId,3);onAnimations(await api.listAnimations(workspaceId,worktreeId));await refreshAfterRepair(result.animation);onSelected(result.animation);qualityOpen=true;qualityJob=await api.queueQualityAnalysis(result.animation.id);onNotice(`${result.summary}. Created a preserved revision and started re-analysis`);}catch(error){onError(errorMessage(error));}finally{optimizing=false;}}
  onMount(()=>{const unlistenPromise=listen<JobEvent>("job-event",async({payload})=>{if(payload.job.kind==="quality_analysis"&&payload.job.id===qualityJob?.id){qualityJob=payload.job;if(payload.job.status==="completed"&&animationId){await loadQuality(animationId);onNotice("Animation quality report completed");}if(payload.job.status==="failed")onError(payload.job.errorMessage??"Quality analysis failed");return;}if(payload.job.kind==="motion_batch"){if(payload.job.worktreeId!==worktreeId&&payload.job.id!==motionBatchJob?.id)return;motionBatchJob=payload.job;motionBatchEntries=parseMotionBatchEntries(payload.job);if(payload.job.status==="completed")await handleMotionBatchJobFinished(payload.job);if(payload.job.status==="failed"){await handleMotionBatchJobFinished(payload.job,true);onError(payload.job.errorMessage??"Motion batch failed");}if(payload.job.status==="cancelled")onNotice("Motion batch cancelled");return;}if(payload.job.kind==="direction_set"){if(payload.job.targetId!==animationId&&payload.job.id!==directionSetJob?.id)return;directionSetJob=payload.job;if(payload.job.status==="completed")await handleDirectionSetJobFinished(payload.job);if(payload.job.status==="failed"){await handleDirectionSetJobFinished(payload.job,true);onError(payload.job.errorMessage??"Direction set failed");}if(payload.job.status==="cancelled")onNotice("Direction set cancelled");return;}if(payload.job.kind==="region_regen"){if(payload.job.targetId!==animationId&&payload.job.id!==regionRegenJob?.id)return;regionRegenJob=payload.job;if(payload.job.status==="completed"){await onAssetsRefresh?.();previewEpoch+=1;onNotice("Region updated");}if(payload.job.status==="failed")onError(payload.job.errorMessage??"Regional regen failed");if(payload.job.status==="cancelled")onNotice("Region repair cancelled");return;}if(payload.job.kind!=="contract_retry")return;if(payload.job.targetId!==animationId&&payload.job.id!==contractRetryJob?.id)return;contractRetryJob=payload.job;if(payload.job.status==="completed")await handleContractRetryJobFinished(payload.job,true);if(payload.job.status==="failed"){await handleContractRetryJobFinished(payload.job,false);onError(payload.job.errorMessage??"Autonomous contract retry failed");}if(payload.job.status==="cancelled")onNotice("Autonomous contract retry cancelled");});return()=>{unlistenPromise.then(unlisten=>unlisten());};});

  type LibraryTab = "Clips" | "Sprites" | "Templates";
  type Menu = "import" | "more" | "export";
  let menu = $state<Menu | null>(null);
  let library = $state<LibraryTab>("Clips");
  let query = $state("");
  let metadataOpen = $state(false);
  let titleInput: HTMLInputElement;
  let filmstrip: HTMLDivElement;
  let stageWidth = $state(0), stageHeight = $state(0);
  let editorWidth = $state(0);
  const compact = $derived(editorWidth < 1040);
  const inspectorOpen = $derived(qualityOpen || alignerOpen || metadataOpen);
  const matching = (value: string) => value.toLowerCase().includes(query.toLowerCase().trim());
  const visibleClips = $derived(animations.filter(clip => matching(clip.name)));
  const visibleSprites = $derived(assets.filter(asset => matching(asset.name)));
  const visibleTemplates = $derived(templates.filter(template => matching(template.name)));
  const totalSeconds = $derived(frames.reduce((sum, f) => sum + (f.durationMs ?? 1000 / (fps > 0 ? fps : 10)), 0) / 1000);
  const valid = $derived(Boolean(name.trim()) && fps >= 1 && fps <= 60);
  const scale = $derived(zoom || Math.max(.05, Math.min(12,
    (stageWidth - 48) / (currentAsset?.width || 64), (stageHeight - 48) / (currentAsset?.height || 64))));
  const tools = [
    { id: "align", label: "Align", icon: Move },
    { id: "regen", label: "Repair", icon: Paintbrush },
    { id: "character", label: "Directions", icon: Box },
    { id: "production", label: "Production", icon: Hammer }
  ] as const;

  function snapshot(label: string, rate: number, loop: boolean, value: AnimationFrame[]) {
    return JSON.stringify([label.trim(), rate, loop,
      value.map(f => [f.assetId, f.durationMs ?? null, f.offsetX ?? 0, f.offsetY ?? 0])]);
  }

  function showLibrary(tab: LibraryTab) {
    if (compact) closeInspector();
    library = tab;
    query = "";
    menu = null;
  }

  function closeInspector() {
    alignerOpen = false;
    metadataOpen = false;
    qualityOpen = false;
  }

  function toggleMenu(key: Menu) {
    menu = menu === key ? null : key;
  }

  function openTools() {
    const alreadyOpen = alignerOpen;
    closeInspector();
    if (!alreadyOpen) {
      playing = false;
      alignerOpen = true;
    }
  }

  function openQuality() {
    const alreadyOpen = qualityOpen;
    closeInspector();
    if (!alreadyOpen) {
      qualityOpen = true;
      if (!qualityReport && !qualityJob && editable) void analyze();
    }
  }

  function seek(frame: number) {
    playing = false;
    activeFrame = Math.max(0, Math.min(frame, frames.length - 1));
  }

  function changeDuration(input: HTMLInputElement) {
    const frame = frames[activeFrame];
    if (!frame) return;
    const value = input.value === "" ? undefined : Math.min(5000, Math.max(16, Math.round(input.valueAsNumber)));
    frame.durationMs = value;
    input.value = String(value ?? defaultDuration);
  }

  function keyboard(event: KeyboardEvent) {
    if (!active || event.defaultPrevented || templateDialog || applyingTemplate || stripDialog || videoWizardPath || packExportOpen) return;
    if (event.key === "Escape") {
      if (menu) menu = null;
      else closeInspector();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (!saving && valid) void save().catch(() => {});
      return;
    }
    if ((event.target as HTMLElement)?.closest("input, textarea, select, [contenteditable], dialog") ||
         event.metaKey || event.ctrlKey || event.altKey || menu || !frames.length) return;
    if (event.key === " " && !(event.target as HTMLElement)?.closest("button")) {
      event.preventDefault();
      playing = !playing;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      seek(activeFrame + (event.key === "ArrowLeft" ? -1 : 1));
    }
  }

  $effect(() => {
    const frame = activeFrame;
    const length = frames.length;
    if (!length) return;
    void tick().then(() => {
      const tile = filmstrip?.children[frame] as HTMLElement | undefined;
      if (!tile) return;
      const left = tile.offsetLeft - 12, right = tile.offsetLeft + tile.offsetWidth + 12;
      if (left < filmstrip.scrollLeft) filmstrip.scrollLeft = left;
      else if (right > filmstrip.scrollLeft + filmstrip.clientWidth) filmstrip.scrollLeft = right - filmstrip.clientWidth;
    });
  });
</script>

<svelte:window onkeydown={keyboard} onpointerdown={event=>{if(!(event.target as Element)?.closest(".menu-host"))menu=null;}} />

{#snippet importOptions()}
  <button disabled={pipelineBusy} onclick={()=>{menu=null;void importStrip();}}><Scissors size={15}/>Import strip</button>
  <button disabled={pipelineBusy} onclick={()=>{menu=null;void importVideo();}}><Film size={15}/>Import video</button>
{/snippet}

<section class="editor" bind:clientWidth={editorWidth}>
  <header class="top">
    <div class="title">
      <h1>Animations</h1>
      <button class="new" onclick={()=>chooseClip()} disabled={saving}><Plus size={15}/>New</button>
    </div>
    <label class="name" title="Rename animation">
      <Pencil size={14}/>
      <input bind:this={titleInput} bind:value={name} aria-label="Animation name" aria-invalid={!name.trim()} placeholder="Animation name"/>
    </label>
    <span class="status" aria-live="polite" class:changed={dirty} class:accepted={!dirty && reviewStatus==="accepted"}>
      {dirty?"Unsaved":reviewStatus}
    </span>
    <div class="actions">
      <div class="menu-host">
        <button aria-expanded={menu==="import"} onclick={()=>toggleMenu("import")}><Upload size={15}/>Import<ChevronDown size={13}/></button>
        {#if menu==="import"}
          <div class="menu">
            <button onclick={()=>showLibrary("Sprites")}><Images size={15}/>Project sprites</button>
            {@render importOptions()}
          </div>
        {/if}
      </div>
      <button aria-label="Frame tools" class:active={alignerOpen} aria-expanded={alignerOpen} onclick={openTools}>
        <SlidersHorizontal size={15}/>Frame tools
      </button>
      <button class:active={qualityOpen} aria-label="Quality" aria-expanded={qualityOpen} onclick={openQuality}>
        <ShieldCheck size={16}/>{repairing?"Repairing…":"Quality"}
        {#if qualityReport && editable}<strong class={productionScoreTone(qualityReport.overallScore)}>{Math.round(qualityReport.overallScore)}</strong>{/if}
      </button>
      <div class="menu-host">
        <button class="icon" aria-label="More actions" title="More actions" aria-expanded={menu==="more"} onclick={()=>toggleMenu("more")}><Ellipsis size={17}/></button>
        {#if menu==="more"}
          <div class="menu">
            <button disabled={!editable} onclick={()=>{menu=null;templateDialog=true;}}><FileKey2 size={15}/>Save template</button>
            <button disabled={!editable||alignerBusy||reviewStatus==="accepted"} onclick={()=>{menu=null;void acceptAnimation();}}><BadgeCheck size={15}/>Accept animation</button>
            {#if productionScore}
              <button onclick={()=>{menu=null;closeInspector();alignerSection="production";alignerOpen=true;}}><Gauge size={15}/>Production score <strong class={productionScoreTone(productionScore.overallScore)}>{Math.round(productionScore.overallScore)}</strong></button>
            {/if}
            {#if nativeRigLabel}
              <hr/>
              <small>{nativeRigLabel}{#if linkedWorkspaceRig} · {linkedWorkspaceRig.frameCount} poses{/if}</small>
              {#if effectiveLinkedRigId && onOpenRig}<button onclick={()=>{menu=null;onOpenRig?.(effectiveLinkedRigId!);}}><Bone size={15}/>Open rig</button>
              {:else if linkedWorkspaceRig && workspacePath}<button onclick={()=>{menu=null;void revealWorkspaceRig();}}><FolderOpen size={15}/>Show rig JSON</button>{/if}
            {/if}
            {#if !editable}<small>Save an animation with frames to use these actions.</small>{/if}
          </div>
        {/if}
      </div>
      <button class="save" class:changed={dirty} disabled={saving||!valid} title="Save animation (Ctrl/⌘ S)" onclick={()=>void save().catch(()=>{})}>
        <Save size={15}/>{saving?"Saving…":"Save"}
      </button>
      <div class="menu-host">
        <button class="primary" aria-label="Export" aria-expanded={menu==="export"} onclick={()=>toggleMenu("export")}>
          <Download size={15}/>Export<ChevronDown size={13}/>
        </button>
        {#if menu==="export"}
          <div class="menu export-menu">
            {#if !editable}<small>Save your changes and at least one frame before exporting.</small>
            {:else if exportBlocked}<button onclick={()=>{menu=null;closeInspector();alignerOpen=true;alignerSection="align";}}><ShieldCheck size={15}/>Review size issues</button>{/if}
            <label>Sheet metadata
              <select bind:value={exportFormat}>
                <option value="sprite-studio">Sprite Studio JSON</option><option value="aseprite-json">Aseprite JSON</option>
                <option value="texturepacker">TexturePacker</option><option value="godot-spriteframes">Godot SpriteFrames</option>
              </select>
            </label>
            <button disabled={!editable||exportBlocked} onclick={()=>{menu=null;void exportSheet();}}><FileImage size={15}/>PNG sheet + metadata</button>
            <button disabled={!editable||exportBlocked} onclick={()=>{menu=null;void exportGifPreview();}}><Film size={15}/>Animated GIF</button>
            <hr/>
            <button disabled={!worktreeId||pipelineBusy||!animations.length} onclick={openCharacterPackExport}><Package size={15}/>Character pack</button>
            {#if exportMetadataPreview}<button onclick={()=>{menu=null;closeInspector();metadataOpen=true;}}>View metadata</button>{/if}
          </div>
        {/if}
      </div>
    </div>
  </header>

  <div class="body" class:compact class:inspecting={inspectorOpen}>
    {#if !(compact && inspectorOpen)}
      <aside class="library">
        <nav aria-label="Animation library">
          {#each ["Clips", "Sprites", "Templates"] as tab}
            <button class:active={library===tab} aria-pressed={library===tab} onclick={()=>showLibrary(tab as LibraryTab)}>{tab}</button>
          {/each}
        </nav>
        <label class="search"><Search size={15}/><input type="search" bind:value={query} placeholder={`Find ${library.toLowerCase()}`} aria-label={`Find ${library.toLowerCase()}`}/></label>
        {#if library==="Sprites" && assets.length}<p class="hint">Click to append or drag to insert.</p>{/if}
        <div class="items" class:cards={library==="Sprites" && visibleSprites.length>0}>
          {#if library==="Clips"}
            {#each visibleClips as clip}
              {@const cover=byId.get(clip.frames[0]?.assetId)}
              <button class="entry" class:active={animationId===clip.id} disabled={saving} onclick={()=>chooseClip(clip)} title={clip.name}>
                <span class="thumb">{#if cover}<img src={previewSrc(cover.path)} alt="" loading="lazy"/>{:else}<Clapperboard size={17}/>{/if}</span>
                <span><strong>{clip.name}</strong><small>{clip.frames.length} frame{clip.frames.length===1?"":"s"} · {clip.fps} fps</small></span>
              </button>
            {:else}<p>{query?"No matching clips.":"Saved animations will appear here."}</p>{/each}
          {:else if library==="Sprites"}
            {#each visibleSprites as asset}
              <button class="asset" draggable="true" title={`Add ${asset.name}`} onclick={()=>addFrame(asset.id)}
                ondragstart={e=>e.dataTransfer?.setData("application/x-sprite-studio-asset",asset.id)}>
                <img src={previewSrc(asset.path)} loading="lazy" alt="" draggable="false"/><small>{asset.name}</small>
              </button>
            {:else}<p>{query?"No matching sprites.":"Import a strip or video, or add a sprite to the project first."}</p>{/each}
          {:else}
            {#each visibleTemplates as template}
              <button class="entry" onclick={()=>applyingTemplate=template} title={template.name}>
                <span class="thumb"><FileKey2 size={16}/></span>
                <span><strong>{template.name}</strong><small>{template.frameMode==="auto"?`${template.minFrames}–${template.maxFrames}`:template.preferredFrames} frames</small></span>
              </button>
            {:else}<p>{query?"No matching templates.":"Save a template to reuse a motion with other sprites."}</p>{/each}
            {#if editable}<button class="wide" onclick={()=>templateDialog=true}><Plus size={14}/>Save template</button>{/if}
          {/if}
        </div>
      </aside>
    {/if}
    <div class="workspace">
      <div class="stage-toolbar">
        {#if compact && inspectorOpen}<button onclick={closeInspector}><ChevronLeft size={14}/>Library</button>{/if}
        {#if currentAsset}
          <span class="asset-name" title={currentAsset.name}>{currentAsset.name}</span>
          <small>{currentAsset.width} × {currentAsset.height}</small>
        {:else}<span class="asset-name">Preview</span>{/if}
        <div class="onion-controls">
          <button class:active={onionSkin} aria-pressed={onionSkin} disabled={!frames.length} onclick={()=>onionSkin=!onionSkin}><Layers size={15}/>Onion skin</button>
          {#if onionSkin}<input aria-label="Onion skin opacity" type="range" min="0.08" max="0.55" step="0.01" bind:value={onionOpacity}/>{/if}
          <select aria-label="Preview zoom" bind:value={zoom}>
            <option value={0}>Fit</option>
            {#each [1,2,3,4,6,8,12] as factor}<option value={factor}>{factor}×</option>{/each}
          </select>
        </div>
      </div>
      <div class="preview-area" bind:clientWidth={stageWidth} bind:clientHeight={stageHeight}>
        {#if currentAsset}
          <div class="preview-stage" style={`width:${currentAsset.width*scale}px;height:${currentAsset.height*scale}px;--guide-baseline:${guideBaselineY / guideFrameHeight * 100}%`}>
            {#if alignerAlignActive && showAlignGhosts}
              {#each frames as frame, index}
                {@const asset = frameAsset(frame)}
                {#if asset && index !== activeFrame}
                  <img class="align-ghost" src={previewSrc(asset.path)} alt="" style={`transform:translate(-50%, -50%) scale(${scale}) translate(${frame.offsetX ?? 0}px, ${frame.offsetY ?? 0}px)`}/>
                {/if}
              {/each}
            {/if}
            {#if alignerAlignActive}
              <span class="guide baseline" aria-hidden="true"></span>
              <span class="guide pivot" style={`left:${guidePivotX / (guideAnchor?.frameWidth ?? currentAsset.width) * 100}%`} aria-hidden="true"></span>
            {/if}
            {#if onionSkin && previousAsset}<img class="onion previous" src={previewSrc(previousAsset.path)} alt="Previous frame onion skin" style={`transform:translate(-50%, -50%) scale(${scale}) translate(${frames[activeFrame > 0 ? activeFrame - 1 : looping ? frames.length - 1 : 0]?.offsetX ?? 0}px, ${frames[activeFrame > 0 ? activeFrame - 1 : looping ? frames.length - 1 : 0]?.offsetY ?? 0}px);opacity:${onionOpacity}`}/>{/if}
            {#if onionSkin && nextAsset}<img class="onion next" src={previewSrc(nextAsset.path)} alt="Next frame onion skin" style={`transform:translate(-50%, -50%) scale(${scale}) translate(${frames[activeFrame < frames.length - 1 ? activeFrame + 1 : looping ? 0 : activeFrame]?.offsetX ?? 0}px, ${frames[activeFrame < frames.length - 1 ? activeFrame + 1 : looping ? 0 : activeFrame]?.offsetY ?? 0}px);opacity:${onionOpacity}`}/>{/if}
            {#if !alignerRegenActive}
              <img class="current" src={previewSrc(currentAsset.path)} alt={currentAsset.name} style={`transform:translate(-50%, -50%) scale(${scale}) translate(${frames[activeFrame]?.offsetX ?? 0}px, ${frames[activeFrame]?.offsetY ?? 0}px)`}/>
            {/if}
            {#if alignerRegenActive}
              <div class="mask-overlay-wrap">
                {#if maskOverlayMode === "regen"}
                  <FrameMaskOverlay imageSrc={previewSrc(currentAsset.path)} frameWidth={currentAsset.width} frameHeight={currentAsset.height} scale={scale / Math.min(1, 220 / Math.max(currentAsset.width, currentAsset.height))} mode="regen" showToolbar={false} bind:tool={maskTool} bind:brushRadius={maskBrushRadius} bind:regions={maskRegions} bind:brushStrokes={maskBrushStrokes} bind:regionX bind:regionY bind:regionW bind:regionH />
                {:else}
                  <FrameMaskOverlay imageSrc={previewSrc(currentAsset.path)} frameWidth={currentAsset.width} frameHeight={currentAsset.height} scale={scale / Math.min(1, 220 / Math.max(currentAsset.width, currentAsset.height))} mode="erase" showToolbar={false} bind:tool={maskTool} bind:brushRadius={maskBrushRadius} bind:brushStrokes={cleanupBrushStrokes} bind:regionX bind:regionY bind:regionW bind:regionH />
                {/if}
              </div>
            {/if}

          </div>
        {:else if frames.length}
          <div class="empty">
            <FileImage size={28}/><h2>Missing sprite</h2>
            <p>Restore the original file or remove frame {activeFrame + 1} and add a replacement.</p>
          </div>
        {:else}
          <div class="empty">
            <span><Clapperboard size={29}/></span>
            <h2>Build your first frame</h2>
            <p>{assets.length?"Choose sprites in playback order or import a sequence.":"Start with a strip, a video or a new character."}</p>
            <div>
              {#if assets.length}
                <button class="primary" onclick={()=>showLibrary("Sprites")}><Images size={15}/>Choose sprites</button>
              {:else if onOpenTurntable}
                <button class="primary" onclick={onOpenTurntable}><Box size={15}/>Open Turntable</button>
              {/if}
              {@render importOptions()}
            </div>
          </div>
        {/if}
      </div>
      <div class="playback">
        <button class="icon" aria-label="First frame" title="First frame" disabled={!frames.length} onclick={()=>seek(0)}><SkipBack size={16}/></button>
        <button class="icon" aria-label="Previous frame" title="Previous frame (←)" disabled={!activeFrame} onclick={()=>seek(activeFrame-1)}><ChevronLeft size={17}/></button>
        <button class="play icon" onclick={()=>playing=!playing} disabled={!frames.length} aria-label={playing?"Pause animation":"Play animation"} title={playing?"Pause animation":"Play animation"}>
          {#if playing}<Pause size={16} fill="currentColor"/>{:else}<Play size={16} fill="currentColor"/>{/if}
        </button>
        <button class="icon" aria-label="Next frame" title="Next frame (→)" disabled={activeFrame>=frames.length-1} onclick={()=>seek(activeFrame+1)}><SkipForward size={16}/></button>
        <span>{frames.length?activeFrame+1:0} / {frames.length}</span>
        <input type="range" aria-label="Scrub frames" min="0" max={Math.max(1,frames.length-1)} value={activeFrame} disabled={frames.length<2} oninput={e=>seek(+e.currentTarget.value)}/>
        <button class:active={looping} aria-pressed={looping} onclick={()=>looping=!looping}><Repeat2 size={15}/>Loop</button>
        <label><input aria-label="Frames per second" aria-invalid={!(fps>=1 && fps<=60)} type="number" min="1" max="60" step="any" bind:value={fps}/>fps</label>
      </div>
    </div>
    {#if inspectorOpen}
      <aside class="inspector">
        {#if metadataOpen}
          <header><h2>Export metadata</h2><button class="icon" onclick={closeInspector} aria-label="Close metadata"><X size={16}/></button></header>
          <pre>{exportMetadataPreview}</pre>
        {:else if !editable}
          <header><h2>{qualityOpen?"Quality":"Frame tools"}</h2><button class="icon" onclick={closeInspector} aria-label="Close panel"><X size={16}/></button></header>
          <div class="guard">
            <p>{!frames.length?"Add at least one frame to get started.":!valid?"Enter a name and set the frame rate to 1–60 fps.":"Save this animation to work with the latest frames."}</p>
            {#if !frames.length}<button onclick={()=>showLibrary("Sprites")}><Plus size={15}/>Add frame</button>
            {:else}<button disabled={!valid||saving} onclick={()=>void save().catch(()=>{})}><Save size={15}/>Save changes</button>{/if}
          </div>
        {:else if qualityOpen}
          <QualityPanel report={qualityReport} job={qualityJob} contractReport={sizeContract} productionScore={productionScore} frameScoreReport={frameScoreReport} {contractRetryActive} {canOptimize} {optimizing} {repairing} onAnalyze={analyze} onOptimize={optimizeFrames} onFrame={seek} onIgnore={ignoreCheck} onRepair={repairCheck} onContractAutoFix={()=>applyContractRetry(false)} onQueueAutonomousRetry={queueAutonomousContractRetry} onClose={closeInspector}/>
        {:else}
          <header><h2>Frame tools</h2><button class="icon" onclick={closeInspector} aria-label="Close frame tools"><X size={16}/></button></header>
          <nav class="aligner-tabs" aria-label="Frame tool sections">
            {#each tools as tool}
              {@const Icon=tool.icon}
              <button class:active={alignerSection===tool.id} onclick={()=>{alignerSection=tool.id;playing=false;}}><Icon size={14}/>{tool.label}</button>
            {/each}
          </nav>
          {#key alignerSection}
            <div class="aligner-panel">
              {#if alignerSection==="production" && productionScore}
                <details>
                  <summary>Production score <strong class={productionScoreTone(productionScore.overallScore)}>{Math.round(productionScore.overallScore)}/100</strong></summary>
                  <dl>
                    <div><dt>Size contract</dt><dd>{Math.round(productionScore.sizeContractScore)}</dd></div>
                    <div><dt>Character contract</dt><dd>{Math.round(productionScore.characterContractScore)}</dd></div>
                    <div><dt>Average quality</dt><dd>{Math.round(productionScore.qualityScore)}</dd></div>
                    <div><dt>Animations</dt><dd>{productionScore.animationCount}</dd></div>
                    <div><dt>With quality report</dt><dd>{productionScore.animationsWithQuality}</dd></div>
                  </dl>
                  <button class="wide" disabled={!worktreeId||pipelineBusy} onclick={openCharacterPackExport}><Package size={14}/>Export character pack</button>
                </details>
              {/if}
        {#if alignerSection === "align"}
          <p class="muted">Nudge the selected frame one pixel at a time. Offsets leave the original PNG intact.</p>
          <label class="check"><input type="checkbox" bind:checked={showAlignGhosts}/> Overlay all frames</label>
          <label class="check"><input type="checkbox" bind:checked={nudgeAllFrames}/> Move all frames together</label>
          <div class="offset">Frame {activeFrame+1} <b>X {frames[activeFrame]?.offsetX ?? 0} · Y {frames[activeFrame]?.offsetY ?? 0}</b></div>
          <div class="nudge-grid">
            <button disabled={alignerBusy} onclick={()=>nudgeFrame(0,-1,nudgeAllFrames)} aria-label="Nudge up"><ArrowUp size={16}/></button>
            <button disabled={alignerBusy} onclick={()=>nudgeFrame(-1,0,nudgeAllFrames)} aria-label="Nudge left"><ArrowLeft size={16}/></button>
            <button disabled={alignerBusy} onclick={()=>nudgeFrame(1,0,nudgeAllFrames)} aria-label="Nudge right"><ArrowRight size={16}/></button>
            <button disabled={alignerBusy} onclick={()=>nudgeFrame(0,1,nudgeAllFrames)} aria-label="Nudge down"><ArrowDown size={16}/></button>
          </div>
          <button class="wide" disabled={alignerBusy} onclick={applyActiveOffsetToAll}>Copy offset to all frames</button>
          <button class="wide" disabled={alignerBusy} onclick={resetActiveFrame}>Reset this frame</button>
          <button class="wide" disabled={alignerBusy} onclick={resetAlignment}><RotateCcw size={12}/> Reset all offsets</button>
          {#if sizeContract}<div class="contract"><strong>Size contract</strong>{#if sizeContract.passed}<p class="good">Passed</p>{:else}<ul>{#each sizeContract.violations as violation}<li class:block={violation.blocking}>{violation.message}</li>{/each}</ul>{/if}</div>{/if}
        {:else if alignerSection === "character"}
          <div class="direction-set">
            <strong>Direction set</strong>
            {#if !worktreeId || !guideAnchor}<p class="muted">Choose a character worktree and promote a sprite to anchor before creating more views.</p>{/if}
            <label>Set<select bind:value={directionSet}><option value="4">4-way</option><option value="8">8-way</option></select></label>
            <div class="facing-grid">{#each directionFacings as facing}<span class:filled={facingIsFilled(facing)} class:current={currentAnimationFacing===facing} class:issue={facingHasContractIssue(facing)} class:pending={facingBadge(facing)==="pending"} class:mirrored={facingBadge(facing)==="mirrored"} class:ai={facingBadge(facing)==="ai"} title={facingMetaFor(facing)?.mirroredFrom?`Mirrored from ${facingMetaFor(facing)?.mirroredFrom}`:facingBadge(facing)}>{facing.toUpperCase()}{#if facingBadge(facing)==="pending"}<small>?</small>{:else if facingBadge(facing)==="mirrored"}<small>M</small>{:else if facingBadge(facing)==="ai"}<small>AI</small>{/if}</span>{/each}</div>
            {#if directionSetNeedsConversation}<p class="warn">Start a chat to generate the missing views ({estimatePendingFacings().join(", ")}).</p>{/if}
            <button class="wide" disabled={!animationId||!guideAnchor||directionSetBusy} onclick={mirrorEastFromWest}>Mirror E from W</button>
            <button class="wide" disabled={!animationId||!worktreeId||!guideAnchor||directionSetBusy||directionSetActive} onclick={queueDirectionSetJob}>{directionSetActive?"Direction set running…":"Queue direction set"}</button>
            {#if directionSetActive&&directionSetJob}<article class="contract-job"><div><strong>{directionSetJob.stage}</strong><span>{Math.round(directionSetJob.progress*100)}%</span></div><i><b style={`width:${directionSetJob.progress*100}%`}></b></i></article>{/if}
            <MotionBatchPanel presets={motionPresets} selectedIds={selectedMotionIds} missingIds={missingMotionIds} activeCategory={motionBatchCategory} search={motionBatchSearch} onlyMissing={motionOnlyMissing} busy={motionBatchBusy} active={motionBatchActive} needsConversation={motionBatchNeedsConversation} job={motionBatchJob} entries={motionBatchEntries} disabled={!worktreeId || !guideAnchor?.slug} onToggle={toggleMotionPreset} onSelectAllMissing={selectAllMissingMotions} onCategory={(value)=>motionBatchCategory=value} onSearch={(value)=>motionBatchSearch=value} onOnlyMissing={(value)=>motionOnlyMissing=value} onQueue={queueMotionBatchJob} />
            <button class="wide" disabled={!worktreeId||!guideAnchor||directionSetBusy} onclick={refreshCharacterContract}>Check character contract</button>
            {#if characterContract}<p class={characterContract.passed?"good":"warn"}>{characterContract.passed?"Worktree contract passed":`${characterContract.crossFacingViolations?.length ?? 0} cross-facing issue(s)`}</p>{/if}
          </div>
        {:else if alignerSection === "production"}
          <div class="production-tools">
            <strong>Production</strong>
            <label class="check"><input type="checkbox" bind:checked={hardenCleanAlpha}/> Clean alpha</label>
            <label class="check"><input type="checkbox" bind:checked={hardenNormalize}/> Normalize</label>
            <label class="check"><input type="checkbox" bind:checked={hardenSnapGrid}/> Snap grid</label>
            <label class="grid-size">Grid<select bind:value={hardenGridSize}><option value={1}>1px</option><option value={2}>2px</option><option value={4}>4px</option></select></label>
            <label class="check"><input type="checkbox" bind:checked={hardenQuantizePalette}/> Use a shared palette</label>
            <label class="grid-size">Palette<select bind:value={hardenPaletteColorCount}><option value={8}>8</option><option value={16}>16</option><option value={32}>32</option></select></label>
            <label class="check"><input type="checkbox" bind:checked={hardenQueueRetry}/> Auto contract retry</label>
            <button class="wide primary-production" disabled={!animationId||!frames.length||pipelineBusy} onclick={runHarden}><Hammer size={12}/>{pipelineBusy?"Applying…":"Apply selected fixes"}</button>
            <button class="wide" disabled={!worktreeId||paletteBusy||pipelineBusy} onclick={runSharedPalette}>Apply palette to worktree ({hardenPaletteColorCount})</button>
            <button class="wide" disabled={!animationId||!frames.length||pipelineBusy} onclick={runCleanAlpha}><Eraser size={12}/> Clean alpha only</button>
            <button class="wide" disabled={!animationId||!frames.length||pipelineBusy} onclick={runSnapGrid}><Grid3x3 size={12}/> Snap offsets</button>
            {#if lastHardenReport}<p class="muted tiny">Steps: {lastHardenReport.steps.join(" → ")}</p>{/if}
          </div>
          <div class="pipeline-tools">
            <strong>Repair & import</strong>
            <button class="wide" disabled={!animationId||pipelineBusy} onclick={normalizeFrames}><Layers size={12}/> Normalize to anchor</button>
            <button class="wide" disabled={pipelineBusy} onclick={importStrip}><Scissors size={12}/> Import strip</button>
            <button class="wide" disabled={pipelineBusy} onclick={importVideo}><Film size={12}/> Import video</button>
            <button class="wide" disabled={!animationId||pipelineBusy} onclick={()=>applyContractRetry(false)}><RefreshCw size={12}/> Fix contract</button>
            <button class="wide" disabled={!animationId||!conversationId||pipelineBusy||contractRetryActive} onclick={queueAutonomousContractRetry}><Sparkles size={12}/>{contractRetryActive?"Auto-fix running…":"Auto-fix contract"}</button>
            {#if contractRetryActive&&contractRetryJob}<article class="contract-job"><div><strong>{contractRetryJob.stage}</strong><span>{Math.round(contractRetryJob.progress*100)}%</span></div><i><b style={`width:${contractRetryJob.progress*100}%`}></b></i><button class="cancel-job" disabled={pipelineBusy} onclick={cancelContractRetryJob}><X size={10}/>Cancel</button></article>{/if}
            <button class="wide" disabled={!animationId||pipelineBusy} onclick={finalizeRegeneratedStrip}>Finalize AI strip</button>
            <p class="muted tiny">Fix contract normalizes and aligns frames. Auto-fix can also regenerate frames in chat and recheck them.</p>
          </div>
        {:else}
          <div class="region-regen">
            <strong>Repair a region</strong>
            <p class="muted tiny">Paint the area to edit on frame {activeFrame + 1}.</p>
            <div class="mask-mode"><button class:active={maskOverlayMode==="regen"} onclick={()=>{maskOverlayMode="regen"; maskTool="rect";}}>AI repair</button><button class:active={maskOverlayMode==="erase"} onclick={()=>{maskOverlayMode="erase"; maskTool="erase";}}>Erase</button></div>
            <div class="mask-tools">
              <button class:active={maskTool==="rect"} onclick={()=>maskTool="rect"} disabled={maskOverlayMode==="erase"}>Rect</button>
              <button class:active={maskTool==="brush"||maskTool==="erase"} onclick={()=>maskTool=maskOverlayMode==="erase"?"erase":"brush"}>Brush</button>
              <label>Radius<input type="number" min="1" max="64" bind:value={maskBrushRadius}/></label>
              <button onclick={clearMaskOverlay}>Clear</button>
            </div>
            {#if maskOverlayMode==="regen"}<div class="region-grid"><label>X<input type="number" min="0" bind:value={regionX}/></label><label>Y<input type="number" min="0" bind:value={regionY}/></label><label>W<input type="number" min="1" bind:value={regionW}/></label><label>H<input type="number" min="1" bind:value={regionH}/></label></div>{/if}
            {#if maskOverlayMode==="erase"&&currentAsset}<FrameCleanupToolbar assetId={currentAsset.id} strokes={cleanupBrushStrokes} versions={currentAssetVersions} busy={pipelineBusy} onApplied={async()=>{cleanupBrushStrokes=[];await onAssetsRefresh?.();previewEpoch+=1;await refreshCurrentAssetVersions();}} onError={onError} onNotice={onNotice}/>{/if}
            {#if maskOverlayMode==="regen"}{#if !conversationId}<p class="muted">Open a chat to enable AI repairs.</p>{/if}<label class="region-prompt">Optional prompt<textarea rows="2" bind:value={regionPrompt} placeholder="Repair the left claw"></textarea></label>
            <button class="wide" disabled={!animationId||!conversationId||!currentAsset||regionRegenBusy||maskOverlayMode!=="regen"} onclick={queueRegionRegen}><Paintbrush size={12}/>{regionRegenBusy?"Regenerating…":"Regenerate region"}</button>{/if}
            {#if regionRegenJob&&animationId&&regionRegenJob.targetId===animationId&&["queued","running","analyzing"].includes(regionRegenJob.status)}<article class="contract-job"><div><strong>{regionRegenJob.stage}</strong><span>{Math.round(regionRegenJob.progress*100)}%</span></div><i><b style={`width:${regionRegenJob.progress*100}%`}></b></i></article>{/if}
          </div>
        {/if}

            </div>
          {/key}
        {/if}
      </aside>
    {/if}
  </div>

  <div class="timeline" role="region" aria-label="Animation timeline" ondragover={event=>event.preventDefault()} ondrop={event=>drop(event)}>
    <div class="timeline-head">
      <h2>Timeline</h2>
      <small>{frames.length} frame{frames.length===1?"":"s"} · {totalSeconds.toFixed(2)} s</small>
      <div class="edit-actions">
        <label>Duration<input type="number" min="16" max="5000" aria-label="Frame duration" disabled={!frames.length} onfocus={()=>playing=false}
          value={frames[activeFrame]?.durationMs ?? defaultDuration} onchange={event=>changeDuration(event.currentTarget)}/>ms</label>
        <button class="icon" aria-label="Reset duration" title="Use default duration" disabled={!frames[activeFrame]?.durationMs} onclick={()=>frames[activeFrame].durationMs=undefined}><RotateCcw size={14}/></button>
        <i></i>
        <button class="icon" aria-label="Move frame left" title="Move frame left" disabled={!activeFrame} onclick={()=>move(activeFrame,activeFrame-1)}><ArrowLeft size={15}/></button>
        <button class="icon" aria-label="Move frame right" title="Move frame right" disabled={activeFrame>=frames.length-1} onclick={()=>move(activeFrame,activeFrame+1)}><ArrowRight size={15}/></button>
        <button class="icon" aria-label="Duplicate frame" title="Duplicate frame" disabled={!frames.length} onclick={()=>duplicate(activeFrame)}><Copy size={15}/></button>
        <button class="icon remove" aria-label="Remove frame" title="Remove frame" disabled={!frames.length} onclick={()=>removeFrame(activeFrame)}><Trash2 size={15}/></button>
        <button class="add" onclick={()=>showLibrary("Sprites")}><Plus size={15}/>Add frame</button>
      </div>
    </div>
    <div class="frames" bind:this={filmstrip}>
      {#each frames as frame,index}
        {@const asset=frameAsset(frame)}
        {@const severity=editable && frameSeverity(index)}
        <button class="frame" class:active={index===activeFrame} aria-current={index===activeFrame?"true":undefined} onclick={()=>seek(index)} draggable="true"
          title={`Frame ${index+1} · ${asset?.name || "Missing"} · Drag to reorder`}
          ondragstart={e=>{draggedIndex=index;e.dataTransfer?.setData("text/plain",String(index));}} ondragend={()=>draggedIndex=undefined}
          ondragover={event=>event.preventDefault()} ondrop={event=>{event.stopPropagation();drop(event,index);}}>
          <span class="number">{String(index+1).padStart(2,"0")}</span>
          {#if severity}<span class={`dot ${severity}`}></span>{/if}
          {#if asset}<img src={previewSrc(asset.path)} alt={asset.name} draggable="false"/>{:else}<span class="missing">!</span>{/if}
          <small>{frame.durationMs ?? defaultDuration} ms</small>
        </button>
      {:else}
        <button class="drop-target" onclick={()=>showLibrary("Sprites")}><ArrowDownToLine size={18}/>Drag sprites here or select them from the library</button>
      {/each}
    </div>
  </div>
</section>
{#if templateDialog}<TemplateDialog animationName={name} frameCount={frames.length} busy={templateBusy} onCreate={createTemplate} onClose={()=>templateDialog=false}/>{/if}
{#if applyingTemplate}<TemplateApplyDialog template={applyingTemplate} {assets} busy={templateBusy} onApply={prepareTemplate} onClose={()=>applyingTemplate=undefined}/>{/if}
{#if stripDialog}<ContractRetryDialog title={stripDialogMode==="finalize"?"Finalize regenerated strip":"Import sprite strip"} subtitle={stripDialogMode==="finalize"?"Confirm frame count for contract retry import.":"Split the strip into workspace frames."} score={stripScore} defaultFrameCount={stripScore?.suggestedFrameCount ?? (frames.length || 4)} busy={pipelineBusy} onClose={()=>{stripDialog=false;stripSourcePath="";}} onConfirm={(frameCount, layout)=>stripDialogMode==="finalize"?confirmFinalizeStrip(frameCount, layout):confirmStripImport(frameCount, layout)}/>{/if}
{#if videoWizardPath}<VideoImportWizard {workspaceId} videoPath={videoWizardPath} busy={pipelineBusy} onClose={()=>videoWizardPath=undefined} onError={onError} onComplete={completeVideoImport}/>{/if}
{#if packExportOpen}<CharacterPackExportDialog busy={pipelineBusy} onClose={()=>packExportOpen=false} onExport={exportCharacterPack}/>{/if}

<style>
  .editor {
    --library: 216px;
    --inspect: 304px;
    --pattern: repeating-conic-gradient(var(--checker) 0 25%,var(--preview) 0 50%);
    display:grid;
    grid-template: 60px minmax(0,1fr) 170px / minmax(0,1fr);
    width:100%;
    height:100%;
    min-width:0;
    min-height:0;
    background:var(--bg);
    color:var(--text);
    font-size:12px;
    line-height:1.4;
    container-type:inline-size;
  }
  h1,h2,p,pre,ul { margin:0 }
  h1 { font-size:16px }
  h2 { font-size:14px }
  p,.muted,small { color:var(--muted) }
  small,.tiny { font-size:11px }
  button,input,select,textarea {
    min-width:0;
    min-height:32px;
    padding:6px 9px;
    border:1px solid var(--border);
    border-radius:7px;
    background:var(--surface);
    color:var(--text);
    font-size:12px;
  }
  input,select,textarea { background:var(--bg) }
  button,select,summary { cursor:pointer }
  input[type="range"],input[type="checkbox"] {
    padding:0;
    min-height:16px;
    margin:0;
    accent-color:var(--accent);
    cursor:pointer;
  }
  button {
    display:inline-flex;
    align-items:center;
    justify-content:center;
    gap:6px;
    white-space:nowrap;
    font-weight:550;
  }
  .editor :global(svg) { flex-shrink:0 }
  button:hover:enabled { background:var(--surface-hover); border-color:var(--border-strong) }
  button:disabled,input:disabled { cursor:default; opacity:.45 }
  button.active,button[aria-expanded="true"]:not(.primary) {
    background:var(--accent-dim);
    border-color:color-mix(in srgb, var(--accent) 42%,transparent);
    color:var(--accent);
  }
  button.icon { width:32px; padding:0 }
  button.save { border-color:var(--border-strong); padding-inline:13px }
  button.primary,button.primary-production,button.play {
    color:var(--bg);
    background:var(--accent);
    border-color:transparent;
    font-weight:650;
  }
  button.primary:hover:enabled,button.primary-production:hover:enabled,button.play:hover:enabled {
    background:color-mix(in srgb, var(--accent) 80%, var(--text));
  }
  .good { color:var(--accent) }
  .warning,.warn { color:#e8a75b }
  .error,.block,.missing,.remove:hover:enabled { color:#fb8080 }

  /* The clip name flexes so the file actions always stay available. */
  .top,.title,.name,.actions,.menu button,.search,.stage-toolbar,.onion-controls,
  .playback,.playback label,.inspector header,.timeline-head,.edit-actions,.edit-actions label {
    display:flex;
    align-items:center;
    gap:8px;
  }
  .top,.library,.inspector,.timeline { background:var(--sidebar) }
  .top { border-bottom:1px solid var(--border); padding-right:16px; gap:14px }
  .title {
    width:var(--library);
    height:100%;
    flex-shrink:0;
    padding:0 12px 0 16px;
    justify-content:space-between;
    border-right:1px solid var(--border);
  }
  .new,.add { color:var(--accent) }
  .name { min-width:0; color:var(--muted); flex:1; gap:3px }
  .name input {
    width:100%;
    font-size:14px;
    font-weight:600;
    padding-inline:5px;
    text-overflow:ellipsis;
    background:transparent;
    border-color:transparent;
  }
  .name input:hover,.name:focus-within input { border-color:var(--border); background:var(--bg) }
  .status { text-transform:capitalize; font-size:11px; color:var(--muted) }
  .status.changed { color:#e8a75b }
  .status.accepted { color:var(--accent) }
  .name input[aria-invalid="true"],input[aria-invalid="true"] { border-color:#e57c60 }
  button.save.changed { border-color:var(--accent); color:var(--accent) }
  .actions { flex:none; gap:6px }
  .menu-host { position:relative }
  .menu {
    position:absolute;
    top:calc(100% + 8px);
    right:0;
    z-index:10;
    width:220px;
    padding:6px;
    background:var(--surface);
    border:1px solid var(--border-strong);
    box-shadow:0 10px 30px #0005;
    border-radius:10px;
  }
  .menu button {
    justify-content:flex-start;
    width:100%;
    background:none;
    border-color:transparent;
  }
  .menu hr { border:0; border-bottom:1px solid var(--border); margin:5px 4px }
  .menu small,.menu label { display:block; padding:7px; overflow-wrap:anywhere }
  .menu select { display:block; width:100%; margin-top:6px }

  .body {
    display:grid;
    grid-template-columns:var(--library) minmax(0,1fr);
    min-height:0;
  }
  .body.inspecting { grid-template-columns:var(--library) minmax(0,1fr) var(--inspect) }
  .body.compact.inspecting { grid-template-columns:minmax(0,1fr) var(--inspect) }
  .library,.inspector,.workspace { min-width:0; min-height:0 }
  .library {
    display:flex;
    flex-direction:column;
    gap:10px;
    padding:12px 0 0;
    border-right:1px solid var(--border);
  }
  .library nav { display:flex; gap:2px; padding-inline:9px }
  .library nav button {
    flex:1 auto;
    padding:5px;
    letter-spacing:-.02em;
  }
  .library nav button:not(.active) { background:none; border-color:transparent; color:var(--muted) }
  .library nav button:hover { color:var(--text) }
  .search {
    background:var(--bg);
    border:1px solid var(--border);
    border-radius:7px;
    margin-inline:11px;
    padding-inline:9px;
    color:var(--faint);
  }
  .search input { width:100%; padding:0; border:none; background:transparent }
  .items { overflow:auto; padding:0 8px 12px; display:flex; flex-direction:column; gap:4px }
  .items p,.hint { padding:3px 7px }
  .hint { padding-inline:12px; font-size:11px }
  .entry,.asset {
    flex:none;
    background:transparent;
    border-color:transparent;
    gap:10px;
    text-align:left;
    justify-content:flex-start;
    padding:6px;
  }
  .thumb {
    display:grid;
    place-items:center;
    flex:none;
    width:40px;
    height:40px;
    background:var(--pattern) 0 0 / 14px 14px;
    border-radius:5px;
    color:var(--muted);
  }
  .thumb img,.asset img,.frame img { width:100%; height:100%; object-fit:contain; image-rendering:pixelated; min-width:0; min-height:0 }
  .entry span:last-child { min-width:0 }
  .entry strong,.entry small,.asset small,.asset-name {
    display:block;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
  }
  .entry small,.asset small { font-weight:400; margin-top:2px }
  .cards { display:grid; grid-auto-rows:90px; grid-template-columns:repeat(2,minmax(0,1fr)); align-content:start }
  .asset { display:block; text-align:center; border-color:var(--border); background:var(--bg); cursor:grab }
  .asset img { height:56px; display:block }

  .workspace {
    display:grid;
    grid-template:46px minmax(0,1fr) 52px / minmax(0,1fr);
  }
  .stage-toolbar,.playback { padding:0 14px; background:var(--sidebar) }
  .stage-toolbar { border-bottom:1px solid var(--border) }
  .stage-toolbar small { white-space:nowrap }
  .asset-name { font-weight:600 }
  .onion-controls { margin-left:auto; flex:none }
  .onion-controls input { width:68px }
  .onion-controls select { width:64px }
  .preview-area {
    display:flex;
    overflow:auto;
    min-height:0;
    min-width:0;
    background:radial-gradient(circle, var(--border) .7px, transparent .8px) 50% 50% / 16px 16px,var(--preview);
    isolation:isolate;
  }
  .preview-stage {
    flex:none;
    position:relative;
    margin:auto;
    background:var(--pattern) 0 0 / 28px 28px;
    box-shadow:0 0 0 1px var(--border-strong),0 8px 32px #0002;
    overflow:hidden;
  }
  .preview-stage > img {
    position:absolute;
    left:50%;
    top:50%;
    pointer-events:none;
    user-select:none;
    image-rendering:pixelated;
  }
  .align-ghost { opacity:.13 }
  .previous { filter:hue-rotate(-65deg) }
  .next { filter:hue-rotate(95deg) }
  .mask-overlay-wrap { position:absolute; inset:0 }
  .mask-overlay-wrap :global(.stage) { border:0; border-radius:0 }
  .guide { position:absolute; z-index:2; pointer-events:none }
  .baseline { top:var(--guide-baseline); width:100%; border-top:1px dashed var(--accent) }
  .pivot { height:100%; border-left:1px dashed #6ca9fa }
  .empty { margin:auto; padding:18px; text-align:center }
  .empty > span { display:inline-flex; color:var(--accent); background:var(--accent-dim); padding:12px; border-radius:14px }
  .empty h2 { font-size:18px; margin:12px 0 6px }
  .empty div { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; margin-top:18px }
  .playback { gap:5px; border-top:1px solid var(--border) }
  .playback .icon:not(.play) { background:none; border-color:transparent }
  .playback .icon:not(.play):hover:enabled { background:var(--surface-hover) }
  .playback span { font-variant-numeric:tabular-nums; text-align:center; width:58px; white-space:nowrap }
  .playback input[type="range"] { flex:1; margin:0 10px }
  .playback input[type="number"] { width:54px }
  .playback label { margin-left:4px; color:var(--muted) }

  /* The secondary tools share a single scrolling inspector. */
  .inspector { border-left:1px solid var(--border); display:flex; flex-direction:column }
  .inspector header { flex:none; height:46px; padding:0 12px; border-bottom:1px solid var(--border); justify-content:space-between }
  .inspector pre { padding:12px; white-space:pre-wrap; overflow-wrap:anywhere; overflow:auto }
  .guard { padding:14px }
  .guard p { margin-bottom:12px }
  .inspector :global(.quality-panel) { width:100%; min-width:0; border:0; height:100%; overflow:auto }
  .inspector :global(.quality-panel > *) { flex-shrink:0 }
  .inspector :global(.quality-panel .checks) { flex:none; overflow:visible }
  .inspector :global(.quality-panel :is(small,p,button,span,strong:not(.score strong))) { font-size:11px }
  .aligner-tabs { flex:none; display:grid; grid-template-columns:1fr 1fr; gap:5px; padding:12px; border-bottom:1px solid var(--border) }
  .aligner-panel { overflow:auto; padding:12px }
  .aligner-panel,.production-tools,.pipeline-tools,.direction-set,.region-regen {
    display:flex;
    flex-direction:column;
    gap:10px;
  }
  .aligner-panel > * { flex-shrink:0 }
  .pipeline-tools,.contract { border-top:1px solid var(--border); padding-top:12px }
  .check,.offset,.grid-size,.direction-set label,.contract-job div,dl div { display:flex; align-items:center; gap:8px }
  .offset,.grid-size,.direction-set label,.contract-job div,dl div { justify-content:space-between }
  .grid-size select,.direction-set select { width:94px }
  .offset { margin-top:7px }
  .nudge-grid { display:grid; grid-template-columns:repeat(3,42px); gap:4px; justify-content:center }
  .nudge-grid button:first-child { grid-column:2 }
  .nudge-grid button:nth-child(2) { grid-column:1 }
  .nudge-grid button:nth-child(3) { grid-column:3 }
  .nudge-grid button:last-child { grid-column:2 }
  .wide { width:100% }
  .contract ul { padding-left:15px }
  .contract-job { padding:10px; background:var(--surface); border-radius:7px }
  .contract-job i,.contract-job b { display:block; height:4px; border-radius:3px; background:var(--border) }
  .contract-job i { margin-top:6px }
  .contract-job b { background:var(--accent) }
  .cancel-job { margin-top:10px }
  .facing-grid,.region-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:5px }
  .facing-grid span { border:1px solid var(--border); border-radius:5px; background:var(--bg); padding:7px 3px; color:var(--muted); text-align:center }
  .facing-grid small { margin-left:4px }
  .facing-grid .filled { background:var(--accent-dim); color:var(--accent) }
  .facing-grid .current { border-color:var(--accent) }
  .facing-grid .pending,.facing-grid .issue { color:#e8a75b }
  .facing-grid .mirrored,.facing-grid .ai { color:#89b9fc }
  .mask-mode,.mask-tools,.mask-tools label { display:flex; gap:5px; align-items:center }
  .mask-mode button { flex:1 }
  .mask-tools button { padding-inline:6px }
  .mask-tools input,.region-grid input { width:100%; padding-inline:5px }
  .region-prompt textarea { width:100%; resize:vertical }
  details { padding:10px; background:var(--bg); border-radius:7px }
  summary strong { float:right }
  dl div { padding-block:2px }

  .timeline {
    display:grid;
    grid-template:50px minmax(0,1fr) / minmax(0,1fr);
    border-top:1px solid var(--border);
  }
  .timeline-head { padding:0 16px; gap:12px }
  .edit-actions { margin-left:auto; gap:5px }
  .edit-actions label { color:var(--muted) }
  .edit-actions input { width:70px }
  .edit-actions i { height:18px; width:1px; background:var(--border); margin-inline:6px }
  .edit-actions .add { margin-left:5px }
  .frames { position:relative; display:flex; gap:7px; overflow-x:auto; padding:4px 16px 12px }
  .frame {
    position:relative;
    display:grid;
    grid-template:minmax(0,1fr) 22px / minmax(0,1fr);
    flex:0 0 82px;
    height:100%;
    gap:0;
    padding:0;
    border-radius:8px;
    overflow:hidden;
    background:var(--preview);
    cursor:grab;
  }
  .frame:active,.asset:active { cursor:grabbing }
  .frame.active { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent) }
  .frame img { padding:4px }
  .frame small { background:var(--surface); line-height:22px; font-weight:400 }
  .frame.active small { color:var(--bg); background:var(--accent); font-weight:600 }
  .number { position:absolute; top:3px; left:4px; font-size:10px; color:var(--muted); background:var(--sidebar); padding:1px 4px; border-radius:4px }
  .dot { position:absolute; width:7px; height:7px; border-radius:50%; right:6px; top:7px; background:currentColor }
  .drop-target { width:100%; border:1px dashed var(--border-strong); background:var(--bg); color:var(--muted) }
  @media (max-height:760px) {
    .editor { grid-template-rows:56px minmax(0,1fr) 148px }
    .timeline { grid-template-rows:46px minmax(0,1fr) }
    .frame { flex-basis:75px }
  }
  @media (max-width:1150px) {
    .editor { --library:198px }
  }
  @container (max-width:1040px) {
    .status:not(.changed) { display:none }
    .top { padding-right:12px; gap:9px }
    .actions { gap:4px }
    .actions button:not(.icon) { padding-inline:7px }
    .title { padding-inline:12px }
  }
</style>
