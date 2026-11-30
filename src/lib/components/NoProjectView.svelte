<script lang="ts">
  import { Check, FolderPlus, Settings2, Sparkles } from "lucide-svelte";
  import { readyAgentProviders } from "$lib/provider-setup";
  import type { ProviderStatus } from "$lib/types";

  let { providers = [], onAdd, onSettings }: {
    providers?: ProviderStatus[];
    onAdd: () => void;
    onSettings: () => void;
  } = $props();

  const readyProviders = $derived(readyAgentProviders(providers));
  const providerReady = $derived(readyProviders.length > 0);
</script>

<section>
  <div class="mark"><Sparkles size={22}/></div>
  <h1>Get started with Sprite Studio</h1>
  <p class="lede">Two things are needed before you can generate game art.</p>
  <ol>
    <li class:done={providerReady}>
      <span class="step">{#if providerReady}<Check size={14}/>{:else}1{/if}</span>
      <div>
        <strong>Connect an AI tool</strong>
        {#if providerReady}
          <p>{readyProviders.map(provider => provider.name).join(", ")} {readyProviders.length === 1 ? "is" : "are"} installed and ready.</p>
        {:else}
          <p>Sprite Studio does not include its own AI. It drives a command-line tool that you install and sign in to yourself: Codex, Cursor, or Antigravity. None is ready on this computer yet.</p>
          <button class="primary" onclick={onSettings}><Settings2 size={14}/>Open provider settings</button>
        {/if}
      </div>
    </li>
    <li>
      <span class="step">2</span>
      <div>
        <strong>Add a project folder</strong>
        <p>A project is a normal folder on your disk. Your chats, sprites, animations, and exports are kept there.</p>
        <button class:primary={providerReady} onclick={onAdd}><FolderPlus size={14}/>Add project</button>
      </div>
    </li>
  </ol>
</section>

<style>
  section{height:100%;overflow:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--bg);padding:32px}
  .mark{width:44px;height:44px;border:1px solid var(--border-strong);border-radius:10px;background:var(--surface);color:var(--accent);display:grid;place-items:center}
  h1{font-size:24px;letter-spacing:-.035em;margin:18px 0 8px;text-align:center}
  .lede{color:var(--muted);font-size:12px;line-height:1.6;margin:0 0 22px;text-align:center}
  ol{list-style:none;margin:0;padding:0;width:min(520px,100%);display:flex;flex-direction:column;gap:10px}
  li{display:grid;grid-template-columns:28px minmax(0,1fr);gap:13px;border:1px solid var(--border);border-radius:10px;background:var(--surface);padding:16px}
  .step{width:26px;height:26px;border:1px solid var(--border-strong);border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:650;color:var(--muted)}
  li.done .step{border-color:var(--accent);color:var(--accent)}
  li strong{display:block;font-size:13px;margin-top:4px}
  li p{color:var(--muted);font-size:12px;line-height:1.6;margin:6px 0 0}
  button{height:34px;margin-top:12px;border:1px solid var(--border-strong);border-radius:7px;background:var(--bg);color:var(--text);display:inline-flex;align-items:center;gap:7px;padding:0 12px;font:inherit;font-size:11px;font-weight:650;cursor:pointer}
  button:hover{border-color:var(--accent)}
  button.primary{border-color:var(--accent);background:var(--accent);color:#111}
</style>
