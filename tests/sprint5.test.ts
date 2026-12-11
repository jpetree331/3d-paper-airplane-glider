import { describe, expect, it } from 'vitest';
import { createWorldLayout } from '../src/sim/worldData.ts';
import { createPlaneState, FLIGHT_CONFIG, PLANE_RADIUS, stepFlight } from '../src/sim/flight.ts';
import { resolveWorldInteractions } from '../src/sim/collision.ts';
import { applySimEvents, createRunState, RING_COMBO_WINDOW_SEC, tickRun } from '../src/sim/gameState.ts';
import type { GameMode, PlaneState, WorldLayout } from '../src/sim/types.ts';

const STILL = { steer: 0, pitch: 0, boost: false };

function stillAir(): WorldLayout {
  return { ...createWorldLayout(), airflows: [] };
}

/** Step flight only (no collisions) until the predicate holds or the time limit passes. */
function flyUntil(
  plane: PlaneState,
  layout: WorldLayout,
  mode: GameMode,
  input: { steer: number; pitch: number; boost: boolean },
  done: (p: PlaneState) => boolean,
  maxSec = 30
): number {
  const dt = 1 / 60;
  let t = 0;
  while (t < maxSec && !done(plane)) {
    stepFlight(plane, input, layout, mode, dt);
    t += dt;
  }
  return t;
}

describe('Sprint 5: room scale and flight feel (research targets)', () => {
  for (const mode of ['cozy', 'classic'] as GameMode[]) {
    it(`${mode}: crossing a 26 u room at cruise takes 6-10 s`, () => {
      const layout = stillAir();
      const plane = createPlaneState({ x: 0, y: 50, z: 0 }, mode, 0);
      const t = flyUntil(plane, layout, mode, STILL, (p) => p.pos.x >= 26);
      expect(t).toBeGreaterThan(6);
      expect(t).toBeLessThan(10);
    });

    it(`${mode}: a full-bank U-turn fits inside about a third of the room depth`, () => {
      const layout = stillAir();
      const plane = createPlaneState({ x: 10, y: 50, z: 0 }, mode, 0);
      let maxZ = 0;
      flyUntil(plane, layout, mode, { steer: 1, pitch: 0, boost: false }, (p) => {
        maxZ = Math.max(maxZ, Math.abs(p.pos.z));
        return Math.cos(p.yaw) < -0.99; // nose pointing back down -X
      });
      expect(Math.cos(plane.yaw)).toBeLessThan(-0.99);
      // Room half-depth is 6.5-7 u; the U-turn should need well under that.
      expect(maxZ).toBeLessThan(4.8);
    });

    it(`${mode}: gliding across a room in still air costs real altitude (vents matter)`, () => {
      const layout = stillAir();
      const plane = createPlaneState({ x: 0, y: 50, z: 0 }, mode, 0);
      flyUntil(plane, layout, mode, STILL, (p) => p.pos.x >= 26);
      const lost = 50 - plane.pos.y;
      expect(lost).toBeGreaterThan(2.5);
      expect(lost).toBeLessThan(5.5);
    });
  }

  it('a floor vent produces a sustained climb of more than 1.2 u/s', () => {
    const layout = createWorldLayout();
    const plane = createPlaneState({ x: 10.5, y: 1.0, z: 0 }, 'classic', 0);
    // Hold the plane over the vent (zero forward drift) to measure the column alone.
    for (let i = 0; i < 90; i++) {
      stepFlight(plane, STILL, layout, 'classic', 1 / 60);
      plane.pos.x = 10.5;
      plane.pos.z = 0;
    }
    expect(plane.vel.y).toBeGreaterThan(1.2);
    expect(plane.vel.y).toBeLessThan(4.3);
  });

  it('cruise speeds stay slower than the Sprint 4 values that felt too fast', () => {
    expect(FLIGHT_CONFIG.cozy.cruiseSpeed).toBeLessThan(5);
    expect(FLIGHT_CONFIG.classic.cruiseSpeed).toBeLessThan(5);
    expect(PLANE_RADIUS).toBeLessThan(0.42);
  });
});

