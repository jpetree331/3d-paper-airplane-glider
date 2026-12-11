import * as THREE from 'three';
import type { LightingPresetId } from '../sim/types.ts';

export interface LightingPreset {
  id: LightingPresetId;
  label: string;
  swatch: string;
  sunColor: string;
  sunIntensity: number;
  /** Azimuth in degrees (right-shoulder ~62-80 deg lights facades & casts crisp diagonal shadows) */
  sunAzimuthDeg: number;
  /** Elevation in degrees */
  sunElevationDeg: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  sunDiscColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  envIntensity: number;
  /** Global multiplier for registered emissive interior lamps, embers, and lanterns */
  lampGlowMultiplier: number;
  sunbeamOpacity: number;
  exposure: number;
}

/**
 * Single central lighting table (art-pipeline invariant: no per-object brightness hacks).
 */
export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPreset> = {
  morning: {
    id: 'morning',
    label: 'Sunny Morning',
    swatch: '#ffe9a8',
    sunColor: '#fff3d6',
    sunIntensity: 2.85,
    sunAzimuthDeg: 64,
    sunElevationDeg: 45,
    hemiSky: '#a4d3ff',
    hemiGround: '#d8ba93',
    hemiIntensity: 1.05,
    skyTop: '#5caef0',
    skyHorizon: '#dff2ff',
    skyBottom: '#f2e4c9',
    sunDiscColor: '#fff9e6',
    fogColor: '#d9eeff',
    fogNear: 68,
    fogFar: 185,
    envIntensity: 0.28,
    lampGlowMultiplier: 0.6,
    sunbeamOpacity: 0.14,
    exposure: 1.02,
  },
  afternoon: {
    id: 'afternoon',
    label: 'Golden Afternoon',
    swatch: '#f6b85c',
    sunColor: '#ffd796',
    sunIntensity: 3.05,
    sunAzimuthDeg: 72,
    sunElevationDeg: 33,
    hemiSky: '#8cb8e8',
    hemiGround: '#c99766',
    hemiIntensity: 0.96,
    skyTop: '#4e8fd6',
    skyHorizon: '#ffe2b3',
    skyBottom: '#d9a473',
    sunDiscColor: '#fff0bd',
    fogColor: '#f5d9b2',
    fogNear: 64,
    fogFar: 175,
    envIntensity: 0.27,
    lampGlowMultiplier: 1.35,
    sunbeamOpacity: 0.19,
    exposure: 1.0,
  },
  sunset: {
    id: 'sunset',
    label: 'Cozy Sunset',
    swatch: '#e87752',
    sunColor: '#ff9657',
    sunIntensity: 2.55,
    sunAzimuthDeg: 80,
    sunElevationDeg: 22,
    hemiSky: '#6882c7',
    hemiGround: '#875b4b',
    hemiIntensity: 0.9,
    skyTop: '#2e457d',
    skyHorizon: '#f29868',
    skyBottom: '#69474d',
    sunDiscColor: '#ffd089',
    fogColor: '#c98574',
    fogNear: 60,
    fogFar: 165,
    envIntensity: 0.26,
    lampGlowMultiplier: 2.45,
    sunbeamOpacity: 0.22,
    exposure: 0.98,
  },
};

export const LIGHTING_PRESET_ORDER: LightingPresetId[] = ['morning', 'afternoon', 'sunset'];

export interface EmissiveEntry {
  material: THREE.MeshStandardMaterial;
  baseIntensity: number;
  kind: 'lamp' | 'ember' | 'pickup';
}

export class LightingRig {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly skyDome: THREE.Mesh;
  public readonly sunDir = new THREE.Vector3();

