import { describe, expect, it } from 'vitest';
import { judgeDynamics } from '../src/core/judge/dynamics';
import type { NoteResult } from '../src/core/judge/types';
import type { ScoreNote } from '../src/core/types';

// p p f f p p f f: a piece that asks for real contrast.
const written = [0.3, 0.3, 0.8, 0.8, 0.3, 0.3, 0.8, 0.8];
const notes: ScoreNote[] = written.map((velocity, i) => ({ id: `n${i}`, midi: 60 + i, startBeat: i, durationBeats: 1, measure: Math.floor(i / 4), hand: 'R', velocity }));
const played = (vels: number[]): NoteResult[] =>
  vels.map((velocity, i) => ({ noteId: `n${i}`, midi: 60 + i, hand: 'R', measure: Math.floor(i / 4), startBeat: i, verdict: 'perfect', velocity, confidence: 1, source: 'midi' }));

describe('dynamics', () => {
  it('judges a touch-sensitive keyboard that plays the contrast', () => {
    const r = judgeDynamics(notes, played([0.35, 0.33, 0.75, 0.8, 0.3, 0.32, 0.78, 0.8]), undefined);
    expect(r.score).toBe(1);
  });

  it('marks down a touch-sensitive keyboard that ignores the contrast', () => {
    const r = judgeDynamics(notes, played([0.75, 0.8, 0.3, 0.32, 0.78, 0.8, 0.33, 0.3]), undefined);
    expect(r.score).toBeLessThan(0.5);
  });

  it('does not judge a fixed-velocity keyboard', () => {
    const r = judgeDynamics(notes, played(written.map(() => 100 / 127)), undefined);
    expect(r.score).toBeNull();
    expect(r.perNote.size).toBe(0);
  });

  it('treats a one-step wobble at fixed velocity as fixed', () => {
    const r = judgeDynamics(notes, played(written.map((_, i) => (i % 2 ? 100 : 101) / 127)), undefined);
    expect(r.score).toBeNull();
  });
});
