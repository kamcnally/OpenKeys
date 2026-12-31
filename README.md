# OpenKeys

**A free, open-source piano teacher that runs entirely in your browser.** OpenKeys plays a piece with a real
grand-piano sound, listens to you play it (through the **microphone** or a **MIDI keyboard**), judges what you
played (notes, timing, held length and dynamics), and teaches with immediate, specific, encouraging feedback.

No account, no server, no tracking: **audio never leaves your device.** It installs as an app and works offline.

**Try it: [openkeys.live](https://openkeys.live)** · a free, open-source alternative to Yousician, Synthesia,
Simply Piano and flowkey for piano ([how it compares](https://openkeys.live/alternatives/)).

![OpenKeys practice screen: sheet music with coloured notes, falling notes and the on-screen keyboard](docs/practice.png)

## This fork: an Android tablet app for a child

This fork (from [PaulJoshi/OpenKeys](https://github.com/PaulJoshi/OpenKeys), MIT) makes OpenKeys work as an
installed Android tablet app for a young child playing a MIDI keyboard through a USB adapter:

- **Kid mode** (from [amitmahulkar/OpenKeys](https://github.com/amitmahulkar/OpenKeys)): big coloured keys,
  picture song picker, backing music, Flow or Wait, three speeds; it can open on every launch. Added here:
  **chords** in the left hand (one note per chord, then three), then tune and chords together, with a
  "Meet the chords" warm-up and stars for each step.
- **MIDI that survives real life**: unplugging mid-song, reconnecting on launch, fixed-velocity keyboards.
- **Tablet use**: 48 px touch targets, the screen stays on, songs flagged when they need more keys than the
  keyboard has, the whole piano precached for offline use.
- **The Android app** in [`android/`](android/README.md): OpenKeys in its own WebView, so parental controls
  such as Family Link see it as its own app, not Chrome. The app reads the MIDI keyboard itself. Building,
  signing and installing it are described there.

> **Values to correct.** This fork is deployed at `https://openkeys-mcnl.vercel.app`, and the Android package
> name is `uk.mcnl.openkeys`. Both are provisional: change them in `android/app/build.gradle` (see
> [android/README.md](android/README.md)) before relying on them.
> The links to openkeys.live in this README and in `index.html` are upstream's site.

## What it does

- **Practice modes**: *Listen*, *Wait* (the music waits for the right notes: the best way to learn), *Flow* (the music keeps going and
  stops at a missed note until you play it), *Play along*
  at 25–150 % tempo, *Follow me* (no fixed tempo: OpenKeys follows you, rubato and restarts included) and
  *Loop drill* (tempo rises 5 % after each clean pass). Hands separately or together; the app can play the other hand.
- **Kid mode**: big keys and falling notes in one colour per note name, a picture song picker, stars and a
  cheer, backing music (bass and chords) that waits with the child, a switch between falling notes and notes sliding along a music staff, and songs started from the piano; grown-up screens are hidden. Open it from the top bar or with `?kid`.
- **Feedback**: notes coloured in place on the sheet music (with ✓ ← → ✕ ○ ? shapes, never colour alone), red
  "ghost" noteheads showing what you actually played, a falling-notes view, results with stars, a bar-by-bar
  heatmap, your **top trouble spots** with a one-click "Practise this" loop, and pattern-level coaching such as
  *"Your left hand is consistently about 80 ms late"* or *"F♯ was played as F four times (check the key signature)"*.
- **Honest microphone judging**: a small neural network, running on your device, hears which keys were just struck:
  single notes, chords and notes that run into each other, from the music stand or across the room. When the
  microphone isn't sure, the verdict is **"?"** and never counts against you. See [docs/ACCURACY.md](docs/ACCURACY.md) for measured numbers.
- **Learning path**: a 7-lesson course (keyboard geography → five-finger position → reading → hands together →
  scales → triads → repertoire), generated drills (scales and arpeggios in any key with standard fingering,
  chord progressions, adaptive sight-reading, rhythm, ear training, a note-reading game), daily goal and streak,
  per-bar mastery, and spaced-repetition review of your trouble spots.
- **Your music**: import **MusicXML / MXL** (e.g. exported from MuseScore), **MIDI**, **ABC** and `.openkeys.json`
  by drag-and-drop. Repeats, voltas and D.C./D.S. are unrolled for judging while the sheet keeps its written layout.
  Write your own exercises in the built-in **ABC script editor**.
- **15 built-in pieces** (public-domain compositions, mostly arranged by the project): Ode to Joy, Für Elise
  and Gymnopédie No. 1 (each the opening, plus the complete piece with fingering), Bach's Prelude in C, Minuet in
  G, Canon in D, Greensleeves and more, each in graded versions.
- **Free play** with a live piano roll; record a take and transcribe it, chords included, with Spotify's
  **Basic Pitch** running locally; save it as a score or download MIDI.

## Quick start

```sh
npm install
npm run dev        # http://localhost:5173 (first copies the piano samples and Basic Pitch model into public/)
npm run build      # static site in dist/ (deployed on Vercel; any static host works)
npm test           # unit + quick accuracy guards (Vitest)
npm run e2e        # Playwright end-to-end tests (fake microphone, MIDI-free paths)
npm run accuracy   # full detector accuracy suite; rewrites docs/ACCURACY.md (needs ffmpeg)
```

Microphone and Web MIDI need a **secure context**: `https://` or `http://localhost`.
Production deploys run on Vercel from `main` (settings in `vercel.json`); pull requests get preview deployments.
To serve from a sub-path instead of the domain root, build with `BASE=/<path>/ npm run build`.

## Browser support

| Browser | Microphone | MIDI keyboard |
| --- | --- | --- |
| Chrome / Edge (desktop, Android) | ✓ | ✓ (reference target) |
| Firefox | ✓ | ✓ after the site-permission prompt |
| Safari (macOS, iOS) | ✓ | ✗ Web MIDI isn't available; OpenKeys says so and offers the microphone |

## Hardware guide

OpenKeys was designed around the **Casio CT-S1** (61 keys, touch-sensitive, built-in speakers) but works with any
keyboard or acoustic piano.

### Microphone (no cable)

1. Put the laptop or tablet on the music stand, or a USB microphone 30–60 cm from the keyboard's speakers.
2. Choose **Settings → Input → Microphone** and allow the microphone. The **sound check** (15 seconds: stay quiet,
   then play middle C five times) sets OpenKeys to your room and keyboard. The **setup wizard** adds timing (play
   along with 8 clicks), range (lowest and highest key) and soft/medium/loud.
3. Turn off your keyboard's **transpose** and **octave shift**, or let the sound check measure them.
4. Keep app playback in **headphones** in mic mode. By default OpenKeys mutes its own accompaniment so the
   microphone only hears you; the metronome click is not mistaken for a note.

**Most accurate without MIDI:** a cable from the keyboard's **headphone/line out** into an audio interface or
line input, then choose the *Line-in* preset. No room noise, no speaker colouring.

### MIDI over USB (exact)

The CT-S1 has a **USB Type-B "to host"** port. A standard USB-A-to-B (or USB-C-to-B) cable is all you need:
it appears as a class-compliant MIDI device with no driver.

1. Connect the cable and switch the keyboard on.
2. **Settings → Input → MIDI keyboard → Connect MIDI keyboard** and allow access.
3. Optional: run the wizard's timing and soft/loud steps to calibrate your velocity curve.
4. Optional: *send demos to the keyboard* plays OpenKeys' accompaniment through the CT-S1's own speakers (turn the
   app volume down, or set the keyboard's *Local Control* off, to avoid doubled notes).

With MIDI, notes, timing, velocity and the sustain pedal are exact. Bluetooth MIDI works if your operating
system exposes it as a normal MIDI port (e.g. a paired BLE-MIDI adapter).

### Building a test set from your own keyboard

Open the dev panel (`?debug`), connect the USB cable **and** enable the microphone, then press **Record
labelled take**: the MIDI stream becomes ground truth for the microphone recording. **Evaluate** scores the
detector on it; **Download** saves a WAV + JSON fixture.

## How it works (in one paragraph)

Every input (microphone, MIDI, computer keys) becomes the same stream of `NoteEvent`s on one clock, the
AudioContext's. The microphone is analysed in an **AudioWorklet** (a multi-resolution log-frequency spectrum); a
small neural network trained by this project ([tools/mic-model](tools/mic-model)) then hears which keys were struck. A follower per practice mode turns events into verdicts;
play-along takes are re-solved as an assignment problem at the end so live guesses never distort the result.
Scores are always in beats; tempo maps convert to seconds. Everything in `src/core` is plain TypeScript with no
DOM, unit-tested with synthetic event streams and rendered audio. Design decisions are in
[docs/DECISIONS.md](docs/DECISIONS.md).

```
src/core/      score import, playback, input (mic, MIDI, virtual), calibration, follow, judge, progress, learn
src/worklets/  the real-time analysis AudioWorklet
src/ui/        React screens, sheet (OpenSheetMusicDisplay) and falling-notes views, dev panel
tests/         Vitest unit, follower and accuracy tests;   e2e/  Playwright
```

## Status and known limitations

- All eight milestones of the plan are implemented. The core is covered by unit tests (importers, tempo maths,
  repeat unrolling, matcher, followers, scoring, calibration, drills, progress) and Playwright tests (fake
  microphone, mocked Web MIDI, wait/play-along grading, lessons 1–3, offline reload).
- **Microphone accuracy is measured on real piano recordings played through simulated rooms and microphones, not yet
  on labelled recordings of a real keyboard in a real room.** See [docs/ACCURACY.md](docs/ACCURACY.md); real-instrument numbers will be added from
  labelled takes (dev panel → Takes).
- Automated browser tests run in Chromium. Firefox (mic + MIDI) and Safari (mic only) need a manual smoke test
  per release.
- Follow-me mode tracks one position at a time; very free interpretations or skipping whole sections can confuse it
  (press Stop and start again from the bar you want).

## Licence and credits

OpenKeys is released under the [MIT licence](LICENSE). The piano is the **Salamander Grand Piano** by Alexander
Holm (CC-BY 3.0). Full credits for samples and libraries: [CREDITS.md](CREDITS.md).
Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
