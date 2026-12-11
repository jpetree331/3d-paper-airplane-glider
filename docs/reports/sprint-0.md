# Sprint 0 — Scaffold, Standing Config & Headless Flight Physics Core

## What shipped
- Project configuration pinned to `BUILD_BRIEF.md` versions: `package.json`, `tsconfig.json`, `vite.config.ts` (port `5174`), `index.html`, `src/style.css`.
- Headless simulation core (`src/sim/`):
  - `src/sim/types.ts` — Strongly typed data shapes for flight state, rooms, airflows, hazards, collectibles, and events.
  - `src/sim/worldData.ts` — Full 5-room contiguous sunlit house layout (`Sunlit Study`, `Cozy Living Room`, `Sunbeam Kitchen`, `Playroom Loft`, `Conservatory & Attic Balcony`) with open arched doorways, furniture solids, 12 airflow volumes, 4 animated hazards, 30 collectibles, victory arch, and wayfinding guide waypoints.
  - `src/sim/flight.ts` — Arcade-aerodynamic flight solver (`stepFlight`, `sampleAirflowAt`, `createPlaneState`) with energy-conserving pitch/speed exchange, inertial banking turns, Cozy vs Classic tuning, updraft height tapering, stall protection, and finite/NaN invariant recovery.
- Folded 3D Paper Airplane actor (`src/art/paperPlane.ts`) with crisp faceted crease geometry, upturned wingtip winglets, 4 procedural canvas paper styles (`notebook`, `crimson`, `blueprint`, `gold`) with paper-fiber bump maps, twin wingtip air trails, and boost glow ring.
- Unified Keyboard + Gamepad + Virtual-axis input handler (`src/input.ts`) and initial playable bootstrap (`src/main.ts`).
- Vitest simulation test suite (`tests/flight.test.ts` — 5 tests).

## Deviations from the brief
- None.

## Implementation decisions
- Used `YZX` Euler orientation (`-roll, yaw, pitch`) on the `+X`-facing paper airplane mesh so banking, heading, and pitch align naturally without gimbal quirks.
- Set `vite.config.ts` `base: './'` so the static `dist/` bundle deploys cleanly on both root domains and GitHub Pages subpath hosting.

## What you need to do once
- None.

## What's deferred
- Full room geometry, procedural PBR room textures, leaf-card foliage, airflow FX, and collisions (Sprint 1).
- Art-pipeline EffectComposer render stack, lighting presets, and swirling guide ribbon (Sprint 2).
- Complete 5-room diorama furnishing, collectibles, and HUD/game loop (Sprint 3).
- 2-op FM Web Audio synth, particle juice, README, and live browser QA (Sprint 4).

## Verification
- `pnpm --dir e:\git\3d-paper-airplane-glider test`: **PASS** — 1 test file, 5/5 tests passed (`tests/flight.test.ts`).
- `pnpm --dir e:\git\3d-paper-airplane-glider build`: **PASS** — `tsc --noEmit` exited 0; `vite build` produced `dist/` in 887ms.
- Live browser visual verification: deferred until Sprint 3/4 when full house + render stack + HUD are wired.
