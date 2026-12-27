<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { Download, Upload, Sparkles } from "lucide-svelte";
  import { api } from "$lib/api";
  import { errorMessage, type ProviderStatus } from "$lib/types";
  import { directions, type Raster, type Sources } from "$lib/turntable/volume";
  import { applySheet, guideFor, lockedAngles, reviewViews } from "$lib/turntable/ai-flow";
  import { decodeSheet, encodeGuide } from "$lib/turntable/ai-png";
  import type { AiStep } from "$lib/turntable/ai-guide";
  import type { SingleSetup } from "$lib/turntable/single";

  let { workspaceId, imageProviders, draft, prepared, views, facing, notes = $bindable(), busy = $bindable(), onResult }: {
    workspaceId:string; imageProviders:ProviderStatus[]; draft:SingleSetup; prepared:Sources;
    views:Raster[]; facing:number; notes:string; busy:boolean; onResult:(value:SingleSetup, first:boolean)=>void;
  } = $props();
  const providers = $derived(imageProviders.filter(p => p.providerType === "openai-compatible" &&
    p.configurable && p.hasApiKey && p.status === "ready" && !["gemini-image", "midjourney-gateway"].includes(p.id)));
  let selected = $state(untrack(()=>providers[0]?.id ?? ""));
  const provider = $derived(providers.find(p=>p.id===selected));
  let mode = $state<AiStep | "both">(untrack(()=>provider ? "both" : "views"));
  let only = $state(false);
  let feedback = $state(""), failure = $state(""), progress = $state(""), path = $state("");
  let warnings = $state<string[]>([]);
  let picker = $state<HTMLInputElement>();
  let run = 0;
  let last = $state.raw<SingleSetup>();
  const showReport = $derived(last===draft || busy);
  const pins = $derived(directions.map((_,i)=>only && i!==facing));
  const steps = $derived((["views","masks"] as AiStep[]).filter(step =>
    (mode === "both" || step === mode) && !lockedAngles(step,prepared,draft,pins).every(Boolean)));
  const stepName = {views:"views", masks:"clothing masks"};
  onDestroy(()=>{ run++; });

  function stop() {
    run++;
    busy = false;
    progress = "";
    failure = "Stopped waiting. An edit already sent may still be billed.";
  }

  async function execute(action:"export" | "import" | "generate", file?:File) {
    if (busy || !steps.length) return;
    last = draft;
    const id = ++run, plan = steps, providerId = provider?.id;
    busy = true;
    failure = feedback = path = "";
    warnings = [];
    let current = draft, images = views, first = true;
    try {
      for (const step of plan) {
        progress = (action === "generate" ? "Generating " : "Preparing ") + stepName[step] + "…";
        const locked = lockedAngles(step, prepared, current, pins);
        let sheet:Raster;
        if (action === "import" && file) {
          sheet = await decodeSheet(file);
        } else {
          const {guide,prompt} = guideFor(step,images,locked,notes);
          const guidePng = encodeGuide(guide);
          if (action === "export") {
            const saved = await api.exportTurntableGuide(workspaceId,guidePng,prompt);
            if (run === id) { path = saved; feedback = "Guide PNG and prompt saved to exports."; }
            return;
          }
          if (!providerId) throw new Error("Select an image editing API first.");
          const result = await api.aiTurntableEdit({providerId,guidePng,prompt});
          if (run !== id) return;
          sheet = await decodeSheet(result);
        }
        if (run !== id) return;
        const {next,count,issues} = applySheet(step,sheet,images,current,locked);
        warnings.push(...issues.flatMap((msg,i)=>msg ? [directions[i]+" · "+msg] : []));
        if (!count) throw new Error("No usable " + stepName[step] + " returned. Previous work kept.");
        current = next;
        images = reviewViews(prepared, current);
        last = current;
        onResult(current,first);
        first = false;
        const noun = count === 1 ? (step==="views" ? "view" : "clothing mask") : stepName[step];
        feedback += (feedback ? " · " : "Applied ") + count + " " + noun;
        // Once the first edit is accepted, a failed or interrupted mask
        // request must not default to paying for and replacing those views.
        if (step === "views" && (file || plan.length === 2)) mode = "masks";
      }
      if (plan.length === 2) mode = "both";
    } catch(e) {
      if (run === id) failure = errorMessage(e);
    } finally {
      if (run === id) { busy = false; progress = ""; }
    }
  }
