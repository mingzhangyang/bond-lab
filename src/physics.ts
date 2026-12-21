import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useStore } from './store';
import { computeBondPlacement } from './bondPlacement';
import { getAtomSceneRadius } from './molecularGeometry';
import { SOLVER_STEP_SEC, createSolverModel, findSpawnPosition, stepSolver } from './moleculeSolver';
import { getPhysicsSceneState, resetPhysicsSceneState } from './physicsState';

const physicsState = getPhysicsSceneState();
export const atomPositions = physicsState.atomPositions;
export const atomVelocities = physicsState.atomVelocities;
export const lonePairs = physicsState.lonePairs;
const atomMeshRefs = physicsState.atomMeshRefs;
const bondGroupRefs = physicsState.bondGroupRefs;

/** Reference length for drag-to-bond proximity; real bonds use their own length. */
export const IDEAL_BOND_LENGTH = 2.0;
const MIN_DIST = 0.001;
const BOND_OVERLAP = 0.08;
// Slow devices catch up in several fixed steps; only a stalled tab loses time.
const MAX_FRAME_DELTA_SEC = 0.25;
const POSITION_EMIT_INTERVAL_SEC = 0.1;

let atomPositionVersion = 0;
const atomPositionListeners = new Set<() => void>();

function emitAtomPositionChange(): void {
  atomPositionVersion++;
  for (const listener of atomPositionListeners) {
    listener();
  }
}

export function notifyAtomPositionsChanged(): void {
  emitAtomPositionChange();
}

export function getAtomPositionVersion(): number {
  return atomPositionVersion;
}

export function subscribeToAtomPositionChanges(listener: () => void): () => void {
  atomPositionListeners.add(listener);
  return () => {
    atomPositionListeners.delete(listener);
  };
}

export function useAtomPositionVersion(): number {
  return useSyncExternalStore(
    subscribeToAtomPositionChanges,
    getAtomPositionVersion,
    () => 0,
  );
}

export function resetPhysicsState(): void {
  resetPhysicsSceneState();
  emitAtomPositionChange();
}

export function setAtomMeshRef(id: string, mesh: THREE.Mesh | null): void {
  if (mesh) {
    atomMeshRefs[id] = mesh;
    return;
  }
  delete atomMeshRefs[id];
}

export function setBondGroupRef(id: string, group: THREE.Group | null): void {
  if (group) {
    bondGroupRefs[id] = group;
    return;
  }
  delete bondGroupRefs[id];
}

export function setAtomPosition(id: string, position: THREE.Vector3Like): void {
  if (!atomPositions[id]) {
    atomPositions[id] = new THREE.Vector3();
  }
  atomPositions[id].copy(position);

  if (!atomVelocities[id]) {
    atomVelocities[id] = new THREE.Vector3();
    emitAtomPositionChange();
    return;
  }

  atomVelocities[id].set(0, 0, 0);
  emitAtomPositionChange();
}

export function TransformSync() {
  const atoms = useStore((state) => state.atoms);
  const bonds = useStore((state) => state.bonds);
  const diffRef = useRef(new THREE.Vector3());
  const midRef = useRef(new THREE.Vector3());
  const sideRef = useRef(new THREE.Vector3());
  const frontRef = useRef(new THREE.Vector3());
  const basisRef = useRef(new THREE.Matrix4());
  const atomRadiiRef = useRef(new Map<string, number>());

  useFrame(({ camera }) => {
    const side = sideRef.current;
    const front = frontRef.current;
    const diff = diffRef.current;
    const mid = midRef.current;
    const atomRadii = atomRadiiRef.current;
    atomRadii.clear();

    for (const atom of atoms) {
      const mesh = atomMeshRefs[atom.id];
      const position = atomPositions[atom.id];
      if (!mesh || !position) continue;
      mesh.position.copy(position);
      atomRadii.set(atom.id, getAtomSceneRadius(atom.element));
    }

    for (const bond of bonds) {
      const group = bondGroupRefs[bond.id];
      const p1 = atomPositions[bond.source];
      const p2 = atomPositions[bond.target];
      if (!group || !p1 || !p2) continue;

      diff.subVectors(p2, p1);
      const dist = diff.length();
      const sourceRadius = atomRadii.get(bond.source) ?? 0;
      const targetRadius = atomRadii.get(bond.target) ?? 0;
      const placement = computeBondPlacement(
        dist,
        sourceRadius,
        targetRadius,
        BOND_OVERLAP,
        MIN_DIST,
      );

      if (dist > MIN_DIST) {
        diff.multiplyScalar(1 / dist);
        mid.copy(p1).addScaledVector(diff, placement.centerOffset);
        group.position.copy(mid);
        // Spread double and triple bonds across the view, so that their order can
        // be read from any side instead of overlapping when seen edge-on.
        side.crossVectors(diff, front.subVectors(camera.position, mid));
        if (side.lengthSq() > 1e-6) {
          side.normalize();
          front.crossVectors(side, diff);
          group.quaternion.setFromRotationMatrix(basisRef.current.makeBasis(side, diff, front));
        }
      } else {
        mid.addVectors(p1, p2).multiplyScalar(0.5);
        group.position.copy(mid);
      }

      for (const child of group.children) {
        child.scale.set(1, placement.length, 1);
      }
    }
  });

  return null;
}

export function PhysicsEngine() {
  const atoms = useStore((state) => state.atoms);
  const bonds = useStore((state) => state.bonds);
  const draggedAtom = useStore((state) => state.draggedAtom);
  const rotatingBond = useStore((state) => state.rotatingBond);
  const model = useMemo(() => createSolverModel(atoms, bonds), [atoms, bonds]);
  const pendingTimeRef = useRef(0);
  const positionEmitTimerRef = useRef(0);

  // Initialize new atoms
  useEffect(() => {
    for (const atom of atoms) {
      if (!atomPositions[atom.id]) {
        atomPositions[atom.id] = findSpawnPosition(Object.values(atomPositions));
        atomVelocities[atom.id] = new THREE.Vector3(0, 0, 0);
      }
    }

    // Cleanup removed atoms
    const atomIds = new Set(atoms.map((a) => a.id));
    for (const id in atomPositions) {
      if (!atomIds.has(id)) {
        delete atomPositions[id];
        delete atomVelocities[id];
        delete lonePairs[id];
        delete atomMeshRefs[id];
      }
    }
  }, [atoms]);

  useFrame((_, delta) => {
    if (rotatingBond !== null) return;

    const dt = Math.min(delta, MAX_FRAME_DELTA_SEC);
    positionEmitTimerRef.current += dt;
    pendingTimeRef.current += dt;
    if (pendingTimeRef.current < SOLVER_STEP_SEC) return;
    const steps = Math.floor(pendingTimeRef.current / SOLVER_STEP_SEC);
    pendingTimeRef.current -= steps * SOLVER_STEP_SEC;

    const moved = stepSolver(
      model,
      { positions: atomPositions, velocities: atomVelocities, lonePairs },
      steps * SOLVER_STEP_SEC,
      { heldAtomId: draggedAtom },
    );

    if (moved && positionEmitTimerRef.current >= POSITION_EMIT_INTERVAL_SEC) {
      emitAtomPositionChange();
      positionEmitTimerRef.current = 0;
    }
  });

  return null;
}
