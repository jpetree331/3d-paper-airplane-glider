import * as THREE from 'three';
import './style.css';
import type { CameraMode, LightingPresetId, PaperStyleId } from './sim/types.ts';
import { createWorldLayout } from './sim/worldData.ts';
import { createPlaneState, stepFlight } from './sim/flight.ts';
import { resolveWorldInteractions } from './sim/collision.ts';
import {
  applySimEvents,
  consumeRubberBandBoost,
  createRunState,
  loadPreferences,
  recordRunProgress,
  restartRoom as restartRoomState,
  savePreferences,
  tickRun,
  type RunRecordOutcome,
} from './sim/gameState.ts';
import { InputController } from './input.ts';
import { createProceduralMaterials } from './art/textures.ts';
import { PaperPlaneActor } from './art/paperPlane.ts';
import { AirflowFxSystem } from './art/airflowFx.ts';
import { WindGuideRibbon } from './art/guideTrail.ts';
import { SunlitHouseDiorama } from './art/houseBuilder.ts';
import { CollectibleVisuals } from './art/collectibles.ts';
import { FlightJuiceSystem } from './art/particles.ts';
import { FmAudioEngine } from './audio/fmAudio.ts';
import { LIGHTING_PRESET_ORDER, LightingRig } from './render/lightingPresets.ts';
import { ArtPipelineRenderStack } from './render/renderStack.ts';
import { HouseOcclusion } from './render/occlusion.ts';
import { CameraRig } from './render/cameraRig.ts';
import { GameHud, type HudContext } from './ui/hud.ts';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false, // MSAA 4x runs on the HalfFloat EffectComposer render target
  powerPreference: 'high-performance',
});

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.12, 320);

/** localStorage, or null where the browser blocks it (the getter itself can throw; audit B5). */
function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
const storage = safeStorage();
const prefs = loadPreferences(storage);
const layout = createWorldLayout();
let run = createRunState(layout, prefs.mode, prefs.progress[prefs.mode].bestScore);
let planeState = createPlaneState(layout.rooms[0].spawnPos, prefs.mode, 0);

// Art-pipeline render stack & central lighting rig
const renderStack = new ArtPipelineRenderStack(renderer, scene, camera);
const lightingRig = new LightingRig(renderer, scene);

// World diorama, procedural PBR textures, airflow FX, collectibles, guide ribbon, juice, audio
const materials = createProceduralMaterials();
const house = new SunlitHouseDiorama(layout, materials, lightingRig);
scene.add(house.group);
const occlusion = new HouseOcclusion(house.occluders);
const cameraRig = new CameraRig(camera, occlusion);

const airflowFx = new AirflowFxSystem(layout, materials.brassVent);
scene.add(airflowFx.group);

const collectibles = new CollectibleVisuals(layout, lightingRig);
scene.add(collectibles.group);

const guideRibbon = new WindGuideRibbon(layout.guideWaypoints);
scene.add(guideRibbon.mesh);

const juice = new FlightJuiceSystem();
scene.add(juice.group);

const planeActor = new PaperPlaneActor(prefs.paperStyle);
scene.add(planeActor.root);
planeActor.getTrails().forEach((t) => scene.add(t));

const audio = new FmAudioEngine();
audio.setMuted(prefs.muted);
audio.setMusicEnabled(prefs.musicEnabled);

// Apply initial lighting & guide visibility
lightingRig.applyPreset(prefs.lighting, renderer, scene);
let guideUserEnabled = true;
const syncGuideVisibility = (): void => {
  if (!guideUserEnabled) {
    guideRibbon.setIntensity(0);
  } else {
    guideRibbon.setIntensity(prefs.mode === 'cozy' ? 0.42 : 0.18);
  }
};
syncGuideVisibility();

const CAMERA_ORDER: CameraMode[] = ['chase', 'side', 'wide'];

