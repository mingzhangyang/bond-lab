import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { dipoleArrowBounds, getDipoleArrowPlacement, type ArrowAtom } from '../dipoleArrow';
import { getAtomSceneRadius } from '../molecularGeometry';
import { hasMolecularPolarity } from '../moleculeInsights';
import { atomPositions } from '../physics';
import { calculateMolecularPolarity } from '../polarity';
import { DIPOLE_ARROW_COLORS } from '../sceneArt';
import { useStore } from '../store';

const HEAD_LENGTH = 0.34;
const UP = new THREE.Vector3(0, 1, 0);
const ignoreRaycast = () => null;

/** Net molecular dipole in chemists' notation: crossed at the positive end, pointing to the negative one. */
export function DipoleArrow() {
  const atoms = useStore((state) => state.atoms);
  const bonds = useStore((state) => state.bonds);
  const color = useStore((state) => DIPOLE_ARROW_COLORS[state.theme]);
  const enabled = useStore((state) => state.showDipoleArrow);
  const applicable = useMemo(() => enabled && hasMolecularPolarity(atoms, bonds), [enabled, atoms, bonds]);
  const groupRef = useRef<THREE.Group>(null);
  const shaftRef = useRef<THREE.Mesh>(null);
  const headRef = useRef<THREE.Mesh>(null);
  const crossRef = useRef<THREE.Mesh>(null);
  const sideRef = useRef<THREE.Vector3 | null>(null);

  useEffect(() => () => { dipoleArrowBounds.radius = 0; }, []);

  useFrame(({ camera }) => {
    const [group, shaft, head, cross] = [groupRef.current, shaftRef.current, headRef.current, crossRef.current];
    if (!group || !shaft || !head || !cross) return;
    const dipole = applicable ? calculateMolecularPolarity(atoms, bonds, atomPositions).dipole : null;
    group.visible = dipole !== null;
    if (!dipole) {
      sideRef.current = null;
      dipoleArrowBounds.radius = 0;
      return;
    }

    const arrowAtoms: ArrowAtom[] = [];
    for (const { id, element } of atoms) {
      const position = atomPositions[id];
      if (position) arrowAtoms.push({ position, radius: getAtomSceneRadius(element) });
    }
    const placement = getDipoleArrowPlacement(arrowAtoms, dipole, camera, sideRef.current);
    const { center, direction, scale, side } = placement;
    const length = placement.length / scale;
    sideRef.current = side;
    group.position.copy(center);
    group.scale.setScalar(scale);
    group.quaternion.setFromUnitVectors(UP, direction);
    shaft.scale.y = length - HEAD_LENGTH;
    shaft.position.y = -HEAD_LENGTH / 2;
    head.position.y = (length - HEAD_LENGTH) / 2;
    cross.position.y = -length / 2 + 0.2;
    dipoleArrowBounds.radius = Math.hypot(center.length(), placement.length / 2);
  });

  return (
    <group ref={groupRef} name="dipole-arrow" visible={false}>
      <mesh ref={shaftRef} raycast={ignoreRaycast}>
        <cylinderGeometry args={[0.045, 0.045, 1, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} roughness={0.6} />
      </mesh>
      <mesh ref={headRef} raycast={ignoreRaycast}>
        <coneGeometry args={[0.14, HEAD_LENGTH, 20]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} roughness={0.6} />
      </mesh>
      <mesh ref={crossRef} rotation={[0, 0, Math.PI / 2]} raycast={ignoreRaycast}>
        <cylinderGeometry args={[0.045, 0.045, 0.34, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} roughness={0.6} />
      </mesh>
    </group>
  );
}
