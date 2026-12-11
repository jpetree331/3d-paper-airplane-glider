# Paper Wings — Master Plan

This document breaks **Paper Wings: 3D Paper Airplane Glider** into 5 focused sprints (Sprint 0–4) following `HOW_I_WORK.md`. Each sprint ends with verification, a sprint report in `docs/reports/sprint-N.md`, and a single clean git commit.

---

## Sprint 0 — Scaffold, Standing Config & Headless Flight Physics Core
**Goal**: Initialize the Vite + TypeScript + Three.js + Vitest workspace, build the pure headless flight aerodynamics & airflow simulation (`src/sim/`), build the creased 3D paper airplane model with 4 selectable paper styles, and render an interactive playable flight sandbox with unit tests.

- **RECON**: Verify `LICENSE`, `.gitignore`, `.env.example`, `BUILD_BRIEF.md`, and `docs/research/2026-12-10-glider-architecture-and-art-pipeline.md`.
- **BUILD**:
  - `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/style.css`
  - `src/sim/types.ts`, `src/sim/flight.ts`, `src/sim/worldData.ts` (initial 5-room geometry/vent/hazard/collectible layout schema)
  - `src/art/paperPlane.ts` (multi-faceted creased 3D folded paper airplane with dynamic control-surface flutter, wingtip condensation trails, and 4 procedural paper textures)
  - `src/input.ts` (Keyboard + Gamepad + Touch/On-screen input unified mapper)
  - `src/main.ts` (initial playable loop with spring-damped Chase / Side / Wide cameras)
  - `tests/flight.test.ts` (Vitest tests for aerodynamics, energy conservation, updraft lift, Cozy vs Classic mode invariants, NaN guard)
- **VERIFY**: `pnpm test` passes; `pnpm build` passes with zero TS errors.
- **REPORT & COMMIT**: `docs/reports/sprint-0.md`, commit `Sprint 0: scaffold, headless flight physics, paper plane model, and tests`.

---

## Sprint 1 — Sunlit Diorama Room, Procedural PBR Textures & Airflow Mechanics
**Goal**: Build the procedural canvas PBR material workshop (albedo + bump + roughness maps for hardwood planks, wallpaper, rugs, brick, tiles, brass grilles, wood grain), build the interactive airflow visualizers (brass floor vents with rising wind ribbons, spinning ceiling fans, pop-up toasters, steaming kettles, dust motes), and render Room 1 (Sunlit Study) with full collision & airflow interaction.

- **RECON**: Read `BUILD_BRIEF.md` and `docs/reports/sprint-0.md`.
- **BUILD**:
  - `src/art/textures.ts` (procedural canvas PBR maps: albedo, bump, roughness for wood, wallpaper, woven rug, brick, tile, brass grille, book covers, paper styles)
  - `src/art/airflowFx.ts` (animated rising vent ribbons, swirling thermal particles, dust motes in sunbeams, all marked `userData.noAO = true`)
  - `src/art/foliage.ts` (instanced cupped leaf-card potted houseplants ported from `JamesIV4/art-pipeline/techniques/threejs-render-stack-and-foliage.md`)
  - `src/sim/collision.ts` (AABB furniture/wall/floor collisions, doorway passages, hazard hitboxes, collectible triggers, Cozy bounce vs Classic crash logic)
  - `tests/collision.test.ts` (Vitest tests for room transitions, Cozy no-fail guarantee, Classic life decrement & respawn, star/ring/rubberband pickups)
- **VERIFY**: `pnpm test` passes; `pnpm build` passes.
- **REPORT & COMMIT**: `docs/reports/sprint-1.md`, commit `Sprint 1: procedural PBR textures, leaf-card foliage, airflow FX, and collision sim`.

---

## Sprint 2 — Art-Pipeline Render Stack, Lighting Presets & Guide Ribbon
**Goal**: Port the complete `JamesIV4/art-pipeline` Three.js render stack (`EffectComposer` on `HalfFloatType` MSAA 4x, `RenderPass`, `GTAOPass` with `noAO` exclusion, `UnrealBloomPass` threshold 1.0, `OutputPass` NeutralToneMapping, custom Finish `ShaderPass` with sharpen/vignette/saturation/dither), build the single central `lightingPresets.ts` table (`Sunny Morning`, `Golden Afternoon`, `Cozy Sunset`) with procedural sky dome + `PMREMGenerator` + emissive lamp registry, and add the swirling translucent wind-guide ribbon (`guideTrail.ts`).

