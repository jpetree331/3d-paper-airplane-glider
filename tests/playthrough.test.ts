import { describe, expect, it } from 'vitest';
import { createWorldLayout } from '../src/sim/worldData.ts';
import { createPlaneState, stepFlight } from '../src/sim/flight.ts';
import { resolveWorldInteractions } from '../src/sim/collision.ts';
import { applySimEvents, createRunState, tickRun } from '../src/sim/gameState.ts';
import type { GameMode, PlaneState, Vec3 } from '../src/sim/types.ts';

/**
 * A simple autopilot: steer toward the next guide waypoint, pitch to hold its height.
 * It is not a good pilot; it proves the house is completable at the tuned speeds and
 * measures roughly how long a run takes.
 */
function autopilot(plane: PlaneState, wps: Vec3[], idx: number) {
  const wp = wps[idx];
  const dx = wp.x - plane.pos.x;
  const dz = wp.z - plane.pos.z;
  const want = Math.atan2(-dz, dx);
  let err = want - plane.yaw;
  err = Math.atan2(Math.sin(err), Math.cos(err));
  const steer = Math.max(-1, Math.min(1, -err * 2.5));
  const dy = wp.y + 0.6 - plane.pos.y;
  const pitch = Math.max(-1, Math.min(1, dy * 0.9 - plane.pitch * 2));
  return { steer, pitch, boost: false };
}

function runAutopilot(mode: GameMode, maxSec = 240) {
  const layout = createWorldLayout();
  const run = createRunState(layout, mode);
  run.phase = 'playing';
  let plane = createPlaneState(layout.rooms[0].spawnPos, mode, 0);
  const wps = layout.guideWaypoints;
  let wpIdx = 0;
  const dt = 1 / 120;
  let t = 0;
  let crashes = 0;
  let bounces = 0;
  const roomTimes: number[] = [0];
  while (t < maxSec && run.phase === 'playing') {
    while (wpIdx < wps.length - 1 && plane.pos.x > wps[wpIdx].x - 0.5) wpIdx++;
    stepFlight(plane, autopilot(plane, wps, wpIdx), layout, mode, dt);
    tickRun(run, dt);
    const col = resolveWorldInteractions(plane, layout, mode, t, run.currentRoomIndex, run.ringCombo);
    for (const e of col.events) {
      if (e.type === 'crash') crashes++;
      if (e.type === 'bounce') bounces++;
      if (e.type === 'room_enter' && e.roomIndex === roomTimes.length) roomTimes.push(t);
    }
    const out = applySimEvents(run, col.events);
    if (out.needsRespawn) {
      const room = layout.rooms[run.currentRoomIndex];
      plane = createPlaneState(room.spawnPos, mode, room.index);
      plane.invulnTimer = 1.5;
    }
    t += dt;
  }
  return { phase: run.phase, t, crashes, bounces, roomTimes, stars: run.starsCollected };
}

describe('Autopilot playthrough at the tuned speeds', () => {
  // Sprint 4 measured ~3 s per room at cruise; the direct route should now take > 4.5 s.
  for (const mode of ['cozy', 'classic'] as GameMode[]) {
    it(`${mode}: the house can be completed, with no room flashing by in under 4.5 s`, () => {
      const r = runAutopilot(mode);
      expect(r.phase).toBe('victory');
      expect(r.crashes).toBe(0);
      expect(r.stars).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < r.roomTimes.length; i++) {
        expect(r.roomTimes[i] - r.roomTimes[i - 1]).toBeGreaterThan(4.5);
      }
    });
  }
});
