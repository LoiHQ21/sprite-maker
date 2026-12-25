<script lang="ts">
  import { ArrowRight, ChevronRight, Clapperboard, FileImage, FolderOpen, ImagePlus, Layers, Plus, Settings2, WandSparkles } from "lucide-svelte";
  import { assetUrl } from "$lib/api";
  import { buildSpriteGroups, type SpriteGroup } from "$lib/sprite-groups";
  import type { Workspace, Worktree, Animation, Asset } from "$lib/types";
  import StudioScene from "./StudioScene.svelte";
  let { workspace, workspaces, collection, assets, animations, onView, onProject, onAdd, onManage,
    onImport, onOpen, onNewChat, onDraft, onCollection }: {
    workspace?: Workspace; workspaces: Workspace[]; collection?: Worktree; assets: Asset[]; animations: Animation[];
    onView:(id:string)=>void; onProject:(project:Workspace)=>void; onAdd:(open:boolean)=>void; onManage:()=>void;
    onImport:()=>void; onOpen:(group:SpriteGroup)=>void; onNewChat:()=>void; onDraft:(text:string, style:string)=>void; onCollection:()=>void;
  } = $props();
  const recent = $derived(buildSpriteGroups(assets,animations)
    .sort((a,b)=>b.preview.createdAt.localeCompare(a.preview.createdAt)).slice(0,8));
  const ideas = [
    { name:"Forest courier", style:"pixel-rpg", detail:"Character", prompt:"/sprite A tiny forest courier with a leafy green coat and a messenger bag. Side view, 64×64 pixel RPG character, standing, full body, transparent background." },
    { name:"Bone wanderer", style:"dark-fantasy-pixel", detail:"Character", prompt:"/sprite A wandering skeleton knight in a straw hat and bronze armor. Worn leather gloves and a crimson scarf. Dark fantasy pixel art, 64×64, full body, three-quarter view on a transparent background." },
    { name:"Cloud mage", style:"cozy-chibi", detail:"Character", prompt:"/sprite A little cloud mage with a violet hat and a star-tipped staff. Soft chibi pixel art with warm highlights, full body, front-facing, 64×64 on a transparent background." },
    { name:"Arcade pilot", style:"neon-synth", detail:"Character", prompt:"/sprite A retro space pilot with cyan flight goggles and a magenta scarf, front-facing idle pose, neon pixel art, 64×64 transparent background." },
  ];
</script>

