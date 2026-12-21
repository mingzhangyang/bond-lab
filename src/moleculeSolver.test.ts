import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { MOLECULE_TEMPLATES } from './data/moleculeTemplates.ts';
import { getAtomSceneRadius, getBondSceneLength } from './molecularGeometry.ts';
import { createSolverModel, findSpawnPosition, stepSolver, type SolverState } from './moleculeSolver.ts';
import { calculateMolecularPolarity } from './polarity.ts';
import { calculateStability } from './stability.ts';
import type { ElementType } from './chemistry.ts';
import type { Atom, Bond } from './store/types.ts';

function seededRandom(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

type BondSpec = [number, number, number];

/** Bonds are added one per second, as someone building the molecule would. */
function solve(elements: ElementType[], bondSpecs: BondSpec[], seed: number, seconds = 10) {
  const random = seededRandom(seed);
  const atoms: Atom[] = elements.map((element, index) => ({ id: `a${index}`, element }));
  const bonds: Bond[] = bondSpecs.map(([a, b, order], index) => ({
    id: `b${index}`, source: `a${a}`, target: `a${b}`, order,
  }));
  const state: SolverState = { positions: {}, velocities: {}, lonePairs: {} };
  for (const atom of atoms) {
    state.positions[atom.id] = findSpawnPosition(Object.values(state.positions), random);
    state.velocities[atom.id] = new THREE.Vector3();
  }
  for (let count = 1; count < bonds.length; count++) {
    stepSolver(createSolverModel(atoms, bonds.slice(0, count)), state, 1, { random });
  }
  const model = createSolverModel(atoms, bonds);
  if (seconds > 0) stepSolver(model, state, seconds, { random });
  const at = (index: number) => state.positions[`a${index}`];
  return {
    atoms, bonds, state, model, random, at,
    length: (a: number, b: number) => at(a).distanceTo(at(b)),
    angle: (a: number, center: number, b: number) => THREE.MathUtils.radToDeg(
      at(a).clone().sub(at(center)).angleTo(at(b).clone().sub(at(center))),
    ),
  };
}

function template(name: string, seed: number, seconds?: number) {
  const found = MOLECULE_TEMPLATES.find((candidate) => candidate.name === name);
  assert.ok(found, `missing template ${name}`);
  return solve(found.atoms, found.bonds.map(({ a, b, order }) => [a, b, order]), seed, seconds);
}

/** Largest distance of any listed atom from their common best-effort plane. */
function planeDeviation(points: THREE.Vector3[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      for (let k = j + 1; k < points.length; k++) {
        const plane = new THREE.Plane().setFromCoplanarPoints(points[i], points[j], points[k]);
        if (plane.normal.lengthSq() < 0.5) continue;
        best = Math.min(best, Math.max(...points.map((point) => Math.abs(plane.distanceToPoint(point)))));
      }
    }
  }
  return best;
}

