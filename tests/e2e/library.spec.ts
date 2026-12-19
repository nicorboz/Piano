import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    __piano: any;
  }
}

test('répertoire : ouvrir un morceau, jouer, revenir, en ouvrir un autre', async ({ page }) => {
  await page.goto('/?test');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('song-frere-jacques')).toBeVisible({ timeout: 30_000 });
  // Seuls les morceaux vérifiés sont proposés à l'enfant.
  await expect(page.getByTestId('song-pont-avignon')).toHaveCount(0);
  await page.getByTestId('song-frere-jacques').click();
  await page.waitForFunction(() => window.__piano?.song?.id === 'frere-jacques');
  await page.getByTestId('play').click();
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.__piano.transport.now())).toBeGreaterThan(0.5);
  await page.getByTestId('back').click();
  await expect(page.getByTestId('song-ode-joie')).toBeVisible();
  await page.getByTestId('song-ode-joie').click();
  await page.waitForFunction(() => window.__piano?.song?.id === 'ode-joie');
  // Le morceau précédent ne joue plus ; le nouveau démarre à l'arrêt.
  await expect(page.getByTestId('play')).toHaveAttribute('aria-label', 'Jouer');
  await page.getByTestId('play').click();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__piano.transport.playing)).toBe(true);
});

test('espace parents : « à corriger » retire le morceau, « juste » l’ajoute', async ({ page }) => {
  await page.goto('/?test');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('song-frere-jacques')).toBeVisible({ timeout: 30_000 });
  const btn = page.getByTestId('parents');
  const bb = (await btn.boundingBox())!;
  // Un simple toucher n'ouvre pas l'espace parents.
  await btn.click();
  await expect(page.getByTestId('parents-close')).toHaveCount(0);
  await page.mouse.move(bb.x + 10, bb.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(1700);
  await page.mouse.up();
  await page.getByTestId('ko-frere-jacques').click();
  await page.getByTestId('ok-pont-avignon').click();
  await page.getByTestId('parents-close').click();
  await expect(page.getByTestId('song-frere-jacques')).toHaveCount(0);
  await expect(page.getByTestId('song-pont-avignon')).toBeVisible();
  // L'avis est gardé après rechargement.
  await page.reload();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('song-pont-avignon')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('song-frere-jacques')).toHaveCount(0);
});

test('le répertoire défile au doigt', async ({ page }) => {
  await page.goto('/?test');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('song-frere-jacques')).toBeVisible({ timeout: 30_000 });
  const scroller = page.locator('[data-scroll]').first();
  await scroller.evaluate((el) => el.scrollBy(0, 600));
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
});
