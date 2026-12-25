# Turntable

Use a small set of drawings to make new angles of a character, inspect its silhouette, attach equipment and export a walk in eight directions. The initial estimates, motion, wardrobe and export run locally. AI refinement is optional. You can use the entire workflow with the supplied robot, Pip, before setting up a provider.

![Pip in the turntable, with a camera, ten pose choices and eight input views](../media/turntable.png)

## Animate one front drawing

1. Choose **Turntable → One image**. Import a front-facing PNG or WebP or pick an existing sprite. Use one upright character with separated arms and legs. A transparent or plain background works best.
2. Check **True pixel grid** before editing the mask. **Auto** detects enlarged pixel blocks. Set **Source pixels** to 1× for original artwork or to the known enlargement if detection looks wrong. Choose **Original** under Palette to keep all colors. Smaller frames reduce detail. A larger canvas adds room around native pixels.
3. Compare **Original**, **Mask** and **Suit**. The automatic mask estimates headwear, top, bottoms and boots from shape and color. Choose a category and paint with **Brush** or **Fill**. Right-click to erase. The neutral suit preserves the silhouette under hidden clothing.
4. **Save 8 walks** creates eight editable clips at 12 poses and 12 fps. Test them with WASD in **Playground**. **Preview walk** opens the setup first so you can change motion, inspect the other angles and adjust the skeleton.
5. In **Gear**, hide or recolor individual pieces. **Edit clothing mask** reopens the direction editor. Choose **Render → 8 directions → Export layers** for matching transparent PNGs and JSON files for the fitted body, each detected garment and any visible attachments. In the game, stack them in that order. **Export sheet** gives just the selected result.

The seven missing views start as local estimates. In **Set views**, keep your front drawing in **S**, add any known views and choose **Generate views**. The app preserves those drawings. Select any direction to inspect and paint its mask. Keep the source images in the project and use a new collection for a second character.

## AI refinement

![Reviewing seven reconstructed ranger drawings and the clothing masks](../media/turntable-ai.png)

1. For automatic generation, first open **Settings → Image generation → OpenAI Images**. Save an API key with access to the image model. The preset uses `gpt-image-1.5`. A compatible HTTPS provider must accept a multipart PNG at `/images/edits` and return a PNG in `data[0].b64_json`.
2. Open **Turntable → One image**, choose the front drawing, check the grid, then open **AI refinement**. Choose your provider and **Views + clothing**. Describe details the model cannot see, such as a small leather pouch on the back of the belt.
3. Check the destination and edit count on **Generate**. Each edit sends one eight-view PNG and its prompt to the selected provider and can incur charges. The first edit reconstructs the missing views together. The second labels visible clothing on the corrected drawings. You can also run either step alone. **Stop waiting** ignores an outstanding response and prevents subsequent requests. The provider may still charge for work already sent.
4. Inspect **Original** for reversed sides, repeated faces and invented equipment. Select a direction and tick **Only** to retry it with the other seven as references. Inspect **Mask** and **Suit** for cuffs, hems and exposed skin. Brush edits protect the drawing and its labels on later passes. Use **Reset mask** to unlock them, **Reset** with a compass direction to remove one AI drawing, or **Undo last pass** to revert the latest operation.
5. Choose **Preview walk**, **Apply changes** or **Save 8 walks** to keep the result. Saved angles and masks reopen locally. Generating frames, scrubbing the turn and exporting do not call the provider.

### Use PNG files without an API key

In **AI refinement**, choose **Use PNG files → Missing views → Export guide**. Open the PNG and same-named text prompt from the project's `exports/` folder in your image editor. Return a single PNG with four columns and two rows. Keep the original layout and solid magenta background. Choose **Import views**. Now export the **Clothing masks** guide from the updated drawings and import the color-coded result with **Import masks**. Each PNG can be up to 2048 pixels per side and 8 MiB. This route sends nothing from Sprite Studio to a provider.

The app uses the front view's palette, a single pixel grid, hard transparency and a common standing height for generated angles. Unusable cells fall back to the previous drawing or labels. Check any warnings before saving. A single front view leaves details on the back uncertain. The neutral suit fills covered areas and retains the visible outline of the costume.

## Try a complete loop

1. In a project, open **Turntable** from Home. Pick **Walk**. Drag horizontally to turn and vertically to tilt. Use **Front** to restore the reference camera. Click on the character to track a surface point through a turn.
2. In **Design**, change Pip's proportions or suit color. Turn on **Show bones** to check where the joints fall. In **Gear**, add a shield or saber and set the hand and drawing order. Select **Gear** alone to render equipment with the body hidden.
3. Under **Motion**, choose **12** poses per loop and **12 fps**. The walk lasts one second. **Smooth** interpolates the preview between poses. In **Field**, walk with the arrow keys or WASD.
4. Choose **Render → 8 directions → Export sheet** for a transparent PNG and matching JSON under the project's `exports/` folder. Each row is one direction. A column is one instant across all directions. The default walk has 96 frames.
5. For editable clips, choose **Save 8 animations**. This creates separate PNGs and opens the first draft in **Animate**. Save your timeline changes, then open **Playground**. Direction changes select the matching clip. Choose **Sprite sheets** to pack an individual edited clip in another layout.

**360° turn** freezes the current pose and renders it at evenly spaced angles starting at the front. **Current view** keeps the current camera throughout a motion. **Still** gives one pose per direction. The last frame of a loop never repeats its first sample.

## Bring your own artwork

