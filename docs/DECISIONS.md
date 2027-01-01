# Design decisions

Where the brief was ambiguous, OpenKeys picks the option that gives the learner the **most accurate and least
frustrating feedback**. This file records those choices and why.

## Platform and audio

1. **Piano samples come from npm, copied at build time.** The Salamander Grand Piano MP3s are taken from the
   `@audio-samples/piano-mp3-velocity{4,8,12,16}` packages by `scripts/copy-samples.mjs` into `public/samples`.
   The repository stays small, the site self-hosts them, and no CDN is needed at runtime. Four of the sixteen
   velocity layers (soft → very loud), every minor third, A0–C8 (~22 MB).
2. **Samples are precached.** The service worker precaches the app shell, songs, code and the piano samples
   (~22 MB), so an installed app (the Android app in `android/` especially) plays offline from its first launch,
   even if nobody played a note while it was online. Until December 2026 samples were cached on first use to
   spare a 22 MB first visit, but then a tablet taken offline before a session with sound had no piano. Only the
   Basic Pitch model (free-play transcription) is still cached on first use. The medium layer loads first; a light
   synth plays until it is ready.
3. **One clock.** Everything is timestamped on `AudioContext.currentTime`. MIDI and DOM events
   (`performance.now()` clock) are mapped with `AudioContext.getOutputTimestamp()`, median-filtered and re-sampled
   every second. Because `getOutputTimestamp().contextTime` is the time of the sample *currently being heard*, a
   key pressed in time with what the learner hears lands exactly on the scheduled time: output latency is
   compensated automatically for MIDI and computer keys. MIDI's default judging offset is therefore 0.
4. **Microphone latency default.** Before calibration, mic events are corrected by output latency + 12 ms
   (sound travels out, then back in). The tap-along calibration replaces this with a measured median.
5. **No `SharedArrayBuffer`.** Analysis frames leave the worklet as transferable `Float32Array`s via `postMessage`
   (batched every ~2 hops) so the app works on static hosts that can't send cross-origin-isolation headers.
6. **Own lookahead scheduler.** Practice needs loops with a tempo change at every wrap (loop-drill ramp),
   count-ins, hand muting and a log of everything the app made audible (for mic leak control), so playback uses a
   small lookahead scheduler driven by Tone.js's worker-based ticker rather than `Tone.Transport`.

## Scores

7. **Ties are merged** into one held note at import; the `tiedFromPrevious` flag remains in the type for formats
   that can't be merged. **Grace notes** are placed just *before* the beat (1/8 beat each) and judged leniently.
8. **Repeat unrolling**: voltas follow the pass number; after a D.C./D.S. jump repeats are not taken and the
   *last* ending is played; "To Coda" and "Fine" only act after the jump (the common engraving convention).
9. **One sheet renderer for every format.** Non-MusicXML scores (MIDI, ABC, JSON, generated drills) are converted
   to MusicXML for OpenSheetMusicDisplay with display-only quantisation (16th/triplet grid). Imported MusicXML is
   rendered as written, repeats included; performance-order events are mapped to cursor visits of each written
   measure (n-th occurrence → n-th visit, falling back to the last visit).
10. **Hands**: two MIDI tracks → by average pitch; one track → split at a user-adjustable point (default middle C),
    smoothed by hand continuity (a melody dipping to B3 stays in the right hand) and wide chords split at the
    largest gap. A single ABC voice in bass clef is the left hand; a treble melody above E3 is the right hand.
11. **Out-of-range notes warn, never fail**: the import summary offers "move the piece by octaves" (when the span
    fits) or "fold the out-of-range notes".

## Judging

12. **Wait mode is first-try graded.** A note struck with no wrong note before it at that event is *perfect*;
    otherwise it is *wrong* (recording the first wrong pitch, for coaching). Wrong notes never advance. A chord is
    complete when all notes were struck within the chord window (default 120 ms) **or are still held**, so
    beginners can find chord notes one at a time.
13. **Play-along judging is two-pass.** Live feedback uses greedy nearest-in-time matching; the final verdicts
    re-solve the whole take with a per-pitch dynamic-programming alignment (optimal, each expected note matched once),
    then pair leftovers as *wrong pitch* (nearest in time). Extra notes count half a note against accuracy, so a
    stray touch doesn't dominate the score.
