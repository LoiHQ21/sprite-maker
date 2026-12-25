<script module lang="ts">
  const drafts = new Map<string, { current: string; alternate: string }>();
</script>

<script lang="ts">
  import { open, save } from "@tauri-apps/plugin-dialog";
  import { untrack } from "svelte";
  import { ArrowUp, ArrowUpRight, Blocks, ChevronDown, Clapperboard, Crosshair, ImagePlus, Layers, Paperclip, Plus, Settings, SlidersHorizontal, Square, Terminal, TriangleAlert, Check, X, WandSparkles, UserRound, Zap, Boxes, Undo2, Sparkles, Bone, Box, Scan } from "lucide-svelte";
  import { isAnimateWithoutResolvableMaster } from "$lib/rig-animation-orchestrator";
  import { api, assetUrl } from "$lib/api";
  import SpriteArtifactCard from "$lib/components/SpriteArtifactCard.svelte";
  import PackArtifactCard from "$lib/components/PackArtifactCard.svelte";
  import { contentWithoutSpriteOutputLinks, generationOutcomeOf, inferMessageGeneration, inferMessagePack, reportsGenerationFailure, reportsGenerationWarning } from "$lib/message-generations";
  import ChatSettingsMenu from "$lib/components/ChatSettingsMenu.svelte";
  import MarkdownMessage from "$lib/components/MarkdownMessage.svelte";
  import ProviderLogo from "$lib/components/ProviderLogo.svelte";
  import { SLASH_COMMANDS, slashCommand } from "$lib/generation-profiles";
  import { stylePreset, type ConversationStyleId, type StylePresetId } from "$lib/style-presets";
  import type { CustomArtStyle, CustomSkill } from "$lib/library-types";
  import { errorMessage, studioErrorCode, type Animation, type AnimationPolishMode, type Asset, type AssetPack, type ChatGenerationProfile, type Conversation, type Message, type ProviderStatus, type ReferenceImage, type SpriteGenerationMetadata, type SpriteSlashCommand } from "$lib/types";
  import { projectNameFromPath } from "$lib/display-path";
  import { formatElapsedDuration } from "$lib/elapsed-duration";
  import type { ActiveChatRequest } from "$lib/chat-generation-finalize";
  import type { GenerationActivityEntry } from "$lib/generation-status";
  import { latestGenerationIssue, resolveGenerationProgress } from "$lib/generation-status";

  let { conversation, messages, provider, availableProviders=[], imageProviders=[], customStyles=[], customSkills=[], runningRequestId, generationStartedAt, generationRequest, activity, selectedAsset, assets, animations, packs, references, activeReferenceIds, focusedReferenceId, draftPrompt="", workspacePath, workspaceStyle, conversationStyle, animationMode, generationProfile, onSend, onCancel, onClearAsset, onEditAsset, onEditAnimation, onViewPack, onExportAsset, onExportAnimation, onConversationStyle, onAnimationMode, onGenerationProfile, onProviderSwitch, onAttachReferencePaths, onAttachReferenceFiles, onFocusReference, onRemoveReference, onDraftConsumed, onLinkError, onRefinePrompt, onCancelRefine, onOpenSkills, onExportDebugLog, onSettings, onNewChat, onTurntable, onSelectAsset }: {
    conversation?: Conversation; messages: Message[]; provider?: ProviderStatus; availableProviders?:ProviderStatus[]; imageProviders?:ProviderStatus[]; runningRequestId?: string; generationStartedAt?: number; generationRequest?: ActiveChatRequest; activity: GenerationActivityEntry[]; selectedAsset?: Asset; assets: Asset[]; animations: Animation[]; packs: AssetPack[];
    references: ReferenceImage[]; activeReferenceIds: string[]; focusedReferenceId?: string;
    draftPrompt?: string; workspacePath: string;
    workspaceStyle: StylePresetId; conversationStyle: ConversationStyleId; animationMode: AnimationPolishMode; generationProfile: ChatGenerationProfile; customStyles?:CustomArtStyle[]; customSkills?: CustomSkill[];
    onSend: (prompt: string) => Promise<void>; onCancel: () => void; onClearAsset: () => void; onEditAsset: (asset: Asset) => void; onEditAnimation: (animation: Animation) => void; onViewPack: (pack: AssetPack) => void; onExportAsset: (asset: Asset) => Promise<void>; onExportAnimation: (animation: Animation) => Promise<void>; onConversationStyle: (style: ConversationStyleId) => void | Promise<void>;
    onAnimationMode: (mode: AnimationPolishMode) => void | Promise<void>;
    onGenerationProfile: (profile: ChatGenerationProfile) => void | Promise<void>; onProviderSwitch: (providerId: string) => void | Promise<void>;
    onAttachReferencePaths: (paths: string[]) => Promise<void>; onAttachReferenceFiles: (files: File[]) => Promise<void>; onFocusReference: (id?: string) => Promise<void>; onRemoveReference: (id: string) => Promise<void>;
    onDraftConsumed: () => void; onLinkError: (message: string) => void;
    onRefinePrompt: (draft: string) => Promise<string>;
    onCancelRefine: (conversationId: string) => void | Promise<void>;
    onOpenSkills: () => void;
    onSettings?: () => void;
    onNewChat?: () => void;
    onTurntable?: () => void;
    onSelectAsset?: (asset: Asset | undefined) => void;
    onExportDebugLog: (path: string) => void | Promise<void>;
  } = $props();
  // The parent keys this component by conversation, so changing chats creates
  // a fresh composer. Unsent text lives only in this webview session.
  const draftKey = untrack(() => conversation?.id);
  const saved = draftKey ? drafts.get(draftKey) : undefined;
  const initial = saved?.current ?? "";
  let prompt = $state(slashCommand(initial) ? initial.trimStart().replace(/^\/\w+\s*/, "") : initial);
  let alternate = $state(saved?.alternate ?? "");
  let settings = $state<ChatSettingsMenu>();
  let action = $state<SpriteSlashCommand | "">(slashCommand(initial) ?? "");
  let slashIndex = $state(0);
  let closedQuery = $state("");
  const command = $derived(slashCommand(prompt) ?? action);
  const outgoing = $derived(action && !slashCommand(prompt) ? `/${action} ${prompt}` : prompt);
  const canConnect = $derived(provider?.status === "ready" || provider?.status === "detected");
  const chatOnly = $derived(provider && !["codex", "cursor", "antigravity"].includes(provider.id)
    && ["provider-native", "imagegen"].includes(generationProfile.imageProviderId));
  const canAttach = $derived((provider?.capabilities.maximumReferenceImages ?? 0) > activeReferenceIds.length);
  const style = $derived(stylePreset(conversationStyle === "inherit" ? workspaceStyle : conversationStyle, customStyles));
  const enabledSkills = $derived(customSkills.filter(skill => skill.enabled && skill.instructions.trim()));
  const sizes = [16,32,48,64,96,128,256,512];
  const frameSize = $derived(generationProfile.width === generationProfile.height && sizes.includes(generationProfile.width)
    ? String(generationProfile.width) : "current");
  const actionLabels: Record<SpriteSlashCommand, string> = {
    sprite: "Sprite", character: "Character", animate: "Animate", rig: "Rig", effect: "Effect", pack: "Asset pack",
  };
  const starters = [
    { image: "pixel-rpg", title: "Harvest keeper", hint: "Single sprite", text: "/sprite A village farmer in a straw hat, carrying a pitchfork and a bundle of carrots. Full body, facing forward on a transparent background." },
    { image: "cozy-chibi", title: "Tiny explorer", hint: "Character", text: "/character A cheerful explorer with lilac curls, a copper beret and a leather map satchel. Show the whole character in a relaxed standing pose." },
    { image: "neon-synth", title: "Arcane glow", hint: "Magic effect", text: "/effect A violet spell swirling up from a glowing staff. Bright cyan sparks gather and fade in a seamless loop on a transparent background." },
  ];
  const sourceNeeded = $derived(isAnimateWithoutResolvableMaster(command, animationMode, outgoing, assets, selectedAsset));
  let sending = $state(false);
  let attaching = $state(false);
  let refining = $state(false);
  let refineGeneration = $state(0);
  let exportingLog = $state(false);
  let localStartedAt = $state<number | undefined>();
  let elapsedNow = $state(Date.now());
  let textarea = $state<HTMLTextAreaElement>();
  let messagePane = $state<HTMLDivElement>();
  let slashQuery = $derived(prompt.startsWith("/") && !prompt.slice(1).includes(" ") ? prompt.slice(1).toLowerCase() : undefined);
  let matchingCommands = $derived(slashQuery === undefined || prompt === closedQuery ? [] : SLASH_COMMANDS.filter(command => command.label.slice(1).startsWith(slashQuery)));
  let activeReferences = $derived(references.filter(reference => activeReferenceIds.includes(reference.id)));
  let latestActivity = $derived(activity.at(-1)?.text ?? "Preparing the generation pipeline");
  let generationProgress = $derived(resolveGenerationProgress(generationRequest, activity, sending));
  let generationIssue = $derived(latestGenerationIssue(activity));
  let projectName = $derived(projectNameFromPath(workspacePath));
  let runningAssistantMessage = $derived(
    [...messages].reverse().find(message => message.role === "assistant" && message.status === "running"),
  );
  let generationActive = $derived(Boolean(sending || runningRequestId || runningAssistantMessage));
  let effectiveStartedAt = $derived(
    generationStartedAt
      ?? localStartedAt
      ?? (runningAssistantMessage ? Date.parse(runningAssistantMessage.createdAt) : undefined),
  );
  let elapsedLabel = $derived(
    effectiveStartedAt && generationActive
      ? formatElapsedDuration(elapsedNow - effectiveStartedAt)
      : "",
  );
  let canStopGeneration = $derived(Boolean(runningRequestId));
  const canSend = $derived(Boolean(conversation && canConnect && prompt.trim() && !refining && !attaching && !generationActive &&
    !sourceNeeded && !(slashCommand(prompt) && /^\/\w+$/.test(prompt.trim())) && !matchingCommands.length));

  $effect(() => {
    if (!generationActive) {
      localStartedAt = undefined;
      return;
    }
    elapsedNow = Date.now();
    const interval = window.setInterval(() => {
      elapsedNow = Date.now();
    }, 1000);
    return () => window.clearInterval(interval);
  });

  $effect(() => {
    if (!draftKey) return;
    if (outgoing.trim()) drafts.set(draftKey, { current: outgoing, alternate });
    else drafts.delete(draftKey);
  });
  $effect(() => {
    if (!draftPrompt || !draftKey) return;
    const incoming = draftPrompt;
    untrack(() => {
      useDraft(incoming);
      onDraftConsumed();
    });
  });
  $effect(()=>{
    conversation?.id;
    messages.length;
    messages.at(-1)?.content;
    messages.at(-1)?.status;
    activity.length;
    if (messages.length) requestAnimationFrame(()=>{if(messagePane)messagePane.scrollTop=messagePane.scrollHeight;});
  });

  function useDraft(value: string) {
    if (outgoing !== value) alternate = prompt.trim() ? outgoing : "";
    action = slashCommand(value) ?? "";
    prompt = action ? value.trimStart().replace(/^\/\w+\s*/,"") : value;
    requestAnimationFrame(() => textarea?.focus());
  }

  async function send() {
    if (!canSend) return;
    const value = outgoing;
    prompt = "";
    action = "";
    alternate = "";
    localStartedAt = Date.now();
    sending = true;
    try { await onSend(value); }
    catch {
      if (prompt.trim()) alternate = value;
      else useDraft(value);
    }
    finally { sending = false; }
  }

  function keydown(event: KeyboardEvent) {
    if (event.isComposing || refining) return;
    if (matchingCommands.length) {
      if (event.key === "Escape") { closedQuery = prompt; return; }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        slashIndex = (slashIndex + (event.key === "ArrowDown" ? 1 : -1) + matchingCommands.length) % matchingCommands.length;
        return;
      }
      if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
        event.preventDefault();
        chooseCommand(matchingCommands[slashIndex]?.id ?? matchingCommands[0].id);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }

  async function refinePrompt() {
    if (!conversation) return;
    if (refining) {
      const generation = refineGeneration;
      try {
        await onCancelRefine(conversation.id);
      } catch (error) {
        const code = studioErrorCode(error);
        if (code !== "refine_not_running") {
          onLinkError(errorMessage(error));
          return;
        }
        if (refineGeneration !== generation) return;
        refineGeneration += 1;
      }
      if (refineGeneration === generation) refineGeneration += 1;
      refining = false;
      return;
    }
    const draft = outgoing.trim();
    if (!prompt.trim() || generationActive || !canConnect) return;
    const generation = ++refineGeneration;
    refining = true;
    try {
      const refined = await onRefinePrompt(draft);
      if (refineGeneration !== generation) return;
      if (refined.trim() && outgoing.trim() === draft)
        useDraft(command && !slashCommand(refined) ? `/${command} ${refined}` : refined);
    } catch (error) {
      if (refineGeneration !== generation) return;
      if (studioErrorCode(error) === "request_cancelled") return;
      onLinkError(errorMessage(error));
    } finally {
      if (refineGeneration === generation) {
        refining = false;
      }
    }
  }

  async function uploadReferences() {
    if (!conversation || attaching) return;
    const selected = await open({multiple:true,directory:false,title:"Attach reference images",filters:[{name:"Images",extensions:["png","jpg","jpeg","webp","gif"]}]});
    const paths = typeof selected === "string" ? [selected] : selected ?? [];
    if (!paths.length) return;
    attaching = true;
    try { await onAttachReferencePaths(paths); } finally { attaching = false; }
  }

  async function paste(event: ClipboardEvent) {
    if (refining || attaching) return;
    const files = Array.from(event.clipboardData?.items ?? [])
      .filter(item => item.kind === "file" && item.type.startsWith("image/"))
      .map(item => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    if (!files.length) return;
    event.preventDefault();
    attaching = true;
    try { await onAttachReferenceFiles(files); } finally { attaching = false; }
  }

  function chooseCommand(id: SpriteSlashCommand | "") {
    if (refining) return;
    if (slashCommand(prompt) || matchingCommands.length) prompt = prompt.trimStart().replace(/^\/\w*\s*/, "");
    action = id;
    requestAnimationFrame(() => textarea?.focus());
  }

  function resize(event: Event & { currentTarget: HTMLSelectElement }) {
    const value = event.currentTarget.value;
    if (value === "custom") {
      event.currentTarget.value = frameSize;
      settings?.show("Output");
    } else if (value !== "current") {
      void onGenerationProfile({ ...generationProfile, quality: "custom", width: Number(value), height: Number(value) });
    }
  }

  async function exportDebugLog() {
    if (!conversation || exportingLog) return;
    const destination = await save({
      title: "Save chat debug log",
      defaultPath: `${conversation.title.replace(/[^\w.-]+/g, "_")}-debug.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!destination) return;
    exportingLog = true;
    try {
      const path = await api.exportConversationDebugLog({
        conversationId: conversation.id,
        destinationPath: destination,
      });
      await onExportDebugLog(path);
    } catch (error) {
      onLinkError(errorMessage(error));
    } finally {
      exportingLog = false;
    }
  }

  function commandIcon(id: string) {
    return id === "animate" ? Clapperboard : id === "sprite" ? ImagePlus : id === "character" ? UserRound : id === "pack" ? Boxes : id === "rig" ? Bone : Zap;
  }

  function generationFor(message: Message): SpriteGenerationMetadata | undefined {
    return inferMessageGeneration(message, assets, animations);
  }

  function visibleContent(message: Message, hasArtifact: boolean): string {
    if (!hasArtifact) return message.content;
    return contentWithoutSpriteOutputLinks(message.content);
  }

  function readableContent(message: Message, hasArtifact: boolean): string {
    const value = visibleContent(message, hasArtifact);
    if (message.role !== "assistant" || !["claude", "gemini", "grok", "cursor", "antigravity"].includes(provider?.id ?? "")) return value;
    const lines = value.split("\n");
    if (lines.length < 10 || lines.some(line => !line.trim() || /^\s*(?:[-*+]|\d+\.|#{1,6}|>|```)/.test(line))) return value;
    const shortLines = lines.filter(line => line.trim().split(/\s+/).length <= 3).length;
    if (shortLines / lines.length < 0.8) return value;
    return lines.map(line => line.trim()).join(" ").replace(/\s+([,.;!?])/g, "$1");
  }
