import * as THREE from 'three';

export interface ArrowAtom {
  position: THREE.Vector3;
  radius: number;
}

export interface DipoleArrowPlacement {
  center: THREE.Vector3;
  /** Crossed chemistry arrow from the positive to the negative end. */
  direction: THREE.Vector3;
  /** Full length, `scale` included. */
  length: number;
  scale: number;
  /** Which way the arrow is moved off the molecule; pass it back in to stay there. */
  side: THREE.Vector3;
}

const CLEARANCE = 0.35;
const MIN_LENGTH = 1;
const MAX_LENGTH = 2.4;
const LENGTH_PER_DIPOLE = 0.5;
const UNSCALED_MOLECULE_RADIUS = 2.5;
const MAX_SCALE = 2.5;

/** Radius around the orbit center that the camera must keep in view; 0 while hidden. */
export const dipoleArrowBounds = { radius: 0 };

/**
 * Puts the arrow parallel to the dipole but beside the molecule's outline as seen
 * by the camera, because an arrow through the middle would hide atoms and bonds.
 */
export function getDipoleArrowPlacement(
  atoms: readonly ArrowAtom[],
  dipole: THREE.Vector3Like,
  camera: THREE.Camera,
  previousSide: THREE.Vector3 | null,
): DipoleArrowPlacement {
  const direction = new THREE.Vector3().copy(dipole);
  const baseLength = Math.min(MAX_LENGTH, MIN_LENGTH + direction.length() * LENGTH_PER_DIPOLE);
  direction.normalize();
  const centroid = new THREE.Vector3();
  for (const atom of atoms) centroid.addScaledVector(atom.position, 1 / atoms.length);
  const moleculeRadius = Math.max(...atoms.map(({ position, radius }) => position.distanceTo(centroid) + radius));
  const scale = THREE.MathUtils.clamp(moleculeRadius / UNSCALED_MOLECULE_RADIUS, 1, MAX_SCALE);
  const length = baseLength * scale;

  const view = new THREE.Vector3().subVectors(centroid, camera.position);
  const distance = view.length();
  view.divideScalar(distance);
  const side = new THREE.Vector3().crossVectors(direction, view);
  // Seen end-on, any side is as good as another.
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0).applyQuaternion(camera.quaternion);
  side.normalize();

  // How far the outline reaches to either side, measured at the centroid's depth.
  const offset = new THREE.Vector3();
  const reach = (sign: number) => Math.max(...atoms.map(({ position, radius }) => {
    offset.subVectors(position, camera.position);
    const depth = Math.max(0.1, offset.dot(view) - radius);
    return (offset.dot(side) * sign + radius) * distance / depth;
  }));
  const flip = previousSide ? side.dot(previousSide) < 0 : reach(-1) < reach(1);
  if (flip) side.negate();
  // The far end of a slanted arrow is drawn closer to the middle of the view.
  const slant = 1 + length / 2 * Math.abs(direction.dot(view)) / distance;
  const center = centroid.addScaledVector(side, (reach(1) + CLEARANCE * scale) * slant);
  return { center, direction, length, scale, side };
}
