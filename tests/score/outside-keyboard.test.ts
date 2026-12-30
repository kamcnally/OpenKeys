// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { outsideKeyboard } from '../../src/core/score/validate';
import { builtInEntries } from '../../src/core/progress/library';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';
import { builtInScore } from '../../src/core/progress/library';
import { KID_SONG_IDS } from '../../src/core/kid/kid';
import type { ScoreNote } from '../../src/core/types';

const notes = (...midis: number[]): ScoreNote[] => midis.map((midi, i) => ({ id: `n${i}`, midi, startBeat: i, durationBeats: 1, measure: 0, hand: 'R' }));

describe('songs and the keyboard range', () => {
  it('reports the span only when some notes are outside the keyboard', () => {
    const range = { low: 48, high: 72 };
    expect(outsideKeyboard(notes(48, 60, 72), range)).toBeNull();
    expect(outsideKeyboard(notes(47, 60), range)).toEqual({ low: 47, high: 60 });
    expect(outsideKeyboard(notes(60, 73), range)).toEqual({ low: 60, high: 73 });
    expect(outsideKeyboard([], range)).toBeNull();
  });

  it('gives every built-in arrangement its span; on 61 keys only the two complete MusicXML scores are flagged', () => {
    const flagged: string[] = [];
    for (const e of builtInEntries()) {
      for (const v of e.variants!) {
        expect(v.range.low).toBeLessThanOrEqual(v.range.high);
        const song = BUILT_IN_SONGS.find((s) => s.id === e.pieceId)!;
        if (outsideKeyboard(builtInScore(song, v.variant).notes, { low: 36, high: 96 })) flagged.push(`${e.pieceId} ${v.variant}`);
      }
    }
    expect(flagged).toEqual(['furElise full', 'gymnopedie full']);
  });

  it('kid melodies fit a 49-key keyboard (C2 to C6), and a one-octave one flags some', () => {
    const melody = (id: string) => builtInScore(BUILT_IN_SONGS.find((s) => s.id === id)!, 'easy').notes.filter((n) => n.hand !== 'L');
    for (const id of KID_SONG_IDS) expect(outsideKeyboard(melody(id), { low: 36, high: 84 }), id).toBeNull();
    expect(KID_SONG_IDS.some((id) => outsideKeyboard(melody(id), { low: 60, high: 72 }) !== null)).toBe(true);
  });
});
