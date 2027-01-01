import { useCallback, useEffect, useRef, useState } from "react";
import { importedScores } from "../../core/progress/library";
import { kvGet, kvSet } from "../../core/progress/db";
import { KID_MY_SONGS, openingNotes, type KidSong } from "../../core/kid/kid";
import { KID_GROUPS, KID_PATH, KID_SONGS, stepLabel } from "../../core/kid/songs";
import { nextStepIndex, pathPartFor, type KidStep } from "../../core/kid/path";
import { addDay, KID_DAYS_KEY, localDay } from "../../core/kid/days";
import { childNotes, kidPartScore, nextPart, partFor, partLabel, starsKey } from "../../core/kid/chords";
import { outsideKeyboard } from "../../core/score/validate";
import { midiToName } from "../../core/music";
import { useApp } from "../store";
import { runtime } from "../runtime";
import { practice } from "../practice/controller";
import { Icon } from "../components/Icon";
import { KeyDots, KidPlay, type KidCurrent } from "./KidPlay";
import { KidGrownUps } from "./KidGrownUps";
import { KID_STARS_KEY } from "./colors";
import { KID_NOTE_COLORS } from "../design/palette";
import { keepScreenOn } from "../wakeLock";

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

/** The child's best stars per song part and meet step, kept on this device. */
function useStars() {
  const [stars, setStars] = useState<Record<string, number>>({});
  const reload = useCallback(() => {
    void kvGet<Record<string, number>>(KID_STARS_KEY)
      .then((b) => setStars(b ?? {}))
      .catch(() => setStars({}));
  }, []);
  useEffect(reload, [reload]);
  /** Keeps the best; resolves with the stars after the change. */
  const record = useCallback(async (key: string, n: number) => {
    const b = (await kvGet<Record<string, number>>(KID_STARS_KEY).catch(() => undefined)) ?? {};
    const after = { ...b, [key]: Math.max(b[key] ?? 0, n) };
    await kvSet(KID_STARS_KEY, after).catch(() => undefined);
    setStars(after);
    return after;
  }, []);
  return { stars, reload, record };
}

/** What a path step plays. */
function stepCurrent(step: KidStep): KidCurrent {
  return step.kind === "meet"
    ? { song: step.song, part: step.part, meet: step, key: step.id }
    : { song: KID_SONGS.get(step.songId)!, part: step.part, key: step.id, read: step.read };
}

/**
 * Kid mode: a separate, simple shell for a young child. A "Next" step and a picture song picker,
 * then the song with big coloured keys and falling notes. Everything grown-up is behind the
 * corner button (the grown-ups panel, #57).
 */
export function KidApp() {
  const [current, setCurrent] = useState<KidCurrent | null>(null);
  const [grownUps, setGrownUps] = useState(false);
  const { stars, reload, record } = useStars();
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const follow = settings.kidPath;
  const start = settings.kidPathStart;
  // Stars as they were when the current step finished, for the Next it offers.
  const [after, setAfter] = useState<Record<string, number> | null>(null);

  // Kid mode keeps whatever input a grown-up chose; MIDI reconnects by itself if it was allowed.
  useEffect(() => {
    void runtime.resumeMidi();
  }, []);

  // The screen stays on in kid mode, on the song list too, not only while a song is open.
  useEffect(() => {
    keepScreenOn(true, "kid");
    return () => keepScreenOn(false, "kid");
  }, []);

  const open = (c: KidCurrent) => {
    // This tap is the gesture that lets the app's sound start.
    void runtime.ensureAudio();
    setAfter(null);
    setCurrent(c);
  };

  /** A song tile: the part reached on the path, or the grown-up's part. */
  const songCurrent = (song: KidSong): KidCurrent => {
    const part = follow && KID_SONGS.has(song.id) ? pathPartFor(KID_PATH, song.id, stars, start) : partFor(song, settings.kidPart);
    return { song, part, key: starsKey(song.id, part) };
  };

  const finished = async (n: number) => {
    if (!current) return;
    void kvGet<string[]>(KID_DAYS_KEY)
      .then((d) => kvSet(KID_DAYS_KEY, addDay(d ?? [], localDay())))
      .catch(() => undefined);
    if (current.meet?.view) update({ kidView: current.meet.view });
    setAfter(await record(current.key, n));
  };

  /** What the end screen offers: the path's next step, or (with a fixed part) the song's next part. */
  const next = (() => {
    if (!current || !after) return null;
    if (follow) {
      const i = nextStepIndex(KID_PATH, after, start);
      if (i < 0 || KID_PATH[i].id === current.key) return null;
      return { label: stepLabel(KID_PATH[i]), go: () => open(stepCurrent(KID_PATH[i])) };
    }
    const np = nextPart(current.song, current.part);
    if (!np) return null;
    return {
      label: partLabel(np),
      go: () => {
        update({ kidPart: np });
        open({ song: current.song, part: np, key: starsKey(current.song.id, np) });
      },
    };
  })();

  return (
    <div
      className="kid-app"
      style={{ "--kid-star": KID_NOTE_COLORS[2] } as React.CSSProperties}
    >
      {grownUps ? (
        <KidGrownUps
          onClose={() => {
            setGrownUps(false);
            reload();
          }}
        />
      ) : (
        <GrownUpGate
          onOpen={() => {
            practice.stop(false);
            setGrownUps(true);
          }}
        />
      )}
      {grownUps ? null : current ? (
        <KidPlay
          key={current.key}
          current={current}
          played={stars[current.key] !== undefined || (!!current.read && stars[starsKey(current.song.id, current.part)] !== undefined)}
          onBack={() => setCurrent(null)}
          onFinished={(n) => void finished(n)}
          next={next}
        />
      ) : (
        <KidSongs
          stars={stars}
          nextIndex={follow ? nextStepIndex(KID_PATH, stars, start) : -1}
          onStep={(i) => open(stepCurrent(KID_PATH[i]))}
          onSong={(s) => open(songCurrent(s))}
          partOf={(s) => songCurrent(s).part}
        />
      )}
    </div>
  );
}

