import type {
  GameMode,
  HazardVolume,
  PlaneState,
  RoomSpec,
  SimEvent,
  WorldLayout,
} from './types.ts';
import { clamp, findRoomIndex, pointInAABB } from './flight.ts';

const PLANE_RADIUS = 0.42;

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
  pushX: number,
  pushY: number,
  pushZ: number,
  isDrum = false
): void {
  if (isDrum) {
    plane.vel.y = 7.4;
    plane.pitch = 0.34;
    plane.airspeed = Math.max(plane.airspeed, 9.6);
    plane.bounceTimer = 0.55;
    plane.invulnTimer = Math.max(plane.invulnTimer, 0.45);
    return;
  }

  plane.pos.x += pushX * 0.45;
  plane.pos.y += pushY * 0.45;
  plane.pos.z += pushZ * 0.45;

  if (pushY > 0.2) {
    plane.vel.y = Math.max(3.6, Math.abs(plane.vel.y) * 0.65);
    plane.pitch = 0.22;
  } else if (pushY < -0.2) {
    plane.vel.y = -Math.max(1.8, Math.abs(plane.vel.y) * 0.5);
    plane.pitch = -0.15;
  }

  if (Math.abs(pushZ) > 0.2) {
    plane.vel.z = pushZ * 3.5;
    plane.yaw = clamp(plane.yaw * 0.4, -0.5, 0.5);
  }
  if (Math.abs(pushX) > 0.2) {
    plane.vel.x = Math.max(4.5, Math.abs(plane.vel.x) * 0.7);
  }

  plane.bounceTimer = 0.45;
  plane.invulnTimer = Math.max(plane.invulnTimer, 0.75);
}

