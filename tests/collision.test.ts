import { describe, expect, it } from 'vitest';
import { createWorldLayout } from '../src/sim/worldData.ts';
import { createPlaneState } from '../src/sim/flight.ts';
import { getToasterPopFraction, resolveWorldInteractions } from '../src/sim/collision.ts';

describe('World collisions, Cozy invariants, hazards & collectibles (Sprint 1)', () => {
  it('enforces Cozy Explorer no-fail invariant on floor, furniture, and hazards', () => {
    const layout = createWorldLayout();
    const plane = createPlaneState({ x: 3.0, y: 0.1, z: 0 }, 'cozy', 0);
    plane.invulnTimer = 0;

    // Slam into floor
    const floorRes = resolveWorldInteractions(plane, layout, 'cozy', 1.0, 0, 0);
    expect(plane.alive).toBe(true);
    expect(floorRes.events.some((e) => e.type === 'bounce')).toBe(true);
    expect(floorRes.events.some((e) => e.type === 'crash')).toBe(false);

    // Slam into furniture
    plane.pos = { x: 4.0, y: 1.5, z: 0 };
    plane.invulnTimer = 0;
    const furnRes = resolveWorldInteractions(plane, layout, 'cozy', 1.0, 0, 0);
    expect(plane.alive).toBe(true);
    expect(furnRes.events.some((e) => e.type === 'crash')).toBe(false);

    // Slam into spinning ceiling fan in Living Room
    plane.pos = { x: 39.0, y: 7.9, z: 0 };
    plane.invulnTimer = 0;
    const fanRes = resolveWorldInteractions(plane, layout, 'cozy', 1.0, 1, 0);
    expect(plane.alive).toBe(true);
    expect(fanRes.events.some((e) => e.type === 'crash')).toBe(false);
  });

  it('crashes in Classic Glider mode on floor and active hazards when not invulnerable', () => {
    const layout = createWorldLayout();
    const plane = createPlaneState({ x: 8.0, y: 0.1, z: 0 }, 'classic', 0);
    plane.invulnTimer = 0;

    const floorRes = resolveWorldInteractions(plane, layout, 'classic', 1.0, 0, 0);
    expect(plane.alive).toBe(false);
    expect(floorRes.events.some((e) => e.type === 'crash')).toBe(true);

    // Active toaster hazard check
    const toaster = layout.hazards.find((h) => h.kind === 'toaster')!;
    // Find a time where pop fraction is near peak (>0.8)
    let peakT = 0;
    for (let t = 0; t < toaster.period; t += 0.05) {
      if (getToasterPopFraction(toaster, t) > 0.85) {
        peakT = t;
        break;
      }
    }
    const pop = getToasterPopFraction(toaster, peakT);
    const toastY = toaster.origin.y + 0.35 + pop * 3.1;

    const plane2 = createPlaneState({ x: toaster.origin.x, y: toastY, z: toaster.origin.z }, 'classic', 2);
    plane2.invulnTimer = 0;
    const toastRes = resolveWorldInteractions(plane2, layout, 'classic', peakT, 2, 0);
    expect(plane2.alive).toBe(false);
    expect(toastRes.events.some((e) => e.type === 'crash')).toBe(true);
  });

  it('passes cleanly through open doorways and bounces high on Playroom Toy Drum', () => {
    const layout = createWorldLayout();
    // Fly right through Room 0 -> Room 1 doorway center (x=26, y=3.6, z=0)
    const plane = createPlaneState({ x: 26.05, y: 3.6, z: 0 }, 'classic', 0);
    plane.invulnTimer = 0;
    const doorRes = resolveWorldInteractions(plane, layout, 'classic', 1.0, 0, 0);
    expect(plane.alive).toBe(true);
    expect(doorRes.roomChangedTo).toBe(1);

    // Bounce on Playroom Toy Drum even in Classic mode
    const drum = layout.solids.find((s) => s.kind === 'bouncy')!;
    const planeDrum = createPlaneState(
      {
        x: (drum.bounds.minX + drum.bounds.maxX) * 0.5,
        y: drum.bounds.maxY + 0.1,
        z: (drum.bounds.minZ + drum.bounds.maxZ) * 0.5,
      },
      'classic',
      3
    );
    planeDrum.invulnTimer = 0;
    const drumRes = resolveWorldInteractions(planeDrum, layout, 'classic', 1.0, 3, 0);
    expect(planeDrum.alive).toBe(true);
    expect(planeDrum.vel.y).toBeGreaterThan(4);
    expect(drumRes.events.some((e) => e.type === 'bounce' && e.kind === 'drum')).toBe(true);
  });

  it('collects stars, boosts through wind hoops, and triggers victory at Conservatory Arch', () => {
    const layout = createWorldLayout();
    const star = layout.collectibles.find((c) => c.kind === 'star')!;
    const ring = layout.collectibles.find((c) => c.kind === 'ring')!;

    const plane = createPlaneState({ ...star.pos }, 'classic', star.roomIndex);
    const starRes = resolveWorldInteractions(plane, layout, 'classic', 1.0, star.roomIndex, 0);
    expect(star.collected).toBe(true);
    expect(starRes.events.some((e) => e.type === 'star')).toBe(true);

    // Hoops must be flown through: start just behind the hoop and cross it.
    plane.prevPos = { x: ring.pos.x - 0.1, y: ring.pos.y, z: ring.pos.z };
    plane.pos = { x: ring.pos.x + 0.1, y: ring.pos.y, z: ring.pos.z };
    const ringRes = resolveWorldInteractions(plane, layout, 'classic', 1.0, ring.roomIndex, 0);
    expect(ring.collected).toBe(true);
    expect(plane.boostTimer).toBeGreaterThan(0.5);
    expect(ringRes.events.some((e) => e.type === 'ring')).toBe(true);

    plane.pos = { x: 133.0, y: 7.5, z: 0 };
    const winRes = resolveWorldInteractions(plane, layout, 'classic', 1.0, 4, 1);
    expect(winRes.events.some((e) => e.type === 'victory')).toBe(true);
  });
});