</script>

<div class="refine">
  <fieldset disabled={busy}>
    <div class="row">
      <select aria-label="AI method" bind:value={selected} onchange={() => {mode = selected ? "both" : "views";path="";}}>
        {#each providers as p}<option value={p.id}>{p.name}</option>{/each}
        <option value="">Use PNG files</option>
      </select>
      <select aria-label="AI task" bind:value={mode} onchange={()=>path=""}>
        {#if provider}<option value="both">Views + clothing</option>{/if}
        <option value="views">1 · Missing views</option>
        <option value="masks">2 · Clothing masks</option>
      </select>
    </div>
    {#if mode !== "masks"}
      <input type="text" maxlength={600} aria-label="Hidden details" placeholder="Optional details · brown pouch on the back of the belt" bind:value={notes}/>
    {/if}
    <label><input type="checkbox" bind:checked={only}/> Only {directions[facing]} · keep original artwork and painted masks locked</label>
    {#if provider}
      <p>Send the eight-view guide and prompt to <b>{provider.baseUrl}</b> ({provider.model}). API charges may apply.</p>
      <button class="primary" disabled={!steps.length} onclick={()=>execute("generate")}><Sparkles size={14}/>Generate · {steps.length} {steps.length===1?"edit":"edits"}</button>
    {:else}
      {#if !providers.length}<p>For automatic edits, add OpenAI Images in <b>Settings → Image generation</b>.</p>{/if}
      <p>Or use an image editor with the exported PNG and prompt. Import its result for each step. Files stay local.</p>
      <div class="row">
        <button disabled={!steps.length} onclick={()=>execute("export")}><Download size={13}/>Export guide</button>
        <button disabled={!steps.length} onclick={()=>picker?.click()}><Upload size={13}/>Import {mode==="views"?"views":"masks"}</button>
      </div>
      <input type="file" bind:this={picker} hidden accept="image/png" aria-label="Import AI result" onchange={()=>{
        if (!picker) return; const file = picker.files?.[0]; picker.value=""; if (file) void execute("import",file);
      }}/>
    {/if}
    {#if !steps.length}<p>No editable angles in this selection. Choose another view or reset its mask.</p>{/if}
  </fieldset>
  {#if busy}<div class="row"><span role="status">{progress}</span><button onclick={stop}>Stop waiting</button></div>{/if}
  {#if showReport}
  {#if feedback}<strong role="status">{feedback}</strong>{/if}
  {#if path}<button title={path} onclick={()=>revealItemInDir(path).catch(e=>failure=errorMessage(e))}>Show guide and prompt</button>{/if}
  {#if failure}<div role="alert">{failure}</div>{/if}
  {#if warnings.length}<details open><summary>Review {warnings.length} warnings</summary>{#each warnings as warning}<p>{warning}</p>{/each}</details>{/if}
  {/if}
</div>

<style>
  .refine,fieldset { display:grid; gap:8px; min-width:0; }
  fieldset { padding:0; border:none; margin:0; }
  .refine { background:var(--sidebar); border:1px solid var(--border); border-radius:9px; padding:12px; }
  .row,label,button { display:flex; align-items:center; gap:7px; }
  .row > * { flex:1; min-width:0; }
  p,label,summary { color:var(--muted); font-size:11px; line-height:1.5; margin:0; overflow-wrap:anywhere; }
  b { color:var(--text); }
  input[type=checkbox] { margin:0; accent-color:var(--accent); }
  select,button,input[type=text] { box-sizing:border-box; height:30px; border-radius:6px; background:var(--preview); color:var(--text); border:1px solid var(--border); padding:0 8px; font:inherit; cursor:pointer; justify-content:center; }
  input[type=text] { cursor:text; width:100%; }
  button:hover,select:hover { border-color:var(--accent); }
  button:disabled { opacity:.5; cursor:default; }
  .primary { color:var(--bg); background:var(--accent); font-weight:700; }
  strong { color:var(--accent); }
  summary { cursor:pointer; color:var(--text); }
  [role=alert] { color:var(--danger,#ff9489); overflow-wrap:anywhere; }
</style>
