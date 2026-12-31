import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TempoMap } from '../../core/score/tempo';
import type { Score } from '../../core/types';
import { kvGet, kvSet } from '../../core/progress/db';
import { cheerFor, KID_KEY_RANGE, kidStars, type KidSong } from '../../core/kid/kid';
import { childNotes, kidPartScore, kidParts, nextPart, partChords, partFor, partHands, partLabel, starsKey, warmUpSong, KID_PARTS, type KidChord, type KidPart } from '../../core/kid/chords';
import { useDark, useMedia } from '../hooks';
import { useApp } from '../store';
import { runtime } from '../runtime';
import { practice } from '../practice/controller';
import { practiceLive } from '../practice/live';
import { FallingNotes } from '../practice/FallingNotes';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { InputStatus } from '../components/InputStatus';
import { Icon, type IconName } from '../components/Icon';
import { kidColor, kidLabel, KID_STARS_KEY } from './colors';
import { chime, cheer } from './sounds';
import { KidStaff } from './KidStaff';

/** Speeds a grown-up can pick; kid songs start a little slower than written. */
const KID_TEMPOS = [0.6, 0.8, 1] as const;
/** Seconds of falling notes on screen. */
const LOOK_AHEAD = 3.5;
/** The first note starts just above the top of the screen, so the child sees where it will land. */
const LEAD_IN = LOOK_AHEAD + 0.3;
/** The staff shows twice as much music, so its notes move half as fast (calmer to read). */
const STAFF_LOOK_AHEAD = 2 * LOOK_AHEAD;
const STAFF_LEAD_IN = STAFF_LOOK_AHEAD + 0.3;
/** After a song ends, piano keys wait this long before they can start it again. */
const RESTART_GUARD_MS = 2500;

/**
 * One song in kid mode: the child plays a part (the tune, the chords, or both) in Flow (or Wait)
 * mode, the app playing the rest along. Only the child's notes fall; keys and notes share one
 * colour per note name. The chord parts can start with "Meet the chords", a slow warm-up.
 */
