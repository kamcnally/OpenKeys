import { test, expect, type Page } from '@playwright/test';

type OK = { useApp: { getState: () => { settingsLoaded: boolean; updateSettings: (p: object) => void; settings: { kidMode: boolean; kidPart: string } } } };

// Computer keys for the C4 octave (virtual input).
const KEY: Record<number, string> = { 60: 'KeyA', 62: 'KeyS', 64: 'KeyD', 65: 'KeyF', 67: 'KeyG', 69: 'KeyH', 71: 'KeyJ' };

/** Hold the corner button for the grown-ups panel (#57). */
async function openGrownUps(page: Page) {
  await page.getByRole('button', { name: 'Grown-ups: hold to open' }).hover();
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Grown-ups' })).toBeVisible();
}

async function closeGrownUps(page: Page) {
  await page.getByRole('button', { name: 'Back to kid mode' }).click();
  await expect(page.getByRole('dialog', { name: 'Grown-ups' })).toHaveCount(0);
}

test('kid mode: pick a song, start it from the piano, follow the lit keys, earn stars, leave by holding', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  // Grown-up screens are out of reach.
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
  // The same keys for every song: three octaves, C3 to B5, and F2 to B2 for the F and G chords.
  await expect(page.locator('.keyboard.kid .key.white')).toHaveCount(25);
  await expect(page.locator('.keyboard.kid [data-midi="41"]')).toHaveCount(1);
  await expect(page.locator('.keyboard.kid [data-midi="83"]')).toHaveCount(1);
  // The child's song screen has no settings: just Play and Listen.
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Music staff' })).toHaveCount(0);
  // Two note views: falling notes (default) and the music staff, chosen by a grown-up; the rest of the test plays on the staff.
  await expect(page.getByRole('img', { name: 'Falling notes' })).toBeVisible();
  await openGrownUps(page);
  const view = page.getByRole('radiogroup', { name: 'How the notes move' });
  await view.getByRole('radio', { name: 'Music staff' }).click();
  await expect(view.getByRole('radio', { name: 'Music staff' })).toHaveAttribute('aria-checked', 'true');
  // Closing the panel goes back to the song.
  await closeGrownUps(page);
  await expect(page.locator('.kid-play-title')).toHaveText('Mary Had a Little Lamb');
  await expect(page.getByRole('img', { name: 'Notes on a music staff' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Falling notes' })).toHaveCount(0);
  // Listen plays the song without waiting: melody keys go down by themselves.
  await page.getByRole('button', { name: /Listen/ }).click();
  // The staff view counts in for at least 7.3 s before the first melody note.
  await expect(page.locator('.keyboard.kid .key.play-R').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Stop/ }).click();
  await expect(page.getByRole('button', { name: /Listen/ })).toBeVisible();
  await page.waitForTimeout(2600); // a song that just ended waits a moment before a key restarts it
  // Count the backing notes the app plays (bass and chords sit below middle C).
  await page.evaluate(() => {
    const g = globalThis as unknown as { __openkeys: { runtime: { engine: { player: { playNow: (n: { midi: number }[], d?: number) => void } } } }; __backing: number };
    const player = g.__openkeys.runtime.engine.player;
    const orig = player.playNow.bind(player);
    g.__backing = 0;
    player.playNow = (notes, d) => {
      g.__backing += notes.filter((n) => n.midi < 60).length;
      orig(notes, d);
    };
  });
  // Any piano key starts the song.
  await page.keyboard.press('KeyJ');
  // Mary, right hand: 26 notes. Play each key when it lights up.
  for (let i = 0; i < 26; i++) {
    const midi = await page.waitForFunction(() => {
      const el = document.querySelector('.keyboard.kid .key.up-R');
      return el ? Number((el as HTMLElement).dataset.midi) : false;
    }, undefined, { timeout: 15_000 });
    const k = KEY[(await midi.jsonValue()) as number];
    await page.keyboard.down(k);
    await page.waitForTimeout(50);
    await page.keyboard.up(k);
    await page.waitForTimeout(50);
  }
  // Mary has 8 bars of bass and chords: the backing played along with the child.
  expect(await page.evaluate(() => (globalThis as unknown as { __backing: number }).__backing)).toBeGreaterThan(40);
  const done = page.getByRole('dialog', { name: 'Song finished' });
  await expect(done).toBeVisible({ timeout: 15_000 });
  await expect(done.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  await done.getByRole('button', { name: /Songs/ }).click();
  await expect(page.getByRole('button', { name: /Mary Had a Little Lamb/ }).getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  // A tap on the grown-up button does nothing; holding it opens the grown-ups panel.
  await page.getByRole('button', { name: 'Grown-ups: hold to open' }).click();
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Grown-ups' })).toHaveCount(0);
  await openGrownUps(page);
  // The song just played counts as a day played.
  await expect(page.getByText(/Days played: 1 this week/)).toBeVisible();
  await page.getByRole('button', { name: 'Leave kid mode' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  expect(await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settings.kidMode)).toBe(false);
});

test('kid mode: a song imported in the Library shows under My songs and plays', async ({ page }) => {
  type W = { __openkeys: OK };
  const setKid = (on: boolean) => page.evaluate((v) => (globalThis as unknown as W).__openkeys.useApp.getState().updateSettings({ kidMode: v }), on);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as W).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as W).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  // No imported songs yet: kid mode has no My songs row.
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'My songs' })).toHaveCount(0);
  // A grown-up imports a two-hand ABC file in the Library.
  await setKid(false);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Library' }).or(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' })).first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Import a file/ }).click();
  const abc = 'X:1\nT:Test tune for kids\nM:4/4\nL:1/4\nQ:1/4=100\nK:C\nV:1 clef=treble\nE D C2 | E D C2 |]\nV:2 clef=bass\nC,4 | G,,2 C,2 |]\n';
  await (await chooser).setFiles({ name: 'test-tune.abc', mimeType: 'text/plain', buffer: Buffer.from(abc) });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  // Back in kid mode, the song is in its own row and opens like the built-in songs.
  await setKid(true);
  await expect(page.getByRole('heading', { name: 'My songs' })).toBeVisible();
  await page.getByRole('button', { name: /Test tune for kids/ }).click();
  await expect(page.locator('.kid-play-title')).toHaveText('Test tune for kids');
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
  await expect(page.locator('.keyboard.kid .key.white')).toHaveCount(25);
});

