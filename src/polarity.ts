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
  /** Relative model weight for display, in arbitrary units. */
  netDipole: number;
  /** Crossed chemistry arrow (δ+ → δ−), opposite to the physical dipole moment. */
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

  // Isolated C≡O only. NIST WebBook, note 85: −CO+, 0.10980 D (v = J = 0).
  // https://webbook.nist.gov/cgi/inchi?ID=C630080&Mask=1000
  if (atoms.length === 2 && bonds.length === 1 && bonds[0].order === 3) {
    const source = atomById.get(bonds[0].source);
    const target = atomById.get(bonds[0].target);
    const [carbon, oxygen] = source?.element === 'C' ? [source, target] : [target, source];
    if (carbon?.element === 'C' && oxygen?.element === 'O') {
      // Keep the existing drawing scale separate from the experimental value in debye.
      const netDipole = Math.abs(ELEMENTS.O.electronegativity - ELEMENTS.C.electronegativity) * bonds[0].order;
      const c = positions?.[carbon.id];
      const o = positions?.[oxygen.id];
      let dipole: Position3D | null = null;
      if (c && o) {
        const x = c.x - o.x, y = c.y - o.y, z = c.z - o.z;
        const distance = Math.hypot(x, y, z);
        if (Number.isFinite(distance) && distance >= 1e-9) {
          const scale = netDipole / distance;
          dipole = { x: x * scale, y: y * scale, z: z * scale };
        }
      }
      return { classification: 'polar', netDipole, dipole, reason: 'Measurements place the negative end of CO at carbon.' };
    }
  }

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
