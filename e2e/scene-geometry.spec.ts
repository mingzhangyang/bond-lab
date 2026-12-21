import { expect, test, type Page } from '@playwright/test';

async function build(page: Page, name: string) {
  await page.evaluate(async (moleculeName) => {
    const path = '/src/data/moleculeTemplates.ts';
    const { MOLECULE_TEMPLATES } = await import(/* @vite-ignore */ path);
    const template = MOLECULE_TEMPLATES.find((candidate: { name: string }) => candidate.name === moleculeName);
    const state = window.__bondlabStore!.getState();
    state.clear();
    const ids = template.atoms.map((element: 'C') => state.addAtom(element));
    for (const { a, b, order } of template.bonds) {
      for (let i = 0; i < order; i++) state.addBond(ids[a], ids[b]);
    }
  }, name);
}

/** Screen-space extent of the molecule, and the camera distance, from the live scene. */
const readScene = (page: Page) => page.evaluate(async () => {
  const path = '/src/physicsState.ts';
  const { getPhysicsSceneState } = await import(/* @vite-ignore */ path);
  const meshes = Object.values(getPhysicsSceneState().atomMeshRefs) as any[];
  const camera = meshes[0]?.__r3f.root.getState().camera;
  const points = meshes.map((mesh) => mesh.position.clone().project(camera));
  return {
    distance: camera ? camera.position.length() as number : 0,
    left: Math.min(...points.map((point) => (point.x + 1) / 2 * innerWidth)),
    right: Math.max(...points.map((point) => (point.x + 1) / 2 * innerWidth)),
    top: Math.min(...points.map((point) => (1 - point.y) / 2 * innerHeight)),
    bottom: Math.max(...points.map((point) => (1 - point.y) / 2 * innerHeight)),
  };
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('bondlab-onboarding-version', '2026-03-quickstart-v1');
  });
});

test('ethene settles flat and is reported as nonpolar and strain-free', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__bondlabStore && document.querySelector('canvas')));
  await build(page, 'Ethene');
  await expect(page.getByText('Nonpolar', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('100/100')).toBeVisible();
  await expect(page.getByText(/Geometry strain/)).toHaveCount(0);
});

test('the camera backs off for a large molecule, yields to manual zoom and resets on clear', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__bondlabStore && document.querySelector('canvas')));
  await build(page, 'Leucine');
  await expect.poll(async () => (await readScene(page)).distance, { timeout: 15_000 }).toBeGreaterThan(11);
  await expect.poll(async () => {
    const { left, right, top, bottom } = await readScene(page);
    return left > 320 && right < 960 && top > 0 && bottom < 800;
  }, { timeout: 15_000 }).toBe(true);

  const before = (await readScene(page)).distance;
  await page.mouse.move(640, 780);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await readScene(page)).distance).toBeLessThan(before * 0.9);
  const zoomed = (await readScene(page)).distance;
  await page.waitForTimeout(1000);
  expect((await readScene(page)).distance).toBeLessThan(zoomed + 0.5);

  await page.evaluate(() => window.__bondlabStore!.getState().clear());
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__bondlabStore!.getState().addAtom('C'));
  await expect.poll(async () => (await readScene(page)).distance).toBeCloseTo(10, 0);
});
