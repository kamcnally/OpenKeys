import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TempoMap } from '../../core/score/tempo';
import type { Score } from '../../core/types';
import { cheerFor, KID_KEY_RANGE, kidStars, type KidSong } from '../../core/kid/kid';
import { childNotes, kidPartScore, partChords, partHands, type KidChord, type KidPart } from '../../core/kid/chords';
import type { KidMeet } from '../../core/kid/path';
import { useDark, useMedia } from '../hooks';
import { useApp } from '../store';
import { runtime } from '../runtime';
import { practice } from '../practice/controller';
import { practiceLive } from '../practice/live';
import { FallingNotes } from '../practice/FallingNotes';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { InputStatus } from '../components/InputStatus';
import { Icon, type IconName } from '../components/Icon';
import { kidColor, kidLabel } from './colors';
import { chime, cheer } from './sounds';
import { KidStaff } from './KidStaff';

/** Speeds a grown-up can pick; kid songs start a little slower than written. */
export const KID_TEMPOS = [0.6, 0.8, 1] as const;
/** Seconds of falling notes on screen. */
const LOOK_AHEAD = 3.5;
/** The first note starts just above the top of the screen, so the child sees where it will land. */
const LEAD_IN = LOOK_AHEAD + 0.3;
/** The staff shows twice as much music, so its notes move half as fast (calmer to read). */
const STAFF_LOOK_AHEAD = 2 * LOOK_AHEAD;
const STAFF_LEAD_IN = STAFF_LOOK_AHEAD + 0.3;
/** After a song ends, piano keys wait this long before they can start it again. */
const RESTART_GUARD_MS = 2500;

/** What kid mode is playing: a song in one part, or a path's meet step (which brings its own exercise). */
export interface KidCurrent {
  song: KidSong;
  part: KidPart;
  meet?: KidMeet;
  /** Notes only: read from the staff, with no letters and no lit key until a wrong note (#59). */
  read?: boolean;
  /** Its key in the stars map. */
  key: string;
}

/**
 * One song (or meet step) in kid mode: the child plays a part (the tune, the chords, or both) in
 * Flow (or Wait) mode, the app playing the rest along. Only the child's notes fall; keys and notes
 * share one colour per note name. A song not played before offers Listen first (sound before
 * symbol, #58); a meet step shows its card and plays its short exercise in its own mode.
 */