/** Room the next run starts in (title-screen room select). Not saved between sessions. */
let selectedStartRoom = 0;
/** What the last finished run changed in saved progress, for the results badges. */
let lastRecord: RunRecordOutcome | null = null;
/** Seconds left before a crashed Classic plane is replaced (lets the crash read). */
let respawnDelay = 0;
/** Seconds the first-flight hint card has been up. */
let hintTimer = 0;
const RESPAWN_DELAY_SEC = 0.9;
/** Brief invariant 3: 1.5 s of invulnerability after a respawn (Sprint 4 used 1.6). */
const RESPAWN_INVULN_SEC = 1.5;
const HINT_MAX_SEC = 14;

const roomNames = layout.rooms.map((r) => r.name);
const hudContext = (): HudContext => ({ roomNames, startRoom: selectedStartRoom, lastRecord });
const rerender = (): void => hud.renderScreen(run, prefs, renderStack.getToggles(), hudContext());

const persistPrefs = (): void => {
  savePreferences(prefs, storage);
};

/** Fold the current run into saved progress (unlocks, star records, bests) and save. */
const recordProgress = (): RunRecordOutcome => {
  const outcome = recordRunProgress(prefs.progress[run.mode], run);
  persistPrefs();
  return outcome;
};

const resetCollectibles = (): void => {
  for (const item of layout.collectibles) {
    item.collected = false;
  }
};

const startNewRun = (startRoom = 0): void => {
  audio.unlock();
  resetCollectibles();
  const unlocked = prefs.progress[prefs.mode].furthestRoom;
  const start = Math.max(0, Math.min(unlocked, startRoom));
  selectedStartRoom = start;
  lastRecord = null;
  respawnDelay = 0;
  run = createRunState(layout, prefs.mode, prefs.progress[prefs.mode].bestScore, start);
  run.phase = 'playing';
  const room = layout.rooms[start];
  planeState = createPlaneState(room.spawnPos, prefs.mode, start);
  planeActor.resetTrails(planeState.pos);
  simAccumulator = 0;
  input.flying = true;
  syncGuideVisibility();
  rerender();
  hud.showRoomBanner(room.name, room.subtitle);
  audio.playRoomEnter();
  if (!prefs.seenHints) {
    hintTimer = 0;
    input.steeredOnce = false;
    input.pitchedOnce = false;
    hud.showHintCard(prefs.mode, prefs.invertPitch);
  }
};

const respawnInCurrentRoom = (): void => {
  const room = layout.rooms[run.currentRoomIndex] ?? layout.rooms[0];
  planeState = createPlaneState(room.spawnPos, run.mode, room.index);
  planeState.invulnTimer = RESPAWN_INVULN_SEC;
  planeActor.resetTrails(planeState.pos);
};

const endRun = (): void => {
  input.flying = false;
  lastRecord = recordProgress();
  rerender();
};

const pauseGame = (): void => {
  if (run.phase !== 'playing') return;
  run.phase = 'paused';
  input.flying = false;
  rerender();
};

const resumeGame = (): void => {
  if (run.phase !== 'paused') return;
  run.phase = 'playing';
  input.flying = true;
  simAccumulator = 0;
  rerender();
};

const restartRoom = (): void => {
  if (run.phase !== 'playing' && run.phase !== 'paused') return;
  if (respawnDelay > 0) return; // already replacing a plane
  const wasPaused = run.phase === 'paused';
  if (wasPaused) {
    run.phase = 'playing';
    input.flying = true;
  }
  const outcome = restartRoomState(run);
  if (outcome.gameOver) {
    endRun();
    return;
  }
  respawnInCurrentRoom();
  if (run.mode === 'classic') hud.showRoomBanner('Fresh plane', `${run.lives} left`);
  rerender();
};

const returnToTitle = (): void => {
  // Rooms reached and stars found still count, even from an abandoned run.
  if (run.phase === 'playing' || run.phase === 'paused') recordProgress();
  run.phase = 'title';
  input.flying = false;
  resetCollectibles(); // audit B22: the title preview used to keep pickups hidden
  planeState.activeRoomIndex = 0;
  planeState.invulnTimer = 0;
  if (hud.isHintVisible()) hud.hideHintCard();
  rerender();
};

