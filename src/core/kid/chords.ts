import type { HandSelection, Score, ScoreNote } from '../types';
import { chordPitchClasses, chordSegments, type ChordSegment } from './backing';
import type { KidSong } from './kid';

/**
 * What the child plays in kid mode, in the order they learn it: the tune, then the chords in the
 * left hand (first one note per chord, then all three), then both hands together.
 */
export type KidPart = 'tune' | 'roots' | 'chords' | 'bothRoots' | 'both';

export const KID_PARTS: readonly { part: KidPart; label: string }[] = [
  { part: 'tune', label: 'Tune' },
  { part: 'roots', label: '1-note chords' },
  { part: 'chords', label: 'Chords' },
  { part: 'bothRoots', label: 'Tune + 1 note' },
  { part: 'both', label: 'Tune + chords' },
];

export function partLabel(part: KidPart): string {
  return KID_PARTS.find((p) => p.part === part)!.label;
}

/** The hands the child plays for a part; the app plays the other one (when the music is on). */
export function partHands(part: KidPart): HandSelection {
  return part === 'tune' ? 'R' : part === 'roots' || part === 'chords' ? 'L' : 'both';
}

/** Notes per chord the child plays: 1 (the chord's own note) or 3. */
function chordSize(part: KidPart): 1 | 3 {
  return part === 'roots' || part === 'bothRoots' ? 1 : 3;
}

/** The octave of the child's chords: from C3, the C below middle C (left little finger). */
const CHORD_OCTAVE = 48;

/**
 * The left-hand chords beginner piano books teach in C position (little finger on the C below
 * middle C), so the hand stays in place: C = C E G, F = C F A, and G as G7 = B F G (the little
 * finger slips down to B). G is played as G7 there, as the books do.
 */
const C_POSITION: Record<string, { name: string; keys: number[] }> = {
  C: { name: 'C', keys: [48, 52, 55] },
  F: { name: 'F', keys: [48, 53, 57] },
  G: { name: 'G7', keys: [47, 53, 55] },
  G7: { name: 'G7', keys: [47, 53, 55] },
};

/** A chord as the child plays it: its name, its keys, and the keys' letters (lowest first). */
export interface KidChordShape {
  name: string;
  keys: number[];
  letters: string;
}

const LETTERS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/**
 * How the child plays a chord: one note (the chord's own note, from C3) or three. Songs in C use
 * the C-position shapes; other chords (and songs in other keys) put every note in the octave from
 * C3, leaving out a 7th.
 */
export function chordShape(symbol: string, notes: 1 | 3, inC: boolean): KidChordShape {
  const pcs = chordPitchClasses(symbol);
  const taught = inC ? C_POSITION[symbol] : undefined;
  const keys =
    notes === 1 ? [CHORD_OCTAVE + pcs[0]] : taught ? taught.keys : pcs.slice(0, 3).map((pc) => CHORD_OCTAVE + pc).sort((a, b) => a - b);
  const name = notes === 3 && taught ? taught.name : symbol.replace(/7$/, '');
  return { name, keys, letters: keys.map((k) => LETTERS[k % 12]).join(' ') };
}

/** Songs in C (no sharps or flats) use the C-position chord shapes. */
function inC(score: Score): boolean {
  return (score.keySignatures[0]?.fifths ?? 0) === 0;
}

/** The child's left hand from a chord chart: each chord held for its full length (so it is written as one note), one note or three. */
export function chordPart(score: Score, chart: string, notes: 1 | 3): ScoreNote[] {
  const c = inC(score);
  return chordSegments(score, chart).flatMap(({ symbol, startBeat, endBeat, measure }, si) =>
    chordShape(symbol, notes, c).keys.map((midi, i) => ({ id: `ch${si}-${i}`, midi, startBeat, durationBeats: endBeat - startBeat, measure, hand: 'L' as const, velocity: 0.6 })),
  );
}

/** The parts a song offers: all of them with a chord chart; tune, chords and both when it has its own left hand. */
export function kidParts(song: KidSong): KidPart[] {
  if (song.chart) return KID_PARTS.map((p) => p.part);
  return song.score.notes.some((n) => n.hand === 'L') ? ['tune', 'chords', 'both'] : ['tune'];
}

/** The part to play: the chosen one when the song has it, else the tune. */
export function partFor(song: KidSong, part: KidPart): KidPart {
  return kidParts(song).includes(part) ? part : 'tune';
}

/**
 * The score for one part: the tune (right hand) with a left hand. For the tune, the left hand is
 * the backing music; for the chord parts it is the chords the child plays. A song without a chart
 * keeps its own left hand.
 */
export function kidPartScore(song: KidSong, part: KidPart): Score {
  if (part === 'tune' || !song.chart) return song.score;
  const tune = song.score.notes.filter((n) => n.hand !== 'L');
  const left = chordPart(song.score, song.chart, chordSize(part));
  return { ...song.score, notes: [...tune, ...left].sort((a, b) => a.startBeat - b.startBeat) };
}

/** The notes the child plays for a part. */
export function childNotes(score: Score, part: KidPart): ScoreNote[] {
  const hands = partHands(part);
  return hands === 'both' ? score.notes : score.notes.filter((n) => (hands === 'L' ? n.hand === 'L' : n.hand !== 'L'));
}

/** A chord of the song in time, with how the child plays it (for the chord name on screen). */
export type KidChord = ChordSegment & KidChordShape;

/** The chords to name on screen for the chord parts (none for songs without a chart). */
export function partChords(song: KidSong, part: KidPart): KidChord[] {
  if (part === 'tune' || !song.chart) return [];
  const c = inC(song.score);
  return chordSegments(song.score, song.chart).map((seg) => ({ ...seg, ...chordShape(seg.symbol, chordSize(part), c) }));
}

/** The next part to learn after this one, if the song has it. */
export function nextPart(song: KidSong, part: KidPart): KidPart | null {
  const parts = kidParts(song);
  return parts[parts.indexOf(part) + 1] ?? null;
}

/** Key for a child's best stars: the song id for the tune (as before chords), song id and part after. */
export function starsKey(songId: string, part: KidPart): string {
  return part === 'tune' ? songId : `${songId}:${part}`;
}

/** The chords of a chart in the order they first appear (G and G7 count as one chord). */
export function distinctChords(chart: string): string[] {
  const out: string[] = [];
  for (const sym of chart.split(/[|\s]+/)) {
    if (!sym || sym === '-') continue;
    const same = out.findIndex((c) => c.replace(/7$/, '') === sym.replace(/7$/, ''));
    if (same < 0) out.push(sym);
    else if (sym.endsWith('7')) out[same] = sym;
  }
  return out;
}

/**
 * "Meet the chords": each chord of a song held for two slow bars, then back to the first, played in
 * Wait mode before the song itself. Built as a score with a chart, like the songs.
 */
export function warmUpSong(song: KidSong): KidSong | null {
  if (!song.chart) return null;
  const chords = distinctChords(song.chart);
  const bars = [...chords.flatMap((c) => [c, c]), chords[0]];
  const score: Score = {
    id: `${song.id}:warm-up`,
    title: 'Meet the chords',
    source: 'json',
    tempoMap: [{ beat: 0, bpm: 72 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: song.score.keySignatures.slice(0, 1),
    measures: bars.map((_, index) => ({ index, startBeat: index * 4, lengthBeats: 4 })),
    notes: [],
  };
  return { id: score.id, title: score.title, score, chart: bars.join(' | ') };
}
