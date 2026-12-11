import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeSeamlessLoop } from '../src/audio/fmAudio.ts';
import { HouseOcclusion } from '../src/render/occlusion.ts';

describe('Sprint 7: wind loop and cutaway shadows', () => {
  it('the wind-bed loop wraps without a jump (audit B23)', () => {
    const n = 4000;
    const data = new Float32Array(n);
    let v = 0;
    for (let i = 0; i < n; i++) {
      v += Math.sin(i * 0.37) * 0.05 + (i % 7) * 0.001; // a wandering signal that does not repeat
      data[i] = v;
    }
    const original = Float32Array.from(data);
    const loopEnd = makeSeamlessLoop(data, 400);
    // The sample played right after the wrap equals what originally followed the loop end.
    expect(data[0]).toBeCloseTo(original[loopEnd], 6);
    // And the step across the wrap is no bigger than a normal step in the signal.
    const wrapStep = Math.abs(data[0] - data[loopEnd - 1]);
    let maxStep = 0;
    for (let i = 1; i < n; i++) maxStep = Math.max(maxStep, Math.abs(original[i] - original[i - 1]));
    expect(wrapStep).toBeLessThanOrEqual(maxStep + 1e-6);
  });

  it('a shadow-casting cutaway piece stays in the scene at opacity 0, so its shadow stays', () => {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 14), new THREE.MeshStandardMaterial());
    rib.castShadow = true;
    rib.position.set(110, 12, 0);
    const plaster = new THREE.Mesh(new THREE.BoxGeometry(26, 0.4, 13), new THREE.MeshStandardMaterial());
    plaster.position.set(13, 8.8, 0);
    const occ = new HouseOcclusion([
      { mesh: rib, kind: 'ceiling' },
      { mesh: plaster, kind: 'ceiling' },
    ]);
    for (let i = 0; i < 90; i++) occ.update(new THREE.Vector3(0, 20, 40), new THREE.Vector3(0, 20, 30), true, 1 / 60);
    expect(rib.visible).toBe(true);
    expect((rib.material as THREE.Material).opacity).toBeLessThan(0.01);
    expect(plaster.visible).toBe(false); // no shadow to keep, so it's dropped entirely
  });
});
