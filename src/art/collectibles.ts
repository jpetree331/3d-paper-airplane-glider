import * as THREE from 'three';
import type { WorldLayout } from '../sim/types.ts';
import type { LightingRig } from '../render/lightingPresets.ts';

interface CollectibleMeshEntry {
  id: string;
  mesh: THREE.Object3D;
  kind: 'star' | 'ring' | 'rubberband';
  baseY: number;
  phase: number;
}

function createOrigamiStarGeometry(): THREE.BufferGeometry {
  // Crisp faceted 5-pointed folded origami star
  const outerR = 0.56;
  const innerR = 0.25;
  const depth = 0.2;
  const positions: number[] = [];

  const pushTri = (a: number[], b: number[], c: number[]): void => {
    positions.push(...a, ...b, ...c);
  };

  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const aMid = ((i + 0.5) / 5) * Math.PI * 2 - Math.PI / 2;
    const aNext = ((i + 1) / 5) * Math.PI * 2 - Math.PI / 2;

    const pOut = [Math.cos(a0) * outerR, Math.sin(a0) * outerR, 0];
    const pIn = [Math.cos(aMid) * innerR, Math.sin(aMid) * innerR, 0];
    const pNextOut = [Math.cos(aNext) * outerR, Math.sin(aNext) * outerR, 0];
    const frontCenter = [0, 0, depth];
    const backCenter = [0, 0, -depth];

    // Front bevels
    pushTri(frontCenter, pOut, pIn);
    pushTri(frontCenter, pIn, pNextOut);
    // Back bevels
    pushTri(backCenter, pIn, pOut);
    pushTri(backCenter, pNextOut, pIn);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

export class CollectibleVisuals {
  public readonly group = new THREE.Group();
  private readonly entries: CollectibleMeshEntry[] = [];
  private elapsed = 0;

  constructor(layout: WorldLayout, lightingRig: LightingRig) {
    const starGeom = createOrigamiStarGeometry();
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffd54f,
      emissive: new THREE.Color(0xffb300),
      emissiveIntensity: 1.55,
      roughness: 0.26,
      metalness: 0.3,
      flatShading: true,
    });
    lightingRig.registerEmissive(starMat, 1.55, 'pickup');

    const ringOuterGeom = new THREE.TorusGeometry(1.38, 0.1, 10, 28);
    const ringInnerGeom = new THREE.TorusGeometry(1.12, 0.045, 8, 24);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x7be0ff,
      emissive: new THREE.Color(0x45caff),
      emissiveIntensity: 1.45,
      transparent: true,
      opacity: 0.85,
      roughness: 0.2,
    });
    lightingRig.registerEmissive(ringMat, 1.45, 'pickup');

    const bandGeom = new THREE.TorusKnotGeometry(0.32, 0.09, 36, 8, 2, 3);
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xf4a63b,
      emissive: new THREE.Color(0xff8a24),
      emissiveIntensity: 1.25,
      roughness: 0.35,
      metalness: 0.12,
    });
    lightingRig.registerEmissive(bandMat, 1.25, 'pickup');

    // Dark warm outline shells (art-pipeline candy outline: glow is an outline, not a halo).
    // Back faces of a slightly larger copy show only around the silhouette. Sprint 7.
    const shellMat = new THREE.MeshBasicMaterial({ color: 0x4a2a0c, side: THREE.BackSide });
    const addShell = (parent: THREE.Mesh, geom: THREE.BufferGeometry, scale: number): void => {
      const shell = new THREE.Mesh(geom, shellMat);
      shell.scale.setScalar(scale);
      shell.userData.noAO = true;
      parent.add(shell);
    };

    for (let i = 0; i < layout.collectibles.length; i++) {
      const item = layout.collectibles[i];
      let obj: THREE.Object3D;

      if (item.kind === 'star') {
        const mesh = new THREE.Mesh(starGeom, starMat);
        mesh.castShadow = true;
        addShell(mesh, starGeom, 1.13);
        obj = mesh;
      } else if (item.kind === 'ring') {
        const ringGroup = new THREE.Group();
        const outer = new THREE.Mesh(ringOuterGeom, ringMat);
        const inner = new THREE.Mesh(ringInnerGeom, ringMat);
        outer.rotation.y = Math.PI / 2;
        inner.rotation.y = Math.PI / 2;
        outer.userData.noAO = true;
        inner.userData.noAO = true;
        ringGroup.add(outer, inner);
        ringGroup.userData.noAO = true;
        obj = ringGroup;
      } else {
        const mesh = new THREE.Mesh(bandGeom, bandMat);
        mesh.castShadow = true;
        addShell(mesh, bandGeom, 1.16);
        obj = mesh;
      }

      obj.position.set(item.pos.x, item.pos.y, item.pos.z);
      this.group.add(obj);
      this.entries.push({
        id: item.id,
        mesh: obj,
        kind: item.kind,
        baseY: item.pos.y,
        phase: i * 0.65,
      });
    }
  }

  public syncAndAnimate(layout: WorldLayout, dt: number): void {
    this.elapsed += dt;
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      const item = layout.collectibles[i];
      entry.mesh.visible = !item.collected;
      if (item.collected) continue;

      if (entry.kind === 'star') {
        entry.mesh.rotation.y = this.elapsed * 2.1 + entry.phase;
        entry.mesh.position.y = entry.baseY + Math.sin(this.elapsed * 2.8 + entry.phase) * 0.18;
      } else if (entry.kind === 'ring') {
        const pulse = 1 + Math.sin(this.elapsed * 3.4 + entry.phase) * 0.045;
        entry.mesh.scale.setScalar(pulse);
        entry.mesh.rotation.x = this.elapsed * 0.65 + entry.phase;
      } else {
        entry.mesh.rotation.x = this.elapsed * 1.9 + entry.phase;
        entry.mesh.rotation.y = this.elapsed * 1.4;
        entry.mesh.position.y = entry.baseY + Math.sin(this.elapsed * 3.2 + entry.phase) * 0.16;
      }
    }
  }
}