describe('Sprint 5: collision fixes', () => {
  it('a boosted plane cannot tunnel through a dividing wall in one 50 ms step', () => {
    const layout = createWorldLayout();
    const door = layout.rooms[0].exitDoorway!;
    // Fly low (below the doorway) straight at the wall at boost speed.
    const plane = createPlaneState({ x: door.x - 0.3, y: 0.6, z: 0 }, 'classic', 0);
    plane.invulnTimer = 0;
    plane.airspeed = FLIGHT_CONFIG.classic.boostSpeed;
    plane.vel.x = FLIGHT_CONFIG.classic.boostSpeed * 3; // exaggerate: 1.2 u per step
    plane.vel.y = 0;
    plane.prevPos = { ...plane.pos };
    plane.pos.x += plane.vel.x * 0.05; // jumps to the far side of the 0.52 u wall
    plane.pos.y = 0.6;
    const res = resolveWorldInteractions(plane, layout, 'classic', 1, 0, 0);
    expect(res.events.some((e) => e.type === 'crash')).toBe(true);
  });

  it('cozy wall bounce sends the plane back to the side it came from', () => {
    const layout = createWorldLayout();
    const door = layout.rooms[0].exitDoorway!;
    const plane = createPlaneState({ x: door.x + 0.4, y: 0.6, z: 0 }, 'cozy', 0);
    plane.prevPos = { x: door.x - 0.4, y: 0.6, z: 0 };
    plane.invulnTimer = 0;
    resolveWorldInteractions(plane, layout, 'cozy', 1, 0, 0);
    expect(plane.pos.x).toBeLessThan(door.x);
  });

  it('the conservatory east wall blocks everything except the golden arch', () => {
    const layout = createWorldLayout();
    const last = layout.rooms[layout.rooms.length - 1];
    // Outside the arch opening (too low): classic crash
    const plane = createPlaneState({ x: last.maxX - 0.05, y: last.floorY + 0.9, z: 5.5 }, 'classic', 4);
    plane.prevPos = { x: last.maxX - 0.3, y: last.floorY + 0.9, z: 5.5 };
    plane.invulnTimer = 0;
    const res = resolveWorldInteractions(plane, layout, 'classic', 1, 4, 0);
    expect(res.events.some((e) => e.type === 'crash')).toBe(true);

    // Cozy: bounced back inside and pointed away from the wall
    const cozy = createPlaneState({ x: last.maxX - 0.05, y: last.floorY + 0.9, z: 5.5 }, 'cozy', 4);
    cozy.prevPos = { x: last.maxX - 0.3, y: last.floorY + 0.9, z: 5.5 };
    cozy.invulnTimer = 0;
    resolveWorldInteractions(cozy, layout, 'cozy', 1, 4, 0);
    expect(cozy.pos.x).toBeLessThan(last.maxX);
    expect(cozy.vel.x).toBeLessThan(0);
    expect(Math.cos(cozy.yaw)).toBeLessThan(0);
  });

  it('wind hoops are only collected by flying through them, not by grazing past', () => {
    const layout = createWorldLayout();
    const ring = layout.collectibles.find((c) => c.kind === 'ring')!;
    const plane = createPlaneState({ ...ring.pos }, 'classic', ring.roomIndex);
    // Sitting right next to it without crossing the hoop plane
    plane.prevPos = { x: ring.pos.x - 0.6, y: ring.pos.y + 0.3, z: ring.pos.z };
    plane.pos = { x: ring.pos.x - 0.05, y: ring.pos.y + 0.3, z: ring.pos.z };
    resolveWorldInteractions(plane, layout, 'classic', 1, ring.roomIndex, 0);
    expect(ring.collected).toBe(false);

    // Crossing outside the opening
    plane.prevPos = { x: ring.pos.x - 0.1, y: ring.pos.y + 2.5, z: ring.pos.z };
    plane.pos = { x: ring.pos.x + 0.1, y: ring.pos.y + 2.5, z: ring.pos.z };
    resolveWorldInteractions(plane, layout, 'classic', 1, ring.roomIndex, 0);
    expect(ring.collected).toBe(false);

    // Crossing through the middle
    plane.prevPos = { x: ring.pos.x - 0.1, y: ring.pos.y, z: ring.pos.z };
    plane.pos = { x: ring.pos.x + 0.1, y: ring.pos.y, z: ring.pos.z };
    const res = resolveWorldInteractions(plane, layout, 'classic', 1, ring.roomIndex, 0);
    expect(ring.collected).toBe(true);
    expect(res.events.some((e) => e.type === 'ring')).toBe(true);
  });

  it('glancing off the back wall mirrors the heading instead of snapping it', () => {
    const layout = createWorldLayout();
    const room = layout.rooms[0];
    const plane = createPlaneState({ x: 12, y: 5, z: -room.halfDepthZ }, 'classic', 0);
    plane.yaw = 2.5; // ~143 degrees: heading back down -X and toward the back wall (-Z)
    resolveWorldInteractions(plane, layout, 'classic', 1, 0, 0);
    expect(plane.yaw).toBeCloseTo(-2.5, 5); // still heading back down -X, now away from the wall
    expect(Math.cos(plane.yaw)).toBeLessThan(0);
  });

  it('the ring combo resets after the combo window instead of growing forever', () => {
    const layout = createWorldLayout();
    const run = createRunState(layout, 'classic');
    applySimEvents(run, [{ type: 'ring', id: 'a', pos: { x: 0, y: 0, z: 0 }, points: 150, combo: 1 }]);
    applySimEvents(run, [{ type: 'ring', id: 'b', pos: { x: 0, y: 0, z: 0 }, points: 300, combo: 2 }]);
    expect(run.ringCombo).toBe(2);
    tickRun(run, RING_COMBO_WINDOW_SEC - 0.1);
    expect(run.ringCombo).toBe(2);
    tickRun(run, 0.2);
    expect(run.ringCombo).toBe(0);
  });
});