<div class="home">
  <div class="wrap">
    {#if workspace}
      <header>
        <div><small>{collection?.kind==="general"?"Project":collection?.name??"Project"}</small><h1>{workspace.name}</h1></div>
        <button class="plain" onclick={onManage}><Settings2 size={15}/> Project settings</button>
        <button class="primary" onclick={onNewChat}><Plus size={16}/> New creation</button>
      </header>
      <div class="top">
        <div class="hero">
          <StudioScene/>
          <div class="copy">
            <small>Turntable</small>
            <h2>See every angle</h2>
            <p>Rotate, dress and animate a character. Try Pip or load your own sprite views.</p>
            <button onclick={()=>onView("turntable")}>Open turntable <ArrowRight size={15}/></button>
          </div>
        </div>
        <section class="quick">
          <button onclick={onImport}><i><ImagePlus size={18}/></i><span>Import artwork<em>Bring in images or a sheet</em></span><ChevronRight size={15}/></button>
          <button onclick={()=>onView("animate")}><i><Clapperboard size={18}/></i><span>Animate sprites<em>Arrange frames and set timing</em></span><ChevronRight size={15}/></button>
          <button onclick={()=>onView("sheets")}><i><FileImage size={18}/></i><span>Build a sprite sheet<em>Pack and export game assets</em></span><ChevronRight size={15}/></button>
        </section>
      </div>
      {#if recent.length}
        <div class="heading"><h2>Recent work</h2><button onclick={()=>onView("sprites")}>All sprites <ArrowRight size={14}/></button></div>
        <div class="assets">
          {#each recent as item}
            <button onclick={()=>onOpen(item)}>
              <div class="preview"><img src={assetUrl(item.preview.path)} alt=""/></div>
              <span>{item.name}<em>{item.frames.length>1?item.frames.length+" frames":item.preview.width+" × "+item.preview.height+" px"}</em></span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="heading"><h2>Start with a prompt</h2><button onclick={()=>onView("arts")}>Art styles <ArrowRight size={14}/></button></div>
        <div class="assets ideas">
          {#each ideas as item}
            <button onclick={()=>onDraft(item.prompt, item.style)} title="Edit this prompt in Create">
              <div class="preview"><img src={"/style-presets/"+item.style+".webp"} alt=""/></div>
              <span>{item.name}<em>{item.detail} · Edit prompt</em></span><WandSparkles size={14}/>
            </button>
          {/each}
        </div>
      {/if}
      <div class="links">
        <button onclick={onCollection}><Layers size={16}/> New collection</button>
        <button onclick={()=>onView("guide")}>Read the guide <ArrowRight size={14}/></button>
      </div>
    {:else}
      <div class="hero intro">
        <StudioScene/>
        <div class="copy">
          <small>Sprite Studio</small>
          <h1>Start a project</h1>
          <p>Choose a local folder for your sprites and animations. You can try the sample robot without setting up an AI provider.</p>
          <button onclick={()=>onAdd(false)}><Plus size={15}/> New project</button>
          <button class="secondary" onclick={()=>onAdd(true)}><FolderOpen size={15}/> Open folder</button>
        </div>
      </div>
      {#if workspaces.length}
        <div class="heading"><h2>Recent projects</h2></div>
        <div class="quick">
          {#each workspaces as item}
            <button onclick={()=>onProject(item)}><FolderOpen size={16}/><span>{item.name}<em>{item.path}</em></span><ChevronRight size={15}/></button>
          {/each}
        </div>
      {:else}
        <div class="links"><button onclick={()=>onView("guide")}>Read the guide <ArrowRight size={14}/></button></div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .home { height:100%; overflow:auto; }
  .wrap { width:min(1220px,100%); margin:auto; padding:clamp(26px,3.3vw,52px); }
  header,.heading,.links,button,.top { display:flex; align-items:center; gap:10px; }
  header { margin-bottom:26px; }
  header div { margin-right:auto; min-width:0; }
  h1,h2,p { margin:0; }
  h1,span,em,small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  h1 { font-size:29px; letter-spacing:-.045em; line-height:1.2; }
  h2 { font-size:17px; letter-spacing:-.03em; }
  small { display:block; text-transform:uppercase; font-size:10px; font-weight:700; line-height:1.4; color:var(--muted); letter-spacing:.13em; margin-bottom:6px; }
  button { font:inherit; font-size:12px; background:none; border:0; border-radius:8px; padding:0; color:var(--muted); cursor:pointer; font-weight:550; }
  button:hover { color:var(--text); }
  button :global(svg) { flex-shrink:0; }
  .plain,.primary,.hero button { padding:0 15px; height:36px; }
  .plain,.quick,.assets button { border:1px solid var(--border); background:var(--sidebar); }
  .primary { background:var(--accent); color:var(--bg); }
  .primary:hover { filter:brightness(1.08); color:var(--bg); }
  .top { align-items:stretch; gap:16px; }
  .hero { position:relative; flex:1; min-width:0; color:white; border-radius:14px; overflow:hidden; display:flex; align-items:center; }
  .copy { position:relative; padding:clamp(22px,2.3vw,38px); }
  .hero h2 { font-size:clamp(21px,2.1vw,30px); letter-spacing:-.04em; }
  .hero small { color:#ffda98; margin-bottom:11px; }
  p { color:#e1e2f3; font-size:13px; line-height:1.55; max-width:46%; margin:9px 0 20px; }
  .hero button { background:#fcf9fe; color:#1c2131; display:inline-flex; }
  .hero button:hover { background:#e9ecff; }
  .quick { border-radius:14px; padding:8px 16px; display:grid; }
  .top .quick { flex:0 0 32%; min-width:265px; }
  .quick button { padding:14px 3px; border-radius:0; min-width:0; }
  .quick button+button { border-top:1px solid var(--border); }
  .quick i { width:36px; height:36px; flex-shrink:0; display:grid; place-items:center; border-radius:9px; background:#8c88f120; color:#a8a4fa; }
  .quick button:nth-child(2) i { background:#5cbfc220; color:#5cbfc2; }
  .quick button:nth-child(3) i { background:#e5ac5820; color:#e5ac58; }
  span { min-width:0; flex:1; text-align:left; font-size:13px; color:var(--text); }
  em { display:block; margin-top:5px; font-size:11px; color:var(--muted); font-weight:400; font-style:normal; }
  .heading,.links { justify-content:space-between; margin:32px 0 14px; }
  .assets { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; }
  .assets button { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:0; border-radius:11px; text-align:left; overflow:hidden; }
  .assets span { padding:13px 14px; }
  .assets :global(svg) { margin-right:15px; }
  .preview { grid-column:1/-1; display:grid; place-items:center; height:clamp(100px,15vh,155px); background:repeating-conic-gradient(var(--checker) 0 25%,var(--preview) 0 50%) 0 0/18px 18px; }
  .preview img { width:100%; height:100%; object-fit:contain; image-rendering:pixelated; min-height:0; }
  .ideas .preview { background:#202333; }
  .ideas img { object-fit:cover; object-position:50% 32%; image-rendering:auto; }
  .assets button:hover,.plain:hover { border-color:var(--border-strong); background:var(--surface); }
  .quick button:hover span,.links button:hover { color:var(--accent); }
  .links { border-top:1px solid var(--border); padding-top:18px; }
  .intro { margin-top:7vh; min-height:clamp(270px,36vh,440px); }
  .intro .copy { width:100%; padding:5%; }
  .intro p { max-width:min(390px,47%); font-size:14px; }
  .intro h1 { font-size:36px; }
  .intro .secondary { background:#18182eaa; color:white; border:1px solid #ffffff50; margin-left:6px; }
  .intro .secondary:hover { background:#18182e; }
</style>
