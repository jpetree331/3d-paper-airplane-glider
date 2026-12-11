# 2026-12-10 — Readability art pass (Sprint 7)

## Question
After Sprint 5 shrank the plane to real-room scale, can the player see the plane, the
pickups and the hazards from the real game cameras in all three lighting presets? What is
the smallest change that fixes what doesn't read, without restyling the established look?

## Sources
- `JamesIV4/art-pipeline` (clone at commit `81b8242`, 2026-10-26):
  - `docs/quality-contract.md` (principle 4: readable at gameplay distance; principle 3:
    fidelity, not conformity)
  - `techniques/readability-at-distance.md` ("colours close to the ground melt in"; thin
    lines shimmer; glow reads first)
  - `techniques/glow-cells-and-bloom.md` and `techniques/art-direction-fidelity.md` ("glow is
    an outline or emissive palette cell, not a halo"; keep the signature look)
  - `techniques/post-processing-stack.md` (vignette uses `(uv-0.5)*vec2(aspect,1)`)
  - `CLAUDE.md` ("when a choice is taste, render a labelled options sheet")
- Before captures from the game camera at 1280×720, Sprint 6 build: Chase view in Morning,
  Afternoon and Sunset, and Side view in Morning, with the plane pinned mid-Study.
- three r170 source: `WebGLShadowMap.getDepthMaterial` copies `alphaTest` but not
  `alphaHash`.

## Findings
1. **The plane melts into the walls.** The Notebook paper `#fbf8f0` against the study wallpaper
   `#f6ecd6` is about 1.1:1 in luminance (audit C2).
   - Chase, Morning: it only reads against the dark desk.
   - Sunset: plane and walls go the same mauve.
   - Side view: the plane is edge-on, about 25 px wide, cream on cream beside the painting.
     It was found only by zooming in.
   - Its crease lines are 1 px at 0.36 opacity, so they vanish at distance.
2. **Pickups:** gold stars and orange bands read by colour and bloom in Morning, but bands
   (`#f4a63b`) sit close in hue to the oak furniture. There is no edge definition at all.
3. **Cutaway dither:** walls fade to 16% `alphaHash`. That reads as grey speckle across the
   view, worst on a large header right in front of the camera.
4. **Shadows survive fading:** the shadow depth material ignores `alphaHash`, so a faded wall
   keeps its full shadow. Lighting stays stable while walls fade.
   - But fully cut-away pieces use `visible = false`, which drops their shadows. That only
     matters for the conservatory roof ribs (the one shadow-casting ceiling piece).
5. **Post and lighting bugs (audit C7–C9):**
   - The vignette isn't aspect-correct.
   - Two `smoothstep` calls have reversed edges.
   - Sunbeam shafts come through the back windows while the key light comes from +Z, the
     front of the house (where Sprint 5 added windowed front walls).
6. **Performance (audit C5, C6):** device pixel ratio is capped at 2 with 4× MSAA HalfFloat
   ping-pong targets. The house is about 420 meshes, most of them separate boxes.

## Decision
- **Plane: an ink outline.** Draw the plane's existing edge set (silhouette and creases) as
  screen-space fat lines (`LineSegments2`, a constant pixel width at any distance) in dark ink
  `#2b3445`. This is the paper-craft "drawn fold" look, and it keeps the plane's shape,
  colours and four paper styles exactly as they are. Width is the taste call: an options sheet
  shows none / thin / bold at gameplay distance. Default: thin (1.6 px). Swap the 1 px 0.36
  crease lines for this.
- **Pickups: an outline shell, not more glow.** Stars and rubber bands get a dark warm
  back-face shell (the pipeline's candy outline). Emission stays as it is (no re-grade).
- **Cutaway:** fade to 8% instead of 16%, so walls read as clearly gone, with less speckle.
  Shadow-casting pieces in the cutaway go to opacity 0 rather than `visible = false`, so their
  shadows stay.
- **Fix C7–C9:**
  - Vignette uses `(uv-0.5)*vec2(aspect,1)` normalised to the corner.
  - `1.0 - smoothstep(lo, hi, x)` replaces the reversed calls.
  - Sunbeams move to the front windows, slanting in from +Z like the sun.
- **Performance:** cap device pixel ratio at 1.5. Merge static, non-occluder, non-animated
  boxes per material at the end of house construction.
- **Citations (C1):** add a correction note to the 2026-12-10 architecture research note (old
  notes are never rewritten) and fix the README's "faithful port" and "aspect-correct
  vignette" claims.

## Rejected
- **Recolouring the default Notebook paper darker:** that restyles an established design
  (fidelity, not conformity). An outline raises readability without changing it.
- **A glow or halo around the plane:** the pipeline rejects halos, and bloom would wash the
  cream paper out further.
- **Inverted-hull outline for the plane:** the plane is a thin double-sided sheet, so a scaled
  back-face shell gives no outline on the flat wings. Fat lines on the edge set do.
- **Fading walls with real transparency:** `transparent` is a program-cache key in r170
  (shader recompiles), and blended walls need sorting. Keep `alphaHash`.

## What we learned (written after building)
- **Outline works where recolouring would have been needed.**
  - In Sunset the uncoloured plane nearly vanished into the mauve wall. With the 1.6 px ink line
    it reads clearly, and the paper keeps its colour.
  - Options sheet: `docs/art-pass/2026-12-10-plane-outline-options.jpg` (none / 1.6 px / 2.6 px,
    Morning and Sunset). 1.6 px is in the build; 2.6 px starts to look drawn-on.
- **Side view needed a camera change, not more outline.** A paper plane seen exactly side-on is a
  knife edge. Raising the Side camera 2.2 u above the plane, looking down ~15°, shows the wings.
  The outline makes the remaining sliver dark instead of cream.
- **Pickup shells are cheap and decisive.** Stars and rubber bands with a 13–16% back-face shell
  read at a glance against oak and cream, and the emission was left untouched.
- **Shadows and cutaway:** confirmed in game. With the conservatory roof ribs cut away in Side
  view, their diagonal shadow stripes stay on the back wall (opacity 0 + `alphaHash`, never
  `visible = false`, for shadow casters).
- **Draw calls:** merging static non-occluder boxes per material took a Side-view frame from 852
  to 660 draw calls across all passes (−23%), and the scene from 674 to 576 meshes, even after
  adding 25 pickup shells. The 81 airflow strips (one material each) are the next obvious
  merge; not done.
- **The blue "bands" in the first Chase capture weren't the guide ribbon.** The test pin had
  parked the camera inside an uncollected wind hoop. In play the hoop vanishes as you fly
  through it, so there was nothing to fix. Its near fade (2.6–8.2 m) already keeps it out of
  the camera's face.
- **Not changed, on purpose:**
  - guide-trail swirl speed (1.2 vs the technique's 0.45), because it's a signature effect;
  - sunbeam direction (audit C9): fixing it means either moving the sun (every shadow changes)
    or moving the beams to the front windows (they then wash over the dollhouse views). Both
    are look changes for Jess to decide.
