import * as THREE from 'three';
import type { AirflowVolume, WorldLayout } from '../sim/types.ts';

interface RibbonColumn {
  mesh: THREE.Mesh;
  baseY: number;
  height: number;
  speed: number;
  phase: number;
  kind: AirflowVolume['kind'];
  baseX: number;
  spanX: number;
}

/**
 * Animated airflow visualizers: rising wispy air columns over brass vents/thermals,
 * horizontal desk-fan streaks, and sunlit floating dust motes.
 * Every transparent FX mesh is tagged `userData.noAO = true` for GTAOPass cleanliness.
 */
export class AirflowFxSystem {
  public readonly group = new THREE.Group();
  private readonly ribbons: RibbonColumn[] = [];
  private readonly dustPoints: THREE.Points;
  private readonly dustBaseY: Float32Array;
  private elapsed = 0;

  constructor(layout: WorldLayout, brassMat: THREE.Material) {
    // 1. Build visual emitters and rising wind wisps for every airflow volume
    for (let i = 0; i < layout.airflows.length; i++) {
      const vol = layout.airflows[i];
      const w = vol.bounds.maxX - vol.bounds.minX;
      const h = vol.bounds.maxY - vol.bounds.minY;
      const d = vol.bounds.maxZ - vol.bounds.minZ;

      if (vol.kind === 'updraft' || vol.kind === 'thermal') {
        // Place brass floor grille for floor updrafts
        if (vol.kind === 'updraft') {
          const grille = new THREE.Mesh(
            new THREE.BoxGeometry(Math.min(2.6, w * 0.65), 0.08, Math.min(2.6, d * 0.65)),
            brassMat
          );
          grille.position.set(vol.origin.x, vol.origin.y + 0.01, vol.origin.z);
          grille.receiveShadow = true;
          this.group.add(grille);
        }

        // Translucent rising air ribbons (6–8 wavy vertical strips per column)
        const isWarm = vol.kind === 'thermal';
        const ribbonColor = isWarm ? new THREE.Color(1.35, 1.05, 0.58) : new THREE.Color(0.95, 1.15, 1.25);
        const ribbonCount = isWarm ? 8 : 6;

        for (let r = 0; r < ribbonCount; r++) {
          const angle = (r / ribbonCount) * Math.PI * 2;
          const radX = Math.min(1.25, w * 0.28) * (0.45 + (r % 3) * 0.28);
          const radZ = Math.min(1.25, d * 0.28) * (0.45 + (r % 2) * 0.35);

          const stripH = Math.min(2.1, h * 0.32);
          const geom = new THREE.PlaneGeometry(0.14, stripH, 1, 6);
          const posAttr = geom.attributes.position;
          for (let v = 0; v < posAttr.count; v++) {
            const py = posAttr.getY(v);
            posAttr.setZ(v, Math.sin((py / stripH) * Math.PI * 2) * 0.14);
          }
          geom.computeVertexNormals();

          const mat = new THREE.MeshBasicMaterial({
            color: ribbonColor,
            transparent: true,
            opacity: isWarm ? 0.34 : 0.28,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const strip = new THREE.Mesh(geom, mat);
          strip.position.set(
            vol.origin.x + Math.cos(angle) * radX,
            vol.bounds.minY + (r / ribbonCount) * h,
            vol.origin.z + Math.sin(angle) * radZ
          );
          strip.rotation.y = angle;
          strip.userData.noAO = true;
          this.group.add(strip);

          this.ribbons.push({
            mesh: strip,
            baseY: vol.bounds.minY + 0.4,
            height: h - 0.6,
            speed: isWarm ? 3.4 + (r % 3) * 0.5 : 2.8 + (r % 3) * 0.45,
            phase: r * 1.1 + i * 0.7,
            kind: vol.kind,
            baseX: vol.bounds.minX,
            spanX: w,
          });
        }
      } else if (vol.kind === 'fan_push') {
        // Horizontal push wind streaks
        for (let r = 0; r < 6; r++) {
          const geom = new THREE.PlaneGeometry(1.8, 0.11);
          const mat = new THREE.MeshBasicMaterial({
            color: 0xdff6ff,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const strip = new THREE.Mesh(geom, mat);
          const yPos = vol.bounds.minY + 0.5 + (r / 6) * (h - 1.0);
          const zPos = vol.bounds.minZ + 0.6 + ((r * 37) % 10) * 0.1 * (d - 1.2);
          strip.position.set(vol.bounds.minX + (r / 6) * w, yPos, zPos);
          strip.userData.noAO = true;
          this.group.add(strip);

          this.ribbons.push({
            mesh: strip,
            baseY: yPos,
            height: h,
            speed: 5.5 + (r % 3) * 0.7,
            phase: r * 0.9,
            kind: 'fan_push',
            baseX: vol.bounds.minX,
            spanX: w,
          });
        }
      }
    }

    // 2. Sunlit floating dust motes across the whole miniature house
    const dustCount = 260;
    const positions = new Float32Array(dustCount * 3);
    this.dustBaseY = new Float32Array(dustCount);

    for (let i = 0; i < dustCount; i++) {
      const rx = ((i * 73.17) % 132) + 1.0;
      const roomFloor = rx > 106 ? 2.8 : 0.6;
      const ry = roomFloor + ((i * 31.7) % 7.2);
      const rz = (((i * 47.3) % 100) / 100 - 0.5) * 11.5;

      positions[i * 3] = rx;
      positions[i * 3 + 1] = ry;
      positions[i * 3 + 2] = rz;
      this.dustBaseY[i] = ry;
    }

    const dustGeom = new THREE.BufferGeometry();
    dustGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xfff3cc,
      size: 0.11,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeom, dustMat);
    this.dustPoints.userData.noAO = true;
    this.group.add(this.dustPoints);
  }

  public update(dt: number): void {
    this.elapsed += dt;

    for (let i = 0; i < this.ribbons.length; i++) {
      const r = this.ribbons[i];
      const mat = r.mesh.material as THREE.MeshBasicMaterial;

      if (r.kind === 'fan_push') {
        const progress = ((this.elapsed * r.speed + r.phase * 1.4) % r.spanX) / r.spanX;
        r.mesh.position.x = r.baseX + progress * r.spanX;
        mat.opacity = Math.sin(progress * Math.PI) * 0.36;
      } else {
        const progress = ((this.elapsed * r.speed + r.phase) % r.height) / r.height;
        r.mesh.position.y = r.baseY + progress * r.height;
        r.mesh.rotation.y += dt * 0.85;
        mat.opacity = Math.sin(progress * Math.PI) * (r.kind === 'thermal' ? 0.38 : 0.3);
      }
    }

    // Gentle sunlit dust drift
    const pos = this.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.dustBaseY.length; i++) {
      pos.setY(i, this.dustBaseY[i] + Math.sin(this.elapsed * 0.7 + i * 0.5) * 0.25);
    }
    pos.needsUpdate = true;
  }
}
