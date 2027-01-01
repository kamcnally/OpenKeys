/**
 * Keeps the screen on while a piece is open, or for as long as kid mode is open (a child can't wake
 * the tablet up again easily). The browser drops a wake lock whenever the page is hidden (another
 * app, the screen switched off), so it is taken again when the page is back.
 */
const reasons = new Set<string>();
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

/** Asks for the screen to stay on (or stops asking) for one reason; it stays on while any reason asks. */
export function keepScreenOn(on: boolean, reason = 'piece'): void {
  if (on) reasons.add(reason);
  else reasons.delete(reason);
  wanted = reasons.size > 0;
  if (wanted) {
    void acquire();
  } else if (lock) {
    const l = lock;
    lock = null;
    void l.release();
  }
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => void acquire());
