import type {
  CameraMode,
  GameMode,
  LightingPresetId,
  PaperStyleId,
  ScreenPhase,
  SimEvent,
  WorldLayout,
} from './types.ts';

/** Number of rooms in the house (kept in sync with worldData by tests). */
export const ROOM_COUNT = 5;

/** Saved progress for one flight mode. */
export interface ModeProgress {
  /** Highest room index ever reached (rooms 0..furthestRoom can be chosen on the title). */
  furthestRoom: number;
  /** Best score from a full run (started in room 1). */
  bestScore: number;
  /** Fastest full run in seconds, or null if the house hasn't been finished yet. */
  bestTimeSec: number | null;
  /** Most stars collected in each room in a single visit, 0..3 per room. */
  roomBestStars: number[];
}

export interface StoredPreferences {
  mode: GameMode;
  lighting: LightingPresetId;
  paperStyle: PaperStyleId;
  cameraMode: CameraMode;
  muted: boolean;
  musicEnabled: boolean;
  /** Up arrow / stick up dives instead of climbs (flight-sim style). */
  invertPitch: boolean;
  /** The first-flight controls card has been shown. */
  seenHints: boolean;
  progress: Record<GameMode, ModeProgress>;
}

export function createModeProgress(): ModeProgress {
  return { furthestRoom: 0, bestScore: 0, bestTimeSec: null, roomBestStars: new Array(ROOM_COUNT).fill(0) };
}

export const DEFAULT_PREFERENCES: StoredPreferences = {
  mode: 'cozy',
  lighting: 'morning',
  paperStyle: 'notebook',
  cameraMode: 'chase',
  muted: false,
  musicEnabled: true,
  invertPitch: false,
  seenHints: false,
  progress: { cozy: createModeProgress(), classic: createModeProgress() },
};

/** Fresh deep copy of the defaults (callers mutate preferences in place). */
export function defaultPreferences(): StoredPreferences {
  return {
    ...DEFAULT_PREFERENCES,
    progress: { cozy: createModeProgress(), classic: createModeProgress() },
  };
}

const STORAGE_KEY_V1 = 'paper_wings_glider_prefs_v1';
const STORAGE_KEY = 'paper_wings_glider_prefs_v2';

const VALID_MODES = new Set<GameMode>(['cozy', 'classic']);
const VALID_LIGHTING = new Set<LightingPresetId>(['morning', 'afternoon', 'sunset']);
const VALID_STYLES = new Set<PaperStyleId>(['notebook', 'crimson', 'blueprint', 'gold']);
const VALID_CAMERAS = new Set<CameraMode>(['chase', 'side', 'wide']);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function parseModeProgress(raw: unknown): ModeProgress {
  const out = createModeProgress();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<Record<keyof ModeProgress, unknown>>;
  if (isNonNegInt(r.furthestRoom)) out.furthestRoom = Math.min(ROOM_COUNT - 1, Math.floor(r.furthestRoom));
  if (isNonNegInt(r.bestScore)) out.bestScore = Math.floor(r.bestScore);
  if (isNonNegInt(r.bestTimeSec) && r.bestTimeSec > 0) out.bestTimeSec = r.bestTimeSec;
  if (Array.isArray(r.roomBestStars)) {
    for (let i = 0; i < ROOM_COUNT; i++) {
      const v = r.roomBestStars[i];
      if (isNonNegInt(v)) out.roomBestStars[i] = Math.min(3, Math.floor(v));
    }
  }
  return out;
}

function parseBase(parsed: Record<string, unknown>, out: StoredPreferences): void {
  if (VALID_MODES.has(parsed.mode as GameMode)) out.mode = parsed.mode as GameMode;
  if (VALID_LIGHTING.has(parsed.lighting as LightingPresetId)) out.lighting = parsed.lighting as LightingPresetId;
  if (VALID_STYLES.has(parsed.paperStyle as PaperStyleId)) out.paperStyle = parsed.paperStyle as PaperStyleId;
  if (VALID_CAMERAS.has(parsed.cameraMode as CameraMode)) out.cameraMode = parsed.cameraMode as CameraMode;
  if (typeof parsed.muted === 'boolean') out.muted = parsed.muted;
  if (typeof parsed.musicEnabled === 'boolean') out.musicEnabled = parsed.musicEnabled;
}