export function KidPlay({
  current,
  played,
  onBack,
  onFinished,
  next,
}: {
  current: KidCurrent;
  /** The child has played this before (so Play, not Listen, comes first). */
  played: boolean;
  onBack: () => void;
  onFinished: (stars: number) => void;
  /** What comes after this, once it is done; null when there is nothing to offer. */
  next: { label: string; go: () => void } | null;
}) {
  const { song, part, meet } = current;
  const read = !!(current.read || meet?.read);
  const dark = useDark();
  const short = useMedia('(max-height: 620px)');
  const settings = useApp((s) => s.settings);
  // A meet step sets how it plays; songs play as the grown-up chose.
  // Notes only is always the staff, and waits: reading takes time.
  const view = read ? 'staff' : (meet?.view ?? settings.kidView);
  const music = meet ? false : settings.kidMusic;
  const mode = meet ? meet.mode : read ? 'wait' : settings.kidPractice;
  const tempo = meet ? 1 : settings.kidTempo;
  const metronome = meet ? meet.metronome : undefined;
  const mic = settings.inputSource === 'mic';
  const score = useMemo(() => kidPartScore(song, part), [song, part]);
  const chords = useMemo(() => partChords(song, part), [song, part]);
  const hands = partHands(part);
  // Only the child's notes are drawn.
  const shown = useMemo(() => ({ ...score, notes: childNotes(score, part) }), [score, part]);
  const { low, high } = KID_KEY_RANGE;
  const total = useMemo(() => shown.notes.filter((n) => !n.tiedFromPrevious).length, [shown]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<{ stars: number; text: string } | null>(null);
  const [listened, setListened] = useState(played || !!meet);
  // Notes only: the key to play lights up only after a wrong note, until the right one is played.
  const [hint, setHint] = useState(!read);
  const endedAt = useRef(-Infinity);
  const finished = useRef(onFinished);
  finished.current = onFinished;

  useEffect(() => {
    practice.setScore(score);
    return () => practice.setScore(null);
  }, [score]);

  const start = useCallback(() => {
    setDone(null);
    setHint(!read);
    void runtime.ensureAudio();
    void practice.start({ mode, hands, tempoFactor: tempo, range: null, loop: false, leadInSec: view === 'staff' ? STAFF_LEAD_IN : LEAD_IN, accompaniment: music, metronome });
  }, [view, music, mode, tempo, hands, metronome, read]);

  /** Listen: the app plays the song (with its backing music when that is on) at the same speed, without waiting. */
  const listen = useCallback(() => {
    setDone(null);
    setListened(true);
    setHint(true);
    void runtime.ensureAudio();
    // Listen has no lead-in of its own: count in for as many bars as the first notes need to fall.
    void practice.start({ mode: 'listen', hands: music ? 'both' : hands, tempoFactor: tempo, range: null, loop: false, metronome: false, countInBars: countInBarsFor(score, tempo, view === 'staff' ? STAFF_LEAD_IN : LEAD_IN), accompaniment: music });
  }, [score, view, music, tempo, hands]);

  useEffect(() => {
    const offs = [
      practice.stateChange.on((st) => setRunning(st !== 'idle' && st !== 'finished')),
      practice.feedback.on((fb) => {
        if (fb.type === 'hit') {
          chime();
          if (read) setHint(false);
        } else if (fb.type === 'wrong' || fb.type === 'miss') setHint(true);
      }),
      practice.takeEnded.on((res) => {
        endedAt.current = performance.now();
        if (!res) return;
        const stars = kidStars(res.accuracy, res.notes.length >= total);
        cheer(stars);
        setDone({ stars, text: meet ? 'Nice work' : cheerFor(stars) });
        finished.current(stars);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [total, meet, read]);

  // Any piano key starts the song (or plays it again), so the child never needs the mouse.
  useEffect(
    () =>
      runtime.bus.events.on((e) => {
        if (e.kind !== 'noteOn' || practice.running) return;
        if (performance.now() - endedAt.current < RESTART_GUARD_MS) return;
        start();
      }),
    [start],
  );

  const back = () => {
    practice.stop(false);
    onBack();
  };
  const goNext = () => {
    practice.stop(false);
    next?.go();
  };
  const showNext = next && done && (meet || done.stars >= 2);

  return (
    <div className="kid-play">
      <div className="kid-bar">
        <button className="icon-btn soft kid-back" onClick={back} aria-label="Back to the songs" title="Back to the songs">
          <Icon name="arrow-left" size={24} />
        </button>
        <span className="kid-play-title">{meet ? meet.title : read ? `${song.title} · Notes only` : song.title}</span>
        {/* How songs play (part, mode, speed, music, view) is set in the grown-ups panel. */}
        {running && (
          <button className="btn kid-stop" onClick={() => practice.stop(false)}>
            <Icon name="square" size={20} /> Stop
          </button>
        )}
      </div>
      <div className="kid-stage">
        {view === 'staff' ? (
          <KidStaff score={shown} lookAheadSec={STAFF_LOOK_AHEAD} labels={!read} />
        ) : (
          <FallingNotes score={shown} low={low} high={high} hands={hands} lookAheadSec={LOOK_AHEAD} dark={dark} showNames noteColor={kidColor} noteLabel={kidLabel} />
        )}
        {chords.length > 0 && <ChordName chords={chords} staff={view === 'staff'} />}
        {!running && !done && (
          <div className="kid-overlay">
            {meet && <MeetCard meet={meet} />}
            {!meet && read && <p className="kid-hint">Notes only: no letters this time. Read each note from the staff.</p>}
            <div className="row kid-actions">
              {listened || meet ? (
                <>
                  <button className="btn primary kid-big" onClick={start}>
                    <Icon name="play" size={28} /> Play
                  </button>
                  {!meet && (
                    <button className="btn kid-big" onClick={listen}>
                      <Icon name="volume-2" size={28} /> Listen
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button className="btn primary kid-big" onClick={listen}>
                    <Icon name="volume-2" size={28} /> Listen
                  </button>
                  <button className="btn kid-big" onClick={start}>
                    <Icon name="play" size={28} /> Play
                  </button>
                </>
              )}
            </div>
            <p className="kid-hint">{listened || meet ? 'Or press any key on the piano to play' : 'Listen to the song first, then play it'}</p>
            {mic && hands !== 'R' && <p className="kid-hint">The microphone can miss notes of a chord. The MIDI keyboard hears them all.</p>}
          </div>
        )}
        {done && !running && (
          <div className="kid-overlay" role="dialog" aria-label="Song finished">
            <div className="kid-result-stars" role="img" aria-label={`${done.stars} of 3 stars`}>
              {[0, 1, 2].map((i) => (
                <span key={i} className={`kid-star${i < done.stars ? ' earned' : ''}`} style={{ animationDelay: `${i * 180}ms` }}>
                  <Icon name="star" size={short ? 64 : 96} strokeWidth={2.5} />
                </span>
              ))}
            </div>
            <div className="kid-cheer">{done.text}</div>
            <div className="row kid-actions">
              {showNext ? (
                <>
                  <button className="btn primary kid-big" onClick={goNext}>
                    <Icon name="arrow-right" size={24} /> Next: {next.label}
                  </button>
                  <button className="btn kid-big" onClick={start}>
                    <Icon name="rotate-ccw" size={24} /> Play again
                  </button>
                </>
              ) : (
                <button className="btn primary kid-big" onClick={start}>
                  <Icon name="rotate-ccw" size={24} /> Play again
                </button>
              )}
              {!meet && (
                <button className="btn kid-big" onClick={listen}>
                  <Icon name="volume-2" size={24} /> Listen
                </button>
              )}
              <button className="btn kid-big" onClick={back}>
                <Icon name="list-music" size={24} /> Songs
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="kid-bottom">
        <InputStatus />
        <PianoKeyboard
          low={low}
          high={high}
          height={short ? 120 : 200}
          labels="none"
          hints={hint}
          noteColor={kidColor}
          noteLabel={kidLabel}
          onPress={(m, v, t) => {
            void runtime.ensureAudio();
            runtime.virtual.press(m, t, v);
          }}
          onRelease={(m, t) => runtime.virtual.release(m, t)}
        />
      </div>
    </div>
  );
}

/** A meet step's card: what is new, its keys in their colours with the finger to use, and one line of help. */
function MeetCard({ meet }: { meet: KidMeet }) {
  return (
    <div className="kid-meet" aria-label={meet.title}>
      <h2 className="kid-meet-title">{meet.title}</h2>
      {meet.keys.length > 0 && <KeyDots keys={meet.keys} big />}
      <p className="kid-meet-text">{meet.text}</p>
    </div>
  );
}

/** Keys as coloured dots with their letters, and the finger number under each where there is one. */
export function KeyDots({ keys, big = false }: { keys: readonly { midi: number; finger?: number }[]; big?: boolean }) {
  return (
    <span className={`kid-dots${big ? ' big' : ''}`} aria-hidden="true">
      {keys.map((k, i) => (
        <span key={i} className="kid-key">
          <span className="kid-dot" style={{ background: kidColor(k.midi) }}>
            {kidLabel(k.midi)}
          </span>
          {k.finger && <span className="kid-finger">{k.finger}</span>}
        </span>
      ))}
    </span>
  );
}

/** The chord to play now, big, with its keys, and the one after it, from the clock (no re-render per frame). */
function ChordName({ chords, staff }: { chords: readonly KidChord[]; staff: boolean }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const beat = practiceLive.getBeat();
      // The chord sounding now, or before the first one, the first one.
      let i = chords.findIndex((c) => beat < c.endBeat);
      if (i < 0) i = chords.length - 1;
      setAt(i);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [chords]);
  const now = chords[at];
  const then = chords.slice(at + 1).find((c) => c.name !== now.name);
  return (
    <div className={`kid-chord${staff ? ' on-staff' : ''}`} aria-live="polite">
      <span className="kid-chord-now">{now.name}</span>
      {now.keys.length > 1 && <span className="kid-chord-keys">{now.letters}</span>}
      {then && <span className="kid-chord-next">then {then.name}</span>}
    </div>
  );
}

/** A small labelled choice (used in the grown-ups panel). */
export function KidChoice<T extends string | number | boolean>({ label, icon, name, value, options, onChange }: { label: string; icon?: IconName; name: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="seg kid-music-switch" role="radiogroup" aria-label={name}>
      <span className="kid-music-label">
        {icon && <Icon name={icon} size={20} />} {label}
      </span>
      {options.map(([v, text]) => (
        <button key={text} role="radio" aria-checked={value === v} aria-pressed={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Count-in bars so the first notes of Listen fall from the top of the screen (at least one bar). */
export function countInBarsFor(score: Score, tempo: number, leadIn = LEAD_IN): number {
  const tm = new TempoMap(score.tempoMap, tempo);
  const first = score.measures[0];
  const barSec = first ? tm.durationSec(first.startBeat, first.lengthBeats) : 2;
  return Math.max(1, Math.ceil(leadIn / barSec));
}
