import { describe, expect, it } from 'vitest';
import { createWorldLayout } from '../src/sim/worldData.ts';
import { createPlaneState, PLANE_RADIUS, pointInAABB } from '../src/sim/flight.ts';
import { resolveWorldInteractions } from '../src/sim/collision.ts';
import {
  applySimEvents,
  createRunState,
  loadPreferences,
  recordRunProgress,
  restartRoom,
  savePreferences,
  createModeProgress,
  defaultPreferences,
  tickRun,
  ROOM_COUNT,
  type StorageLike,
} from '../src/sim/gameState.ts';
import type { SimEvent } from '../src/sim/types.ts';

function mem(initial?: Record<string, string>): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

const roomEnter = (roomIndex: number): SimEvent => ({ type: 'room_enter', roomIndex, name: `R${roomIndex}`, subtitle: '' });

describe('Sprint 6: saved progress', () => {
  it('migrates a Sprint 0-4 (v1) save: settings carry over, best score goes to the saved mode', () => {
    const s = mem({
      paper_wings_glider_prefs_v1: JSON.stringify({ mode: 'classic', lighting: 'sunset', paperStyle: 'gold', muted: true, bestScore: 2425 }),
    });
    const p = loadPreferences(s);
    expect(p.mode).toBe('classic');
    expect(p.lighting).toBe('sunset');
    expect(p.paperStyle).toBe('gold');
    expect(p.muted).toBe(true);
    expect(p.progress.classic.bestScore).toBe(2425);
    expect(p.progress.cozy.bestScore).toBe(0);
  });

  it('never throws when storage itself throws (invariant 7)', () => {
    const angry: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
    };
    expect(() => loadPreferences(angry)).not.toThrow();
    expect(loadPreferences(angry)).toEqual(defaultPreferences());
    expect(() => savePreferences(defaultPreferences(), angry)).not.toThrow();
  });

  it('clamps corrupt progress values instead of trusting them', () => {
    const s = mem({
      paper_wings_glider_prefs_v2: JSON.stringify({
        progress: { cozy: { furthestRoom: 99, bestScore: -5, bestTimeSec: 'fast', roomBestStars: [7, -1, 2] } },
      }),
    });
    const p = loadPreferences(s);
    expect(p.progress.cozy.furthestRoom).toBe(ROOM_COUNT - 1);
    expect(p.progress.cozy.bestScore).toBe(0);
    expect(p.progress.cozy.bestTimeSec).toBeNull();
    expect(p.progress.cozy.roomBestStars).toEqual([3, 0, 2, 0, 0]);
    expect(p.progress.classic).toEqual(createModeProgress());
  });

  it('round-trips v2 progress', () => {
    const s = mem();
    const p = defaultPreferences();
    p.invertPitch = true;
    p.seenHints = true;
    p.progress.cozy.furthestRoom = 3;
    p.progress.cozy.bestTimeSec = 61.5;
    p.progress.cozy.roomBestStars = [3, 2, 1, 0, 0];
    savePreferences(p, s);
    expect(loadPreferences(s)).toEqual(p);
  });

  it('full runs set bests; practice runs only unlock rooms and star records', () => {
    const layout = createWorldLayout();
    const progress = createModeProgress();

    const practice = createRunState(layout, 'cozy', 0, 2);
    practice.phase = 'playing';
    applySimEvents(practice, [roomEnter(3), { type: 'star', id: 's', roomIndex: 3, pos: { x: 0, y: 0, z: 0 }, points: 100 }]);
    applySimEvents(practice, [roomEnter(4), { type: 'victory', pos: { x: 0, y: 0, z: 0 } }]);
    practice.elapsedRunSec = 20;
    const r1 = recordRunProgress(progress, practice);
    expect(r1.newRoomsUnlocked).toBe(true);
    expect(progress.furthestRoom).toBe(4);
    expect(progress.roomBestStars[3]).toBe(1);
    expect(r1.newBestTime).toBe(false);
    expect(progress.bestTimeSec).toBeNull();
    expect(progress.bestScore).toBe(0);

    const full = createRunState(layout, 'cozy', 0, 0);
    full.phase = 'victory';
    full.score = 900;
    full.elapsedRunSec = 80;
    const r2 = recordRunProgress(progress, full);
    expect(r2.newBestTime).toBe(true);
    expect(r2.newBestScore).toBe(true);
    expect(progress.bestTimeSec).toBe(80);

    const slower = createRunState(layout, 'cozy', 0, 0);
    slower.phase = 'victory';
    slower.score = 100;
    slower.elapsedRunSec = 95;
    const r3 = recordRunProgress(progress, slower);
    expect(r3.newBestTime).toBe(false);
    expect(progress.bestTimeSec).toBe(80);
    expect(progress.bestScore).toBe(900);
  });
});

