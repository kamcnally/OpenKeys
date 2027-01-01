import type { Hand, Score, ScoreNote } from '../types';
import { noteLetter, type KidSong } from './kid';
import { chordShape, distinctChords, partHands, starsKey, warmUpSong, type KidPart } from './chords';

/**
 * The kid-mode path (docs/DECISIONS.md #58): one "Next" step at a time. Songs come in a fixed
 * order, and a short "meet" step comes just before the first song that needs something new: a
 * new note, a new note length, the left hand, a new chord, the music staff. The order follows how
 * children are taught (sound before symbol; the five C-position notes and rhythm first; the staff
 * after a few songs; songs mixed rather than one song's parts back to back).
 */

/** A short step that brings in one new thing, played in Wait (or Flow, for note lengths). */
export interface KidMeet {
  kind: 'meet';
  /** Also its key in the stars map. */
  id: string;
  topic: 'middleC' | 'notes' | 'lengths' | 'leftHand' | 'chords' | 'staff' | 'read';
  title: string;
  text: string;
  /** Keys to show on the card, with the finger to use where known. */
  keys: { midi: number; finger?: number }[];
  song: KidSong;
  part: KidPart;
  mode: 'wait' | 'flow';
  /** A click on the beat (note lengths). */
  metronome: boolean;
  /** Played on, and once finished switches kid mode to, this note view. */
  view?: 'staff';
  /** Played from the staff alone: no letters, no colour discs, no lit key until a wrong note (#59). */
  read?: boolean;
}

export interface KidSongStep {
  kind: 'song';
  /** Its key in the stars map. */
  id: string;
  songId: string;
  part: KidPart;
  /** Notes only: the tune read from the staff, without its letters (#59). */
  read?: boolean;
}

export type KidStep = KidMeet | KidSongStep;

/** A path entry: a song, its part, and `'read'` for a notes-only step. */
export type KidPathEntry = readonly [string, KidPart] | readonly [string, KidPart, 'read'];

/**
 * Songs and parts in path order. Tunes first, from three notes up; then the left hand mixed in with
 * new tunes, then both hands, then the harder and classical tunes. Late on, a few tunes the child
 * knows well come back as notes only, read from the staff without letters (#59).
 */
export const KID_PATH_ORDER: readonly KidPathEntry[] = [
  ['mary', 'tune'],
  ['hotCrossBuns', 'tune'],
  ['twinkle', 'tune'],
  ['jingle', 'tune'],
  ['mary', 'roots'],
  ['londonBridge', 'tune'],
  ['hotCrossBuns', 'roots'],
  ['thisOldMan', 'tune'],
  ['twinkle', 'roots'],
  ['baaBaa', 'tune'],
  ['mary', 'chords'],
  ['saints', 'tune'],
  ['hotCrossBuns', 'chords'],
  ['mary', 'bothRoots'],
  ['rowboat', 'tune'],
  ['twinkle', 'chords'],
  ['hotCrossBuns', 'bothRoots'],
  ['frere', 'tune'],
  ['jingle', 'roots'],
  ['ode', 'tune'],
  ['twinkle', 'bothRoots'],
  ['oldMacDonald', 'tune'],
  ['mary', 'tune', 'read'],
  ['mary', 'both'],
  ['itsyBitsy', 'tune'],
  ['jingle', 'chords'],
  ['hotCrossBuns', 'tune', 'read'],
  ['yankeeDoodle', 'tune'],
  ['hotCrossBuns', 'both'],
  ['brahmsLullaby', 'tune'],
  ['twinkle', 'tune', 'read'],
  ['twinkle', 'both'],
  ['aucLair', 'tune'],
  ['saints', 'roots'],
  ['ode', 'tune', 'read'],
  ['canCan', 'tune'],
  ['jingle', 'both'],
  ['minuetG', 'tune'],
  ['saints', 'chords'],
];

/** Tunes played before the staff is brought in. */
const TUNES_BEFORE_STAFF = 4;

const MIDDLE_C = 60;

/** Right-hand fingers in C position (thumb on middle C). */
const C_POSITION: Record<number, number> = { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 };

