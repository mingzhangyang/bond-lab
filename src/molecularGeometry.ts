import { ELEMENTS, normalizeBondChemistry, type ElementType } from './chemistry.ts';

interface GeometryAtom {
  id: string;
  element: ElementType;
}

interface GeometryBond {
  source: string;
  target: string;
  order: number;
  bondLength?: number;
}

export interface AtomGeometry {
  neighbors: string[];
  lonePairs: number;
  /** Ideal neighbor-center-neighbor angle; null when it is not a single value. */
  bondAngle: number | null;
  /** Trigonal planar center, able to keep an adjacent pi system flat. */
  planar: boolean;
}

/** Scene units per angstrom. One scale for every bond keeps lengths comparable. */
export const SCENE_UNITS_PER_ANGSTROM = 1.45;
const ATOM_RADIUS_SCALE = 0.3;

export function getAtomSceneRadius(element: ElementType): number {
  return ELEMENTS[element].vdwRadius * ATOM_RADIUS_SCALE;
}

export function getBondSceneLength(
  bond: Pick<GeometryBond, 'order' | 'bondLength'>,
  source: ElementType,
  target: ElementType,
): number {
  return normalizeBondChemistry(bond, source, target).bondLength * SCENE_UNITS_PER_ANGSTROM;
}

function getBondAngle(element: ElementType, neighbors: number, lonePairs: number): number | null {
  const isThirdPeriod = element === 'P' || element === 'S';
  switch (neighbors + lonePairs) {
    case 2: return 180;
    case 3: return lonePairs === 1 ? 118 : 120;
    case 4:
      if (lonePairs === 1) return isThirdPeriod ? 98 : 107;
      if (lonePairs === 2) return isThirdPeriod ? 96 : 104.5;
      return 109.47;
    default: return null; // Trigonal bipyramidal and octahedral mix 90, 120 and 180.
  }
}

/** Shared by the 3D solver and the stability score so that they cannot disagree. */
export function getMoleculeGeometry(
  atoms: readonly GeometryAtom[],
  bonds: readonly GeometryBond[],
): Map<string, AtomGeometry> {
  const neighbors = new Map<string, string[]>(atoms.map((atom) => [atom.id, []]));
  const orderSums = new Map<string, number>();
  const unsaturated = new Set<string>();
  for (const bond of bonds) {
    neighbors.get(bond.source)?.push(bond.target);
    neighbors.get(bond.target)?.push(bond.source);
    for (const id of [bond.source, bond.target]) {
      orderSums.set(id, (orderSums.get(id) ?? 0) + bond.order);
      if (bond.order > 1) unsaturated.add(id);
    }
  }

  const elements = new Map(atoms.map((atom) => [atom.id, atom.element]));
  const geometry = new Map<string, AtomGeometry>();
  for (const atom of atoms) {
    const adjacent = neighbors.get(atom.id)!;
    const freeElectrons = ELEMENTS[atom.element].valence - (orderSums.get(atom.id) ?? 0);
    let lonePairs = Math.floor(Math.max(0, freeElectrons) / 2);
    // Amide, urea and pyrrole-type nitrogen delocalizes its lone pair into the
    // neighboring pi bond and is planar, unlike an amine nitrogen.
    if (atom.element === 'N' && adjacent.length === 3 && lonePairs === 1
      && adjacent.some((id) => unsaturated.has(id) && elements.get(id) === 'C')) {
      lonePairs = 0;
    }
    geometry.set(atom.id, {
      neighbors: adjacent,
      lonePairs,
      bondAngle: getBondAngle(atom.element, adjacent.length, lonePairs),
      planar: adjacent.length + lonePairs === 3,
    });
  }
  return geometry;
}
