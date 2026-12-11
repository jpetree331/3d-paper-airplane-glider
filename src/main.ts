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
  savePreferences,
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
import { GameHud } from './ui/hud.ts';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false, // MSAA 4x runs on the HalfFloat EffectComposer render target
  powerPreference: 'high-performance',
});

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.12, 320);

const prefs = loadPreferences(typeof window !== 'undefined' ? window.localStorage : null);
const layout = createWorldLayout();
let run = createRunState(layout, prefs.mode, prefs.bestScore);
let planeState = createPlaneState(layout.rooms[0].spawnPos, prefs.mode, 0);

// Art-pipeline render stack & central lighting rig
const renderStack = new ArtPipelineRenderStack(renderer, scene, camera);
const lightingRig = new LightingRig(renderer, scene);

// World diorama, procedural PBR textures, airflow FX, collectibles, guide ribbon, juice, audio
const materials = createProceduralMaterials();
const house = new SunlitHouseDiorama(layout, materials, lightingRig);
scene.add(house.group);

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

const persistPrefs = (): void => {
  prefs.bestScore = Math.max(prefs.bestScore, run.bestScore);
  savePreferences(prefs, window.localStorage);
};

const resetCollectibles = (): void => {
  for (const item of layout.collectibles) {
    item.collected = false;
  }
};

const startNewRun = (): void => {
  audio.unlock();
  resetCollectibles();
  run = createRunState(layout, prefs.mode, prefs.bestScore);
  run.phase = 'playing';
  planeState = createPlaneState(layout.rooms[0].spawnPos, prefs.mode, 0);
  planeActor.resetTrails(planeState.pos);
  syncGuideVisibility();
  hud.renderScreen(run, prefs, renderStack.getToggles());
  hud.showRoomBanner(layout.rooms[0].name, layout.rooms[0].subtitle);
  audio.playRoomEnter();
};

const respawnInCurrentRoom = (): void => {
  const room = layout.rooms[run.currentRoomIndex] ?? layout.rooms[0];
  planeState = createPlaneState(room.spawnPos, run.mode, room.index);
  planeState.invulnTimer = 1.6;
  planeActor.resetTrails(planeState.pos);
};

const triggerBoost = (): void => {
  audio.unlock();
  if (run.phase !== 'playing' || !planeState.alive) return;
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
  if (run.phase === 'playing') {
    hud.renderScreen(run, prefs, renderStack.getToggles());
  }
};

const selectLighting = (presetId: LightingPresetId): void => {
  prefs.lighting = presetId;
  lightingRig.applyPreset(presetId, renderer, scene);
  persistPrefs();
  hud.renderScreen(run, prefs, renderStack.getToggles());
};

const selectPaperStyle = (style: PaperStyleId): void => {
  prefs.paperStyle = style;
  planeActor.setStyle(style);
  persistPrefs();
  hud.renderScreen(run, prefs, renderStack.getToggles());
};

const toggleMute = (): void => {
  audio.unlock();
  prefs.muted = !prefs.muted;
  audio.setMuted(prefs.muted);
  persistPrefs();
  hud.renderScreen(run, prefs, renderStack.getToggles());
};

