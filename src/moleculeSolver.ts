import * as THREE from 'three';
import { getBondSceneLength, getMoleculeGeometry, type AtomGeometry } from './molecularGeometry.ts';
import type { Atom, Bond } from './store/types.ts';

const K_BOND = 200;
// Damps vibration along bonds only, so that the overall drag can stay low enough
// for a whole ring or side chain to swing into place within seconds.
const BOND_DAMPING = 14;
const K_ANGLE = 120;
const K_DOMAIN_REPULSION = 60; // Six or more electron domains.
const K_TORSION_DOUBLE = 40;
const K_TORSION_CONJUGATED = 12;
const K_TORSION_RING = 30;
const K_CONTACT = 1.6;
const CONTACT_SOFTENING = 0.5;
// These two set how fast loose atoms drift apart and back to the middle; scale them
// with the drag, or atoms slip away from a pointer that is about to grab them.
const K_FRAGMENT_REPULSION = 6.2;
const K_CENTERING = 0.67;
const VELOCITY_RETENTION = 0.9;
export const SOLVER_STEP_SEC = 1 / 60;
const LONE_PAIR_MOBILITY = 0.0025;
const MAX_FORCE = 400;
const MAX_CONJUGATED_RING = 7;
const REST_SPEED_SQ = 1e-7;
const DEG = Math.PI / 180;

export interface SolverState {
  positions: Record<string, THREE.Vector3>;
  velocities: Record<string, THREE.Vector3>;
  /** Unit directions, relative to the owning atom. */
  lonePairs: Record<string, THREE.Vector3[]>;
}

export interface SolverOptions {
  heldAtomId?: string | null;
  random?: () => number;
}

interface Torsion {
  atoms: [string, string, string, string];
  strength: number;
  /** Small rings dictate cis or trans; elsewhere either flat arrangement is fine. */
  preference: 'cis' | 'trans' | 'either';
}

export interface SolverModel {
  atoms: readonly Atom[];
  springs: { source: string; target: string; length: number }[];
  geometry: Map<string, AtomGeometry>;
  torsions: Torsion[];
  fragments: string[][];
  repulsions: { a: string; b: string; strength: number }[];
  forces: Record<string, THREE.Vector3>;
}

/** Shortest path between bonded atoms that avoids their bond, i.e. their ring. */
function findRing(source: string, target: string, geometry: Map<string, AtomGeometry>): string[] | null {
  const previous = new Map<string, string | null>([[source, null]]);
  let frontier = [source];
  for (let size = 2; size <= MAX_CONJUGATED_RING && frontier.length > 0; size++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const neighbor of geometry.get(id)!.neighbors) {
        if (previous.has(neighbor) || (id === source && neighbor === target)) continue;
        previous.set(neighbor, id);
        if (neighbor === target) {
          const ring: string[] = [];
          for (let step: string | null = target; step !== null; step = previous.get(step) ?? null) ring.push(step);
          return ring.reverse();
        }
        next.push(neighbor);
      }
    }
    frontier = next;
  }
  return null;
}

function buildTorsions(bonds: readonly Bond[], geometry: Map<string, AtomGeometry>): Torsion[] {
  const torsions: Torsion[] = [];
  for (const { source, target, order } of bonds) {
    const sourceGeometry = geometry.get(source);
    const targetGeometry = geometry.get(target);
    if (!sourceGeometry?.planar || !targetGeometry?.planar || order > 2) continue;
    const ring = findRing(source, target, geometry);
    const outerSource = sourceGeometry.neighbors.filter((id) => id !== target);
    const outerTarget = targetGeometry.neighbors.filter((id) => id !== source);
    const strength = (order === 2 ? K_TORSION_DOUBLE : K_TORSION_CONJUGATED)
      / Math.max(1, outerSource.length * outerTarget.length);
    for (const a of outerSource) {
      for (const d of outerTarget) {
        if (a === d) continue;
        if (!ring) {
          torsions.push({ atoms: [a, source, target, d], strength, preference: 'either' });
          continue;
        }
        const sameSide = (ring[1] === a) === (ring[ring.length - 2] === d);
        torsions.push({
          atoms: [a, source, target, d],
          strength: K_TORSION_RING,
          preference: sameSide ? 'cis' : 'trans',
        });
      }
    }
  }
  return torsions;
}

