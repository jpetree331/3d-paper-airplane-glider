# Sprint 7 — Readability art pass, render fixes, and fewer draw calls

Builder: Claude Opus 5.5 (Claude Code), 2026-12-10. Source: `docs/AUDIT-2026-12-10.md`,
step 3 of the fix plan. Process: `JamesIV4/art-pipeline`.
- Research note written before code: `docs/research/2026-12-10-readability-art-pass.md`.
- Before captures taken from the real game camera in all three lighting presets.
- The taste call is offered as a labelled options sheet.
- Established designs kept (fidelity, not conformity).

## What shipped

**Readability (audit C2–C4)**
- `src/art/paperPlane.ts`: an **ink outline** on the plane's folds and silhouette.
  - Screen-space fat lines (`LineSegments2` + `LineMaterial`), a constant
    `PLANE_OUTLINE_PX = 1.6` px at any distance, colour `#2b3445`.
  - Replaces the old 1 px lines at 0.36 opacity, which vanished at distance.
  - Blueprint paper keeps its light lines.
  - `setResolution()` is wired to window resize in `main.ts`.
- `src/art/collectibles.ts`: **dark outline shells** on stars (1.13×) and rubber bands
  (1.16×), using back faces in `#4a2a0c`. Emission is unchanged.
- `src/render/cameraRig.ts`: the Side camera sits 2.2 u above the plane looking down
  ~15°, so the wings show instead of a knife-edge profile.
- `src/render/occlusion.ts`:
  - Walls in the line of sight fade to 8% (was 16%, which read as speckle).
  - Shadow-casting pieces in the dollhouse cutaway go to opacity 0 instead of
    `visible = false`, so their shadows stay (seen in game: the conservatory roof ribs).
- **Options sheet:** `docs/art-pass/2026-12-10-plane-outline-options.jpg`. Outline
  none / 1.6 px / 2.6 px, in Morning and Sunset, cropped from the Chase camera. B (1.6 px) is
  in the build.

**Render fixes**
- `src/render/renderStack.ts`:
  - The vignette is aspect-correct, `(uv-0.5)*vec2(aspect,1)` normalised to the corner (C7).
  - Its `smoothstep` edges are in order (C8).
  - Device pixel ratio is capped at 1.5, down from 2 (C6).
- `src/art/guideTrail.ts`: reversed `smoothstep` fixed (C8).

**Performance (audit C5)**
- `src/art/houseBuilder.ts`: `mergeStaticBoxes()` merges every static, non-occluder box
  that shares a material and shadow flags into one mesh after building. Occluders stay
  separate so they can fade one at a time.
- Measured with the camera in the same spot (Side view, Study): **852 → 660 draw calls** per
  frame across all passes, **674 → 576 meshes**. That includes the 25 new outline shells.

**Audio**
- `src/audio/fmAudio.ts`: new `makeSeamlessLoop()`. The wind bed's 2 s noise loop now wraps
  without a click (B23). The last 0.1 s is blended into the first 0.1 s and the loop ends
  where that tail starts.

**Docs and citations (audit C1)**
- `docs/research/2026-12-10-glider-architecture-and-art-pipeline.md`: a dated correction
  note at the top. Two cited art-pipeline sources don't exist, and the numbers attributed to
  them are untraceable. The note is otherwise unchanged (old notes are never rewritten), with
  "superseded by" pointers added.
- `README.md`: "Faithful Three.js Port" became "Render stack following art-pipeline
  techniques (Godot/Blender pipeline, adapted)". The list now covers the dpr cap, the
  readability pass and faded walls.

**Tests**
- `tests/sprint7.test.ts`:
  - the wind loop wraps continuously (the sample after the wrap equals the original sample
    at loop end, and the jump is no bigger than a normal step);
  - a shadow-casting cutaway piece stays in the scene at opacity ~0;
  - a non-casting one is dropped.

## Deviations from the brief
- **Locked decision 4** (paper styles as "crisp creased 3D folded paper") still holds. The
  outline is new, though: an addition to the look, chosen through the options sheet.