const near = (actual: number, expected: number, tolerance: number, label: string) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual.toFixed(2)} vs ${expected}`);
};

for (const seed of [1, 7, 42]) {
  test(`textbook bond angles emerge from random starts (seed ${seed})`, () => {
    near(template('Water', seed).angle(1, 0, 2), 104.5, 2, 'water');
    near(template('Carbon Dioxide', seed).angle(0, 1, 2), 180, 2, 'CO2');
    near(template('Sulfur Dioxide', seed).angle(0, 1, 2), 118, 3, 'SO2');
    const ammonia = template('Ammonia', seed);
    const methane = template('Methane', seed);
    for (const [a, b] of [[1, 2], [1, 3], [2, 3]]) {
      near(ammonia.angle(a, 0, b), 107, 2, 'ammonia');
      near(methane.angle(a, 0, b), 109.5, 2, 'methane');
    }
  });

  test(`pi systems are planar and nonpolar when symmetric (seed ${seed})`, () => {
    for (const name of ['Ethene', 'Benzene']) {
      const molecule = template(name, seed, 15);
      assert.ok(planeDeviation(Object.values(molecule.state.positions)) < 0.08, `${name} must be planar`);
      assert.equal(
        calculateMolecularPolarity(molecule.atoms, molecule.bonds, molecule.state.positions).classification,
        'nonpolar',
        name,
      );
    }
    assert.ok(planeDeviation(Object.values(template('Urea', seed).state.positions)) < 0.12, 'urea must be planar');
  });

  test(`five and six domains form a trigonal bipyramid and an octahedron (seed ${seed})`, () => {
    const count = (elements: ElementType[]) => {
      const molecule = solve(elements, elements.slice(1).map((_, i) => [0, i + 1, 1]), seed);
      const angles: number[] = [];
      for (let i = 1; i < elements.length; i++) {
        for (let j = i + 1; j < elements.length; j++) angles.push(molecule.angle(i, 0, j));
      }
      return [90, 120, 180].map((ideal) => angles.filter((angle) => Math.abs(angle - ideal) < 5).length);
    };
    assert.deepEqual(count(['P', 'Cl', 'Cl', 'Cl', 'Cl', 'Cl']), [6, 3, 1]);
    assert.deepEqual(count(['S', 'F', 'F', 'F', 'F', 'F', 'F']), [12, 0, 3]);
  });
}

test('bond lengths follow the chemistry table and leave every bond visible', () => {
  const single = template('Ethane', 3).length(0, 1);
  const double = template('Ethene', 3).length(0, 1);
  const triple = template('Ethyne', 3).length(0, 1);
  assert.ok(single > double && double > triple);
  near(single / triple, 1.54 / 1.20, 0.03, 'C-C to C#C ratio');

  for (const { atoms, bonds, name } of MOLECULE_TEMPLATES) {
    for (const { a, b, order } of bonds) {
      const gap = getBondSceneLength({ order }, atoms[a], atoms[b])
        - getAtomSceneRadius(atoms[a]) - getAtomSceneRadius(atoms[b]);
      assert.ok(gap > 0.25, `${name} ${atoms[a]}-${atoms[b]} bond is hidden (${gap.toFixed(2)})`);
    }
  }
});

function getStrain({ atoms, bonds, state }: ReturnType<typeof solve>): string[] {
  for (const position of Object.values(state.positions)) assert.ok(Number.isFinite(position.lengthSq()));
  return calculateStability(atoms, bonds, { positions: state.positions }).issues
    .filter((issue) => issue.startsWith('Geometry'));
}

const manySeeds = (count: number) => Array.from({ length: count }, (_, index) => (index + 1) * 7919 + 13);

test('every catalog molecule settles without strain within five seconds of its last bond', () => {
  const strained: string[] = [];
  for (const { name } of MOLECULE_TEMPLATES) {
    for (const seed of manySeeds(5)) {
      const issues = getStrain(template(name, seed, 5));
      if (issues.length > 0) strained.push(`${name} (seed ${seed}): ${issues.join(' ')}`);
    }
  }
  assert.deepEqual(strained, []);
});

// Large rigid parts and atoms that end up on top of each other take longest to sort out.
test('ring and chain molecules settle without strain from many starts', () => {
  const strained: string[] = [];
  for (const name of ['Tryptophan', 'Histidine', 'Tyrosine', 'Phenylalanine', 'Proline', 'Methionine', 'Citric Acid']) {
    for (const seed of manySeeds(20)) {
      const molecule = template(name, seed, 5);
      const issues = getStrain(molecule);
      if (issues.length > 0) strained.push(`${name} (seed ${seed}): ${issues.join(' ')}`);
      if (name !== 'Tryptophan') continue;
      const deviation = planeDeviation([6, 7, 8, 9, 10, 11, 12, 13, 14].map(molecule.at));
      if (deviation > 0.15) strained.push(`${name} (seed ${seed}): indole is off its plane by ${deviation.toFixed(2)}`);
    }
  }
  assert.deepEqual(strained, []);
});

test('a new bond pulls its atoms together without bouncing', () => {
  const atoms: Atom[] = [{ id: 'a', element: 'C' }, { id: 'b', element: 'C' }];
  const model = createSolverModel(atoms, [{ id: 'ab', source: 'a', target: 'b', order: 1 }]);
  const state: SolverState = {
    positions: { a: new THREE.Vector3(-2, 0, 0), b: new THREE.Vector3(2, 0, 0) },
    velocities: { a: new THREE.Vector3(), b: new THREE.Vector3() },
    lonePairs: {},
  };
  let shortest = Infinity;
  for (let frame = 0; frame < 120; frame++) {
    stepSolver(model, state, 1 / 60);
    shortest = Math.min(shortest, state.positions.a.distanceTo(state.positions.b));
  }
  const overshoot = 1 - shortest / model.springs[0].length;
  assert.ok(overshoot < 0.1, `overshoot ${overshoot.toFixed(2)}`);
});

test('both pyramidal amine and planar amide nitrogen are reproduced', () => {
  const amine = template('Methylamine', 3);
  const amineBonds = amine.bonds.filter((bond) => [bond.source, bond.target].some((id) => (
    amine.atoms.find((atom) => atom.id === id)?.element === 'N'
  )));
  assert.equal(amineBonds.length, 3);
  assert.equal(amine.model.geometry.get('a1')?.lonePairs ?? amine.model.geometry.get('a0')?.lonePairs, 1);
  const urea = template('Urea', 3);
  const nitrogens = urea.atoms.filter((atom) => atom.element === 'N');
  assert.ok(nitrogens.length === 2 && nitrogens.every((atom) => urea.model.geometry.get(atom.id)?.planar));
});

test('separate fragments stay apart and an isolated molecule recenters', () => {
  const pair = solve(['C', 'C'], [], 5);
  assert.ok(pair.length(0, 1) > 1.6, 'free atoms must not overlap');
  const water = template('Water', 5, 0);
  for (const position of Object.values(water.state.positions)) position.x += 5;
  for (let i = 0; i < 3600; i++) stepSolver(water.model, water.state, 1 / 60, { random: water.random });
  const center = water.at(0).clone().add(water.at(1)).add(water.at(2)).divideScalar(3);
  assert.ok(center.length() < 0.1, `off center by ${center.length()}`);
});

test('a held atom never moves and the solver reports when it is at rest', () => {
  const water = template('Water', 9, 0);
  const before = water.at(0).clone();
  for (let i = 0; i < 60; i++) stepSolver(water.model, water.state, 1 / 60, { random: water.random, heldAtomId: 'a0' });
  assert.deepEqual(water.at(0).toArray(), before.toArray());
  for (let i = 0; i < 6000; i++) stepSolver(water.model, water.state, 1 / 60, { random: water.random });
  assert.equal(stepSolver(water.model, water.state, 1 / 60, { random: water.random }), false);
});

test('new atoms spawn clear of existing ones', () => {
  const random = seededRandom(4);
  const positions: THREE.Vector3[] = [];
  for (let i = 0; i < 25; i++) {
    const next = findSpawnPosition(positions, random);
    for (const other of positions) assert.ok(next.distanceTo(other) > 1.5);
    positions.push(next);
  }
});
