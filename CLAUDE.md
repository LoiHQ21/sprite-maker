# Notes for AI coding sessions

Sprite Studio: a Tauri 2 desktop app (Svelte 5 frontend in `src/`, Rust backend in `src-tauri/`, bundled Python helpers in `src-tauri/resources/`) that drives the user's own AI command-line tool (Codex, Cursor, or Antigravity) to make 2D game art.

## Read these first

- `docs/en/usability-notes.md`: what users find hard to use, open and fixed. Add to it whenever something confusing comes up.
- `docs/en/engineering-notes.md`: technical findings, known bugs, build and test setup, upstream status.
- `docs/en/questions-and-answers.md`: checked answers about how the app behaves.
- `docs/en/ui-inventory.md`: every screen with a screenshot (`docs/ui/`), its problems, and the UI improvement ideas under discussion.

Keep these three files up to date as part of any change they cover.

## Working rules

- The interface is English. Don't add Italian UI strings, even though upstream's roadmap asks for them.
- Before pushing, run `bun run check` and `bun test`. Rust changes also need `cargo test --lib --manifest-path src-tauri/Cargo.toml`.
- Backend commands reject with `{ code, message }` objects. Read them with `studioErrorCode` and `errorMessage` from `src/lib/types.ts`, never `String(error)`.
- The owner tests on Windows using installers built by `.github/workflows/build-installers.yml` (a push to `claude/**` or `main` starts a build). There is no local toolchain on their PC.
- Put new pure logic in `src/lib/*.ts` with a test in `scripts/*.test.ts`, rather than adding to `src/routes/+page.svelte`.
