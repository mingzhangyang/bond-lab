import assert from 'node:assert/strict';
import test from 'node:test';
import { getMessages, localizeMoleculeName, translateStabilityIssue } from './i18n.ts';

test('getMessages returns English defaults', () => {
  const en = getMessages('en');
  assert.equal(en.ui.menu, 'Menu');
  assert.equal(en.ui.instructions, 'Instructions');
  assert.equal(en.ui.addElement, 'Add Element');
  assert.equal(en.ui.educationalDisclaimerTitle, 'About the science in BondLab');
  assert.equal(en.ui.educationalDisclaimerShort, 'For education and fun — simplified chemistry model.');
  assert.equal(en.onboarding.replay, 'Replay Quick Start');
  assert.equal(en.challenge.title, 'Challenge');
  assert.ok(en.ui.controlsList.includes('Hold Shift + drag a single bond to rotate'));
  assert.ok(en.ui.controlsList.includes('Tap a bond to select it, then use Upgrade/Delete actions'));
  assert.ok(en.onboarding.steps.explore.points.includes('Use Delete mode to remove atoms or bonds you do not want.'));
  assert.equal(en.elements.Fe, 'Iron');
  assert.equal(en.elements.Mg, 'Magnesium');
  assert.equal(en.elements.Cu, 'Copper');
  assert.equal(en.elements.Al, 'Aluminum');
  assert.equal(en.elements.Ca, 'Calcium');
  assert.equal(en.elements.Na, 'Sodium');
  assert.equal(en.elements.K, 'Potassium');
});

test('getMessages returns Spanish copy', () => {
  const es = getMessages('es');
  assert.equal(es.ui.addElement, 'Agregar elemento');
  assert.equal(es.challenge.title, 'Desafío');
});

test('getMessages returns Chinese, French, and Japanese copy', () => {
  const zh = getMessages('zh');
  assert.equal(zh.ui.instructionsTitle, '使用说明');
  assert.equal(zh.ui.instructions, '使用说明');
  assert.equal(zh.ui.addElement, '添加元素');
  assert.equal(zh.ui.educationalDisclaimerShort, '仅供科普与娱乐参考');
  assert.equal(zh.onboarding.welcomeTitle, '30 秒完成你的第一个分子');
  assert.equal(zh.onboarding.replay, '快速上手');
  assert.equal(zh.challenge.title, '挑战');
  assert.ok(zh.ui.controlsList.includes('按住 Shift 并拖动单键可旋转'));
  assert.ok(zh.ui.controlsList.includes('点击键先选中，再用升级/删除按钮操作'));

  const fr = getMessages('fr');
  assert.equal(fr.ui.addElement, 'Ajouter un élément');
  assert.equal(fr.onboarding.menu, 'Démarrage rapide');
  assert.equal(fr.ui.educationalDisclaimerTitle, 'À propos de la science dans BondLab');
  assert.equal(fr.challenge.title, 'Défi');

  const ja = getMessages('ja');
  assert.equal(ja.ui.addElement, '元素を追加');
  assert.equal(ja.ui.educationalDisclaimerShort, '学習と体験向けの簡略化した化学モデルです。');
  assert.equal(ja.onboarding.finish, '構築を始める');
  assert.equal(ja.challenge.title, 'チャレンジ');
  assert.ok(ja.ui.controlsList.includes('Shiftを押しながら単結合をドラッグして回転'));
  assert.ok(ja.ui.controlsList.includes('結合をタップして選択し、強化/削除ボタンを使う'));
});

test('localizeMoleculeName translates known names and falls back for unknown ones', () => {
  assert.equal(localizeMoleculeName('es', 'Water'), 'Agua');
  assert.equal(localizeMoleculeName('es', 'Unknown Molecule'), 'Molécula desconocida');
  assert.equal(localizeMoleculeName('es', 'Sulfur Dioxide'), 'Dióxido de azufre');
  assert.equal(localizeMoleculeName('zh', 'Water'), '水');
  assert.equal(localizeMoleculeName('zh', 'Phosphorus Trichloride'), '三氯化磷');
  assert.equal(localizeMoleculeName('fr', 'Water'), 'Eau');
  assert.equal(localizeMoleculeName('fr', 'Hydrogen Chloride'), "Chlorure d'hydrogène");
  assert.equal(localizeMoleculeName('ja', 'Water'), '水');
  assert.equal(localizeMoleculeName('ja', 'Hydrogen Sulfide'), '硫化水素');
  assert.equal(localizeMoleculeName('es', 'Custom Name'), 'Custom Name');
});

test('translateStabilityIssue localizes valency issue strings', () => {
  const exceeded = 'O has exceeded its maximum valency (3/2 bonds).';
  const unsatisfied = 'C has unsatisfied valency (2/4 bonds).';
  const metalExceeded = 'Fe has exceeded its maximum valency (5/2 bonds).';

  assert.equal(
    translateStabilityIssue('es', exceeded),
    'O excedió su valencia máxima (3/2 enlaces).',
  );
  assert.equal(
    translateStabilityIssue('es', unsatisfied),
    'C tiene valencia insatisfecha (2/4 enlaces).',
  );
  assert.equal(
    translateStabilityIssue('es', metalExceeded),
    'Fe excedió su valencia máxima (5/2 enlaces).',
  );
});

test('scene aid settings are translated into every language', () => {
  const messages = (['en', 'es', 'zh', 'fr', 'ja'] as const).map((language) => getMessages(language).ui);
  assert.equal(new Set(messages.map((ui) => ui.atomLabels)).size, 5);
  assert.equal(new Set(messages.map((ui) => ui.dipoleArrow)).size, 5);
});
