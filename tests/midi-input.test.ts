import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiInput, midiPermissionGranted } from '../src/core/input/midi/midi';
import { InputBus } from '../src/core/input/bus';
import type { AudioClock } from '../src/core/clock';
import type { NoteEvent } from '../src/core/types';

/** A simulated Web MIDI layer: ports can be plugged in, unplugged and sent bytes. */
class FakePort {
  state: 'connected' | 'disconnected' = 'connected';
  readonly type = 'input';
  readonly manufacturer = '';
  onmidimessage: ((e: { data: Uint8Array; timeStamp: number }) => void) | null = null;
  constructor(
    readonly id: string,
    readonly name: string,
  ) {}
  send(bytes: number[], timeStamp = 1000) {
    this.onmidimessage?.({ data: new Uint8Array(bytes), timeStamp });
  }
}

class FakeAccess {
  inputs = new Map<string, FakePort>();
  outputs = new Map();
  onstatechange: ((e: { port: FakePort }) => void) | null = null;
  plug(port: FakePort) {
    port.state = 'connected';
    this.inputs.set(port.id, port);
    this.onstatechange?.({ port });
  }
  unplug(port: FakePort) {
    port.state = 'disconnected';
    this.inputs.delete(port.id);
    this.onstatechange?.({ port });
  }
}

const clock: AudioClock = { now: () => 5, perfToAudio: (ms) => ms / 1000, audioToPerf: (s) => s * 1000 };

async function setup(ports: FakePort[], wanted: string | null = null) {
  const access = new FakeAccess();
  for (const p of ports) access.inputs.set(p.id, p);
  vi.stubGlobal('navigator', { requestMIDIAccess: async () => access });
  const midi = new MidiInput(clock);
  midi.wanted = wanted;
  const events: NoteEvent[] = [];
  const bus = new InputBus();
  midi.onEvent((e) => {
    events.push(e);
    bus.push(e);
  });
  await midi.start();
  return { access, midi, events, bus };
}

const kinds = (events: NoteEvent[]) => events.map((e) => `${e.kind} ${e.midi}`);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MIDI keyboard input', () => {
  it('turns note-on with velocity 0 into a note-off', async () => {
    const kb = new FakePort('a', 'USB MIDI Interface');
    const { events, bus } = await setup([kb]);
    kb.send([0x90, 60, 90]);
    expect(bus.held.has(60)).toBe(true);
    kb.send([0x90, 60, 0]);
    expect(kinds(events)).toEqual(['noteOn 60', 'noteOff 60']);
    expect(bus.held.has(60)).toBe(false);
  });

  it('ignores clock and active sensing between and around notes', async () => {
    const kb = new FakePort('a', 'USB MIDI Interface');
    const { events, midi } = await setup([kb]);
    const monitored: unknown[] = [];
    midi.monitor.on((m) => monitored.push(m));
    for (const bytes of [[0xfe], [0xf8], [0x90, 64, 70], [0xf8], [0xfe], [0xf8], [0x80, 64, 0], [0xfa], [0xfc]]) kb.send(bytes);
    expect(kinds(events)).toEqual(['noteOn 64', 'noteOff 64']);
    expect(monitored).toHaveLength(9);
  });

  it('listens on every channel by default, and only on the chosen one when set', async () => {
    const kb = new FakePort('a', 'USB MIDI Interface');
    const { events, midi } = await setup([kb]);
    for (let ch = 0; ch < 16; ch++) kb.send([0x90 | ch, 60 + ch, 80]);
    expect(events).toHaveLength(16);
    midi.channel = 10;
    kb.send([0x90, 40, 80]);
    kb.send([0x99, 41, 80]);
    expect(events.slice(16).map((e) => e.midi)).toEqual([41]);
  });

  it('passes a fixed velocity through unchanged', async () => {
    const kb = new FakePort('a', 'Old keyboard');
    const { events } = await setup([kb]);
    for (const n of [60, 62, 64]) kb.send([0x90, n, 64]);
    expect(events.map((e) => e.velocity)).toEqual([64 / 127, 64 / 127, 64 / 127]);
  });

  it('releases held keys and the sustain pedal when the keyboard is unplugged, then picks it up again', async () => {
    const kb = new FakePort('a', 'USB MIDI Interface');
    const { access, midi, events, bus } = await setup([kb]);
    const changes: (string | null)[] = [];
    midi.deviceChanged.on((d) => changes.push(d));
    kb.send([0x90, 60, 80]);
    kb.send([0x90, 64, 80]);
    kb.send([0xb0, 64, 127]);
    kb.send([0x80, 64, 0]); // released, but still sounding under the pedal
    expect(bus.isSounding(60) && bus.isSounding(64)).toBe(true);

    access.unplug(kb);
    expect(bus.held.size).toBe(0);
    expect(bus.sustain).toBe(false);
    expect(bus.isSounding(64)).toBe(false);
    expect(events.at(-1)).toMatchObject({ kind: 'pedal', midi: 64, velocity: 0, time: 5 });
    expect(midi.current).toBeNull();
    expect(changes).toEqual([null]);

    access.plug(kb);
    expect(changes).toEqual([null, 'USB MIDI Interface']);
    kb.send([0x90, 67, 80]);
    expect(bus.held.has(67)).toBe(true);
    // Nothing is released twice.
    expect(events.filter((e) => e.kind === 'noteOff' && e.midi === 60)).toHaveLength(1);
  });

  it('selects the last-used keyboard again on launch, among several', async () => {
    const other = new FakePort('a', 'Drum pad');
    const kb = new FakePort('b', 'USB MIDI Interface');
    const { midi } = await setup([other, kb], 'USB MIDI Interface');
    expect(midi.current?.name).toBe('USB MIDI Interface');
  });

  it('waits for the last-used keyboard when another device is there too', async () => {
    const a = new FakePort('a', 'Drum pad');
    const b = new FakePort('b', 'Controller');
    const { midi, access } = await setup([a, b], 'USB MIDI Interface');
    expect(midi.current).toBeNull();
    access.plug(new FakePort('c', 'USB MIDI Interface'));
    expect(midi.current?.name).toBe('USB MIDI Interface');
  });

  it('uses the only keyboard plugged in when its name changed', async () => {
    const kb = new FakePort('a', 'USB2.0-MIDI MIDI 1');
    const { midi } = await setup([kb], 'USB MIDI Interface');
    expect(midi.current?.name).toBe('USB2.0-MIDI MIDI 1');
  });

  it('reports a denied permission and a browser without Web MIDI', async () => {
    vi.stubGlobal('navigator', {
      requestMIDIAccess: async () => {
        throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
      },
    });
    const denied = new MidiInput(clock);
    await denied.start();
    expect(denied.status).toBe('denied');

    vi.stubGlobal('navigator', {});
    const none = new MidiInput(clock);
    await none.start();
    expect(none.status).toBe('unsupported');
    expect(none.statusMessage).toMatch(/no Web MIDI/);
  });

  it('starts without asking only when MIDI was allowed before', async () => {
    vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'granted' }) } });
    expect(await midiPermissionGranted()).toBe(true);
    vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'prompt' }) } });
    expect(await midiPermissionGranted()).toBe(false);
    vi.stubGlobal('navigator', {
      permissions: {
        query: async () => {
          throw new TypeError('midi is not a valid permission name');
        },
      },
    });
    expect(await midiPermissionGranted()).toBe(false);
    vi.stubGlobal('navigator', {});
    expect(await midiPermissionGranted()).toBe(false);
  });
});
