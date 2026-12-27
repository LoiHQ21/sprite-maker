# One image to eight directions

This pass exercised the native Linux desktop with a new GPT Image courier called Ember, then checked exported files independently. The comparison starts at 40d9774. The detached arm test compares two successive builds during this pass. Scores belong to this fixture and do not guarantee the same results for a different character.

## Reproduce with the Windows preview sample

1. Create a project. In **Turntable → One image**, select `Samples/Ember/Front.png`. Leave the 128 px frame and automatic grid in place.
2. Open **AI refinement → Use PNG files**. Import `Views.png` and then `Masks.png`. These are model responses to the two guides. Keep the original front locked. Check Original, Mask and Suit at each angle.
3. Paint a small mask correction. Switch angles, return, undo it and check the ownership of the mask. Try Cancel while you have an unsaved change.
4. Preview Walk. In Gear, hide the jacket and check the buttons. Restore all layers. Render Walk and Run with eight directions and 12 frames each at 12 fps. Export each dressed sheet and the separate layers.
5. Save eight walks and reopen the project. Check the 12-frame timelines under Animate. Choose **Quality → Analyze again** to refresh an older report. Move with WASD in Playground.

## Observations and regression coverage

| Test | Problem and correction | Result |
| --- | --- | --- |
| Front and scaled inputs | `pixel-grid.ts` mistook softened cells for smaller ones and included matte edges. Detect repeats, vote within cells and reject connected matte contamination. | The softened Ranger matched its 16 × 25 original. Tinted-matte mismatches fell from 215 to zero. Ember's pale edge count fell from 117 to zero. |
| Offline facings | `facings.ts` extended cap yellow down the back and broke the jacket into stripes. Restrict cap extent and prefer supported torso colors. | Yellow cells in the hair sample fell from 452 to zero. The sampled jacket column went from 4/20 to 20/20. Ranger and Pip stayed identical. |
| View and mask return | The neutral suit kept gold buttons. `ai-masks.ts` now checks the same colors at comparable heights in other angles and nearby garment support. | Seven views and eight masks imported. All 22 leaked gold pixels followed the jacket again. |
| Failed mask request | `AiRefine.svelte` repeated a successful views call. Select just the missing mask step after views succeed. | Simulated failure and retry used three requests instead of four. |
| Editing | `OneImage.svelte` and `ClothingEditor.svelte` lost undo state, retained a lock after undo, dropped notes and discarded edits. Track cuts by direction, save notes and guard dismissal. Reserve space for brush help. | Undo and redo restored exact pixels and mask ownership across angle changes. Notes survived reopen. Escape, Cancel and Change image protected pending edits. |
| Walk and run | `stride.ts`, `render.ts` and `ai-planes.ts` handle ground contact, aligned passes and assignment of sleeve pixels to arms. | Every walk reached the baseline. Runs cleared it by up to four pixels. Detached fragments fell from six frames to zero. |
| Export | The completion link moved the layer button. `TurntableSave.svelte` reserves space for progress and keeps actions in place. | Consecutive dressed and layer exports completed. Recombining the five layers exactly reproduced 192/192 dressed frames. All 96 saved Walk frames matched sheet tiles. |
| Diagnostics | `src-tauri/src/quality` counted transparent padding and treated hands as legs. Compare visible premultiplied pixels and require sustained lower-body coverage. | Walk-S had 12 distinct frames and 13 px alternating lift. Its nine false alerts cleared. All eight walks had zero active warnings with the v2 analyzer. |

## How to rerun automated checks

Run `bun test`, `bun run check`, `bun run build` and `cargo test --manifest-path src-tauri/Cargo.toml --lib`. For the loopback provider test, run `cargo test --manifest-path src-tauri/Cargo.toml --lib providers::turntable_ai -- --include-ignored`. The UI retry and editing tests require Python Playwright and Chromium. See `scripts/test-turntable-ui.py` for the command. These tests use simulated provider commands and a local HTTP server. The live GPT Image exercise used the manual PNG workflow.

A 128 px grid, hard alpha and palette checks constrain the output format. Small diagonal forearms, inferred clothing boundaries and unseen details still merit visual review. The neutral suit fills covered areas. It cannot recover the original body drawing under a garment.
