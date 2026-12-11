import * as THREE from 'three';

/**
 * Cupped 4-triangle leaf-card instanced foliage ported from:
 * JamesIV4/art-pipeline/techniques/threejs-render-stack-and-foliage.md
 *
 * Key pipeline features preserved:
 * 1. Cupped 4-triangle leaf geometry per instance on Fibonacci points over ellipsoid lobes.
 * 2. Per-instance custom shading normal (`aShadeN`) blending 0.8 lobe normal + 0.2 crown normal
 *    projected into leaf-local basis, injected via `onBeforeCompile`.
 * 3. Double-sided without back-face normal flip (`normal *= faceDirection;` stripped).
 * 4. 4-step analytic AO + tint ramp + ~4% warm sunlit accent leaves.
 * 5. Dark inner filler core at 0.72x radii with envMapIntensity = 0.
 * 6. Leaf InstancedMesh tagged `userData.noAO = true` so GTAO never speckles custom normals.
 */

function createCuppedLeafGeometry(leafSize: number): THREE.BufferGeometry {
  const w = leafSize * 0.56;
  const h = leafSize;
  const cup = leafSize * 0.16;

  // 5 vertices forming a gently cupped diamond/spade leaf (4 triangles)
  const positions = new Float32Array([
    0, 0, 0,              // 0: stem base
    -w, h * 0.45, cup,    // 1: left mid (cupped forward)
    w, h * 0.45, cup,     // 2: right mid (cupped forward)
    0, h * 0.52, -cup * 0.35, // 3: midrib center
    0, h, cup * 0.7,      // 4: pointed tip
  ]);

  const indices = [
    0, 1, 3,
    0, 3, 2,
    1, 4, 3,
    3, 4, 2,
  ];

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function createLeafCardMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec3 aShadeN;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 objectNormal = normalize(aShadeN);`
      );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')
    );
  };
  mat.customProgramCacheKey = () => 'art_pipeline_leaf_cards_v1';
  return mat;
}

let sharedLeafMat: THREE.MeshStandardMaterial | null = null;

export interface PottedPlantOptions {
  potMaterial: THREE.Material;
  scale?: number;
  seed?: number;
  leafCount?: number;
}

/**
 * Creates a stylized potted miniature houseplant using instanced cupped leaf cards
 * and a dark inner filler core.
 */
export function createPottedLeafPlant(opts: PottedPlantOptions): THREE.Group {
  const scale = opts.scale ?? 1.0;
  const seed = opts.seed ?? 17;
  const leafCount = opts.leafCount ?? 110;
  const group = new THREE.Group();

  // Terracotta pot + rim + soil
  const potGeom = new THREE.CylinderGeometry(0.42 * scale, 0.3 * scale, 0.62 * scale, 12);
  const pot = new THREE.Mesh(potGeom, opts.potMaterial);
  pot.position.y = 0.31 * scale;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const rimGeom = new THREE.CylinderGeometry(0.46 * scale, 0.44 * scale, 0.1 * scale, 12);
  const rim = new THREE.Mesh(rimGeom, opts.potMaterial);
  rim.position.y = 0.6 * scale;
  rim.castShadow = true;
  group.add(rim);

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.39 * scale, 0.39 * scale, 0.06 * scale, 12),
    new THREE.MeshStandardMaterial({ color: 0x4b3526, roughness: 0.95 })
  );
  soil.position.y = 0.61 * scale;
  group.add(soil);

  // Woody stem
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05 * scale, 0.075 * scale, 0.85 * scale, 7),
    new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.85 })
  );
  stem.position.y = 0.95 * scale;
  stem.castShadow = true;
  group.add(stem);

  // Crown lobes
  const crownCenter = new THREE.Vector3(0, 1.48 * scale, 0);
  const lobes = [
    { c: new THREE.Vector3(0, 1.52 * scale, 0), rx: 0.68 * scale, ry: 0.54 * scale, rz: 0.68 * scale },
    { c: new THREE.Vector3(-0.34 * scale, 1.34 * scale, 0.24 * scale), rx: 0.44 * scale, ry: 0.36 * scale, rz: 0.44 * scale },
    { c: new THREE.Vector3(0.32 * scale, 1.36 * scale, -0.22 * scale), rx: 0.45 * scale, ry: 0.38 * scale, rz: 0.45 * scale },
  ];

  // Dark inner filler core at 0.72x radii (envMapIntensity = 0 per pipeline technique)
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x1d4329,
    roughness: 0.95,
    envMapIntensity: 0,
  });
  for (const lobe of lobes) {
    const core = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), coreMat);
    core.position.copy(lobe.c);
    core.scale.set(lobe.rx * 0.72, lobe.ry * 0.72, lobe.rz * 0.72);
    core.castShadow = true;
    group.add(core);
  }

  // Build cupped leaf instances across Fibonacci points
  if (!sharedLeafMat) {
    sharedLeafMat = createLeafCardMaterial();
  }
  const leafGeom = createCuppedLeafGeometry(0.28 * scale);

  const rampColors = [
    new THREE.Color('#2c6b3f'),
    new THREE.Color('#3b864c'),
    new THREE.Color('#52a357'),
    new THREE.Color('#73be63'),
  ];
  const accentColor = new THREE.Color('#b6d658');

  const matrices: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  const shadeNormals: number[] = [];

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const dummyMat = new THREE.Matrix4();
  const basisX = new THREE.Vector3();
  const basisY = new THREE.Vector3();
  const basisZ = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const lobeN = new THREE.Vector3();
  const crownN = new THREE.Vector3();
  const shadeN = new THREE.Vector3();
  const upRef = new THREE.Vector3(0, 1, 0);

  // Deterministic pseudo-random helper
  const rand = (n: number): number => {
    const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  let idxCounter = 0;
  for (let li = 0; li < lobes.length; li++) {
    const lobe = lobes[li];
    const count = li === 0 ? Math.floor(leafCount * 0.56) : Math.floor(leafCount * 0.22);

    for (let i = 0; i < count; i++) {
      idxCounter++;
      const yUnit = 1 - (i / Math.max(1, count - 1)) * 1.72; // Bias slightly toward upper hemisphere
      const rUnit = Math.sqrt(Math.max(0.01, 1 - yUnit * yUnit));
      const theta = goldenAngle * (i + seed * 13);

      const lx = Math.cos(theta) * rUnit;
      const ly = yUnit;
      const lz = Math.sin(theta) * rUnit;

      pos.set(
        lobe.c.x + lx * lobe.rx,
        lobe.c.y + ly * lobe.ry,
        lobe.c.z + lz * lobe.rz
      );

      // Cull points buried deep inside another lobe
      let buried = false;
      for (let oi = 0; oi < lobes.length; oi++) {
        if (oi === li) continue;
        const o = lobes[oi];
        const dx = (pos.x - o.c.x) / o.rx;
        const dy = (pos.y - o.c.y) / o.ry;
        const dz = (pos.z - o.c.z) / o.rz;
        if (dx * dx + dy * dy + dz * dz < 0.72) {
          buried = true;
          break;
        }
      }
      if (buried) continue;

      lobeN.set(lx / lobe.rx, ly / lobe.ry, lz / lobe.rz).normalize();
      crownN.copy(pos).sub(crownCenter).normalize();
      shadeN.copy(lobeN).multiplyScalar(0.8).addScaledVector(crownN, 0.2).normalize();

      // Build leaf-local orthonormal frame
      basisY.copy(lobeN).addScaledVector(upRef, 0.35).normalize();
      basisX.crossVectors(upRef, basisY);
      if (basisX.lengthSq() < 0.001) basisX.set(1, 0, 0);
      basisX.normalize();
      basisZ.crossVectors(basisX, basisY).normalize();

      // Slight random twist & scale variation
      const s = 0.85 + rand(idxCounter * 3) * 0.35;
      dummyMat.makeBasis(
        basisX.clone().multiplyScalar(s),
        basisY.clone().multiplyScalar(s),
        basisZ.clone().multiplyScalar(s)
      );
      dummyMat.setPosition(pos);
      matrices.push(dummyMat.clone());

      // Project shade normal into leaf's local orthonormal frame (N·X, N·Y, N·Z)
      shadeNormals.push(shadeN.dot(basisX), shadeN.dot(basisY), shadeN.dot(basisZ));

      // Analytic AO + 4-step tint ramp + ~4% accent leaves
      const aoHeight = Math.max(0, Math.min(1, (pos.y - (crownCenter.y - 0.55 * scale)) / (1.1 * scale)));
      const stepIdx = Math.min(3, Math.floor(aoHeight * 3.99));
      const col = rand(idxCounter * 7) < 0.04 ? accentColor.clone() : rampColors[stepIdx].clone();
      const aoScale = 0.74 + aoHeight * 0.28;
      col.multiplyScalar(aoScale);
      colors.push(col);
    }
  }

  const instGeom = leafGeom.clone();
  instGeom.setAttribute(
    'aShadeN',
    new THREE.InstancedBufferAttribute(new Float32Array(shadeNormals), 3)
  );

  const instMesh = new THREE.InstancedMesh(instGeom, sharedLeafMat, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    instMesh.setMatrixAt(i, matrices[i]);
    instMesh.setColorAt(i, colors[i]);
  }
  instMesh.instanceMatrix.needsUpdate = true;
  if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
  instMesh.castShadow = false;
  instMesh.receiveShadow = true;
  // Critical art-pipeline rule: exclude custom-normal leaf cards from GTAO G-buffer!
  instMesh.userData.noAO = true;
  group.add(instMesh);

  return group;
}
