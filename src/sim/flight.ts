import type {
  AirflowVolume,
  AABB,
  FlightInput,
  GameMode,
  PlaneState,
  RoomSpec,
  Vec3,
  WorldLayout,
} from './types.ts';

export interface FlightConfig {
  cruiseSpeed: number;
  minSpeed: number;
  maxSpeed: number;
  boostSpeed: number;
  baseSinkRate: number;
  pitchRate: number;
  maxPitchUp: number;
  maxPitchDown: number;
  maxRoll: number;
  rollRate: number;
  turnRatePerRad: number;
  autoLevelRate: number;
  /** Gentle forward-axis homing assist so young players stay pointed down the house */
  gentleHeadingAssist: number;
  airflowMultiplier: number;
}

/**
 * Flight tuning. Units are world units (the house is ~26 u per room, ceilings ~8.6 u).
 * The plane is drawn at PLANE_VISUAL_SCALE (span ~0.86 u), so rooms are ~10 spans tall and
 * ~15 spans deep, close to a real paper plane in a real room.
 * Derivation: docs/research/2026-12-10-scale-speed-and-camera.md
 *  - cruise 3.4 / 4.0 u/s  -> ~7-8 s to cross a room at cruise
 *  - full-bank turn radius = cruise / (maxRoll * turnRatePerRad) -> ~1.9 / ~2.0 u
 *  - glide ratio = cruise / baseSinkRate -> ~8:1 / ~6.5:1 (vents matter)
 */
export const FLIGHT_CONFIG: Record<GameMode, FlightConfig> = {
  cozy: {
    cruiseSpeed: 3.4,
    minSpeed: 2.0,
    maxSpeed: 6.0,
    boostSpeed: 7.0,
    baseSinkRate: 0.42,
    pitchRate: 1.4,
    maxPitchUp: 0.5,
    maxPitchDown: -0.5,
    maxRoll: 0.7,
    rollRate: 4.0,
    turnRatePerRad: 2.6,
    autoLevelRate: 2.0,
    gentleHeadingAssist: 0.18,
    airflowMultiplier: 0.62,
  },
  classic: {
    cruiseSpeed: 4.0,
    minSpeed: 2.2,
    maxSpeed: 7.0,
    boostSpeed: 8.0,
    baseSinkRate: 0.62,
    pitchRate: 1.7,
    maxPitchUp: 0.56,
    maxPitchDown: -0.6,
    maxRoll: 0.85,
    rollRate: 4.8,
    turnRatePerRad: 2.3,
    autoLevelRate: 0.75,
    gentleHeadingAssist: 0.0,
    airflowMultiplier: 0.55,
  },
};

/** Visual scale applied to the paper plane model (art) — physics radius matches it. */
export const PLANE_VISUAL_SCALE = 0.6;
/** Collision radius of the plane, in world units (0.42 at the old 1.0 visual scale). */
export const PLANE_RADIUS = 0.26;
/** Pseudo-gravity used for the pitch <-> airspeed energy exchange (u/s^2). */
const PITCH_ENERGY_ACCEL = 4.0;
/** Vertical speed limits (u/s). */
const MAX_SINK_SPEED = 4.5;
const MAX_CLIMB_SPEED = 4.2;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function pointInAABB(p: Vec3, box: AABB, margin = 0): boolean {
  return (
    p.x >= box.minX - margin &&
    p.x <= box.maxX + margin &&
    p.y >= box.minY - margin &&
    p.y <= box.maxY + margin &&
    p.z >= box.minZ - margin &&
    p.z <= box.maxZ + margin
  );
}

export function findRoomIndex(x: number, rooms: RoomSpec[]): number {
  for (let i = 0; i < rooms.length; i++) {
    if (x >= rooms[i].minX && x < rooms[i].maxX) {
      return i;
    }
  }
  return x < rooms[0].minX ? 0 : rooms.length - 1;
}

