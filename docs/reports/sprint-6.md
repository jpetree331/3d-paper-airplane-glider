# Sprint 6 — Make it a real game

Builder: Claude Opus 5.5 (Claude Code), 2026-12-10. Source: `docs/AUDIT-2026-12-10.md`,
step 2 of the fix plan.

## What shipped

**Game structure**
- **Saved progress per mode** (`src/sim/gameState.ts`):
  - `ModeProgress`: furthest room reached, best score, best full-run time, and best stars per
    room.
  - Preferences moved to storage key `paper_wings_glider_prefs_v2`, with `invertPitch` and
    `seenHints` added.
  - A v1 (Sprint 0–4) save migrates: settings carry over, and the old single best score goes to
    the mode that was selected.
  - Every field is schema-checked and clamped.
- **Room select** (title screen): rooms unlock as you reach them, and each shows its best
  stars (☆☆☆–★★★). A run started past room 1 is "practice": it unlocks rooms and records stars
  but can't set best score or time.
- **Pause menu**: Resume, Restart This Room (costs a plane in Classic), Restart From Room N,
  Quit to Title, and quick toggles for camera, invert pitch and sound. The HUD's "Menu" pill
  became "❚❚ Pause" (B11).
- **Results screen** (victory and game over):
  - Score, stars and flight time, plus a per-room table of stars and time spent.
  - Badges for new best score, new best time, and newly unlocked room.
  - Game over offers "Retry Room N" (from the checkpoint) and "From Room 1", or a single
    "Try Again" when you fell in room 1.
- **Crash pacing**: a crashed Classic plane stays down for 0.9 s while the banner names the
  cause and the planes left, then a fresh plane launches with 1.5 s of invulnerability (brief
  invariant 3; Sprint 4 used 1.6 s).
- **First-flight hint card**: controls, "your plane always glides gently downward", vents,
  hoops and mode rules. Top-left, never over the plane. It leaves once you've both steered and
  pitched (at least 4 s), or after 14 s, and never shows again.
