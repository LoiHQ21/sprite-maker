<script lang="ts">
  import { Archive, ArchiveRestore, BookOpen, Check, ChevronsUpDown, FolderOpen, LoaderCircle,
    MessageSquare, PanelLeftClose, PanelLeftOpen, PenLine, Plus, Search, Settings2,
    SlidersHorizontal, Trash2, X, Layers, Grid2X2 } from "lucide-svelte";
  import { mainTools, moreTools } from "$lib/studio-tools";
  import MediaNavigation from "./MediaNavigation.svelte";
  import LogoMark from "$lib/components/LogoMark.svelte";
  import ConversationRenameDialog from "$lib/components/ConversationRenameDialog.svelte";
  import ArchivedChatsDialog from "$lib/components/ArchivedChatsDialog.svelte";
  import ProviderLogo from "$lib/components/ProviderLogo.svelte";
  import type { Conversation, Workspace, Worktree } from "$lib/types";

  let { workspaces, workspace, worktrees, conversations, selectedWorktreeId, selectedConversationId, runningConversationIds, activeView, onView, onWorktree, onAddWorktree, onProject, onAddProject, onConversation, onNewConversation, onRenameConversation, onArchiveConversation, onDeleteConversation, onListArchivedConversations, onRestoreConversation, onSettings, onManageProject }: {
    workspaces:Workspace[];workspace?:Workspace;worktrees:Worktree[];conversations:Conversation[];selectedWorktreeId?:string;selectedConversationId?:string;runningConversationIds:string[];activeView:string;
    onView:(view:string)=>void;onWorktree:(tree:Worktree)=>void;onAddWorktree:()=>void;onProject:(workspace:Workspace)=>void|Promise<void>;onAddProject:()=>void;onConversation:(conversation:Conversation)=>void|Promise<void>;onNewConversation:(worktree?:Worktree)=>void|Promise<void>;onRenameConversation:(conversation:Conversation,title:string)=>void|Promise<void>;onArchiveConversation:(conversation:Conversation)=>void|Promise<void>;onDeleteConversation:(conversation:Conversation)=>void|Promise<void>;onListArchivedConversations:()=>Promise<Conversation[]>;onRestoreConversation:(conversation:Conversation)=>void|Promise<void>;onSettings:()=>void;onManageProject:()=>void;
  }=$props();
  let viewport = $state(1440);
  let collapsed = $state<boolean>();
  const compact = $derived(collapsed ?? viewport <= 1100);
  let panel = $state<"projects"|"chats"|"more"|"all"|null>(null);
  let search = $state("");
  const current = $derived(worktrees.find(t=>t.id===selectedWorktreeId));
  const extra = $derived(moreTools.find(t=>t.id===activeView));
  const chatList = $derived(conversations.filter(item=>item.title.toLowerCase().includes(search.trim().toLowerCase())));
  function view(id:string) {
    panel=null;
    onView(id);
  }
  function shortcut(event:KeyboardEvent) {
    if (event.key==="Escape") panel=null;
    if ((event.metaKey||event.ctrlKey) && event.key.toLowerCase()==="k" && workspace && !document.querySelector("dialog[open], .backdrop")) {
      event.preventDefault();
      panel="all";
    }
  }
  let renameTarget=$state<Conversation>();
  let renaming=$state(false);
  let archiveOpen=$state(false);
  let archivedConversations=$state<Conversation[]>([]);
  let loadingArchive=$state(false);
  let restoringId=$state<string>();
  let deletingId=$state<string>();
  async function rename(title:string){if(!renameTarget)return;renaming=true;try{await onRenameConversation(renameTarget,title);renameTarget=undefined;}finally{renaming=false;}}
  async function openArchive(){archiveOpen=true;loadingArchive=true;try{archivedConversations=await onListArchivedConversations();}finally{loadingArchive=false;}}
  async function restoreArchived(conversation:Conversation){restoringId=conversation.id;try{await onRestoreConversation(conversation);archivedConversations=archivedConversations.filter(item=>item.id!==conversation.id);if(!archivedConversations.length)archiveOpen=false;}finally{restoringId=undefined;}}
  async function deleteArchived(conversation:Conversation){deletingId=conversation.id;try{await onDeleteConversation(conversation);archivedConversations=archivedConversations.filter(item=>item.id!==conversation.id);if(!archivedConversations.length)archiveOpen=false;}finally{deletingId=undefined;}}
</script>

<svelte:window bind:innerWidth={viewport} onkeydown={shortcut}/>

