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

test('the dipole vector points toward the more electronegative end', () => {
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
