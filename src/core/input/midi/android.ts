/**
 * The Android app (android/) shows OpenKeys in its own WebView, so Family Link and the like see
 * OpenKeys rather than Chrome. A WebView has no Web MIDI and no screen wake lock: the app reads the
 * keyboard with Android's MIDI API and keeps the screen on itself, and this file presents both to
 * the rest of the app as the standard browser APIs. Nothing happens outside the Android app.
 */

/** Methods the Android app adds as `window.OpenKeysAndroid` (MainActivity.java). */
interface AndroidBridge {
  /** JSON: [{ id, name, manufacturer }], one entry per port the keyboard sends on. */
  midiDevices(): string;
  /** Opens every keyboard, now and when plugged in later; messages arrive through `midi`. */
  startMidi(): void;
  keepScreenOn(on: boolean): void;
}

/** What the Android app calls back (window.__openkeysAndroid). */
export interface AndroidCallbacks {
  midi(id: string, bytes: number[], ageMs: number): void;
  devicesChanged(): void;
}

type Handler = ((e: unknown) => void) | null;

class AndroidMidiInput {
  readonly type = 'input';
  state: 'connected' | 'disconnected' = 'connected';
  onmidimessage: Handler = null;
  private running = 0;
  private pending: number[] = [];

  constructor(
    readonly id: string,
    readonly name: string,
    readonly manufacturer: string,
  ) {}

  receive(bytes: number[], timeStamp: number) {
    for (const msg of this.frame(bytes)) this.onmidimessage?.({ data: Uint8Array.from(msg), timeStamp });
  }

  /** Android delivers raw bytes, possibly several messages (or running status) per call: split them as Web MIDI does. */
  private frame(bytes: number[]): number[][] {
    const out: number[][] = [];
    for (const b of bytes) {
      if (b >= 0xf8) {
        out.push([b]); // real-time messages can come between any bytes
      } else if (b >= 0x80) {
        this.running = b >= 0xf0 ? 0 : b; // system messages (sysex included) are dropped
        this.pending = [];
      } else if (this.running) {
        this.pending.push(b);
        const kind = this.running & 0xf0;
        if (this.pending.length === (kind === 0xc0 || kind === 0xd0 ? 1 : 2)) {
          out.push([this.running, ...this.pending]);
          this.pending = [];
        }
      }
    }
    return out;
  }
}

class AndroidMidiAccess {
  readonly inputs = new Map<string, AndroidMidiInput>();
  readonly outputs = new Map<string, never>();
  readonly sysexEnabled = false;
  onstatechange: Handler = null;

  constructor(private readonly bridge: AndroidBridge) {
    this.refresh();
  }

  refresh() {
    let list: { id: string; name: string; manufacturer: string }[] = [];
    try {
      list = JSON.parse(this.bridge.midiDevices());
    } catch {
      // keep the list empty
    }
    const ids = new Set(list.map((d) => d.id));
    for (const [id, port] of this.inputs) {
      if (ids.has(id)) continue;
      this.inputs.delete(id);
      port.state = 'disconnected';
      this.onstatechange?.({ port });
    }
    for (const d of list) {
      if (this.inputs.has(d.id)) continue;
      const port = new AndroidMidiInput(d.id, d.name || 'MIDI keyboard', d.manufacturer || '');
      this.inputs.set(d.id, port);
      this.onstatechange?.({ port });
    }
  }
}

class AndroidWakeLock extends EventTarget {
  readonly type = 'screen';
  released = false;
  constructor(private readonly bridge: AndroidBridge) {
    super();
  }
  async release() {
    if (this.released) return;
    this.released = true;
    this.bridge.keepScreenOn(false);
    this.dispatchEvent(new Event('release'));
  }
}

/** Installs the Android app's MIDI and wake lock when running inside it; returns whether it did. */
export function installAndroidBridge(win: Window & { OpenKeysAndroid?: AndroidBridge; __openkeysAndroid?: AndroidCallbacks } = window): boolean {
  const bridge = win.OpenKeysAndroid;
  if (!bridge) return false;
  const nav = win.navigator;
  let access: AndroidMidiAccess | null = null;
  win.__openkeysAndroid = {
    midi: (id, bytes, ageMs) => access?.inputs.get(id)?.receive(bytes, win.performance.now() - ageMs),
    devicesChanged: () => access?.refresh(),
  };
  Object.defineProperty(nav, 'requestMIDIAccess', {
    configurable: true,
    value: async () => {
      if (!access) {
        access = new AndroidMidiAccess(bridge);
        bridge.startMidi();
      }
      return access as unknown as MIDIAccess;
    },
  });
  // The app may use the keyboard without asking: it is the app's own permission, not a website's.
  const query = nav.permissions?.query.bind(nav.permissions);
  if (query) {
    Object.defineProperty(nav.permissions, 'query', {
      configurable: true,
      value: (d: { name: string }) => (d.name === 'midi' ? Promise.resolve({ state: 'granted' } as PermissionStatus) : query(d as PermissionDescriptor)),
    });
  }
  Object.defineProperty(nav, 'wakeLock', {
    configurable: true,
    value: {
      request: async () => {
        bridge.keepScreenOn(true);
        return new AndroidWakeLock(bridge) as unknown as WakeLockSentinel;
      },
    },
  });
  return true;
}