const hud = new GameHud(hudRoot, {
  onStartRun: startNewRun,
  onResume: () => {
    run.phase = 'playing';
    hud.renderScreen(run, prefs, renderStack.getToggles());
  },
  onReturnTitle: () => {
    run.phase = 'title';
    hud.renderScreen(run, prefs, renderStack.getToggles());
  },
  onSelectMode: (mode) => {
    prefs.mode = mode;
    syncGuideVisibility();
    persistPrefs();
    hud.renderScreen(run, prefs, renderStack.getToggles());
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
    onRespawn: () => {
      if (run.phase === 'playing') respawnInCurrentRoom();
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
      if (run.phase === 'playing') {
        hud.togglePipelinePanel(run, prefs, renderStack.getToggles());
      }
    },
    onTogglePause: () => {
      if (run.phase === 'playing') {
        run.phase = 'paused';
        hud.renderScreen(run, prefs, renderStack.getToggles());
      } else if (run.phase === 'paused') {
        run.phase = 'playing';
        hud.renderScreen(run, prefs, renderStack.getToggles());
      }
    },
  },
  canvas
);

hud.renderScreen(run, prefs, renderStack.getToggles());

// Scratch vectors for zero-allocation render loop
const camDesired = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const camCurrentLook = new THREE.Vector3(10, 4, 0);
camera.position.set(4, 5.2, 13.5);

let elapsedSec = 0;
let lastNow = performance.now();

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  elapsedSec += dt;

  house.update(elapsedSec, dt);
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

    camDesired.set(planeState.pos.x - 4.5, 5.4, 13.8);
    camTarget.set(planeState.pos.x + 2.0, 3.6, -1.0);
  } else if (run.phase === 'playing') {
    run.elapsedRunSec += dt;
    const sample = input.sample();
    stepFlight(planeState, sample, layout, run.mode, dt);

    const col = resolveWorldInteractions(
      planeState,
      layout,
      run.mode,
      elapsedSec,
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
      } else if (ev.type === 'room_enter') {
        audio.playRoomEnter();
      } else if (ev.type === 'victory') {
        audio.playVictory();
        juice.emitBurst(ev.pos, [0xffd54f, 0x7be0ff, 0xec5d52, 0x6bd48d, 0xffffff], 55, 8.2);
      }
    }

    const outcome = applySimEvents(run, col.events);
    if (outcome.enteredRoom) {
      hud.showRoomBanner(outcome.enteredRoom.name, outcome.enteredRoom.subtitle);
    }
    if (outcome.needsRespawn) {
      respawnInCurrentRoom();
    }
    if (outcome.won || outcome.gameOver) {
      persistPrefs();
      hud.renderScreen(run, prefs, renderStack.getToggles());
    }

    planeActor.syncFromState(planeState, dt);
    juice.update(planeState, layout, dt);
    audio.updateWind(planeState.airspeed, planeState.inUpdraft, true);

    const activeRoom = layout.rooms[run.currentRoomIndex] ?? layout.rooms[0];

    if (prefs.cameraMode === 'chase') {
      const backDist = 6.2;
      camDesired.set(
        planeState.pos.x - Math.cos(planeState.yaw) * backDist,
        Math.min(activeRoom.ceilingY - 1.45, planeState.pos.y + 1.65 - planeState.pitch * 1.4),
        planeState.pos.z + Math.sin(planeState.yaw) * backDist + 0.5
      );
      camDesired.z = Math.max(-5.2, Math.min(11.5, camDesired.z));
      camTarget.set(
        planeState.pos.x + Math.cos(planeState.yaw) * 4.5,
        planeState.pos.y + 0.2,
        planeState.pos.z - Math.sin(planeState.yaw) * 3.5
      );
    } else if (prefs.cameraMode === 'side') {
      camDesired.set(planeState.pos.x + 2.2, Math.max(3.8, planeState.pos.y + 0.7), 15.8);
      camTarget.set(planeState.pos.x + 2.8, Math.max(3.2, planeState.pos.y + 0.2), -0.8);
    } else {
      camDesired.set(planeState.pos.x - 5.2, planeState.pos.y + 3.4, 13.6);
      camTarget.set(planeState.pos.x + 4.5, planeState.pos.y - 0.1, -0.5);
    }

    hud.updateTelemetry(run, planeState, activeRoom.name, dt);
  } else if (run.phase === 'victory') {
    planeState.pos.x += dt * 7.0;
    planeState.pos.y = 8.4 + Math.sin(elapsedSec * 1.8) * 0.6;
    planeState.yaw = 0;
    planeState.pitch = 0.08;
    planeState.roll = Math.sin(elapsedSec * 1.4) * 0.35;
    planeActor.syncFromState(planeState, dt);
    juice.update(planeState, layout, dt);
    audio.updateWind(9.0, true, true);

    camDesired.set(Math.min(planeState.pos.x - 5.5, 148), 9.2, 11.5);
    camTarget.set(planeState.pos.x + 2, 8.2, 0);
  } else {
    audio.updateWind(0, false, false);
  }

  const camLerp = Math.min(1, dt * 6.5);
  camera.position.lerp(camDesired, camLerp);
  camCurrentLook.lerp(camTarget, Math.min(1, dt * 8.0));
  camera.lookAt(camCurrentLook);

  lightingRig.trackFocus(planeState.pos.x + 2.5, planeState.pos.y, 0, camera.position);
  renderStack.render();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderStack.resize(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(animate);
