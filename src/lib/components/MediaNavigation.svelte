<script lang="ts">
  import { onMount, tick } from "svelte";
  import { Search, X, CornerDownLeft } from "lucide-svelte";
  import { mainTools, moreTools } from "$lib/studio-tools";
  let { onSelect, onClose, all }: { onSelect:(id:string)=>void; onClose:()=>void; all:boolean }=$props();
  let dialog: HTMLDialogElement;
  let input: HTMLInputElement;
  let query=$state("");
  let cursor=$state(0);
  const options=$derived([...(all || query ? mainTools : []), ...moreTools].filter(item=>
    (item.label+" "+item.id+" "+("detail" in item?item.detail:"")).toLowerCase().includes(query.trim().toLowerCase())));
  onMount(()=>{dialog.showModal(); input.focus();});
  async function navigate(e:KeyboardEvent) {
    if (!options.length) return;
    if(e.key==="Enter") { e.preventDefault(); onSelect(options[cursor].id); return; }
    if(!["ArrowDown","ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    cursor=(cursor+(e.key==="ArrowDown"?1:-1)+options.length)%options.length;
    await tick();
    dialog.querySelector(".highlight")?.scrollIntoView({block:"nearest"});
  }
</script>

<dialog aria-label="Find a tool" bind:this={dialog} oncancel={onClose} onclick={e=>{if(e.target===dialog)onClose();}}>
  <div class="wrap">
    <header><Search size={17}/><input bind:this={input} placeholder="Find a tool…" aria-label="Find a tool" bind:value={query} oninput={()=>cursor=0} onkeydown={navigate}/>
      <button onclick={onClose} aria-label="Close tools"><X size={17}/></button></header>
    <div class="options">
      {#each options as item,i}
        <button class:highlight={cursor===i} onpointermove={()=>cursor=i} onclick={()=>onSelect(item.id)}>
          <item.icon size={16}/><span>{item.label}</span>
          {#if "detail" in item}<small>{item.detail}</small>{/if}
          {#if item.key}<kbd>Ctrl / ⌘ {item.key}</kbd>{/if}
        </button>
      {:else}<p>No matching tools</p>{/each}
    </div>
    <footer>↑ ↓ to navigate <CornerDownLeft size={12}/> Open <span>Esc to close</span></footer>
  </div>
</dialog>

<style>
  dialog { width:min(520px,94vw); border-radius:14px; padding:0; border:1px solid var(--border-strong); background:var(--surface); color:var(--text); box-shadow:0 24px 60px #0005; }
  dialog::backdrop { background:#07090c99; }
  header,button,footer { display:flex; align-items:center; gap:10px; }
  header { padding:13px 17px; border-bottom:1px solid var(--border); }
  input,button { background:none; color:inherit; font:inherit; border:0; padding:0; }
  input { flex:1; height:32px; }
  button { cursor:pointer; font-size:13px; }
  .options { padding:7px; max-height:58vh; overflow:auto; }
  .options button { border-radius:7px; width:100%; padding:13px 11px; }
  .highlight { background:var(--selected); }
  .highlight :global(svg) { color:var(--accent); }
  small,kbd,footer,p { font:inherit; color:var(--muted); font-size:11px; }
  kbd,footer span { margin-left:auto; }
  footer,p { padding:12px 17px; border-top:1px solid var(--border); }
</style>
