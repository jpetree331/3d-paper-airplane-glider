# Sprint 3 — Complete 5-Room Miniature House, Collectibles & Game Loop

## What shipped
- `src/art/houseBuilder.ts` — Full 5-room interconnected sunlit diorama house matching every collision AABB, doorway, vent, and hazard in `worldData.ts`:
  - **Room 1: The Sunlit Study** — Oak writing desk, glowing emerald banker's lamp, colorful stacked hardcovers, bookshelf credenza, framed painting, sunlit window shafts, sheer fluttering curtains, cupped-leaf potted plant.
  - **Room 2: Cozy Living Room** — Geometric woven rug, plush armchair, walnut coffee table, reading sofa, brick hearth & chimney with flickering HDR embers, spinning 4-blade wooden ceiling fan, twin potted leaf-card plants.
  - **Room 3: Sunbeam Kitchen** — Checkered ceramic tiles, butcher-block island, steaming copper kettle, classic *Glider* chrome pop-up toaster with animated toast slices synchronized to `getToasterPopFraction()`, hanging copper pans, back counter, breakfast table.
  - **Room 4: Playroom Loft** — Pastel wallpaper, stacked toy block castle, red-and-gold Bouncy Toy Drum, oscillating brass desk fan, hanging glowing paper lanterns, wooden loft stairs, playroom ceiling fan.
  - **Room 5: Conservatory & Attic Balcony** — Terracotta tiles, arched glass skylight beams, potting benches, warm flickering lantern candle, 6 lush cupped-leaf potted plants, Golden Sunlit Balcony Victory Arch, and 16 smooth puffy exterior clouds.
- `src/art/collectibles.ts` — Folded multi-pointed HDR Origami Stars, double-ring translucent Wind Hoops (`noAO = true`), and coiled amber Rubber-Band Boosters with bobbing/spinning animation.
- `src/sim/gameState.ts` — Headless progression state, scoring, rubber-band boosts, Classic lives/extra-life milestones, and schema-validated resilient `localStorage` preferences.
- `src/ui/hud.ts` — Paper-craft title overlay with live Mode / Paper Style / Time-of-Day Lighting pickers, minimal in-flight HUD, room entry banners, airflow updraft tag, live Art Pipeline Inspector (`P`), Pause, Victory, and Classic Retry overlays.
- `src/main.ts` — Full integration of `ArtPipelineRenderStack`, `LightingRig`, `SunlitHouseDiorama`, `AirflowFxSystem`, `WindGuideRibbon`, `CollectibleVisuals`, `PaperPlaneActor`, 3 camera modes (`Chase`, `Classic Side`, `Cinematic Wide`), and live title-screen diorama flyby.
- `tests/gameState.test.ts` — Vitest suite verifying corrupt `localStorage` resilience, scoring, boosts, Classic lives/gameover, and Victory progression.

## Deviations from the brief
- None.

## Implementation decisions
- Configured `WebGLRenderer({ antialias: false })` because MSAA 4x is performed on the `HalfFloatType` `EffectComposer` render target in `ArtPipelineRenderStack`.
- Kept `Chase` camera clamped on the open `+Z` diorama side so room walls never occlude the player's view of the paper airplane.

## What you need to do once
- None.

## What's deferred
- 2-operator FM Web Audio engine, confetti/sparkle particles, floor drop-shadow depth helper, public `README.md`, live browser visual QA, and independent verifier pass (Sprint 4).

## Verification
- `pnpm --dir e:\git\3d-paper-airplane-glider test`: **PASS** — 3 test files, 11/11 tests passed (`tests/flight.test.ts`, `tests/collision.test.ts`, `tests/gameState.test.ts`).
- `pnpm --dir e:\git\3d-paper-airplane-glider build`: **PASS** — `tsc --noEmit` exited 0; `vite build` bundled 34 modules in 1.26s.
