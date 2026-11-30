# UI inventory

Every screen and dialog in Sprite Studio as of 30 November 2026 (version 0.3.3, branch `claude/laughing-carson-ls54a3`), with what it's for and what's hard about it. The point is to plan UI improvements from one shared picture.

The screenshots come from the real interface running in a browser with a fake backend and a made-up sample project ("Knight Quest"). Images live in [`docs/ui/`](../ui/). Problems marked ⚠ are also tracked in [usability notes](usability-notes.md).

Contents: [Shell](#1-shell-and-navigation) · [Chat](#2-chat) · [Settings](#3-settings) · [Media Gallery](#4-media-gallery) · [Animations](#5-animations-editor) · [Rig](#6-rig) · [Other tabs](#7-other-media-gallery-tabs) · [Libraries](#8-libraries) · [Unreachable UI](#9-unreachable-ui) · [Cross-cutting problems](#10-cross-cutting-problems) · [Ideas](#11-improvement-ideas-to-discuss)

---

## 1. Shell and navigation

The window is a fixed **left sidebar** plus a **main area**. The sidebar has, top to bottom:

- **New Chat**. It turns into **Back to chat** when you're on any other screen.
- **Media Gallery**, **Guide**, **Skills**, **Arts**.
- **Projects**: each project with its chats. The open project has **+** (new chat) and a gear (project settings). Rename, archive, and delete for a chat appear only on hover.
- **Archived chats** and **Settings** at the bottom.

Problems:

- One item changes its label and meaning ("New Chat" / "Back to chat").
- "Media Gallery" is really the whole workbench (editing, rigging, exporting), not a gallery.
- Navigation (Chat, Media Gallery) and libraries (Guide, Skills, Arts) are mixed in one list.
- Chat actions are hidden until hover.

### 1.1 Start screen (no project open)

![Start screen](../ui/01-start.webp)

A two-step checklist: connect an AI tool, then add a project folder. Added in this fork; it works.

### 1.2 Add a project

![Add project dialog](../ui/02-add-project.webp)

**New project** (name plus an empty folder) or **Open folder** (an existing project folder).

- The difference between New project and Open folder isn't explained.

### 1.3 Project settings (gear next to the project)

![Project settings](../ui/13-project-settings.webp)

Rename, **Create backup…**, **Restore backup…**, **Remove from app** (files stay), **Delete files…** (deletes the folder).

- "Remove from app" and "Delete files…" sit side by side; the second is destructive and looks almost the same.

### 1.4 Archived chats and Rename chat

![Archived chats](../ui/14-archived-chats.webp)
![Rename chat](../ui/15-rename-chat.webp)

Simple and clear.

---

## 2. Chat

The main way to make things. Header: chat title, AI tool and status, **Debug log**. Bottom: references strip, the **Source** chip (the sprite being worked on), the chat-settings bar, and the text box with attach, refine, and send.

### 2.1 Empty chat

![Empty chat](../ui/03-chat-empty.webp)

"Ready to make something?" with three starters: Create sprites, Animate, Build a pack. Each fills in an example prompt.

- The **Animate** starter can't work in a new chat: it needs a sprite first.

### 2.2 Slash commands (type `/`)

![Slash menu](../ui/04-chat-slash.webp)

`/animate`, `/rig`, `/sprite`, `/character`, `/effect`, `/pack`.

- Descriptions use internal words: "Route the request through the ImageGen character harness".
- The best two paths have no command: AI-drawn frames (a strip) and a rig-ready parts character. ⚠

### 2.3 Chat with results

![Chat with results](../ui/05-chat-history.webp)

Result cards play the animation and offer **Edit animation** or **Open sprite**, and **Export**.

- Works well. The Source chip is easy to miss, yet it decides which sprite `/animate` uses.

### 2.4 Chat settings (bar above the text box)

![Provider tab](../ui/06-chat-settings-provider.webp)
![Style tab](../ui/07-chat-settings-style.webp)
![Animation tab](../ui/08-chat-settings-animation.webp)
![Generation tab](../ui/09-chat-settings-generation.webp)
![Generation help](../ui/10-chat-settings-help.webp)

A popover with four tabs, each saying what a new chat starts with (added in this fork). The bar's summary ("Codex · Pixel RPG · Mid 128×128 · Rig") is a good at-a-glance view.

- **Provider:** Codex defaults to "xhigh" reasoning, which makes everything slow. ⚠ The capability chips ("Multi-ref", "Structured", "Alpha") are jargon.
- **Animation:** Rig / Polish / Redraw with one line each; nothing explains that Rig on a single image warps the picture. ⚠
- **Generation:** "Image API" appears twice (heading and label). Frame range fields show even for still images.
- The **?** help covers only Generation.

### 2.5 A failed animation

![Failed animation in chat](../ui/11-chat-rig-failed.webp)

Since this fork: the failure stays in the chat, marked Failed, with what to try. The error pop-up stays until closed.

### 2.6 Chat with no AI tool ready

![No AI tool](../ui/12-chat-no-provider.webp)

A setup card naming the missing tool, with a button to Settings. Added in this fork.

---

## 3. Settings

![Providers](../ui/16-settings-providers.webp)
![Image generation](../ui/17-settings-image.webp)
![Project art](../ui/18-settings-project-art.webp)
![Appearance](../ui/19-settings-appearance.webp)
![General](../ui/20-settings-general.webp)

Grouped into **Defaults for new chats** (Providers, Project art) and **Setup** (Image generation, Appearance, General), with a hint under each item (added in this fork).

- **Image generation** is dense: built-in CLI image models, "bring your own" APIs (Grok, Gemini, a "Midjourney gateway"), and a form for custom endpoints, all on one page.
- The art style can be set in three places: Settings → Project art, the Arts library, and Chat settings → Style.
- No defaults for animation mode or generation size. ⚠

---

## 4. Media Gallery

A header with **ten tabs**: Sprites, References, Animations, Rig, Sessions, Terrain, VFX, Sheets, Packs, Playground. All show even in an empty project. ⚠

### 4.1 Sprites

![Sprites](../ui/21-sprites.webp)

The library: filter by category or pack, search, import images ("Import to" picks the folder). Animation frames are grouped into one card. Each card has delete and "more" icons.

### 4.2 Sprite viewer (click a sprite)

![Sprite viewer](../ui/22-sprite-viewer.webp)

Full-size view with zoom, details, **Animate in chat**, **Download sprite**, **Reveal on disk**.

### 4.3 Asset inspector (right panel after closing the viewer)

![Asset inspector](../ui/23-sprite-inspector.webp)

Rename, file details, location, **Set as character anchor**, **Flip to canonical (W)**, the facing check, the **character profile** (palette, fingerprint, rig; refresh, export, import), versions, **Remove from project**.

- Almost every label is jargon: anchor, canonical (W), dHash, character profile.
- Nothing says why you'd set an anchor, or that several tools need one. ⚠
- The inspector only appears after you close the viewer, so the two are easy to confuse.

### 4.4 Set as character anchor

![Promote anchor](../ui/24-promote-anchor.webp)

Pick a "game view preset" (side platformer, top-down, isometric, RTS oblique) and whether to auto-orient to the "canonical facing".

### 4.5 Animate dialog (viewer → Animate in chat)

![Animate dialog](../ui/25-animate-dialog.webp)

Suggested motions, a free-text description, the animation mode, and a link to the Rig editor. **Continue in chat** sends it.

- It says "Source master" and "deterministic rig" but not what will happen or how long it takes. ⚠
- It offers no choice between moving the picture (rig) and redrawing frames (strip). ⚠
- It doesn't warn when the sprite isn't side view. ⚠

### 4.6 References

![References](../ui/26-references.webp)

Reference images by category; the checkbox on each attaches it to the current chat.

- The checkbox meaning ("Use in this chat") is only in a tooltip.

---

## 5. Animations editor

![Animations editor](../ui/27-animations.webp)

Left: the animation list and motion templates. Centre: playback with name, FPS, loop, zoom, onion skin, and an "Open rig" chip. Bottom: the timeline and an "Add frame" tray.

The toolbar has ten controls: **Format**, **New**, **Save template**, **Align**, a quality score, **Pack**, **Accept**, **Save**, **GIF**, **Export**.

- **Align** opens all the frame tools (Align, Character, Production, Regen), not just alignment.
- The quality button shows only a number ("82").
- **Format** is far from **Export**, which uses it.
- Disabled buttons (Pack, GIF, Export) don't say why. ⚠

### 5.1 Quality report

![Quality](../ui/28-quality.webp)

Scores (Character, Motion, Alignment, Prop proxy, Loop, Alpha), size contract status, **Auto-fix**, **Autonomous retry**, **Repair weak frames**, and a list of warnings linked to frames.

- "Prop proxy", "Native diagnostic score", and "size contract" aren't explained.

### 5.2 Frame tools

![Align](../ui/29-tools-align.webp)
![Character](../ui/30-tools-character.webp)
![Production](../ui/31-tools-production.webp)
![Production, pipeline part](../ui/32-tools-production-pipeline.webp)
![Regen](../ui/33-tools-regen.webp)

About thirty controls in four sections:

- **Align:** one-pixel nudges, ghosts, copy or reset offsets, size contract status.
- **Character:** direction set (4- or 8-way, mirror E from W), motion batch (13 motions), check character contract. All switched off without a worktree. ⚠
- **Production:** harden options and **Run production harden**, palette, clean alpha, snap offsets. Then a **Pipeline** group: Normalize to anchor, Import strip, Import video, Fix contract, Auto-fix contract, Finalize AI strip.
- **Regen:** region mask (rectangle or brush), optional prompt, **Regen region**, and the eraser.

Problems:

- Grouped by internal concept, not by task ("my frames jitter", "I have a strip image").
- Jargon throughout.
- **Import strip** and **Import video**, ways to *make* an animation, are hidden at the bottom of a *cleanup* panel. ⚠

### 5.3 Save template and apply template

![Save template](../ui/34-save-template.webp)
![Apply template](../ui/35-apply-template.webp)

Save an animation's motion with a description, frame policy, guidance, and "negative constraints"; apply it to another sprite, which prepares a chat request.

### 5.4 Import sprite strip

![Import strip](../ui/36-import-strip.webp)

After picking an image: detected frame count and confidence, frame count, split layout.

- The dialog is labelled **"CONTRACT RETRY"**; it's reused from the contract-retry flow.
- "Profile (alpha gutters)" is jargon.

### 5.5 Import video

![Import video](../ui/37-import-video.webp)

A four-step wizard: video, FPS, extract, choose which frames to keep.

---

## 6. Rig

![Rig points](../ui/38-rig-points.webp)
![Rig bones](../ui/39-rig-bones.webp)
![Rig poses](../ui/40-rig-poses.webp)

Three columns. Left: rig list, name, body type, FPS, loop, source sprite, **Rig check**. Centre: the sprite with points and capsules, and below it **Auto place**, **Ask AI** (with AI tool and motion fields), zoom, **Preview**. Right: **Points**, **Bones**, **Poses** tabs. Top: **New**, **Save**, delete, **Polish with AI**, **Render animation**.

- **Ask AI** replaces the whole skeleton, including points you placed. ⚠
- AI skeletons are cluttered (about 27 points, duplicate names). ⚠
- Nothing says whether this sprite will rig well (side view, separated limbs).
- The Poses tab is a grid of numbers per bone; hard to use without a visual handle.

---

## 7. Other Media Gallery tabs

### 7.1 Sessions

![Sessions](../ui/41-sessions.webp)

History of harden, motion batch, and contract-retry runs. Useful to few; doesn't need a top-level tab.

### 7.2 Terrain

![Terrain](../ui/42-terrain.webp)

Slice a tileset atlas and export a Godot 4 TileSet, with optional 9- or 47-tile auto-connect rules. Godot-specific and dense.

### 7.3 VFX

![VFX](../ui/43-vfx.webp)

Nine effects drawn on your computer, plus "Create with ImageGen" (runs in chat).

### 7.4 Sheets

![Sheets](../ui/44-sheets.webp)

Build versioned sprite sheets from an animation, with layout, padding, scale, pivot, and metadata format.

- It overlaps with **Export** in the Animations editor; the difference (versioned revisions and layout options) isn't obvious.

### 7.5 Packs

![Packs](../ui/45-packs.webp)

Sets made with `/pack`.

### 7.6 Playground

![Playground](../ui/46-playground.webp)

Walk the animated character around a small room with the keyboard; adjust speed, scale, FPS, zoom.

---

## 8. Libraries

![Guide](../ui/47-guide.webp)
![Skills](../ui/48-skills.webp)
![Add skill](../ui/49-skills-add.webp)
![Arts](../ui/50-arts.webp)
![Add art](../ui/51-arts-add.webp)

- **Guide:** the built-in manual, English or Italian.
- **Skills:** standing instructions added to every request; three built in, add your own.
- **Arts:** twenty built-in art styles plus your own (reference image and style prompt). The selected one is the project default, the same setting as Settings → Project art.

---

## 9. Unreachable UI

- **New worktree dialog** (`WorktreeDialog.svelte`): built and wired to `createWorktree` in `src/routes/+page.svelte`, but nothing opens it. Without it, six features stay switched off. ⚠
- **`WorktreeExplorer.svelte`**: not used anywhere.

---

## 10. Cross-cutting problems

1. **Two workspaces with no bridge.** Chat is where things start; Media Gallery is a ten-tab workbench. Moving between them depends on result-card buttons and the "New Chat / Back to chat" item.
2. **Organised by internal concept, not by task.** Tools are grouped as Align, Character, Production, Regen, with names like harden, contract, normalize, canonical, master, anchor. A user thinks "make it walk", "stop the jitter", "export for Godot".
3. **Hidden prerequisites.** Anchor, worktree, open chat, side view. Buttons go grey without saying why.
4. **The animation method isn't a choice the user sees.** Single-image rig, parts rig, AI strip, and video import all exist; only the weakest (single-image rig) is the default path for an existing sprite.
5. **Long AI waits with little feedback.** Joint placement and drawing take minutes against a five-minute limit, shown as one line of status.
6. **The same thing in several places.** Art style (three places), export (Export vs Sheets), and starting an animation (`/animate`, viewer, Rig tab, templates, motion batch).
7. **Everything visible at once.** Ten Media Gallery tabs and about thirty frame tools, even in an empty project.

---

## 11. Improvement ideas (to discuss)

A starting list for brainstorming; nothing here is decided. Effort: **S** about a day or less, **M** a few days, **L** a week or more.

| # | Idea | Solves | Effort |
| --- | --- | --- | --- |
| 1 | **"Animate" wizard:** one dialog that picks the method for you (parts rig for humanoids, AI strip, single-image rig for simple motion), warns about front-facing sprites, shows what will happen and roughly how long | 4, 5, 6 | M–L |
| 2 | **`/strip` command:** asks for a strip at the right size and imports it automatically | 4 | M |
| 3 | **"Make a rig-ready character"** command or button for the parts-sheet path | 4 | S–M |
| 4 | **Rename and regroup the Animations toolbar:** "Align" → "Tools"; label the quality button; put the format inside Export; hide Pack until it can work | 2, 7 | S |
| 5 | **Regroup frame tools by task:** "Fix jitter and size", "Clean up pixels", "Add frames (strip, video)", "Repair with AI", "Character set" | 2, 7 | M |
| 6 | **Say why a button is disabled,** with a link to fix it ("Needs an anchor: set one") | 3 | S |
| 7 | **Plain-language pass:** rename or explain anchor, master, contract, harden, canonical facing; a glossary tooltip on each | 2 | S–M |
| 8 | **Progress for long AI steps:** elapsed time against the limit, and what's happening | 5 | S |
| 9 | **Fewer tabs at first:** show Sprites, Animations, Rig, Export; put Sessions, Terrain, VFX, Packs under "More", or show them once they have content | 7 | S–M |
| 10 | **Rig: Ask AI for poses only** on the current skeleton, keep skeletons simple, show a "rigs well?" check | 4 | M |
| 11 | **Worktrees:** add the New worktree button, or drop the requirement so the six features work in General | 3 | S (button) / M (drop) |
| 12 | **One place for art style,** one place for export (fold Sheets into Export) | 6 | M |
| 13 | **Rename the sidebar:** "Media Gallery" → "Workbench"; a fixed "Chat" item; libraries grouped below | 1 | S |
| 14 | **Fix small labels:** "CONTRACT RETRY" on Import strip, the doubled "Image API", the Animate starter in an empty chat | 2 | S |