</script>

<section class="create">
  <header>
    <h1>Create</h1>
    {#if conversation}
      <span class="title" title={conversation.title}>{conversation.title}</span>
      <button class="provider" onclick={() => settings?.show("Provider")} title="Choose chat provider and model">
        {#if provider}<ProviderLogo providerId={provider.id} label={provider.name} size={15}/>{/if}
        {provider?.name ?? "Choose provider"}
        <i class:ready={canConnect} title={canConnect ? "Available" : "Setup needed"}></i>
        <ChevronDown size={13}/>
      </button>
      {#if onNewChat}<button class="new" onclick={() => onNewChat?.()} title="New chat"><Plus size={15}/><span>New chat</span></button>{/if}
    {/if}
  </header>

  <div class="body" class:first={!messages.length || !conversation}>
    <div class="messages" bind:this={messagePane} aria-live="polite">
      {#if !conversation}
        <div class="welcome">
          <span class="emblem"><Layers size={26}/></span>
          <h2>Create your first sprite</h2>
          <p>Start a chat to describe an idea or attach a sketch. Your artwork will go into {projectName}.</p>
          <div class="buttons">
            {#if onNewChat}<button class="primary" onclick={() => onNewChat?.()}><Plus size={15}/> New chat</button>{/if}
            {#if !canConnect && onSettings}<button class="secondary" onclick={() => onSettings?.()}><Settings size={14}/> Set up a provider</button>{/if}
          </div>
          {#if onTurntable}<button class="jump" onclick={() => onTurntable?.()}><Box size={15}/> Try the turntable without a provider <ArrowUpRight size={14}/></button>{/if}
        </div>
      {:else if !messages.length}
        <div class="intro">
          <h2>What would you like to make?</h2>
          <p>Describe your idea or start with an example. You can edit it before sending.</p>
          <div class="examples">
            {#each starters as item}
              <button class="example" onclick={() => { useDraft(item.text); void onConversationStyle(item.image); }} disabled={refining} title={item.text}>
                <img src={`/style-presets/${item.image}.webp`} alt="" />
                <span><strong>{item.title}</strong><small>{item.hint}</small></span>
                <ArrowUpRight size={15}/>
              </button>
            {/each}
          </div>
        </div>
      {:else}
      <div class="message-column">
        {#each messages as message}
          {@const packResult = inferMessagePack(message,packs)}
          {@const generation = packResult ? undefined : generationFor(message)}
          {@const outcomeStatus = message.role === "assistant" ? generationOutcomeOf(message)?.status : undefined}
          {@const generationFailed = message.role === "assistant" && (reportsGenerationFailure(message.content) || outcomeStatus === "failed")}
          {@const generationUnpublished = outcomeStatus === "unpublished"}
          {@const generationWarning = message.role === "assistant" && reportsGenerationWarning(message.content)}
          <article class:user={message.role === "user"} class:failed={message.status === "failed" || generationFailed}>
            <div class="avatar">{#if message.role === "user"}<span>You</span>{:else}<span class={`provider-mark compact ${provider?.id ?? ""}`}><ProviderLogo providerId={provider?.id ?? "agent"} label={provider?.name} size={14}/></span>{/if}</div>
            <div class="message-body">
              <div class="message-meta"><strong>{message.role === "user" ? "You" : provider?.name ?? "Assistant"}</strong><time>{new Date(message.createdAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time></div>
              {#if message.content}<div class="content"><MarkdownMessage content={readableContent(message,Boolean(generation||packResult))} {workspacePath} {onLinkError}/></div>{/if}
              {#if generation}<SpriteArtifactCard {generation} {assets} {animations} {onEditAsset} {onEditAnimation} {onExportAsset} {onExportAnimation}/>{/if}
              {#if packResult}<PackArtifactCard pack={packResult.pack} {assets} onView={onViewPack}/>{/if}
              {#if message.status === "running"}
                <div class="working"><span class="spinner"></span> Working in project</div>
              {:else if message.status === "failed" || generationFailed}<div class="message-state"><TriangleAlert size={12} /> Failed</div>
              {:else if message.status === "cancelled"}<div class="message-state"><X size={12} /> Cancelled</div>
              {:else if generationUnpublished}<div class="message-state"><TriangleAlert size={12} /> No new asset published</div>
              {:else if generationWarning}<div class="message-state"><TriangleAlert size={12} /> Completed with warning</div>
              {:else if message.role === "assistant"}<div class="message-state subtle"><Check size={11} /> Completed</div>{/if}
            </div>
          </article>
        {/each}
      </div>
      {/if}
    </div>

    {#if conversation}
      <div class="dock">
        {#if !canConnect}
          <div class="notice">
            <TriangleAlert size={15}/>
            <span>{provider?.name ?? "Your chat provider"} needs setup. You can still draft a prompt.</span>
            <button onclick={() => settings?.show("Provider")}>Switch provider</button>
            {#if onSettings}<button class="secondary" onclick={() => onSettings?.()}>Set up</button>{/if}
          </div>
        {:else if chatOnly}
          <div class="notice">
            <ImagePlus size={15}/><span>Chat only. Choose an image API to create artwork.</span>
            <button onclick={() => settings?.show("Output")}>Choose image API</button>
          </div>
        {/if}
        {#if generationActive}
          <div class="progress" aria-live="polite">
            <div class="summary">
              <span class="spinner"></span>
              <strong>{sending && !runningRequestId ? "Starting…" : generationProgress.title}</strong>
              {#if elapsedLabel}<span class="timer" aria-live="off">{elapsedLabel}</span>{/if}
              <span class="latest" title={latestActivity}>{latestActivity}</span>
            </div>
            {#if generationIssue}<div class="warning"><TriangleAlert size={13}/> {generationIssue.message}</div>{/if}
            <div class="stages">
              {#each generationProgress.stages as stage, index}
                <span class:complete={index < generationProgress.currentIndex} class:active={index === generationProgress.currentIndex}>{stage.label}</span>
              {/each}
            </div>
            {#if activity.length}
              <details>
                <summary>Activity · {generationProfile.width} × {generationProfile.height} · {generationProfile.frameMode === "fixed" ? generationProfile.frames : `Up to ${generationProfile.maxFrames}`} frames</summary>
                <div class="activity">
                  {#each activity.slice(-6) as entry}<div class={entry.level}><Terminal size={12}/><span title={entry.text}>{entry.text}</span></div>{/each}
                </div>
              </details>
            {/if}
          </div>
        {/if}

        {#if command === "animate" || command === "rig"}
          <div class="notice">
            <Scan size={15}/>
            <span>{sourceNeeded ? assets.length ? "Choose a source sprite to animate." : "Create a sprite first to use as your source." : "Source sprite"}</span>
            {#if onSelectAsset && assets.length}
              <select aria-label="Source sprite" value={selectedAsset?.id ?? ""} onchange={event => onSelectAsset?.(assets.find(asset => asset.id === event.currentTarget.value))}>
                <option value="">Choose sprite…</option>
                {#each assets as asset}<option value={asset.id}>{asset.name} · {asset.width}×{asset.height}</option>{/each}
              </select>
            {:else if !assets.length}
              <button onclick={() => chooseCommand("sprite")}>Switch to sprite</button>
            {/if}
            {#if command === "animate"}<button onclick={() => settings?.show("Animation")}>Animation settings</button>{/if}
          </div>
        {/if}

        <div class="composer">
          <div class="controls">
            <label class="choice" title="Choose what to make">
              <Sparkles size={14}/>
              <select aria-label="Action" value={command} disabled={refining} onchange={event => chooseCommand(event.currentTarget.value as SpriteSlashCommand | "")}>
                <option value="">Auto</option>
                {#each SLASH_COMMANDS as item}
                  <option value={item.id}>{actionLabels[item.id]}</option>
                {/each}
              </select>
            </label>
            <button class="style" title="Choose an art style" onclick={() => settings?.show("Style")}>
              {#if style.thumbnail}<img src={style.thumbnail.startsWith("/") ? style.thumbnail : assetUrl(style.thumbnail)} alt=""/>{/if}
              <span>{style.name}</span><ChevronDown size={12}/>
            </button>
            <label class="choice size" title="Canvas size">
              <select aria-label="Canvas size" value={frameSize} onchange={resize} disabled={generationActive || refining}>
                {#if frameSize === "current"}<option value="current">{generationProfile.width} × {generationProfile.height}</option>{/if}
                {#each sizes as size}<option value={String(size)}>{size} × {size}</option>{/each}
                <option value="custom">Custom…</option>
              </select>
            </label>
            <button class="settings" onclick={() => settings?.show()} title="Creation settings"><SlidersHorizontal size={14}/><span>Settings</span></button>
          </div>
          {#if activeReferences.length || selectedAsset || enabledSkills.length}
            <div class="context">
              {#if selectedAsset}
                <div class="attachment" title={selectedAsset.relativePath}>
                  <img src={assetUrl(selectedAsset.path)} alt="" />
                  <span>Source<small>{selectedAsset.name}</small></span>
                  <button onclick={onClearAsset} title="Clear source"><X size={13}/></button>
                </div>
              {/if}
              {#each activeReferences as reference}
                {@const focused = focusedReferenceId === reference.id}
                <div class="attachment" class:focused title={reference.name}>
                  <button class="focus" aria-pressed={focused} title={focused ? "Clear focus" : "Focus this reference"}
                    onclick={() => onFocusReference(focused ? undefined : reference.id)}>
                    <img src={assetUrl(reference.path)} alt="" />
                    <span>{focused ? "Focused" : "Reference"}<small>{reference.name}</small></span>
                    <Crosshair size={13}/>
                  </button>
                  <button onclick={() => onRemoveReference(reference.id)} aria-label={`Remove ${reference.name}`} title="Remove reference"><X size={13}/></button>
                </div>
              {/each}
              {#if enabledSkills.length}
                <button class="skills" title={enabledSkills.map(skill => skill.name).join(", ")} onclick={onOpenSkills}>
                  <Blocks size={14}/>{enabledSkills.length} active skill{enabledSkills.length === 1 ? "" : "s"}
                </button>
              {/if}
            </div>
          {/if}
          <div class="input">
            {#if matchingCommands.length}
              <div class="commands">
                {#each matchingCommands as item, index}
                  {@const Icon = commandIcon(item.id)}
                  <button class:active={index === slashIndex} onclick={() => chooseCommand(item.id)}>
                    <Icon size={15}/><strong>{item.label}</strong><span>{item.description}</span>
                  </button>
                {/each}
              </div>
            {/if}
            <textarea bind:this={textarea} bind:value={prompt} aria-label="Prompt"
              onkeydown={keydown} onpaste={paste} oninput={() => { slashIndex = 0; closedQuery = ""; }}
              rows="3" readonly={refining} placeholder={refining ? "Refining prompt…" : command === "animate" ? "Describe how the sprite should move…" : "Describe what to create, paste an image, or type / for actions…"}></textarea>
          </div>
          <div class="actions">
            <button onclick={uploadReferences} disabled={attaching || refining || !canAttach}
              title={canAttach ? "Attach or paste a reference image" : "This provider cannot accept more images"}>
              <Paperclip size={15}/>{attaching ? "Adding…" : "Attach"}
            </button>
            {#if alternate}
              <button title={"Restore draft · " + alternate} onclick={() => useDraft(alternate)} disabled={refining}><Undo2 size={14}/> Restore draft</button>
            {/if}
            <span class="spacer"></span>
            <button class="refine" onclick={refinePrompt}
              disabled={!refining && (!prompt.trim() || !canConnect || generationActive || attaching)}
              title={refining ? "Cancel refinement" : "Translate and refine the prompt in English before sending"}>
              {#if refining}<Square size={11} fill="currentColor"/> Cancel refine{:else}<WandSparkles size={14}/> Refine{/if}
            </button>
            {#if canStopGeneration}
              <button class="secondary" onclick={onCancel}><Square size={12} fill="currentColor"/> Stop</button>
            {:else}
              <button class="primary" onclick={send} disabled={!canSend} title="Send message · Enter">Send <ArrowUp size={15}/></button>
            {/if}
          </div>
        </div>
        <div class="under">
          {#if !messages.length && onTurntable}
            <button class="jump" onclick={() => onTurntable?.()}><Box size={14}/> Try the turntable <ArrowUpRight size={12}/></button>
          {/if}
          <span>Shift + Enter for a new line</span>
        </div>
      </div>
    {/if}
  </div>
</section>

{#if conversation}
  <ChatSettingsMenu bind:this={settings} {provider} {availableProviders} {imageProviders}
    {workspaceStyle} {conversationStyle} {customStyles} {animationMode} {generationProfile} {projectName}
    disabled={generationActive || refining} {onProviderSwitch} {onConversationStyle} {onAnimationMode} {onGenerationProfile}
    {onSettings} onExportLog={exportDebugLog} {exportingLog}/>
{/if}

<style>
  .create {
    display:grid; grid-template-rows:54px minmax(0,1fr); height:100%; min-width:0; container-type:inline-size;
    color:var(--text); background:var(--bg); font-size:13px;
  }
  button,select { font:inherit; font-size:12px; border:0; cursor:pointer; color:var(--muted); background:transparent; }
  button { display:flex; align-items:center; justify-content:center; gap:7px; padding:0 10px; height:32px; border-radius:7px; }
  button :global(svg) { flex:none; }
  button:disabled,select:disabled { opacity:.5; cursor:default; }
  button:hover:not(:disabled) { color:var(--text); background:var(--surface-hover); }
  .secondary,.new,.provider { color:var(--text); background:var(--surface); border:1px solid var(--border); }
  .primary { padding:0 14px; color:var(--bg); background:var(--accent); font-weight:650; }
  .primary:disabled { opacity:.65; }
  .primary:hover:not(:disabled) { background:var(--accent); color:var(--bg); filter:brightness(1.06); }
  h1,h2,p { margin:0; }
  h1 { font-size:16px; }
  h2 { font-size:23px; letter-spacing:-.03em; font-weight:650; }
  p { line-height:1.5; color:var(--muted); }
  header,.buttons,.actions,.under,.summary,.controls,.notice,.context,.attachment,.choice,.stages {
    display:flex; align-items:center; gap:8px;
  }
  header { min-width:0; border-bottom:1px solid var(--border); padding:0 22px; }
  .title { border-left:1px solid var(--border-strong); padding-left:14px; margin-left:6px; color:var(--muted); }
  .title,.latest,.attachment small,.style span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
  .provider { margin-left:auto; flex:none; }
  .provider i { width:6px; height:6px; border-radius:50%; background:#d7984f; }
  .provider i.ready { background:var(--accent); }
  .new { flex:none; }
  .body { display:flex; flex-direction:column; min-width:0; }
  .messages { flex:1; min-height:0; overflow:auto; }
  .message-column,.dock,.intro,.welcome { width:min(800px,calc(100% - 52px)); margin:0 auto; }
  .dock { position:relative; padding:8px 0 14px; }
  .first { overflow:auto; }
  .first .messages { margin-top:auto; flex:none; overflow:visible; }
  .first .messages:only-child { margin-bottom:auto; }
  .first .dock { margin-bottom:auto; }
  .welcome { text-align:center; padding:40px 0; display:grid; justify-items:center; gap:12px; }
  .welcome p { max-width:360px; }
  .welcome .buttons { margin-top:12px; }
  .emblem { display:grid; place-items:center; color:var(--accent); width:58px; height:58px; border-radius:12px; background:var(--accent-dim); }
  .intro { padding:20px 0 12px; }
  .intro p { margin-top:6px; }
  .examples { margin-top:20px; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
  .example { height:auto; display:grid; grid-template-columns:1fr auto; text-align:left; overflow:hidden;
    background:var(--surface); border:1px solid var(--border); padding:0; gap:0; border-radius:9px; }
  .example img { width:100%; grid-column:1/-1; height:clamp(86px,16vh,154px); object-fit:contain; background:#18181a; }
  .example:nth-child(2) img { background:#17171a; }
  .example:nth-child(3) img { background:#1a191c; }
  .example span { display:grid; padding:11px 13px; gap:3px; }
  .example strong { color:var(--text); font-size:13px; font-weight:600; }
  .example small { font-size:11px; }
  .example :global(svg) { margin-right:13px; }
  .example:hover:not(:disabled) { border-color:var(--accent); }
  .example:hover:not(:disabled) :global(svg) { color:var(--accent); }
  .message-column { padding:28px 0; display:flex; flex-direction:column; gap:28px; min-width:0; }
  article { display:grid; grid-template-columns:30px minmax(0,1fr); gap:12px; }
  .avatar { width:30px; height:30px; border:1px solid var(--border); border-radius:8px; display:grid; place-items:center; color:var(--muted); background:var(--surface); }
  .user .avatar { border:none; background:var(--selected); font-size:11px; }
  .message-meta { display:flex; align-items:center; gap:9px; height:30px; }
  time { font-size:11px; color:var(--faint); }
  .content { min-width:0; padding-top:4px; overflow-wrap:anywhere; }
  .content :global(.markdown) { font-size:14px; line-height:1.58; }
  .working,.message-state,.warning { display:flex; gap:7px; align-items:center; margin-top:8px; font-size:11px; color:var(--muted); }
  .message-state.subtle { color:var(--faint); }
  .failed .message-state,.activity .error { color:#ec8f82; }
  .spinner { width:12px; height:12px; border-radius:50%; border:2px solid var(--border-strong); border-top-color:var(--accent); animation:spin .8s linear infinite; flex:none; }
  @keyframes spin { to { transform:rotate(360deg); } }
  .progress,.notice { background:var(--surface); border:1px solid var(--border); border-radius:8px; margin-bottom:8px; padding:10px 14px; font-size:12px; }
  .summary strong { white-space:nowrap; }
  .latest,.timer,summary { color:var(--muted); }
  .timer { font-variant-numeric:tabular-nums; }
  .warning { color:#dba460; }
  .stages { margin-top:12px; font-size:10px; color:var(--faint); }
  .stages span { flex:1; padding-top:5px; border-top:2px solid var(--border-strong); }
  .stages .active { color:var(--text); }
  .stages .complete,.stages .active { border-color:var(--accent); }
  summary { margin-top:10px; cursor:pointer; font-size:11px; }
  .activity { overflow:auto; max-height:12vh; margin-top:6px; }
  .activity div { display:flex; gap:7px; align-items:baseline; color:var(--muted); font-size:11px; line-height:1.5; }
  .activity span { overflow-wrap:anywhere; }
  .notice { flex-wrap:wrap; padding:6px 9px; color:var(--muted); }
  .notice span { flex:1; min-width:min(100%,145px); }
  .notice button { color:var(--accent); height:28px; }
  .notice select { max-width:min(100%,250px); }
  .composer { background:var(--surface); padding:10px; border-radius:10px; border:1px solid var(--border-strong); }
  .composer:focus-within { border-color:color-mix(in srgb,var(--accent) 54%,var(--border)); }
  .controls,.actions { gap:6px; flex-wrap:wrap; }
  .choice,.style { min-width:0; height:29px; gap:6px; background:var(--bg); color:var(--text); border-radius:6px; padding:0 8px; }
  .choice select,.notice select { color:var(--text); height:28px; min-width:0; }
  option { background:var(--surface); color:var(--text); }
  .choice :global(svg) { color:var(--accent); }
  .style { max-width:35%; }
  .style img { width:20px; height:20px; object-fit:cover; border-radius:4px; flex:none; }
  .settings { margin-left:auto; }
  .context { margin:8px 3px 0; overflow-x:auto; padding-bottom:3px; }
  .attachment { flex:none; padding:3px 4px; border-radius:7px; border:1px solid var(--border-strong); font-size:10px; color:var(--muted); gap:4px; }
  .attachment.focused { border-color:var(--accent); background:var(--accent-dim); }
  .attachment img { width:34px; height:34px; object-fit:contain; border-radius:4px; background:var(--bg); image-rendering:pixelated; }
  .attachment button { padding:0 4px; height:34px; font-size:11px; text-align:left; }
  .attachment small { display:block; max-width:100px; font-size:11px; color:var(--text); margin-top:2px; }
  .focus[aria-pressed=true] { color:var(--accent); }
  .skills { flex:none; }
  .input { position:relative; }
  textarea { display:block; width:100%; min-height:72px; height:auto; field-sizing:content; max-height:20vh; margin:8px 0; padding:5px 7px;
    font:inherit; font-size:14px; line-height:1.55; color:var(--text); background:transparent; border:none; resize:none; }
  textarea:focus-visible { outline:none !important; }
  textarea::placeholder { color:var(--faint); }
  .commands { position:absolute; z-index:1; left:-10px; bottom:100%; width:min(520px,100%); padding:6px; max-height:36vh;
    overflow:auto; background:var(--surface); border:1px solid var(--border-strong); border-radius:9px; box-shadow:0 18px 55px #0005; }
  .commands button { width:100%; min-height:38px; height:auto; text-align:left; justify-content:flex-start; padding:7px; }
  .commands button.active { color:var(--text); background:var(--selected); }
  .commands strong { flex:0 0 76px; color:var(--text); }
  .commands span { font-size:11px; }
  .spacer { flex:1; }
  .under { justify-content:space-between; margin-top:7px; padding:0 2px; color:var(--faint); font-size:11px; }
  .under span { margin-left:auto; }
  .jump { height:26px; padding:0 4px; font-size:12px; }
  @container (max-width:620px) {
    header { padding:0 12px; }
    .settings span,.new span,.example :global(svg) { display:none; }
    .intro,.dock,.message-column,.welcome { width:calc(100% - 26px); }
    .examples { gap:6px; }
    .example span { padding:9px; }
    .style { max-width:29%; }
    .choice,.style,.settings,.actions button { padding:0 6px; }
    .stages { flex-wrap:wrap; }
  }
  @media (max-height:650px) {
    .example img { height:76px; }
    .intro,.dock { padding-top:8px; padding-bottom:5px; }
    .examples { margin-top:10px; }
    textarea { min-height:58px; }
  }
</style>
