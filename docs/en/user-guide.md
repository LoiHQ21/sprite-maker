# Sprite Studio — User guide

Sprite Studio is a desktop workspace for making, testing, and exporting 2D game art. Try the sample character offline or connect an AI provider such as Codex, Cursor, or Antigravity in **Settings**.

## Your first walk cycle

1. On **Home**, choose **New project** or **Open folder**. Use the project button above the sidebar tools to switch folders or create a collection. A collection groups related chats and artwork, such as characters, creatures, environments, or effects. Older projects and MCP call it a *worktree*.
2. Open **Turntable**. The sample robot Pip is ready to use in a fresh collection. Choose **Motion → Walk**, then drag the preview to check the feet from different angles.
3. Choose **Render → 8 directions**. Keep **Color**, give the set a name such as `Pip Walk`, then choose **Save 8 animations**. The first clip opens in **Animate**.
4. Press Play, drag the scrubber, or step with `←` and `→`. Adjust **fps** for the whole clip or **Duration** for one frame. Choose **Save** before changing tools.
5. In **Playground**, select the eight-direction set. Move with `WASD`, arrow keys, or a click. Turn on **Grid**, **Pivot**, or **Bounds** to spot slipping feet or a jumping silhouette.
6. To pack one saved clip, open **Sprite sheets**, choose its layout and metadata format, compare **Layout** with **Playback**, then **Build sheet**. Select the finished revision and **Reveal files**.

**Need all eight directions on one sheet?** Use **Turntable → Render → 8 directions → Export sheet**. It writes a transparent PNG and JSON to the project's `exports/` folder. This renders the Turntable setup directly. Use **Save 8 animations** separately for editable clips.

## Navigation and shortcuts

Use the sidebar or press `Ctrl+K` (`⌘K` on Mac) to search for any tool. Use `↑` and `↓` to select, `Enter` to open, and `Esc` to close. **More tools** also lists **Art styles**, **Generation history**, and **Skills**.

| Tool | Ctrl or ⌘ plus | Use it to |
| --- | --- | --- |
| Home | `0` | Open projects, import artwork, revisit recent work |
| Create | `1` | Describe a sprite or motion in chat and attach references |
| Sprites | `2` | Inspect files, preview artwork, choose a source for Rig or Turntable |
| Turntable | `T` | Rotate a character and render multiple views |
| Rig | `5` | Place joints and bones on one sprite, pose it and preview movement |
| Animate | `4` | Edit clips, check quality, export a sheet or GIF |
| Playground | — | Test saved animations in a room |
| Sprite sheets | `8` | Configure layout, cell size, spacing, pivot, scale and metadata |
| References | `3` | Manage reference images in the active collection |
| Terrain | `6` | Prepare tile sets for Godot |
| Effects | `7` | Build particle animations |
| Packs | `9` | Browse coordinated sets of assets |

Use `Ctrl+N` or `⌘N` for a new chat. **Chat history** reopens previous chats. To begin with an image you already have, choose **Home → Import artwork**.

## Animate one front drawing

1. Choose **Turntable → One image**. Import a front-facing PNG or WebP or pick an existing sprite. Use one upright character with separated arms and legs. A transparent or plain background works best.
2. Check **True pixel grid** before editing the mask. **Auto** detects enlarged pixel blocks. Set **Source pixels** to 1× for original artwork or to the known enlargement if detection looks wrong. Choose **Original** under Palette to keep all colors. Smaller frames reduce detail. A larger canvas adds room around native pixels.
3. Compare **Original**, **Mask** and **Suit**. The automatic mask estimates headwear, top, bottoms and boots from shape and color. Choose a category and paint with **Brush** or **Fill**. Right-click to erase. The neutral suit preserves the silhouette under hidden clothing.
4. **Save 8 walks** creates eight editable clips at 12 poses and 12 fps. Test them with WASD in **Playground**. **Preview walk** opens the setup first so you can change motion, inspect the other angles and adjust the skeleton.
5. In **Gear**, hide or recolor individual pieces. **Edit clothing mask** reopens the direction editor. Choose **Render → 8 directions → Export layers** for matching transparent PNGs and JSON files for the fitted body, each detected garment and any visible attachments. In the game, stack them in that order. **Export sheet** gives just the selected result.

The seven missing views start as local estimates. In **Set views**, keep your front drawing in **S**, add any known views and choose **Generate views**. The app preserves those drawings. Select any direction to inspect and paint its mask. Keep the source images in the project and use a new collection for a second character.

## AI refinement