/** Everything that depends only on connectivity; rebuild when atoms or bonds change. */
export function createSolverModel(atoms: readonly Atom[], bonds: readonly Bond[]): SolverModel {
  const geometry = getMoleculeGeometry(atoms, bonds);
  const elements = new Map(atoms.map((atom) => [atom.id, atom.element]));
  const fragmentOf = new Map<string, number>();
  const fragments: string[][] = [];
  for (const atom of atoms) {
    if (fragmentOf.has(atom.id)) continue;
    const members = [atom.id];
    fragmentOf.set(atom.id, fragments.length);
    for (let i = 0; i < members.length; i++) {
      for (const neighbor of geometry.get(members[i])!.neighbors) {
        if (fragmentOf.has(neighbor)) continue;
        fragmentOf.set(neighbor, fragments.length);
        members.push(neighbor);
      }
    }
    fragments.push(members);
  }

  // Bonded atoms and atoms sharing a center are governed by springs and angles;
  // repelling them as well would bias every length and angle off its target.
  const repulsions: SolverModel['repulsions'] = [];
  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i].id;
    const near = new Set(geometry.get(a)!.neighbors);
    for (const neighbor of [...near]) {
      for (const second of geometry.get(neighbor)!.neighbors) near.add(second);
    }
    for (let j = i + 1; j < atoms.length; j++) {
      const b = atoms[j].id;
      if (near.has(b)) continue;
      const sameFragment = fragmentOf.get(a) === fragmentOf.get(b);
      repulsions.push({ a, b, strength: sameFragment ? K_CONTACT : K_FRAGMENT_REPULSION });
    }
  }

  return {
    atoms,
    springs: bonds.map((bond) => ({
      source: bond.source,
      target: bond.target,
      length: getBondSceneLength(bond, elements.get(bond.source)!, elements.get(bond.target)!),
    })),
    geometry,
    torsions: buildTorsions(bonds, geometry),
    fragments,
    repulsions,
    forces: Object.fromEntries(atoms.map((atom) => [atom.id, new THREE.Vector3()])),
  };
}

function randomDirection(random: () => number, out: THREE.Vector3): THREE.Vector3 {
  do {
    out.set(random() - 0.5, random() - 0.5, random() - 0.5);
  } while (out.lengthSq() < 1e-4);
  return out.normalize();
}

/** A free spot near the molecule, spread sideways so that atoms do not hide each other. */
export function findSpawnPosition(
  existing: readonly THREE.Vector3[],
  random: () => number = Math.random,
): THREE.Vector3 {
  const candidate = new THREE.Vector3();
  for (let attempt = 0; ; attempt++) {
    const radius = existing.length === 0 ? 0.3 : 1.5 + attempt * 0.08;
    const angle = random() * Math.PI * 2;
    candidate.set(Math.cos(angle) * radius, Math.sin(angle) * radius, (random() - 0.5) * 1.2);
    if (existing.every((position) => position.distanceToSquared(candidate) > 1.7 * 1.7)) return candidate;
  }
}

const diff = new THREE.Vector3();
const push1 = new THREE.Vector3();
const push2 = new THREE.Vector3();
const centroid = new THREE.Vector3();
const F = new THREE.Vector3();
const G = new THREE.Vector3();
const H = new THREE.Vector3();
const A = new THREE.Vector3();
const B = new THREE.Vector3();
const scratch = new THREE.Vector3();

interface Domain {
  direction: THREE.Vector3;
  distance: number;
  /** Null for a lone pair. */
  atomId: string | null;
}

/**
 * The most nearly opposite pair of atoms becomes the axis of a trigonal
 * bipyramid. Lone pairs always prefer the roomier equator.
 */
function findAxis(domains: readonly Domain[]): Set<Domain> {
  const atoms = domains.filter((domain) => domain.atomId !== null);
  const candidates = atoms.length >= 2 ? atoms : domains;
  let axis: Domain[] = [];
  let lowest = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const dot = candidates[i].direction.dot(candidates[j].direction);
      if (dot >= lowest) continue;
      lowest = dot;
      axis = [candidates[i], candidates[j]];
    }
  }
  return new Set(axis);
}

