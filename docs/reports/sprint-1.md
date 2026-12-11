# Sprint 1 — Procedural PBR Textures, Leaf-Card Foliage, Airflow FX & Collision Simulation

## What shipped
- `src/art/textures.ts` — Procedural canvas PBR material factory generating paired sRGB albedo and bump textures for honey-oak hardwood planks, checkered kitchen tiles, conservatory terracotta tiles, 5 room wallpapers, woven geometric living-room rug, hand-laid brick hearth, slatted metallic brass floor vents, fabrics, copper, sheer curtains, and glass skylights.
- `src/art/foliage.ts` — Faithful Three.js port of `JamesIV4/art-pipeline/techniques/threejs-render-stack-and-foliage.md`: potted houseplants built from instanced cupped 4-triangle leaf cards on Fibonacci lobe points, per-instance `aShadeN` blended lobe/crown normals patched in `onBeforeCompile`, double-sided without back-face normal flip, 4-step analytic AO tint ramp + 4% accent leaves, dark inner filler core (`0.72x` radii, `envMapIntensity = 0`), and `userData.noAO = true`.
- `src/art/airflowFx.ts` — Animated translucent rising airflow ribbons over brass floor grates and warm thermals, horizontal desk-fan air streaks, and 260 drifting sunlit dust motes (all tagged `userData.noAO = true`).
- `src/sim/collision.ts` — Headless collision, doorway passage, hazard animation timing (`getToasterPopFraction`), Cozy no-fail bounce recovery, Classic crash/hazard handling, bouncy Toy Drum launch, collectible pickup triggers, and Victory Arch detection.
- `tests/collision.test.ts` — 4 Vitest suites covering Cozy no-fail invariants, Classic floor/toaster hazards, doorway passage, Toy Drum bounce, collectibles, and Victory Arch.

## Deviations from the brief
- None.

## Implementation decisions
- Kept `src/main.ts` light until Sprint 2/3 wires the full render stack and 5-room diorama house builder, while verifying all Sprint 1 art modules under strict `tsc --noEmit` and simulation invariants under Vitest.

## What you need to do once
- None.

## What's deferred
- Full `EffectComposer` art-pipeline stack, central lighting presets, and swirling wind-guide ribbon (Sprint 2).
- Complete 5-room miniature diorama assembly, collectible meshes, and HUD/game loop (Sprint 3).

## Verification
- `pnpm --dir e:\git\3d-paper-airplane-glider test`: **PASS** — 2 test files, 9/9 tests passed (`tests/flight.test.ts`, `tests/collision.test.ts`).
- `pnpm --dir e:\git\3d-paper-airplane-glider build`: **PASS** — `tsc --noEmit` exited 0; `vite build` succeeded in 902ms.
