import type {
  GameMode,
  HazardVolume,
  PlaneState,
  RoomSpec,
  SimEvent,
  WorldLayout,
} from './types.ts';
import { clamp, findRoomIndex, FLIGHT_CONFIG, PLANE_RADIUS, pointInAABB } from './flight.ts';

/** Half-thickness of the dividing walls built in houseBuilder (0.52 thick). */
const WALL_HALF_THICKNESS = 0.26;

/**
 * Returns the current animated height [0..1] of a pop-up toaster's toast slices.
 * Toast sits quietly for ~55% of its cycle, then pops high in a clean parabolic arc!
 */
export function getToasterPopFraction(hazard: HazardVolume, elapsedSec: number): number {
  const cycle = ((elapsedSec + hazard.phase) % hazard.period) / hazard.period;
  if (cycle < 0.55) return 0;
  const t = (cycle - 0.55) / 0.45; // 0..1
  return Math.sin(t * Math.PI);
}

function softBouncePlane(
  plane: PlaneState,
  mode: GameMode,
  pushX: number,
  pushY: number,
  pushZ: number,
  isDrum = false
): void {
  const cruise = FLIGHT_CONFIG[mode].cruiseSpeed;
  if (isDrum) {
    plane.vel.y = 4.4;
    plane.pitch = 0.34;
    plane.airspeed = Math.max(plane.airspeed, cruise * 1.15);
    plane.bounceTimer = 0.55;
    plane.invulnTimer = Math.max(plane.invulnTimer, 0.45);
    return;
  }

  plane.pos.x += pushX * 0.3;
  plane.pos.y += pushY * 0.3;
  plane.pos.z += pushZ * 0.3;

  if (pushY > 0.2) {
    plane.vel.y = Math.max(2.2, Math.abs(plane.vel.y) * 0.65);
    plane.pitch = 0.22;
  } else if (pushY < -0.2) {
    plane.vel.y = -Math.max(1.2, Math.abs(plane.vel.y) * 0.5);
    plane.pitch = -0.15;
  }

  if (Math.abs(pushZ) > 0.2) {
    plane.vel.z = Math.sign(pushZ) * 2.0;
    plane.yaw = clamp(plane.yaw * 0.4, -0.5, 0.5);
  }
  if (Math.abs(pushX) > 0.2) {
    // Respect the push direction (Sprint 4 always pushed toward +X).
    plane.vel.x = Math.sign(pushX) * Math.max(2.0, Math.abs(plane.vel.x) * 0.7);
    // Turn the nose away from the wall so the plane doesn't fly straight back into it.
    const facingWall = Math.cos(plane.yaw) * pushX < 0;
    if (facingWall) plane.yaw = Math.atan2(Math.sin(plane.yaw), -Math.cos(plane.yaw));
  }

  plane.bounceTimer = 0.45;
  plane.invulnTimer = Math.max(plane.invulnTimer, 0.75);
}

function isInsideDoorway(y: number, z: number, room: RoomSpec): boolean {
  const door = room.exitDoorway;
  if (!door) return false;
  return (
    y >= door.minY + PLANE_RADIUS &&
    y <= door.maxY - PLANE_RADIUS &&
    z >= door.minZ + PLANE_RADIUS &&
    z <= door.maxZ - PLANE_RADIUS
  );
}

/** True if the arch opening (victory exit) contains this y/z. */
function isInsideVictoryArchYZ(y: number, z: number, layout: WorldLayout): boolean {
  const a = layout.victoryArch;
  return y >= a.minY && y <= a.maxY && z >= a.minZ && z <= a.maxZ;
}

export interface CollisionStepResult {
  events: SimEvent[];
  roomChangedTo: number | null;
}

/**
 * Resolves room bounds, dividing walls with open arch doorways, furniture collisions,
 * animated hazards (ceiling fans, pop-up toasters, candles), collectibles, and victory arch.
 * Pure headless simulation function.
 */
