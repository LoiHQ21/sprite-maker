# Sprite Studio Q&A

Plain answers to questions that came up while learning the app, checked against the code. Add to it whenever something is unclear, and correct an answer when the app changes.

Each answer says where it was checked, so it can be re-verified later. "Checked" means read in the code; the AI-driven steps have not been run end to end.

Related pages:

- [User guide](user-guide.md): the full manual.
- [Usability notes](usability-notes.md) and [engineering notes](engineering-notes.md): what to improve, user-facing and technical.
- [Field guide](https://claude.ai/artifact/PFR6X5eWBcWkcnsedrWFjX): every feature with a screenshot. Private page; only its owner can open it.
- [Walkthrough](https://claude.ai/artifact/TKP5RtyPW2FyW6bnNBe8tq): step by step from install to an exported sprite. Private page; only its owner can open it.

---

## How generation works

### At its core, how is a sprite generated?

Sprite Studio doesn't draw anything itself, except rig frames and the built-in VFX. It writes very detailed instructions and hands the job to your AI tool, which works inside your project folder like a programmer with an image generator.

1. **The app reads your message and picks a kind of asset.** Keyword matching sorts it into character, creature, effect, prop, terrain object, or tileset. It sets the canvas size, frame count, and speed from the chat settings, or from your message if you typed a size.
2. **The app writes a long instruction prompt.** It combines the routing result, the instructions for that kind of asset, the art style, your enabled skills, the quality checklist, references, and the "handoff contract" (exact file names and where to save).
3. **The app starts your AI tool in the project folder** (for Codex, `codex exec`), with the prompt and any reference images. If you chose Grok or Gemini as the image model, the app first asks that API for the picture and attaches it.
4. **The AI tool does the work,** and it differs by kind:
   - **Characters, creatures, effects:** it calls its image generator (Codex ImageGen, Cursor Image, or Antigravity Image) to paint one large picture on a plain background, often magenta. Then it **writes its own Python on the spot** to remove the background, shrink the picture to the pixel canvas (nearest-neighbour, so pixels stay hard), and tidy the colours. It saves the PNG in `assets/<kind>/`.
   - **Static props and terrain objects** (potions, chests, trees, rocks): **no image generator.** The AI writes a list of pixels, rectangles, lines, and ellipses, and the bundled `sprite_tool.py` draws them: pixel art by code.
   - **Parts sheets:** the image generator paints the separate body parts, the AI cuts them out, and the app assembles the character.
5. **The AI writes a manifest** (`.sprite-studio/last-generation.json`) listing the files. The app then checks that the manifest is fresh and the files are valid, registers them in the library, shows the result card, and runs its quality analysis.

Animations don't come from the image generator: the rig moves the finished master (see [The rig](#the-rig)). The AI draws frames only in AI polish or Full redraw mode.

What this means in practice:

- **The pixel-art look comes from shrinking an AI painting.** Quality depends on the image model and on cleanup code the AI improvises each time, so it varies from run to run. That improvising is also a big part of why a sprite takes minutes.
- **Props are drawn by code, not painted,** so they look simpler than characters.
- **Each step uses your AI plan's credits:** the agent's reasoning, the image generation, and every retry.

Checked in `src-tauri/src/providers/run.rs` (the request), `src-tauri/src/providers/execute.rs` (external image APIs), `src-tauri/src/sprite_harness/routing.rs` (`infer_brief`), `src-tauri/src/sprite_harness/prompt.rs` (`studio_prompt`), `src-tauri/resources/skills/sprite-director/SKILL.md` (routes, including the deterministic renderer for static props), and a debug log from 30 November 2026 (ImageGen, magenta background removal, nearest-neighbour resizing in improvised Python).

## Commands

### What is the difference between `/sprite` and `/character`?

Both make a still image, but they set different rules for the AI.

| | `/sprite` | `/character` |
| --- | --- | --- |
| Number of frames | Always one | Not forced; normally one, but a request that describes motion can come back animated |
| What kind of thing | Guessed from your words: character, creature, prop, terrain, and so on | Always treated as a character |
| Instructions the AI gets | The ones for the guessed kind | The character instructions |
| Saved to | The folder for the guessed kind | `assets/characters/` |

The character instructions ask for an original design with a clear face, hands and silhouette, consistent proportions, three costume layers, a palette with fixed roles (outline, shadow, base, accent), and a steady foot line. The point is a master image that animates well.

When to use which:

- **`/character`** for a humanoid or hero you plan to animate.
- **`/sprite`** for items, props, and anything that stays still.
- **Plain words** (no command) for creatures. The app picks creature instructions, which suit four legs, wings, or many legs; `/character` would force humanoid rules on them.

A third path: if you describe a **new humanoid and its motion in plain words**, with no command and no sprite selected (for example "create a knight that walks"), and the chat's animation mode is Rig, Polish, or Redraw, the app does it in two passes. First it asks the AI for a **parts sheet**: head, torso, and each arm and leg segment drawn separately, so the rig can move them without tearing. Then it builds the rig and renders the walk itself. `/character` never triggers this.

Checked in `src-tauri/src/sprite_harness/prompt.rs` (`routed_category`, the `match command` block, `parts_master_canvas`), `src/lib/rig-animation-orchestrator.ts` (`needsNativeRigMasterPhase`), and `src-tauri/resources/skills/sprite-director/references/character-harness.md`.

---

## Settings and defaults

### Is the Settings window the defaults?

Partly. Two of its sections are defaults that new chats start from. The rest is setup. Since this Q&A started, the Settings sidebar groups them that way: **Defaults for new chats** and **Setup**.

| Setting | Where | Applies to | What new chats get |
| --- | --- | --- | --- |
| AI tool | Settings → Providers → **Use for new chats** | Every project on this computer | That tool. Existing chats keep theirs. |
| Art style | Settings → Project art | This project only | That style ("Use project art") |
| Image models and API keys | Settings → Image generation | This computer | Nothing directly; each chat picks its own image model |
| Theme | Settings → Appearance | This computer | — |
| Skills | Skills in the sidebar | Every project on this computer | All enabled skills are added to every request |
| Custom art styles | Arts in the sidebar | Every project on this computer | Available to pick |

Checked in `src/routes/+page.svelte` (`changeDefaultProvider`, `changeWorkspaceStyle`, `saveCustomSkills`, `saveCustomArts`), which save to the keys `default-agent-provider`, `workspace-style:<project>`, `custom-skills`, and `custom-arts`.

### Does each chat start from the defaults and let me change them?

Yes, with one gap: two of the four chat settings have no default you can change.

| Chat settings tab | A new chat starts with | Can you change the starting value? |
| --- | --- | --- |
| Provider | The AI tool from Settings → Providers | Yes |
| Style | The project art style | Yes, in Settings → Project art |
| Animation | Rig | No, always Rig |
| Generation | Mid: 128×128, Auto frames 8–12, 12 FPS, the AI tool's own image model | No, always Mid |

Whatever you change in a chat's settings applies to that chat only and is remembered for it.

Checked in `src/lib/generation-profiles.ts` (`normalizeGenerationProfile` defaults to `mid`) and `src/routes/+page.svelte` (`newConversation`, `chooseConversation`).

**Possible improvement:** add default animation mode and default generation size to Settings → Defaults for new chats.

---

## Chat settings

### What are Style, Animation, and Generation? Do they all apply to the same chat?

They all belong to the same chat, and each controls a different part of what that chat makes:

| Tab | Controls | Affects |
| --- | --- | --- |
| **Provider** | Which AI tool answers, its model, and how hard it thinks (reasoning) | Every message in the chat |
| **Style** | The art style: palette, shapes, line work | Every image the chat makes |
| **Animation** | How frames are made when you animate | Only `/animate` and other motion requests |
| **Generation** | Canvas size, frame count, frames per second, which image model draws | Every image and animation the chat makes |

So a chat set to Pixel RPG, Rig, and Low makes 64×64 Pixel RPG images, and animates them with the rig. To make the same character in another style, start a new chat rather than switching styles halfway through one.

### What are the Animation options, and how do I use them?

All three start the same way: the AI marks the joints on your sprite and the app builds a rig (points and bones). They differ in what happens after the app renders the frames from the rig.

| Option | What happens after the rig renders | AI cost | Best for | Weak at |
| --- | --- | --- | --- | --- |
| **Rig** (default) | Nothing. The rendered frames are the result. | One request to place the joints (a second if the first fails) | Walks, runs, idles, bobbing objects; anything where parts swing or shift | Anything a cut-out puppet can't do: turning the head, cloth or hair flowing, new details appearing |
| **AI polish** | The AI repairs joints and outlines on each frame, keeping the poses | The joints, plus an AI pass that edits every frame | Rig results that look right but have broken elbows, knees, or edges | Same motion limits as Rig |
| **Full redraw** (experimental) | The AI redraws every frame, using the rig frames as a pose guide | The joints, plus an AI pass that draws every frame | A hand-drawn look | The character can drift from the original between frames |

How to choose one:

1. Open **Chat settings → Animation** and pick the option before you send `/animate`. It stays set for that chat.
2. Or, in **Sprites**, click a sprite, click **Animate in chat**, and set **Animation mode** in that dialog.

Start with Rig. Switch to AI polish only if joints look broken, and try Full redraw last.

Checked in `src/lib/animation-polish-modes.ts`, `src/routes/+page.svelte` (`send`), and `src/lib/chat-generation-run.ts`.

### What kind of pixel art works with the rig?

The rig cuts the sprite into regions around each bone and rotates or moves those regions. It never draws new pixels. A sprite rigs well when its parts are easy to tell apart.

Works well:

- **A transparent background** and a single, centred figure.
- **Side view.** The rig moves parts in the flat plane of the image, which suits side-view walks, runs, attacks, and idles.
- **Limbs clearly apart from the body**, for example legs with a visible gap between them and arms not drawn on top of the chest.
- **Bold, simple shapes** with a dark outline, as in most pixel-art styles.
- **At least about 32×32 pixels.** Rotating a part moves whole pixels, so very small sprites lose detail and thin lines break. 64×64 to 128×128 is a good range.

Works poorly:

- Front-facing or three-quarter walks: legs and arms overlap the body.
- Long flowing capes, hair, or skirts, which can't bend.
- Crowded scenes or several characters in one image.

Body types the rig knows: **biped** (humanoid), **quadruped**, **winged**, **serpentine**, **object**, and **amorphous** (blob-like, such as a slime). **Rig check** in the Rig tab guesses the body type from the silhouette, using cues such as "taller than wide", "two separated legs", "longer than tall", and "very wide silhouette".

For humanoids you can sidestep most of these limits with a parts sheet: see the third path under `/sprite` and `/character`.

Checked in `src-tauri/src/rig/fit.rs` (body-type detection), `src/lib/types.ts` (`RigMorphology`), and the rig description in `README.md`.

---

## The rig

### How does the rig work?

A rig is a set of named **points** (joints such as neck, hip, knees; contact points such as feet) and **bones** between them. Each bone is a capsule, a rounded bar with a radius. Each animation frame says how much each bone rotates or moves, and the app renders the frames on your computer without the AI drawing anything.

There are two engines, and which one you get depends on where the character came from:

| | Single-image rig | Parts rig |
| --- | --- | --- |
| Used when | The character is one finished picture (anything made with `/sprite`, `/character`, or imported) | The character was drawn as a **parts sheet**: head, torso, and each arm and leg segment as separate images |
| Skeleton | Guessed from the picture, by a template (**Auto place**) or by the AI (**Ask AI**). A new one each time the AI is asked. | Exact, built from where the parts were placed. Never changes. |
| How frames are made | The picture is **warped** like a rubber sheet: each pixel follows a weighted mix of nearby bones | Each part is **moved whole** and rotated with a pixel-art-friendly method that keeps outlines clean |
| What goes wrong | Limbs stretch and smear; parts hidden behind a limb don't exist, so moving the limb can't reveal them; overlapping limbs pull each other | Little. Limbs can cross without tearing because the far leg is its own image. |
| What the AI does on `/animate` | Places all the points, bones, and poses again from scratch | Plans the poses only |

Two more rules apply to both: planted contacts (feet) are held in place with two-bone IK so they don't slide, and the app rejects a walk where the limbs move but the body stays rigid.

Checked in `src-tauri/src/rig/mesh.rs` (warping), `src-tauri/src/rig/ik.rs` (pixel ownership and IK), `src-tauri/src/rig/parts.rs` and `parts_render.rs` (parts rigs), `src-tauri/src/rig/commands.rs` (`ai_suggest_rig_points` uses the parts skeleton when the master came from a parts sheet), and `src-tauri/src/sprite_harness/prompt.rs` (`rig_suggestion_prompt`, `rig_frames_prompt`).

### Why did my walk come out unusable?

From the ranger test on 30 November 2026 (an 8-frame walk and two rig screenshots):

- **The ranger faces the viewer (three-quarter front view).** A front-facing walk needs legs moving toward and away from the camera. The rig can only rotate parts flat in the picture, so the legs swung out sideways like kicks.
- **It used the single-image engine,** so the legs and cloak stretched instead of moving as solid pieces.
- **The AI skeleton was cluttered:** about 27 points, some names twice (two "neck", two "knee_l"), and large overlapping capsules. Overlapping capsules mean pixels from the hood, mantle, and arms got pulled by the wrong bones.
- **Ask AI in the Rig tab builds a whole new skeleton every time,** replacing any points you placed yourself.

### What's the best way to use the rig?

**For a humanoid that needs to walk, run, or attack: use a parts sheet.**

1. Start a new chat, or clear the **Source** chip above the text box (its ×), so no sprite is selected.
2. Make sure **Chat settings → Animation** is Rig.
3. Describe a new character and its motion in plain words, without a slash command, for example: `Create a 128×128 pixel-art forest adventurer character, side view facing right, walk cycle, transparent background`.
   The message must contain all three of these, or the app quietly uses the single-image rig instead:
   - a "make" word: create, generate, make, design, draw, or build;
   - a motion word: walk, run, hop, idle, fly, crawl, loop, cycle, animate, or animation;
   - a humanoid word from a fixed list, such as character, hero, adventurer, knight, warrior, archer, mage, or villager. **"Ranger" isn't on the list**; add "character" to be safe.

   Avoid words that send the request to other instructions: creature or animal words (enemy, monster, bird, slime) and effect words (fire, magic, spell, slash). The parts sheet uses the chat's size from **Chat settings → Generation**, not a size written in the message.
4. The AI draws the parts sheet, the app assembles the character and an exact skeleton, and then renders the walk. Later `/animate run`, `/animate attack` and so on reuse that skeleton; the AI only plans poses.

Parts sheets are drawn **side view, facing right**.

**For a single image you already have:**

- It must be **side view**, with legs visibly apart and arms not covering the chest. A front-facing sprite won't walk convincingly with this engine; regenerate it in side view.
- Prefer **Auto place** over **Ask AI** for the skeleton. Auto place gives a clean 14-point skeleton you drag onto the joints. Shrink any capsule that spills onto another limb (Bones tab, radius).
- Then animate with small, readable motions: idle breathing, a bob, a weapon swing, a head turn in profile, wings flapping, a tail swaying.
- Don't use Ask AI after placing points by hand; it replaces them.

**Where the single-image rig works well:** slimes and blobs (amorphous), objects (chests, doors, plants swaying), wings, tails, and idle loops, anything where parts move a little and don't need to reveal hidden areas.

Possible improvements are tracked in [usability notes](usability-notes.md): Ask AI for poses only on an existing skeleton, a simpler AI skeleton, a warning for front-facing sprites, and a visible way to request a parts sheet.

### Is the rig only for side-view games?

For walking and running, mostly yes. The rig is cut-out animation: it rotates, shifts, and stretches flat pieces **in the plane of the picture**. So the rule is:

- **Movement parallel to the screen works.** A side-view walk swings the legs left and right across the screen, which the rig can do. The parts-sheet walk test on 30 November 2026 worked this way: solid limbs, eight frames, no stretching.
- **Movement toward or away from the viewer doesn't.** A front- or back-facing walk moves the legs toward the camera, and turning around needs the side of the body you can't see. The rig can't show depth.

| Works in any view | Needs side view | Doesn't work |
| --- | --- | --- |
| Idle breathing and bobbing, waving, arm swings across the screen, hurt and knock-back leans, falling over, squash and stretch (slimes), wings flapping (a bird seen from the front or back), tails, swaying plants, doors and chests, floating items | Walk, run, jump, most attacks | Front or back walks (top-down and isometric games), turning around, anything that reveals a hidden side |

What the app intends for top-down and isometric games: rig the side view, mirror it for the other side, and have the AI **draw** the front and back walks as strips. That's the **direction set** tool (Animations → Align → Character). Two problems today: it's switched off without a worktree, and its strip request conflicts with the general instruction "Pose sheets remain forbidden", so it may not work even once switched on.

The rig can also move pieces up and down and squash them (each bone has offset and scale, not just rotation). A small top-down walk that alternates the feet might be faked that way by hand in the Poses tab. Untested; the AI pose planner and parts sheets are built for side view.

Checked in `src-tauri/src/rig/types.rs` and `src/lib/types.ts` (`RigTransform`: rotate, dx, dy, scale), `src-tauri/src/pipeline/direction_set.rs` (the strip prompt for other facings), and the parts handoff contract in `src-tauri/src/sprite_harness/prompt.rs` ("right-facing side-view").

### Can the app make animations where the AI draws every frame, instead of the rig?

Yes, three ways. None has its own button or command yet.

| Way | How | Good for | Watch out for |
| --- | --- | --- | --- |
| **Strip import** (recommended) | Ask the AI for one wide image with all the poses side by side, then **Animations → Align → Production → Import strip** cuts it into frames | Walks, runs, attacks: real redrawn poses, including front or three-quarter views | The character can change slightly between poses; use the cleanup tools afterwards |
| **Full redraw** animation mode | Chat settings → Animation → Redraw, then `/animate`. The rig makes rough frames and the AI redraws each one, keeping the pose | A hand-drawn look once the rig poses are right | Experimental. It copies the rig's poses, so bad rig poses give bad redraws |
| **Video import** | **Animations → Align → Production → Import video**: frames extracted from a clip (for example from an AI video tool), then you keep or drop each one | Motion from a video source | Needs a clean clip with a plain background |

Steps for a strip:

1. In the chat with your character, attach it as the focused reference (paperclip, then the crosshair on the image) so the AI copies it.
2. Send a `/sprite` request that names the **whole strip size**. A size in the prompt overrides the chat's size setting. For example:
   `/sprite A horizontal sprite strip, 512×128: 4 frames of this ranger's walk cycle, side view facing right, the same character in every frame, evenly spaced in one row, transparent background, no grid lines or labels`
3. Open **Media Gallery → Animations**, click **Align**, go to **Production**, and click **Import strip**. Pick the strip image from your project's `assets` folder. The app finds the gaps between poses, warns about grid lines, and asks how many frames.
4. Save the animation, then clean it up. With an anchor set (Sprites → the character → **Set as character anchor**), **Normalize to anchor** lines every frame up to the same size and ground line. **Align** nudges single frames, and **Quality** flags drift.

Why a strip and not separate images: generated together, the poses keep the same size and style better than images generated one at a time. That's also what the user guide recommends ("strip-first for locomotion").

**Untested, and it may be refused:** the app's own instructions to the AI say "Pose sheets remain forbidden" and that animation poses must never come from independently invented AI frames. The AI may therefore decline the strip, or draw a single pose. If it does, the strip has to come from somewhere else (another image tool, or drawn by hand) before **Import strip** can use it.

Checked in `src/lib/components/AnimationEditor.svelte` (`importStrip`), `src-tauri/src/pipeline/strip.rs`, `src/lib/chat-generation-finalize.ts` (`buildFullRedrawPrompt`), and `src-tauri/src/sprite_harness/prompt.rs` (an explicit size in the prompt overrides the chat's size; `/sprite` forces a single image).

## App behaviour

### What happens when I click Animate in chat, and why did it stop with errors?

**Animate in chat** (in the sprite viewer) opens a dialog that only collects two things: the motion (Walk, Run, and so on) and the animation mode. **Continue in chat** then sends the request from the chat. With Rig mode, three steps follow:

1. The app checks the sprite's silhouette and guesses its body type. It may show warnings here, such as "the legs never separate"; these don't stop the animation.
2. The chat's AI tool looks at the sprite and returns joint positions and a few key poses. This is the slow step: usually one to three minutes, with a five-minute limit.
3. The app builds the rig and renders the frames on your computer, then checks that the motion is real: the poses must move enough, the body must move as well as the limbs, and the loop must close.

A debug log from 30 November 2026 showed two real failures:

- **Timeout at step 2.** The chat used Codex at "xhigh" reasoning (Codex's default), and joint placement took longer than five minutes. Joint placement now uses at most medium reasoning.
- **Rejected at step 3.** The AI's walk moved the arms and legs but not the torso ("the biped body stays rigid"). The app is meant to retry automatically with bigger motion, but a bug stopped the retry from running. That's fixed.

Until the fix in [usability notes](usability-notes.md), a failure left nothing in the chat: the error was a pop-up that vanished after four seconds. Failures are now written into the chat with an explanation and what to try. The full record of any run is always in **Debug log** (top right of the chat).

Checked in `src/lib/rig-animation-orchestrator.ts` (`orchestrateRigOnlyAnimation`), `src-tauri/src/rig/validate.rs` (`missing_body_motion`), and `src-tauri/src/providers/prompt.rs` (the five-minute limit).


### Does the app ask before closing?

Yes, since this Q&A started. Closing the window asks "Close Sprite Studio?". If chats are still generating it says how many and warns that closing stops them. Choose **Keep open** to cancel.

Implemented in `src/lib/close-confirmation.ts` (message text, tested in `scripts/close-confirmation.test.ts`) and `src/routes/+page.svelte` (`onCloseRequested`).

---

## Corrections to earlier advice

- **"Ask for the character facing left."** That only matters for the anchor tools (auto-orient and direction sets), which treat west-facing as standard, and several of those are switched off. For the rig and normal use, either direction works. Parts sheets are drawn facing right.
- **"Rig body types include blob and props."** The editor's list is biped, quadruped, winged, serpentine, object, and amorphous.

---

## Open questions

Questions still to answer. Move an item into a section above once it has an answer. Things that are hard to use go in [usability notes](usability-notes.md) instead.

- Bring in the unmerged upstream fixes (JohnKinyanjui/sprite-maker pull request 18): path safety, the MCP server using a different database folder, and several crashes. Is anything in it risky?
