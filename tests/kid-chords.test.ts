import { describe, expect, it } from 'vitest';
import { KID_KEY_RANGE, KID_SONG_IDS, type KidSong } from '../src/core/kid/kid';
import { songById } from '../src/core/content/songs';
import { builtInScore } from '../src/core/progress/library';
import { chordSegments, KID_BACKING, withBacking } from '../src/core/kid/backing';
import { childNotes, chordPart, chordShape, distinctChords, partChords, kidPartScore, kidParts, nextPart, partFor, starsKey, warmUpSong } from '../src/core/kid/chords';

const kidSong = (id: string): KidSong => {
  const song = songById(id)!;
  return { id, title: song.title, score: withBacking(builtInScore(song, 'easy'), KID_BACKING[id]), chart: KID_BACKING[id] };
};
const names = (midis: number[]) => midis.map((m) => 'C D EF G A B'[m % 12]).join('');

describe('kid chords', () => {
  it('plays the C-position chords beginner books teach, or the chord note alone from C3', () => {
    const s = kidSong('twinkle');
    const at = (notes: { startBeat: number; midi: number }[], beat: number) => notes.filter((n) => n.startBeat === beat).map((n) => n.midi);
    const three = chordPart(s.score, s.chart!, 3);
    const one = chordPart(s.score, s.chart!, 1);
    const segs = chordSegments(s.score, s.chart!);
    // Twinkle: C | F C | … | G7 C
    expect(names(at(three, segs[0].startBeat))).toBe('CEG');
    expect(names(at(three, segs[1].startBeat))).toBe('CFA');
    const g7 = segs.find((x) => x.symbol === 'G7')!;
    // G7 = B F G: the little finger slips down from C to B.
    expect(at(three, g7.startBeat)).toEqual([47, 53, 55]);
    expect(at(one, g7.startBeat)).toEqual([55]);
    expect(at(one, segs[1].startBeat)).toEqual([53]);
    // Held for the chord's whole length.
    for (const n of three) {
      const seg = segs.find((x) => x.startBeat === n.startBeat)!;
      expect(n.startBeat + n.durationBeats).toBeCloseTo(seg.endBeat);
      expect(n.hand).toBe('L');
    }
  });

  it('names chords as played, with their keys; other keys and chords stay in the octave from C3', () => {
    expect(chordShape('G', 3, true)).toEqual({ name: 'G7', keys: [47, 53, 55], letters: 'B F G' });
    expect(chordShape('F', 3, true).letters).toBe('C F A');
    expect(chordShape('G', 1, true)).toEqual({ name: 'G', keys: [55], letters: 'G' });
    // Minuet in G: G is home there, not G7.
    expect(chordShape('G', 3, false)).toEqual({ name: 'G', keys: [50, 55, 59], letters: 'D G B' });
    expect(chordShape('Dm', 3, true).letters).toBe('D F A');
    expect(chordShape('D', 3, false).letters).toBe('D F♯ A');
    const chords = partChords(kidSong('twinkle'), 'chords');
    expect(chords.find((c) => c.symbol === 'G7')?.name).toBe('G7');
    expect(partChords(kidSong('twinkle'), 'tune')).toEqual([]);
  });

  it('every kid song has chords on the kid keyboard, below the tune', () => {
    for (const id of KID_SONG_IDS) {
      const s = kidSong(id);
      const both = kidPartScore(s, 'both');
      const left = both.notes.filter((n) => n.hand === 'L');
      expect(left.length, id).toBeGreaterThan(0);
      for (const n of left) {
        expect(n.midi, id).toBeGreaterThanOrEqual(KID_KEY_RANGE.low);
        expect(n.midi, id).toBeLessThan(60);
      }
      // The tune is the same in every part; only the left hand changes.
      expect(childNotes(both, 'tune')).toEqual(childNotes(s.score, 'tune'));
      expect(childNotes(kidPartScore(s, 'roots'), 'roots').length).toBeLessThan(childNotes(kidPartScore(s, 'chords'), 'chords').length);
    }
  });

  it('steps from the tune to both hands; songs without a chart offer their own left hand', () => {
    const s = kidSong('mary');
    expect(kidParts(s)).toEqual(['tune', 'roots', 'chords', 'bothRoots', 'both']);
    expect(nextPart(s, 'tune')).toBe('roots');
    expect(nextPart(s, 'both')).toBeNull();
    const own: KidSong = { ...s, chart: undefined };
    expect(kidParts(own)).toEqual(['tune', 'chords', 'both']);
    expect(partFor(own, 'roots')).toBe('tune');
    expect(kidPartScore(own, 'chords')).toBe(own.score);
    const tuneOnly: KidSong = { ...own, score: { ...own.score, notes: own.score.notes.filter((n) => n.hand !== 'L') } };
    expect(kidParts(tuneOnly)).toEqual(['tune']);
  });

  it('keeps the tune stars where they were and the chord stars apart', () => {
    expect(starsKey('mary', 'tune')).toBe('mary');
    expect(starsKey('mary', 'chords')).toBe('mary:chords');
  });

  it('meets the chords of a song two bars each, then back to the first', () => {
    expect(distinctChords('C | F C | G C | G7')).toEqual(['C', 'F', 'G7']);
    const w = warmUpSong(kidSong('twinkle'))!;
    expect(w.chart).toBe('C | C | F | F | G7 | G7 | C');
    expect(w.score.keySignatures[0].fifths).toBe(0);
    expect(warmUpSong(kidSong('minuetG'))!.score.keySignatures[0].fifths).toBe(1);
    expect(w.score.measures).toHaveLength(7);
    const notes = childNotes(kidPartScore(w, 'chords'), 'chords');
    expect(notes).toHaveLength(21);
    expect(warmUpSong({ ...kidSong('mary'), chart: undefined })).toBeNull();
  });
});
