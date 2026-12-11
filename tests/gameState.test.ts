import { describe, expect, it } from 'vitest';
import { createWorldLayout } from '../src/sim/worldData.ts';
import {
  applySimEvents,
  consumeRubberBandBoost,
  createRunState,
  DEFAULT_PREFERENCES,
  defaultPreferences,
  loadPreferences,
  savePreferences,
  type StorageLike,
} from '../src/sim/gameState.ts';

function createMemoryStorage(initial?: Record<string, string>): StorageLike {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('Game state progression & resilient localStorage (Sprint 3)', () => {
  it('safely recovers defaults when localStorage contains corrupt JSON or invalid enum values', () => {
    const corrupt = createMemoryStorage({ paper_wings_glider_prefs_v1: '{not valid json!!!' });
    expect(loadPreferences(corrupt)).toEqual(DEFAULT_PREFERENCES);

    const invalidFields = createMemoryStorage({
      paper_wings_glider_prefs_v1: JSON.stringify({
        mode: 'hacked',
        lighting: 'midnight',
        bestScore: -999,
      }),
    });
    const loaded = loadPreferences(invalidFields);
    expect(loaded.mode).toBe('cozy');
    expect(loaded.lighting).toBe('morning');
    expect(loaded.progress.cozy.bestScore).toBe(0);

    // Valid round-trip
    const mem = createMemoryStorage();
    const saved = defaultPreferences();
    saved.mode = 'classic';
    saved.lighting = 'sunset';
    saved.progress.classic.bestScore = 2450;
    savePreferences(saved, mem);
    const roundTrip = loadPreferences(mem);
    expect(roundTrip.mode).toBe('classic');
    expect(roundTrip.lighting).toBe('sunset');
    expect(roundTrip.progress.classic.bestScore).toBe(2450);
  });

  it('tracks stars, wind hoop combos, rubber bands, Classic lives, and Victory cleanly', () => {
    const layout = createWorldLayout();
    const run = createRunState(layout, 'classic', 0);
    run.phase = 'playing';

    // Collect star + ring + rubberband
    const res1 = applySimEvents(run, [
      { type: 'star', id: 's1', roomIndex: 0, pos: { x: 1, y: 1, z: 0 }, points: 100 },
      { type: 'ring', id: 'r1', pos: { x: 2, y: 1, z: 0 }, points: 150, combo: 1 },
      { type: 'rubberband', id: 'b1', pos: { x: 3, y: 1, z: 0 } },
    ]);
    expect(run.score).toBe(300);
    expect(run.starsCollected).toBe(1);
    expect(run.rubberBands).toBe(3);
    expect(res1.won).toBe(false);

    // Consume boost
    expect(consumeRubberBandBoost(run)).toBe(true);
    expect(run.rubberBands).toBe(2);

    // Crash twice -> respawn; crash third time -> gameover
    const c1 = applySimEvents(run, [{ type: 'crash', pos: { x: 5, y: 0, z: 0 }, reason: 'Floor' }]);
    expect(c1.needsRespawn).toBe(true);
    expect(run.lives).toBe(2);

    applySimEvents(run, [{ type: 'crash', pos: { x: 5, y: 0, z: 0 }, reason: 'Floor' }]);
    const c3 = applySimEvents(run, [{ type: 'crash', pos: { x: 5, y: 0, z: 0 }, reason: 'Floor' }]);
    expect(c3.gameOver).toBe(true);
    expect(run.phase).toBe('gameover');

    // Victory check on fresh run
    const run2 = createRunState(layout, 'cozy', run.bestScore);
    run2.phase = 'playing';
    const winRes = applySimEvents(run2, [{ type: 'victory', pos: { x: 133, y: 8, z: 0 } }]);
    expect(winRes.won).toBe(true);
    expect(run2.phase).toBe('victory');
    expect(run2.score).toBeGreaterThanOrEqual(500);
  });
});
