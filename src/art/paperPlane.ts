import * as THREE from 'three';
import type { PaperStyleId, PlaneState } from '../sim/types.ts';
import { PLANE_VISUAL_SCALE } from '../sim/flight.ts';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

/**
 * Ink outline width in screen pixels (constant at any distance). Sprint 7 readability pass:
 * the cream plane melted into cream walls; an ink line on its folds gives it a silhouette
 * without restyling the paper. 0 disables. Options sheet: docs/art-pass/.
 */
export const PLANE_OUTLINE_PX = 1.6;
const PLANE_INK = 0x2b3445;

export interface PaperStyleMeta {
  id: PaperStyleId;
  name: string;
  swatch: string;
  accentHex: string;
}

export const PAPER_STYLES: PaperStyleMeta[] = [
  { id: 'notebook', name: 'Notebook', swatch: '#f7f4ea', accentHex: '#4f8fd6' },
  { id: 'crimson', name: 'Origami Red', swatch: '#e2544b', accentHex: '#ffd166' },
  { id: 'blueprint', name: 'Blueprint', swatch: '#2864b2', accentHex: '#d8f1ff' },
  { id: 'gold', name: 'Sunburst Gold', swatch: '#f2b741', accentHex: '#fff4cc' },
];

function createPaperTexture(style: PaperStyleId): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (style === 'notebook') {
    ctx.fillStyle = '#fbf8f0';
    ctx.fillRect(0, 0, size, size);
    // Ruled notebook blue horizontal lines
    ctx.strokeStyle = 'rgba(72, 138, 212, 0.36)';
    ctx.lineWidth = 2;
    for (let y = 32; y < size; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    // Red margin line
    ctx.strokeStyle = 'rgba(220, 88, 88, 0.48)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(92, 0);
    ctx.lineTo(92, size);
    ctx.stroke();
    // Cute pencil doodle stars along the margin
    ctx.fillStyle = 'rgba(70, 90, 120, 0.25)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(46, 60 + i * 78, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'crimson') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#ec5d52');
    grad.addColorStop(1, '#c93c36');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Crisp origami gold trim stripes
    ctx.strokeStyle = 'rgba(255, 224, 138, 0.65)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.2);
    ctx.lineTo(size, size * 0.2);
    ctx.moveTo(0, size * 0.8);
    ctx.lineTo(size, size * 0.8);
    ctx.stroke();
    // Subtle Japanese wave/diamond motif
    ctx.strokeStyle = 'rgba(255, 240, 220, 0.16)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= size; x += 48) {
      for (let y = 0; y <= size; y += 48) {
        ctx.strokeRect(x + 8, y + 8, 32, 32);
      }
    }
  } else if (style === 'blueprint') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#2a6cc2');
    grad.addColorStop(1, '#1d4d91');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Crisp white engineering grid
    ctx.strokeStyle = 'rgba(220, 242, 255, 0.24)';
    ctx.lineWidth = 1.5;
    for (let p = 0; p <= size; p += 32) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(240, 250, 255, 0.62)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, size - 48, size - 48);
  } else {
    // Golden Sunburst
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#f9d368');
    grad.addColorStop(0.55, '#f0b13a');
    grad.addColorStop(1, '#de8f26');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255, 252, 232, 0.55)';
    ctx.lineWidth = 6;
    for (let i = -size; i < size * 2; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size * 0.5, size);
      ctx.stroke();
    }
  }

  // Subtle paper fiber grain on albedo
  for (let i = 0; i < 2400; i++) {
    const x = (i * 97) % size;
    const y = (i * 193) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(60,45,30,0.035)';
    ctx.fillRect(x, y, 2, 1);
  }

  // Bump canvas for crisp tactile paper fiber + fold creases
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = (i * 53) % 256;
    const y = (i * 131) % 256;
    const shade = 114 + ((i * 29) % 28);
    bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/**
 * Builds crisp faceted 3D folded paper airplane geometry oriented nose along +X.
 * Includes nose dart, folded V-keel underneath, slight dihedral wings, and upturned wingtip winglets.
 */
function buildFoldedPaperGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    uva: [number, number],
    uvb: [number, number],
    uvc: [number, number]
  ): void => {
    positions.push(...a, ...b, ...c);
    uvs.push(...uva, ...uvb, ...uvc);
  };

  // Key vertices in local plane space (+X nose, +Y up, +Z right wing)
  const nose: [number, number, number] = [0.76, 0.02, 0.0];
  const spineTail: [number, number, number] = [-0.56, 0.06, 0.0];
  const keelTail: [number, number, number] = [-0.46, -0.22, 0.0];

  const innerR: [number, number, number] = [-0.54, 0.09, 0.14];
  const innerL: [number, number, number] = [-0.54, 0.09, -0.14];

  const wingR: [number, number, number] = [-0.52, 0.15, 0.64];
  const wingL: [number, number, number] = [-0.52, 0.15, -0.64];

  const tipFrontR: [number, number, number] = [-0.14, 0.14, 0.56];
  const tipFrontL: [number, number, number] = [-0.14, 0.14, -0.56];

  const wingletR: [number, number, number] = [-0.56, 0.25, 0.72];
  const wingletL: [number, number, number] = [-0.56, 0.25, -0.72];

  // Center V-keel left & right walls
  pushTri(nose, keelTail, innerR, [0.95, 0.5], [0.1, 0.42], [0.1, 0.55]);
  pushTri(nose, innerL, keelTail, [0.95, 0.5], [0.1, 0.45], [0.1, 0.58]);

  // Center deck groove (tiny folded V trough down the middle)
  pushTri(nose, innerR, spineTail, [0.95, 0.5], [0.1, 0.58], [0.08, 0.5]);
  pushTri(nose, spineTail, innerL, [0.95, 0.5], [0.08, 0.5], [0.1, 0.42]);

  // Main right wing (two sharp facets for dihedral sheen)
  pushTri(nose, tipFrontR, innerR, [0.95, 0.5], [0.42, 0.88], [0.1, 0.58]);
  pushTri(innerR, tipFrontR, wingR, [0.1, 0.58], [0.42, 0.88], [0.08, 0.94]);

  // Main left wing
  pushTri(nose, innerL, tipFrontL, [0.95, 0.5], [0.1, 0.42], [0.42, 0.12]);
  pushTri(innerL, wingL, tipFrontL, [0.1, 0.42], [0.08, 0.06], [0.42, 0.12]);

  // Upturned wingtip winglets
  pushTri(tipFrontR, wingletR, wingR, [0.42, 0.88], [0.06, 0.98], [0.08, 0.94]);
  pushTri(tipFrontL, wingL, wingletL, [0.42, 0.12], [0.08, 0.06], [0.06, 0.02]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

const TRAIL_POINTS = 28;

export class PaperPlaneActor {
  public readonly root = new THREE.Group();
  private readonly visualGroup = new THREE.Group();
  private readonly planeMesh: THREE.Mesh;
  private readonly creaseLines: LineSegments2;
  private readonly creaseMaterial: LineMaterial;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly boostGlow: THREE.Mesh;
  private readonly leftTrail: THREE.Line;
  private readonly rightTrail: THREE.Line;
  private readonly leftTrailPts: Float32Array;
  private readonly rightTrailPts: Float32Array;
  private readonly textureCache = new Map<
    PaperStyleId,
    { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
  >();

  // Scratch vectors to avoid per-frame allocations
  private readonly _tipL = new THREE.Vector3();
  private readonly _tipR = new THREE.Vector3();
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  private trailInitialized = false;
  private elapsed = 0;

  constructor(initialStyle: PaperStyleId = 'notebook') {
    const geom = buildFoldedPaperGeometry();
    const tex = this.getStyleTextures(initialStyle);

    this.material = new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.68,
      metalness: 0.04,
      side: THREE.DoubleSide,
      flatShading: true,
    });

    this.planeMesh = new THREE.Mesh(geom, this.material);
    this.planeMesh.castShadow = true;
    this.planeMesh.receiveShadow = true;
    this.visualGroup.add(this.planeMesh);

    // Ink outline on the folds and silhouette: screen-space fat lines, so the outline stays
    // the same pixel width at gameplay distance (Sprint 4 used 1 px lines at 0.36 opacity,
    // which vanished; see docs/research/2026-12-10-readability-art-pass.md).
    const edges = new THREE.EdgesGeometry(geom, 14);
    const lineGeom = new LineSegmentsGeometry();
    lineGeom.setPositions(edges.attributes.position.array as Float32Array);
    edges.dispose();
    this.creaseMaterial = new LineMaterial({
      color: PLANE_INK,
      linewidth: Math.max(PLANE_OUTLINE_PX, 0.0001),
      worldUnits: false,
    });
    this.creaseMaterial.resolution.set(window.innerWidth, window.innerHeight);
    this.creaseLines = new LineSegments2(lineGeom, this.creaseMaterial);
    this.creaseLines.visible = PLANE_OUTLINE_PX > 0;
    this.creaseLines.userData.noAO = true;
    this.visualGroup.add(this.creaseLines);
    if (initialStyle === 'blueprint') this.creaseMaterial.color.setHex(0xdff4ff);

    // Emissive boost ring behind tail (only blooms when boosting!)
    const boostGeom = new THREE.RingGeometry(0.16, 0.28, 20);
    const boostMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.0, 1.5, 0.45),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.boostGlow = new THREE.Mesh(boostGeom, boostMat);
    this.boostGlow.position.set(-0.62, 0.05, 0);
    this.boostGlow.rotation.y = Math.PI / 2;
    this.boostGlow.userData.noAO = true;
    this.visualGroup.add(this.boostGlow);

    this.root.add(this.visualGroup);
    // Draw the plane at the same scale the physics uses (sim/flight.ts PLANE_RADIUS).
    this.root.scale.setScalar(PLANE_VISUAL_SCALE);

    // Twin wingtip air trails (live in world space; caller adds trailsGroup to scene)
    this.leftTrailPts = new Float32Array(TRAIL_POINTS * 3);
    this.rightTrailPts = new Float32Array(TRAIL_POINTS * 3);
    this.leftTrail = this.createTrailLine(this.leftTrailPts);
    this.rightTrail = this.createTrailLine(this.rightTrailPts);
  }

  /**
   * LineMaterial needs the canvas CSS size (not the device-pixel buffer size) to keep the
   * outline at PLANE_OUTLINE_PX CSS pixels; the render target's dpr scaling does the rest.
   */
  public setResolution(width: number, height: number): void {
    this.creaseMaterial.resolution.set(width, height);
  }

  public getTrails(): THREE.Object3D[] {
    return [this.leftTrail, this.rightTrail];
  }

  private createTrailLine(buf: Float32Array): THREE.Line {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(buf, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const line = new THREE.Line(geom, mat);
    line.frustumCulled = false;
    line.userData.noAO = true;
    return line;
  }

  private getStyleTextures(style: PaperStyleId): {
    map: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    let cached = this.textureCache.get(style);
    if (!cached) {
      cached = createPaperTexture(style);
      this.textureCache.set(style, cached);
    }
    return cached;
  }

  public setStyle(style: PaperStyleId): void {
    const tex = this.getStyleTextures(style);
    this.material.map = tex.map;
    this.material.bumpMap = tex.bumpMap;
    this.material.needsUpdate = true;

    // Blueprint keeps its light lines on dark paper; every other style gets the ink outline.
    this.creaseMaterial.color.setHex(style === 'blueprint' ? 0xdff4ff : PLANE_INK);
  }

  public resetTrails(pos: { x: number; y: number; z: number }): void {
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const idx = i * 3;
      this.leftTrailPts[idx] = pos.x;
      this.leftTrailPts[idx + 1] = pos.y;
      this.leftTrailPts[idx + 2] = pos.z - 0.6 * PLANE_VISUAL_SCALE;
      this.rightTrailPts[idx] = pos.x;
      this.rightTrailPts[idx + 1] = pos.y;
      this.rightTrailPts[idx + 2] = pos.z + 0.6 * PLANE_VISUAL_SCALE;
    }
    this.leftTrail.geometry.attributes.position.needsUpdate = true;
    this.rightTrail.geometry.attributes.position.needsUpdate = true;
    this.trailInitialized = true;
  }

  public syncFromState(state: PlaneState, dt: number): void {
    this.elapsed += dt;
    this.root.position.set(state.pos.x, state.pos.y, state.pos.z);

    // Orient plane: yaw around Y (0 = +X), pitch around local Z (+pitch = nose up), roll around local X (+roll = bank right)
    // Using YZX Euler order matches yaw -> pitch -> roll cleanly for +X forward craft!
    // Rx(+roll) lowers the +Z (right) wing for a right turn; Sprint 4 used -roll and banked outward.
    this._euler.set(state.roll, state.yaw, state.pitch, 'YZX');
    this.root.quaternion.setFromEuler(this._euler);

    // Tactile buoyant wing flutter when riding updrafts or bouncing
    const updraftWobble = state.inUpdraft ? Math.sin(this.elapsed * 16) * 0.06 : 0;
    const bounceSpin = state.bounceTimer > 0 ? Math.sin(state.bounceTimer * 28) * 0.18 : 0;
    this.visualGroup.rotation.x = updraftWobble + bounceSpin;
    this.visualGroup.position.y = state.inUpdraft ? Math.sin(this.elapsed * 11) * 0.06 : 0;

    // Blink gently during post-respawn invulnerability
    if (state.invulnTimer > 0) {
      this.visualGroup.visible = Math.floor(this.elapsed * 14) % 2 === 0;
    } else {
      this.visualGroup.visible = state.alive;
    }

    // Boost glow ring
    const bMat = this.boostGlow.material as THREE.MeshBasicMaterial;
    if (state.boostTimer > 0) {
      bMat.opacity = Math.min(0.85, state.boostTimer * 1.1);
      const pulse = 1 + Math.sin(this.elapsed * 32) * 0.16;
      this.boostGlow.scale.setScalar(pulse);
    } else {
      bMat.opacity = 0;
    }

    // Update world-space wingtip trails
    this.root.updateMatrixWorld(true);
    this._tipL.set(-0.56, 0.24, -0.7).applyMatrix4(this.root.matrixWorld);
    this._tipR.set(-0.56, 0.24, 0.7).applyMatrix4(this.root.matrixWorld);

    if (!this.trailInitialized) {
      this.resetTrails(state.pos);
    }

    // Shift trail points backward
    for (let i = TRAIL_POINTS - 1; i > 0; i--) {
      const dst = i * 3;
      const src = (i - 1) * 3;
      this.leftTrailPts[dst] = this.leftTrailPts[src];
      this.leftTrailPts[dst + 1] = this.leftTrailPts[src + 1];
      this.leftTrailPts[dst + 2] = this.leftTrailPts[src + 2];

      this.rightTrailPts[dst] = this.rightTrailPts[src];
      this.rightTrailPts[dst + 1] = this.rightTrailPts[src + 1];
      this.rightTrailPts[dst + 2] = this.rightTrailPts[src + 2];
    }

    this.leftTrailPts[0] = this._tipL.x;
    this.leftTrailPts[1] = this._tipL.y;
    this.leftTrailPts[2] = this._tipL.z;
    this.rightTrailPts[0] = this._tipR.x;
    this.rightTrailPts[1] = this._tipR.y;
    this.rightTrailPts[2] = this._tipR.z;

    this.leftTrail.geometry.attributes.position.needsUpdate = true;
    this.rightTrail.geometry.attributes.position.needsUpdate = true;

    const trailAlpha = state.boostTimer > 0 ? 0.72 : state.inUpdraft ? 0.56 : 0.3;
    (this.leftTrail.material as THREE.LineBasicMaterial).opacity = trailAlpha;
    (this.rightTrail.material as THREE.LineBasicMaterial).opacity = trailAlpha;
  }
}
