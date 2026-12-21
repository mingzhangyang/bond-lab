import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { getBondCylinderArgs } from './bondGeometry.ts';

test('a pointer on the center line of a bond always hits it', () => {
  const [width, height] = [1440, 900];
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  const raycaster = new THREE.Raycaster();
  const misses: string[] = [];
  // Horizontal bonds on the middle pixel row, oriented like TransformSync does.
  for (let x = -3; x <= 3; x += 0.1) {
    const middle = new THREE.Vector3(x, 0, 0);
    const axis = new THREE.Vector3(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(axis, camera.position.clone().sub(middle)).normalize();
    const front = new THREE.Vector3().crossVectors(side, axis);
    const bond = new THREE.Mesh(new THREE.CylinderGeometry(...getBondCylinderArgs(0.1)));
    bond.position.copy(middle);
    bond.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, axis, front));
    bond.updateMatrixWorld();
    const center = Math.round((middle.clone().project(camera).x + 1) * width / 2);
    for (let offset = -10; offset <= 10; offset++) {
      raycaster.setFromCamera(new THREE.Vector2((center + offset) / width * 2 - 1, 0), camera);
      if (raycaster.intersectObject(bond).length === 0) misses.push(`${x.toFixed(1)}${offset}px`);
    }
  }
  assert.deepEqual(misses, []);
});
