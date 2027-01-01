// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

/** A fake Screen Wake Lock API: the "browser" can drop the lock, as it does when the page is hidden. */
function fakeWakeLock() {
  const held: { released: boolean; release: () => Promise<void>; drop: () => void; addEventListener: (t: string, cb: () => void) => void }[] = [];
  const api = {
    requests: 0,
    held,
    async request() {
      api.requests++;
      let onRelease = () => {};
      const l = {
        released: false,
        async release() {
          l.released = true;
          onRelease();
        },
        drop() {
          l.released = true;
          onRelease();
        },
        addEventListener: (_t: string, cb: () => void) => {
          onRelease = cb;
        },
      };
      held.push(l);
      return l;
    },
  };
  return api;
}

let visibility: DocumentVisibilityState = 'visible';

async function load() {
  vi.resetModules();
  const api = fakeWakeLock();
  Object.defineProperty(navigator, 'wakeLock', { value: api, configurable: true });
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  const mod = await import('../src/ui/wakeLock');
  return { api, keepScreenOn: mod.keepScreenOn };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const active = (api: ReturnType<typeof fakeWakeLock>) => api.held.filter((l) => !l.released).length;

afterEach(() => {
  visibility = 'visible';
  vi.restoreAllMocks();
});

describe('screen wake lock', () => {
  it('holds one lock while wanted and releases it after', async () => {
    const { api, keepScreenOn } = await load();
    keepScreenOn(true);
    keepScreenOn(true);
    await settle();
    expect(api.requests).toBe(1);
    expect(active(api)).toBe(1);
    keepScreenOn(false);
    await settle();
    expect(active(api)).toBe(0);
  });

  it('takes the lock again when the page comes back after the browser dropped it', async () => {
    const { api, keepScreenOn } = await load();
    keepScreenOn(true);
    await settle();
    // The tablet's screen goes off: the page is hidden and the browser drops the lock.
    visibility = 'hidden';
    api.held[0].drop();
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(active(api)).toBe(0);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.requests).toBe(2);
    expect(active(api)).toBe(1);
  });

  it('does not take it back once the piece is closed', async () => {
    const { api, keepScreenOn } = await load();
    keepScreenOn(true);
    await settle();
    keepScreenOn(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.requests).toBe(1);
    expect(active(api)).toBe(0);
  });

  it('stays on while kid mode asks, though a piece is closed', async () => {
    const { api, keepScreenOn } = await load();
    keepScreenOn(true, 'kid');
    keepScreenOn(true);
    await settle();
    keepScreenOn(false); // the child leaves a song for the song list
    await settle();
    expect(active(api)).toBe(1);
    keepScreenOn(false, 'kid');
    await settle();
    expect(active(api)).toBe(0);
  });

  it('releases a lock that arrives after the piece was closed', async () => {
    const { api, keepScreenOn } = await load();
    keepScreenOn(true);
    keepScreenOn(false); // before the request resolved
    await settle();
    expect(active(api)).toBe(0);
  });
});
