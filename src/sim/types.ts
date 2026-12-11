export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export type GameMode = 'cozy' | 'classic';
export type LightingPresetId = 'morning' | 'afternoon' | 'sunset';
export type PaperStyleId = 'notebook' | 'crimson' | 'blueprint' | 'gold';
export type CameraMode = 'chase' | 'side' | 'wide';
export type ScreenPhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export interface FlightInput {
  /** -1 = left, +1 = right */
  steer: number;
  /** -1 = pitch nose down (dive), +1 = pitch nose up (climb) */
  pitch: number;
  /** true when boost/launch button is pressed */
  boost: boolean;
}

export interface PlaneState {
  pos: Vec3;
  /** Position before the most recent stepFlight integration (for swept collision tests). */
  prevPos: Vec3;
  vel: Vec3;
  /** Heading in radians. 0 = facing +X (down the house). */
  yaw: number;
  /** Pitch in radians. + = nose up, - = nose down. */
  pitch: number;
  /** Bank angle in radians. + = banked right, - = banked left. */
  roll: number;
  airspeed: number;
  boostTimer: number;
  invulnTimer: number;
  bounceTimer: number;
  inUpdraft: boolean;
  activeAirflowLabel: string | null;
  activeRoomIndex: number;
  alive: boolean;
}

export type AirflowKind = 'updraft' | 'thermal' | 'fan_push' | 'ceiling_down';

export interface AirflowVolume {
  id: string;
  roomIndex: number;
  kind: AirflowKind;
  bounds: AABB;
  /** Acceleration vector applied to plane velocity (m/s^2) */
  force: Vec3;
  /** Visual origin point (e.g. center of brass floor grille) */
  origin: Vec3;
  label: string;
  active: boolean;
}

export type HazardKind = 'ceiling_fan' | 'toaster' | 'candle';

export interface HazardVolume {
  id: string;
  roomIndex: number;
  kind: HazardKind;
  /** Base bounding box (or center for animated toaster toast) */
  bounds: AABB;
  origin: Vec3;
  /** Animation timing */
  period: number;
  phase: number;
  /** Radius for spinning fan blades */
  radius?: number;
}

export type CollectibleKind = 'star' | 'ring' | 'rubberband';

export interface Collectible {
  id: string;
  roomIndex: number;
  kind: CollectibleKind;
  pos: Vec3;
  radius: number;
  collected: boolean;
  /** Optional yaw orientation for Wind Hoops */
  yaw?: number;
}

export interface SolidCollider {
  id: string;
  roomIndex: number;
  bounds: AABB;
  kind: 'furniture' | 'wall' | 'floor' | 'ceiling' | 'bouncy';
  label?: string;
}

export interface DoorwayOpening {
  /** X coordinate of the shared wall between roomIndex and roomIndex+1 */
  x: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface RoomSpec {
  index: number;
  id: string;
  name: string;
  subtitle: string;
  minX: number;
  maxX: number;
  floorY: number;
  ceilingY: number;
  halfDepthZ: number;
  spawnPos: Vec3;
  exitDoorway: DoorwayOpening | null;
  accentHex: string;
}

export interface WorldLayout {
  rooms: RoomSpec[];
  solids: SolidCollider[];
  airflows: AirflowVolume[];
  hazards: HazardVolume[];
  collectibles: Collectible[];
  victoryArch: AABB;
  guideWaypoints: Vec3[];
}

export type SimEvent =
  | { type: 'star'; id: string; roomIndex: number; pos: Vec3; points: number }
  | { type: 'ring'; id: string; pos: Vec3; points: number; combo: number }
  | { type: 'rubberband'; id: string; pos: Vec3 }
  | { type: 'boost'; pos: Vec3 }
  | { type: 'bounce'; pos: Vec3; kind: 'soft' | 'drum' }
  | { type: 'crash'; pos: Vec3; reason: string }
  | { type: 'room_enter'; roomIndex: number; name: string; subtitle: string }
  | { type: 'victory'; pos: Vec3 };
