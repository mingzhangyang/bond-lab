import assert from 'node:assert/strict';
import test from 'node:test';
import { localizeMoleculeName } from './i18n.ts';
import { MOLECULE_CATALOG } from './moleculeCatalog.ts';
import { deriveMoleculeInsights, hasMolecularPolarity } from './moleculeInsights.ts';

test('deriveMoleculeInsights returns localized labels and empty molecule payload for no atoms', () => {
  const insights = deriveMoleculeInsights({
    atoms: [],
    bonds: [],
    language: 'ja',
  });

  assert.equal(insights.molecule, null);
  assert.equal(insights.moleculeName, null);
  assert.equal(insights.moleculeInfo, null);
  assert.equal(insights.polarityReport.classification, 'unknown');
  assert.equal(insights.polarityLabel, '不明');
  assert.equal(insights.polarityTitle, '極性');
  assert.equal(insights.structureTitle, '構造式');
  assert.equal(insights.factTitle, '豆知識');
});

test('deriveMoleculeInsights exposes no molecule identity until all atoms are bonded together', () => {
  const atoms = [
    { id: 'o', element: 'O' as const },
    { id: 'h1', element: 'H' as const },
    { id: 'h2', element: 'H' as const },
  ];
  const firstBond = { id: 'b1', source: 'o', target: 'h1', order: 1 };
  const secondBond = { id: 'b2', source: 'o', target: 'h2', order: 1 };

  for (const bonds of [[], [firstBond]]) {
    const insights = deriveMoleculeInsights({ atoms, bonds, language: 'en' });
    assert.equal(insights.molecule, null);
    assert.equal(insights.moleculeName, null);
    assert.equal(insights.moleculeInfo, null);
  }

  const water = deriveMoleculeInsights({ atoms, bonds: [firstBond, secondBond], language: 'en' });
  assert.equal(water.molecule?.name, 'Water');
  assert.equal(water.molecule?.formula, 'H₂O');
  assert.equal(water.moleculeName, 'Water');
});

test('deriveMoleculeInsights identifies known molecules and formats localized metadata', () => {
  const insights = deriveMoleculeInsights({
    atoms: [
      { id: 'c', element: 'C' },
      { id: 'o1', element: 'O' },
      { id: 'o2', element: 'O' },
    ],
    bonds: [
      { id: 'b1', source: 'c', target: 'o1', order: 2 },
      { id: 'b2', source: 'c', target: 'o2', order: 2 },
    ],
    language: 'fr',
    positions: {
      c: { x: 0, y: 0, z: 0 },
      o1: { x: -1.1, y: 0, z: 0 },
      o2: { x: 1.1, y: 0, z: 0 },
    },
  });

  assert.equal(insights.molecule?.name, 'Carbon Dioxide');
  assert.equal(insights.moleculeName, localizeMoleculeName('fr', 'Carbon Dioxide'));
  assert.equal(insights.moleculeInfo?.structure, 'O=C=O');
  assert.match(insights.moleculeInfo?.fact ?? '', /nonpolar/i);
  assert.equal(insights.polarityReport.classification, 'nonpolar');
  assert.equal(insights.polarityLabel, 'Apolaire');
  assert.equal(insights.polarityTitle, 'Polarité');
  assert.equal(insights.structureTitle, 'Structure');
  assert.equal(insights.factTitle, 'Info');
});

test('polarity applies to recognized molecules but not to formula units or loose atoms', () => {
  const build = (name: string) => {
    const template = MOLECULE_CATALOG.find((candidate) => candidate.name === name);
    assert.ok(template, name);
    return {
      atoms: template.atoms.map((element, index) => ({ id: `a${index}`, element })),
      bonds: template.bonds.map(({ a, b, order }, index) => ({ id: `b${index}`, source: `a${a}`, target: `a${b}`, order })),
    };
  };
  const water = build('Water');
  assert.equal(hasMolecularPolarity(water.atoms, water.bonds), true);
  assert.equal(hasMolecularPolarity(water.atoms, water.bonds.slice(1)), false);
  for (const name of ['Sodium Hydroxide', 'Sodium Chloride', 'Aluminum Chloride']) {
    const { atoms, bonds } = build(name);
    assert.equal(hasMolecularPolarity(atoms, bonds), false, name);
  }
  assert.equal(hasMolecularPolarity([], []), false);
});

test('the CO inspector explains the measured polarity and both conventions in all five languages', () => {
  const atoms = [{ id: 'o', element: 'O' }, { id: 'c', element: 'C' }] as const;
  const bonds = [{ id: 'b', source: 'o', target: 'c', order: 3 }];
  const positions = { o: { x: 1, y: 0, z: 0 }, c: { x: -1, y: 0, z: 0 } };
  const physical = { en: /physics/i, es: /física/i, zh: /物理/, fr: /physique/i, ja: /物理/ };
  const hemoglobin = { en: /hemoglobin/, es: /hemoglobina/, zh: /血红蛋白/, fr: /hémoglobine/, ja: /ヘモグロビン/ };
  for (const language of ['en', 'es', 'zh', 'fr', 'ja'] as const) {
    const { molecule, moleculeInfo, polarityReport } = deriveMoleculeInsights({ atoms: [...atoms], bonds, positions, language });
    assert.equal(molecule?.name, 'Carbon Monoxide');
    assert.match(moleculeInfo?.fact ?? '', hemoglobin[language]);
    assert.ok(polarityReport.dipole && polarityReport.dipole.x < 0);
    assert.match(polarityReport.reason, /0[.,]11\s*D/);
    assert.match(polarityReport.reason, /Oδ\+ → Cδ−/);
    assert.match(polarityReport.reason, physical[language]);
    assert.match(polarityReport.reason, /Cδ− → Oδ\+/);
  }
});