<aside class="sidebar" class:compact>
  <div class="brand">
    {#if !compact}<span class="logo"><LogoMark size={25}/></span><strong>Sprite Studio</strong>{/if}
    <button class="icon" onclick={()=>collapsed=!compact} title={compact?"Expand sidebar":"Collapse sidebar"}>
      {#if compact}<PanelLeftOpen size={18}/>{:else}<PanelLeftClose size={16}/>{/if}
    </button>
  </div>
  <button class="switch" onclick={()=>panel="projects"} title={workspace?.name ?? "Projects"} aria-label="Switch project or collection">
    <FolderOpen size={16}/>
    {#if !compact}<span><b>{workspace?.name ?? "Projects"}</b><small>{current?.name ?? "Choose a folder"}</small></span><ChevronsUpDown size={13}/>{/if}
  </button>
  <nav aria-label="Studio tools">
    {#each mainTools as item,i}
      {#if i===3}<div class="divider"></div>{/if}
      {#if workspace || item.id==="home"}
        <button class:active={activeView===item.id} aria-current={activeView===item.id?"page":undefined} aria-label={item.label}
          title={item.label+(item.key?" · Ctrl/⌘ "+item.key:"")} onclick={()=>view(item.id)}>
          <item.icon size={16}/>{#if !compact}<span>{item.label}</span>{/if}
          {#if item.id==="chat"&&runningConversationIds.length}<LoaderCircle class="running" size={14}/>{/if}
        </button>
      {/if}
    {/each}
    {#if workspace}
      <button aria-label="More tools" title="More tools · Ctrl/⌘ K" class:active={!!extra} onclick={()=>panel="more"}>
        <Grid2X2 size={16}/>{#if !compact}<span>{extra?.label??"More tools"}</span>{#if !extra}<kbd>{typeof navigator!=="undefined"&&navigator.platform.includes("Mac")?"⌘":"Ctrl"} K</kbd>{/if}{/if}
      </button>
    {/if}
  </nav>
  <footer>
    {#if workspace}
      <button aria-label="Chat history" title="Chat history" onclick={()=>{search="";panel="chats";}}><MessageSquare size={16}/>{#if !compact}<span>Chat history</span><small>{conversations.length}</small>{/if}</button>
    {/if}
    <button title="Guide" class:active={activeView==="guide"} onclick={()=>view("guide")}><BookOpen size={16}/>{#if !compact}Guide{/if}</button>
    <button title="Settings" onclick={onSettings}><SlidersHorizontal size={16}/>{#if !compact}Settings{/if}</button>
  </footer>
</aside>

{#if panel==="projects" || panel==="chats"}
  <div class="shade" role="presentation" onclick={e=>{if(e.target===e.currentTarget)panel=null;}}>
    <div class="drawer" role="dialog" aria-modal="true" aria-label={panel==="projects"?"Projects":"Chat history"}>
      <header><strong>{panel==="projects"?"Projects":"Chat history"}</strong><button class="icon" onclick={()=>panel=null} title="Close"><X size={16}/></button></header>
      {#if panel==="projects"}
        <button class="action" onclick={()=>{panel=null;onAddProject();}}><Plus size={16}/> New or open project</button>
        {#each workspaces as project}
          <button class:active={project.id===workspace?.id} title={project.path} onclick={()=>{panel=null;if(project.id!==workspace?.id)void onProject(project);else view("home");}}>
            <FolderOpen size={16}/><span>{project.name}<small>{project.path}</small></span>
            {#if project.id===workspace?.id}<Check size={14}/>{/if}
          </button>
        {/each}
        {#if workspace}
          <button onclick={()=>{panel=null;onManageProject();}}><Settings2 size={16}/> Manage {workspace.name}</button>
          <h3>Collections</h3>
          <p>Keep a character’s views, gear and animations together. General shows the whole project.</p>
          {#each worktrees as tree}
            <button class:active={tree.id===current?.id} onclick={()=>{panel=null;if(tree.id!==current?.id)onWorktree(tree);}}>
              <Layers size={15}/><span>{tree.name}</span><small>{tree.kind}</small>
            </button>
          {/each}
          <button onclick={()=>{panel=null;onAddWorktree();}}><Plus size={15}/> New collection</button>
        {/if}
      {:else}
        <button class="action" onclick={()=>{panel=null;onNewConversation();}}><Plus size={15}/> New chat</button>
        <label><Search size={14}/><input bind:value={search} placeholder="Search chats" aria-label="Search chats"/></label>
        {#each chatList as conversation}
          <div class="chat">
            <button class:active={selectedConversationId===conversation.id} onclick={()=>{panel=null;onConversation(conversation);}}>
              <ProviderLogo providerId={conversation.provider} size={15}/>
              <span>{conversation.title}<small>{worktrees.find(t=>t.id===conversation.worktreeId)?.name??"General"}</small></span>
              {#if runningConversationIds.includes(conversation.id)}<LoaderCircle class="running" size={14}/>{/if}
            </button>
            <button class="icon" onclick={()=>renameTarget=conversation} title="Rename"><PenLine size={13}/></button>
            <button class="icon" onclick={()=>onArchiveConversation(conversation)} title="Archive"><Archive size={13}/></button>
            <button class="icon danger" onclick={()=>onDeleteConversation(conversation)} title="Delete permanently"><Trash2 size={13}/></button>
          </div>
        {:else}<p>{search?"No matching chats":"No chats yet."}</p>{/each}
        <button onclick={()=>{panel=null;void openArchive();}}><ArchiveRestore size={15}/> Archived chats</button>
      {/if}
    </div>
  </div>
{:else if panel}
  <MediaNavigation all={panel==="all"} onSelect={view} onClose={()=>panel=null}/>
{/if}

{#if renameTarget}<ConversationRenameDialog conversation={renameTarget} busy={renaming} onRename={rename} onClose={()=>renameTarget=undefined}/>{/if}
{#if archiveOpen}<ArchivedChatsDialog conversations={archivedConversations} {worktrees} loading={loadingArchive} {restoringId} {deletingId} onRestore={restoreArchived} onDelete={deleteArchived} onClose={()=>archiveOpen=false}/>{/if}

<style>
  .sidebar { width:208px; flex-shrink:0; height:100%; background:var(--sidebar); border-right:1px solid var(--border); padding:0 12px 12px; display:flex; flex-direction:column; user-select:none; }
  .compact { width:64px; padding:0 10px 10px; }
  .brand,header,.chat,label,button { display:flex; gap:10px; align-items:center; min-width:0; }
  .brand { height:66px; flex-shrink:0; padding:0 3px; gap:8px; letter-spacing:-.035em; }
  .logo { background:#14151c; border:1px solid #3b3f4a; display:grid; place-items:center; border-radius:9px; width:32px; height:32px; }
  .brand button,header button { margin-left:auto; }
  button { border:0; width:100%; text-align:left; background:transparent; font:inherit; font-size:13px; font-weight:500; color:var(--muted); padding:0 12px; min-height:37px; border-radius:8px; cursor:pointer; transition:background .12s; }
  button :global(svg) { flex-shrink:0; }
  button:hover { background:var(--surface-hover); color:var(--text); }
  button.active { background:var(--accent-dim); color:var(--accent); font-weight:600; }
  button.icon { width:28px; min-height:28px; padding:0; justify-content:center; flex-shrink:0; }
  button span,small { display:block; min-width:0; flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  button.switch { height:55px; flex-shrink:0; border:1px solid var(--border); background:var(--surface); margin-bottom:16px; }
  button.switch:hover { border-color:var(--border-strong); }
  b { color:var(--text); font-weight:600; }
  small,kbd,p { color:var(--faint); font:inherit; font-size:11px; }
  span small { margin-top:3px; }
  button>small { flex:initial; }
  nav,footer { display:flex; gap:3px; flex-direction:column; }
  nav { overflow-y:auto; flex:1; padding-bottom:10px; }
  footer,.divider { border-top:1px solid var(--border); }
  footer { padding-top:10px; }
  .divider { margin:10px; }
  .compact button { justify-content:center; padding:0; margin-inline:auto; }
  .compact :global(.running) { display:none; }
  .shade { position:fixed; inset:0; z-index:36; background:#0809107a; }
  .drawer { height:100%; width:min(340px,90vw); background:var(--sidebar); padding:18px; overflow-y:auto; box-shadow:0 20px 70px #0003; }
  header { margin-bottom:15px; padding-left:8px; font-size:17px; }
  h3 { margin:24px 8px 6px; padding-top:20px; border-top:1px solid var(--border); font-size:14px; }
  p { color:var(--muted); margin:7px 8px 14px; font-size:12px; line-height:1.6; }
  .drawer button:not(.icon) { min-height:41px; padding:10px; }
  .action { background:var(--accent); color:var(--bg); justify-content:center; margin-bottom:16px; font-weight:650; }
  .chat { gap:1px; margin-bottom:3px; }
  .danger:hover { color:#ea766e; }
  label { background:var(--bg); padding:10px; border:1px solid var(--border); border-radius:8px; margin-bottom:12px; color:var(--faint); }
  input { font:inherit; font-size:13px; width:100%; border:0; background:none; color:var(--text); }
  :global(.running) { animation:spin 1s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  @media (max-height:780px) {
    .brand { height:54px; }
    button.switch { margin-bottom:10px; height:48px; }
    .divider { margin:7px; }
    nav button, footer button { min-height:34px; }
  }
</style>
