/**
 * Keeps the screen on while a piece is open. The browser drops a wake lock whenever the page is
 * hidden (another app, the screen switched off), so it is taken again when the page is back.
 */
let wanted = false;
let lock: WakeLockSentinel | null = null;
let pending = false;

async function acquire(): Promise<void> {
  if (!wanted || lock || pending || typeof navigator === 'undefined' || !navigator.wakeLock) return;
  if (document.visibilityState !== 'visible') return;
  pending = true;
  try {
    const l = await navigator.wakeLock.request('screen');
    if (!wanted) {
      void l.release();
      return;
    }
    lock = l;
    l.addEventListener('release', () => {
      if (lock === l) lock = null;
    });
  } catch {
    // Not allowed (battery saver, no user activation yet): the screen just follows its own timeout.
  } finally {
    pending = false;
  }
}

export function keepScreenOn(on: boolean): void {
  wanted = on;
  if (on) {
    void acquire();
  } else if (lock) {
    const l = lock;
    lock = null;
    void l.release();
  }
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => void acquire());