1. For automatic generation, first open **Settings → Image generation → OpenAI Images**. Save an API key with access to the image model. The preset uses `gpt-image-1.5`. A compatible HTTPS provider must accept a multipart PNG at `/images/edits` and return a PNG in `data[0].b64_json`.
2. Open **Turntable → One image**, choose the front drawing, check the grid, then open **AI refinement**. Choose your provider and **Views + clothing**. Describe details the model cannot see, such as a small leather pouch on the back of the belt.
3. Check the destination and edit count on **Generate**. Each edit sends one eight-view PNG and its prompt to the selected provider and can incur charges. The first edit reconstructs the missing views together. The second labels visible clothing on the corrected drawings. You can also run either step alone. **Stop waiting** ignores an outstanding response and prevents subsequent requests. The provider may still charge for work already sent.
4. Inspect **Original** for reversed sides, repeated faces and invented equipment. Select a direction and tick **Only** to retry it with the other seven as references. Inspect **Mask** and **Suit** for cuffs, hems and exposed skin. Brush edits protect the drawing and its labels on later passes. Use **Reset mask** to unlock them, **Reset** with a compass direction to remove one AI drawing, or **Undo last pass** to revert the latest operation.
5. Choose **Preview walk**, **Apply changes** or **Save 8 walks** to keep the result. Saved angles and masks reopen locally. Generating frames, scrubbing the turn and exporting do not call the provider.

### Use PNG files without an API key

In **AI refinement**, choose **Use PNG files → Missing views → Export guide**. Open the PNG and same-named text prompt from the project's `exports/` folder in your image editor. Return a single PNG with four columns and two rows. Keep the original layout and solid magenta background. Choose **Import views**. Now export the **Clothing masks** guide from the updated drawings and import the color-coded result with **Import masks**. Each PNG can be up to 2048 pixels per side and 8 MiB. This route sends nothing from Sprite Studio to a provider.

The app uses the front view's palette, a single pixel grid, hard transparency and a common standing height for generated angles. Unusable cells fall back to the previous drawing or labels. Check any warnings before saving. A single front view leaves details on the back uncertain. The neutral suit fills covered areas and retains the visible outline of the costume.

## Turntable with multiple drawings

1. Open **Set views**. Choose **Sprites** for individual transparent drawings, **Sheet** for a regular grid, or **Animation** for saved frames. **Prompt** prepares a draft for review in **Create**.
2. Assign the same pose from at least two different axes, such as **Front (S)** and **Right (E)**. Front and back alone share one axis. For eight views, check the order `S, SE, E, NE, N, NW, W, SW`. Use **Swap**, **Flip**, or **Mirror missing** where appropriate, then **Use views**.
3. In **Design**, check the skeleton fit and adjust **Drawing tilt** for views drawn from above. In **Gear**, attach a transparent accessory to a joint or try the sample shield. Select **Dressed**, **Body**, or **Gear** to render those layers.
4. In **Motion**, pick a pose or loop. **Compare** shows the nearest source drawing beside the result. **Field** lets you walk with `WASD` or arrows. **Smooth** interpolates preview poses. Set the saved frame count with **Poses per loop**.
5. Under **Render**, choose **360° turn** to rotate a frozen pose through 8, 16, 32, or 64 angles, **Current view** for one facing, or **8 directions** for a row per facing. Check **Pass** and **Part** before saving. **Color** gives regular artwork. **Sources**, **Depth**, **Normals**, and **Parts** help inspect the result.

The local renderer estimates a volume from silhouettes. Hidden details and mismatched poses can produce gaps. Add consistent side or diagonal views to improve the result. Motion presets assume a biped. For props or other body shapes, try **Still**. Square output sizes are 32, 48, 64, 96, and 128 px. The app remembers one setup per collection and reads the original images again when you return.

## Editing and testing

- **Animate → New → Add frame** opens the sprite library. Click to append or drag onto the timeline to insert. Drag frames to reorder. **Onion skin** shows adjacent poses. Use the reset button beside **Duration** to follow the clip's frame rate again.
- Save with `Ctrl+S` or `⌘S` in Animate. **Frame tools** opens **Align**, **Repair**, **Directions**, and **Production**. **Quality** shows diagnostics. The **…** menu includes **Save template** and **Accept animation**.
- In **Playground**, keep **Facing** on **Auto** or select a direction to lock it. Automatic turning needs all eight clips in one collection with the same base name and suffixes such as `-S` and `-SE`. Partial sets play individually. If matching clips exist, `Space` triggers Attack or Strike and `Shift` triggers Dodge. Room settings affect the preview only.
- For a quick export, choose **Animate → Export** and select **Animated GIF** or **PNG sheet + metadata**. **Sprite sheets** offers horizontal, vertical, or grid layouts and keeps previous builds. Both support Sprite Studio JSON, Aseprite JSON, TexturePacker, and Godot SpriteFrames metadata for sheets.