const triggerBoost = (): void => {
  audio.unlock();
  if (run.phase !== 'playing' || !planeState.alive) return;
  // Pressing again mid-boost doesn't spend another band (audit B20).
  if (planeState.boostTimer > 0.3) return;
  if (consumeRubberBandBoost(run)) {
    planeState.boostTimer = 0.95;
    audio.playBoostSnap();
    juice.emitBurst(planeState.pos, [0xffe082, 0x6fd6ff, 0xffffff], 14, 4.8);
  }
};

const cycleCamera = (): void => {
  const idx = (CAMERA_ORDER.indexOf(prefs.cameraMode) + 1) % CAMERA_ORDER.length;
  prefs.cameraMode = CAMERA_ORDER[idx];
  persistPrefs();
  if (run.phase === 'playing' || run.phase === 'paused') rerender();
};

const selectLighting = (presetId: LightingPresetId): void => {
  prefs.lighting = presetId;
  lightingRig.applyPreset(presetId, renderer, scene);
  persistPrefs();
  rerender();
};

const selectPaperStyle = (style: PaperStyleId): void => {
  prefs.paperStyle = style;
  planeActor.setStyle(style);
  persistPrefs();
  rerender();
};

const toggleMute = (): void => {
  audio.unlock();
  prefs.muted = !prefs.muted;
  audio.setMuted(prefs.muted);
  persistPrefs();
  rerender();
};

const toggleInvertPitch = (): void => {
  prefs.invertPitch = !prefs.invertPitch;
  input.invertPitch = prefs.invertPitch;
  persistPrefs();
  rerender();
};

const hud = new GameHud(hudRoot, {
  onStartRun: startNewRun,
  onSelectStartRoom: (room) => {
    selectedStartRoom = room;
    rerender();
  },
  onPause: pauseGame,
  onResume: resumeGame,
  onRestartRoom: restartRoom,
  onRestartRun: () => {
    recordProgress(); // rooms reached and stars found still count
    startNewRun(run.startRoomIndex);
  },
  onReturnTitle: returnToTitle,
  onSelectMode: (mode) => {
    prefs.mode = mode;
    selectedStartRoom = Math.min(selectedStartRoom, prefs.progress[mode].furthestRoom);
    syncGuideVisibility();
    persistPrefs();
    rerender();
  },
  onSelectPaper: selectPaperStyle,
  onSelectLighting: selectLighting,
  onCycleCamera: cycleCamera,
  onToggleMute: toggleMute,
  onToggleMusic: () => {
    audio.unlock();
    prefs.musicEnabled = !prefs.musicEnabled;
    audio.setMusicEnabled(prefs.musicEnabled);
    persistPrefs();
  },
  onToggleInvertPitch: toggleInvertPitch,
  onBoostClick: triggerBoost,
  onTogglePipeline: (patch) => {
    if (typeof patch.guideRibbon === 'boolean') {
      guideUserEnabled = patch.guideRibbon;
      syncGuideVisibility();
    }
    renderStack.setToggles(patch);
  },
});

const input = new InputController(
  {
    onBoost: triggerBoost,
    onRestartRoom: () => {
      if (run.phase === 'playing') restartRoom();
    },
    onCycleCamera: cycleCamera,
    onCycleLighting: () => {
      const next =
        LIGHTING_PRESET_ORDER[
          (LIGHTING_PRESET_ORDER.indexOf(prefs.lighting) + 1) % LIGHTING_PRESET_ORDER.length
        ];
      selectLighting(next);
    },
    onToggleMute: toggleMute,
    onTogglePipeline: () => {
      if (run.phase === 'playing') hud.togglePipelinePanel(run, prefs, renderStack.getToggles(), hudContext());
    },
    onTogglePause: () => {
      if (run.phase === 'playing') pauseGame();
      else if (run.phase === 'paused') resumeGame();
    },
    onConfirm: () => {
      if (run.phase === 'title') startNewRun(selectedStartRoom);
      else if (run.phase === 'paused') resumeGame();
      else if (run.phase === 'victory') startNewRun(0);
      else if (run.phase === 'gameover') startNewRun(run.currentRoomIndex);
    },
  },
  canvas
);
input.invertPitch = prefs.invertPitch;