/** Note lengths a child meets, in beats, with how the card says them. */
const LENGTHS: Record<number, string> = {
  0.5: 'Quick notes: two in one beat',
  1.5: 'A dotted note: one and a half beats',
  2: 'Long notes: hold for 2 beats',
  3: 'Hold for 3 beats',
  4: 'Very long notes: hold for 4 beats',
};

/** A card's title when it brings in one length. */
const LENGTH_TITLES: Record<number, string> = { 0.5: 'Quick notes', 1.5: 'Dotted notes', 2: 'Long notes', 3: 'Three-beat notes', 4: 'Very long notes' };

/** One bar of each length on middle C. */
const LENGTH_BARS: Record<number, number[]> = {
  0.5: [0.5, 0.5, 0.5, 0.5, 1, 1],
  1.5: [1.5, 1.5, 1],
  2: [2, 2],
  3: [3, 1],
  4: [4],
};

interface Note {
  midi: number;
  beats: number;
  hand: Hand;
}

/** A short exercise score: notes one after another, in bars of 4 beats. */
function exercise(id: string, title: string, notes: readonly Note[], bpm = 72): Score {
  let beat = 0;
  const out: ScoreNote[] = notes.map((n, i) => {
    const note: ScoreNote = { id: `${id}-${i}`, midi: n.midi, startBeat: beat, durationBeats: n.beats, measure: Math.floor(beat / 4), hand: n.hand, velocity: 0.7 };
    beat += n.beats;
    return note;
  });
  const bars = Math.max(1, Math.ceil(beat / 4));
  return {
    id,
    title,
    source: 'json',
    tempoMap: [{ beat: 0, bpm }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: Array.from({ length: bars }, (_, index) => ({ index, startBeat: index * 4, lengthBeats: 4 })),
    notes: out,
  };
}

function meetSong(id: string, title: string, notes: readonly Note[]): KidSong {
  return { id, title, score: exercise(id, title, notes) };
}

const right = (midi: number, beats = 1): Note => ({ midi, beats, hand: 'R' });

/** "C, D and E". */
function listWords(words: readonly string[]): string {
  return words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** A note's name on a card: the letter, "low" below middle C's octave, "high" above it. */
function noteWord(midi: number): string {
  const letter = noteLetter(midi);
  // The octave from middle C up is plain; below it is "low", above it "high" (the same word every time).
  return midi < MIDDLE_C ? `low ${letter}` : midi >= MIDDLE_C + 12 ? `high ${letter}` : letter;
}

/** The tune's notes (the right hand), struck ones only. */
function tuneNotes(song: KidSong): ScoreNote[] {
  return song.score.notes.filter((n) => n.hand !== 'L' && !n.tiedFromPrevious);
}

/** The finger for a key: the song's own fingering when it has one, else C position. */
function fingerFor(midi: number, song: KidSong): number | undefined {
  return tuneNotes(song).find((n) => n.midi === midi && n.finger)?.finger ?? C_POSITION[midi];
}

function middleC(): KidMeet {
  return {
    kind: 'meet',
    id: 'meet:middleC',
    topic: 'middleC',
    title: 'Find middle C',
    text: 'Find the two black keys in the middle. Middle C is the white key just to their left. Put your thumb on it.',
    keys: [{ midi: MIDDLE_C, finger: 1 }],
    song: meetSong('meet:middleC', 'Find middle C', [right(60), right(60), right(60), right(60)]),
    part: 'tune',
    mode: 'wait',
    metronome: false,
  };
}

function newNotes(fresh: readonly number[], known: readonly number[], song: KidSong, first: boolean): KidMeet {
  const all = [...new Set([...known, ...fresh])].sort((a, b) => a - b);
  const words = fresh.map((m) => noteWord(m));
  // Each new note twice, then a walk up and down through the notes around them.
  const lo = Math.max(0, all.indexOf(fresh[0]) - 2);
  const hi = Math.min(all.length - 1, all.indexOf(fresh.at(-1)!) + 2);
  const walk = all.slice(lo, hi + 1);
  const notes = [...fresh.flatMap((m) => [right(m), right(m)]), ...walk.map((m) => right(m)), ...walk.slice(0, -1).reverse().map((m) => right(m))];
  const id = `meet:notes:${fresh.join('-')}`;
  const title = `Meet ${listWords(words)}`;
  return {
    kind: 'meet',
    id,
    topic: 'notes',
    title,
    text: first ? 'The numbers are your fingers: your thumb is 1. Play each note, then walk up and down.' : 'Play each new note, then walk up and down.',
    keys: fresh.map((midi) => ({ midi, finger: fingerFor(midi, song) })),
    song: meetSong(id, title, notes),
    part: 'tune',
    mode: 'wait',
    metronome: false,
  };
}

function newLengths(lengths: readonly number[]): KidMeet {
  // A bar of steady beats, then each new length twice.
  const notes = [1, 1, 1, 1, ...lengths.flatMap((l) => [...LENGTH_BARS[l], ...LENGTH_BARS[l]])].map((beats) => right(MIDDLE_C, beats));
  const id = `meet:lengths:${lengths.join('-')}`;
  const title = lengths.length === 1 ? LENGTH_TITLES[lengths[0]] : lengths.every((l) => l >= 2) ? 'Long notes' : 'New note lengths';
  return {
    kind: 'meet',
    id,
    topic: 'lengths',
    title,
    text: `${lengths.map((l) => LENGTHS[l]).join('. ')}. Listen to the click: one click is one beat.`,
    keys: [{ midi: MIDDLE_C, finger: 1 }],
    song: meetSong(id, title, notes),
    part: 'tune',
    mode: 'flow',
    metronome: true,
  };
}

function leftHand(): KidMeet {
  const c3 = MIDDLE_C - 12;
  const notes: Note[] = [c3, c3, c3, c3].map((midi) => ({ midi, beats: 1, hand: 'L' }));
  return {
    kind: 'meet',
    id: 'meet:leftHand',
    topic: 'leftHand',
    title: 'Your left hand',
    text: 'The low keys are for your left hand. Put your little finger (5) on the C below middle C.',
    keys: [{ midi: c3, finger: 5 }],
    song: meetSong('meet:leftHand', 'Your left hand', notes),
    part: 'roots',
    mode: 'wait',
    metronome: false,
  };
}

/** Chord name without its 7th: G7 is played as G (#55). */
const plain = (symbol: string) => symbol.replace(/7$/, '');

function newChords(fresh: readonly string[], song: KidSong, size: 1 | 3): KidMeet | null {
  // The new chords, then the song's first chord, so the change between them is practised too.
  const first = distinctChords(song.chart!)[0];
  const list = fresh.some((c) => plain(c) === plain(first)) ? fresh : [...fresh, first];
  const warm = warmUpSong(song, list);
  if (!warm) return null;
  const names = fresh.map(plain);
  const id = `meet:chords${size}:${names.join('-')}`;
  const shapes = fresh.map((c) => chordShape(c, size));
  const title = size === 1 ? `Meet the chords: ${listWords(names)}` : `Chords with three keys: ${listWords(names)}`;
  const text =
    size === 1
      ? 'Play each chord’s own note with your left hand and hold it until the next one comes.'
      : `${shapes.map((s) => `${s.name} is ${s.letters}`).join('. ')}. Hold all three keys until the next chord comes.`;
  return {
    kind: 'meet',
    id,
    topic: 'chords',
    title,
    text,
    keys: size === 1 ? shapes.map((s) => ({ midi: s.keys[0] })) : [],
    song: { ...warm, id, title, score: { ...warm.score, id, title } },
    part: size === 1 ? 'roots' : 'chords',
    mode: 'wait',
    metronome: false,
  };
}

function staff(): KidMeet {
  const up = [60, 62, 64, 65, 67];
  const notes = [...up, ...up.slice(0, -1).reverse()].map((m) => right(m));
  return {
    kind: 'meet',
    id: 'meet:staff',
    topic: 'staff',
    title: 'Meet the music staff',
    text: 'Each note sits on a line or in a space. Higher on the staff is higher on the piano.',
    keys: up.map((midi) => ({ midi, finger: C_POSITION[midi] })),
    song: meetSong('meet:staff', 'Meet the music staff', notes),
    part: 'tune',
    mode: 'wait',
    metronome: false,
    view: 'staff',
  };
}

function readNotes(): KidMeet {
  // The C-position notes out of order, so each is found from the staff, not from the one before.
  const notes = [60, 64, 62, 67, 65, 64, 60].map((m) => right(m));
  return {
    kind: 'meet',
    id: 'meet:read',
    topic: 'read',
    title: 'Read the notes',
    text: 'No letters this time. Find each note from where it sits on the staff. Middle C has its own little line.',
    keys: [],
    song: meetSong('meet:read', 'Read the notes', notes),
    part: 'tune',
    mode: 'wait',
    metronome: false,
    view: 'staff',
    read: true,
  };
}

/** The path: the songs in order, each preceded by the meet steps it needs. Unknown song ids are skipped. */
export function buildPath(order: readonly KidPathEntry[], songs: ReadonlyMap<string, KidSong>): KidStep[] {
  const path: KidStep[] = [middleC()];
  const notes = new Set<number>([MIDDLE_C]);
  const lengths = new Set<number>([1]);
  const chords = { 1: new Set<string>(), 3: new Set<string>() };
  let leftMet = false;
  let readMet = false;
  let notesMet = false;
  let tunes = 0;
  for (const [songId, part, read] of order) {
    const song = songs.get(songId);
    if (!song) continue;
    if (read) {
      // A notes-only step comes back to a tune already played, so it brings nothing new but the reading.
      if (!readMet) {
        path.push(readNotes());
        readMet = true;
      }
      path.push({ kind: 'song', id: `${starsKey(songId, part)}:read`, songId, part, read: true });
      continue;
    }
    const hands = partHands(part);
    if (hands !== 'L') {
      const tune = tuneNotes(song);
      const fresh = [...new Set(tune.map((n) => n.midi))].filter((m) => !notes.has(m)).sort((a, b) => a - b);
      // Middle C is met first, but the first song's notes are named with it.
      if (fresh.length || !notesMet) {
        const shown = notesMet ? fresh : [...new Set([MIDDLE_C, ...fresh])].sort((a, b) => a - b);
        path.push(newNotes(shown, [...notes].filter((m) => !shown.includes(m)), song, !notesMet));
        fresh.forEach((m) => notes.add(m));
        notesMet = true;
      }
      const newLens = [...new Set(tune.map((n) => n.durationBeats))].filter((l) => l in LENGTHS && !lengths.has(l)).sort((a, b) => a - b);
      if (newLens.length) {
        path.push(newLengths(newLens));
        newLens.forEach((l) => lengths.add(l));
      }
    }
    if (hands !== 'R' && song.chart) {
      if (!leftMet) {
        path.push(leftHand());
        leftMet = true;
      }
      const size: 1 | 3 = part === 'roots' || part === 'bothRoots' ? 1 : 3;
      const fresh = distinctChords(song.chart).filter((c) => !chords[size].has(plain(c)));
      if (fresh.length) {
        const meet = newChords(fresh, song, size);
        if (meet) path.push(meet);
        fresh.forEach((c) => chords[size].add(plain(c)));
      }
    }
    path.push({ kind: 'song', id: starsKey(songId, part), songId, part });
    if (part === 'tune' && ++tunes === TUNES_BEFORE_STAFF) path.push(staff());
  }
  return path;
}

/** Stars needed to count a step as done: any finish for a meet step, 2 stars for a song. */
export function stepDone(step: KidStep, stars: Readonly<Record<string, number>>): boolean {
  return (stars[step.id] ?? 0) >= (step.kind === 'meet' ? 1 : 2);
}

/** Index of the next step: the first one from `start` not yet done (steps before `start` count as done); -1 when all are done. */
export function nextStepIndex(path: readonly KidStep[], stars: Readonly<Record<string, number>>, start = 0): number {
  for (let i = Math.max(0, start); i < path.length; i++) if (!stepDone(path[i], stars)) return i;
  return -1;
}

/**
 * The part a song tile plays when following the path: the song's first unfinished part the child
 * has reached (at or before the next step), else the tune.
 */
export function pathPartFor(path: readonly KidStep[], songId: string, stars: Readonly<Record<string, number>>, start = 0): KidPart {
  const next = nextStepIndex(path, stars, start);
  const reach = next < 0 ? path.length - 1 : next;
  for (let i = Math.max(0, start); i <= reach; i++) {
    const s = path[i];
    if (s.kind === 'song' && s.songId === songId && !stepDone(s, stars)) return s.part;
  }
  return 'tune';
}