test('kid mode: the music switch turns the backing music off and on', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  await openGrownUps(page);
  const music = page.getByRole('radiogroup', { name: 'Background music' });
  // On by default.
  await expect(music.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true');
  await music.getByRole('radio', { name: 'Off' }).click();
  await expect(music.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
  await closeGrownUps(page);
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  // Count the backing notes the app plays (bass and chords sit below middle C).
  await page.evaluate(() => {
    const g = globalThis as unknown as { __openkeys: { runtime: { engine: { player: { playNow: (n: { midi: number }[], d?: number) => void } } } }; __backing: number };
    const player = g.__openkeys.runtime.engine.player;
    const orig = player.playNow.bind(player);
    g.__backing = 0;
    player.playNow = (notes, d) => {
      g.__backing += notes.filter((n) => n.midi < 60).length;
      orig(notes, d);
    };
  });
  await page.getByRole('button', { name: /Play/ }).click();
  for (let i = 0; i < 8; i++) {
    const midi = await page.waitForFunction(() => {
      const el = document.querySelector('.keyboard.kid .key.up-R');
      return el ? Number((el as HTMLElement).dataset.midi) : false;
    }, undefined, { timeout: 15_000 });
    const k = KEY[(await midi.jsonValue()) as number];
    await page.keyboard.down(k);
    await page.waitForTimeout(50);
    await page.keyboard.up(k);
    await page.waitForTimeout(50);
  }
  expect(await page.evaluate(() => (globalThis as unknown as { __backing: number }).__backing)).toBe(0);
  await page.getByRole('button', { name: /Stop/ }).click();
  // The choice is remembered.
  await page.reload();
  await openGrownUps(page);
  await expect(page.getByRole('radiogroup', { name: 'Background music' }).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
});

test('kid mode: a grown-up picks Wait and a slower speed; both are remembered and the song still ends with stars', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  await openGrownUps(page);
  const mode = page.getByRole('radiogroup', { name: 'When a note is missed' });
  const speed = page.getByRole('radiogroup', { name: 'Speed' });
  // Flow at 80 % by default.
  await expect(mode.getByRole('radio', { name: 'Flow' })).toHaveAttribute('aria-checked', 'true');
  await expect(speed.getByRole('radio', { name: '80 %' })).toHaveAttribute('aria-checked', 'true');
  await mode.getByRole('radio', { name: 'Wait' }).click();
  await speed.getByRole('radio', { name: '60 %' }).click();
  await page.reload();
  await openGrownUps(page);
  await expect(mode.getByRole('radio', { name: 'Wait' })).toHaveAttribute('aria-checked', 'true');
  await expect(speed.getByRole('radio', { name: '60 %' })).toHaveAttribute('aria-checked', 'true');
  await closeGrownUps(page);

  await page.getByRole('button', { name: /Hot Cross Buns/ }).click();
  await page.getByRole('button', { name: /Play/ }).click();
  // Wait mode: nothing moves on until the right key is pressed, however long the child takes.
  const done = page.getByRole('dialog', { name: 'Song finished' });
  for (let i = 0; i < 40 && !(await done.isVisible()); i++) {
    const next = await page.waitForFunction(() => {
      if (document.querySelector('[role="dialog"]')) return -1;
      const el = document.querySelector('.keyboard.kid .key.up-R');
      return el ? Number((el as HTMLElement).dataset.midi) : false;
    }, undefined, { timeout: 15_000 });
    const midi = (await next.jsonValue()) as number;
    if (midi < 0) break;
    if (i === 3) await page.waitForTimeout(3000); // a long think mid-song costs nothing
    await page.keyboard.down(KEY[midi]);
    await page.waitForTimeout(60);
    await page.keyboard.up(KEY[midi]);
    await page.waitForTimeout(60);
  }
  await expect(done).toBeVisible({ timeout: 15_000 });
  await expect(done.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
});

test('songs that need more keys than the keyboard has are flagged, in kid mode and the Library', async ({ page }) => {
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  // The default 61 keys fit every kid song.
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await expect(page.getByText(/more than this keyboard has/)).toHaveCount(0);
  // One octave, C4 to C5.
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ range: { low: 60, high: 72 } }));
  await expect(page.getByText(/more than this keyboard has/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Hot Cross Buns/ })).not.toContainText('more than this keyboard has');
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ kidMode: false }));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Library' }).click();
  await expect(page.locator('.card', { hasText: 'Ode to Joy' }).locator('.range-note')).toContainText('outside your keyboard (C4–C5)');
});