14. **Timing windows** (Relaxed/Standard/Strict as specified) widen in proportion at practice tempos below 100 %
    but never narrow above it; +20 ms in mic mode; extra tolerance for grace notes and arpeggiated chords. The
    match window is twice the OK window: inside it a right pitch is *early/late*, outside it *missed*.
15. **Notes the learner never reached are not judged** when a take is stopped early.
16. **Dynamics are relative.** Each note's played level relative to the learner's own median is compared with the
    written level relative to the piece's median, with the learner's spread rescaled to the written spread. A piece
    with a single marking throughout (e.g. only *mf*) isn't judged for dynamics, and neither is the computer
    keyboard (no touch sensitivity) nor a take whose notes all arrive within two steps of one MIDI velocity (an
    older keyboard without touch response, or one set to fixed velocity). Hairpins must actually rise or fall.
17. **Stars**: 3 = notes ≥ 95 % and timing ≥ 75 %; 2 = notes ≥ 85 %; 1 = notes ≥ 60 %. A lesson is done at 2 stars.
18. **Follow-me** uses a small HMM-like search over score positions (stay / advance / skip 1–2 / jump back),
    checking a restart *first* (three matching notes in the last measures are stronger evidence than one skipped
    note) and judging timing against an exponentially smoothed local tempo with relaxed windows, so rubato is fine.
19. **Loop-drill tempo ramp**: start at 60 % (or lower if the target is lower), +5 % after a clean pass (≥ 95 %, no
    misses), −5 % after two failed passes, stop at the target. The pass is evaluated ~0.2 s before the wrap (the
    scheduler must know the next tempo ahead of time), so a note in the last 0.2 s of a pass can't change the ramp.

## Microphone

20. **Honesty first.** Every mic verdict carries a confidence; below the threshold the verdict is "?" and never
    counts against the learner. A key nobody expected needs clearly more evidence than an expected one. The judge
    prefers missing a mistake to marking a correct note wrong.
21. **No attack detector decides what is a note.** Until December 2026 one did: it looked for a jump in the whole
    spectrum and only then asked which key it was. That lost most notes slid in under ringing ones. On overlapping
    lines, 652 of 676 missed notes were never seen as an attack, while of the attacks seen about 97 % were judged
    right, and lowering its thresholds let in noise. Now every key is asked on its own, about 45 times a second,
    whether it was just struck.
22. **Noise floor** uses minimum statistics over ~6 s, so it doesn't creep up while music plays continuously; the
    calibrated floor caps it. Everything below it is hidden from the detector, so a hum or a fan is silence.
23. **A small neural network hears the keys** (`mic/keymodel.ts`). For each key it looks at the bins where that
    key's partials, and those of its rivals an octave or a twelfth away, would be, now and up to a quarter second
    back. All 88 keys share the same weights, which keeps it small enough to load with the app and to run in plain
    TypeScript on the main thread. It gives two answers: struck 80 ms ago, and struck 160 ms ago, which is slower but surer.
    It is trained by `tools/mic-model` on rendered playing only (Salamander samples and synthetic tones, in random
    rooms at random distances, with voices, knocks and typing), so anyone can reproduce it and no recording of a
    person is involved. Audio still never leaves the device.
24. **One detector for free play and practice; the rules around the model decide what counts** (`mic/piano.ts`). A
    key the score expects needs little evidence, any other key a lot, and in practice only the second answer can
    call a key wrong. A key an octave or a twelfth from one just struck shares its partials and must be surer still.
    When the key below an expected one is the clearer of the two, the lower key was played. Voices are what the
    model most easily mistakes for keys, so until somebody is clearly playing, an unexpected note where voices lie
    must convince at both looks and hold its pitch, as a string does.
    **Lost sound**: a browser that can't keep up fills the microphone with 10 ms of exact silence, and later skips
    as much sound to catch up. To the model, a ringing note then looks struck again. So a strike must make at least
    two of the key's partials louder: by 2 dB, or by 6 dB for 3 s after a silence was found (`mic/gaps.ts`), because
    the skips that follow leave no trace. A key the score expects is only held to this after a silence.
25. **The app's own sound**: in mic mode the app's accompaniment is muted by default (Listen mode still plays).
    If the learner enables speaker playback, a pitch the app is sounding only counts when the score expects it from
    the learner. Metronome clicks don't sound like keys to the model, so notes on the click count (good players land
    exactly on it). One exception: near a click, a lone key from G#5 up that nobody expected is ignored, as the blip
    is a short high tone.
