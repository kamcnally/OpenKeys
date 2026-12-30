import { test, expect, type Page } from '@playwright/test';

type OK = { useApp: { getState: () => { settingsLoaded: boolean; updateSettings: (p: object) => void } } };

/** Controls smaller than 48 CSS px in either direction, and how far the page overflows sideways. */
async function audit(page: Page) {
  return page.evaluate(() => {
    const small: string[] = [];
    const controls = document.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"]), select, textarea, [role="radio"], [role="switch"], summary');
    for (const el of controls) {
      // The on-screen piano is a keyboard, not a set of buttons: its keys follow the real ones.
      if (el.closest('.keyboard')) continue;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (!r.width || !r.height || style.visibility === 'hidden') continue;
      // Off screen until focused (the skip link) or scrolled to: not something a finger can hit now.
      if (r.bottom <= 0 || r.right <= 0 || r.left >= window.innerWidth) continue;
      // A checkbox or radio inside its label: the label is what the finger hits.
      const target = el.matches('input[type="checkbox"], input[type="radio"]') && el.closest('label') ? el.closest('label')!.getBoundingClientRect() : r;
      if (target.width < 47.5 || target.height < 47.5) small.push(`${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ').join('.') : ''} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}" ${Math.round(target.width)}x${Math.round(target.height)}`);
    }
    return { small, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
}

for (const [name, viewport] of [
  ['landscape 1280x800', { width: 1280, height: 800 }],
  ['portrait 800x1280', { width: 800, height: 1280 }],
] as const) {
  test.describe(`tablet ${name}`, () => {
    test.use({ viewport, hasTouch: true });

    test('kid mode: songs and a song screen fit, with finger-sized controls', async ({ page }) => {
      const found: Awaited<ReturnType<typeof audit>>[] = [];
      await page.goto('/?kid');
      await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
      found.push(await audit(page));
      await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
      await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
      found.push(await audit(page));
      // The keys and the notes fill the width; the whole song screen fits without scrolling.
      const kb = await page.locator('.keyboard.kid').boundingBox();
      expect(kb!.width).toBeGreaterThan(viewport.width - 40);
      expect(kb!.y + kb!.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(found).toEqual(found.map(() => ({ small: [], overflow: 0 })));
    });

    test('grown-up screens: library, practice and settings fit, with finger-sized controls', async ({ page }) => {
      const found: Awaited<ReturnType<typeof audit>>[] = [];
      await page.goto('/');
      await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
      await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ onboarded: true }));
      await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Library' }).click();
      await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
      found.push(await audit(page));
      await page.locator('.card', { hasText: 'Ode to Joy' }).getByRole('button', { name: 'Right hand' }).click();
      await expect(page.getByRole('button', { name: /Start/ })).toBeVisible();
      found.push(await audit(page));
      await page.goto('/');
      await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
      found.push(await audit(page));
      expect(found).toEqual(found.map(() => ({ small: [], overflow: 0 })));
    });
  });
}
