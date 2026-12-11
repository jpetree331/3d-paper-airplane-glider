import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { HouseOcclusion } from '../src/render/occlusion.ts';

function box(kind: 'divider' | 'ceiling' | 'front' | 'back', w: number, h: number, d: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial());
  mesh.position.set(x, y, z);
  return { mesh, kind };
}

describe('Camera occlusion (Sprint 5)', () => {
  it('spring arm stops short of a wall between the plane and the desired camera spot', () => {
    // Wall at x = 26 (0.52 thick), plane at x = 27, desired camera at x = 24.
    const wall = box('divider', 0.52, 9, 4, 26, 4.5, 4);
    const occ = new HouseOcclusion([wall]);
    const out = new THREE.Vector3();
    const allowed = occ.resolveSpringArm(new THREE.Vector3(27, 4.5, 4), new THREE.Vector3(24, 4.5, 4), out);
    expect(allowed).toBeLessThan(1);
    expect(out.x).toBeGreaterThan(26.26); // stays on the plane's side of the wall
  });

  it('spring arm keeps full length when the view is clear', () => {
    const wall = box('divider', 0.52, 9, 4, 26, 4.5, 10);
    const occ = new HouseOcclusion([wall]);
    const out = new THREE.Vector3();
    const allowed = occ.resolveSpringArm(new THREE.Vector3(27, 4.5, 0), new THREE.Vector3(24, 4.5, 0), out);
    expect(allowed).toBeCloseTo(3, 5);
  });

  it('fades a wall that blocks the line of sight, and restores it when clear', () => {
    const wall = box('divider', 0.52, 9, 4, 26, 4.5, 0);
    const occ = new HouseOcclusion([wall]);
    const mat = wall.mesh.material as THREE.Material;
    const cam = new THREE.Vector3(24, 4.5, 0);
    const plane = new THREE.Vector3(28, 4.5, 0);
    for (let i = 0; i < 60; i++) occ.update(cam, plane, false, 1 / 60);
    expect(mat.opacity).toBeLessThan(0.3);
    expect(mat.alphaHash).toBe(true);
    expect(wall.mesh.userData.noAO).toBe(true);

    cam.set(24, 4.5, 8); // line of sight now passes beside the wall
    plane.set(28, 4.5, 8);
    for (let i = 0; i < 60; i++) occ.update(cam, plane, false, 1 / 60);
    expect(mat.opacity).toBe(1);
    expect(wall.mesh.userData.noAO).toBe(false);
  });

  it('dollhouse views cut away ceilings and front walls but keep dividers and back walls', () => {
    const ceiling = box('ceiling', 26, 0.4, 13, 13, 8.8, 0);
    const front = box('front', 26, 8, 0.44, 13, 4, 6.7);
    const divider = box('divider', 0.52, 9, 4, 26, 4.5, -20);
    const back = box('back', 26, 8, 0.44, 13, 4, -6.7);
    const occ = new HouseOcclusion([ceiling, front, divider, back]);
    const cam = new THREE.Vector3(13, 5, 40);
    const focus = new THREE.Vector3(13, 5, 30); // nothing in between
    for (let i = 0; i < 60; i++) occ.update(cam, focus, true, 1 / 60);
    expect(ceiling.mesh.visible).toBe(false);
    expect(front.mesh.visible).toBe(false);
    expect(divider.mesh.visible).toBe(true);
    expect(back.mesh.visible).toBe(true);
    // Back walls are never given a fading material instance.
    expect((back.mesh.material as THREE.Material).alphaHash).toBe(false);
  });

  it('fading one wall never fades another wall that shared its material', () => {
    const shared = new THREE.MeshStandardMaterial();
    const a = { mesh: new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 4), shared), kind: 'divider' as const };
    const b = { mesh: new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 4), shared), kind: 'divider' as const };
    a.mesh.position.set(26, 4.5, 0);
    b.mesh.position.set(54, 4.5, 0);
    const occ = new HouseOcclusion([a, b]);
    for (let i = 0; i < 60; i++) occ.update(new THREE.Vector3(24, 4.5, 0), new THREE.Vector3(28, 4.5, 0), false, 1 / 60);
    expect((a.mesh.material as THREE.Material).opacity).toBeLessThan(0.3);
    expect((b.mesh.material as THREE.Material).opacity).toBe(1);
  });
});