26. **The sound check** (three quiet seconds, then middle C five times) measures noise, tuning, transpose and
    playing level in one go. It uses attacks followed by a quarter second of steady pitch, so talking can't end up
    in the calibration. Without it the detector learns the tuning and the usual playing level from the first clear notes,
    but only up to about a third of a semitone off; beyond that the sound check is needed. What was learned is
    dropped when a calibration arrives (it would count twice) and when several clear notes in a row are far
    quieter (the keyboard was turned down). Calibrations from before the sound check keep their octave shift; their
    tuning is not used, because it could have been measured on noise, and the learner is offered the check.
27. **Basic Pitch is offline only** (free play "transcribe", lazy-loaded). Real-time judging never uses it.
    **Microphones of any sample rate are resampled to 48 kHz** first (`mic/resample.ts`), so the model always sees the
    same picture; before, the analysis windows were wrong for Bluetooth headsets at 16 or 24 kHz.

## Inputs and UI

28. **Only the selected input is judged.** Other running inputs are still recorded, which is what makes "MIDI as
    ground truth for the mic" recording possible.
29. **Computer keys play notes only when the virtual input is selected** (clicking the on-screen piano always
    works). In that mode letter shortcuts (L, H) need **Shift** because A–' are piano keys; Space, arrows and +/−
    never clash.
30. **Rhythm drills accept any key** and judge only timing.
31. **Note names fade** with per-bar mastery in *auto* mode (fully hidden at 70 % piece mastery). Mastery is an
    exponential moving average per bar, scaled by tempo (practising at 50 % counts less).
32. **Adaptive sight-reading**: the level goes up after ≥ 90 % notes and ≥ 60 % timing, down below 60 %.
33. **Difficulty (1–10)** is a weighted sum of notes per second, range (of one hand; the distance between the
    hands is not a difficulty), largest leap, chord density, accidentals,
    rhythmic variety, two-handedness and hand independence; weights are tuned on the bundled songs.
34. **Accuracy is reported, not promised.** `docs/ACCURACY.md` is generated from real Salamander recordings and a
    simulated laptop-mic chain; real CT-S1 numbers will be added from labelled takes.
35. **The OpenKeys Design System is the visual source of truth** (`docs/design-system/`, rules summarised in
    `CLAUDE.md`). The app keeps its own CSS classes but every value comes from the system's tokens. Two
    extensions the system doesn't cover: a dark theme built by inverting its neutrals (ink canvas, charcoal
    stage, white text), and the left hand drawn in the soft purple accent so it stays distinct from the
    blue "play this" right hand and the green/red verdict colours.
36. **Practice gives the score the height.** With a piece open, the toolbar is one line of button groups
    (mode, hands, tempo + metronome, view) and the top nav slides away. It comes back when the mouse reaches the
    top edge, on a swipe down from the top, from the toolbar's menu button on touch screens, or on keyboard
    focus. Below 1000 px wide the toolbar wraps to two short lines rather than hiding controls off-screen.
37. **Note names on the sheet are hand-coloured pills** (blue right hand, soft purple left hand, as on the
    keyboard and falling notes) in a row under each staff, so they never read as part of the black engraving
    (or its inverted dark version). Chords stack in pitch order, and the engraving reserves room for the row.
38. **Search pages are static HTML next to the app.** The app is a single client-rendered page, so the pages
    that answer searches ("Yousician alternative", "Synthesia in the browser", "learn piano free") are plain
    HTML written by `scripts/build-site.mjs` from `site/pages.mjs` after `vite build`, together with
    `sitemap.xml`. They use the same tokens and fonts, need no JavaScript, and are excluded from the service
    worker's app fallback. Claims about other apps stay general, dated and honest about what OpenKeys lacks.
39. **Notes run into the keys that play them.** The falling notes and the keyboard use the same geometry, edge to
    edge, with nothing between them; input, feedback and title sit below the keys. Notes keep a gap when a key
    repeats, black-key notes are a shade darker, and the lane of a pressed key gets a flat tint (neutral when
    pressed, green or red once judged). No glow, particles or bounce: the design system rules them out, and they
    compete with the one thing to look at. Free play is the same view in reverse: notes rise out of the keys.
40. **A take shows only what matters.** While it runs, the toolbar hides the options that can't be changed, a
    thin line shows how far along the piece is, and the count-in is shown as well as clicked.
41. **Phones show the octaves in use.** When the keyboard range would make white keys narrower than 22 px, the
    practice view shows whole octaves around the piece (or the practised hand if the piece is too wide).