describe('Sprint 6 fix round (verifier must-fix items)', () => {
  it('a full Classic run that ends in game over still saves its best score; best time stays victory-only', () => {
    const layout = createWorldLayout();
    const progress = createModeProgress();
    const run = createRunState(layout, 'classic');
    run.phase = 'playing';
    run.score = 3000;
    run.lives = 1;
    applySimEvents(run, [{ type: 'crash', pos: { x: 0, y: 0, z: 0 }, reason: 'Floor' }]);
    expect(run.phase).toBe('gameover');
    const rec = recordRunProgress(progress, run);
    expect(progress.bestScore).toBe(3000);
    expect(rec.newBestScore).toBe(true);
    expect(progress.bestTimeSec).toBeNull();
  });

  it('badges survive main.ts recording progress on room entry and again at the end', () => {
    const layout = createWorldLayout();
    const progress = createModeProgress();
    const run = createRunState(layout, 'cozy');
    run.phase = 'playing';
    // main.ts: first arrival in room 2 -> recordProgress()
    applySimEvents(run, [roomEnter(1)]);
    run.score = 400;
    recordRunProgress(progress, run);
    // ...later the run ends at the arch -> endRun() -> recordProgress() for the results badges
    applySimEvents(run, [{ type: 'victory', pos: { x: 0, y: 0, z: 0 } }]);
    run.elapsedRunSec = 70;
    const atEnd = recordRunProgress(progress, run);
    expect(atEnd.newRoomsUnlocked).toBe(true);
    expect(atEnd.newBestScore).toBe(true);
    expect(atEnd.newBestTime).toBe(true);
  });

  it('a Cozy plane bumping a tabletop from below is pushed down, not teleported up through it', () => {
    const layout = createWorldLayout();
    const top = layout.solids.find((s) => s.id === 'kitchen_table')!;
    const plane = createPlaneState({ x: 73.5, y: top.bounds.minY - 0.15, z: 2.5 }, 'cozy', 2);
    plane.prevPos = { ...plane.pos };
    plane.invulnTimer = 0;
    resolveWorldInteractions(plane, layout, 'cozy', 1, 2, 0);
    expect(plane.pos.y).toBeLessThan(top.bounds.minY);
    expect(plane.vel.y).toBeLessThan(0);
  });
});

describe('Sprint 6: run rules', () => {
  it('room banner and Cozy band top-up only fire on first arrival, not on every doorway crossing', () => {
    const layout = createWorldLayout();
    const run = createRunState(layout, 'cozy');
    run.phase = 'playing';
    expect(applySimEvents(run, [roomEnter(1)]).enteredRoom).not.toBeNull();
    run.rubberBands = 0;
    expect(applySimEvents(run, [roomEnter(0)]).enteredRoom).toBeNull();
    expect(applySimEvents(run, [roomEnter(1)]).enteredRoom).toBeNull();
    expect(run.rubberBands).toBe(0);
    expect(run.currentRoomIndex).toBe(1); // checkpoint still follows the plane
  });

  it('restart room costs a plane in Classic (it is a fresh throw) and nothing in Cozy', () => {
    const layout = createWorldLayout();
    const classic = createRunState(layout, 'classic');
    classic.phase = 'playing';
    expect(restartRoom(classic).needsRespawn).toBe(true);
    expect(classic.lives).toBe(2);
    restartRoom(classic);
    const last = restartRoom(classic);
    expect(last.gameOver).toBe(true);
    expect(classic.phase).toBe('gameover');

    const cozy = createRunState(layout, 'cozy');
    cozy.phase = 'playing';
    const lives = cozy.lives;
    expect(restartRoom(cozy).needsRespawn).toBe(true);
    expect(cozy.lives).toBe(lives);
  });

  it('counts stars and time per room', () => {
    const layout = createWorldLayout();
    const run = createRunState(layout, 'classic');
    run.phase = 'playing';
    tickRun(run, 2);
    applySimEvents(run, [roomEnter(1), { type: 'star', id: 'a', roomIndex: 1, pos: { x: 0, y: 0, z: 0 }, points: 100 }]);
    tickRun(run, 3);
    expect(run.roomTimeSec[0]).toBeCloseTo(2);
    expect(run.roomTimeSec[1]).toBeCloseTo(3);
    expect(run.roomStars[1]).toBe(1);
  });
});

