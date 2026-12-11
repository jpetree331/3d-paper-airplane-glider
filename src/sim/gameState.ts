import type {
  CameraMode,
  GameMode,
  LightingPresetId,
  PaperStyleId,
  ScreenPhase,
  SimEvent,
  WorldLayout,
} from './types.ts';

export interface StoredPreferences {
  mode: GameMode;
  lighting: LightingPresetId;
  paperStyle: PaperStyleId;
  cameraMode: CameraMode;
  muted: boolean;
  musicEnabled: boolean;
  bestScore: number;
}

export const DEFAULT_PREFERENCES: StoredPreferences = {
  mode: 'cozy',
  lighting: 'morning',
  paperStyle: 'notebook',
  cameraMode: 'chase',
  muted: false,
  musicEnabled: true,
  bestScore: 0,
};

const STORAGE_KEY = 'paper_wings_glider_prefs_v1';

const VALID_MODES = new Set<GameMode>(['cozy', 'classic']);
const VALID_LIGHTING = new Set<LightingPresetId>(['morning', 'afternoon', 'sunset']);
const VALID_STYLES = new Set<PaperStyleId>(['notebook', 'crimson', 'blueprint', 'gold']);
const VALID_CAMERAS = new Set<CameraMode>(['chase', 'side', 'wide']);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Safely loads preferences with strict schema validation.
 * Invariant: corrupt JSON or missing storage never crashes the app.
 */
export function loadPreferences(storage?: StorageLike | null): StoredPreferences {
  if (!storage) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StoredPreferences>;
    return {
      mode: VALID_MODES.has(parsed.mode as GameMode) ? (parsed.mode as GameMode) : DEFAULT_PREFERENCES.mode,
      lighting: VALID_LIGHTING.has(parsed.lighting as LightingPresetId)
        ? (parsed.lighting as LightingPresetId)
        : DEFAULT_PREFERENCES.lighting,
      paperStyle: VALID_STYLES.has(parsed.paperStyle as PaperStyleId)
        ? (parsed.paperStyle as PaperStyleId)
        : DEFAULT_PREFERENCES.paperStyle,
      cameraMode: VALID_CAMERAS.has(parsed.cameraMode as CameraMode)
        ? (parsed.cameraMode as CameraMode)
        : DEFAULT_PREFERENCES.cameraMode,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_PREFERENCES.muted,
      musicEnabled:
        typeof parsed.musicEnabled === 'boolean'
          ? parsed.musicEnabled
          : DEFAULT_PREFERENCES.musicEnabled,
      bestScore:
        typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) && parsed.bestScore >= 0
          ? Math.floor(parsed.bestScore)
          : 0,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: StoredPreferences, storage?: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota / privacy-mode errors gracefully
  }
}

export interface RunState {
  phase: ScreenPhase;
  mode: GameMode;
  score: number;
  starsCollected: number;
  totalStars: number;
  ringsCollected: number;
  ringCombo: number;
  /** Seconds left before the ring combo resets (refilled by each hoop). */
  ringComboTimer: number;
  rubberBands: number;
  lives: number;
  elapsedRunSec: number;
  currentRoomIndex: number;
  lastCrashReason: string;
  bestScore: number;
}

export function createRunState(
  layout: WorldLayout,
  mode: GameMode,
  bestScore = 0
): RunState {
  const totalStars = layout.collectibles.filter((c) => c.kind === 'star').length;
  return {
    phase: 'title',
    mode,
    score: 0,
    starsCollected: 0,
    totalStars,
    ringsCollected: 0,
    ringCombo: 0,
    ringComboTimer: 0,
    rubberBands: mode === 'cozy' ? 3 : 2,
    lives: mode === 'cozy' ? 99 : 3,
    elapsedRunSec: 0,
    currentRoomIndex: 0,
    lastCrashReason: '',
    bestScore,
  };
}

/** Seconds a ring combo stays alive after the last hoop. */
export const RING_COMBO_WINDOW_SEC = 6;

/** Per-frame run bookkeeping that doesn't depend on events (combo decay). */
export function tickRun(run: RunState, dt: number): void {
  if (run.ringComboTimer > 0) {
    run.ringComboTimer = Math.max(0, run.ringComboTimer - dt);
    if (run.ringComboTimer === 0) run.ringCombo = 0;
  }
}

export function consumeRubberBandBoost(run: RunState): boolean {
  if (run.mode === 'cozy') {
    // Cozy mode always allows playful boosts (regenerates smoothly if empty)
    if (run.rubberBands > 0) run.rubberBands -= 1;
    return true;
  }
  if (run.rubberBands <= 0) return false;
  run.rubberBands -= 1;
  return true;
}

export interface AppliedEventsOutcome {
  needsRespawn: boolean;
  enteredRoom: { roomIndex: number; name: string; subtitle: string } | null;
  won: boolean;
  gameOver: boolean;
}

export function applySimEvents(run: RunState, events: SimEvent[]): AppliedEventsOutcome {
  let needsRespawn = false;
  let enteredRoom: AppliedEventsOutcome['enteredRoom'] = null;
  let won = false;
  let gameOver = false;

  for (const ev of events) {
    if (ev.type === 'star') {
      run.starsCollected += 1;
      run.score += ev.points;
      if (run.mode === 'classic' && run.starsCollected % 8 === 0 && run.lives < 5) {
        run.lives += 1;
      }
    } else if (ev.type === 'ring') {
      run.ringsCollected += 1;
      run.ringCombo = ev.combo;
      run.ringComboTimer = RING_COMBO_WINDOW_SEC;
      run.score += ev.points;
    } else if (ev.type === 'rubberband') {
      run.rubberBands = Math.min(5, run.rubberBands + 1);
      run.score += 50;
    } else if (ev.type === 'room_enter') {
      run.currentRoomIndex = ev.roomIndex;
      enteredRoom = { roomIndex: ev.roomIndex, name: ev.name, subtitle: ev.subtitle };
      if (run.mode === 'cozy') {
        run.rubberBands = Math.max(run.rubberBands, 3);
      }
    } else if (ev.type === 'crash') {
      run.ringCombo = 0;
      run.ringComboTimer = 0;
      run.lastCrashReason = ev.reason;
      if (run.mode === 'classic') {
        run.lives = Math.max(0, run.lives - 1);
        if (run.lives <= 0) {
          run.phase = 'gameover';
          gameOver = true;
        } else {
          needsRespawn = true;
        }
      }
    } else if (ev.type === 'victory') {
      run.score += 500 + run.starsCollected * 25;
      run.phase = 'victory';
      won = true;
    }
  }

  if (run.score > run.bestScore) {
    run.bestScore = run.score;
  }

  return { needsRespawn, enteredRoom, won, gameOver };
}