test('kid mode: can open on every launch, and has no external links or requests to other sites', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  const elsewhere: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== new URL(baseURL!).origin && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) elsewhere.push(r.url());
  });
  const external = () =>
    page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((a) => a.origin !== location.origin).map((a) => a.href));
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ onboarded: true, inputSource: 'virtual' }));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('tab', { name: 'Practice' }).click();
  await page.getByLabel('Open in kid mode every time').check();
  // The next launch opens in kid mode.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  expect(await external()).toEqual([]);
  await page.getByRole('button', { name: /Twinkle/ }).click();
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
  expect(await external()).toEqual([]);
  // A grown-up leaves it; the launch after that is kid mode again.
  await openGrownUps(page);
  expect(await external()).toEqual([]);
  await page.getByRole('button', { name: 'Leave kid mode' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  expect(elsewhere).toEqual([]);
});

test('kid mode keeps the microphone when a grown-up chose it, and its set-up opens there', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ onboarded: true, inputSource: 'mic' }));
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ kidMode: true }));
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  await expect(page.getByRole('button', { name: 'Turn on the microphone' })).toBeVisible();
  expect(await page.evaluate(() => (globalThis as unknown as { __openkeys: { useApp: { getState: () => { settings: { inputSource: string } } } } }).__openkeys.useApp.getState().settings.inputSource)).toBe('mic');
  await page.getByRole('button', { name: 'Set up', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Calibration' })).toBeVisible();
});

