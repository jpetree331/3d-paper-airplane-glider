import * as THREE from 'three';
import type { PlaneState, Vec3, WorldLayout } from '../sim/types.ts';
import { PLANE_VISUAL_SCALE } from '../sim/flight.ts';

interface ConfettiParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

const MAX_PARTICLES = 180;

/**
 * Zero-allocation instanced paper confetti / sparkle burst pool plus a soft ground
 * drop-shadow helper directly below the paper airplane so players can read exact
 * horizontal alignment over brass floor vents and the bouncy toy drum effortlessly.
 */
export class FlightJuiceSystem {
  public readonly group = new THREE.Group();
  private readonly instMesh: THREE.InstancedMesh;
  private readonly particles: ConfettiParticle[] = [];
  private readonly shadowRing: THREE.Mesh;
  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();
  private cursor = 0;

  constructor() {
    const geom = new THREE.OctahedronGeometry(0.14, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe08c,
      emissiveIntensity: 0.55,
      roughness: 0.45,
      flatShading: true,
    });

    this.instMesh = new THREE.InstancedMesh(geom, mat, MAX_PARTICLES);
    this.instMesh.frustumCulled = false;
    this.instMesh.userData.noAO = true;
    this.group.add(this.instMesh);

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        spin: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        scale: 1,
      });
      this.instMesh.setMatrixAt(i, zeroMat);
      this.instMesh.setColorAt(i, this.colorScratch.setHex(0xffd54f));
    }
    this.instMesh.instanceMatrix.needsUpdate = true;

    // Soft dark-gold drop shadow indicator on the surface directly under the plane
    const shadowGeom = new THREE.CircleGeometry(0.52, 20);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x263242,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.shadowRing = new THREE.Mesh(shadowGeom, shadowMat);
    this.shadowRing.rotation.x = -Math.PI / 2;
    this.shadowRing.userData.noAO = true;
    this.group.add(this.shadowRing);
  }

  public emitBurst(origin: Vec3, palette: number[], count = 18, speed = 5.5): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;

      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.2) * Math.PI * 0.7;
      const spd = speed * (0.45 + Math.random() * 0.75);

      p.active = true;
      p.pos.set(origin.x, origin.y, origin.z);
      p.vel.set(
        Math.cos(theta) * Math.cos(elev) * spd,
        Math.sin(elev) * spd + 1.8,
        Math.sin(theta) * Math.cos(elev) * spd
      );
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.spin.set(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9
      );
      p.life = 0;
      p.maxLife = 0.65 + Math.random() * 0.55;
      p.scale = 0.7 + Math.random() * 0.8;

      const hex = palette[i % palette.length];
      this.instMesh.setColorAt(
        (this.cursor + MAX_PARTICLES - 1) % MAX_PARTICLES,
        this.colorScratch.setHex(hex)
      );
    }
    if (this.instMesh.instanceColor) {
      this.instMesh.instanceColor.needsUpdate = true;
    }
  }

  public update(plane: PlaneState, layout: WorldLayout, dt: number): void {
    // 1. Update confetti / sparkle instances
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.instMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.vel.y -= 7.2 * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - 1.4 * dt));
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.spin.x * dt;
      p.rot.y += p.spin.y * dt;
      p.rot.z += p.spin.z * dt;

      const fade = 1 - p.life / p.maxLife;
      const sc = p.scale * fade;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.copy(p.rot);
      this.dummy.scale.set(sc, sc * 0.45, sc);
      this.dummy.updateMatrix();
      this.instMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyChanged) {
      this.instMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Project drop-shadow indicator directly beneath plane onto floor or furniture top
    const room = layout.rooms[plane.activeRoomIndex] ?? layout.rooms[0];
    let surfaceY = room.floorY;
    for (let i = 0; i < layout.solids.length; i++) {
      const s = layout.solids[i];
      if (s.roomIndex !== room.index) continue;
      if (
        plane.pos.x >= s.bounds.minX &&
        plane.pos.x <= s.bounds.maxX &&
        plane.pos.z >= s.bounds.minZ &&
        plane.pos.z <= s.bounds.maxZ &&
        s.bounds.maxY <= plane.pos.y + 0.1
      ) {
        surfaceY = Math.max(surfaceY, s.bounds.maxY);
      }
    }

    const heightAbove = Math.max(0, plane.pos.y - surfaceY);
    this.shadowRing.visible = plane.alive && plane.pos.x <= 136;
    this.shadowRing.position.set(plane.pos.x, surfaceY + 0.04, plane.pos.z);
    const scale = Math.max(0.45, 1.15 - heightAbove * 0.08) * PLANE_VISUAL_SCALE;
    this.shadowRing.scale.set(scale * 1.2, scale, 1);

    const mat = this.shadowRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(plane.inUpdraft ? 0x2c9c72 : 0x263242);
    mat.opacity = Math.max(0.08, 0.3 - heightAbove * 0.025);
  }
}
