import { useEffect, useState } from 'react';
import { kvGet, kvSet } from '../../core/progress/db';
import { daysPlayedIn, KID_DAYS_KEY } from '../../core/kid/days';
import { useApp } from '../store';
import { practice } from '../practice/controller';
import { Icon } from '../components/Icon';
import { InputSettings } from '../screens/settings/InputSettings';
import { Section } from '../screens/Settings';
import { KidChoice, KID_TEMPOS } from './KidPlay';
import { KID_PARTS } from '../../core/kid/chords';
import { KID_PATH, stepLabel } from '../../core/kid/songs';
import { nextStepIndex, stepDone } from '../../core/kid/path';
import { KID_STARS_KEY } from './colors';

/**
 * The grown-ups panel, opened by holding kid mode's corner button: everything a child shouldn't
 * have to see (input, how songs play, progress), so the child's own screens stay simple. With kids
 * only on there is no way out of kid mode from here; otherwise "Leave kid mode" is the last item.
 */
export function KidGrownUps({ onClose }: { onClose: () => void }) {
  const s = useApp((x) => x.settings);
  const update = useApp((x) => x.updateSettings);
  return (
    <div className="kid-grown-ups" role="dialog" aria-label="Grown-ups">
      <div className="page col" style={{ gap: 20 }}>
        <div className="row kid-grown-ups-head">
          <button className="icon-btn soft kid-back" onClick={onClose} aria-label="Back to kid mode" title="Back to kid mode">
            <Icon name="arrow-left" size={24} />
          </button>
          <h1 style={{ margin: 0 }}>Grown-ups</h1>
        </div>

        <Section title="How songs play">
          <KidChoice
            label="Play"
            icon="piano"
            name="What to play"
            value={s.kidPath ? 'path' : s.kidPart}
            options={[['path', 'Follow the path'] as const, ...KID_PARTS.map((p) => [p.part, p.label] as const)]}
            onChange={(v) => (v === 'path' ? update({ kidPath: true }) : update({ kidPath: false, kidPart: v }))}
          />
          <p className="small muted" style={{ margin: 0 }}>Follow the path: a Next step on the song list, and each song plays the part the child has reached.</p>
          <KidChoice
            label="Mode"
            name="When a note is missed"
            value={s.kidPractice}
            options={[
              ['flow', 'Flow'],
              ['wait', 'Wait'],
            ]}
            onChange={(v) => update({ kidPractice: v })}
          />
          <p className="small muted" style={{ margin: 0 }}>Flow keeps the music moving and stops at a missed note. Wait stops at every note until it is played.</p>
          <KidChoice label="Speed" icon="timer" name="Speed" value={s.kidTempo} options={KID_TEMPOS.map((t) => [t, `${Math.round(t * 100)} %`] as const)} onChange={(v) => update({ kidTempo: v })} />
          <KidChoice
            label="Music"
            icon="music"
            name="Background music"
            value={s.kidMusic}
            options={[
              [true, 'On'],
              [false, 'Off'],
            ]}
            onChange={(v) => update({ kidMusic: v })}
          />
          <KidChoice
            label="Notes"
            name="How the notes move"
            value={s.kidView}
            options={[
              ['falling', 'Falling notes'],
              ['staff', 'Music staff'],
            ]}
            onChange={(v) => update({ kidView: v })}
          />
        </Section>

        <Progress />

        {/* Input, sound check and keyboard range: the Settings screen's own cards. */}
        <InputSettings />

        <Section title="Kid mode">
          <label className="check">
            <input type="checkbox" checked={s.kidOnly} onChange={(e) => update({ kidOnly: e.target.checked, kidMode: true })} /> Kids only: the rest of the app can't be opened
          </label>
          {s.kidOnly ? (
            <p className="small muted" style={{ margin: 0 }}>Turn kids only off to leave kid mode.</p>
          ) : (
            <div className="row">
              <button
                className="btn"
                onClick={() => {
                  practice.stop(false);
                  update({ kidMode: false });
                }}
              >
                Leave kid mode
              </button>
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}

/** Days played and stars, and a way to start again. */
function Progress() {
  const start = useApp((x) => x.settings.kidPathStart);
  const update = useApp((x) => x.updateSettings);
  const [days, setDays] = useState<string[]>([]);
  const [stars, setStars] = useState<Record<string, number>>({});
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    void kvGet<string[]>(KID_DAYS_KEY).then((d) => setDays(d ?? [])).catch(() => undefined);
    void kvGet<Record<string, number>>(KID_STARS_KEY).then((b) => setStars(b ?? {})).catch(() => undefined);
  }, []);
  const total = Object.values(stars).reduce((a, b) => a + b, 0);
  const full = Object.values(stars).filter((n) => n >= 3).length;
  const reset = async () => {
    await kvSet(KID_STARS_KEY, {});
    await kvSet(KID_DAYS_KEY, []);
    setStars({});
    setDays([]);
    setConfirm(false);
    update({ kidPathStart: 0 });
  };
  return (
    <Section title="Progress">
      <p style={{ margin: 0 }}>
        Days played: {daysPlayedIn(days, 7)} this week · {daysPlayedIn(days, 28)} in the last 4 weeks
      </p>
      <p style={{ margin: 0 }}>
        Stars: {total} · songs and parts with 3 stars: {full}
      </p>
      <PathList stars={stars} start={start} onStart={(i) => update({ kidPathStart: i })} />
      <div className="row">
        {confirm ? (
          <>
            <span className="small">This clears every star and day played.</span>
            <button className="btn" onClick={() => void reset()}>
              Reset
            </button>
            <button className="btn" onClick={() => setConfirm(false)}>
              Keep progress
            </button>
          </>
        ) : (
          <button className="btn" onClick={() => setConfirm(true)}>
            <Icon name="rotate-ccw" size={18} /> Reset progress
          </button>
        )}
      </div>
    </Section>
  );
}

/** The path's steps with what is done and what is next; "Start here" moves the child on (or back). */
function PathList({ stars, start, onStart }: { stars: Record<string, number>; start: number; onStart: (i: number) => void }) {
  const next = nextStepIndex(KID_PATH, stars, start);
  const done = KID_PATH.filter((step, i) => i < start || stepDone(step, stars)).length;
  return (
    <details className="kid-path-list">
      <summary>
        Path: {done} of {KID_PATH.length} steps done
      </summary>
      <ol>
        {KID_PATH.map((step, i) => {
          const label = stepLabel(step);
          const status = i === next ? 'Next' : i < start || stepDone(step, stars) ? 'Done' : '';
          return (
            <li key={step.id} className="row">
              <span className="kid-path-step">{label}</span>
              {status && <span className="small muted">{status}</span>}
              {i !== next && (
                <button className="btn small" onClick={() => onStart(i)}>
                  Start here
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}