/** Press every lit key together (a chord in one go); false once the song has finished. */
async function playLit(page: Page) {
  type V = { __openkeys: { runtime: { virtual: { press: (m: number, t: number) => void; release: (m: number, t: number) => void } } } };
  const lit = await page.waitForFunction(() => {
    if (document.querySelector('[role="dialog"][aria-label="Song finished"]')) return -1;
    const keys = [...document.querySelectorAll<HTMLElement>('.keyboard.kid .key.up-L, .keyboard.kid .key.up-R')].map((el) => Number(el.dataset.midi));
    return keys.length ? keys : false;
  }, undefined, { timeout: 20_000 });
  const keys = (await lit.jsonValue()) as number[] | -1;
  if (keys === -1) return false;
  await page.evaluate((ks) => {
    const v = (globalThis as unknown as V).__openkeys.runtime.virtual;
    for (const k of ks) v.press(k, performance.now());
  }, keys);
  await page.waitForTimeout(120);
  await page.evaluate((ks) => {
    const v = (globalThis as unknown as V).__openkeys.runtime.virtual;
    for (const k of ks) v.release(k, performance.now());
  }, keys);
  await page.waitForTimeout(80);
  return true;
}

test('kid mode: a grown-up picks a part; the song in chords, then the next part', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual', kidPractice: 'wait' }));
  const part = () => page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settings.kidPart);
  const what = page.getByRole('radiogroup', { name: 'What to play' });
  const choose = async (name: string) => {
    await openGrownUps(page);
    await what.getByRole('radio', { name, exact: true }).click();
    await closeGrownUps(page);
  };
  // Following the path by default; a fixed part hides the Next step.
  await expect(page.getByRole('button', { name: /^Next:/ })).toBeVisible();
  await choose('Left hand: chords');
  await expect(page.getByRole('button', { name: /^Next:/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Hot Cross Buns/ }).click();
  await expect(page.locator('.kid-chord-now')).toHaveText('C');
  await expect(page.locator('.kid-chord-keys')).toHaveText('C E G');
  // The song in chords (Hot Cross Buns: C | C | C G | C), three keys at a time; the app plays the tune.
  await page.getByRole('button', { name: /^Play$/ }).click();
  const done = page.getByRole('dialog', { name: 'Song finished' });
  let chords = 0;
  for (; chords < 12 && (await playLit(page)); chords++);
  expect(chords).toBe(5);
  await expect(done.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  // Stars earned: the next part is offered.
  await done.getByRole('button', { name: /Next: Both hands: one note/ }).click();
  expect(await part()).toBe('bothRoots');
  await page.getByRole('button', { name: 'Back to the songs' }).click();
  const tile = page.getByRole('button', { name: /Hot Cross Buns/ });
  await expect(tile.getByRole('img', { name: '0 of 3 stars' })).toBeVisible();
  await choose('Left hand: chords');
  await expect(tile.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  await expect(tile).toContainText('Next: Both hands: one note');
  // The tune's stars are kept apart.
  await choose('Tune');
  await expect(tile.getByRole('img', { name: '0 of 3 stars' })).toBeVisible();
});

test('kid mode: the path starts with middle C, brings in the first notes, then offers Listen before the first song', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  const done = page.getByRole('dialog', { name: 'Song finished' });
  // A fresh start: the Next step is finding middle C, with the thumb (1) on it.
  await page.getByRole('button', { name: 'Next: Find middle C' }).click();
  await expect(page.locator('.kid-meet')).toContainText('Middle C is the white key just to their left');
  await expect(page.getByRole('button', { name: /Listen/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Play$/ }).click();
  for (let i = 0; i < 10 && (await playLit(page)); i++);
  await expect(done).toBeVisible();
  // Then the first song's notes, with their fingers.
  await done.getByRole('button', { name: 'Next: Meet C, D, E and G' }).click();
  await expect(page.locator('.kid-meet .kid-finger')).toHaveText(['1', '2', '3', '5']);
  await page.getByRole('button', { name: /^Play$/ }).click();
  for (let i = 0; i < 30 && (await playLit(page)); i++);
  await expect(done).toBeVisible();
  // The song list now shows the step after those two.
  await done.getByRole('button', { name: /Songs/ }).click();
  await expect(page.getByRole('button', { name: 'Next: Long notes' })).toBeVisible();
  // A grown-up moves the child on to Mary: a song not played yet offers Listen first.
  await openGrownUps(page);
  await expect(page.getByText(/Path: 2 of \d+ steps done/)).toBeVisible();
  await page.locator('.kid-path-list summary').click();
  await page.locator('.kid-path-list li', { hasText: /^Mary Had a Little Lamb/ }).first().getByRole('button', { name: 'Start here' }).click();
  await closeGrownUps(page);
  await page.getByRole('button', { name: 'Next: Mary Had a Little Lamb' }).click();
  await expect(page.locator('.kid-overlay .btn.primary')).toContainText('Listen');
});

test('kid mode: notes only lights the key to play only after a wrong note', async ({ page }) => {
  test.setTimeout(60_000);
  type V = { __openkeys: { runtime: { virtual: { press: (m: number, t: number) => void; release: (m: number, t: number) => void } } } };
  const tap = async (midi: number) => {
    await page.evaluate((m) => (globalThis as unknown as V).__openkeys.runtime.virtual.press(m, performance.now()), midi);
    await page.waitForTimeout(100);
    await page.evaluate((m) => (globalThis as unknown as V).__openkeys.runtime.virtual.release(m, performance.now()), midi);
    await page.waitForTimeout(100);
  };
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  await openGrownUps(page);
  await page.locator('.kid-path-list summary').click();
  await page.locator('.kid-path-list li', { hasText: /^Read the notes/ }).getByRole('button', { name: 'Start here' }).click();
  await closeGrownUps(page);
  await page.getByRole('button', { name: 'Next: Read the notes' }).click();
  await expect(page.locator('.kid-meet')).toContainText('No letters this time');
  await page.getByRole('button', { name: /^Play$/ }).click();
  const lit = page.locator('.keyboard.kid .key.up-R');
  // Middle C is first, but no key lights up for it.
  await page.waitForTimeout(1500);
  await expect(lit).toHaveCount(0);
  // A wrong note lights the key; the right one puts the light out again.
  await tap(71);
  await expect(lit).toHaveAttribute('data-midi', '60');
  await tap(60);
  await expect(lit).toHaveCount(0);
  for (const m of [64, 62, 67, 65, 64, 60]) await tap(m);
  const done = page.getByRole('dialog', { name: 'Song finished' });
  await expect(done).toBeVisible();
  await expect(done.getByRole('button', { name: 'Next: Mary Had a Little Lamb · Notes only' })).toBeVisible();
});

test('kid mode: a press near the edge of a button still counts, though the button shrinks while pressed', async ({ page }) => {
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  // Press 6 px in from the left edge (mid-height, inside a pill's round end), hold until the press
  // animation has shrunk the control, then let go.
  const pressEdge = async (name: RegExp) => {
    const box = (await page.getByRole('button', { name }).boundingBox())!;
    await page.mouse.move(box.x + 6, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(400);
    await page.mouse.up();
  };
  await pressEdge(/Mary Had a Little Lamb/);
  await expect(page.getByRole('button', { name: /Listen/ })).toBeVisible();
  await pressEdge(/Listen/);
  await expect(page.getByRole('button', { name: /Stop/ })).toBeVisible();
});

test('kids only: the app stays in kid mode, and the grown-ups panel has no way out until it is turned off', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await openGrownUps(page);
  await expect(page.getByRole('button', { name: 'Leave kid mode' })).toBeVisible();
  await page.getByLabel(/Kids only/).check();
  await expect(page.getByRole('button', { name: 'Leave kid mode' })).toHaveCount(0);
  // A plain launch (no ?kid) opens kid mode, and switching kid mode off from anywhere changes nothing.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ kidMode: false }));
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  // Turning kids only off brings the way out back.
  await openGrownUps(page);
  await page.getByLabel(/Kids only/).uncheck();
  await page.getByRole('button', { name: 'Leave kid mode' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});
