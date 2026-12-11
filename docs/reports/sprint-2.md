# Sprint 2 — Art-Pipeline Render Stack, Lighting Presets & Guide Ribbon

## What shipped
- `src/render/lightingPresets.ts` — Single global lighting table (`Sunny Morning`, `Golden Afternoon`, `Cozy Sunset`) with right-shoulder sun azimuths (`64°/72°/80°`), colored blue `HemisphereLight` shadow fill, procedural Sky Dome shader feeding `PMREMGenerator.fromScene` at `environmentIntensity` `0.26–0.28`, central emissive lamp/ember/sunbeam registry, and texel-snapped room-tracking `PCFShadowMap` (`2048×2048`) directional sun rig.
- `src/render/renderStack.ts` — Full Three.js port of `JamesIV4/art-pipeline/techniques/threejs-render-stack-and-foliage.md`:
  - `EffectComposer` on `WebGLRenderTarget({ type: THREE.HalfFloatType, samples: 4 })` with immediate `composer.setSize(width, height)` fix.
  - Strict pass order: `RenderPass` → `GTAOPass` (radius 0.8, distanceExponent 1.4, thickness 1.2, scale 1.15, 16 samples, Poisson denoise radius 6, `_overrideVisibility` patched to hide `userData.noAO` meshes) → `UnrealBloomPass` (threshold 1.0, strength 0.28, radius 0.45) → `OutputPass` (`NeutralToneMapping`) → Finish `ShaderPass` (4-tap sharpen 0.27, aspect-correct vignette 0.26, saturation 1.12, interleaved gradient noise dither `±0.5/255`).
  - Live runtime toggles for GTAO, Bloom, and Finish passes.
- `src/art/guideTrail.ts` — 3-strand swirling translucent wind-guide ribbon adapted from `magic-guide-trail.md` using Hoskins sine-free `hash2`, wrapped `mod(uTime, 600.0)`, near-camera fade, and `userData.noAO = true`.

## Deviations from the brief
- Consolidated `shadowRig.ts` directly into `LightingRig.trackFocus()` inside `src/render/lightingPresets.ts` so the directional sun vector, shadow ortho frustum, sky dome, and PMREM environment cannot drift out of sync.

## Implementation decisions
- Added texel-grid snapping (`0.25 m`) to `LightingRig.trackFocus()` so moving the shadow box as the glider flies across the 134 m house does not cause shadow-edge shimmer.

## What you need to do once
- None.

## What's deferred
- Wiring the full 5-room miniature house, collectibles, HUD, and render stack into `src/main.ts` (Sprint 3).
- FM Web Audio synth, flight particles, README, and live browser visual QA (Sprint 4).

## Verification
- `pnpm --dir e:\git\3d-paper-airplane-glider test`: **PASS** — 2 test files, 9/9 tests passed.
- `pnpm --dir e:\git\3d-paper-airplane-glider build`: **PASS** — `tsc --noEmit` exited 0; `vite build` succeeded in 930ms.
