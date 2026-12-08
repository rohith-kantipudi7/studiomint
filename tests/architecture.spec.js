import { test, expect } from '@playwright/test';
import * as THREE from 'three';
import { createArchitecture } from '../src/architecture.js';

function fixture() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(3, 3, 6);
  const material = new THREE.MeshStandardMaterial({ color: '#e3ded1' });
  const architecture = createArchitecture({ scene, getRoomDimensions: () => ({ width: 10, depth: 10, height: 3 }), wallMaterial: material, getCamera: () => camera, requestRender() {} });
  const wall = new THREE.Group(); wall.name = 'Precise partition'; scene.add(wall);
  architecture.registerCustomWall('partition', wall, { length: 4, height: 3, thickness: .15 }, material);
  const rayHit = (x, y) => {
    scene.updateMatrixWorld(true);
    const meshes = []; wall.traverse(object => { if (object.isMesh && !object.material.transparent) meshes.push(object); });
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1), 0, 4);
    return ray.intersectObjects(meshes, false).length > 0;
  };
  return { scene, architecture, wall, rayHit };
}

test('doors form actual wall apertures with a solid header and independently swinging leaf', () => {
  const { architecture, rayHit } = fixture();
  expect(rayHit(0, 1.2)).toBe(true);
  const door = architecture.addOpening('door', { wallId: 'partition', width: 1, height: 2.1, offset: 1.5, angle: 90 });
  expect(rayHit(0, 1.2)).toBe(false);
  expect(rayHit(0, 2.65)).toBe(true);
  expect(rayHit(1.4, 1.2)).toBe(true);
  architecture.updateOpening(door.id, { angle: 0 });
  expect(rayHit(0, 1.2)).toBe(true);
  architecture.removeOpening(door.id);
  expect(architecture.getOpenings('partition')).toHaveLength(0);
  expect(rayHit(0, 1.2)).toBe(true);
  architecture.dispose();
});

test('window openings retain the sill and lintel while removing opaque wall geometry behind the glazing', () => {
  const { architecture, rayHit } = fixture();
  architecture.addOpening('window', { wallId: 'partition', width: 1.6, height: 1.2, sill: .9, offset: 1.2 });
  expect(rayHit(.25, 1.25)).toBe(false);
  expect(rayHit(.25, .5)).toBe(true);
  expect(rayHit(.25, 2.6)).toBe(true);
  expect(() => architecture.addOpening('door', { wallId: 'partition', width: 1, height: 2.1, offset: 1.5 })).toThrow('overlaps');
  architecture.dispose();
});

test('walkthrough collision permits an open doorway and blocks solid walls and a closed door', () => {
  const { architecture } = fixture();
  expect(architecture.isBlocked(new THREE.Vector3(0, 1.6, 0))).toBe(true);
  const door = architecture.addOpening('door', { wallId: 'partition', width: 1, height: 2.1, offset: 1.5, angle: 90 });
  expect(architecture.isBlocked(new THREE.Vector3(0, 1.6, 0))).toBe(false);
  expect(architecture.isBlocked(new THREE.Vector3(1.4, 1.6, 0))).toBe(true);
  architecture.updateOpening(door.id, { angle: 0 });
  expect(architecture.isBlocked(new THREE.Vector3(0, 1.6, 0))).toBe(true);
  expect(architecture.isBlocked(new THREE.Vector3(5, 1.6, 0))).toBe(true);
  architecture.dispose();
});

test('millimetre snaps, exact wall endpoints, and opening metadata survive architecture restoration', () => {
  const { architecture, wall } = fixture();
  wall.position.set(1.125, 0, -.275);
  wall.rotation.y = Math.PI / 2;
  const measured = architecture.getWalls().find(item => item.id === 'partition');
  expect(measured.x1).toBeCloseTo(1.125);
  expect(measured.z1).toBeCloseTo(1.725);
  expect(measured.z2).toBeCloseTo(-2.275);
  const snapped = architecture.snapPoint(new THREE.Vector3(.1234, 0, .6789), { step: .001, threshold: .0001 });
  expect(snapped.point.x).toBe(.123);
  expect(snapped.point.z).toBe(.679);
  const door = architecture.addOpening('door', { wallId: 'partition', width: .925, height: 2.15, offset: .775, angle: 57 });
  const saved = architecture.serialize();
  architecture.removeOpening(door.id);
  architecture.restore(saved);
  const restored = architecture.getOpenings('partition')[0];
  expect(restored.id).toBe(door.id);
  expect(restored.width).toBe(.925);
  expect(restored.offset).toBe(.775);
  expect(restored.angle).toBe(57);
  architecture.dispose();
});