42. **Library difficulty is a range**, from the easiest arrangement to the hardest, and sorting uses the easiest:
    a song is as approachable as its simplest version.
43. **An unplugged MIDI keyboard lets go of everything.** It never sends the note-offs for keys that were down,
    so the MIDI input releases them (and the pedals) itself; held-key state, lit keys and the app piano all clear.
    Wait mode keeps waiting for the keyboard to come back. Timed modes stop the take without saving it, and Start
    carries on from the bar where it stopped. A true pause would need the scheduler and every follower to stop
    their clocks, for a case that is rare and easily recovered from.
44. **MIDI reconnects by itself.** On launch, if MIDI was the chosen input and the browser already allows it,
    MIDI starts without the Connect button; the audio still waits for the first tap, as browsers require. The
    last-used keyboard is picked by name. If it isn't there but exactly one other input is, that one is used:
    USB-MIDI adapters don't always report the same name.
45. **Flow mode stops at a missed note instead of running away.** The music runs at the chosen tempo like Play
    along, but when a note lands unplayed it stops just past it and waits like Wait mode, then flows on from
    there. Each extra pause shifts the rest of the piece; the learner is never left behind. A note up to
    120 ms late costs nothing (normal timing jitter must not stall the music), a right key up to 300 ms early
    counts, and the other hand plays as the music passes its notes, so it pauses too. Timing is not graded
    (a note the music waited for is "late" but still counts as right). The gate follows Pianly's practice
    gate (github.com/KeerCode/Pianly, `src/practice/practiceGate.js`, MIT); the idea was reused, not the code.
46. **Kid mode is its own small shell, with one colour per note name.** For a young child (the fork's first
    user is 5) the app swaps its whole shell for two screens: a song picker with big square tiles, and a song
    screen with falling notes over a big keyboard. Only built-in songs with a left hand are offered; the
    child plays the right hand in Flow mode at 80 % tempo while the app plays the left hand. Each note name
    has its own light colour (`KID_NOTE_COLORS` in `palette.ts`), shared by the keys, the falling notes and
    the song tiles, so a child who cannot read yet matches colours. This is a deliberate exception to
    "colour only signals", scoped to kid mode; green and red still mean right and wrong, and earned stars
    are filled in the yellow note colour. A soft bell sounds on each right note and a short piano arpeggio
    ends the song; any piano key starts a song or plays it again, so the child never needs the mouse. A
    grown-up leaves kid mode by holding the corner button for two seconds; `?kid` in the address opens it.
    The keyboard always shows the same three octaves, C3 to B5 (plus F2 to B2 below, for the left hand's F
    and G chords, #55), whatever the song: a layout that changed
    from song to song confused the child. A Listen button plays the whole song (both hands) at the same
    speed without waiting, so the child can hear the rhythm first. Kid songs come in three groups (Very easy, A bit harder,
    Classical), every melody inside those three octaves. Each song starts with enough lead-in (Flow) or
    count-in bars (Listen) that the first note falls from the top of the screen.
47. **Kid songs have backing music written as chord charts.** Each kid song has a one-line chord chart
    (`src/core/kid/backing.ts`, one entry per bar) that becomes a soft "oom-pah" part under the melody: the
    bass note on the first pulse, the chord in close position below middle C on the others, the fifth in the
    bass on the third pulse of a long chord (4/4: bass, chord, fifth, chord; 3/4: bass, chord, chord; 6/8:
    bass, chord). It replaces the song's one-note left hand in kid mode, so Flow plays it as the music
    passes (and stops with the child) and Listen plays it with the melody. Writing charts, not downloading
    arrangements, keeps every part original (CC0) and simple enough for a 5-year-old's songs.
48. **Kid mode has two note views with a switch.** "Falling notes" (bars fall onto the keys) and "Music
    staff" (real written notes slide from right to left along a treble staff to a play line: a drawn
    clef, note heads at their true places with stems, flags, dots, sharps and ledger lines, each head in
    its note colour, the letter name in small type under the staff), chosen with two chips at the top of the song screen and
    remembered in settings (`kidView`). Both stop and wait with Flow, glide between clock updates (a short
    extrapolation, `makeSmoother` in `src/core/kid/staff.ts`), and show the letter of every note. When
    it is time to play, the falling bars rest on their lit keys, and the staff puts a flat disc in the key's
    colour behind the note (no glow: see #39). The staff starts the child on real notation (AM asked for
    real notes rather than lettered circles) without asking them to read it yet: the colour and letter
    match the key. A note the music waited for shows green, not
    grey, because for a child it was still right. At AM's request the staff is drawn like a
    printed page: black notes on baby-pink paper (`KID_STAFF_BG`), half the height, in the top half of the
    screen (leaving room for a bass staff for the left hand later), and it shows twice as much music
    (7 s) so the notes move half as fast as the falling bars.
