import { useEffect, useRef, useState } from "react";
import { BUILT_IN_SONGS } from "../../core/content/songs";
import { builtInScore, importedScores } from "../../core/progress/library";
import { kvGet } from "../../core/progress/db";
import { KID_BACKING, withBacking } from "../../core/kid/backing";
import {
  KID_MY_SONGS,
  KID_SONG_GROUPS,
  openingNotes,
  type KidSong,
} from "../../core/kid/kid";
import { outsideKeyboard } from "../../core/score/validate";
import { midiToName } from "../../core/music";
import { useApp } from "../store";
import { runtime } from "../runtime";
import { practice } from "../practice/controller";
import { Icon } from "../components/Icon";
import { KidPlay, PartChoice } from "./KidPlay";
import { childNotes, kidPartScore, nextPart, partFor, partLabel, starsKey } from "../../core/kid/chords";
import { kidColor, kidLabel, KID_STARS_KEY } from "./colors";
import { KID_NOTE_COLORS } from "../design/palette";

interface KidGroup {
  title: string;
  songs: KidSong[];
}

/** Built-in songs: the easy melody with this project's backing part as the left hand, and its chord chart. */
const GROUPS: KidGroup[] = KID_SONG_GROUPS.map((g) => ({
  title: g.title,
  songs: g.ids.flatMap((id) => {
    const song = BUILT_IN_SONGS.find((s) => s.id === id);
    if (!song) return [];
    const score = withBacking(builtInScore(song, "easy"), KID_BACKING[song.id]);
    return [{ id: song.id, title: song.title, score, chart: KID_BACKING[song.id] }];
  }),
}));

/** Songs a grown-up imported in the Library (kept on this device only), played as written. */
function useMySongs(): KidSong[] {
  const [songs, setSongs] = useState<KidSong[]>([]);
  useEffect(() => {
    void importedScores()
      .then((scores) =>
        setSongs(scores.map((score) => ({ id: score.id, title: score.title, score }))),
      )
      .catch(() => setSongs([]));
  }, []);
  return songs;
}

/**
 * Kid mode: a separate, simple shell for a young child. A picture song picker, then the song in
 * Flow mode with big coloured keys and falling notes. Everything grown-up (sheet music, course,
 * settings) is out of reach; a grown-up leaves by holding the corner button.
 */
export function KidApp() {
  const [song, setSong] = useState<KidSong | null>(null);

  // Kid mode keeps whatever input a grown-up chose; MIDI reconnects by itself if it was allowed.
  useEffect(() => {
    void runtime.resumeMidi();
  }, []);

  return (
    <div
      className="kid-app"
      style={{ "--kid-star": KID_NOTE_COLORS[2] } as React.CSSProperties}
    >
      <GrownUpExit />
      {song ? (
        <KidPlay key={song.id} song={song} onBack={() => setSong(null)} />
      ) : (
        <KidSongs onPick={setSong} />
      )}
    </div>
  );
}

function KidSongs({ onPick }: { onPick: (s: KidSong) => void }) {
  const mySongs = useMySongs();
  const groups = mySongs.length
    ? [...GROUPS, { title: KID_MY_SONGS, songs: mySongs }]
    : GROUPS;
  const range = useApp((s) => s.settings.range);
  const chosen = useApp((s) => s.settings.kidPart);
  const update = useApp((s) => s.updateSettings);
  const [best, setBest] = useState<Record<string, number>>({});
  useEffect(() => {
    void kvGet<Record<string, number>>(KID_STARS_KEY)
      .then((b) => setBest(b ?? {}))
      .catch(() => setBest({}));
  }, []);
  return (
    <div className="kid-songs">
      <div className="kid-songs-head">
        <h1 className="kid-title">Pick a song</h1>
        <PartChoice value={chosen} onChange={(p) => update({ kidPart: p })} />
      </div>
      {groups.map((group) => (
        <section
          key={group.title}
          className="kid-group"
          aria-label={group.title}
        >
          <h2 className="kid-group-title">{group.title}</h2>
          <div className="kid-grid">
            {group.songs.map((song) => {
              const notes = openingNotes(song.score);
              // Stars, keys needed and the next step are for the part chosen (the tune if the song hasn't it).
              const part = partFor(song, chosen);
              const stars = best[starsKey(song.id, part)] ?? 0;
              const needs = outsideKeyboard(childNotes(kidPartScore(song, part), part), range);
              const next = nextPart(song, part);
              const ready = stars >= 2 && next && (best[starsKey(song.id, next)] ?? 0) < 2;
              return (
                <button
                  key={song.id}
                  className="kid-song"
                  onClick={() => {
                    // This click is the gesture that lets the app's sound start.
                    void runtime.ensureAudio();
                    onPick(song);
                  }}
                >
                  <span className="kid-dots" aria-hidden="true">
                    {notes.map((m, i) => (
                      <span
                        key={i}
                        className="kid-dot"
                        style={{ background: kidColor(m) }}
                      >
                        {kidLabel(m)}
                      </span>
                    ))}
                  </span>
                  <span className="kid-song-title">{song.title}</span>
                  {part !== chosen && <span className="kid-song-note">Tune only</span>}
                  {ready && <span className="kid-song-note">Next: {partLabel(next)}</span>}
                  {needs && (
                    <span className="kid-song-range">
                      Needs keys {midiToName(needs.low)} to {midiToName(needs.high)}, more than this keyboard has
                    </span>
                  )}
                  <span
                    className="kid-stars"
                    role="img"
                    aria-label={`${stars} of 3 stars`}
                  >
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className={`kid-star${i < stars ? " earned" : ""}`}
                      >
                        <Icon name="star" size={28} />
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

const HOLD_MS = 2000;

/** Corner button: hold it for two seconds to leave kid mode (a tap does nothing). */
function GrownUpExit() {
  const update = useApp((s) => s.updateSettings);
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const stop = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };
  const begin = (e: React.PointerEvent) => {
    e.preventDefault();
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      practice.stop(false);
      update({ kidMode: false });
    }, HOLD_MS);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className={`kid-exit${holding ? " holding" : ""}`}>
      {holding && (
        <span className="kid-exit-hint">Keep holding to leave kid mode</span>
      )}
      <button
        className="icon-btn soft"
        aria-label="Grown-ups: hold to leave kid mode"
        title="Grown-ups: hold to leave kid mode"
        onPointerDown={begin}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Icon name="settings" size={18} />
      </button>
    </div>
  );
}