export function KidPlay({ song, onBack }: { song: KidSong; onBack: () => void }) {
  const dark = useDark();
  const short = useMedia('(max-height: 620px)');
  const view = useApp((s) => s.settings.kidView);
  const music = useApp((s) => s.settings.kidMusic);
  const mode = useApp((s) => s.settings.kidPractice);
  const tempo = useApp((s) => s.settings.kidTempo);
  const updateSettings = useApp((s) => s.updateSettings);
  const mic = useApp((s) => s.settings.inputSource === 'mic');
  const part = partFor(song, useApp((s) => s.settings.kidPart));
  const [warming, setWarming] = useState(false);
  const warmUp = useMemo(() => warmUpSong(song), [song]);
  // What plays now: the song for the chosen part, or the chords warm-up (always Wait, chords only).
  const playing = warming && warmUp ? warmUp : song;
  const playPart: KidPart = warming ? (part === 'roots' || part === 'bothRoots' ? 'roots' : 'chords') : part;
  const score = useMemo(() => kidPartScore(playing, playPart), [playing, playPart]);
  const chords = useMemo(() => partChords(playing, playPart), [playing, playPart]);
  const hands = partHands(playPart);
  // Only the child's notes are drawn.
  const shown = useMemo(() => ({ ...score, notes: childNotes(score, playPart) }), [score, playPart]);
  const { low, high } = KID_KEY_RANGE;
  const total = useMemo(() => shown.notes.filter((n) => !n.tiedFromPrevious).length, [shown]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<{ stars: number; text: string; warmUp: boolean } | null>(null);
  const endedAt = useRef(-Infinity);
  const next = nextPart(song, part);

  useEffect(() => {
    practice.setScore(score);
    return () => practice.setScore(null);
  }, [score]);

  const start = useCallback(() => {
    setDone(null);
    void runtime.ensureAudio();
    void practice.start({ mode: warming ? 'wait' : mode, hands, tempoFactor: tempo, range: null, loop: false, leadInSec: view === 'staff' ? STAFF_LEAD_IN : LEAD_IN, accompaniment: music && !warming });
  }, [view, music, mode, tempo, hands, warming]);

  /** Listen: the app plays the song (with its backing music when that is on) at the same speed, without waiting. */
  const listen = useCallback(() => {
    setDone(null);
    void runtime.ensureAudio();
    // Listen has no lead-in of its own: count in for as many bars as the first notes need to fall.
    void practice.start({ mode: 'listen', hands: music ? 'both' : hands, tempoFactor: tempo, range: null, loop: false, metronome: false, countInBars: countInBarsFor(score, tempo, view === 'staff' ? STAFF_LEAD_IN : LEAD_IN), accompaniment: music });
  }, [score, view, music, tempo, hands]);

  useEffect(() => {
    const offs = [
      practice.stateChange.on((st) => setRunning(st !== 'idle' && st !== 'finished')),
      practice.feedback.on((fb) => {
        if (fb.type === 'hit') chime();
      }),
      practice.takeEnded.on((res) => {
        endedAt.current = performance.now();
        if (!res) return;
        const stars = kidStars(res.accuracy, res.notes.length >= total);
        cheer(stars);
        setDone({ stars, text: warming ? 'Now play the song' : cheerFor(stars), warmUp: warming });
        if (warming) return;
        const key = starsKey(song.id, part);
        void kvGet<Record<string, number>>(KID_STARS_KEY)
          .then((b) => kvSet(KID_STARS_KEY, { ...(b ?? {}), [key]: Math.max(b?.[key] ?? 0, stars) }))
          .catch(() => undefined);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [song.id, part, total, warming]);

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
  /** Into or out of the chords warm-up; the song's own overlay comes back afterwards. */
  const warm = (on: boolean) => {
    practice.stop(false);
    setDone(null);
    setWarming(on);
  };
  const choosePart = (p: KidPart) => {
    setDone(null);
    setWarming(false);
    updateSettings({ kidPart: p });
  };

  return (
    <div className="kid-play">
      <div className="kid-bar">
        <button className="icon-btn soft kid-back" onClick={back} aria-label="Back to the songs" title="Back to the songs">
          <Icon name="arrow-left" size={24} />
        </button>
        <span className="kid-play-title">{warming ? `${song.title}: meet the chords` : song.title}</span>
        <div className="seg kid-view-switch" role="group" aria-label="How the notes move">
          {(
            [
              ['falling', 'Falling notes'],
              ['staff', 'Music staff'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} aria-pressed={view === v} onClick={() => updateSettings({ kidView: v })}>
              {label}
            </button>
          ))}
        </div>
        {!running && (
          <div className="kid-options">
            {kidParts(song).length > 1 && <PartChoice song={song} value={part} onChange={choosePart} />}
            <KidChoice
              label="Mode"
              name="When a note is missed"
              value={mode}
              options={[
                ['flow', 'Flow'],
                ['wait', 'Wait'],
              ]}
              onChange={(v) => updateSettings({ kidPractice: v })}
            />
            <KidChoice
              label="Speed"
              icon="timer"
              name="Speed"
              value={tempo}
              options={KID_TEMPOS.map((t) => [t, `${Math.round(t * 100)} %`] as const)}
              onChange={(v) => updateSettings({ kidTempo: v })}
            />
            <KidChoice
              label="Music"
              icon="music"
              name="Background music"
              value={music}
              options={[
                [true, 'On'],
                [false, 'Off'],
              ]}
              onChange={(v) => updateSettings({ kidMusic: v })}
            />
          </div>
        )}
        {running && (
          <button className="btn kid-stop" onClick={() => practice.stop(false)}>
            <Icon name="square" size={20} /> Stop
          </button>
        )}
      </div>
      <div className="kid-stage">
        {view === 'staff' ? (
          <KidStaff score={shown} lookAheadSec={STAFF_LOOK_AHEAD} />
        ) : (
          <FallingNotes score={shown} low={low} high={high} hands={hands} lookAheadSec={LOOK_AHEAD} dark={dark} showNames noteColor={kidColor} noteLabel={kidLabel} />
        )}
        {chords.length > 0 && <ChordName chords={chords} staff={view === 'staff'} />}
        {!running && !done && (
          <div className="kid-overlay">
            <div className="row kid-actions">
              <button className="btn primary kid-big" onClick={start}>
                <Icon name="play" size={28} /> Play
              </button>
              {!warming && (
                <button className="btn kid-big" onClick={listen}>
                  <Icon name="volume-2" size={28} /> Listen
                </button>
              )}
              {warmUp && part !== 'tune' && (
                <button className="btn kid-big" onClick={() => warm(!warming)}>
                  {warming ? (
                    <>
                      <Icon name="list-music" size={28} /> Back to the song
                    </>
                  ) : (
                    <>
                      <Icon name="music" size={28} /> Meet the chords
                    </>
                  )}
                </button>
              )}
            </div>
            <p className="kid-hint">{warming ? 'Hold each chord down until the next one comes' : 'Or press any key on the piano to play'}</p>
            {mic && part !== 'tune' && <p className="kid-hint">The microphone can miss notes of a chord. The MIDI keyboard hears them all.</p>}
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
              {done.warmUp ? (
                <button className="btn primary kid-big" onClick={() => warm(false)}>
                  <Icon name="play" size={24} /> Play the song
                </button>
              ) : next && done.stars >= 2 ? (
                <>
                  <button className="btn primary kid-big" onClick={() => choosePart(next)}>
                    <Icon name="arrow-right" size={24} /> Next: {partLabel(next)}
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
              <button className="btn kid-big" onClick={listen}>
                <Icon name="volume-2" size={24} /> Listen
              </button>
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

/** What the child plays: the parts this song has, in the order they are learnt. */
export function PartChoice({ song, value, onChange }: { song?: KidSong; value: KidPart; onChange: (p: KidPart) => void }) {
  const parts = song ? kidParts(song) : KID_PARTS.map((p) => p.part);
  return <KidChoice label="Play" icon="piano" name="What to play" value={value} options={parts.map((p) => [p, partLabel(p)] as const)} onChange={onChange} />;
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

/** A small labelled choice in the song bar (hidden while a song plays, when it can't change). */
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