describe('Sprint 6: collision polish', () => {
  it('a Cozy plane pressed against a sofa fires one bounce, not one per step', () => {
    const layout = createWorldLayout();
    const sofa = layout.solids.find((s) => s.id === 'living_sofa')!;
    const plane = createPlaneState({ x: sofa.bounds.minX - 0.1, y: 1.2, z: 4 }, 'cozy', 1);
    plane.invulnTimer = 0;
    let bounces = 0;
    for (let i = 0; i < 30; i++) {
      plane.prevPos = { ...plane.pos };
      plane.pos.x = sofa.bounds.minX - 0.1; // keep shoving into it
      plane.bounceTimer = Math.max(0, plane.bounceTimer - 1 / 120);
      const res = resolveWorldInteractions(plane, layout, 'cozy', 1, 1, 0);
      bounces += res.events.filter((e) => e.type === 'bounce').length;
    }
    expect(bounces).toBe(1);
  });

  it('a side hit on furniture pushes the plane back out the side it came from', () => {
    const layout = createWorldLayout();
    const sofa = layout.solids.find((s) => s.id === 'living_sofa')!;
    const plane = createPlaneState({ x: sofa.bounds.minX + 0.05, y: 1.2, z: 4 }, 'cozy', 1);
    plane.invulnTimer = 0;
    plane.vel.x = 3.4;
    resolveWorldInteractions(plane, layout, 'cozy', 1, 1, 0);
    expect(plane.pos.x).toBeLessThan(sofa.bounds.minX);
    expect(plane.vel.x).toBeLessThan(0);
  });

  it('the plane can fly under the breakfast tabletop beside its single leg', () => {
    const layout = createWorldLayout();
    const plane = createPlaneState({ x: 73.5, y: 1.0, z: 2.5 }, 'classic', 2);
    plane.prevPos = { x: 73.4, y: 1.0, z: 2.5 };
    plane.invulnTimer = 0;
    const res = resolveWorldInteractions(plane, layout, 'classic', 1, 2, 0);
    expect(res.events.some((e) => e.type === 'crash')).toBe(false);
    expect(plane.alive).toBe(true);
  });

  it('the candle only burns near its flame', () => {
    const layout = createWorldLayout();
    const candle = layout.hazards.find((h) => h.kind === 'candle')!;
    const near = createPlaneState({ x: 114.2, y: 5.56, z: -3.9 }, 'classic', 4);
    near.invulnTimer = 0;
    expect(resolveWorldInteractions(near, layout, 'classic', 1, 4, 0).events.some((e) => e.type === 'crash')).toBe(true);
    const beside = createPlaneState({ x: 114.2 + 0.9, y: 5.56, z: -3.9 }, 'classic', 4);
    beside.invulnTimer = 0;
    expect(resolveWorldInteractions(beside, layout, 'classic', 1, 4, 0).events.some((e) => e.type === 'crash')).toBe(false);
    expect(candle.bounds.maxX - candle.bounds.minX).toBeLessThan(0.6);
  });

  it('no pickup or guide waypoint sits inside a collider (data integrity)', () => {
    const layout = createWorldLayout();
    for (const solid of layout.solids) {
      for (const c of layout.collectibles) {
        expect(pointInAABB(c.pos, solid.bounds, PLANE_RADIUS), `${c.id} inside ${solid.id}`).toBe(false);
      }
      for (const w of layout.guideWaypoints) {
        expect(pointInAABB(w, solid.bounds, PLANE_RADIUS), `waypoint ${w.x} inside ${solid.id}`).toBe(false);
      }
    }
  });

  it('decor colliders stay out of every updraft column', () => {
    const layout = createWorldLayout();
    const decor = ['kitchen_pan_rack', 'playroom_lantern_stairs', 'playroom_lantern_desk', 'living_chimney'];
    for (const id of decor) {
      const s = layout.solids.find((x) => x.id === id)!;
      for (const a of layout.airflows) {
        if (a.kind !== 'updraft' && a.kind !== 'thermal') continue;
        const b = a.bounds;
        const overlap =
          s.bounds.minX < b.maxX && s.bounds.maxX > b.minX &&
          s.bounds.minY < b.maxY && s.bounds.maxY > b.minY &&
          s.bounds.minZ < b.maxZ && s.bounds.maxZ > b.minZ;
        expect(overlap, `${id} overlaps ${a.id}`).toBe(false);
      }
    }
  });
});
