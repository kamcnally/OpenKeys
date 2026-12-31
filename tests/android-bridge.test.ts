import { describe, expect, it, vi } from 'vitest';
import { installAndroidBridge, type AndroidCallbacks } from '../src/core/input/midi/android';
import { MidiInput, midiPermissionGranted } from '../src/core/input/midi/midi';
import type { AudioClock } from '../src/core/clock';
import type { NoteEvent } from '../src/core/types';

const clock: AudioClock = { now: () => 5, perfToAudio: (ms) => ms / 1000, audioToPerf: (s) => s * 1000 };

/** A fake Android app: a list of keyboards that can change, and a record of what the page asked for. */
function fakeAndroid() {
  let devices = [{ id: '3-0', name: 'USB MIDI cable', manufacturer: 'Roland' }];
  const calls: string[] = [];
  const win = {
    navigator: { permissions: { query: async () => ({ state: 'prompt' }) } },
    performance: { now: () => 1000 },
    OpenKeysAndroid: {
      midiDevices: () => JSON.stringify(devices),
      startMidi: () => calls.push('startMidi'),
      keepScreenOn: (on: boolean) => calls.push(`screen ${on}`),
    },
  } as unknown as Window & { __openkeysAndroid: AndroidCallbacks };
  return {
    win,
    calls,
    setDevices(d: typeof devices) {
      devices = d;
      win.__openkeysAndroid.devicesChanged();
    },
  };
}

describe('the Android app bridge', () => {
  it('does nothing outside the Android app', () => {
    expect(installAndroidBridge({ navigator: {} } as unknown as Window)).toBe(false);
  });

  it('gives MidiInput the keyboard: notes, running status, hotplug, and permission without asking', async () => {
    const a = fakeAndroid();
    expect(installAndroidBridge(a.win)).toBe(true);
    vi.stubGlobal('navigator', a.win.navigator);
    try {
      expect(await midiPermissionGranted()).toBe(true);
      const midi = new MidiInput(clock);
      const events: NoteEvent[] = [];
      midi.onEvent((e) => events.push(e));
      await midi.start();
      expect(a.calls).toEqual(['startMidi']);
      expect(midi.current?.name).toBe('USB MIDI cable');

      // Note on C4 and E4 in one buffer (running status), a clock tick between, then sysex (dropped).
      a.win.__openkeysAndroid.midi('3-0', [0x90, 60, 100, 0xf8, 64, 90, 0xf0, 1, 2, 0xf7], 20);
      a.win.__openkeysAndroid.midi('3-0', [0x80, 60, 0], 0);
      expect(events.map((e) => `${e.kind} ${e.midi}`)).toEqual(['noteOn 60', 'noteOn 64', 'noteOff 60']);
      expect(events[0].time).toBeCloseTo(0.98); // 20 ms before it reached the page

      // Unplugged: the key still down is let go; plugged back: picked up again.
      a.setDevices([]);
      expect(events.at(-1)).toMatchObject({ kind: 'noteOff', midi: 64 });
      expect(midi.current).toBeNull();
      a.setDevices([{ id: '4-0', name: 'USB MIDI cable', manufacturer: 'Roland' }]);
      expect(midi.current?.id).toBe('4-0');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the screen on through the app', async () => {
    const a = fakeAndroid();
    installAndroidBridge(a.win);
    const lock = await a.win.navigator.wakeLock.request('screen');
    const released = vi.fn();
    lock.addEventListener('release', released);
    await lock.release();
    expect(a.calls).toEqual(['screen true', 'screen false']);
    expect(released).toHaveBeenCalledOnce();
  });
});
