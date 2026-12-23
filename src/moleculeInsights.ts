import { analyzeMolecule } from './identifier.ts';
import type { Language } from './i18n.ts';
import { getMoleculeDefinition } from './moleculeCatalog.ts';
import { getCompoundModelNote, getMoleculeInfo, localizeMoleculeName } from './moleculeDisplay.ts';
import {
  calculateMolecularPolarity,
  type PolarityClass,
  type PolarityReport,
  type Position3D,
} from './polarity.ts';
import type { Atom, Bond } from './store.ts';

const POLARITY_LABELS: Record<Language, Record<PolarityClass, string>> = {
  en: { polar: 'Polar', nonpolar: 'Nonpolar', unknown: 'Unknown' },
  es: { polar: 'Polar', nonpolar: 'No polar', unknown: 'Desconocido' },
  zh: { polar: '极性', nonpolar: '非极性', unknown: '未知' },
  fr: { polar: 'Polaire', nonpolar: 'Apolaire', unknown: 'Inconnu' },
  ja: { polar: '極性', nonpolar: '無極性', unknown: '不明' },
};

const NOT_APPLICABLE_LABELS: Record<Language, string> = {
  en: 'Not applicable', es: 'No aplicable', zh: '不适用', fr: 'Sans objet', ja: '対象外',
};

const CO_POLARITY_NOTES: Record<Language, string> = {
  en: 'Despite oxygen’s higher electronegativity, measurements put the negative end of ground-state CO at carbon (≈ 0.11 D). The crossed chemistry arrow points Oδ+ → Cδ−. In physics, the dipole moment vector points Cδ− → Oδ+. Arrow length is schematic.',
  es: 'Aunque el oxígeno es más electronegativo, las mediciones sitúan el extremo negativo del CO en estado fundamental en el carbono (≈ 0,11 D). La flecha química con cruz indica Oδ+ → Cδ−. En física, el vector del momento dipolar apunta en sentido inverso (Cδ− → Oδ+). La longitud es esquemática.',
  zh: '氧的电负性更高，但实验表明，基态 CO 的负端在碳，偶极矩仅约 0.11 D。化学图中的带十字箭头指向碳（Oδ+ → Cδ−）。物理学中的偶极矩矢量指向氧（Cδ− → Oδ+）。箭头长度仅作示意。',
  fr: 'Malgré la plus forte électronégativité de l’oxygène, les mesures placent le pôle négatif du CO à l’état fondamental du côté du carbone (≈ 0,11 D). En chimie, la flèche barrée indique le sens Oδ+ → Cδ−. En physique, le vecteur moment dipolaire pointe en sens inverse (Cδ− → Oδ+). La longueur est schématique.',
  ja: '酸素のほうが電気陰性度は高いものの、実測では基底状態の CO の負極は炭素側で、双極子モーメントは約 0.11 D です。化学の十字付き矢印は Oδ+ → Cδ−、物理学の双極子モーメントベクトルは Cδ− → Oδ+ の向きです。矢印の長さは模式的です。',
};

const POLARITY_TITLES: Record<Language, string> = {
  en: 'Polarity',
  es: 'Polaridad',
  zh: '极性',
  fr: 'Polarité',
  ja: '極性',
};

const STRUCTURE_TITLES: Record<Language, string> = {
  en: 'Structure',
  es: 'Estructura',
  zh: '结构式',
  fr: 'Structure',
  ja: '構造式',
};

const FACT_TITLES: Record<Language, string> = {
  en: 'Quick Fact',
  es: 'Dato',
  zh: '小知识',
  fr: 'Info',
  ja: '豆知識',
};

export interface MoleculeInsights {
  molecule: { name: string; formula: string } | null;
  moleculeName: string | null;
  moleculeInfo: ReturnType<typeof getMoleculeInfo>;
  polarityReport: PolarityReport;
  polarityLabel: string;
  polarityTitle: string;
  structureTitle: string;
  factTitle: string;
}

function isFormulaUnitModel(moleculeName: string): boolean {
  const definition = getMoleculeDefinition(moleculeName);
  return definition !== undefined && definition.representation !== 'bond-graph';
}

/** Whether a net dipole means anything here: one valid molecule, not a formula unit. */
export function hasMolecularPolarity(atoms: Atom[], bonds: Bond[]): boolean {
  const { molecule } = analyzeMolecule(atoms, bonds);
  return molecule !== null && !isFormulaUnitModel(molecule.name);
}

interface DeriveMoleculeInsightsParams {
  atoms: Atom[];
  bonds: Bond[];
  language: Language;
  positions?: Record<string, Position3D | undefined>;
}

export function deriveMoleculeInsights({
  atoms,
  bonds,
  language,
  positions,
}: DeriveMoleculeInsightsParams): MoleculeInsights {
  const recognition = analyzeMolecule(atoms, bonds);
  const molecule = recognition.molecule;
  const isFormulaUnit = molecule !== null && isFormulaUnitModel(molecule.name);
  const moleculeName = molecule ? localizeMoleculeName(language, molecule.name) : null;
  const moleculeInfo = molecule ? getMoleculeInfo(molecule.name, language) : null;
  const polarityReport: PolarityReport = isFormulaUnit
    ? { classification: 'unknown', netDipole: 0, dipole: null, reason: getCompoundModelNote(language) }
    : molecule ? calculateMolecularPolarity(atoms, bonds, positions)
      : { classification: 'unknown', netDipole: 0, dipole: null, reason: 'A single valid connected structure is required.' };

  return {
    molecule,
    moleculeName,
    moleculeInfo,
    polarityReport: molecule?.name === 'Carbon Monoxide'
      ? { ...polarityReport, reason: CO_POLARITY_NOTES[language] }
      : polarityReport,
    polarityLabel: isFormulaUnit ? NOT_APPLICABLE_LABELS[language] : POLARITY_LABELS[language][polarityReport.classification],
    polarityTitle: POLARITY_TITLES[language],
    structureTitle: STRUCTURE_TITLES[language],
    factTitle: FACT_TITLES[language],
  };
}