// A hidden tab pauses the flight and silences audio (audit B14).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseGame();
    audio.setSuspended(true);
  } else {
    audio.setSuspended(false);
  }
});

rerender();

let elapsedSec = 0;
/** Sim clock used for hazards, so toaster timing matches the fixed-step collision tests. */
let simClockSec = 0;
const SIM_STEP = 1 / 120;
const MAX_SIM_STEPS = 30;
const MAX_FRAME_SEC = 0.25;
let simAccumulator = 0;
let lastNow = performance.now();

/**
 * One fixed simulation step. The sim runs at SIM_STEP regardless of frame rate so a slow
 * frame (heavy GPU, background tab) no longer turns into slow motion.
 */
function simulateStep(sample: ReturnType<InputController['sample']>, stepDt: number): void {
  run.elapsedRunSec += stepDt;
  simClockSec += stepDt;
  tickRun(run, stepDt);
  if (respawnDelay > 0) {
    // A crashed Classic plane lies still for a moment so the crash reads, then a fresh one launches.
    respawnDelay = Math.max(0, respawnDelay - stepDt);
    if (respawnDelay === 0) respawnInCurrentRoom();
    return;
  }
  stepFlight(planeState, sample, layout, run.mode, stepDt);

  const col = resolveWorldInteractions(
    planeState,
    layout,
    run.mode,
    simClockSec,
    run.currentRoomIndex,
    run.ringCombo
  );

  // Fire FM SFX & celebratory particle bursts for every simulation event
  for (const ev of col.events) {
    if (ev.type === 'star') {
      audio.playStarPickup();
      juice.emitBurst(ev.pos, [0xffd54f, 0xfff1a8, 0xffab40], 20, 5.6);
    } else if (ev.type === 'ring') {
      audio.playRingBoost();
      juice.emitBurst(ev.pos, [0x7be0ff, 0xffffff, 0xffe082], 24, 6.4);
    } else if (ev.type === 'rubberband') {
      audio.playRubberBandPickup();
      juice.emitBurst(ev.pos, [0xf4a63b, 0xffd166, 0xffffff], 16, 4.6);
    } else if (ev.type === 'bounce') {
      audio.playBounce(ev.kind);
      juice.emitBurst(
        ev.pos,
        ev.kind === 'drum' ? [0xe05d4f, 0xf2ba49, 0xffffff] : [0xffffff, 0xdff2ff],
        ev.kind === 'drum' ? 26 : 10,
        ev.kind === 'drum' ? 6.8 : 3.4
      );
    } else if (ev.type === 'crash') {
      audio.playCrash();
      juice.emitBurst(ev.pos, [0xfbf7ee, 0xd8d2c5, 0xeb7a34], 22, 4.8);
    } else if (ev.type === 'victory') {
      audio.playVictory();
      juice.emitBurst(ev.pos, [0xffd54f, 0x7be0ff, 0xec5d52, 0x6bd48d, 0xffffff], 55, 8.2);
    }
  }

  const outcome = applySimEvents(run, col.events);
  if (outcome.enteredRoom) {
    // Banner and chime only on first arrival in a room (audit B18).
    hud.showRoomBanner(outcome.enteredRoom.name, outcome.enteredRoom.subtitle);
    audio.playRoomEnter();
    recordProgress(); // unlock the room for room select right away
  }
  if (outcome.needsRespawn) {
    respawnDelay = RESPAWN_DELAY_SEC;
    const left = run.lives === 1 ? 'Last plane!' : `${run.lives} planes left`;
    hud.showRoomBanner(run.lastCrashReason, left);
  }
  if (outcome.won || outcome.gameOver) {
    planeState.invulnTimer = 0; // audit B22: the plane could blink forever on the victory screen
    if (hud.isHintVisible()) hud.hideHintCard();
    endRun();
  }
}

