import { BUILT_IN_SONGS } from '../content/songs';
import { builtInScore } from '../progress/library';
import { KID_BACKING, withBacking } from './backing';
import { KID_SONG_GROUPS, type KidSong } from './kid';
import { partLabel } from './chords';
import { buildPath, KID_PATH_ORDER, type KidStep } from './path';

/** Built-in kid songs, in their groups: the easy melody with the backing part as the left hand, and its chord chart. */
export const KID_GROUPS: readonly { title: string; songs: KidSong[] }[] = KID_SONG_GROUPS.map((g) => ({
  title: g.title,
  songs: g.ids.flatMap((id) => {
    const song = BUILT_IN_SONGS.find((s) => s.id === id);
    if (!song) return [];
    const score = withBacking(builtInScore(song, 'easy'), KID_BACKING[song.id]);
    return [{ id: song.id, title: song.title, score, chart: KID_BACKING[song.id] }];
  }),
}));

/** Built-in kid songs by id. */
export const KID_SONGS: ReadonlyMap<string, KidSong> = new Map(KID_GROUPS.flatMap((g) => g.songs.map((s) => [s.id, s] as const)));

/** The kid-mode path over the built-in songs (#58). */
export const KID_PATH = buildPath(KID_PATH_ORDER, KID_SONGS);

/** A step as the child reads it: the meet step's title, or the song (with the part after the tune, or "Notes only"). */
export function stepLabel(step: KidStep): string {
  if (step.kind === 'meet') return step.title;
  const title = KID_SONGS.get(step.songId)!.title;
  if (step.read) return `${title} · Notes only`;
  return step.part === 'tune' ? title : `${title} · ${partLabel(step.part)}`;
}