49. **Kid mode lets a grown-up pick Wait and the speed.** Flow stays the default: the music keeps a pulse and
    stops at a missed note, so a child hears the song move and is never left behind. Some children (and
    some songs) do better when the music waits at every note, so Wait is one tap away, next to three
    speeds (60, 80 and 100 %; 80 % by default, which Listen uses too). They sit with the music switch
    on a row of their own under the title, are remembered, and are hidden while a song plays (as #40 does
    for the practice toolbar), so a stray tap mid-song changes nothing and the notes get the room.
50. **Songs that need more keys than the keyboard are flagged, not hidden.** The keyboard range in Settings
    (lowest and highest key) is checked against every arrangement in the Library and every kid song (the
    melody only: the app plays the left hand). A song that doesn't fit says which keys it needs, so a
    grown-up can choose another arrangement, change the range, or fold it on import; it still plays.
51. **The screen stays on while a piece is open**, in practice and in kid mode, not only during a take: a
    learner reads the music (or a child looks at the song) before pressing Play, and Wait mode can sit on
    one note for a long time. It uses the Screen Wake Lock API and takes the lock again whenever the page
    is shown, because the browser drops it every time the page is hidden. Where the browser refuses, the
    screen keeps its own timeout.
52. **On touch screens every control is at least 48 px**, a finger's width, in both directions: the small
    control height and the icon buttons take the full control size when the pointer is coarse, so a mouse
    keeps the compact layout. The on-screen piano is the exception, because its keys must line up with the
    real keyboard. An e2e test checks 1280×800 and 800×1280 for small controls and sideways scrolling.
53. **Kid mode can open on every launch.** Kid mode is remembered, so the app reopens in it until a grown-up
    leaves. On a child's own tablet the grown-up also wants it back after leaving to change something, so
    Settings / Practice has "Open in kid mode every time". The kid shell has no links out and the app makes
    no requests to other sites (an e2e test checks both); there are no ads, analytics or accounts anywhere.
54. **Start turns the microphone on.** Browsers only open the microphone after a tap, and Start (or kid mode's
    Play) is one, so in microphone mode it opens the microphone first, asking for permission the first time,
    then starts the take. A child never has to find a separate "Turn on the microphone" button. If it is
    blocked or fails, nothing starts and the input banner says why. The button stays for screens without
    Start, such as free play.
