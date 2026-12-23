import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateMolecularPolarity } from './polarity.ts';
import type { Atom, Bond } from './store.ts';

test('calculateMolecularPolarity classifies CO2 as nonpolar with symmetric geometry', () => {
  const atoms: Atom[] = [
    { id: 'o1', element: 'O' },
    { id: 'c1', element: 'C' },
    { id: 'o2', element: 'O' },
  ];
  const bonds: Bond[] = [
    { id: 'b1', source: 'c1', target: 'o1', order: 2 },
    { id: 'b2', source: 'c1', target: 'o2', order: 2 },
  ];

  const result = calculateMolecularPolarity(atoms, bonds, {
    c1: { x: 0, y: 0, z: 0 },
    o1: { x: -1, y: 0, z: 0 },
    o2: { x: 1, y: 0, z: 0 },
  });

  assert.equal(result.classification, 'nonpolar');
  assert.ok(result.netDipole < 0.2);
});

test('calculateMolecularPolarity classifies H2O as polar with bent geometry', () => {
  const atoms: Atom[] = [
    { id: 'o1', element: 'O' },
    { id: 'h1', element: 'H' },
    { id: 'h2', element: 'H' },
  ];
  const bonds: Bond[] = [
    { id: 'b1', source: 'o1', target: 'h1', order: 1 },
    { id: 'b2', source: 'o1', target: 'h2', order: 1 },
  ];

  const result = calculateMolecularPolarity(atoms, bonds, {
    o1: { x: 0, y: 0, z: 0 },
    h1: { x: 1, y: 0, z: 0 },
    h2: { x: -0.25, y: 0.97, z: 0 },
  });

  assert.equal(result.classification, 'polar');
  assert.ok(result.netDipole > 0.2);
});

test('calculateMolecularPolarity returns unknown when geometry data is missing', () => {
  const atoms: Atom[] = [
    { id: 'h1', element: 'H' },
    { id: 'h2', element: 'H' },
  ];
  const bonds: Bond[] = [{ id: 'b1', source: 'h1', target: 'h2', order: 1 }];

  const result = calculateMolecularPolarity(atoms, bonds);
  assert.equal(result.classification, 'unknown');
});

test('calculateMolecularPolarity infers diatomic polarity without geometry', () => {
  const atoms: Atom[] = [
    { id: 'h1', element: 'H' },
    { id: 'f1', element: 'F' },
  ];
  const bonds: Bond[] = [{ id: 'b1', source: 'h1', target: 'f1', order: 1 }];

  const result = calculateMolecularPolarity(atoms, bonds);

  assert.equal(result.classification, 'polar');
  assert.ok(result.reason.includes('Electronegativity difference'));
});

test('the crossed arrows for HF and water point toward F and O', () => {
  const fluoride = calculateMolecularPolarity(
    [{ id: 'f', element: 'F' }, { id: 'h', element: 'H' }],
    [{ id: 'b', source: 'f', target: 'h', order: 1 }],
    { f: { x: 0, y: 2, z: 0 }, h: { x: 0, y: 0, z: 0 } },
  );
  assert.ok(fluoride.dipole && fluoride.dipole.y > 0);
  assert.deepEqual([fluoride.dipole.x, fluoride.dipole.z], [0, 0]);

  const water = calculateMolecularPolarity(
    [{ id: 'o', element: 'O' }, { id: 'h1', element: 'H' }, { id: 'h2', element: 'H' }],
    [{ id: 'b1', source: 'o', target: 'h1', order: 1 }, { id: 'b2', source: 'h2', target: 'o', order: 1 }],
    { o: { x: 0, y: 0, z: 0 }, h1: { x: 1, y: -1, z: 0 }, h2: { x: -1, y: -1, z: 0 } },
  );
  assert.ok(water.dipole && water.dipole.y > 0 && Math.abs(water.dipole.x) < 1e-9);
  assert.ok(Math.abs(Math.hypot(water.dipole.x, water.dipole.y, water.dipole.z) - water.netDipole) < 1e-9);
});

test('there is no dipole vector without a polar geometry', () => {
  const atoms: Atom[] = [{ id: 'o1', element: 'O' }, { id: 'c', element: 'C' }, { id: 'o2', element: 'O' }];
  const bonds: Bond[] = [
    { id: 'b1', source: 'c', target: 'o1', order: 2 },
    { id: 'b2', source: 'c', target: 'o2', order: 2 },
  ];
  const symmetric = { o1: { x: -1, y: 0, z: 0 }, c: { x: 0, y: 0, z: 0 }, o2: { x: 1, y: 0, z: 0 } };
  assert.equal(calculateMolecularPolarity(atoms, bonds, symmetric).dipole, null);
  assert.equal(calculateMolecularPolarity(atoms, bonds).dipole, null);
  assert.equal(calculateMolecularPolarity(
    [{ id: 'h', element: 'H' }, { id: 'f', element: 'F' }],
    [{ id: 'b', source: 'h', target: 'f', order: 1 }],
  ).dipole, null);
});

const coAtoms: Atom[] = [{ id: 'a', element: 'C' }, { id: 'b', element: 'O' }];
const coBond = { id: 'ab', source: 'a', target: 'b', order: 3 };

test('the crossed CO arrow runs from oxygen to carbon regardless of atom and bond order', () => {
  const positions = { a: { x: 4, y: -1, z: 2 }, b: { x: 2, y: 1, z: 3 } };
  for (const atoms of [coAtoms, [...coAtoms].reverse()]) {
    for (const bond of [coBond, { ...coBond, source: 'b', target: 'a' }]) {
      const { classification, dipole, netDipole } = calculateMolecularPolarity(atoms, [bond], positions);
      assert.equal(classification, 'polar');
      assert.ok(dipole && netDipole > 0);
      // O → C = (2, -2, -1), length 3.
      assert.ok(Math.abs(dipole.x / netDipole - 2 / 3) < 1e-9);
      assert.ok(Math.abs(dipole.y / netDipole + 2 / 3) < 1e-9);
      assert.ok(Math.abs(dipole.z / netDipole + 1 / 3) < 1e-9);
    }
  }
});

test('CO remains polar without a usable axis and never draws an invalid arrow', () => {
  const a = { x: 1, y: 0, z: 0 };
  for (const positions of [undefined, { a }, { a, b: a }, { a, b: { ...a, z: NaN } }]) {
    const report = calculateMolecularPolarity(coAtoms, [coBond], positions);
    assert.equal(report.classification, 'polar');
    assert.equal(report.dipole, null);
    assert.ok(Number.isFinite(report.netDipole));
    assert.doesNotMatch(report.reason, /electronegativity difference/i);
  }
});

test('the CO exception leaves C–O, C=O and the carbonyl in formaldehyde pointing to oxygen', () => {
  const positions = { a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 1, z: 0 } };
  for (const order of [1, 2]) {
    const report = calculateMolecularPolarity(coAtoms, [{ ...coBond, order }], positions);
    assert.ok(report.dipole && report.dipole.y > 0);
  }
  const formaldehyde = calculateMolecularPolarity(
    [...coAtoms, { id: 'h1', element: 'H' }, { id: 'h2', element: 'H' }],
    [{ ...coBond, order: 2 }, { id: 'ah1', source: 'a', target: 'h1', order: 1 },
      { id: 'ah2', source: 'a', target: 'h2', order: 1 }],
    { ...positions, h1: { x: -1, y: -0.6, z: 0 }, h2: { x: 1, y: -0.6, z: 0 } },
  );
  assert.ok(formaldehyde.dipole && formaldehyde.dipole.y > 0);
});
