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

/**
 * Lowest key of the child's chords. Every chord note sits in the octave from C3, so the hand stays
 * in one place: C = C E G, F = C F A, G (and G7) = D G B. A 7th is left out: three notes at most.
 */
const CHORD_OCTAVE = 48;

/** The child's left hand from a chord chart: each chord held for its full length (so it is written as one note), one note or three. */
export function chordPart(score: Score, chart: string, notes: 1 | 3): ScoreNote[] {
  return chordSegments(score, chart).flatMap(({ symbol, startBeat, endBeat, measure }, si) => {
    const pcs = chordPitchClasses(symbol).slice(0, notes);
    return pcs
      .map((pc) => CHORD_OCTAVE + pc)
      .sort((a, b) => a - b)
      .map((midi, i) => ({ id: `ch${si}-${i}`, midi, startBeat, durationBeats: endBeat - startBeat, measure, hand: 'L' as const, velocity: 0.6 }));
  });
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

/** Where a song's chord names come from, for the chord parts (none for songs without a chart). */
export function partChords(song: KidSong, part: KidPart): ChordSegment[] {
  return part !== 'tune' && song.chart ? chordSegments(song.score, song.chart) : [];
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

/** The chords of a chart in the order they first appear (G7 counts as G: its 7th isn't played). */
export function distinctChords(chart: string): string[] {
  const out: string[] = [];
  for (const sym of chart.split(/[|\s]+/)) {
    const name = sym.replace(/7$/, '');
    if (name && name !== '-' && !out.includes(name)) out.push(name);
  }
  return out;
}

/** Name shown for a chord: as written, without a 7th the child doesn't play. */
export function chordName(symbol: string): string {
  return symbol.replace(/7$/, '');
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
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: bars.map((_, index) => ({ index, startBeat: index * 4, lengthBeats: 4 })),
    notes: [],
  };
  return { id: score.id, title: score.title, score, chart: bars.join(' | ') };
}
