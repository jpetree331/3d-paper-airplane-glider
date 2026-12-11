import * as THREE from 'three';
import type { CameraMode, PlaneState, RoomSpec } from '../sim/types.ts';
import type { HouseOcclusion } from './occlusion.ts';

export type CameraShot = CameraMode | 'title' | 'victory';

/** Chase boom length behind the plane (world units). */
const CHASE_BACK = 3.0;
/** Chase camera height above the plane (world units). */
const CHASE_UP = 0.85;
/** How quickly a shortened spring arm grows back out (per second). */
const ARM_REGROW_RATE = 2.5;
/** Boom swing angles (radians) tried when the straight-back boom is blocked by a wall. */
const SWING_OFFSETS = [0, 0.55, -0.55, 1.0, -1.0];
/** A swung boom must beat the straight one by this much (world units) to be used. */
const SWING_PREFERENCE = 0.6;

/**
 * All camera framing in one place. Chase uses a wall-aware spring arm; Side, Cinematic,
 * title and victory shots are dollhouse views with ceilings and front walls cut away.
 * Any wall left between the camera and the plane is faded by HouseOcclusion.
 */
export class CameraRig {
  private readonly desired = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly look = new THREE.Vector3(10, 4, 0);
  private readonly pivot = new THREE.Vector3();
  private readonly armed = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly candidate = new THREE.Vector3();
  private armLength = CHASE_BACK;
  private swing = 0;
  private lastShot: CameraShot | null = null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly occlusion: HouseOcclusion
  ) {
    camera.position.set(4, 5.2, 13.5);
  }

  public static isDollhouse(shot: CameraShot): boolean {
    return shot !== 'chase';
  }

  public update(shot: CameraShot, plane: PlaneState, room: RoomSpec, dt: number): void {
    const p = plane.pos;
    const cosY = Math.cos(plane.yaw);
    const sinY = Math.sin(plane.yaw);
    // Snap instead of gliding across the house when the player switches camera modes.
    const switched = this.lastShot !== null && this.lastShot !== shot;
    this.lastShot = shot;

    switch (shot) {
      case 'chase': {
        this.pivot.set(p.x, p.y + 0.25, p.z);
        const camY = Math.min(room.ceilingY - 0.5, p.y + CHASE_UP - plane.pitch * 0.8);
        // Try the straight-back boom first; if a wall blocks it, swing around the plane and
        // keep whichever angle leaves the most room (with a bias toward straight back).
        let bestAllowed = -1;
        let bestSwing = 0;
        for (let i = 0; i < SWING_OFFSETS.length; i++) {
          const a = plane.yaw + SWING_OFFSETS[i];
          this.candidate.set(p.x - Math.cos(a) * CHASE_BACK, camY, p.z + Math.sin(a) * CHASE_BACK);
          const allowed = this.occlusion.resolveSpringArm(this.pivot, this.candidate, this.armed);
          const score = allowed - (i === 0 ? 0 : SWING_PREFERENCE) - Math.abs(SWING_OFFSETS[i] - this.swing) * 0.3;
          if (score > bestAllowed) {
            bestAllowed = score;
            bestSwing = SWING_OFFSETS[i];
          }
          if (i === 0 && allowed >= CHASE_BACK - 0.05) break; // clear view straight back
        }
        // Ease the swing so the camera glides around corners instead of jumping.
        this.swing += (bestSwing - this.swing) * Math.min(1, dt * 4);
        const sa = plane.yaw + this.swing;
        this.desired.set(p.x - Math.cos(sa) * CHASE_BACK, camY, p.z + Math.sin(sa) * CHASE_BACK);
        const allowed = this.occlusion.resolveSpringArm(this.pivot, this.desired, this.armed);
        // Pull in at once when a wall intrudes; ease back out when it clears.
        const full = this.pivot.distanceTo(this.desired);
        if (allowed < this.armLength) this.armLength = allowed;
        else this.armLength += (allowed - this.armLength) * Math.min(1, dt * ARM_REGROW_RATE);
        const t = full > 1e-5 ? this.armLength / full : 1;
        this.desired.lerpVectors(this.pivot, this.desired, t);
        this.target.set(p.x + cosY * 2.6, p.y + 0.1, p.z - sinY * 2.6);
        break;
      }
      case 'side': {
        // Classic Glider diorama: square-on from the open front, ceilings cut away.
        // Slightly above the plane, looking down ~15 degrees, so the wings show instead of a
        // knife-edge profile (Sprint 7 readability pass).
        this.desired.set(p.x + 1.0, Math.max(room.floorY + 3.0, p.y + 2.2), room.halfDepthZ + 4.0);
        this.target.set(p.x + 1.6, Math.max(room.floorY + 2.0, p.y - 0.2), p.z * 0.3);
        break;
      }
      case 'wide': {
        this.desired.set(p.x - 3.8, p.y + 2.8, p.z + 7.5);
        this.target.set(p.x + 2.2, p.y - 0.2, p.z - 0.5);
        break;
      }
      case 'title': {
        this.desired.set(p.x - 4.5, 5.4, 13.8);
        this.target.set(p.x + 2.0, 3.6, -1.0);
        break;
      }
      case 'victory': {
        this.desired.set(Math.min(p.x - 5.5, 148), 9.2, 11.5);
        this.target.set(p.x + 2, 8.2, 0);
        break;
      }
    }

    if (switched) {
      this.camera.position.copy(this.desired);
      this.look.copy(this.target);
      this.armLength = CHASE_BACK;
    } else {
      // Chase follows tightly (the spring arm already smooths length); others glide.
      const posRate = shot === 'chase' ? 9 : 5;
      this.camera.position.lerp(this.desired, Math.min(1, dt * posRate));
      this.look.lerp(this.target, Math.min(1, dt * 8));
    }
    this.camera.lookAt(this.look);

    this.focus.set(p.x, p.y, p.z);
    this.occlusion.update(this.camera.position, this.focus, CameraRig.isDollhouse(shot), dt);
  }
}