function KidSongs({
  stars,
  nextIndex,
  onStep,
  onSong,
  partOf,
}: {
  stars: Record<string, number>;
  /** The path's next step, or -1 (path finished, or not followed). */
  nextIndex: number;
  onStep: (index: number) => void;
  onSong: (s: KidSong) => void;
  partOf: (s: KidSong) => ReturnType<typeof partFor>;
}) {
  const mySongs = useMySongs();
  const groups = mySongs.length
    ? [...KID_GROUPS, { title: KID_MY_SONGS, songs: mySongs }]
    : KID_GROUPS;
  const range = useApp((s) => s.settings.range);
  const follow = useApp((s) => s.settings.kidPath);
  const chosen = useApp((s) => s.settings.kidPart);
  const step = nextIndex >= 0 ? KID_PATH[nextIndex] : null;
  return (
    <div className="kid-songs">
      <div className="kid-songs-head">
        <h1 className="kid-title">Pick a song</h1>
      </div>
      {step && <NextTile step={step} stars={stars} onClick={() => onStep(nextIndex)} />}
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
              // Stars and keys needed are for the part this tile plays.
              const part = partOf(song);
              const n = stars[starsKey(song.id, part)] ?? 0;
              const needs = outsideKeyboard(childNotes(kidPartScore(song, part), part), range);
              const np = nextPart(song, part);
              const ready = !follow && n >= 2 && np && (stars[starsKey(song.id, np)] ?? 0) < 2;
              return (
                <button key={song.id} className="kid-song" onClick={() => onSong(song)}>
                  <KeyDots keys={notes.map((midi) => ({ midi }))} />
                  <span className="kid-song-title">{song.title}</span>
                  {part !== "tune" && <span className="kid-song-note">{partLabel(part)}</span>}
                  {!follow && part !== chosen && <span className="kid-song-note">Tune only</span>}
                  {ready && <span className="kid-song-note">Next: {partLabel(np)}</span>}
                  {needs && (
                    <span className="kid-song-range">
                      Needs keys {midiToName(needs.low)} to {midiToName(needs.high)}, more than this keyboard has
                    </span>
                  )}
                  <Stars n={n} />
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span className="kid-stars" role="img" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={`kid-star${i < n ? " earned" : ""}`}>
          <Icon name="star" size={28} />
        </span>
      ))}
    </span>
  );
}

/** The path's next step, big, above the songs: what to play now. */
function NextTile({ step, stars, onClick }: { step: KidStep; stars: Record<string, number>; onClick: () => void }) {
  const song = step.kind === "song" ? KID_SONGS.get(step.songId)! : null;
  // A notes-only step shows no letters, here either.
  const keys = step.kind === "meet" ? step.keys : step.read ? [] : openingNotes(song!.score).map((midi) => ({ midi }));
  return (
    <button className="kid-song kid-next" onClick={onClick} aria-label={`Next: ${stepLabel(step)}`}>
      <span className="kid-next-label">
        <Icon name="arrow-right" size={24} /> Next
      </span>
      {keys.length > 0 && <KeyDots keys={keys} big />}
      <span className="kid-next-title">{step.kind === "meet" ? step.title : song!.title}</span>
      {step.kind === "song" && (step.read || step.part !== "tune") && <span className="kid-song-note">{step.read ? "Notes only" : partLabel(step.part)}</span>}
      {step.kind === "song" && <Stars n={stars[step.id] ?? 0} />}
    </button>
  );
}

const HOLD_MS = 2000;

/** Corner button: hold it for two seconds to open the grown-ups panel (a tap does nothing). */
function GrownUpGate({ onOpen }: { onOpen: () => void }) {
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
      onOpen();
    }, HOLD_MS);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className={`kid-exit${holding ? " holding" : ""}`}>
      {holding && (
        <span className="kid-exit-hint">Keep holding for grown-ups</span>
      )}
      <button
        className="icon-btn soft"
        aria-label="Grown-ups: hold to open"
        title="Grown-ups: hold to open"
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
