# Engineering notes

Technical findings about this fork: what was checked, what's broken, and what to improve. User-facing friction is tracked in [usability notes](usability-notes.md); explanations of how the app behaves are in the [Q&A](questions-and-answers.md).

Last updated 30 November 2026, at version 0.3.3 on branch `claude/laughing-carson-ls54a3`.

---

## Overall evaluation (30 November 2026)

Written after the first review, the roadmap audit, the UI inventory, and one real animation test (the ranger walk, which failed). Revisit after the parts-sheet and AI-strip tests.

**Update, 30 November 2026: the parts-sheet test passed.** A side-view character from a parts sheet walked with solid limbs and no stretching (8 frames at 83 ms). The owner's verdict: "kind of works". So the rig core is real, but it suits **side-view** games: it can't show depth, so front and back walks for top-down and isometric games need AI-drawn strips (the direction set tool, currently blocked; see the [Q&A](questions-and-answers.md#is-the-rig-only-for-side-view-games)).

**Bottom line:** strong engineering underneath, an unfinished product on top, and the headline feature, character animation, not yet proven.

| Area | Verdict |
| --- | --- |
| Engineering core (backend, pipeline, tests) | Good |
| Feature breadth | Good, but six features are blocked by the missing worktree button |
| Still sprites, packs, effects, export | Probably useful today (lightly tested) |
| Character animation, the headline feature | Not proven; failed the one real test |
| Ease of use | Poor |
| Code maintainability | Fair; the frontend is hard to work in |
| Project health upstream | Abandoned |

**Strengths**

- A real, well-tested Rust core: 331 tests, 328 passing here (2 fail only because of the container, 1 is skipped by design). Frames are rendered deterministically and validated for sliding feet, size drift, static motion, and broken loops.
- Everything on the G01–G29 roadmap is built; most of it is wired end to end.
- Local-first and open: ordinary PNG files in the user's folder, the user's own AI subscription, MIT licence.
- Thoughtful pipeline design: anchors, strip splitting, size contracts, a parts-based rig that avoids tearing, an MCP server.
- Still sprites worked in testing (the 128×128 ranger).

**Weaknesses**

- The main promise failed in practice: the ranger walk was unusable (front-facing sprite, single-image rig, no warning).
- Built for its author: jargon, hidden prerequisites, ten tabs and about thirty frame tools at once, six features permanently greyed out.
- Poor reliability around the AI steps before this fork's fixes: vanishing errors, a dead retry, timeouts at Codex's default reasoning level. This suggests the AI paths were rarely exercised end to end.
- Slow (minutes per AI step, five-minute cap), and every attempt uses the user's AI credits.
- Depends on third-party command-line tools that change often.
- Upstream is inactive, so this fork carries all maintenance.
- Frontend code is dense: single-line components, almost all state in one 800-line file, no frontend tests in CI.

**What decides whether it's worth continuing**

1. The parts-sheet walk test (steps in the [Q&A](questions-and-answers.md), "What's the best way to use the rig?").
2. The AI-strip test (`/sprite` strip plus Import strip, also in the Q&A).

If either produces a walk usable in a game, the core works and the UI work in the [UI inventory](ui-inventory.md) is worth doing. If neither does, character animation is a research problem, and the app's value is as a still-sprite and pack generator with a good export pipeline. Until then, only the cheap UI fixes (about a day) are worth making; hold the Animate wizard.

## Status

- **Fork:** `LoiHQ21/sprite-maker`, forked from `JohnKinyanjui/sprite-maker`.
- **Upstream:** `main` is identical to the fork's `main`. The last upstream commit was 25 September 2026 (v0.3.3). Since then upstream has had one open issue (#17, a screenshot-only UI report with no details) and one unmerged pull request (#18, below).
- **This fork's work** is on `claude/laughing-carson-ls54a3`, not yet merged into the fork's `main`. See [Changes in this fork](#changes-in-this-fork).
- **Size:** about 64,500 lines: roughly 49,500 Rust, 4,000 Python, and the rest Svelte/TypeScript.

---

## Building and testing

### Getting a Windows installer

The fork has no local toolchain on the owner's PC; installers are built on GitHub Actions.

- Workflow: `.github/workflows/build-installers.yml`, Windows only for now. It runs on every push to `main` or `claude/**` and on manual dispatch, and uploads the NSIS `.exe` and `.msi` as a run artifact (kept 14 days). It creates no tag or release.
- A build takes about 18 minutes; most of that is compiling Rust.
- GitHub Actions had to be enabled on the fork by hand (forks start with workflows off).
- To add macOS or Linux, copy the matrix and platform steps from `release.yml`.
- **Careful with `release.yml`:** it runs on tags and manual dispatch, and publishes a public GitHub release.

### Checks to run before pushing

```bash
bun install --frozen-lockfile
```

```bash
bun run check
```

```bash
bun test
```

At the time of writing: `bun run check` reports 0 errors and 8 warnings (unused CSS selectors in `AnimationEditor.svelte`), and `bun test` passes 107 tests.

### Rust tests in a Linux container

`cargo test --lib --manifest-path src-tauri/Cargo.toml` needs the Tauri system libraries (`libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`) and the bundled ffmpeg (`bash scripts/fetch-ffmpeg.sh`).

Result on 30 November 2026: 328 passed, 1 ignored by design, 2 failed. The two failures are `providers::discovery_tests::login_shell_timeout_kills_descendants` and `login_shell_output_is_bounded_when_descendants_inherit_handles`. They fail only in containers whose PID 1 doesn't reap orphaned processes: the killed process becomes a zombie, and `kill -0` still succeeds on it. Not an app bug.

The Rust build also prints 13 compiler warnings (pre-existing).

### Testing the UI without the desktop app

The Svelte frontend runs in a normal browser with `bun run dev` if `window.__TAURI_INTERNALS__` is replaced by a mock that answers `invoke` calls. That's how screenshots and UI checks were done in this fork. The mock isn't committed; it could be worth adding under `scripts/` for UI tests.

---

## Roadmap audit

The upstream roadmap (`docs/en/gap-closure-roadmap.md`, features G01–G29) is marked complete. Checked on 30 November 2026 by tracing each feature from its Tauri command, through `src/lib/api.ts`, to the component that calls it:

- **Built and reachable:** harden, clean alpha, snap grid (G01, G05), per-frame scoring (G09), facing check (G10), video import wizard (G11), contract retry dialog (G12), regional regen with brush mask (G14, G22), rig interpolation and rig-rendered in-betweens (G15, G27), character profile (G06), anchor view presets (G24), GIF export (G19), Sessions tab (G28), the twelve MCP tools (G07, G21), fixture regression tests (G17, G20).
- **Built but switched off in every project:** character pack export (G02), production score badge (G04), motion batch (G03, G18), direction set and character contract (G13), worktree shared palette (G25). They need a non-General worktree; `activeWorktreeId()` in `src/lib/workspace-load.ts` returns `undefined` for the General worktree, and no UI opens `WorktreeDialog` (`worktreeDialog` is never set to `true` in `src/routes/+page.svelte`).
- **Deferred on purpose:** optical flow (G16, G29).
- The roadmap's English checklist leaves Phase 8 unticked; the Italian status file and `competitive-pipeline.md` mark it shipped. The checkbox is stale.

---

## Generation pipeline

How a still sprite is made (details in the [Q&A](questions-and-answers.md#at-its-core-how-is-a-sprite-generated)):

1. `infer_brief` (`src-tauri/src/sprite_harness/routing.rs`) routes by keywords to character, creature, effect, prop, terrain, or tileset; size, frames, and FPS come from the chat profile or the prompt.
2. `studio_prompt` (`src-tauri/src/sprite_harness/prompt.rs`) builds the instruction prompt from the harness for that kind, style presets, quality gates, skills, references, and the handoff contract.
3. `start_provider_request` (`src-tauri/src/providers/run.rs`) launches the user's AI command-line tool in the workspace. A configured external image API (Grok, Gemini, OpenAI-compatible) is called first by the app (`execute.rs`, `external_source.rs`) and its image attached.
4. The agent generates the master with its native image tool, then **improvises Python** to remove the background, downscale with nearest-neighbour, and clean the palette, and writes `.sprite-studio/last-generation.json`. Static props and terrain objects skip the image tool and are drawn from a JSON shape spec by `src-tauri/resources/sprite_tool.py`.
5. The frontend finalizes: manifest freshness check, asset registration, versions, quality analysis.

Findings:

- **Cleanup is improvised per run.** Background removal, downscaling, and palette cleanup are written fresh by the agent each time, so results vary, runs are slow, and they cost tokens. A bundled, tested cleanup script (or Rust command) the agent just calls would make this faster and consistent. Probably the single best quality and speed improvement for still sprites.
- **Static props are drawn by code** (`sprite_tool.py` primitives), so they look cruder than painted characters. Consider letting props use the image generator too.
- **The instructions forbid pose sheets** ("Pose sheets remain forbidden"), which contradicts the strip-first advice in the user guide, the Import strip tooling, and the direction set tool, which asks the AI for one horizontal strip per facing (`src-tauri/src/pipeline/direction_set.rs`).

## Rig system

Two engines, chosen per master image (`src-tauri/src/rig/parts_render.rs`, `render_rig_against_master`):

- **Single-image ("classic") rig.** Points and capsule bones are guessed from one finished picture. `ik.rs` assigns every opaque pixel to its nearest capsule; `mesh.rs` builds an adaptive grid with smooth four-bone weights and warps the image. Hidden areas don't exist, so limbs smear and stretch, and overlapping capsules pull the wrong pixels. `ai_suggest_rig_points` asks the AI for a whole new skeleton every call (`rig_suggestion_prompt`).
- **Parts rig.** When the master was assembled from a parts sheet (`.sprite-studio/parts/<slug>/`, see `parts.rs`), the skeleton is exact and fixed; `parts_render.rs` moves whole part images with RotSprite-style sampling. `ai_suggest_rig_points` then asks only for poses (`rig_frames_prompt`).
- Parts sheets are only requested in the two-pass flow: no slash command, no selected sprite, Rig/Polish/Redraw mode, motion and new-character words in the prompt (`needsNativeRigMasterPhase` in `src/lib/rig-animation-orchestrator.ts`), and a humanoid subject (`parts_master_canvas` in `src-tauri/src/sprite_harness/prompt.rs`).
- Validation (`validate.rs`) rejects static motion, rigid bodies during locomotion, duplicate frames, and loops that don't close.

## Known bugs and technical debt

### Bugs

- **The MCP server opens a different database from the desktop app.** `APP_IDENTIFIER` in `src-tauri/src/lib.rs` is still `com.jakes.sprite-maker`, but the app uses Tauri's `app_data_dir()` with identifier `com.johnkinyanjui.sprite-studio`. Fixed in upstream PR #18.
- **Unmerged upstream PR #18** ("Fix path-safety, shared-DB, and crash bugs from repo audit", closed unmerged by its own author on 15 October 2026, never reviewed). It changes 21 files: backup import and restore rejecting paths outside the project; slug sanitising; refusing to delete the home folder; running app-owned Python from the app data folder; replacing symlinks instead of writing through them; crash fixes for vertical strip scoring and rig in-between indices; adjacent-frame interpolation. The branch is fetchable as `refs/pull/18/head` from upstream. Worth porting with its tests.
- **Joint placement can still time out.** The provider call has a fixed five-minute limit (`src-tauri/src/providers/prompt.rs`). Capping reasoning at medium helps, but nothing shows progress against the limit.

### Technical debt

- **Dense code.** Many Svelte components are written as very long single lines (`AnimationEditor.svelte` is about 89 KB in about 610 lines), and `src/routes/+page.svelte` holds almost all app state in about 800 lines. This makes changes risky and diffs hard to read. Splitting state into stores and formatting components would help.
- **CI doesn't run the frontend tests.** `.github/workflows/ci.yml` runs `bun run check` but never `bun test`.
- **Backend error shapes.** Tauri commands reject with `{ code, message }` objects. Frontend code that does `error instanceof Error ? error.message : String(error)` gets `"[object Object]"`. Use `studioErrorCode` and `errorMessage` from `src/lib/types.ts`; this was the cause of the dead motion retry.
- **Naming drift.** Backend error text says "Auto-suggest"; the Rig tab button is "Auto place".
- **Docs in two languages.** Every upstream doc exists in English and Italian. The fork's new docs (this file, the Q&A, the usability notes) are English only, and the Italian user guide is falling behind.
- **Upstream language policy.** The roadmap says "Italian UI strings stay Italian". This fork made the interface English; that matters only if changes are offered back upstream.

---

## Changes in this fork

Newest first; see `CHANGELOG.md` under "Unreleased" for the user-facing summary.

| Commit | Change |
| --- | --- |
| `b876e04` | Failed rig animations recorded in the chat; error toasts persist; fit warnings as notices; motion retry fixed; joint placement capped at medium reasoning; short `/animate` display prompt; motion extraction stops at the sentence end; "Edit sprite" renamed "Open sprite"; usability notes added |
| `c92890f`, `7dcf532` | Close confirmation; Settings grouped into defaults and setup; chat-settings tab hints; Q&A added |
| `3f4bc34`, `a626776` | Windows installer workflow; three unused components removed (`WelcomeScreen`, `WorkspaceSidebar`, `WorkspaceTabs`) |
| `e5673a3` | Setup commands shown as inline code in Settings |
| `211f89b` | English interface; provider setup guidance; Guide rendering and links fixed; README quick start |

---

## Licence and distribution

Not legal advice; a working summary.

- The code is MIT licensed (copyright John Kinyanjui). Using, modifying, and selling it are allowed, provided the copyright and licence notice ship with every copy.
- The name "Sprite Studio" and its logo aren't covered by the licence. Rebrand before selling.
- Installers bundle a GPL build of ffmpeg (`scripts/fetch-ffmpeg.*`). Distributing it means following ffmpeg's licence terms, or dropping the bundle and asking users to install ffmpeg themselves.
- Generation runs through the user's own Codex, Cursor, or Antigravity account. Commercial use of the output and automation of those tools depend on each provider's terms.
- Third-party Rust and JavaScript dependency licences haven't been audited.
- Windows installers are unsigned; signing needs a code-signing certificate (see the README's Windows section).

---

## Ideas for later

- A "New worktree" button, or make the worktree-only features work in General.
- Reuse a sprite's saved rig on the next `/animate` instead of asking the AI for joints every time.
- Show elapsed time against the five-minute limit while the AI places joints.
- Defaults for animation mode and generation size in Settings.
- Commit the browser mock and add Playwright UI tests to CI.
- Port upstream PR #18.
