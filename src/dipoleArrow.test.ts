import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { getDipoleArrowPlacement, type ArrowAtom } from './dipoleArrow.ts';

const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function lookFrom(position: THREE.Vector3) {
  const camera = new THREE.PerspectiveCamera(45, 1.6, 0.1, 1000);
  camera.position.copy(position);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

const WATER: ArrowAtom[] = [
  { position: vec(0, 0.4, 0), radius: 0.46 },
  { position: vec(1.1, -0.45, 0), radius: 0.36 },
  { position: vec(-1.1, -0.45, 0), radius: 0.36 },
];

/** Smallest gap, in radians, between the arrow's axis and the atoms as the camera sees them. */
function getApparentGap(atoms: ArrowAtom[], camera: THREE.Camera, center: THREE.Vector3, along: THREE.Vector3) {
  let gap = Infinity;
  for (let t = -0.5; t <= 0.5; t += 0.05) {
    const ray = center.clone().addScaledVector(along, t).sub(camera.position);
    for (const atom of atoms) {
      const toAtom = atom.position.clone().sub(camera.position);
      gap = Math.min(gap, ray.angleTo(toAtom) - Math.asin(atom.radius / toAtom.length()));
    }
  }
  return gap;
}

test('the arrow runs along the dipole and never covers an atom, from any side', () => {
  const dipole = vec(0, 1.5, 0);
  for (let azimuth = 0; azimuth < 360; azimuth += 15) {
    for (let elevation = -75; elevation <= 75; elevation += 15) {
      const camera = lookFrom(new THREE.Vector3().setFromSphericalCoords(
        10, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth),
      ));
      const { center, direction, length } = getDipoleArrowPlacement(WATER, dipole, camera, null);
      assert.ok(direction.distanceTo(vec(0, 1, 0)) < 1e-9);
      assert.ok(getApparentGap(WATER, camera, center, direction.clone().multiplyScalar(length)) > 0.008);
    }
  }
});

test('the arrow stays on its side of the molecule while the camera moves', () => {
  let side: THREE.Vector3 | null = null;
  let previous: THREE.Vector3 | null = null;
  for (let azimuth = 0; azimuth < 360; azimuth += 2) {
    const camera = lookFrom(new THREE.Vector3().setFromSphericalCoords(10, 1.4, THREE.MathUtils.degToRad(azimuth)));
    const placement = getDipoleArrowPlacement(WATER, vec(0, 1, 0), camera, side);
    side = placement.side;
    if (previous) assert.ok(placement.center.distanceTo(previous) < 0.3, `jump at ${azimuth}`);
    previous = placement.center;
  }
});

test('a dipole that points at the viewer still has a finite placement', () => {
  const placement = getDipoleArrowPlacement(WATER, vec(0, 0, 2), lookFrom(vec(0, 0, 10)), null);
  assert.ok(Number.isFinite(placement.center.length()) && placement.side.length() > 0.99);
});

test('a stronger dipole draws a longer arrow, within bounds', () => {
  const camera = lookFrom(vec(0, 0, 10));
  const lengths = [0.1, 1, 2, 50].map((size) => getDipoleArrowPlacement(WATER, vec(0, size, 0), camera, null).length);
  assert.ok(lengths[0] < lengths[1] && lengths[1] < lengths[2]);
  assert.ok(lengths[0] >= 1 && lengths[3] <= 2.4);
});

test('the arrow grows with the molecule, because the camera backs away from a large one', () => {
  const camera = lookFrom(vec(0, 0, 25));
  const large = WATER.map(({ position, radius }) => ({ position: position.clone().multiplyScalar(5), radius }));
  const small = getDipoleArrowPlacement(WATER, vec(0, 1, 0), camera, null);
  const big = getDipoleArrowPlacement(large, vec(0, 1, 0), camera, null);
  assert.equal(small.scale, 1);
  assert.ok(big.scale > 1.5 && big.scale <= 2.5);
  assert.ok(Math.abs(big.length / big.scale - small.length) < 1e-9);
  assert.ok(getApparentGap(large, camera, big.center, big.direction.clone().multiplyScalar(big.length)) > 0.008);
});