/** Ideal angles that keep lone pairs consistent with the wanted bond angle. */
function getDomainAngle(geometry: AtomGeometry, axis: Set<Domain> | null, first: Domain, second: Domain): number {
  if (axis) {
    if (axis.has(first) !== axis.has(second)) return 90 * DEG;
    return axis.has(first) ? 180 * DEG : 120 * DEG;
  }
  const bondAngle = geometry.bondAngle!;
  const lonePairsInvolved = Number(first.atomId === null) + Number(second.atomId === null);
  const total = geometry.neighbors.length + geometry.lonePairs;
  if (lonePairsInvolved === 0 || geometry.neighbors.length < 2) return bondAngle * DEG;
  if (total === 3) return (360 - bondAngle) / 2 * DEG;
  if (geometry.lonePairs === 1) {
    return Math.acos(-Math.sqrt((1 + 2 * Math.cos(bondAngle * DEG)) / 3));
  }
  if (lonePairsInvolved === 2) return 114 * DEG;
  return Math.acos(-Math.cos(bondAngle * DEG / 2) * Math.cos(57 * DEG));
}

function applyAngleForces(model: SolverModel, state: SolverState, random: () => number): void {
  const { forces } = model;
  for (const { id } of model.atoms) {
    const center = state.positions[id];
    const geometry = model.geometry.get(id)!;
    if (!center) continue;

    const lonePairs = state.lonePairs[id] ??= [];
    while (lonePairs.length < geometry.lonePairs) lonePairs.push(randomDirection(random, new THREE.Vector3()));
    lonePairs.length = geometry.lonePairs;

    const domains: Domain[] = [];
    for (const neighbor of geometry.neighbors) {
      const position = state.positions[neighbor];
      if (!position) continue;
      const direction = new THREE.Vector3().subVectors(position, center);
      const distance = Math.max(0.3, direction.length());
      domains.push({ direction: direction.divideScalar(distance), distance, atomId: neighbor });
    }
    for (const direction of lonePairs) domains.push({ direction, distance: 1, atomId: null });

    const axis = domains.length === 5 ? findAxis(domains) : null;

    const apply = (domain: Domain, force: THREE.Vector3) => {
      if (domain.atomId === null) {
        domain.direction.addScaledVector(force, LONE_PAIR_MOBILITY).normalize();
        return;
      }
      force.divideScalar(domain.distance);
      forces[domain.atomId].add(force);
      forces[id].sub(force);
    };

    for (let i = 0; i < domains.length; i++) {
      for (let j = i + 1; j < domains.length; j++) {
        const first = domains[i];
        const second = domains[j];
        const dot = THREE.MathUtils.clamp(first.direction.dot(second.direction), -1, 1);
        let magnitude: number;
        if (domains.length >= 6) {
          const lonePairWeight = first.atomId === null || second.atomId === null ? 1.4 : 1;
          magnitude = K_DOMAIN_REPULSION * lonePairWeight / Math.max(0.1, 1 - dot) ** 2;
        } else {
          // Close to harmonic in the cosine. Harmonic in the angle itself has a false
          // minimum (80 and 132 degrees) that traps about half of all tetrahedral
          // centers. `lever` is 2 cos(angle / 2) rather than the sine, which would
          // let go of two atoms that sit on top of each other.
          const ideal = getDomainAngle(geometry, axis, first, second);
          const lever = Math.sqrt(2 * (1 + dot));
          magnitude = ideal > 179 * DEG
            ? K_ANGLE * lever
            : K_ANGLE * (dot - Math.cos(ideal)) * lever * Math.sin(ideal / 2) / Math.sin(ideal) ** 2;
          if (first.atomId === null || second.atomId === null) magnitude *= 0.5;
        }
        // Tangents pointing away from each other: positive magnitude opens the angle.
        push1.copy(first.direction).multiplyScalar(dot).sub(second.direction);
        push2.copy(second.direction).multiplyScalar(dot).sub(first.direction);
        if (push1.lengthSq() < 1e-8) {
          if (dot < 0) continue;
          // Coincident domains need an arbitrary direction to separate along.
          magnitude = K_ANGLE;
          push1.crossVectors(first.direction, randomDirection(random, scratch));
          push2.copy(push1).negate();
        }
        push1.normalize().multiplyScalar(magnitude);
        push2.normalize().multiplyScalar(magnitude);
        apply(first, push1);
        apply(second, push2);
      }
    }
  }
}

