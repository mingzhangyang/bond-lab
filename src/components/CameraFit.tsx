import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { DEFAULT_CAMERA_DISTANCE, getFitDistance } from '../cameraFit';
import { dipoleArrowBounds } from '../dipoleArrow';
import { getAtomSceneRadius } from '../molecularGeometry';
import { atomPositions } from '../physics';
import { prefersReducedMotion } from '../motion';
import { useStore } from '../store';

const FOLLOW_RATE = 4;
const SETTLED = 0.02;

/**
 * Backs the camera away as a molecule outgrows the view. It never moves closer
 * on its own, except to start over on an empty scene, and it yields to manual
 * zoom until another atom is added.
 */
export function CameraFit() {
  const atomCountRef = useRef(0);
  const lastDistanceRef = useRef<number | null>(null);
  const yieldedRef = useRef(false);

  useFrame(({ camera, size }, delta) => {
    const { atoms, draggedAtom, rotatingBond } = useStore.getState();
    const distance = camera.position.length();
    const lastDistance = lastDistanceRef.current ?? distance;
    if (Math.abs(distance - lastDistance) > 0.01) yieldedRef.current = true;
    if (atoms.length > atomCountRef.current || atoms.length === 0) {
      // Clearing the scene resets the view; zooming an empty scene is still allowed.
      if (atoms.length > 0 || atomCountRef.current > 0) yieldedRef.current = false;
    }
    atomCountRef.current = atoms.length;
    lastDistanceRef.current = distance;
    if (yieldedRef.current || draggedAtom !== null || rotatingBond !== null) return;

    let radius = dipoleArrowBounds.radius;
    for (const atom of atoms) {
      const position = atomPositions[atom.id];
      if (position) radius = Math.max(radius, position.length() + getAtomSceneRadius(atom.element));
    }
    const target = atoms.length === 0 ? DEFAULT_CAMERA_DISTANCE : Math.max(distance, getFitDistance({
      radius,
      width: size.width,
      height: size.height,
      fovDeg: (camera as PerspectiveCamera).fov,
    }));
    if (Math.abs(target - distance) < SETTLED) return;

    const next = prefersReducedMotion()
      ? target
      : distance + (target - distance) * (1 - Math.exp(-FOLLOW_RATE * Math.min(delta, 0.1)));
    camera.position.setLength(next);
    lastDistanceRef.current = next;
  });

  return null;
}