  private readonly skyMat: THREE.ShaderMaterial;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envScene: THREE.Scene;
  private readonly envDome: THREE.Mesh;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;
  private readonly emissives: EmissiveEntry[] = [];
  private readonly sunbeams: THREE.MeshBasicMaterial[] = [];
  private currentPreset: LightingPreset = LIGHTING_PRESETS.morning;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.sunLight = new THREE.DirectionalLight(0xfff3d6, 2.85);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.032;
    this.sunLight.shadow.radius = 2.5;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 95;
    const d = 22;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xa4d3ff, 0xd8ba93, 1.05);
    scene.add(this.hemiLight);

    this.skyMat = this.createSkyShaderMaterial();
    const skyGeom = new THREE.SphereGeometry(240, 28, 18);
    this.skyDome = new THREE.Mesh(skyGeom, this.skyMat);
    this.skyDome.userData.noAO = true;
    scene.add(this.skyDome);

    // Separate mini sky scene for PMREM reflection generation
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.envScene = new THREE.Scene();
    this.envDome = new THREE.Mesh(new THREE.SphereGeometry(24, 16, 12), this.skyMat);
    this.envScene.add(this.envDome);
  }

  private createSkyShaderMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#5caef0') },
        uHorizonColor: { value: new THREE.Color('#dff2ff') },
        uBottomColor: { value: new THREE.Color('#f2e4c9') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
        uSunColor: { value: new THREE.Color('#fff9e6') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 col = h >= 0.0
            ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.58))
            : mix(uHorizonColor, uBottomColor, pow(clamp(-h, 0.0, 1.0), 0.7));

          float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 24.0) * 0.45;
          col += uSunColor * smoothstep(0.996, 0.9994, sunAmt) * 1.1;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  public registerEmissive(
    material: THREE.MeshStandardMaterial,
    baseIntensity: number,
    kind: EmissiveEntry['kind']
  ): void {
    this.emissives.push({ material, baseIntensity, kind });
    this.applyEmissiveScale({ material, baseIntensity, kind });
  }

  public registerSunbeam(material: THREE.MeshBasicMaterial): void {
    this.sunbeams.push(material);
    material.opacity = this.currentPreset.sunbeamOpacity;
  }

  private applyEmissiveScale(entry: EmissiveEntry): void {
    if (entry.kind === 'lamp') {
      entry.material.emissiveIntensity = entry.baseIntensity * this.currentPreset.lampGlowMultiplier;
    } else if (entry.kind === 'ember') {
      entry.material.emissiveIntensity =
        entry.baseIntensity * (0.85 + this.currentPreset.lampGlowMultiplier * 0.45);
    } else {
      entry.material.emissiveIntensity = entry.baseIntensity;
    }
  }

  public applyPreset(
    presetId: LightingPresetId,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene
  ): void {
    const p = LIGHTING_PRESETS[presetId];
    this.currentPreset = p;

    const az = THREE.MathUtils.degToRad(p.sunAzimuthDeg);
    const el = THREE.MathUtils.degToRad(p.sunElevationDeg);
    this.sunDir
      .set(
        Math.cos(el) * Math.cos(az),
        Math.sin(el),
        Math.cos(el) * Math.sin(az)
      )
      .normalize();

    this.sunLight.color.set(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;

    this.hemiLight.color.set(p.hemiSky);
    this.hemiLight.groundColor.set(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;

    this.skyMat.uniforms.uTopColor.value.set(p.skyTop);
    this.skyMat.uniforms.uHorizonColor.value.set(p.skyHorizon);
    this.skyMat.uniforms.uBottomColor.value.set(p.skyBottom);
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMat.uniforms.uSunColor.value.set(p.sunDiscColor);

    scene.fog = new THREE.Fog(p.fogColor, p.fogNear, p.fogFar);
    renderer.toneMappingExposure = p.exposure;

    // Rebuild PMREM reflection map from procedural sky dome
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
    }
    this.currentEnvRT = this.pmremGenerator.fromScene(this.envScene, 0.04);
    scene.environment = this.currentEnvRT.texture;
    scene.environmentIntensity = p.envIntensity;

    for (const entry of this.emissives) {
      this.applyEmissiveScale(entry);
    }
    for (const beam of this.sunbeams) {
      beam.opacity = p.sunbeamOpacity;
      beam.color.set(p.sunColor);
    }
  }

  /**
   * Keeps the tight directional shadow frustum centered around the plane's active room
   * and keeps the sky dome centered around the camera.
   */
  public trackFocus(focusX: number, focusY: number, focusZ: number, cameraPos: THREE.Vector3): void {
    // Snap target slightly to texel grid to prevent shadow swimming
    const snap = 0.25;
    const tx = Math.round(focusX / snap) * snap;
    const ty = Math.round(focusY / snap) * snap;
    const tz = Math.round(focusZ / snap) * snap;

    this.sunLight.target.position.set(tx, ty, tz);
    this.sunLight.position
      .set(tx, ty, tz)
      .addScaledVector(this.sunDir, 36);
    this.skyDome.position.copy(cameraPos);
  }

  public getPreset(): LightingPreset {
    return this.currentPreset;
  }

  public dispose(): void {
    this.currentEnvRT?.dispose();
    this.pmremGenerator.dispose();
  }
}
