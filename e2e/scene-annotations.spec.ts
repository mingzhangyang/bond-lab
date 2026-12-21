import { expect, test, type Page } from '@playwright/test';

async function build(page: Page, name: string) {
  await page.evaluate(async (moleculeName) => {
    const path = '/src/moleculeCatalog.ts';
    const { MOLECULE_CATALOG } = await import(/* @vite-ignore */ path);
    const template = MOLECULE_CATALOG.find((candidate: { name: string }) => candidate.name === moleculeName);
    const state = window.__bondlabStore!.getState();
    state.clear();
    const ids = template.atoms.map((element: 'C') => state.addAtom(element));
    for (const { a, b, order } of template.bonds) {
      for (let i = 0; i < order; i++) state.addBond(ids[a], ids[b]);
    }
  }, name);
}

/** What the live scene draws: label meshes, and the arrow's direction if it is shown. */
const readAnnotations = (page: Page) => page.evaluate(async () => {
  const path = '/src/physicsState.ts';
  const { getPhysicsSceneState } = await import(/* @vite-ignore */ path);
  const { atomMeshRefs, atomPositions } = getPhysicsSceneState();
  const scene = (Object.values(atomMeshRefs) as any[])[0]?.__r3f.root.getState().scene;
  const labels: string[] = [];
  let arrow: number[] | null = null;
  scene?.traverse((object: any) => {
    if (object.name.startsWith('atom-label-') && object.visible) labels.push(object.name.slice('atom-label-'.length));
    if (object.name === 'dipole-arrow' && object.visible) {
      const axis = object.position.clone().set(0, 1, 0).applyQuaternion(object.quaternion);
      arrow = axis.toArray();
    }
  });
  const atoms = window.__bondlabStore!.getState().atoms.map((atom) => ({
    element: atom.element, position: atomPositions[atom.id]?.toArray() as number[],
  }));
  return { labels: labels.sort(), arrow: arrow as number[] | null, atoms };
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('bondlab-onboarding-version', '2026-03-quickstart-v1');
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__bondlabStore && document.querySelector('canvas')));
});

test('atoms carry their symbols and water shows a dipole from hydrogen to oxygen', async ({ page }) => {
  await build(page, 'Water');
  await expect.poll(async () => (await readAnnotations(page)).labels).toEqual(['H', 'H', 'O']);
  await expect.poll(async () => (await readAnnotations(page)).arrow).not.toBeNull();
  await page.waitForTimeout(1500);
  const { arrow, atoms } = await readAnnotations(page);
  const [oxygen, first, second] = atoms.map((atom) => atom.position);
  const toOxygen = oxygen.map((value, i) => value - (first[i] + second[i]) / 2);
  const cosine = arrow!.reduce((sum, value, i) => sum + value * toOxygen[i], 0) / Math.hypot(...toOxygen);
  expect(cosine).toBeGreaterThan(0.99);
});

for (const name of ['Carbon Dioxide', 'Benzene', 'Sodium Hydroxide', 'Sodium Chloride']) {
  test(`${name} settles without a dipole arrow`, async ({ page }) => {
    await build(page, name);
    await expect.poll(async () => (await readAnnotations(page)).labels.length).toBeGreaterThan(1);
    await page.waitForTimeout(6000);
    expect((await readAnnotations(page)).arrow).toBeNull();
  });
}

test('labels and the arrow can be switched off, and stay off after a reload', async ({ page }) => {
  await build(page, 'Water');
  await expect.poll(async () => (await readAnnotations(page)).arrow).not.toBeNull();
  await page.getByTestId('settings-menu-button').click();
  await page.getByRole('menuitemcheckbox', { name: 'Atom symbols' }).click();
  await page.getByRole('menuitemcheckbox', { name: /Dipole arrow/ }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Atom symbols' })).toHaveAttribute('aria-checked', 'false');
  await expect.poll(async () => (await readAnnotations(page)).labels).toEqual([]);
  expect((await readAnnotations(page)).arrow).toBeNull();

  await page.reload();
  await page.waitForFunction(() => Boolean(window.__bondlabStore && document.querySelector('canvas')));
  await build(page, 'Water');
  await page.waitForTimeout(1500);
  const { labels, arrow, atoms } = await readAnnotations(page);
  expect(atoms).toHaveLength(3);
  expect(labels).toEqual([]);
  expect(arrow).toBeNull();
});
