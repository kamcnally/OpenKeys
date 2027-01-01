import { describe, expect, it } from 'vitest';
import { buildPath, KID_PATH_ORDER, nextStepIndex, pathPartFor, type KidMeet, type KidStep } from '../src/core/kid/path';
import { KID_SONGS } from '../src/core/kid/songs';
import { KID_KEY_RANGE } from '../src/core/kid/kid';
import { childNotes, kidPartScore, partHands, warmUpSong } from '../src/core/kid/chords';

const path = buildPath(KID_PATH_ORDER, KID_SONGS);
const meets = path.filter((s): s is KidMeet => s.kind === 'meet');
const at = (id: string) => path.findIndex((s) => s.id === id);

describe('kid path', () => {
  it('uses only kid songs, every part playable on the kid keyboard', () => {
    for (const [songId] of KID_PATH_ORDER) expect(KID_SONGS.has(songId), songId).toBe(true);
    for (const step of path) {
      const song = step.kind === 'meet' ? step.song : KID_SONGS.get(step.songId)!;
      const notes = childNotes(kidPartScore(song, step.part), step.part);
      expect(notes.length, step.id).toBeGreaterThan(0);
      for (const n of notes) {
        expect(n.midi, step.id).toBeGreaterThanOrEqual(KID_KEY_RANGE.low);
        expect(n.midi, step.id).toBeLessThanOrEqual(KID_KEY_RANGE.high);
      }
    }
  });

  it('has unique step ids', () => {
    expect(new Set(path.map((s) => s.id)).size).toBe(path.length);
  });

  it('starts with middle C, then the first song’s notes and lengths, then the first song', () => {
    expect(path.slice(0, 4).map((s) => s.id)).toEqual(['meet:middleC', 'meet:notes:60-62-64-67', 'meet:lengths:2-4', 'mary']);
    expect((path[1] as KidMeet).title).toBe('Meet C, D, E and G');
    expect((path[1] as KidMeet).keys).toEqual([
      { midi: 60, finger: 1 },
      { midi: 62, finger: 2 },
      { midi: 64, finger: 3 },
      { midi: 67, finger: 5 },
    ]);
  });

  it('brings in each new note, length and chord right before the first song that needs it, once', () => {
    const notesMet = new Set<number>();
    const lengthsMet = new Set<number>([1]);
    const chordsMet = new Set<string>();
    let left = false;
    for (const step of path) {
      if (step.kind === 'meet') {
        if (step.topic === 'notes') for (const k of step.keys) notesMet.add(k.midi);
        if (step.topic === 'lengths') for (const l of step.id.split(':')[2].split('-')) lengthsMet.add(Number(l));
        if (step.topic === 'leftHand') left = true;
        if (step.topic === 'chords') for (const c of step.id.split(':')[2].split('-')) chordsMet.add(`${step.id.split(':')[1]}:${c}`);
        continue;
      }
      const song = KID_SONGS.get(step.songId)!;
      const hands = partHands(step.part);
      if (hands !== 'L') {
        const tune = song.score.notes.filter((n) => n.hand !== 'L' && !n.tiedFromPrevious);
        for (const n of tune) expect(notesMet.has(n.midi), `${step.id} note ${n.midi}`).toBe(true);
        for (const n of tune) if ([0.5, 1.5, 2, 3, 4].includes(n.durationBeats)) expect(lengthsMet.has(n.durationBeats), `${step.id} length ${n.durationBeats}`).toBe(true);
      }
      if (hands !== 'R') {
        expect(left, step.id).toBe(true);
        const size = step.part === 'roots' || step.part === 'bothRoots' ? 1 : 3;
        for (const c of song.chart!.split(/[|\s]+/).filter((x) => x && x !== '-')) expect(chordsMet.has(`chords${size}:${c.replace(/7$/, '')}`), `${step.id} chord ${c}`).toBe(true);
      }
    }
    // Each meet step is there once (ids are unique), and only when something is new.
    for (const m of meets) expect(m.keys.length + m.text.length).toBeGreaterThan(0);
  });

  it('meets the left hand just before the first left-hand part, and the staff after four tunes', () => {
    expect(at('meet:leftHand')).toBeLessThan(at('mary:roots'));
    expect(path.slice(at('meet:leftHand'), at('mary:roots')).every((s) => s.kind === 'meet')).toBe(true);
    expect(path[at('jingle') + 1].id).toBe('meet:staff');
    expect((path[at('meet:staff')] as KidMeet).view).toBe('staff');
  });

  it('meets a new chord at each size: F with one note before twinkle’s left hand, with three before its chords', () => {
    expect(at('meet:chords1:F')).toBeGreaterThan(-1);
    expect(at('meet:chords1:F')).toBeLessThan(at('twinkle:roots'));
    expect(at('meet:chords3:F')).toBeLessThan(at('twinkle:chords'));
    expect(at('meet:chords3:F')).toBeGreaterThan(at('twinkle:roots'));
  });

  it('brings back tunes already played as notes only, late, after "Read the notes"', () => {
    const reads = path.filter((s) => s.kind === 'song' && s.read);
    expect(reads.map((s) => s.id)).toEqual(['mary:read', 'hotCrossBuns:read', 'twinkle:read', 'ode:read']);
    const meet = path[at('meet:read')] as KidMeet;
    expect(at('meet:read')).toBe(at('mary:read') - 1);
    expect(meet.read && meet.view).toBe('staff');
    // Only notes the child has met, on a staff they have met, in a tune they have played.
    expect(at('meet:read')).toBeGreaterThan(at('meet:staff'));
    for (const s of reads) if (s.kind === 'song') expect(at(s.songId), s.id).toBeLessThan(at(s.id));
    expect(at('mary:read')).toBeGreaterThan(path.length / 2);
  });

  it('finds the next step from stars and the chosen start', () => {
    expect(nextStepIndex(path, {})).toBe(0);
    const stars: Record<string, number> = { 'meet:middleC': 1, 'meet:notes:60-62-64-67': 1 };
    expect(path[nextStepIndex(path, stars)].id).toBe('meet:lengths:2-4');
    // One star is not enough for a song.
    stars['meet:lengths:2-4'] = 1;
    stars.mary = 1;
    expect(path[nextStepIndex(path, stars)].id).toBe('mary');
    stars.mary = 2;
    expect(path[nextStepIndex(path, stars)].id).toBe(path[at('mary') + 1].id);
    // A grown-up starts further on: steps before count as done.
    expect(nextStepIndex(path, {}, at('twinkle'))).toBe(at('twinkle'));
    const all = Object.fromEntries(path.map((s) => [s.id, 3]));
    expect(nextStepIndex(path, all)).toBe(-1);
  });

  it('plays the part reached for a song tile, else the tune', () => {
    const done: Record<string, number> = {};
    for (const s of path.slice(0, at('mary:roots'))) done[s.id] = 3;
    expect(pathPartFor(path, 'mary', done)).toBe('roots');
    expect(pathPartFor(path, 'twinkle', done)).toBe('tune');
    expect(pathPartFor(path, 'canCan', {})).toBe('tune');
  });
});

describe('chord warm-up', () => {
  it('can play only some of a song’s chords', () => {
    const twinkle = KID_SONGS.get('twinkle')!;
    expect(warmUpSong(twinkle)!.chart).toBe('C | C | F | F | G7 | G7 | C');
    expect(warmUpSong(twinkle, ['F', 'C'])!.chart).toBe('F | F | C | C | F');
  });
});

// The path is the same every time it is built.
it('is stable', () => {
  const ids = (p: KidStep[]) => p.map((s) => s.id);
  expect(ids(buildPath(KID_PATH_ORDER, KID_SONGS))).toEqual(ids(path));
});