/**
 * Safely loads preferences with strict schema validation.
 * Invariant 7: corrupt JSON, missing storage, or a storage object that throws never crashes.
 * Migrates the Sprint 0-4 (v1) save: settings carry over, and its single best score is
 * credited to the mode that was selected at the time.
 */
export function loadPreferences(storage?: StorageLike | null): StoredPreferences {
  const out = defaultPreferences();
  if (!storage) return out;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') return out;
      parseBase(parsed, out);
      if (typeof parsed.invertPitch === 'boolean') out.invertPitch = parsed.invertPitch;
      if (typeof parsed.seenHints === 'boolean') out.seenHints = parsed.seenHints;
      const progress = (parsed.progress ?? {}) as Record<string, unknown>;
      out.progress.cozy = parseModeProgress(progress.cozy);
      out.progress.classic = parseModeProgress(progress.classic);
      return out;
    }
    const rawV1 = storage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') return out;
      parseBase(parsed, out);
      if (isNonNegInt(parsed.bestScore)) out.progress[out.mode].bestScore = Math.floor(parsed.bestScore);
    }
    return out;
  } catch {
    return defaultPreferences();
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
  totalRings: number;
  ringCombo: number;
  /** Seconds left before the ring combo resets (refilled by each hoop). */
  ringComboTimer: number;
  rubberBands: number;
  lives: number;
  elapsedRunSec: number;
  currentRoomIndex: number;
  /** Room the run started in; a run that doesn't start in room 0 is practice. */
  startRoomIndex: number;
  /** Furthest room reached this run (the room banner only plays on first arrival). */
  furthestRoomIndex: number;
  /** Stars collected per room this run. */
  roomStars: number[];
  /** Seconds spent in each room this run. */
  roomTimeSec: number[];
  lastCrashReason: string;
  bestScore: number;
  /**
   * What this run has changed in saved progress so far. Accumulated across every
   * recordRunProgress call, so recording on room entry can't hide a badge at the end.
   */
  record: RunRecordOutcome;
}

export function isPracticeRun(run: RunState): boolean {
  return run.startRoomIndex > 0;
}

export function createRunState(
  layout: WorldLayout,
  mode: GameMode,
  bestScore = 0,
  startRoomIndex = 0
): RunState {
  const totalStars = layout.collectibles.filter((c) => c.kind === 'star').length;
  const totalRings = layout.collectibles.filter((c) => c.kind === 'ring').length;
  const start = Math.max(0, Math.min(layout.rooms.length - 1, Math.floor(startRoomIndex)));
  return {
    phase: 'title',
    mode,
    score: 0,
    starsCollected: 0,
    totalStars,
    ringsCollected: 0,
    totalRings,
    ringCombo: 0,
    ringComboTimer: 0,
    rubberBands: mode === 'cozy' ? 3 : 2,
    lives: mode === 'cozy' ? 99 : 3,
    elapsedRunSec: 0,
    currentRoomIndex: start,
    startRoomIndex: start,
    furthestRoomIndex: start,
    roomStars: new Array(layout.rooms.length).fill(0),
    roomTimeSec: new Array(layout.rooms.length).fill(0),
    lastCrashReason: '',
    bestScore,
    record: { newBestScore: false, newBestTime: false, newRoomsUnlocked: false },
  };
}

/** Seconds a ring combo stays alive after the last hoop. */
export const RING_COMBO_WINDOW_SEC = 6;

/** Per-step run bookkeeping that doesn't depend on events (combo decay, room timers). */
export function tickRun(run: RunState, dt: number): void {
  if (run.ringComboTimer > 0) {
    run.ringComboTimer = Math.max(0, run.ringComboTimer - dt);
    if (run.ringComboTimer === 0) run.ringCombo = 0;
  }
  if (run.currentRoomIndex >= 0 && run.currentRoomIndex < run.roomTimeSec.length) {
    run.roomTimeSec[run.currentRoomIndex] += dt;
  }
}

/**
 * Spends a rubber band. Classic: needs a band. Cozy: always allowed (bands are a Classic
 * resource; the Cozy HUD shows "Ready").
 */