---

## Best practices for prompts

### Be specific about what is missing

The app uses presets for style and canvas size unless you specify them. Include the details that matter for your game.

- **Subject** — who or what (forest ranger, slime enemy, health potion)
- **Action** — idle, walk, attack, cast, open, explode
- **Canvas** — e.g. `32×32`, `64×64`, `128×128`
- **Background** — usually `transparent`
- **Style** — pixel art, limited palette, top-down, isometric, NES 8-bit, etc.
- **Frame count** — use **Auto** unless you need an exact number

**Good**

> Generate a 64×64 pixel-art forest ranger idle pose, transparent background, limited green/brown palette, readable silhouette at 1× scale.

**Weak**

> Make a character.

### One job per request

For a new character, start with the following steps.

1. Master sprite first (`/sprite` or `/character`)
2. Inspect the master at **Actual size** in the sprite viewer
3. Animate with `/animate` or **Animate sprite** from the viewer

Do not ask for “full game character with 12 animations” in a single message unless you are using a motion template you already trust.

### Use references deliberately

- Attach **one focused identity reference** for characters and creatures.
- Attach **style references** for palette, lighting, or line weight.
- In **Create**, focus, replace, or remove references for the current message. Each chat keeps its own selections.

### Prefer strip-first animation for AI frames

For locomotion (walk, run, idle→walk), ask for **one horizontal strip** with a consistent silhouette, then use **Animate → Import → Import strip** (or MCP `split_strip`). Independent frame generations drift in size and foot placement.

### Describe the look you want

Ask for an original design using broad traits such as “compact roguelike hero” or “SNES-era action RPG”. Use references to guide style and avoid copying protected characters.

---

## Slash commands

| Command | Use when |
| --- | --- |
| `/sprite` | One static polished sprite |
| `/character` | Character master via ImageGen harness |
| `/animate` | Seamless loop from chat context + motion settings |
| `/effect` | Animated VFX (magic, hit flash, explosion) |
| `/pack` | Coordinated set of static assets (potions, props, fauna) |
| `/rig` | Suggest joints and poses on an existing master for review in Rig |

You can also describe the task in plain language and let the app select the workflow.

---

## Generation profile (per chat)

In **Create**, use the **Settings** button in the composer. The **Output** tab controls canvas and playback. The help button explains the current section.

| Setting | Tip |
| --- | --- |
| **Quality** | Low/Mid/High presets set canvas and FPS defaults |
| **Custom** | Use for production sizes (8–512 px) |
| **Frames** | **Auto** picks the smallest clear loop in range. **Fixed** uses an exact count. |
| **FPS** | Match your game (6–12 for retro, 12–24 for smoother motion) |
| **Allow extra frames** | In Auto, allow extra poses when the action needs them for clarity |

Settings are **saved per chat**. Check **Image API** if your provider replies with text when you expected artwork.

---

## Character animation paths

### A. Rig one sprite locally

1. In **Sprites**, open a transparent master image and choose **Rig this sprite**. Separate limbs in the drawing make joints easier to place.
2. Choose **Body shape**, then **Auto place**. Drag the proposed joints into position and choose **Apply**. You can also place joints manually and connect them with bones.
3. Choose **Create idle loop** to make eight editable poses, or create at least two distinct poses in **Poses**. Use **Preview** to check the motion. Choose **Edit** to return to the skeleton.
4. **Save** preserves the rig. **Render animation** produces a clip for **Animate** and **Playground**.

In **Poses**, use contacts to plant a foot with two-bone IK. To smooth transitions, interpolate between two poses. Skip interpolation for deliberately stepped motion.

The native rig works well for repeatable walk cycles, idle poses, and moving objects. Local placement and rendering need no AI account. For suggested poses, connect a provider and use **Ask AI** or `/rig` in Create. With rig mode selected, `/animate` can plan motion from a description and use Rust to render the frames locally.

### B. AI polish or full redraw

Choose **Create → Settings → Animation**, or start with **Polish with AI** in Rig. The agent can refine rough frames or redraw them. Full redraw is experimental. Plan for extra provider use when choosing this path for a detailed character.

### C. Import a strip or video

