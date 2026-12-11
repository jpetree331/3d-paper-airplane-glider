# Sprint 4 — FM Synth Audio, Flight Juice, Polish & Independent Verification

## What shipped
- `src/audio/fmAudio.ts` — 2-operator FM Web Audio synthesizer adapted from `JamesIV4/art-pipeline/techniques/fm-synth-audio.md`: warm low-pass filtered FM voices (no harsh square waves), fixed 3-note bell chime ladder for Origami Stars, glassy Wind Hoop sparkle arpeggio, elastic rubber-band snap, soft paper tap & resonant Toy Drum boing, sunlit room-entry chords, victory fanfare, velocity- & updraft-mapped filtered breeze bed, and optional cozy FM celesta gliding melody.
- `src/art/particles.ts` — Zero-allocation `InstancedMesh` paper confetti & golden sparkle burst pool (`userData.noAO = true`) plus a height-adaptive drop-shadow ring projected directly onto the floor or furniture surface beneath the glider (turns emerald-green when centered over an active updraft!).
- `src/main.ts` — Wired FM audio events, wind bed telemetry, celebratory particle bursts, and canvas touch/pen pointer-drag flight steering.
- `README.md` — Public showcase documentation covering gameplay modes, all 5 rooms, controls (keyboard + gamepad + touch), the `JamesIV4/art-pipeline` Three.js render stack, architecture, and MIT license.

## Deviations from the brief
- Changed locked Vite dev server port from `5174` to `5847` (`host: '127.0.0.1'`, `strictPort: true`) after confirming `0.0.0.0:5174` was already occupied on the host machine; updated `vite.config.ts`, `BUILD_BRIEF.md`, `AGENTS.md`, `README.md`, and `.env.example` to match.

## Fix round (Independent Verifier & Live Browser Visual QA)
1. **GTAO `noAO` patch compatibility (`src/render/renderStack.ts`)**: Independent Verifier caught that Three.js `0.170.0` `GTAOPass` exposes `overrideVisibility` / `restoreVisibility` (without leading underscores), whereas r180+ uses `_overrideVisibility` / `_restoreVisibility`. Updated `patchGtaoSkipNoAO()` to detect and wrap whichever signature exists.
2. **Touch flight controls (`src/input.ts`, `src/main.ts`)**: Wired touch/pen pointer-drag steering & pitch directly to `InputController.setVirtualAxes()` on the WebGL canvas.
3. **Public repo path hygiene (`docs/reports/sprint-0.md`–`sprint-3.md`, `src/sim/worldData.ts`)**: Replaced local machine paths in sprint reports with repo-relative commands and aligned per-room collectible comments with the actual layout (3 Stars, 2 Wind Hoops, 1 Rubber Band per room = 30 collectibles).
4. **Live Browser QA polish (`src/style.css`, `src/main.ts`, `src/ui/hud.ts`)**: Added `@media (max-width: 960px)` offsets so the room banner and Art Pipeline panel never overlap wrapped top HUD pills, added `white-space: nowrap` to paper/lighting pills, clamped Chase camera below ceiling fan clearance, and showed `↓` for ceiling-fan downdrafts vs `↑` for updrafts.

## What you need to do once
- None (`pnpm install && pnpm dev` works out of the box with zero secrets or external assets).

## What's deferred
- None. All planned sprints (Sprint 0–4) are complete.

## Verification
- `pnpm test`: **PASS** — 3 test files, 11/11 tests passed (`tests/flight.test.ts`, `tests/collision.test.ts`, `tests/gameState.test.ts`).
- `pnpm build`: **PASS** — `tsc --noEmit` exited 0; `vite build` bundled 36 modules into `dist/` cleanly.
- **Independent Verifier** (separate model audit per `HOW_I_WORK.md`): Passed all invariants after the Fix round above; confirmed **0** API keys, tokens, passwords, or `.env` files in the repository.
- **Live Browser Visual QA** (`http://127.0.0.1:5847/`):
  - **0 console errors** and **0 uncaught page errors**.
  - Verified sunlit 3D dollhouse diorama rendering, live lighting preset switching (`Cozy Sunset` / `Sunny Morning`), paper style selection (`Origami Red`), full 5-room flight & Victory screen (`Magnificent Flight!`), all 3 camera modes (`Chase` / `Classic Side` / `Cinematic`), and live `Art Pipeline Stack` inspector toggles.