export function consumeRubberBandBoost(run: RunState): boolean {
  if (run.mode === 'cozy') {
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

/** Applies a lost plane in Classic (crash or restart-room). Cozy never loses planes. */
function loseClassicPlane(run: RunState, reason: string, out: AppliedEventsOutcome): void {
  run.ringCombo = 0;
  run.ringComboTimer = 0;
  run.lastCrashReason = reason;
  if (run.mode !== 'classic') return;
  run.lives = Math.max(0, run.lives - 1);
  if (run.lives <= 0) {
    run.phase = 'gameover';
    out.gameOver = true;
  } else {
    out.needsRespawn = true;
  }
}

export function applySimEvents(run: RunState, events: SimEvent[]): AppliedEventsOutcome {
  const out: AppliedEventsOutcome = { needsRespawn: false, enteredRoom: null, won: false, gameOver: false };

  for (const ev of events) {
    if (ev.type === 'star') {
      run.starsCollected += 1;
      run.score += ev.points;
      if (ev.roomIndex >= 0 && ev.roomIndex < run.roomStars.length) run.roomStars[ev.roomIndex] += 1;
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
      // Banner, chime and the Cozy band top-up only on first arrival (audit B18).
      if (ev.roomIndex > run.furthestRoomIndex) {
        run.furthestRoomIndex = ev.roomIndex;
        out.enteredRoom = { roomIndex: ev.roomIndex, name: ev.name, subtitle: ev.subtitle };
        if (run.mode === 'cozy') {
          run.rubberBands = Math.max(run.rubberBands, 3);
        }
      }
    } else if (ev.type === 'crash') {
      loseClassicPlane(run, ev.reason, out);
    } else if (ev.type === 'victory') {
      run.score += 500 + run.starsCollected * 25;
      run.phase = 'victory';
      out.won = true;
    }
  }

  if (run.score > run.bestScore && !isPracticeRun(run)) {
    run.bestScore = run.score;
  }

  return out;
}

/**
 * Restart the current room (R key / pause menu). In Classic this throws a new plane, so it
 * costs one, exactly like a crash (audit B19). Returns the same outcome shape as events.
 */
export function restartRoom(run: RunState): AppliedEventsOutcome {
  const out: AppliedEventsOutcome = { needsRespawn: true, enteredRoom: null, won: false, gameOver: false };
  if (run.mode === 'classic') {
    out.needsRespawn = false;
    loseClassicPlane(run, 'Threw a fresh plane', out);
  }
  return out;
}

/** Star rating for one room visit: one star per origami star collected there (0-3). */
export function roomRating(run: RunState, roomIndex: number): number {
  return Math.min(3, run.roomStars[roomIndex] ?? 0);
}

export interface RunRecordOutcome {
  newBestScore: boolean;
  newBestTime: boolean;
  newRoomsUnlocked: boolean;
}

/**
 * Folds a run into saved progress. Safe to call more than once (it only ever raises values),
 * and the returned flags are cumulative for the run.
 * - Rooms reached and per-room stars count for every run, practice included.
 * - Best score counts for any full run (started in room 1), won, lost or abandoned.
 * - Best time only counts for a full run that reached the arch.
 */
export function recordRunProgress(progress: ModeProgress, run: RunState): RunRecordOutcome {
  const rec = run.record;
  if (run.furthestRoomIndex > progress.furthestRoom) {
    progress.furthestRoom = Math.min(ROOM_COUNT - 1, run.furthestRoomIndex);
    rec.newRoomsUnlocked = true;
  }
  for (let i = 0; i < ROOM_COUNT; i++) {
    const r = roomRating(run, i);
    if (r > progress.roomBestStars[i]) progress.roomBestStars[i] = r;
  }
  if (!isPracticeRun(run)) {
    if (run.score > progress.bestScore) {
      progress.bestScore = run.score;
      rec.newBestScore = true;
    }
    if (run.phase === 'victory' && (progress.bestTimeSec === null || run.elapsedRunSec < progress.bestTimeSec)) {
      progress.bestTimeSec = run.elapsedRunSec;
      rec.newBestTime = true;
    }
  }
  return { ...rec };
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}