export function resolveWorldInteractions(
  plane: PlaneState,
  layout: WorldLayout,
  mode: GameMode,
  elapsedSec: number,
  prevRoomIndex: number,
  ringCombo: number
): CollisionStepResult {
  const events: SimEvent[] = [];
  if (!plane.alive) {
    return { events, roomChangedTo: null };
  }

  const roomIdx = findRoomIndex(plane.pos.x, layout.rooms);
  const room = layout.rooms[roomIdx];
  // One bounce event per contact: while a bounce is still settling (bounceTimer), keep
  // resolving the overlap but don't re-fire the sound and particles every step (audit B12).
  const canEmitBounce = plane.bounceTimer <= 0.05;
  const emitBounce = (kind: 'soft' | 'drum'): void => {
    if (canEmitBounce || kind === 'drum') events.push({ type: 'bounce', pos: { ...plane.pos }, kind });
  };

  // 1. Check Victory Balcony Arch first!
  if (pointInAABB(plane.pos, layout.victoryArch, 0.35)) {
    events.push({ type: 'victory', pos: { ...plane.pos } });
    return { events, roomChangedTo: null };
  }

  // 2. Room boundary checks (back wall, open front diorama plane, left wall, floor, ceiling)
  const minZ = -room.halfDepthZ + PLANE_RADIUS + 0.25;
  const maxZ = room.halfDepthZ - PLANE_RADIUS - 0.25;
  // Back/front walls: glance off by mirroring the heading across the wall (Sprint 4 clamped
  // yaw into a fixed range, which snapped a plane mid-turn around by up to ~120 degrees).
  if (plane.pos.z < minZ || plane.pos.z > maxZ) {
    const hitBack = plane.pos.z < minZ;
    plane.pos.z = hitBack ? minZ : maxZ;
    plane.vel.z = (hitBack ? 1 : -1) * Math.abs(plane.vel.z) * 0.55;
    const headingZ = -Math.sin(plane.yaw); // +Z component of the nose direction
    if ((hitBack && headingZ < 0) || (!hitBack && headingZ > 0)) {
      plane.yaw = -plane.yaw;
    }
    plane.roll *= 0.5;
  }

  // Leftmost west wall of the house: turn the plane around instead of flinging it.
  const westLimit = layout.rooms[0].minX + PLANE_RADIUS + 0.35;
  if (plane.pos.x < westLimit) {
    plane.pos.x = westLimit;
    plane.vel.x = Math.abs(plane.vel.x) * 0.6 + 0.8;
    if (Math.cos(plane.yaw) < 0) plane.yaw = Math.atan2(Math.sin(plane.yaw), -Math.cos(plane.yaw));
  }

  // East wall of the conservatory. The only way out is the golden arch (checked above).
  const lastRoom = layout.rooms[layout.rooms.length - 1];
  const eastLimit = lastRoom.maxX - PLANE_RADIUS;
  if (plane.pos.x > eastLimit && !isInsideVictoryArchYZ(plane.pos.y, plane.pos.z, layout)) {
    plane.pos.x = eastLimit - 0.05;
    if (mode === 'cozy' || plane.invulnTimer > 0) {
      softBouncePlane(plane, mode, -1, 0, 0, false);
      emitBounce('soft');
    } else {
      plane.alive = false;
      events.push({ type: 'crash', pos: { ...plane.pos }, reason: 'Bumped the conservatory glass' });
      return { events, roomChangedTo: null };
    }
  }

  // Ceiling check (always gentle downward deflection so players don't get stuck)
  const ceilingLimit = room.ceilingY - PLANE_RADIUS - 0.1;
  if (plane.pos.y > ceilingLimit) {
    plane.pos.y = ceilingLimit;
    plane.vel.y = Math.min(-0.5, plane.vel.y);
    plane.pitch = Math.min(-0.08, plane.pitch);
  }

  // Floor collision
  const floorLimit = room.floorY + PLANE_RADIUS * 0.8;
  if (plane.pos.y < floorLimit) {
    plane.pos.y = floorLimit;
    if (mode === 'cozy' || plane.invulnTimer > 0) {
      softBouncePlane(plane, mode, 0, 1, 0, false);
      emitBounce('soft');
    } else {
      plane.alive = false;
      events.push({ type: 'crash', pos: { ...plane.pos }, reason: 'Landed on the floor' });
      return { events, roomChangedTo: null };
    }
  }

  // 3. Dividing walls between rooms (passable through open arched doorways!)
  // Swept test: catches a fast plane that jumped clean across the wall in one step.
  for (let i = 0; i < layout.rooms.length - 1; i++) {
    const r = layout.rooms[i];
    const door = r.exitDoorway;
    if (!door) continue;
    const reach = WALL_HALF_THICKNESS + PLANE_RADIUS;
    const prevSide = plane.prevPos.x - door.x;
    const curSide = plane.pos.x - door.x;
    const crossed = (prevSide < 0 && curSide >= 0) || (prevSide > 0 && curSide <= 0);
    if (!crossed && Math.abs(curSide) >= reach) continue;
    // Judge the doorway where the path actually crossed the wall plane, not where it ended.
    let checkY = plane.pos.y;
    let checkZ = plane.pos.z;
    if (crossed && prevSide !== curSide) {
      const t = prevSide / (prevSide - curSide);
      checkY = plane.prevPos.y + (plane.pos.y - plane.prevPos.y) * t;
      checkZ = plane.prevPos.z + (plane.pos.z - plane.prevPos.z) * t;
    }
    if (isInsideDoorway(checkY, checkZ, r)) continue;

    // Which side did we come from? Use the previous position so tunneling can't flip it.
    const pushDir = prevSide !== 0 ? Math.sign(prevSide) : Math.sign(curSide) || -1;
    if (mode === 'cozy' || plane.invulnTimer > 0) {
      // Gently nudge toward the open doorway center in Cozy mode!
      const doorCenterY = (door.minY + door.maxY) * 0.5;
      const doorCenterZ = (door.minZ + door.maxZ) * 0.5;
      plane.pos.x = door.x + pushDir * (reach + 0.05);
      plane.pos.y += clamp(doorCenterY - plane.pos.y, -0.4, 0.4);
      plane.pos.z += clamp(doorCenterZ - plane.pos.z, -0.4, 0.4);
      plane.vel.y = Math.max(plane.vel.y, 0.8);
      plane.bounceTimer = 0.35;
      emitBounce('soft');
    } else {
      plane.alive = false;
      events.push({ type: 'crash', pos: { ...plane.pos }, reason: 'Clipped the doorway frame' });
      return { events, roomChangedTo: null };
    }
  }

  // 4. Furniture & bouncy toy solids in nearby rooms
  for (let i = 0; i < layout.solids.length; i++) {
    const solid = layout.solids[i];
    if (Math.abs(solid.roomIndex - roomIdx) > 1) continue;
    if (!pointInAABB(plane.pos, solid.bounds, PLANE_RADIUS)) continue;

    // Bouncy Toy Drum launches upward in BOTH Cozy & Classic modes!
    if (solid.kind === 'bouncy') {
      plane.pos.y = solid.bounds.maxY + PLANE_RADIUS + 0.1;
      softBouncePlane(plane, mode, 0, 1, 0, true);
      emitBounce('drum');
      continue;
    }

    if (mode === 'cozy' || plane.invulnTimer > 0) {
      // Push out along the shallowest axis, so side hits deflect sideways or backward instead
      // of letting the plane slide through the furniture body (audit B13).
      const b = solid.bounds;
      const r = PLANE_RADIUS;
      const outUp = b.maxY + r - plane.pos.y;
      const outNegX = plane.pos.x - (b.minX - r);
      const outPosX = b.maxX + r - plane.pos.x;
      const outNegZ = plane.pos.z - (b.minZ - r);
      const outPosZ = b.maxZ + r - plane.pos.z;
      // Raised solids (tabletops, racks) can be hit from below: allow pushing down too, or a
      // plane under the tabletop gets teleported up through it (Sprint 6 verifier).
      const outDown = b.minY > room.floorY + 0.01 ? plane.pos.y - (b.minY - r) : Infinity;
      const best = Math.min(outUp, outDown, outNegX, outPosX, outNegZ, outPosZ);
      if (best === outDown) {
        plane.pos.y = b.minY - r - 0.05;
        softBouncePlane(plane, mode, 0, -1, 0, false);
      } else if (best === outUp) {
        plane.pos.y = b.maxY + r + 0.08;
        softBouncePlane(plane, mode, 0, 1, 0, false);
      } else if (best === outNegX || best === outPosX) {
        const dir = best === outNegX ? -1 : 1;
        plane.pos.x = dir < 0 ? b.minX - r - 0.05 : b.maxX + r + 0.05;
        softBouncePlane(plane, mode, dir, 0.3, 0, false);
      } else {
        const dir = best === outNegZ ? -1 : 1;
        plane.pos.z = dir < 0 ? b.minZ - r - 0.05 : b.maxZ + r + 0.05;
        softBouncePlane(plane, mode, 0, 0.3, dir, false);
      }
      emitBounce('soft');
    } else {
      plane.alive = false;
      events.push({
        type: 'crash',
        pos: { ...plane.pos },
        reason: `Bumped into ${solid.label ?? 'furniture'}`,
      });
      return { events, roomChangedTo: null };
    }
  }

  // 5. Animated Hazards (Ceiling Fans, Pop-Up Toaster, Candle Flame)
  for (let i = 0; i < layout.hazards.length; i++) {
    const hz = layout.hazards[i];
    if (hz.roomIndex !== roomIdx) continue;

    let hit = false;
    let reason = 'Hit a hazard';

    if (hz.kind === 'toaster') {
      const pop = getToasterPopFraction(hz, elapsedSec);
      if (pop > 0.15) {
        const toastY = hz.origin.y + 0.35 + pop * 3.1;
        const dx = Math.abs(plane.pos.x - hz.origin.x);
        const dy = Math.abs(plane.pos.y - toastY);
        const dz = Math.abs(plane.pos.z - hz.origin.z);
        if (dx < 0.45 + PLANE_RADIUS && dy < 0.4 + PLANE_RADIUS && dz < 0.6 + PLANE_RADIUS) {
          hit = true;
          reason = 'Bonked by flying toast!';
        }
      }
    } else if (hz.kind === 'ceiling_fan') {
      const dx = plane.pos.x - hz.origin.x;
      const dz = plane.pos.z - hz.origin.z;
      const horizDist = Math.hypot(dx, dz);
      const dy = Math.abs(plane.pos.y - hz.origin.y);
      if (horizDist < (hz.radius ?? 2.3) && dy < 0.3 + PLANE_RADIUS) {
        hit = true;
        reason = 'Clipped the spinning ceiling fan!';
      }
    } else if (hz.kind === 'candle') {
      if (pointInAABB(plane.pos, hz.bounds, PLANE_RADIUS)) {
        hit = true;
        reason = 'Singed by the lantern candle!';
      }
    }

    if (hit) {
      if (mode === 'cozy' || plane.invulnTimer > 0) {
        const pushY = hz.kind === 'ceiling_fan' ? -1 : 1;
        softBouncePlane(plane, mode, 0, pushY, plane.pos.z >= hz.origin.z ? 0.6 : -0.6, false);
        emitBounce('soft');
      } else {
        plane.alive = false;
        events.push({ type: 'crash', pos: { ...plane.pos }, reason });
        return { events, roomChangedTo: null };
      }
    }
  }

  // 6. Collectibles (Origami Stars, Wind Hoops, Rubber-Band Boosters)
  let currentCombo = ringCombo;
  for (let i = 0; i < layout.collectibles.length; i++) {
    const item = layout.collectibles[i];
    if (item.collected) continue;
    if (Math.abs(item.roomIndex - roomIdx) > 1) continue;

    let hit = false;
    if (item.kind === 'ring') {
      // Wind Hoops must be flown THROUGH: the plane's path must cross the hoop's plane
      // inside its opening. Hoop normal is +X rotated by item.yaw.
      const nx = Math.cos(item.yaw ?? 0);
      const nz = -Math.sin(item.yaw ?? 0);
      const prevD = (plane.prevPos.x - item.pos.x) * nx + (plane.prevPos.z - item.pos.z) * nz;
      const curD = (plane.pos.x - item.pos.x) * nx + (plane.pos.z - item.pos.z) * nz;
      if ((prevD < 0 && curD >= 0) || (prevD > 0 && curD <= 0)) {
        const t = prevD / (prevD - curD);
        const cx = plane.prevPos.x + (plane.pos.x - plane.prevPos.x) * t - item.pos.x;
        const cy = plane.prevPos.y + (plane.pos.y - plane.prevPos.y) * t - item.pos.y;
        const cz = plane.prevPos.z + (plane.pos.z - plane.prevPos.z) * t - item.pos.z;
        hit = cx * cx + cy * cy + cz * cz <= item.radius * item.radius;
      }
    } else {
      const dx = plane.pos.x - item.pos.x;
      const dy = plane.pos.y - item.pos.y;
      const dz = plane.pos.z - item.pos.z;
      const pickR = item.radius + PLANE_RADIUS;
      hit = dx * dx + dy * dy + dz * dz <= pickR * pickR;
    }

    if (hit) {
      item.collected = true;
      if (item.kind === 'star') {
        events.push({ type: 'star', id: item.id, roomIndex: item.roomIndex, pos: { ...item.pos }, points: 100 });
      } else if (item.kind === 'ring') {
        currentCombo += 1;
        plane.boostTimer = Math.max(plane.boostTimer, 0.65);
        events.push({
          type: 'ring',
          id: item.id,
          pos: { ...item.pos },
          points: 150 * currentCombo,
          combo: currentCombo,
        });
      } else if (item.kind === 'rubberband') {
        events.push({ type: 'rubberband', id: item.id, pos: { ...item.pos } });
      }
    }
  }

  // 7. Room transition event
  let roomChangedTo: number | null = null;
  if (roomIdx !== prevRoomIndex) {
    roomChangedTo = roomIdx;
    events.push({
      type: 'room_enter',
      roomIndex: roomIdx,
      name: room.name,
      subtitle: room.subtitle,
    });
  }

  return { events, roomChangedTo };
}