- **RECON**: Read `BUILD_BRIEF.md`, `docs/research/2026-12-10-glider-architecture-and-art-pipeline.md`, and `docs/reports/sprint-1.md`.
- **BUILD**:
  - `src/render/lightingPresets.ts` (single global lighting table, sky dome shader, PMREM env map at `environmentIntensity ~0.28`, emissive intensity scaling)
  - `src/render/renderStack.ts` (full `EffectComposer` pipeline, immediate `composer.setSize()`, GTAO `_overrideVisibility` wrapper skipping `userData.noAO`, live toggleable debug hooks)
  - `src/art/guideTrail.ts` (swirling wispy wind-guide ribbon using Hoskins sine-free hash, `mod(time, 600)`, near-camera fade, `noAO = true`)
  - `src/render/shadowRig.ts` (room-tracking tight ortho `PCFShadowMap` directional sun rig)
- **VERIFY**: `pnpm test` passes; `pnpm build` passes.
- **REPORT & COMMIT**: `docs/reports/sprint-2.md`, commit `Sprint 2: art-pipeline render stack, lighting presets, and swirling guide ribbon`.

---

## Sprint 3 — Complete 5-Room Miniature House, Collectibles & Game Loop
**Goal**: Craft all 5 richly furnished interconnected rooms (`Sunlit Study`, `Cozy Living Room`, `Sunbeam Kitchen`, `Playroom Loft`, `Conservatory & Attic Balcony`) plus the open-sky finale arch, place all Origami Stars, Wind Hoops, Rubber-Band Boosters, spinning ceiling fans, pop-up toasters, warm fireplace embers, and wire the complete game loop (Title screen, Mode/Style/Lighting pickers, Room banner notifications, HUD, Pause, Victory celebration, Retry, and resilient localStorage save state).

- **RECON**: Read `BUILD_BRIEF.md` and `docs/reports/sprint-2.md`.
- **BUILD**:
  - `src/art/houseBuilder.ts` (5 distinct, lovingly detailed miniature diorama rooms with architectural trim, baseboards, framed paintings, windows with sunlit volumetric shafts, furniture, interactive hazards, potted leaf-card plants, and balcony sky arch)
  - `src/art/collectibles.ts` (folded origami stars with emissive glow, translucent wind hoops, rubber-band pickups, particle burst celebrations)
  - `src/sim/gameState.ts` (room progression, star/ring combo scoring, lives, victory state, safe localStorage persistence)
  - `src/ui/hud.ts` (clean sunlit paper-craft title overlay, mode/paper/lighting selectors, crisp minimal flight HUD, camera/pipeline inspector toggle `P`, Victory & Classic Game-Over overlays)
  - `tests/gameState.test.ts` (Vitest tests for full 5-room progression, scoring, rubber-band boost, corrupt localStorage safety)
- **VERIFY**: `pnpm test` passes; `pnpm build` passes.
- **REPORT & COMMIT**: `docs/reports/sprint-3.md`, commit `Sprint 3: 5-room sunlit miniature house, collectibles, and full game loop`.

---

## Sprint 4 — 2-Op FM Synth Audio, Flight Juice, Polish & Independent Visual QA
**Goal**: Implement the 2-operator FM Web Audio engine (fixed chime ladders for Origami Stars, glassy Wind Hoop sparkles, rubber-band snap, velocity-mapped wind rush, soft paper crinkle, optional cozy FM gliding melody), add tactile flight juice (confetti bursts, subtle wing-flex & shadow blob indicator underneath the plane so kids can judge height over vents effortlessly, smooth launch-throw animation), write a polished public `README.md`, run independent verification (different-model Verifier subagent + live Browser visual/functional inspection with screenshots), fix any findings, scan for secrets, and push cleanly to GitHub.

- **RECON**: Read `BUILD_BRIEF.md` and `docs/reports/sprint-3.md`.
- **BUILD**:
  - `src/audio/fmAudio.ts` (2-operator FM synthesizer, SFX library, dynamic wind bed, optional cozy melody loop)
  - `src/art/particles.ts` (confetti bursts, star sparkles, boost ribbons, paper-drop shadow ring on floor/vents for effortless depth perception!)
  - `README.md` (showcase documentation with architecture overview, art-pipeline breakdown, controls, local setup, and MIT license)
