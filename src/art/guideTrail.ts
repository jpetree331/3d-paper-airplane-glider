import * as THREE from 'three';
import type { Vec3 } from '../sim/types.ts';

/**
 * Swirling translucent wind-guide ribbon adapted from:
 * JamesIV4/art-pipeline/techniques/magic-guide-trail.md
 *
 * - 3 camera-facing ribbon strands orbiting a Catmull-Rom spline along the house's flight path.
 * - Uses Hoskins sine-free hash2 noise + mod(uTime, 600.0) to prevent long-session precision artifacts.
 * - Near-camera fade prevents obscuring the player's view.
 * - Marked `userData.noAO = true` so GTAOPass skips it.
 */
export class WindGuideRibbon {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private elapsed = 0;

  constructor(waypoints: Vec3[]) {
    const curve = new THREE.CatmullRomCurve3(
      waypoints.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
      false,
      'centripetal',
      0.5
    );

    const totalLen = curve.getLength();
    const samples = Math.max(80, Math.floor(totalLen / 0.45));
    const strands = 3;

    const positions: number[] = [];
    const tangents: number[] = [];
    const uvs: number[] = [];
    const strandData: number[] = []; // (strandIndex, fractionAlongPath)
    const indices: number[] = [];

    let vertexCursor = 0;

    for (let s = 0; s < strands; s++) {
      for (let i = 0; i <= samples; i++) {
        const frac = i / samples;
        const pt = curve.getPointAt(frac);
        const tan = curve.getTangentAt(frac).normalize();
        const dist = frac * totalLen;

        // Emit pair of vertices at centerline (expanded in vertex shader perpendicular to view & tangent)
        for (let side = 0; side <= 1; side++) {
          positions.push(pt.x, pt.y, pt.z);
          tangents.push(tan.x, tan.y, tan.z);
          uvs.push(dist, side);
          strandData.push(s, frac);
        }

        if (i < samples) {
          const base = vertexCursor + i * 2;
          indices.push(base, base + 2, base + 1);
          indices.push(base + 1, base + 2, base + 3);
        }
      }
      vertexCursor += (samples + 1) * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('aTangent', new THREE.Float32BufferAttribute(tangents, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setAttribute('aStrand', new THREE.Float32BufferAttribute(strandData, 2));
    geom.setIndex(indices);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.34 },
        uColorA: { value: new THREE.Color('#6fd6ff') },
        uColorB: { value: new THREE.Color('#ffe08c') },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aTangent;
        attribute vec2 aStrand;
        uniform float uTime;
        varying vec2 vUv;
        varying float vFrac;
        varying float vNearFade;

        void main() {
          vUv = uv;
          vFrac = aStrand.y;
          float strand = aStrand.x;
          float t = mod(uTime, 600.0);

          vec3 tanDir = normalize(aTangent);
          vec3 upRef = abs(tanDir.y) > 0.92 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
          vec3 rightVec = normalize(cross(tanDir, upRef));
          vec3 normalVec = normalize(cross(rightVec, tanDir));

          // Orbiting wispy strand offset around path centerline
          float th = uv.x * 0.45 + strand * 2.094 + t * (1.2 + 0.25 * strand);
          float swirlR = 0.26 * (0.65 + 0.35 * strand);
          vec3 worldCenter = position
            + rightVec * (cos(th) * swirlR)
            + normalVec * (sin(th) * swirlR + sin(uv.x * 0.35 + t) * 0.08);

          vec3 toCam = cameraPosition - worldCenter;
          float camDist = length(toCam);
          vNearFade = smoothstep(2.6, 8.2, camDist);

          vec3 sideDir = normalize(cross(toCam, tanDir));
          float halfWidth = 0.32 * (0.55 + 0.25 * strand);
          vec3 worldPos = worldCenter + sideDir * ((uv.y - 0.5) * 2.0 * halfWidth);

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;
        varying float vFrac;
        varying float vNearFade;

        // Sine-free Hoskins hash2 (art-pipeline gotcha fix for long paths!)
        float hash2(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.55;
          for (int i = 0; i < 3; i++) {
            v += a * valueNoise(p);
            p = p * 2.03 + vec2(13.7, 7.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float t = mod(uTime, 600.0);
          float x = (vUv.y - 0.5) * 2.0;
          float across = exp(-x * x * 3.0) * pow(max(0.0, 1.0 - x * x), 1.5);

          float billow = fbm(vec2(vUv.x * 0.35 - t * 1.45, vUv.y * 1.8));
          float curl = fbm(vec2(vUv.x * 0.85 - t * 2.2, vUv.y * 3.2 + 4.1));

          float density = smoothstep(0.28, 0.92, billow * 0.72 + curl * 0.45);
          density = density * density;

          float endFade = smoothstep(0.0, 0.05, vFrac) * (1.0 - smoothstep(0.94, 1.0, vFrac));
          float alpha = across * density * endFade * vNearFade * uOpacity;
          if (alpha < 0.008) discard;

          vec3 col = mix(uColorA, uColorB, clamp(curl * 1.25, 0.0, 1.0)) * 1.35;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geom, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
  }

  public setIntensity(opacity: number): void {
    this.material.uniforms.uOpacity.value = opacity;
    this.mesh.visible = opacity > 0.01;
  }

  public update(dt: number): void {
    this.elapsed = (this.elapsed + dt) % 600;
    this.material.uniforms.uTime.value = this.elapsed;
  }
}