55. **Kid mode teaches chords in steps, from the songs' own chord charts.** After the tune, the child plays
    the chords in the left hand while the app plays the tune: first one note per chord (C, F, G), then all
    three, then tune and chords together, first with one note and then with three. The chords come from the
    chart each song already has for its backing music (#46–48), so there is nothing new to keep in step.
    The chords are root position, as children's chord charts draw them: the chord's own note at the
    bottom, C = C E G, F = F A C, G = G B D, with no 7th (a G7 in a chart is played as G, so Jingle Bells
    needs only C, F and G). A C-position version (F = C F A, G7 = B F G) was tried first and read as more
    complicated than the charts families have. Each chord sits as high as it can below middle C, clear of
    the tune: C from C3, F and G just below it (F2 A2 C3, G2 B2 D3), so the kid keyboard shows F2 to B2
    below its three octaves. The screen names each chord with its keys ("G", "G B D"). One-note chords play
    the chord's own note, the bottom of that shape. Each chord is held for its whole length, so it is written as one note on
    the bass staff the staff view now draws for the left hand. "Meet the chords" holds each of a song's
    chords for two slow bars in Wait mode before the song. Stars are kept per step (the tune keeps its old
    key), the end screen offers the next step at 2 stars or more, and the song list shows the stars and the
    next step for the part chosen. Songs a grown-up imports have no chart: they offer chords and both with
    their own left hand, as written. The microphone can miss notes of a chord, so the chord steps say the
    MIDI keyboard is the one to use with them.
56. **The Android app is OpenKeys in its own WebView, not Chrome.** It began as a Trusted Web Activity, which
    is Chrome showing the site without its address bar. Parental controls count a TWA as Chrome: Family Link's
    time limits and "always allowed" for OpenKeys did nothing, and allowing it meant allowing Chrome. In a
    WebView inside the app, Android and Family Link see one app, OpenKeys. A WebView has no Web MIDI and
    no screen wake lock, so the app reads the keyboard with Android's MIDI API (USB adapters included) and
    passes the bytes to the page, and keeps the screen on when the page asks; `src/core/input/midi/android.ts`
    presents both as the standard browser APIs, so the rest of the app is unchanged and the same build runs
    in a browser. The app also grants the microphone (asking Android first) and opens the file picker for
    imports. It uses only Android's own APIs, no libraries. Not in the app: MIDI output to the keyboard, and
    downloads (backups, recordings): use OpenKeys in Chrome for those. The page still comes from the website,
    so a web deploy updates the app. Its storage is the app's own, not Chrome's: progress from the TWA does
    not carry over, except through a backup file.
57. **Kids only, and a grown-ups panel instead of settings on the child's screens.** Children's apps
    show the child one button and keep the rest behind a parent gate; kid mode was showing 13 chips
    (part, mode, speed, music, view) before Play, words a child of 5 to 8 can't use
    (`docs/research/kid-mode-vs-competitors.md`). Holding the corner button for 2 seconds (unchanged) now
    opens a **Grown-ups** panel inside the kid shell: how songs play (the part, Flow or Wait, speed,
    backing music, falling notes or staff; these replace the song screen's chips from #48, #49 and #55),
    progress (days played this week and in the last 4 weeks, stars, reset), and the Settings screen's own
    input, sound check and keyboard range. **Kids only** (in the panel and in Settings › Practice) makes the
    app kid mode and nothing else: it opens there, and no switch elsewhere can leave it; the panel's
    "Leave kid mode" appears only when kids only is off. The child's screens keep only what a child acts
    on: songs, Play, Listen, Stop and Back. Days played are local dates in `kidDays`, the last 60, written
    when a take finishes. A 2-second hold is a light gate; it was kept on purpose.
58. **Kid mode follows a path: one Next step, with new things brought in just before they are needed.**
    Children's piano apps are built around "what next", and kid mode only had a grid of songs. A big
    **Next** tile now sits above the songs; the grid stays for free choice, and a song tile plays the
    part the child has reached. The path (`src/core/kid/path.ts`) is a hand-written order of songs and
    parts (`KID_PATH_ORDER`), and `buildPath` puts a short **meet** step before the first song that needs
    something new. The meet steps are: middle C (the two-black-key landmark); new notes, with finger
    numbers (the song's fingering, else C position); new note lengths (Flow with the click, so the
    length is heard and seen; Flow does not grade timing, so this brings the length in rather than
    tests it); the left hand; new chords at each size (one note, then three), the old "Meet the
    chords" warm-up now played as a step with only the new chords plus one known; and the music staff
    after four tunes, which then becomes the note view. The order follows the research behind #57:
    sound before symbol (Hoffman Academy, Kodály, Gordon), so a song not played yet offers **Listen**
    first; the five C-position notes and steady beats first and the staff later (Faber's Primer order;
    a study of 7-11-year-olds found the middle-C start reads faster early on); and songs mixed rather
    than one song's five parts back to back, because interleaving helps long-term learning. A song
    step counts as done at 2 stars, a meet step when finished. The grown-ups panel can choose a fixed
    part instead ("Follow the path" is the default), shows the path with what is done and next, and
    can start the child further on or back ("Start here", `kidPathStart`). Part names are now in the
    child's words: Tune, Left hand: one note, Left hand: chords, Both hands: one note, Both hands.
59. **Late in the path, tunes the child knows come back as "Notes only".** Reviews of Simply Piano
    describe children who stall after months of playing by colour and letter, never reading the
    notes. So, well after the staff (#58), four tunes the child has already played (Mary, Hot Cross
    Buns, Twinkle, Ode to Joy) come back as notes-only steps, after one short **Read the notes** meet
    step. A notes-only step is always the staff and always waits. It draws no letters under the
    staff and no colour disc at the play line, and the key to play does not light up until a wrong
    note (then it stays lit until the right one). That is a faded prompt: help comes back only when
    it is needed. The keys keep their colours and letters, so the child goes from the staff to a note
    name, which is the reading step. The tune is already familiar (sound before symbol), so a
    notes-only step does not ask for Listen first when the tune has been played. Its stars are kept
    apart from the tune's (`<song>:read`).