1. In **Sprites**, open the asset inspector for the approved master and choose **Set as character anchor**. This records the canvas and foot baseline.
2. In **Animate → Import**, choose **Import strip** or **Import video**. Check the frame count and split layout for a horizontal strip. For video, choose the extraction frame rate. Installed builds include FFmpeg.
3. Save the clip. In **Frame tools → Production**, choose **Normalize to anchor**, then use **Align** to nudge any remaining jitter one pixel at a time.

## Production tools

| Step | Where | Result |
| --- | --- | --- |
| Set anchor | Sprites → Asset inspector | Saves `.sprite-studio/anchors/<slug>.json` |
| Split strip | Animate → Import → Import strip or MCP `split_strip` | The `profile` layout uses transparent gutters. Check foreground recovery and grid line warnings. |
| Extract video | Animate → Import → Import video or MCP `extract_video_frames` | FFmpeg writes PNGs under `assets/imports/` |
| Normalize | Frame tools → Production → Normalize to anchor or MCP `normalize_animation` | Aligns feet with a shared scale. MCP supports `lockFirstFrame` and `sharedScale`. |
| Align frames | Frame tools → Align | Records per-frame `offsetX` and `offsetY` without changing the source PNG |
| Size contract | Frame tools → Align | Reports canvas or baseline violations |
| Auto-fix contract | Frame tools → Production → Auto-fix contract or MCP `queue_contract_retry` | Runs local repair, then AI strip regeneration, import and a new check as needed. Poll `get_job` with the `jobId` and inspect `stage` and `metadataJson.attempts`. |
| Accept | Animate → … → Accept animation | Approves an inspected clip for export |

For clips that fail the size check, fix the reported issues before exporting or building a sheet. **Accept animation** explicitly approves an exception. It leaves the frames unchanged. Directional sets and character packs can still require a separate check across all facings.

## Quality panel

Quality analysis checks dimensions, duplicates, transparency, alignment, loop closure, and motion plausibility. Use the scores to locate possible issues, then judge the result in motion.

- Select the frame number under a warning to inspect that frame.
- Use **Repair** to fix a flagged issue such as transparency or alignment.
- Choose **Ignore** for a false positive without changing the art.
- **Playback** in Animate and Playground is the final judge.

---

## Skills and art styles

- **More tools → Skills** manages reusable instructions for the project's agent.
- **More tools → Art styles** sets the project look using presets or a custom reference and prompt.
- In **Create → Settings → Style**, choose **Use project art** or override the style for the current chat.

---

## MCP (Cursor / Codex)

Headless `sprite-studio-mcp` shares the same database as the desktop app.

A typical session follows these steps.

1. `studio_status` — provider ready
2. `open_workspace` — project path
3. `ensure_conversation` — style preset optional
4. `generate` — prompt + dimensions
5. `promote_anchor` → `split_strip` or `extract_video_frames` → save animation → `normalize_animation` → `align_frames` → `check_size_contract` → `set_animation_review_status` accepted
6. `export` or `queue_sprite_sheet`

See [MCP reference](mcp-reference.md) for every tool, parameters, and examples. [README — MCP server](../../README.md#mcp-server-headless) covers `mcp.json` setup.

---

## Common mistakes

| Mistake | Better approach |
| --- | --- |
| Animating before the master is approved | Lock identity with one good master + anchor |
| Asking for 8 separate walk frames | One strip, then split + normalize |
| Ignoring size contract failures | Normalize to anchor or nudge frames in Align |
| Huge canvas “for detail” | Match game scale (32/64/128) and zoom in the viewer |
| Mixing styles in one chat | New chat or new collection per art direction |
| Exporting without testing in Playground | Check foot slide, scale, and readability |

---

## Local work and backups

- Turntable, local rig rendering, manual editing, Playground, and sheet export work without a generation provider in the desktop app. AI chat, image generation, and AI repairs require a configured provider. Sending a request may share prompts and reference images with that provider.
- Keep the original artwork. Repairs and normalization can create new files and content-hashed versions. Removing a sprite from the project can delete the file from disk. Deleting a sheet export leaves its source frames intact.
- Back up both the project folder and the application's data directory. The project holds artwork and exports. The local `sprite-studio.sqlite3` database also contains clips, project records, chats, and settings. Close the app before copying the database.

---

## Further reading

- [README](../../README.md) — features, build, MCP, workspace layout
- [MCP reference](mcp-reference.md) — all headless tools including `extract_video_frames`
- [Competitive pipeline analysis](competitive-pipeline.md) — how PerfectPixel, Spriterrific, Picasso, and others solve the same problems
- [Italian guide](../it/guida-utente.md) — Guida in italiano
