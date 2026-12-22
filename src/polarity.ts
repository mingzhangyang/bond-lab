import { ELEMENTS } from './chemistry.ts';
import type { Atom, Bond } from './store.ts';

export interface Position3D {
  x: number;
  y: number;
  z: number;
}

export type PolarityClass = 'polar' | 'nonpolar' | 'unknown';

export interface PolarityReport {
  classification: PolarityClass;
  netDipole: number;
  /** Points to the electronegative end; null unless a geometry makes the molecule polar. */
  dipole: Position3D | null;
  reason: string;
}

function vectorLength(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

export function calculateMolecularPolarity(
  atoms: Atom[],
  bonds: Bond[],
  positions?: Record<string, Position3D | undefined>,
): PolarityReport {
  if (atoms.length === 0 || bonds.length === 0) {
    return {
      classification: 'unknown',
      netDipole: 0,
      dipole: null,
      reason: 'Insufficient geometry data to evaluate molecular polarity.',
    };
  }

  const atomById = new Map(atoms.map((atom) => [atom.id, atom]));

  if (!positions) {
    if (atoms.length === 2 && bonds.length === 1) {
      const bond = bonds[0];
      const sourceAtom = atomById.get(bond.source);
      const targetAtom = atomById.get(bond.target);
      if (sourceAtom && targetAtom) {
        const sourceEN = ELEMENTS[sourceAtom.element].electronegativity;
        const targetEN = ELEMENTS[targetAtom.element].electronegativity;
        const diff = Math.abs(sourceEN - targetEN);
        if (diff >= 0.35) {
          return {
            classification: 'polar',
            netDipole: diff,
            dipole: null,
            reason: `Electronegativity difference (${diff.toFixed(2)}) indicates a polar diatomic bond.`,
          };
        }
      }
    }

    return {
      classification: 'unknown',
      netDipole: 0,
      dipole: null,
      reason: 'Insufficient geometry data to evaluate molecular polarity.',
    };
  }

  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let componentCount = 0;
  let totalBondDipole = 0;
  let strongestBondDiff = 0;
  let strongestBondPair = '';

  for (const bond of bonds) {
    const sourceAtom = atomById.get(bond.source);
    const targetAtom = atomById.get(bond.target);
    const sourcePos = positions[bond.source];
    const targetPos = positions[bond.target];
    if (!sourceAtom || !targetAtom || !sourcePos || !targetPos) continue;

    const sourceEN = ELEMENTS[sourceAtom.element].electronegativity;
    const targetEN = ELEMENTS[targetAtom.element].electronegativity;
    const diff = Math.abs(sourceEN - targetEN);
    if (diff > strongestBondDiff) {
      strongestBondDiff = diff;
      strongestBondPair = `${sourceAtom.element}-${targetAtom.element}`;
    }
    if (diff < 1e-9) continue;

    const dirX = targetPos.x - sourcePos.x;
    const dirY = targetPos.y - sourcePos.y;
    const dirZ = targetPos.z - sourcePos.z;
    const dist = vectorLength(dirX, dirY, dirZ);
    if (dist < 1e-9) continue;

    const pointsToTarget = targetEN >= sourceEN;
    const sign = pointsToTarget ? 1 : -1;
    const magnitude = diff * Math.max(1, bond.order);
    const nx = (dirX / dist) * sign;
    const ny = (dirY / dist) * sign;
    const nz = (dirZ / dist) * sign;

    sumX += nx * magnitude;
    sumY += ny * magnitude;
    sumZ += nz * magnitude;
    totalBondDipole += magnitude;
    componentCount++;
  }

  if (componentCount === 0) {
    return {
      classification: 'nonpolar',
      netDipole: 0,
      dipole: null,
      reason: 'All bonds are effectively nonpolar under the current model.',
    };
  }

  const netDipole = vectorLength(sumX, sumY, sumZ);
  const averageBondDipole = totalBondDipole / componentCount;
  const nonpolarThreshold = Math.max(0.12, averageBondDipole * 0.2);

  if (netDipole <= nonpolarThreshold) {
    const strongest = strongestBondPair
      ? ` Strongest bond polarity: ${strongestBondPair} (ΔEN ${strongestBondDiff.toFixed(2)}).`
      : '';
    return {
      classification: 'nonpolar',
      netDipole,
      dipole: null,
      reason: `Bond dipoles largely cancel due to molecular geometry symmetry.${strongest}`,
    };
  }

  const strongest = strongestBondPair
    ? ` Strongest bond polarity: ${strongestBondPair} (ΔEN ${strongestBondDiff.toFixed(2)}).`
    : '';
  return {
    classification: 'polar',
    netDipole,
    dipole: { x: sumX, y: sumY, z: sumZ },
    reason: `Bond dipoles do not cancel, leaving a net molecular dipole.${strongest}`,
  };
}