- **VERIFY**:
  - `pnpm test` (all simulation & state tests green)
  - `pnpm build` (clean TS + Vite production bundle)
  - Live browser launch & visual QA across title screen, flight gameplay, all 3 lighting presets (`Sunny Morning`, `Golden Afternoon`, `Cozy Sunset`), and camera modes (`Chase` & `Classic Side-3D`) with zero console errors
  - Independent Verifier review against `BUILD_BRIEF.md`
  - Secret scan across full git history before pushing to `https://github.com/jpetree331/3d-paper-airplane-glider.git`
- **REPORT & COMMIT**: `docs/reports/sprint-4.md`, commit `Sprint 4: FM synth audio, flight juice, polish, and public README`.

---

## Sprints 5-7: audit fix plan (2026-12-10)
Source: `docs/AUDIT-2026-12-10.md`. Each sprint is verified by an independent verifier on a
different model, then reported, committed and pushed.

### Sprint 5 - Scale, flight feel and camera
**Goal**: Fix Jess's three playtest notes: the plane hidden by ceilings and walls (A1), rooms
that feel too small (A2), and flight that is too fast (A3). Also fix the sim bugs they touch
(B1-B3, B6-B10).
- **RECON**: The audit, `docs/research/2026-12-10-scale-speed-and-camera.md` (written before code).
- **BUILD**: plane at 0.6 scale with radius 0.26; retuned `FLIGHT_CONFIG`; `prevPos` with swept
  dividing-wall and hoop tests; an east wall that only opens at the arch; bounces that respect
  the push direction; mirrored glances off walls; ring combo decay; a fixed-timestep sim;
  `src/render/occlusion.ts` and `src/render/cameraRig.ts` (cutaway, fading, spring arm with
  boom swing); front walls and the conservatory end wall in `houseBuilder.ts`.
- **VERIFY**: `pnpm test`, `pnpm build`; browser check of all camera modes with the plane next
  to and behind a divider; in-game speed and U-turn measured through the dev-only
  `window.__paperWings` handle.
- **REPORT & COMMIT**: `docs/reports/sprint-5.md`, `Sprint 5: real-room scale, floaty flight, and an unblockable camera`.

### Sprint 6 - Make it a real game
**Goal**: Structure and polish so it plays like a finished game, plus the remaining gameplay,
input and HUD bugs (B4, B5, B11-B22).
- **BUILD**: room checkpoints and room select for unlocked rooms; a pause menu (resume,
  restart room, restart run, quit to title); a results screen (time, stars, per-room star
  rating) with bests saved per mode; a first-flight hint card; the gamepad working in every
  screen; storage access that can't crash boot; bounce and room-enter debounce; colliders
  that match the visuals; decor in updraft paths given colliders or moved; R costing a life in
  Classic; audio paused in hidden tabs.
- **VERIFY**: tests for every new state transition and fix; a browser playthrough in both modes.
- **REPORT & COMMIT**: `docs/reports/sprint-6.md`, `Sprint 6: room select, pause menu, results, saved progress, and gameplay fixes`.

### Sprint 7 - Art and readability pass (art-pipeline process)
**Goal**: Judge the plane, pickups and hazards from the real game camera and fix what doesn't
read (C2-C4) while keeping the established look (fidelity, not conformity). Fix C7-C9, the
performance items C5-C6, and the citations (C1).
- **VERIFY**: before/after captures at gameplay distance in all three lighting presets; a draw-call
  and FPS measurement before and after; a labelled options sheet for any taste call.
- **REPORT & COMMIT**: `docs/reports/sprint-7.md`, `Sprint 7: readability art pass, render fixes, and fewer draw calls`.

---

## Independent Verifier Prompt Template
```
You are the independent VERIFIER for Sprint N of Paper Wings (3d-paper-airplane-glider).
You did not build this. Read BUILD_BRIEF.md, paper_wings_master_plan.md (Sprint N),
and docs/reports/sprint-N.md. Inspect the actual files and git diff.
1. Is every requirement implemented or explicitly accounted for?
2. Run pnpm test and pnpm build yourself. Report exact results.
3. Does the report match the actual code?
4. Were any locked decisions, invariants, or guardrails broken (including public repo secret safety)?
Verdict: PASS, or FAIL with numbered must-fix items. Do not fix anything yourself.
```