export function createPlaneState(spawnPos: Vec3, mode: GameMode, roomIndex = 0): PlaneState {
  const cfg = FLIGHT_CONFIG[mode];
  return {
    pos: { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
    prevPos: { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
    vel: { x: cfg.cruiseSpeed, y: 0.2, z: 0 },
    yaw: 0,
    pitch: 0.04,
    roll: 0,
    airspeed: cfg.cruiseSpeed,
    boostTimer: 0,
    invulnTimer: 1.2,
    bounceTimer: 0,
    inUpdraft: false,
    activeAirflowLabel: null,
    activeRoomIndex: roomIndex,
    alive: true,
  };
}

export interface AirflowSample {
  force: Vec3;
  inUpdraft: boolean;
  label: string | null;
}

/**
 * Computes combined airflow acceleration at a world point without mutating volumes.
 */
export function sampleAirflowAt(pos: Vec3, airflows: AirflowVolume[]): AirflowSample {
  let fx = 0;
  let fy = 0;
  let fz = 0;
  let inUpdraft = false;
  let label: string | null = null;

  for (let i = 0; i < airflows.length; i++) {
    const vol = airflows[i];
    if (!vol.active) continue;
    if (!pointInAABB(pos, vol.bounds, 0.25)) continue;

    // Smooth vertical taper near top of updraft column so plane crests gracefully
    let weight = 1.0;
    if (vol.kind === 'updraft' || vol.kind === 'thermal') {
      const span = Math.max(0.5, vol.bounds.maxY - vol.bounds.minY);
      const frac = clamp((pos.y - vol.bounds.minY) / span, 0, 1);
      weight = frac > 0.78 ? clamp(1 - (frac - 0.78) / 0.22, 0.15, 1) : 1.0;
      inUpdraft = true;
    }
    fx += vol.force.x * weight;
    fy += vol.force.y * weight;
    fz += vol.force.z * weight;
    if (!label || vol.kind === 'thermal' || vol.kind === 'updraft') {
      label = vol.label;
    }
  }

  return { force: { x: fx, y: fy, z: fz }, inUpdraft, label };
}

/**
 * Advances the paper airplane aerodynamics simulation by dt seconds.
 * Pure headless function — zero DOM / Three.js dependencies.
 */
export function stepFlight(
  plane: PlaneState,
  input: FlightInput,
  layout: WorldLayout,
  mode: GameMode,
  rawDt: number
): void {
  if (!plane.alive) return;

  const dt = clamp(rawDt, 0, 0.05);
  if (dt <= 0) return;

  const cfg = FLIGHT_CONFIG[mode];
  const steerIn = clamp(input.steer, -1, 1);
  const pitchIn = clamp(input.pitch, -1, 1);

  // Timers
  if (plane.invulnTimer > 0) plane.invulnTimer = Math.max(0, plane.invulnTimer - dt);
  if (plane.bounceTimer > 0) plane.bounceTimer = Math.max(0, plane.bounceTimer - dt);
  if (plane.boostTimer > 0) plane.boostTimer = Math.max(0, plane.boostTimer - dt);

  // 1. Banking roll & inertial turn (yaw = 0 faces +X; turning right increases +Z, which is -yaw in right-handed Y-up)
  const targetRoll = steerIn * cfg.maxRoll;
  const rollBlend = clamp(cfg.rollRate * dt, 0, 1);
  plane.roll += (targetRoll - plane.roll) * rollBlend;

  // Banking drives heading smoothly
  plane.yaw -= plane.roll * cfg.turnRatePerRad * dt;

  // Optional gentle forward assist in Cozy mode when player isn't actively turning
  if (cfg.gentleHeadingAssist > 0 && Math.abs(steerIn) < 0.05) {
    // Normalize yaw to [-pi, pi]
    const wrappedYaw = Math.atan2(Math.sin(plane.yaw), Math.cos(plane.yaw));
    if (Math.abs(wrappedYaw) < 1.15) {
      plane.yaw = wrappedYaw * Math.max(0, 1 - cfg.gentleHeadingAssist * dt);
    }
  }

  // Keep yaw bounded to [-pi, pi]
  plane.yaw = Math.atan2(Math.sin(plane.yaw), Math.cos(plane.yaw));

  // 2. Pitch control & auto-leveling
  if (Math.abs(pitchIn) > 0.05) {
    plane.pitch += pitchIn * cfg.pitchRate * dt;
  } else {
    // Gently relax toward neutral glide trim (-0.03 rad)
    const trimPitch = -0.025;
    plane.pitch += (trimPitch - plane.pitch) * clamp(cfg.autoLevelRate * dt, 0, 1);
  }
  plane.pitch = clamp(plane.pitch, cfg.maxPitchDown, cfg.maxPitchUp);

  // 3. Energy-conserving airspeed exchange: diving accelerates, climbing decelerates
  const sinPitch = Math.sin(plane.pitch);
  const pitchAccel = -sinPitch * PITCH_ENERGY_ACCEL;
  const cruisePull = (cfg.cruiseSpeed - plane.airspeed) * 0.65;
  const boostPull = plane.boostTimer > 0 ? (cfg.boostSpeed - plane.airspeed) * 4.5 : 0;

  plane.airspeed = clamp(
    plane.airspeed + (pitchAccel + cruisePull + boostPull) * dt,
    cfg.minSpeed,
    plane.boostTimer > 0 ? cfg.boostSpeed : cfg.maxSpeed
  );

  // Gentle stall guard: if climbing too steeply at low airspeed, nose dips softly
  if (plane.airspeed < cfg.minSpeed + 0.4 && plane.pitch > 0.22) {
    plane.pitch -= 0.9 * dt;
  }

  // 4. Sample ambient airflow volumes (vents, fireplace thermal, kettle steam, desk fans)
  const air = sampleAirflowAt(plane.pos, layout.airflows);
  plane.inUpdraft = air.inUpdraft;
  plane.activeAirflowLabel = air.label;

  // 5. Compute desired glide velocity vector from heading, pitch, airspeed, and sink rate
  const cosPitch = Math.cos(plane.pitch);
  const fwdX = Math.cos(plane.yaw) * cosPitch;
  const fwdY = Math.sin(plane.pitch);
  const fwdZ = -Math.sin(plane.yaw) * cosPitch;

  // Lift efficiency scales smoothly with airspeed ratio
  const speedRatio = clamp(plane.airspeed / cfg.cruiseSpeed, 0.65, 1.45);
  const effectiveSink = cfg.baseSinkRate / speedRatio;
  const boostLift = plane.boostTimer > 0 ? 0.7 : 0;

  const targetVx = fwdX * plane.airspeed + air.force.x * cfg.airflowMultiplier * 0.25;
  const targetVy = fwdY * plane.airspeed - effectiveSink + boostLift;
  const targetVz = fwdZ * plane.airspeed + air.force.z * cfg.airflowMultiplier * 0.25;

  // Blend horizontal velocity crisply; let vertical velocity respond smoothly to updraft accelerations
  const horizBlend = clamp(7.5 * dt, 0, 1);
  plane.vel.x += (targetVx - plane.vel.x) * horizBlend;
  plane.vel.z += (targetVz - plane.vel.z) * horizBlend;

  const vertBlend = clamp(3.6 * dt, 0, 1);
  plane.vel.y += (targetVy - plane.vel.y) * vertBlend;
  plane.vel.y += air.force.y * cfg.airflowMultiplier * dt;
  plane.vel.y = clamp(plane.vel.y, -MAX_SINK_SPEED, MAX_CLIMB_SPEED);

  // 6. Integrate position (remember where we were, for swept wall / hoop tests)
  plane.prevPos.x = plane.pos.x;
  plane.prevPos.y = plane.pos.y;
  plane.prevPos.z = plane.pos.z;
  plane.pos.x += plane.vel.x * dt;
  plane.pos.y += plane.vel.y * dt;
  plane.pos.z += plane.vel.z * dt;

  // Final NaN / Infinity safety invariant
  if (
    !Number.isFinite(plane.pos.x) ||
    !Number.isFinite(plane.pos.y) ||
    !Number.isFinite(plane.pos.z)
  ) {
    const fallback = layout.rooms[plane.activeRoomIndex]?.spawnPos ?? layout.rooms[0].spawnPos;
    plane.pos.x = fallback.x;
    plane.pos.y = fallback.y;
    plane.pos.z = fallback.z;
    plane.prevPos.x = fallback.x;
    plane.prevPos.y = fallback.y;
    plane.prevPos.z = fallback.z;
    plane.vel.x = cfg.cruiseSpeed;
    plane.vel.y = 0;
    plane.vel.z = 0;
    plane.yaw = 0;
    plane.pitch = 0;
    plane.roll = 0;
    plane.airspeed = cfg.cruiseSpeed;
  }

  plane.activeRoomIndex = findRoomIndex(plane.pos.x, layout.rooms);
}
