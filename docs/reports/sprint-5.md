# Sprint 5 — Real-room scale, floaty flight, and an unblockable camera

Builder: Claude Opus 5.5 (Claude Code), 2026-12-10. Source: `docs/AUDIT-2026-12-10.md`,
step 1 of the fix plan. Research written before code:
`docs/research/2026-12-10-scale-speed-and-camera.md`.

## What shipped

**Scale and flight feel (audit A2, A3)**
- `src/sim/flight.ts`: new `FLIGHT_CONFIG`. Cruise is 3.4 / 4.0 u/s (was 8.2 / 9.4), the
  full-bank turn radius ~1.9 / ~2.0 u (was 7.6 / 6.3), and the glide ratio ~8:1 / ~6.5:1 (was
  13:1 / 9.8:1). Vent strength and vertical speed limits scale to match. New exports:
  `PLANE_VISUAL_SCALE = 0.6` and `PLANE_RADIUS = 0.26`.
- `src/art/paperPlane.ts`: the plane is drawn at `PLANE_VISUAL_SCALE`, wingtip trail offsets
  scale with it, and the bank direction is fixed (B7).
- `src/art/particles.ts`: the drop-shadow ring scales with the plane.
- `src/sim/worldData.ts`: pickup radii now match what's drawn (stars and bands 0.7, was
  1.05–1.15). The ring radius (1.25) is now the opening the plane must pass through.

**Collision and sim fixes**
- `src/sim/types.ts`: `PlaneState.prevPos`.
- `src/sim/collision.ts`:
  - Swept dividing-wall test; the push side comes from the previous position, so tunneling
    can't flip it (B1).
  - East wall that only opens at the golden arch (B2).
  - Glancing the back or front wall mirrors the heading instead of clamping it (B6).
  - Bounces respect the push sign and turn the nose away from the wall (B8).
  - Hoops must be flown through: the segment crosses the hoop plane inside its opening (B10).
  - Hit sizes for floor, ceiling, fan and toast derive from `PLANE_RADIUS`.
- `src/sim/gameState.ts`: `ringComboTimer`, `RING_COMBO_WINDOW_SEC = 6` and `tickRun()`, so the
  combo resets 6 s after the last hoop (B9).
- `src/main.ts`:
  - Gameplay moved into `simulateStep()` and runs in fixed 1/120 s steps from an accumulator
    (frame cap 0.25 s, at most 30 steps) (B3).
  - The hazard animation clock (`simClockSec`) is shared with collisions, so toaster visuals
    match their hitbox.
  - Victory fly-off speed is halved to match.
  - Dev-only `window.__paperWings` handle for browser QA (stripped from production builds:
    `grep -c __paperWings dist/assets/*.js` gives 0).
- `src/vite-env.d.ts`: Vite client types, for `import.meta.env.DEV`.

**Camera (audit A1)**
- `src/render/occlusion.ts` (new): `HouseOcclusion`.
  - Every house surface is registered with a kind: ceiling, front, divider, back or floor.
  - In dollhouse shots, ceilings and front walls are cut away.
  - Dividers, ceilings and front walls on the camera-to-plane line fade to 16% with an
    `alphaHash` screen-door dither. They get their own material instances, so neighbours
    don't fade; they leave the AO buffer while faded; they keep casting shadows.
  - `resolveSpringArm()` shortens a boom at the first wall, ceiling or floor.
- `src/render/cameraRig.ts` (new): `CameraRig` owns all framing (chase, side, wide, title,
  victory).
  - Chase: 3.0 u boom, 0.85 u up, FOV 58°. When the straight-back boom is blocked it tries
    swinging around the plane (0, ±0.55, ±1.0 rad) and keeps the clearest angle, eased.
  - Side sits at room front + 4 u. Cinematic is a closer 3/4 view.
  - Switching modes snaps instead of gliding across the house.
- `src/art/houseBuilder.ts`:
  - Tags every wall, ceiling, roof, floor and doorway piece for the occlusion system.
  - New windowed front walls per room. They cast no shadows, so the calibrated lighting is
    unchanged.
  - New conservatory end wall: glass panes, sill and lintel around the golden arch, matching
    the sim's east wall.

**Docs**
- `docs/AUDIT-2026-12-10.md`: the audit and fix plan.
- `BUILD_BRIEF.md`:
  - Invariants 9 (fixed timestep) and 10 (plane never hidden).
  - Locked decisions 9 (real-room scale) and 10 (front walls).
  - Decision 8's citation corrected.
  - §6 data shapes updated to match the code (B24).
