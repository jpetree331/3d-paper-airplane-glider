import * as THREE from 'three';

/**
 * What a registered house surface is, for camera purposes.
 * - ceiling: fades when between camera and plane; cut away entirely in dollhouse views
 * - front:   the room's open-side wall; cut away entirely in dollhouse views
 * - divider: walls between rooms (and the outer end walls); fade when between camera and plane
 * - back:    back walls with windows; only stop the chase camera's spring arm
 * - floor:   floor slabs; only stop the chase camera's spring arm
 */
export type OccluderKind = 'ceiling' | 'front' | 'divider' | 'back' | 'floor';

export interface OccluderRegistration {
  mesh: THREE.Mesh;
  kind: OccluderKind;
}

interface FadeEntry {
  mesh: THREE.Mesh;
  kind: OccluderKind;
  box: THREE.Box3;
  material: THREE.Material;
  opacity: number;
}

/**
 * Opacity a wall fades to while it sits between the camera and the plane. 0.16 read as
 * grey speckle across the view (Sprint 7 art pass); 0.08 reads as "gone" with a hint of edge.
 */
const FADED_OPACITY = 0.08;
/** How fast walls fade (per second, exponential). */
const FADE_RATE = 12;
/** Extra margin around occluder boxes for the line-of-sight test (world units). */
const SIGHT_MARGIN = 0.3;
/** Gap the spring arm keeps from any wall it hits (world units). */
const ARM_WALL_GAP = 0.3;
/** Shortest the spring arm may get (world units). */
const ARM_MIN = 0.7;

const FADE_KINDS: ReadonlySet<OccluderKind> = new Set(['ceiling', 'front', 'divider']);
const CUTAWAY_KINDS: ReadonlySet<OccluderKind> = new Set(['ceiling', 'front']);

/**
 * Keeps the paper plane visible: dollhouse cutaway, line-of-sight fading, and a
 * wall-aware spring arm for the chase camera. All tests are ray vs. axis-aligned box,
 * since every wall, header and ceiling in the house is an axis-aligned box.
 */
export class HouseOcclusion {
  private readonly fades: FadeEntry[] = [];
  private readonly armColliders: THREE.Box3[] = [];

  // Scratch objects (no per-frame allocation)
  private readonly _ray = new THREE.Ray();
  private readonly _dir = new THREE.Vector3();
  private readonly _hit = new THREE.Vector3();
  private readonly _expanded = new THREE.Box3();

  constructor(registrations: OccluderRegistration[]) {
    for (const reg of registrations) {
      reg.mesh.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(reg.mesh);
      this.armColliders.push(box);

      if (!FADE_KINDS.has(reg.kind)) continue;
      // Own material instance so fading one wall never fades its neighbours.
      const source = reg.mesh.material as THREE.Material;
      const material = source.clone();
      // Screen-door (dithered) fade: stays in the opaque pass, keeps writing depth and
      // casting shadows, and needs no shader recompile when a wall starts fading.
      material.alphaHash = true;
      reg.mesh.material = material;
      this.fades.push({ mesh: reg.mesh, kind: reg.kind, box, material, opacity: 1 });
    }
  }

  /** True if the segment a->b passes through the box (expanded by margin). */
  private segmentHits(a: THREE.Vector3, b: THREE.Vector3, box: THREE.Box3, margin: number): boolean {
    this._expanded.copy(box).expandByScalar(margin);
    if (this._expanded.containsPoint(a)) return true;
    this._dir.subVectors(b, a);
    const len = this._dir.length();
    if (len < 1e-5) return false;
    this._ray.origin.copy(a);
    this._ray.direction.copy(this._dir).multiplyScalar(1 / len);
    const hit = this._ray.intersectBox(this._expanded, this._hit);
    return hit !== null && hit.distanceTo(a) <= len;
  }

  /**
   * Fades walls between the camera and the focus point. In dollhouse views (side,
   * cinematic, title, victory) ceilings and front walls are cut away entirely.
   */
  public update(cameraPos: THREE.Vector3, focus: THREE.Vector3, dollhouse: boolean, dt: number): void {
    const blend = Math.min(1, dt * FADE_RATE);
    for (let i = 0; i < this.fades.length; i++) {
      const e = this.fades[i];
      let target = 1;
      if (dollhouse && CUTAWAY_KINDS.has(e.kind)) {
        target = 0;
      } else if (this.segmentHits(cameraPos, focus, e.box, SIGHT_MARGIN)) {
        target = FADED_OPACITY;
      }
      e.opacity += (target - e.opacity) * blend;
      if (Math.abs(target - e.opacity) < 0.005) e.opacity = target;

      if (e.opacity <= 0.01 && !e.mesh.castShadow) {
        // Cut away entirely (saves the draw call).
        e.mesh.visible = false;
      } else {
        // Shadow casters stay "visible" at opacity ~0: alphaHash discards every pixel, but the
        // shadow depth pass ignores alphaHash, so their shadows don't pop (r170 WebGLShadowMap).
        e.mesh.visible = true;
        e.material.opacity = e.opacity;
      }
      // Faded walls drop out of the AO buffer so they don't darken what's behind them.
      e.mesh.userData.noAO = e.opacity < 0.99;
    }
  }

  /**
   * Chase-camera spring arm: shortens the boom from `pivot` toward `desired` so the camera
   * stays on the plane's side of any wall, ceiling or floor. Writes the result into `out`
   * and returns the allowed arm length.
   */
  public resolveSpringArm(pivot: THREE.Vector3, desired: THREE.Vector3, out: THREE.Vector3): number {
    this._dir.subVectors(desired, pivot);
    const len = this._dir.length();
    if (len < 1e-5) {
      out.copy(desired);
      return len;
    }
    this._ray.origin.copy(pivot);
    this._ray.direction.copy(this._dir).multiplyScalar(1 / len);

    let allowed = len;
    for (let i = 0; i < this.armColliders.length; i++) {
      const box = this.armColliders[i];
      if (box.containsPoint(pivot)) continue; // plane is inside a doorway trim etc.
      const hit = this._ray.intersectBox(box, this._hit);
      if (hit === null) continue;
      const d = hit.distanceTo(pivot) - ARM_WALL_GAP;
      if (d < allowed) allowed = d;
    }
    allowed = Math.max(ARM_MIN, Math.min(len, allowed));
    out.copy(this._ray.direction).multiplyScalar(allowed).add(pivot);
    return allowed;
  }
}