/** Flattens pi systems. Dihedral gradient after Blondel and Karplus (1996). */
function applyTorsionForces(model: SolverModel, state: SolverState): void {
  for (const { atoms: [i, j, k, l], strength, preference } of model.torsions) {
    const { [i]: pi, [j]: pj, [k]: pk, [l]: pl } = state.positions;
    if (!pi || !pj || !pk || !pl) continue;
    F.subVectors(pi, pj);
    G.subVectors(pj, pk);
    H.subVectors(pl, pk);
    A.crossVectors(F, G);
    B.crossVectors(H, G);
    const a2 = A.lengthSq();
    const b2 = B.lengthSq();
    const g = G.length();
    if (a2 < 0.05 || b2 < 0.05 || g < 0.1) continue; // Undefined for a linear arrangement.
    const phi = Math.atan2(scratch.crossVectors(B, A).dot(G) / g, A.dot(B));
    // Negative gradient of 1 - cos(phi), 1 + cos(phi) or (1 - cos(2 phi)) / 2.
    const force = strength * (preference === 'either' ? -Math.sin(2 * phi)
      : preference === 'cis' ? -Math.sin(phi) : Math.sin(phi));
    const fg = F.dot(G) / (a2 * g);
    const hg = H.dot(G) / (b2 * g);
    model.forces[i].addScaledVector(A, -g / a2 * force);
    model.forces[l].addScaledVector(B, g / b2 * force);
    model.forces[j].addScaledVector(A, (g / a2 + fg) * force).addScaledVector(B, -hg * force);
    model.forces[k].addScaledVector(A, -fg * force).addScaledVector(B, (hg - g / b2) * force);
  }
}

function applyPairForces(
  model: SolverModel,
  state: SolverState,
  random: () => number,
  heldAtomId: string | null,
): void {
  const { forces } = model;
  for (const { a, b, strength } of model.repulsions) {
    // A held atom is being brought somewhere on purpose; do not chase others away.
    if (a === heldAtomId || b === heldAtomId) continue;
    const pa = state.positions[a];
    const pb = state.positions[b];
    if (!pa || !pb) continue;
    diff.subVectors(pa, pb);
    if (diff.lengthSq() < 1e-4) randomDirection(random, diff).multiplyScalar(0.01);
    // Softened inverse-square: finite at contact, so that a tangled chain can
    // slip through itself instead of locking.
    const force = strength / ((diff.lengthSq() + CONTACT_SOFTENING) * diff.length());
    forces[a].addScaledVector(diff, force);
    forces[b].addScaledVector(diff, -force);
  }
  for (const { source, target, length } of model.springs) {
    const ps = state.positions[source];
    const pt = state.positions[target];
    if (!ps || !pt) continue;
    diff.subVectors(pt, ps);
    const distance = diff.length();
    if (distance < 1e-3) {
      randomDirection(random, diff);
      forces[source].addScaledVector(diff, -K_BOND * length);
      forces[target].addScaledVector(diff, K_BOND * length);
      continue;
    }
    const separationSpeed = diff.dot(scratch.subVectors(state.velocities[target], state.velocities[source])) / distance;
    const force = (K_BOND * (distance - length) + BOND_DAMPING * separationSpeed) / distance;
    forces[source].addScaledVector(diff, force);
    forces[target].addScaledVector(diff, -force);
  }
  // Pull whole fragments, not atoms, to the middle, so that centering cannot
  // squash a large molecule.
  for (const members of model.fragments) {
    centroid.set(0, 0, 0);
    for (const id of members) if (state.positions[id]) centroid.add(state.positions[id]);
    centroid.divideScalar(members.length);
    for (const id of members) forces[id].addScaledVector(centroid, -K_CENTERING);
  }
}

/**
 * Advances the simulation by `delta` seconds in fixed steps, so that motion does
 * not depend on the display's refresh rate. Returns whether anything moved.
 */
export function stepSolver(
  model: SolverModel,
  state: SolverState,
  delta: number,
  { heldAtomId = null, random = Math.random }: SolverOptions = {},
): boolean {
  let moved = false;
  const steps = Math.max(1, Math.round(delta / SOLVER_STEP_SEC));
  for (let step = 0; step < steps; step++) {
    for (const { id } of model.atoms) model.forces[id].set(0, 0, 0);
    applyPairForces(model, state, random, heldAtomId);
    applyAngleForces(model, state, random);
    applyTorsionForces(model, state);
    for (const { id } of model.atoms) {
      const position = state.positions[id];
      const velocity = state.velocities[id];
      if (!position || !velocity) continue;
      if (id === heldAtomId) {
        velocity.set(0, 0, 0);
        continue;
      }
      velocity.addScaledVector(model.forces[id].clampLength(0, MAX_FORCE), SOLVER_STEP_SEC)
        .multiplyScalar(VELOCITY_RETENTION);
      if (velocity.lengthSq() <= REST_SPEED_SQ) continue;
      position.addScaledVector(velocity, SOLVER_STEP_SEC);
      moved = true;
    }
  }
  return moved;
}
