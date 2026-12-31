import { test, expect } from '@playwright/test';

type OK = { useApp: { getState: () => { settingsLoaded: boolean; updateSettings: (p: object) => void; settings: { kidMode: boolean } } } };

// Computer keys for the C4 octave (virtual input).
const KEY: Record<number, string> = { 60: 'KeyA', 62: 'KeyS', 64: 'KeyD', 65: 'KeyF', 67: 'KeyG', 69: 'KeyH', 71: 'KeyJ' };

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
  // Two note views: falling notes (default) and the music staff; the rest of the test plays on the staff.
  await expect(page.getByRole('img', { name: 'Falling notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Music staff' }).click();
  await expect(page.getByRole('button', { name: 'Music staff' })).toHaveAttribute('aria-pressed', 'true');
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
  // A tap on the grown-up button does nothing; holding it leaves kid mode.
  const exit = page.getByRole('button', { name: 'Grown-ups: hold to leave kid mode' });
  await exit.click();
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await exit.hover();
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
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
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  const music = page.getByRole('radiogroup', { name: 'Background music' });
  // On by default.
  await expect(music.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true');
  await music.getByRole('radio', { name: 'Off' }).click();
  await expect(music.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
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
  // The switch can't change mid-song: it is out of the way.
  await expect(music).toHaveCount(0);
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
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  await expect(page.getByRole('radiogroup', { name: 'Background music' }).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
});

test('kid mode: a grown-up picks Wait and a slower speed; both are remembered and the song still ends with stars', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  await page.getByRole('button', { name: /Hot Cross Buns/ }).click();
  const mode = page.getByRole('radiogroup', { name: 'When a note is missed' });
  const speed = page.getByRole('radiogroup', { name: 'Speed' });
  // Flow at 80 % by default.
  await expect(mode.getByRole('radio', { name: 'Flow' })).toHaveAttribute('aria-checked', 'true');
  await expect(speed.getByRole('radio', { name: '80 %' })).toHaveAttribute('aria-checked', 'true');
  await mode.getByRole('radio', { name: 'Wait' }).click();
  await speed.getByRole('radio', { name: '60 %' }).click();
  await page.reload();
  await page.getByRole('button', { name: /Hot Cross Buns/ }).click();
  await expect(mode.getByRole('radio', { name: 'Wait' })).toHaveAttribute('aria-checked', 'true');
  await expect(speed.getByRole('radio', { name: '60 %' })).toHaveAttribute('aria-checked', 'true');

  await page.getByRole('button', { name: /Play/ }).click();
  // Neither can change mid-song: they are out of the way.
  await expect(mode).toHaveCount(0);
  await expect(speed).toHaveCount(0);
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
  const exit = page.getByRole('button', { name: 'Grown-ups: hold to leave kid mode' });
  await exit.hover();
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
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

test('kid mode: the chords warm-up, then the song in chords, then the next step', async ({ page }) => {
  test.setTimeout(120_000);
  type V = { __openkeys: OK & { runtime: { virtual: { press: (m: number, t: number) => void; release: (m: number, t: number) => void } } } };
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as V).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as V).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual', kidPractice: 'wait' }));
  // Press every lit key together (a chord in one go); -1 once the song has finished.
  const playLit = async () => {
    const lit = await page.waitForFunction(() => {
      if (document.querySelector('[role="dialog"]')) return -1;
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
  };
  const what = page.getByRole('radiogroup', { name: 'What to play' });
  // Chords chosen on the song list; the tile's stars are the chord stars.
  await what.getByRole('radio', { name: 'Chords', exact: true }).click();
  await page.getByRole('button', { name: /Hot Cross Buns/ }).click();
  await expect(what.getByRole('radio', { name: 'Chords', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.kid-chord-now')).toHaveText('C');
  await expect(page.locator('.kid-chord-keys')).toHaveText('C E G');
  // Meet the chords: C, C, G, G, C, each held until the next one comes.
  await page.getByRole('button', { name: /Meet the chords/ }).click();
  await page.getByRole('button', { name: /Play/ }).click();
  const done = page.getByRole('dialog', { name: 'Song finished' });
  for (let i = 0; i < 10 && (await playLit()); i++);
  await expect(done).toContainText('Now play the song');
  await done.getByRole('button', { name: /Play the song/ }).click();
  // The song in chords (Hot Cross Buns: C | C | C G | C), three keys at a time; the app plays the tune.
  await page.getByRole('button', { name: /^Play$/ }).click();
  let chords = 0;
  for (; chords < 12 && (await playLit()); chords++);
  expect(chords).toBe(5);
  await expect(done.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  // Stars earned: the next step is offered.
  await done.getByRole('button', { name: /Next: Tune \+ 1 note/ }).click();
  await expect(what.getByRole('radio', { name: 'Tune + 1 note' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Back to the songs' }).click();
  const tile = page.getByRole('button', { name: /Hot Cross Buns/ });
  await expect(tile.getByRole('img', { name: '0 of 3 stars' })).toBeVisible();
  await what.getByRole('radio', { name: 'Chords', exact: true }).click();
  await expect(tile.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  await expect(tile).toContainText('Next: Tune + 1 note');
  // The tune's stars are kept apart.
  await what.getByRole('radio', { name: 'Tune', exact: true }).click();
  await expect(tile.getByRole('img', { name: '0 of 3 stars' })).toBeVisible();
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