- **The README's art-pipeline claims were corrected.** This is a documentation change, not a
  code change.

## Implementation decisions
- **Outline width 1.6 px** (option B). 2.6 px starts to look drawn-on; none fails in Sunset.
- **Pickup shells are back-face hulls** (the pipeline's candy outline). They work because stars
  and bands are solid. The plane uses lines because it's a thin double-sided sheet, which a
  hull can't outline.
- **Device pixel ratio cap of 1.5**, not 1: it keeps text-like edges crisp on high-density
  screens, at about half the cost of 2.

## What you need to do once
- **Look at the options sheet** (`docs/art-pass/2026-12-10-plane-outline-options.jpg`) and
  pick A, B or C. B is in the build.
- **Decide the sunbeam direction** (audit C9). The sun lights the rooms from the front (+Z),
  but the dusty light shafts come in through the back windows. Two options:
  - (a) move the sun to come from the back windows, which changes every shadow in the house;
  - (b) move the shafts to the front windows, which then fill the foreground of Side and
    Cinematic views.
  - Or leave it as is. I didn't change it because both options change the look.

## What's deferred
- C9 sunbeam direction: needs your call (above).
- C10: per-object emissive base values still live in the art files rather than the lighting
  table.
- C11: guide-trail swirl speed is a signature effect, left as is.
- Merging the 81 airflow strips (one material each) is the next draw-call win.
- Not measured: FPS on a mid-range laptop. This machine's pane runs at its 144 Hz cap with
  dpr 1.

## Verification
- `pnpm test`: **PASS**, 8 files, 51 tests.
- `pnpm build`: **PASS**, `tsc --noEmit` clean, 42 modules, `index-*.js` 692.98 kB (182.5 kB
  gzip; +29 kB for the fat-line and geometry-merge modules). `__paperWings` is absent from
  `dist/`.
- Browser, `http://127.0.0.1:5847/` at 1280×720, plane pinned through the dev handle:
  - **Before**: Chase in Morning, Afternoon and Sunset, and Side in Morning. The plane was
    lost against the walls in Sunset and in Side view.
  - **After**:
    - Chase in Morning and Sunset at outline widths 0 / 1.6 / 2.6 (the options sheet).
    - Side in the Study: wings visible, outlined pickups.
    - Side in the Conservatory: roof ribs cut away, rib shadows still on the back wall.
  - Draw calls measured with `renderer.info` before and after the merge (above).
  - No console errors from the current page load.
- **Not verified:** the vignette change was checked only by reading the shader against the
  pipeline's formula, not with a capture. The wind-loop fix is covered by a test but wasn't
  listened to, since the test tab is muted. Mid-range laptop FPS was not measured.

## Fix round (2026-12-10, after independent verification)
Verifier: Claude Sonnet (separate thread, a different model from the builder), checked commit `900b27f` in a
detached worktree. **Verdict: PASS**, no code defects. It re-ran `pnpm test` (51 passing) and
`pnpm build`, and confirmed from the three r170 source the LineMaterial pixel-width maths,
that the shadow pass ignores `alphaHash`, that `mergeStaticBoxes` handles transforms and
exclusions correctly, that the vignette equals 1.0 at the corners, and that the loop wraps
continuously.

One documentation must-fix: the master plan asks for before/after captures in all three
presets, but there was no Afternoon "after" shot and no capture was committed. Fixed:
- `docs/art-pass/2026-12-10-before-after.jpg`: before and after from the same pinned spot,
  Chase in Morning, Afternoon and Sunset, plus Side in Morning. It shows the plane outline,
  the pickup shells and the higher Side camera.
- Caveat, stated on the sheet: in the "before" Chase shots the camera sits inside an
  uncollected wind hoop (the blue bands); the "after" run had flown through it.

Nice-to-haves taken:
- the `setResolution` comment now says CSS size;
- `addBox` warns that untagged boxes get merged.

Checked in game: the star outline shells look even all round (centred geometry).
Still open: merging the airflow strips, and an FPS measurement on a real laptop.