- **Invert pitch** option (title and pause), honoured by keyboard, gamepad and touch.
- **HUD**: run timer; room name in the room pill; the airspeed gauge spans the mode's real
  speed range (it sat near empty after Sprint 5's slower speeds); per-frame text writes only
  when a value changes; the airflow tag shows → for the desk-fan tailwind.
- **Title card** fits at 1280×720 without scrolling: two columns on screens 900 px and wider.

**Audit fixes**
- **B4 Gamepad**:
  - `InputController.poll()` runs every frame on every screen.
  - Uses the first connected pad in any slot; the D-pad steers.
  - A = launch, resume or fly again in menus, boost in flight; Start = pause/resume;
    B = restart room in flight.
- **B5 Storage**: `safeStorage()` in `main.ts` wraps the `localStorage` getter, so blocked
  storage can't stop the game booting.
- **B12 Bounce spam**: one bounce event per contact (while `bounceTimer` is settling the
  overlap still resolves, but no sound or particles).
- **B13 Furniture**: Cozy contacts push out along the shallowest axis (up, ±X or ±Z), so side
  hits deflect instead of sliding through sofa and table bodies.
- **B14 Hidden tab**: switching tabs pauses the run and suspends the audio context; it resumes
  when the tab is visible again.
- **B15 Room banner**: keeps its text across HUD re-renders.
- **B16 Colliders** (`src/sim/worldData.ts`):
  - The block castle is three stacked boxes.
  - The kitchen table is a top slab plus one leg, so you can fly under it.
  - The candle hit box is the flame (0.4 × 0.5 × 0.4, was 1.4 × 1.3 × 1.4).
- **B17 Decor in updrafts**:
  - The pan rack moved out of the kettle-steam column to z −3.5 above the back counter.
  - The stairwell lantern moved out of the updraft to z −4.6.
  - Pan rack, both lanterns and the chimney breast got colliders.
- **B18 Room entry**: the banner, chime and Cozy band top-up only fire on first arrival in a
  room. The checkpoint (`currentRoomIndex`) still follows the plane.
- **B19 Restart room**: R, pause and gamepad B cost a plane in Classic (a fresh throw); free in
  Cozy.
- **B20 Boost**: pressing again mid-boost no longer spends another band.
- **B21 Input**:
  - Ctrl/Cmd/Alt combos are ignored.
  - Space and arrows are only captured while flying, so Space can press focused menu buttons.
  - Enter confirms in menus.
- **B22 Leftovers**:
  - Returning to the title restores the pickups and the room index for the preview shadow.
  - The victory screen clears invulnerability, so the plane no longer blinks forever.
  - An abandoned run still records rooms reached and stars found.

**Tests**
- `tests/sprint6.test.ts` (14 tests): v1 migration; storage that throws on read and write;
  corrupt-progress clamping; v2 round-trip; full vs practice records; first-arrival-only room
  banner; restart-room costs; per-room stars and time; one bounce per contact; side hits push
  back; flying under the tabletop; the candle only burns near the flame; no pickup or guide
  waypoint inside a collider; decor colliders outside every updraft.
- `tests/gameState.test.ts`: updated for v2 preferences and the star event's room index.
- `tests/playthrough.test.ts`: also asserts the autopilot collects at least 3 stars.

## Deviations from the brief
- **Locked decision 3** said Classic has "3 planes ... combo chains". It now also has a
  respawn delay and restart-room costs a plane. These are additions; the decision itself
  holds.
- **Storage schema v2**: invariant 7 still holds and is now tested with a throwing storage
  object.
- **Rubber bands in Cozy** stay unlimited ("Ready"). The Sprint 4 comment claiming bands
  regenerate was wrong, and the code now says so.

## Implementation decisions
- **Practice runs** (started past room 1) can't set best score or time, but do unlock rooms
  and record per-room stars. Otherwise a best time could be set by starting in room 5.
- **Room unlocks are saved immediately** on first arrival, not only at the end of a run, so
  quitting or closing the tab keeps them.
- **Per-room rating** is the number of origami stars collected there (0–3). It's simple,
  visible, and matches the ★ pickups.
- **Gamepad B** restarts the room only in flight, so it can't fire by accident in menus.

## What you need to do once
- Fly a few runs and tell me whether the room-select and results screens feel right. The
  per-room rating is just stars collected; it could add a par time if you want more challenge.

## What's deferred
- B23 (wind-bed loop click) and the rest of the art and performance items: Sprint 7.
- Touch UI: drag-steering works as before, but there's no on-screen pause or boost besides
  the HUD buttons, and it hasn't been tested on a phone.

## Verification
- `pnpm test`: **PASS**, 7 files, 46 tests.
- `pnpm build`: **PASS**, `tsc --noEmit` clean, 38 modules, `index-*.js` 663.49 kB;
  `__paperWings` absent from `dist/` (`grep -c` gives 0).
- Browser, `http://127.0.0.1:5847/` at 1280×720 (in-app pane, sound muted):
  - **Title**: room select showed room 1 unlocked and 2–5 locked. The v1 save's best score
    (2425) migrated. The card fits without scrolling (`scrollHeight` 642 = `clientHeight` 642).
  - **Hint card**: shown on the first launch.
  - **Pause**: ❚❚ Pause opened the menu. Restart This Room respawned at the room 2 spawn.
    Quit to Title then showed room 2 unlocked and room 1 with 1 best star.
  - **Victory**: teleported the plane to the arch. The results screen showed the new best time
    badge and the room table.
  - **Game over**: in Classic, forced three floor crashes. Lives went 3 → 2 → … → 0 with the
    respawn delay between, then the game-over screen with "Landed on the floor" and its
    buttons.
  - **Gamepad**: injected a fake pad in slot 2. A on the title launched, Start paused and
    resumed, stick right rolled the plane to 0.81 rad.
  - No console errors from the current page load.
- **Not verified:** auto-pause on a hidden tab (`document.hidden` can't be faked from page
  script; the handler is a few lines and was reviewed); a real gamepad; touch on a phone;
  sound. The victory test used a teleport, so the room table only showed room 1; the
  autopilot test covers a full run in the sim.

## Fix round (2026-12-10, after independent verification)
Verifier: Claude Sonnet (separate thread, a different model from the builder), checked commit `6b217dc`. **Verdict: FAIL**, three
must-fix items, none breaking an invariant:
1. **Best score wasn't saved on a game over or an abandoned run** (only on victory), which
   contradicts "bests saved per mode". Fixed in `recordRunProgress`: any full run (started in
   room 1) can set the best score, whatever the outcome. Best time stays victory-only.
   Practice runs still can't set either.
2. **The "New room unlocked!" badge could never appear**: `main.ts` recorded progress on room
   entry, so the end-of-run call saw nothing new. Fixed by keeping the result flags on the run
   (`RunState.record`), OR-ed across every `recordRunProgress` call. A test follows `main.ts`'s
   real flow: record on room entry, then again at the end.
3. **Cozy push-out sent the plane up through a tabletop it hit from below.** The shallowest-axis
   push now includes "down" for raised solids (tabletops, racks).

Also fixed from the verifier's nice-to-haves:
- Restart From Room N now records progress first, which makes this report's "an abandoned
  run still records rooms and stars" true for that path too.
- The pan-rack collider now matches the drawn bar (x 60.55–65.75).

Re-checks: `pnpm test` **PASS**, 7 files, 49 tests (3 new in `tests/sprint6.test.ts`, "fix
round" block; each fails against `6b217dc`). `pnpm build` **PASS**.

Still open from the verifier's nice-to-haves, not fixed here:
- no feedback when Restart Room is pressed during the 0.9 s respawn delay;
- no input guard against mashing A on the results screen;
- the run state machine in `main.ts` has no unit tests (candidate: move it into a pure
  `src/sim` controller);
- `poll()` creates two closures per frame and the telemetry builds ~8 strings per frame
  (within the written rule, against its spirit).

**Re-verification of `9d3f785`: PASS** (same verifier). It checked out `src` from `6b217dc`
and confirmed exactly the 3 fix-round tests fail there and pass at `9d3f785`. `pnpm test`
gives 49 passing and `pnpm build` passes. Practice runs still can't set best score or time.