- Use **Set views → Import images** for transparent PNG or WebP files. Use **Sprites** for files already imported. Choose a consistent neutral pose with separated arms and legs. One front view and one profile are sufficient to start. Opposing views alone leave an axis unconstrained.
- The compass follows screen directions. Assign `S SE E NE N NW W SW` in order, starting at the front and turning toward screen right. Files such as `fox-S.png` and `fox-E.png` can be matched automatically. Five drawings from front to back can fill eight positions with **Mirror missing**. Check asymmetric details afterward.
- For a sheet, choose the matching grid. **Swap**, **Flip**, **Shift 45°** and **Reverse order** adjust assignments without changing the files. To reuse an exported eight-way walk, choose its grid, pick one pose column and select **Assign all**. For an exported 16-, 32- or 64-angle turn, sample every second, fourth or eighth frame.
- To start with text, **Set views → Prompt** prepares a 4×2 or 8×1 draft in **Create**. Check the draft, style and provider before sending. The image provider controls the result. Verify alignment, alpha and pose consistency before using it.
- One setup is remembered per collection, including source references, fit, motion settings and wardrobe. Source pixels are read from the project when reopened. Replacing a setup leaves its previously saved clips in place. Create a new collection to keep a second setup.

## Pixel rendering

The single-image importer estimates a grid from recurring horizontal and vertical transitions. If multiple old grids are baked into one drawing, inspect the mask and adjust source pitch and frame size. One block maps to a single logical pixel when it fits. If a smaller frame is needed the importer selects representative source colors. Colored samples and gear use binary alpha. Stage, Field and Playground magnify each logical pixel by a whole number of display pixels. Use nearest-neighbor filtering and integer scale in your engine too.

At level camera tilt, the generated compass drawings retain six separate body parts for Idle, Walk and Run. Hidden limbs can emerge during a step. AI drawings and individually masked views use their own pixels on the six moving parts. Hidden limb pixels can come from the front. Arbitrary angles, extra unmasked drawings and other motions use the volumetric renderer. Dyes, mask corrections, source settings and motion are stored with the collection. Replacing the front or changing the grid can trigger a new mask. Direct layer exports include all separated clothing, even pieces hidden in the preview. To export a specific combination, use **Dressed → Render → Export sheet**.

## What the preview shows

| Control | Meaning |
| --- | --- |
| Compare | The nearest registered drawing alongside the render |
| Sources | Which input view supplied each visible body pixel |
| Depth | Camera-space distance across the visible surface |
| Normals | Local surface orientation estimated from neighboring depths |
| Parts | Estimated biped regions. Click a region to isolate it |
| Render → Pass / Part | Save a diagnostic pass or an isolated body region. Equipment appears in the full Color pass |

## How it works and where it can fail

The reconstruction worker registers silhouettes by height, preserving each drawing's aspect ratio. It carves an orthographic visual hull on a 32–128 px grid. With six or more views, one silhouette may disagree. The renderer projects the visible shell with a depth buffer and selects colors from nearby input cameras, penalizing occluded samples. A matching **Still** view at the drawing tilt preserves the registered source drawing.

The skeleton uses estimates of neck and hip position and an adjustable arm boundary. Clothing and weapons are separate drawings attached to joints. Hidden surfaces, holes, crossed limbs, differing poses and extreme camera tilts can produce gaps or color changes. Try more consistent views, adjust the drawing tilt, or inspect individual body regions. Use **Still** for a prop. For one front view choose **One image** for estimated angles, or **Rig** to place joints for custom poses.

## Public demonstrations behind this workflow

The public timeline reviewed through an [index of rm2kdev's posts](https://w.twstalker.com/rm2kdev) reached October 11, 2026. The first clearly identifiable Sprite Maker walkthrough found there was on December 19. The index has gaps, so that date only establishes the earliest demo verified in this review.

| Date in 2026 | What the creator showed |
| --- | --- |
| Dec 19 | [Base sprite, style, concepts, separate parts and clothing](https://x.com/rm2kdev/status/2134219588376330457) and [a full-art alternative](https://x.com/rm2kdev/status/2134226232481058941) |
| Dec 20–21 | [3D posing experiments](https://x.com/rm2kdev/status/2134668364794712502), [returning to illustrated sprites](https://x.com/rm2kdev/status/2134852304981590430) and [eight-direction action sets](https://x.com/rm2kdev/status/2134968200089481522) |
| Dec 22 | [Controlling body proportions and pose hints](https://x.com/rm2kdev/status/2135407449901584472) and [layering a wardrobe](https://x.com/rm2kdev/status/2135236085836132414) |
| Dec 23 | [SpriteMaker Neo walkthrough](https://x.com/rm2kdev/status/2135709212106015023) covering design, concept art, master views, motion, animation, wardrobe and export |
| Dec 24 | [Tracking landmarks](https://x.com/rm2kdev/status/2136038577805181413) and [separate models for shape, pixel selection and pose](https://x.com/rm2kdev/status/2136077465428635700) |
| Dec 25 | [Eight source sprites, an orbiting camera, inspection passes and field movement](https://x.com/rm2kdev/status/2136273626790052061). The [follow-up](https://x.com/rm2kdev/status/2136281527613030509) describes this as a separate experiment intended to fit between creating master sprites and animating them |

Sprite Studio implements these interactions independently with local geometry and procedural poses. The single-image workflow combines local silhouette and palette analysis with optional image edits through your chosen provider. Pip and the front-facing ranger are original fixtures in this repository.