- `paper_wings_master_plan.md`: blocks for Sprints 5–7.

**Tests (new)**
- `tests/sprint5.test.ts`: room crossing time, U-turn width, glide altitude loss, vent climb
  rate, no tunneling, cozy bounce side, east wall, hoop pass-through, wall glance, combo decay.
- `tests/occlusion.test.ts`: spring arm stops at walls, fade and restore, dollhouse cutaway,
  per-mesh material isolation.
- `tests/playthrough.test.ts`: the autopilot finishes the house in both modes with no
  crashes, and no room takes under 4.5 s.

## Deviations from the brief
- **New front walls and conservatory end wall** change the look of the Chase view: indoors
  instead of open to the sky. Dollhouse shots look as before, since the new walls are cut
  away there. Recorded as locked decision 10.
- **Ring pickup rule changed** from "near the hoop" to "fly through the hoop". This is a
  gameplay change, made to match what the hoops look like.
- **Chase camera FOV 52° → 58°**, and every camera position changed. Locked decision 6 (three
  modes) still holds.
- **Turn radius tighter than the research note's first target** (1.9–2.0 u, not 2.4–2.6 u),
  after measuring in game. Recorded in the note's "What we learned".

## Implementation decisions
- Shrink the plane rather than enlarge the house (reasons in the research note).
- `alphaHash` dither instead of alpha blending for fading walls (no shader recompiles, no
  transparency sorting, shadows kept).
- Back walls and floors stop the spring arm but never fade or cut away.
- The R-key respawn and its 1.6 s invulnerability are unchanged here (audit B19, Sprint 6).

## What you need to do once
- Fly it and say whether the speed feels right. 3.4 / 4.0 u/s is a feel value; it's one
  number per mode in `FLIGHT_CONFIG` if you want it floatier or brisker.

## What's deferred
- Plane readability: the cream plane at the new size is hard to pick out (audit C2), and the
  16% dither looks speckly. Both go to the Sprint 7 art pass.
- Everything in audit Sprint 6 and Sprint 7.

## Verification
- `pnpm test`: **PASS**, 6 files, 32 tests.
- `pnpm build`: **PASS**, `tsc --noEmit` clean, 38 modules, `dist/assets/index-*.js` 650 kB.
- Browser at `http://127.0.0.1:5847/`, 1280×720 viewport, in-app browser pane:
  - Measured through `window.__paperWings`: U-turn in 1.9 s using 3.8 u of width; level
    cruise ~3.4–4.0 u/s.
  - Before the fix, the back-wall heading snap was seen live (yaw 2.5 → 0.41 in one frame).
    After it, covered by a test.
  - Chase view: indoors, with the front wall and windows visible. Pinned the plane behind
    the Study→Living Room front pier with yaw 0.9: the boom swung into the living room and the
    plane was clearly visible (screenshot).
  - Side view: ceilings and front walls cut away; dividers kept.
  - Cinematic with the plane behind the doorway header: the header and back pier faded and
    the plane showed through.
- **Not verified:** long real-hands play (all input came from scripted key events or pinned
  positions); gamepad and touch; FPS on a mid-range laptop; the other two lighting presets
  with the new front walls; sound (the test tab is muted).

## Independent verification (2026-12-10)
Verifier: Claude Sonnet (separate thread, a different model from the builder), checked commit `ddffecd` in a
detached worktree. **Verdict: PASS**, no must-fix items.
- Re-ran `pnpm install --frozen-lockfile`, `pnpm test` (6 files, 32 tests) and `pnpm build`
  (38 modules, 650.65 kB); all passed. Confirmed `__paperWings` is absent from `dist/`.
- Checked every number in this report against the code; no false claims found.
- Changes this report didn't mention, now disclosed: the updraft wobble amplitude on the plane
  went from 0.04 to 0.06 u (cosmetic), and the hazard clock (`simClockSec`) also drives the
  title and victory screens, so toasters animate there as before but on the sim clock.
- Notes taken forward to Sprint 6/7, none blocking:
  - the doorway check could use the crossing point instead of the end-of-step position;
  - the playthrough test could also assert pickups;
  - dollhouse cutaway hides the conservatory roof ribs, which cast shadows; check
    shadows in all three lighting presets during the art pass.