function animate(now: number): void {
  requestAnimationFrame(animate);
  const frameDt = Math.min(MAX_FRAME_SEC, Math.max(0.001, (now - lastNow) / 1000));
  // Visual-only effects keep the old 50 ms clamp so a hitch doesn't make them jump.
  const dt = Math.min(0.05, frameDt);
  lastNow = now;
  elapsedSec += dt;
  input.poll(); // gamepad works on every screen (audit B4)

  // Hazard animation (toaster pops) runs on the sim clock so visuals match collisions.
  if (run.phase === 'title' || run.phase === 'victory') simClockSec += dt;
  house.update(simClockSec, dt);
  airflowFx.update(dt);
  guideRibbon.update(dt);
  collectibles.syncAndAnimate(layout, dt);

  if (run.phase === 'title') {
    // Live sunlit miniature house preview with paper plane gliding gently across Study & Living Room
    const sway = Math.sin(elapsedSec * 0.35);
    planeState.pos.x = 12.5 + sway * 7.5;
    planeState.pos.y = 4.6 + Math.sin(elapsedSec * 1.1) * 0.55;
    planeState.pos.z = Math.cos(elapsedSec * 0.55) * 1.8;
    planeState.yaw = sway >= 0 ? 0.08 : -0.08;
    planeState.pitch = Math.cos(elapsedSec * 1.1) * 0.08;
    planeState.roll = -Math.sin(elapsedSec * 0.55) * 0.25;
    planeState.invulnTimer = 0;
    planeState.inUpdraft = false;
    planeState.alive = true;
    planeActor.syncFromState(planeState, dt);
    juice.update(planeState, layout, dt);
    audio.updateWind(0, false, false);
    cameraRig.update('title', planeState, layout.rooms[0], dt);
  } else if (run.phase === 'playing') {
    const sample = input.sample();
    simAccumulator = Math.min(simAccumulator + frameDt, MAX_FRAME_SEC);
    let steps = 0;
    while (simAccumulator >= SIM_STEP && steps < MAX_SIM_STEPS && run.phase === 'playing') {
      simulateStep(sample, SIM_STEP);
      // Edge-triggered input (boost) is consumed by the first step only.
      sample.boost = false;
      simAccumulator -= SIM_STEP;
      steps++;
    }

    planeActor.syncFromState(planeState, dt);
    juice.update(planeState, layout, dt);
    audio.updateWind(planeState.airspeed, planeState.inUpdraft, true);

    // First-flight hint card: leaves once the player has both steered and pitched (min 4 s),
    // or after HINT_MAX_SEC; then it never shows again.
    if (hud.isHintVisible()) {
      hintTimer += dt;
      if ((input.steeredOnce && input.pitchedOnce && hintTimer > 4) || hintTimer > HINT_MAX_SEC) {
        hud.hideHintCard();
        prefs.seenHints = true;
        persistPrefs();
      }
    }

    const activeRoom = layout.rooms[run.currentRoomIndex] ?? layout.rooms[0];

    cameraRig.update(prefs.cameraMode, planeState, activeRoom, dt);

    hud.updateTelemetry(run, planeState, activeRoom.name, dt);
  } else if (run.phase === 'victory') {
    planeState.pos.x += dt * 3.5;
    planeState.pos.y = 8.4 + Math.sin(elapsedSec * 1.8) * 0.6;
    planeState.yaw = 0;
    planeState.pitch = 0.08;
    planeState.roll = Math.sin(elapsedSec * 1.4) * 0.35;
    planeActor.syncFromState(planeState, dt);
    juice.update(planeState, layout, dt);
    audio.updateWind(9.0, true, true);
    cameraRig.update('victory', planeState, layout.rooms[layout.rooms.length - 1], dt);
  } else {
    audio.updateWind(0, false, false);
  }

  lightingRig.trackFocus(planeState.pos.x + 2.5, planeState.pos.y, 0, camera.position);
  renderStack.render();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderStack.resize(window.innerWidth, window.innerHeight);
  planeActor.setResolution(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(animate);

// Dev-only inspection handle for browser QA (stripped from production builds).
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__paperWings = {
    get plane() {
      return planeState;
    },
    get run() {
      return run;
    },
    layout,
    prefs,
    camera,
    renderer,
    scene,
  };
}
