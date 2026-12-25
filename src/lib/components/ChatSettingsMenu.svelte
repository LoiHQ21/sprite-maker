<script lang="ts">
  import { Bone, Check, CircleHelp, FileDown, Layers3, Settings, WandSparkles, X } from "lucide-svelte";
  import { ANIMATION_POLISH_MODES } from "$lib/animation-polish-modes";
  import { normalizeGenerationProfile } from "$lib/generation-profiles";
  import type { ConversationStyleId, StylePresetId } from "$lib/style-presets";
  import type { CustomArtStyle } from "$lib/library-types";
  import type { AnimationPolishMode, ChatGenerationProfile, ProviderStatus } from "$lib/types";
  import GenerationProfileFields from "$lib/components/GenerationProfileFields.svelte";
  import ProviderLogo from "$lib/components/ProviderLogo.svelte";
  import StylePicker from "$lib/components/StylePicker.svelte";

  let {
    provider, availableProviders = [], imageProviders = [], workspaceStyle, conversationStyle,
    customStyles = [], animationMode, generationProfile, projectName, disabled = false,
    onProviderSwitch, onConversationStyle, onAnimationMode, onGenerationProfile,
    onSettings, onExportLog, exportingLog,
  }: {
    provider?: ProviderStatus;
    availableProviders?: ProviderStatus[];
    imageProviders?: ProviderStatus[];
    workspaceStyle: StylePresetId;
    conversationStyle: ConversationStyleId;
    customStyles?: CustomArtStyle[];
    animationMode: AnimationPolishMode;
    generationProfile: ChatGenerationProfile;
    projectName: string;
    disabled?: boolean;
    onProviderSwitch: (providerId: string) => void | Promise<void>;
    onConversationStyle: (style: ConversationStyleId) => void | Promise<void>;
    onAnimationMode: (mode: AnimationPolishMode) => void | Promise<void>;
    onGenerationProfile: (profile: ChatGenerationProfile) => void | Promise<void>;
    onSettings?: () => void;
    onExportLog: () => Promise<void>;
    exportingLog: boolean;
  } = $props();

  const tabs = ["Provider", "Style", "Output", "Animation"] as const;
  type Tab = typeof tabs[number];
  const help: Record<Tab, string> = {
    Provider: "The provider handles your instructions. Switching starts a fresh provider session and leaves this conversation visible. Reasoning sets how much planning a supported model does.",
    Style: "Choose Use project art to follow project changes. All other choices override the project style for this chat.",
    Output: "Low, Mid and High set size, timing and frame count together. Custom lets you adjust them independently. Auto picks a count in the range. Fixed requests an exact count. FPS sets the playback speed.",
    Animation: "Rig uses joint positions to render locally. The other modes send frames for additional image generation. They can take longer and use provider credits.",
  };
  let dialog = $state<HTMLDialogElement>();
  let showHelp = $state(false);
  let active = $state<Tab>("Output");
  let switching = $state(false);
  const selectedMode = $derived(provider?.modes.find(mode => mode.id === generationProfile.model));
  const efforts = $derived(selectedMode?.reasoningEfforts ?? []);
  const agents = $derived(availableProviders.filter(item => item.kind === "agent"));
  const locked = $derived(disabled || switching);

  export function show(tab: Tab = "Output") {
    active = tab;
    showHelp = false;
    dialog?.showModal();
  }

  async function chooseProvider(id: string) {
    if (locked || id === provider?.id) return;
    switching = true;
    try { await onProviderSwitch(id); } finally { switching = false; }
  }

  function commit(patch: Partial<ChatGenerationProfile>) {
    if (!locked) return onGenerationProfile(normalizeGenerationProfile(
      { ...generationProfile, ...patch }, provider?.modes ?? [], provider?.id,
    ));
  }

  function chooseModel(model: string) {
    const mode = provider?.modes.find(item => item.id === model);
    return commit({ model, reasoningEffort: mode?.defaultReasoningEffort ?? "" });
  }
</script>