function isInsideDoorway(plane: PlaneState, room: RoomSpec): boolean {
  const door = room.exitDoorway;
  if (!door) return false;
  return (
    plane.pos.y >= door.minY + 0.15 &&
    plane.pos.y <= door.maxY - 0.15 &&
    plane.pos.z >= door.minZ + 0.15 &&
    plane.pos.z <= door.maxZ - 0.15
  );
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

  // 1. Check Victory Balcony Arch first!
  if (pointInAABB(plane.pos, layout.victoryArch, 0.35)) {
    events.push({ type: 'victory', pos: { ...plane.pos } });
    return { events, roomChangedTo: null };
  }

  // 2. Room boundary checks (back wall, open front diorama plane, left wall, floor, ceiling)
  const minZ = -room.halfDepthZ + PLANE_RADIUS + 0.25;
  const maxZ = room.halfDepthZ - PLANE_RADIUS - 0.25;
  if (plane.pos.z < minZ) {
    plane.pos.z = minZ;
    plane.vel.z = Math.abs(plane.vel.z) * 0.55;
    plane.yaw = clamp(plane.yaw, -1.2, 0.35);
    plane.roll = Math.max(0, plane.roll);
  } else if (plane.pos.z > maxZ) {
    plane.pos.z = maxZ;
    plane.vel.z = -Math.abs(plane.vel.z) * 0.55;
    plane.yaw = clamp(plane.yaw, -0.35, 1.2);
    plane.roll = Math.min(0, plane.roll);
  }

  // Leftmost west wall of the house
  if (plane.pos.x < 0.75) {
    plane.pos.x = 0.75;
    plane.vel.x = Math.abs(plane.vel.x) + 3.0;
    plane.yaw = 0;
  }

  // Ceiling check (always gentle downward deflection so players don't get stuck)
  if (plane.pos.y > room.ceilingY - 0.55) {
    plane.pos.y = room.ceilingY - 0.55;
    plane.vel.y = Math.min(-0.8, plane.vel.y);
    plane.pitch = Math.min(-0.08, plane.pitch);
  }

  // Floor collision
  if (plane.pos.y < room.floorY + 0.38) {
    plane.pos.y = room.floorY + 0.38;
    if (mode === 'cozy' || plane.invulnTimer > 0) {
      softBouncePlane(plane, 0, 1, 0, false);
      events.push({ type: 'bounce', pos: { ...plane.pos }, kind: 'soft' });
    } else {
      plane.alive = false;
      events.push({ type: 'crash', pos: { ...plane.pos }, reason: 'Landed on the floor' });
      return { events, roomChangedTo: null };
    }
  }

  // 3. Dividing walls between rooms (passable through open arched doorways!)
  for (let i = 0; i < layout.rooms.length - 1; i++) {
    const r = layout.rooms[i];
    const door = r.exitDoorway;
    if (!door) continue;
    const distX = Math.abs(plane.pos.x - door.x);
    if (distX < 0.45) {
      if (!isInsideDoorway(plane, r)) {
        const pushDir = plane.pos.x < door.x ? -1 : 1;
        if (mode === 'cozy' || plane.invulnTimer > 0) {
          // Gently nudge toward the open doorway center in Cozy mode!
          const doorCenterY = (door.minY + door.maxY) * 0.5;
          const doorCenterZ = (door.minZ + door.maxZ) * 0.5;
          plane.pos.x = door.x + pushDir * 0.55;
          plane.pos.y += clamp(doorCenterY - plane.pos.y, -0.6, 0.6);
          plane.pos.z += clamp(doorCenterZ - plane.pos.z, -0.6, 0.6);
          plane.vel.y = Math.max(plane.vel.y, 1.5);
          plane.bounceTimer = 0.35;
          events.push({ type: 'bounce', pos: { ...plane.pos }, kind: 'soft' });
        } else {
          plane.alive = false;
          events.push({ type: 'crash', pos: { ...plane.pos }, reason: 'Clipped the doorway frame' });
          return { events, roomChangedTo: null };
        }
      }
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
      softBouncePlane(plane, 0, 1, 0, true);
      events.push({ type: 'bounce', pos: { ...plane.pos }, kind: 'drum' });
      continue;
    }

    if (mode === 'cozy' || plane.invulnTimer > 0) {
      // Lift smoothly over furniture in Cozy mode
      const aboveTop = plane.pos.y >= solid.bounds.maxY - 0.55;
      if (aboveTop) {
        plane.pos.y = solid.bounds.maxY + PLANE_RADIUS + 0.08;
        softBouncePlane(plane, 0, 1, 0, false);
      } else {
        const pushZ = plane.pos.z >= (solid.bounds.minZ + solid.bounds.maxZ) * 0.5 ? 1 : -1;
        softBouncePlane(plane, 0, 0.5, pushZ, false);
      }
      events.push({ type: 'bounce', pos: { ...plane.pos }, kind: 'soft' });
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
        if (dx < 0.78 && dy < 0.72 && dz < 0.78) {
          hit = true;
          reason = 'Bonked by flying toast!';
        }
      }
    } else if (hz.kind === 'ceiling_fan') {
      const dx = plane.pos.x - hz.origin.x;
      const dz = plane.pos.z - hz.origin.z;
      const horizDist = Math.hypot(dx, dz);
      const dy = Math.abs(plane.pos.y - hz.origin.y);
      if (horizDist < (hz.radius ?? 2.3) && dy < 0.58) {
        hit = true;
        reason = 'Clipped the spinning ceiling fan!';
      }
    } else if (hz.kind === 'candle') {
      if (pointInAABB(plane.pos, hz.bounds, 0.2)) {
        hit = true;
        reason = 'Singed by the lantern candle!';
      }
    }

    if (hit) {
      if (mode === 'cozy' || plane.invulnTimer > 0) {
        const pushY = hz.kind === 'ceiling_fan' ? -1 : 1;
        softBouncePlane(plane, 0.2, pushY, 0.3, false);
        events.push({ type: 'bounce', pos: { ...plane.pos }, kind: 'soft' });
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

    const dx = plane.pos.x - item.pos.x;
    const dy = plane.pos.y - item.pos.y;
    const dz = plane.pos.z - item.pos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const pickR = item.radius + PLANE_RADIUS;

    if (distSq <= pickR * pickR) {
      item.collected = true;
      if (item.kind === 'star') {
        events.push({ type: 'star', id: item.id, pos: { ...item.pos }, points: 100 });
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
