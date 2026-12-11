import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Faithful Three.js port of the JamesIV4/art-pipeline render stack:
 *   EffectComposer on HalfFloatType MSAA 4x render target
 *   1. RenderPass
 *   2. GTAOPass (radius 0.8, distanceExponent 1.4, thickness 1.2, scale 1.15, 16 samples,
 *                Poisson denoise radius 6, with _overrideVisibility skipping userData.noAO)
 *   3. UnrealBloomPass (strength 0.28, radius 0.45, threshold 1.0 on HDR buffer)
 *   4. OutputPass (NeutralToneMapping + sRGB)
 *   5. Finish ShaderPass (sharpen 0.27, aspect-correct vignette, saturation 1.12, IGN dither ±0.5/255)
 */

const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSharpen: { value: 0.27 },
    uVignetteStrength: { value: 0.26 },
    uVignetteRadius: { value: 1.0 },
    uVignetteSoftness: { value: 0.45 },
    uSaturation: { value: 1.12 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSharpen;
    uniform float uVignetteStrength;
    uniform float uVignetteRadius;
    uniform float uVignetteSoftness;
    uniform float uSaturation;
    varying vec2 vUv;

    // Interleaved gradient noise (Jimenez) for banding-free +-0.5/255 dither
    float ign(vec2 fragCoord) {
      vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
      return fract(magic.z * fract(dot(fragCoord, magic.xy)));
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 c = base.rgb;

      // 4-tap unsharp mask matching art-pipeline sharpen 0.27
      if (uSharpen > 0.001) {
        vec3 blur = 0.25 * (
          texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb +
          texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb +
          texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb +
          texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb
        );
        c += (c - blur) * uSharpen;
      }

      // Gentle saturation boost (1.12) to keep paper & sunlit wood vibrant
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, uSaturation);

      // Aspect-correct soft vignette, 1.0 at the corners (art-pipeline post_fx.gdshader:
      // (uv-0.5)*vec2(aspect,1)). Sprint 4's version reduced to an ellipse stretched to the
      // screen. smoothstep edges in ascending order (reversed edges are undefined in GLSL).
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
      float dist = length(p) / length(vec2(aspect, 1.0) * 0.5);
      float vig = 1.0 - smoothstep(uVignetteRadius - uVignetteSoftness, uVignetteRadius, dist);
      c *= mix(1.0 - uVignetteStrength, 1.0, vig);

      // Interleaved gradient noise anti-banding dither (+-0.5/255)
      float dither = (ign(gl_FragCoord.xy) - 0.5) / 255.0;
      c = clamp(c + dither, 0.0, 1.0);

      gl_FragColor = vec4(c, base.a);
    }
  `,
};

/**
 * Device-pixel-ratio cap. Two 4x-MSAA HalfFloat targets plus full-res GTAO at dpr 2 cost
 * ~330 MB on a 1440x900 laptop (audit C6); 1.5 keeps edges crisp at ~56% of that.
 */
const MAX_PIXEL_RATIO = 1.5;

export interface PipelineToggles {
  gtao: boolean;
  bloom: boolean;
  finish: boolean;
}

export class ArtPipelineRenderStack {
  public readonly composer: EffectComposer;
  public readonly renderPass: RenderPass;
  public readonly gtaoPass: GTAOPass;
  public readonly bloomPass: UnrealBloomPass;
  public readonly outputPass: OutputPass;
  public readonly finishPass: ShaderPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer = renderer;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);

    // HDR HalfFloatType + MSAA 4x render target
    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.floor(width * dpr),
      Math.floor(height * dpr),
      {
        type: THREE.HalfFloatType,
        samples: 4,
      }
    );

    this.composer = new EffectComposer(renderer, this.renderTarget);

    // 1. Core scene render pass
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // 2. GTAO pass with art-pipeline parameters & userData.noAO exclusion
    this.gtaoPass = new GTAOPass(scene, camera, width, height);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.8,
      distanceExponent: 1.4,
      thickness: 1.2,
      scale: 1.15,
      samples: 16,
      distanceFallOff: 1.0,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      radiusExponent: 1,
      rings: 2,
      samples: 16,
    });
    this.patchGtaoSkipNoAO(scene);
    this.composer.addPass(this.gtaoPass);

    // 3. Selective HDR Bloom (threshold 1.0 so ONLY emissiveIntensity > 1.0 glows!)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.45, 1.0);
    this.composer.addPass(this.bloomPass);

    // 4. NeutralToneMapping + sRGB OutputPass
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // 5. Final crisp finish pass (sharpen + vignette + saturation + IGN dither)
    this.finishPass = new ShaderPass(FinishShader);
    this.finishPass.uniforms.uResolution.value.set(width * dpr, height * dpr);
    this.composer.addPass(this.finishPass);

    // Critical art-pipeline gotcha fix: call setSize(cssW, cssH) immediately after building composer!
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
  }

  /**
   * Wraps GTAOPass visibility override so transparent airflow ribbons, dust motes,
   * guide trails, and custom-normal leaf cards (`userData.noAO = true`) never speckle AO.
   * Supports both Three.js r170 (`overrideVisibility`/`restoreVisibility`) and r180+
   * (`_overrideVisibility`/`_restoreVisibility`).
   */
  private patchGtaoSkipNoAO(scene: THREE.Scene): void {
    const passAny = this.gtaoPass as unknown as Record<string, (() => void) | undefined>;
    const overrideKey =
      typeof passAny.overrideVisibility === 'function'
        ? 'overrideVisibility'
        : '_overrideVisibility';
    const restoreKey =
      typeof passAny.restoreVisibility === 'function'
        ? 'restoreVisibility'
        : '_restoreVisibility';

    const hiddenForAO: THREE.Object3D[] = [];
    const origOverride = passAny[overrideKey]?.bind(this.gtaoPass);
    const origRestore = passAny[restoreKey]?.bind(this.gtaoPass);

    if (origOverride && origRestore) {
      passAny[overrideKey] = () => {
        origOverride();
        hiddenForAO.length = 0;
        scene.traverse((obj) => {
          if (obj.visible && obj.userData?.noAO) {
            obj.visible = false;
            hiddenForAO.push(obj);
          }
        });
      };
      passAny[restoreKey] = () => {
        for (let i = 0; i < hiddenForAO.length; i++) {
          hiddenForAO[i].visible = true;
        }
        hiddenForAO.length = 0;
        origRestore();
      };
    }
  }

  public setToggles(toggles: Partial<PipelineToggles>): void {
    if (typeof toggles.gtao === 'boolean') this.gtaoPass.enabled = toggles.gtao;
    if (typeof toggles.bloom === 'boolean') this.bloomPass.enabled = toggles.bloom;
    if (typeof toggles.finish === 'boolean') this.finishPass.enabled = toggles.finish;
  }

  public getToggles(): PipelineToggles {
    return {
      gtao: this.gtaoPass.enabled,
      bloom: this.bloomPass.enabled,
      finish: this.finishPass.enabled,
    };
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.finishPass.uniforms.uResolution.value.set(w * dpr, h * dpr);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.gtaoPass.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