<dialog bind:this={dialog} aria-label="Creation settings">
  <header>
    <div><h2>Creation settings</h2><p>{projectName} · Changes apply to this chat</p></div>
    <button class="icon" aria-pressed={showHelp} title="Help for this section" onclick={() => showHelp = !showHelp}><CircleHelp size={16}/></button>
    <button class="icon" title="Close settings" onclick={() => dialog?.close()}><X size={17}/></button>
  </header>
  <nav aria-label="Creation settings">
    {#each tabs as tab}
      <button aria-pressed={active === tab} onclick={() => active = tab}>{tab}</button>
    {/each}
  </nav>
  {#key active}
    <div class="panel">
      {#if showHelp}<p class="help">{help[active]}</p>{/if}
      {#if active === "Provider"}
        <h3>Chat provider</h3>
        <div class="agents">
          {#each agents as item}
            <button class="agent" aria-pressed={item.id === provider?.id} disabled={locked} onclick={() => chooseProvider(item.id)}>
              <ProviderLogo providerId={item.id} label={item.name} size={20}/>
              <span>{item.name}<small>{item.status === "ready" ? "Ready" : item.status === "detected" ? "Detected" : "Setup needed"}</small></span>
              {#if item.id === provider?.id}<Check size={14}/>{/if}
            </button>
          {:else}
            <p>Connect a provider to start a conversation.</p>
          {/each}
        </div>
        <div class="fields">
          <label>Model
            <select value={generationProfile.model} onchange={event => chooseModel(event.currentTarget.value)} disabled={locked || !provider?.modes.length}>
              {#if !provider?.modes.length}<option value="">Provider default</option>{/if}
              {#each provider?.modes ?? [] as mode}<option value={mode.id}>{mode.label}</option>{/each}
            </select>
          </label>
          <label>Reasoning
            <select value={generationProfile.reasoningEffort} onchange={event => commit({ reasoningEffort: event.currentTarget.value })} disabled={locked || !efforts.length}>
              {#if !efforts.length}<option value="">Default</option>{/if}
              {#each efforts as effort}<option value={effort}>{effort[0].toUpperCase() + effort.slice(1)}</option>{/each}
            </select>
          </label>
        </div>
        {#if provider?.capabilities}
          {@const caps = provider.capabilities}
          <p class="capabilities">
            {caps.imageInput ? caps.multipleImageInput ? `Up to ${caps.maximumReferenceImages} references` : "Single reference" : "Text input only"}
            {caps.structuredOutput ? " · Structured output" : ""}
            {caps.transparency ? " · Transparency" : ""}
          </p>
        {/if}
      {:else if active === "Style"}
        <div inert={locked}>
          <StylePicker value={conversationStyle} {customStyles} allowInherit inheritedStyle={workspaceStyle} compact onChange={onConversationStyle}/>
        </div>
      {:else if active === "Animation"}
        <h3>How to animate your source sprite</h3>
        {#each ANIMATION_POLISH_MODES as mode}
          {@const Icon = mode.id === "rig" ? Bone : mode.id === "ai-polish" ? WandSparkles : Layers3}
          <button class="mode" aria-pressed={mode.id === animationMode} disabled={locked} onclick={() => onAnimationMode(mode.id)}>
            <Icon size={17}/>
            <span>{mode.label}{mode.id === "full-redraw" ? " · Experimental" : ""}<small>{mode.description}</small></span>
            {#if mode.id === animationMode}<Check size={16}/>{/if}
          </button>
        {/each}
      {:else}
        <h3>Canvas and playback</h3>
        <GenerationProfileFields profile={generationProfile} {provider} {imageProviders} disabled={locked} onChange={onGenerationProfile}/>
      {/if}
    </div>
  {/key}
  <footer>
    {#if onSettings}
      <button onclick={() => { dialog?.close(); onSettings?.(); }}><Settings size={14}/> Provider setup</button>
    {/if}
    <button onclick={onExportLog} disabled={exportingLog} title="Save this conversation’s debug log as Markdown"><FileDown size={14}/>{exportingLog ? "Exporting…" : "Debug log"}</button>
    <button class="done" onclick={() => dialog?.close()}>Done</button>
  </footer>
</dialog>

<style>
  dialog { color:var(--text); background:var(--surface); width:min(570px,94vw); max-height:90vh; padding:0; border:1px solid var(--border-strong); border-radius:10px; box-shadow:0 18px 60px #0006; font-size:12px; }
  dialog[open] { display:flex; flex-direction:column; }
  dialog::backdrop { background:#08090bad; }
  header,nav,footer,button { display:flex; align-items:center; gap:7px; }
  header,footer { padding:16px 20px; }
  header div,.mode span,.agent span { flex:1; min-width:0; }
  h2,h3,p { margin:0; }
  h2 { font-size:16px; }
  h3 { font-size:13px; margin-bottom:12px; }
  p,small,label { font-weight:400; color:var(--muted); line-height:1.5; }
  header p,.agent span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  button,select { font:inherit; padding:0 10px; min-height:32px; color:var(--text); border:1px solid var(--border); background:var(--bg); border-radius:7px; cursor:pointer; }
  button { justify-content:center; }
  button:disabled,select:disabled { opacity:.55; cursor:default; }
  button:not(:disabled):hover,button[aria-pressed=true] { border-color:var(--border-strong); background:var(--selected); }
  .icon { padding:0; width:32px; background:transparent; border-color:transparent; }
  nav { background:var(--bg); padding:4px; gap:2px; border-radius:8px; margin:0 20px; }
  nav button { min-width:0; flex:1; color:var(--muted); border-color:transparent; }
  nav button[aria-pressed=true] { color:var(--text); font-weight:600; }
  .panel { overflow:auto; padding:18px 20px; min-height:0; }
  .help { padding:10px; background:var(--accent-dim); margin-bottom:14px; border-radius:6px; }
  .agents,.fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
  .fields { grid-template-columns:1.5fr 1fr; margin:16px 0; }
  label { min-width:0; }
  select { display:block; width:100%; margin-top:4px; }
  .agent,.mode { text-align:left; gap:10px; padding:11px; font-weight:600; }
  .mode { width:100%; margin-bottom:8px; }
  .agent[aria-pressed=true],.mode[aria-pressed=true] { border-color:var(--accent); background:var(--accent-dim); }
  small { display:block; margin-top:3px; font-size:11px; }
  footer { border-top:1px solid var(--border); gap:6px; flex-wrap:wrap; }
  footer button { background:transparent; color:var(--muted); }
  button.done { margin-left:auto; padding:0 17px; color:var(--bg); background:var(--accent); font-weight:650; }
  button.done:hover:not(:disabled) { background:var(--accent); filter:brightness(1.07); }
</style>
