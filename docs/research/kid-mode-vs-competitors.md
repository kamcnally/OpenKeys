# Kid mode compared with Simply Piano and similar apps

Research note, 31 December 2026. Covers simplicity, look and feel, features and content, for the
fork's real user: an 8-year-old with a MIDI keyboard on an Android tablet. Kid mode was looked at
in the running app (1280×800, screenshots taken with Playwright) and in the code
(`src/ui/kid/`, `src/core/kid/`, DECISIONS #46–55). The competitors were looked at through
reviews and vendor help pages (sources at the end), not hands-on.

## Summary

Kid mode is already strong where it counts for learning: it listens over MIDI, keeps the music
moving (Flow), plays backing music, teaches chords in steps, starts reading with a coloured staff,
and has no ads, accounts or links out. On reading and chords it is arguably ahead of Simply Piano
at this level.

The gaps are mostly not "missing engine features". They are about how the app is **wrapped**:

1. **The child sees the grown-up's settings.** The song screen shows 13 chips on three rows
   (part, mode, speed, music, view) before Play. Simply Piano's child sees one big button.
2. **The app never says what to do next.** There's a flat grid of 18 songs and no path, no
   "continue", no lesson before a song. Simply Piano and Yousician are built around one next step.
3. **It doesn't teach anything outside the songs.** There are no new notes, finger numbers,
   rhythm or note games. That is also the main thing teachers criticise Simply Piano for, so here
   we can do better than it, not just catch up.
4. **There is little content.** 18 kid songs, against more than 5,000 in Simply Piano. We can't
   match licensed pop or Disney, but public-domain songs are cheap to add here: one ABC string
   plus one chord-chart line each.
5. **Rewards are thin.** There are stars, three cheer lines and a bell, with no sense of
   progress over days. The design system rules out most of what Simply Piano does here
   (illustration, bounce, entrance animation), so this needs a decision (see "Decision needed").

Most of the value is in items 1 to 4, and none of them needs new dependencies or a change to the
design system.

## What kid mode has today

| Area | Kid mode now |
|---|---|
| Input | MIDI (Android bridge) or microphone; a press counts near the button edge |
| Play modes | Flow (music keeps a pulse and stops at a missed note) and Wait; 60, 80 or 100 % speed; Listen first |
| Notes | Falling bars, or a treble and bass staff on pink paper; one colour and a letter per note name on keys, bars and tiles |
| Parts | Tune, then 1-note chords, chords, tune + 1 note, tune + chords; "Meet the chords" warm-up |
| Backing | Oom-pah backing from a chord chart per song (CC0) |
| Rewards | Up to 3 stars per song and part; next step offered at 2 stars; bell on right notes, arpeggio at the end |
| Content | 18 songs in three groups (Very easy, A bit harder, Classical) plus "My songs" imported by a parent |
| Safety | Hold the corner for 2 s to leave; opens in kid mode; no ads, analytics, accounts or outside requests |

## What the competitors do for children

| | Simply Piano | Yousician | Hoffman Academy | Skoove / flowkey |
|---|---|---|---|---|
| Ages (reviewers) | 4–10, customised kids' start | general, gamified | 5–12, built for children | 7+/9+ and 11+, adult in tone |
| Structure | Courses: Piano Basics → Essentials → Soloist or Chords tracks; lessons of 8–12 short exercises ending in a play-along | Missions grouped into paths and levels; a skill test lets you skip ahead | Video lessons from one teacher, with games | Lessons or song-first; Wait mode, loops, slow motion |
| First lesson | Middle C, D, E and finger numbers; F and G next; a song in lesson 3 | Level 0 basics | Rhythm, ear training and reading from day one | — |
| Kids' presentation | Children's songs, more video, hand icons instead of finger numbers | Score out of 3 stars, weekly challenge | Gentle voice, steady pacing | Clean, older look |
| Habit | Daily streak (1 min counts), streak goals, 2 streak freezes, calendar | Daily goal in minutes or stars, weekly report | — | — |
| Extras | Mini-games ("Workouts": Note Ninja, Music Match) | Workouts for high scores | Theory and ear games | Pianist video |
| Content | 5,000+ songs, licensed pop and Disney | Large | Teaching pieces | 800+ (Skoove) |
| Parent | Up to 5 profiles, hide songs, no ads | 4 profiles | Free core | Family plans |
| Price | about $170–210 a year | freemium | free / $24 a month | about $150 a year |

What reviewers agree on:

- **Simply Piano wins the first month and loses by month six.** Children follow prompts and
  rewards without learning to read, count rhythm or play without the app (one piano teacher's
  rating was 6/10 because of this). Hoffman Academy scores highest with teachers because it
  teaches reading, rhythm and ear together.
- **For young children the biggest risk is quitting, not poor technique**, which is why the
  game-like loop works.
- **No app catches posture, hand shape or tension.** Ours won't either.

## Gaps and fixes

Ranked by value for the child divided by effort. S = a day or less, M = a few days.

### 1. Take the grown-up controls off the child's screen (S, high value)

**Gap.** Before Play, the child sees "Play: Tune / 1-note chords / Chords / Tune + 1 note /
Tune + chords", "Mode: Flow / Wait", "Speed: 60 / 80 / 100 %", "Music: On / Off" and the view
switch. The song picker repeats the part chips. Most of these words mean nothing to an 8-year-old.

**Fix.** The child's song screen shows only the title, a big Play and Listen. Part, mode, speed
and music move into a grown-up panel behind the existing gear, the same hold-to-open pattern as
leaving kid mode. The part goes forward on its own: the end screen already offers the next step at
2 stars, so "Next" just plays it. Keep the falling notes / staff switch for the child if they enjoy
it; otherwise move it too. This removes the biggest difference in simplicity, with no new
features.

### 2. One "next" step instead of a grid (S–M, high value)

**Gap.** There's no path and no "continue". The child has to choose among 18 tiles and five parts.

**Fix.** Put a big "Next" tile at the top of the picker: the first song and part in a fixed
order with fewer than 2 stars. The order is the existing groups, with each song's chord steps
placed after it (or chords as a later pass). Stars per part are already stored
(`starsKey`), so this is a pure function over existing data. The grid stays below for free
choice. Nothing is locked: Yousician's "skip with a test" shows that locking isn't needed, and
locking annoys children who want a favourite.

### 3. Teach a skill before a song: "Meet the notes" and finger numbers (S–M, high value)

**Gap.** Simply Piano's first lessons bring in C, D and E, then F and G, with finger numbers,
before the first song. Kid mode goes straight into songs.

**Fix.**
- **"Meet the notes"**: before a song with notes the child hasn't played yet, hold each new note
  for two slow bars in Wait mode, the same shape as the existing "Meet the chords"
  (`warmUpSong` in `src/core/kid/chords.ts`). New notes come from a song's notes minus those in
  songs already starred.
- **Finger numbers**: the ABC melodies already carry fingerings (`!1!`, `!5!` in
  `src/core/content/songs.ts`). Show the number small on the falling bar and above the staff note.
  Simply Piano's kids' version uses a hand icon instead; a small number in Inter suits the design
  system.

### 4. Fade the letters and colours as the child improves: a path to reading (S, high value, ahead of Simply)

**Gap.** Colour and letter on every note make it easy to "play by colour" for ever. This is
exactly the month-six failure reviewers describe in Simply Piano.

**Fix.** Add one more part after the last one: "Notes only", the staff with black notes and no
letters or disc colours (the keys keep their colours at first). Offer it once a song has 3 stars.
Later, a grown-up setting turns off key colours too. It's cheap, because the staff already draws
real notation.

### 5. Short games away from the songs (M, medium–high value)

**Gap.** Simply Piano's Workouts (Note Ninja, Music Match) and Hoffman Academy's games train
note-naming and rhythm. Kid mode has no games.

**Fix.** Add two small games to the same shell, each about 60 seconds:
- **Find the key**: one note on the staff (or a letter), and the child presses it. Use real
  notation, colour only as a hint after a miss. It reuses `KidStaff` and the keyboard.
- **Play on the beat**: four bars of backing music with a pulse; press any key on the beat, and a
  dot goes green when the press is close. This teaches the rhythm that Flow and Wait forgive by
  design, which is the gap teachers name most often.

### 6. Show progress over days, without guilt (S–M, medium value)

**Gap.** Nothing marks a day of practice. Simply Piano uses streaks, with a 1-minute minimum,
streak freezes and a calendar.

**Fix.** On the picker, a row of seven dots for this week, filled for days played (any finished
song counts). Don't add "streak lost" messages or streak freezes: a missed day empties no dot.
For the grown-up, a short summary in Settings: days played, minutes, songs and stars this week.
It stays on the device (IndexedDB `kv`), which keeps the no-accounts promise.

### 7. More songs (S per song, high value; the size of a content task)

**Gap.** 18 kid songs, against thousands. Licensed pop and film songs are out of reach, legally
and by our CC0 rule, and "My songs" import already covers a parent bringing their own.

**Fix.** Get to about 50 public-domain songs, each with an easy ABC melody inside C3–B5 and a
one-line chord chart:
- **Free now**: `amazing` and `greensleeves` are already built in but not in kid mode. They only
  need a chart.
- **Nursery and UK**: Hickory Dickory Dock, Pop Goes the Weasel, The Grand Old Duke of York,
  Oranges and Lemons, Polly Put the Kettle On, Lavender's Blue, Humpty Dumpty, Hey Diddle Diddle,
  Rain Rain Go Away, Five Little Ducks, Bingo, The Wheels on the Bus, If You're Happy and You Know
  It, Lightly Row, Skip to My Lou.
- **Seasonal**: Happy Birthday (the tune is public domain), We Wish You a Merry Christmas,
  Away in a Manger, Silent Night, Deck the Halls, Good King Wenceslas.
- **Classical themes children know**: Morning Mood (Grieg), In the Hall of the Mountain King,
  Eine kleine Nachtmusik, the Surprise Symphony theme, the William Tell finale, Spring (Vivaldi),
  the Toreador song.

Avoid songs with minstrel-show origins (for example "Camptown Races" and "Oh! Susanna"), even
though they are public domain. Each song needs the ABC melody with fingerings, a chart line, a
check that it fits the range (the existing validator flags this), and a play-through. Group the
picker by theme ("Animals", "Christmas", "Famous tunes") once it passes about 30 songs, so the
grid stays easy to scan.

### 8. First run: a sound check and "meet your hands" (S, medium value)

**Gap.** Simply Piano starts with a set-up that checks the piano is heard and teaches the finger
numbers.

**Fix.** On the first open of kid mode, show three screens: "Press middle C" (this checks MIDI and
shows where C is), "Your fingers are 1 to 5" (press 1–5 up from C), then the first "Next" song.
After that, never again.

### 9. Lower priority

- **Spoken guidance and video**: Simply Piano uses short videos. For an 8-year-old who reads,
  text is enough. The Web Speech API isn't reliable in an Android WebView, so a voice would mean
  recorded clips, an asset pipeline we don't need yet.
- **Several profiles**: only if a sibling joins. Stars are kept per device for now.
- **Loop the hard bars**: the end screen could offer "Play bars 5–6 again" from where notes were
  missed (as flowkey loops). Useful, but after 1 to 6.

## Look and feel

Kid mode looks calm and typographic: flat white, soft-cloud tiles, ink pills, Bebas heading, and
the note colours carry the warmth (the picker's coloured note dots work well). Simply Piano is
louder: illustration, animated celebrations, combo counters.

Inside the current rules we can still:
- **Make the picker less of a list**: a big "Next" tile (gap 2) with its note dots large, then
  smaller tiles.
- **Make the end screen a moment**: stars that fill one by one in the 200 ms base timing (a
  colour fade, which the system allows), the Bebas display line for 3 stars (a "hero moment"), and
  one clear next action.
- **Show a "notes in a row" count** in small type during play, which resets quietly.
- **Use bigger type for the child**: the song screen's 16 px chips go away with gap 1, leaving the
  title, Play and the keyboard.

### Decision needed

The design system says "no illustrations", "no bounces, no entrance animations" and "the tap
collapse is the only flourish". Matching Simply Piano's feel (a character, celebratory motion)
would need a second kid-mode exception, like the colour exception in #46. Choices:

- **A. Stay inside the rules** and use only the items above. This is my recommendation: the
  biggest gaps are simplicity and guidance, not decoration.
- **B. A narrow exception**: allow one celebratory motion at the end of a song (for example
  stars dropping in), and nothing during play.
- **C. A wider exception**: illustration or a mascot. This means new assets, and it moves away
  from the system the rest of the app follows.

## Suggested order

Done so far: gap 1 as DECISIONS #57 (kids only and the grown-ups panel), gaps 2 and 3 as #58 (the
path, meet steps and Listen first), and the letters fading as #59 (notes-only steps late in the path).

1. **Week 1, simplicity and guidance**: gap 1 (grown-up panel), gap 2 ("Next" tile), gap 8
   (first run), and charts for `amazing` and `greensleeves`.
2. **Week 2, teaching**: gap 3 ("Meet the notes" and finger numbers), gap 4 ("Notes only"),
   and the end-screen polish within the rules.
3. **Week 3, habit and play**: gap 6 (week dots and parent summary) and gap 5 (two games).
4. **Ongoing**: about 5 new songs a week toward 50, grouped by theme.

What not to copy: paywalls and upsells, streak guilt, leaderboards with strangers, recordings
with lyrics during practice (one parent complaint about Simply Piano), and lessons that lock
songs a child wants to play.

## Sources

- [Pract.is: Best piano apps for kids 2026](https://pract.is/blog/best-piano-apps-kids-parents-guide-2026) (published by a competing app)
- [The Music Is the Key: honest ranking from a piano teacher](https://themusicisthekey.com/best-online-piano-lessons-for-kids/)
- [The Music Is the Key: Simply Piano review for kids](https://themusicisthekey.com/simply-piano-review/)
- [Simply Piano help: daily streaks](https://piano-help.hellosimply.com/en/articles/18698511-how-do-daily-streaks-work-in-simply-piano)
- [Pianoers: Simply Piano review 2026](https://pianoers.com/simply-piano-review-the-honest-truth-about-learning-piano-with-an-app/)
- [Learnopoly: Simply Piano review](https://learnopoly.com/simply-piano-review/)
- [Preply: best piano apps for kids](https://preply.com/en/blog/best-piano-learning-apps-kids/)
- [ArtMaster: best piano app for kids](https://www.artmaster.com/articles/best-piano-app-for-kids)
- [Yousician help: how the piano syllabus works](https://yousician.zendesk.com/hc/en-us/articles/204697992-How-the-piano-syllabus-works)
- [Piano Dreamers: Yousician piano review](https://www.pianodreamers.com/yousician-piano-review/)
- [Homeschool of 1: online piano lessons for kids](https://www.homeschoolof1.com/piano-lessons/)
