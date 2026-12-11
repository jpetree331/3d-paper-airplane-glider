import * as THREE from 'three';
import './style.css';
import { createWorldLayout } from './sim/worldData.ts';
import { createPlaneState, stepFlight } from './sim/flight.ts';
import { InputController } from './input.ts';
import { PaperPlaneActor } from './art/paperPlane.ts';

// Sprint 0 minimal playable flight bootstrap (expanded in Sprints 1–4)
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcce7ff);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 220);

const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.position.set(16, 28, 18);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xaad6ff, 0xd8c3a2, 0.9));

const layout = createWorldLayout();
const planeState = createPlaneState(layout.rooms[0].spawnPos, 'cozy', 0);
const planeActor = new PaperPlaneActor('notebook');
scene.add(planeActor.root);
planeActor.getTrails().forEach((t) => scene.add(t));

// Placeholder floor grid for Sprint 0 visual check
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(160, 20),
  new THREE.MeshStandardMaterial({ color: 0xd9b98c, roughness: 0.75 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.set(68, 0, 0);
scene.add(floor);

const input = new InputController({
  onBoost: () => {
    planeState.boostTimer = 0.85;
  },
  onRespawn: () => {
    Object.assign(planeState, createPlaneState(layout.rooms[0].spawnPos, 'cozy', 0));
    planeActor.resetTrails(planeState.pos);
  },
});

const camTarget = new THREE.Vector3();
const camDesired = new THREE.Vector3();
let lastTime = performance.now();

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  stepFlight(planeState, input.sample(), layout, 'cozy', dt);
  planeActor.syncFromState(planeState, dt);

  camDesired.set(
    planeState.pos.x - Math.cos(planeState.yaw) * 6.5,
    planeState.pos.y + 2.2,
    planeState.pos.z + Math.sin(planeState.yaw) * 6.5
  );
  camera.position.lerp(camDesired, Math.min(1, dt * 6));
  camTarget.set(planeState.pos.x + 2.5, planeState.pos.y + 0.3, planeState.pos.z);
  camera.lookAt(camTarget);

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(animate);
