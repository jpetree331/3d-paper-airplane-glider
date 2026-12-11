# 2026-12-10 — Room scale, flight speed, and camera occlusion

## Question
Jess's playtest notes: (1) the ceiling and walls get in the way of seeing the glider,
(2) the rooms feel too small for the glider, (3) the glider moves through rooms too fast
and "doesn't feel right". What numbers should change, and how should the camera stop
being blocked?

## Sources
- The running game at `http://127.0.0.1:5847/` (Sprint 4 build, commit `6dd0983`), all three
  camera modes, screenshots taken 2026-12-10.
- `src/sim/flight.ts` (`FLIGHT_CONFIG`), `src/sim/worldData.ts` (room sizes),
  `src/art/paperPlane.ts` (plane vertices), `src/main.ts` (camera rig).
- Real-world reference: a folded dart-style paper plane is roughly 0.25-0.30 m long with a
  similar span, flies about 4-8 m/s, and glides at roughly 5:1-8:1. A typical room is about
  5 m x 4 m x 2.5 m.
- art-pipeline `techniques/readability-at-distance.md` and `docs/quality-contract.md`
  ("judge from the real game camera").

## Findings (measured from the code)

| Quantity | Sprint 4 value | In plane wingspans | Real room / real plane |
|---|---|---|---|
| Plane span x length | 1.44 x 1.32 | 1 | 0.25 m |
| Room length (x) | 26-28 | 18-19 | 5 m / 0.25 = 20 |
| Room depth (z) | 13-14 | 9-10 | 4 m / 0.25 = 16 |
| Ceiling height | 8.6-12.2 | 6 | 2.5 m / 0.25 = 10 |
| Cruise speed (cozy / classic) | 8.2 / 9.4 u/s | 5.7 / 6.5 spans/s | |
| Time to cross a 26 u room at cruise | 3.2 s / 2.8 s | | |
| Full-bank turn radius v/(maxRoll x turnRate) | 7.6 / 6.3 u | | |
| Room half-depth | 6.5-7.0 u | | |
| Glide ratio cruise / sink | 13:1 / 9.8:1 | | 5:1-8:1 |
| Height lost crossing a room at cruise | 2.0 / 2.7 u | | |

So:
1. **The plane is oversized for its rooms**, worst vertically: 6 spans of headroom where a
   real room has 10, and 9-10 spans of depth where a real room has 16.
2. **A U-turn is physically impossible**: the turn diameter (12.6-15.2) exceeds the room
   depth (13-14). The plane can only fly down the corridor, which is what makes the room feel
   small even when it isn't.
3. **3 seconds per room** at cruise. Vents barely matter, since the 13:1 glide only loses
   ~2 u per room from a 4.3 u start.
4. **Camera occlusion** (seen in screenshots): in Side and Cinematic views the camera sits
   outside the open front (z = 13.6-15.8) and the full-depth dividing walls and the 0.4 u
   ceiling slabs sit between it and the plane. In Chase view the 6.2 u boom swings into the
   previous room during turns and the dividing wall fills the screen. Chase view also looks
   straight out of the open diorama front into empty sky.

## Decision
- **Shrink the plane, not the house.** The house geometry is hand-placed in
  `houseBuilder.ts` and duplicated in `worldData.ts`, so scaling the world means touching
  hundreds of coordinates. A visual plane scale of **0.6** (span 0.86) gives 10 spans of
  headroom, ~15 of depth, ~30 of length: real-room proportions. Collision radius scales with
  it (0.42 -> 0.26).
- **Slow it down to a float.** Cozy cruise 3.4 u/s, classic 4.0 u/s (~7-8 s to cross a room
  at cruise, longer with vents and turns). Max/boost speeds scale down to match.
- **Make turning possible.** Target full-bank radius ~2.4 u (cozy) / ~2.6 u (classic), so a
  U-turn fits in about a third of the room depth and circling a vent is possible.
  (Tightened to ~1.9 / ~2.0 u after measuring; see below.)
- **Make altitude a resource again.** Glide ratio ~8:1 cozy, ~6.5:1 classic, so a room costs
  3-4 u of height and the vents are the way through, as in the original *Glider*.
- **Vent strength scales with the new speed** (target climb ~1.8-2.2 u/s in a vent).
- **Camera: cutaway, spring arm, and fade.**
  - Every wall, header, pier and ceiling is registered as an occluder with a world AABB.
  - Each frame, the segment camera -> plane is tested against occluder boxes; hits fade to
    low opacity (own material instance so other walls don't fade), and fade back when clear.
  - Side and Cinematic views are dollhouse views: ceilings and the new front walls are cut
    away entirely while those cameras are active.
  - Chase view gets a spring arm: a ray from the plane back toward the desired camera spot is
    tested against the walls, and the boom shortens to stay in the plane's room. Shorter boom
    (~3 u) and wider FOV (58-60 deg) suit the smaller plane.
  - Front walls (with windows) close the open diorama side so Chase view stays indoors; they
    cast no shadows, so the lighting the art pass calibrated is unchanged.

## Rejected
- **Scaling the house up**: equivalent on screen, but it multiplies the work (hundreds of
  duplicated coordinates in two files) and stretches every procedural texture's texel density.
- **Hiding occluders outright in Chase view**: popping walls is jarring at close range; a
  quick fade reads better. Cut away whole surfaces only in the dollhouse views.
- **Raycasting against the actual meshes every frame**: AABB tests against ~60 boxes are
  enough because all walls and ceilings are axis-aligned boxes.

## What we learned (written after building, Sprint 5)
- **Turn radius had to be tighter than planned.** The first value (~2.4 u) measured in the
  game needed ~6 u of sideways room for a U-turn, because the bank takes ~0.5 s to build.
  `turnRatePerRad` went to 2.6 (Cozy) / 2.3 (Classic), for a radius of ~1.9 / ~2.0 u. Measured
  in game: U-turn in 1.9 s using 3.8 u of width.
- **Measured speeds:** autopilot along the guide waypoints (`tests/playthrough.test.ts`)
  finishes the house in ~32 s (Cozy, 6.5 s per room) and ~26 s (Classic, 5.2 s per room),
  against ~3 s per room before. Vents, dives and hoop boosts make the direct route faster than
  pure cruise.
- **The slow-motion bug was hiding in plain sight.** The 50 ms frame clamp with no substeps
  meant any frame rate under 20 fps slowed the game itself. A hidden browser pane ran at 2 fps
  and the plane covered 0.36 u in 2.3 s. Fixed with a 1/120 s accumulator.
- **Fading walls without recompiles:** `transparent` is part of three's program cache key
  (`opaque` in `WebGLPrograms.getParameters`), so toggling it on the fly recompiles shaders.
  `alphaHash` (screen-door dither), set once at startup, keeps walls in the opaque pass,
  writing depth and casting shadows; fading is then just an opacity change. At 16% opacity
  the dither reads as speckle; tuning is left for the Sprint 7 art pass.
- **A spring arm alone isn't enough near doorways.** At its minimum length the plane filled
  the bottom of the screen. Swinging the boom (0, ±0.55, ±1.0 rad) and keeping the angle with
  the most room, biased toward straight back, fixed it.
- **Readability got worse at the new scale.** At 0.6 scale the cream Notebook plane is a small
  light shape on cream walls (audit C2). Expected, and scheduled for the Sprint 7 art pass.
