# Learn to Read foundations

The curriculum, lexicon, lessons, books, adventures and audio for Learn to Read
are original authoring sources, versioned in Git under `reading/` (`READING_SRC`
overrides the location). What is built from them stays out of Git and lives in R2:
`reading-data.js`, the narration clips (`audio/reading/`), the WebP book art and the
full lexicon (`media/reading/`). This page describes their schema and the rules
`node scripts/reading.mjs check` enforces. A tiny invented fixture in
`scripts/fixtures/reading/` exercises every rule in `npm test`.

## Reference and scope

The sequence follows systematic synthetic phonics as described by
[UFLI Foundations](https://ufli.education.ufl.edu/foundations/) and the
[IES practice guide](https://ies.ed.gov/ncee/wwc/PracticeGuide/21). It is an
original sequence and word list: no teaching materials are copied. The stages, in
reference order, are `ReadingEngine.STAGES`:

| Stage | Covers |
|---|---|
| `first-sounds` | A few high-utility continuous sounds and one short vowel, enough to blend and read short connected text at once |
| `short-vowels` | The remaining short vowels and single consonants, cumulatively, with connected text in every lesson |
| `digraphs` | Two-letter graphemes for one sound (`sh`, `ch`, `th`, `ck`, `ng`) |
| `clusters` | Adjacent consonants, each sound still heard (`st`, `bl`, `mp`) |
| `silent-e` | Split digraphs (`a_e`, `i_e`, `o_e`, `u_e`, `e_e`) |
| `vowel-teams` | Vowel digraphs and trigraphs (`ai`, `ay`, `ee`, `ea`, `oa`, `igh`) |
| `r-controlled` | `ar`, `or`, `er`, `ir`, `ur` and related spellings |
| `complex-vowels` | Diphthongs and other vowels (`oi`, `oy`, `ow`, `ou`, `aw`, `au`, `oo`) |
| `morphology` | Inflections and affixes (`-s`, `-es`, `-ed`, `-ing`, prefixes, suffixes) |
| `multisyllabic` | Syllable types and longer words |

`review` lessons consolidate earlier patterns anywhere. Phonemic awareness,
blending, segmentation, spelling, tricky words, vocabulary, fluency and
comprehension run through every lesson rather than as late standalone stages.
Rich listening vocabulary (narrated text, labelled `narrated` or `assisted`) stays
separate from independently read, decodable text.

`node scripts/reading.mjs sequence` prints the mapping table for the private
curriculum: each lesson's stage, every pattern as grapheme → phoneme (IPA) with
the grapheme's letter names, tricky words, its `ref` and any `deviation`. Keep that
output with the private sources when reviewing the sequence.

## Phonemes, graphemes and letter names

- A **phoneme** is a sound, written in lower-case ARPAbet without stress, with `ax`
  for the unstressed schwa (`ReadingEngine.PHONEMES` lists the US English inventory
  with IPA).
- A **grapheme** is the spelling of one phoneme: `s`, `sh`, `igh`, the split digraph
  `a_e`, or a suffix `+ed`.
- A **letter name** ("ess", "aitch") is what the alphabet song says
  (`ReadingEngine.letterNames`). It is never played or shown as a sound.

## Schema

`curriculum.json` holds `{ lessons: [...] }` in teaching order:

```json
{ "n": 3, "id": "L003", "title": "sh", "unit": "Two letters, one sound",
  "stage": "digraphs", "ref": "reference stage mapping", "deviation": "only when needed",
  "skills": [{ "grapheme": "sh", "keys": ["sh:sh"], "keyWord": "ship", "tip": "mouth cue" }],
  "tricky": ["said"] }
```

A skill key is `grapheme:phones` (phones joined by `+`, e.g. `qu:k+w`); the stable
skill ID is `<lesson id>:<first key>`. A key is taught at the first lesson that
lists it.

Lexicon files (`lexicon/*.tsv`) hold `word<TAB>tokens<TAB>rank`. Tokens are
`grapheme.phones`, e.g. `c.k a_e.ey k.k e.` for *cake*. A word may have several
lines, one per pronunciation (homographs such as *read*); the earliest readable one
decides. A trailing `!` marks an irregular segment, the heart part of a tricky
word: `s.s ai.eh! d.d`. Its key is never taught, so the word is readable only once
a lesson introduces it in `tricky`. `overrides.tsv` replaces a word's entries.

Lessons (`lessons/<id>.json`), books (`books/*.json`) and adventures
(`adventures/*.json`) are described by the checks in `scripts/reading.mjs`
(`validate`). Every independently read word must be decodable at that point: taught
patterns, introduced tricky words, or declared `names`.

The checker rejects:

- a lesson stage that is not in the list, or a lesson that starts a stage before
  an earlier stage the curriculum uses, without a written `deviation`;
- a key or lexicon phone outside the phoneme inventory;
- connected text (lesson sentences or a book) that first appears only once the whole
  alphabet has been taught;
- untaught patterns, unknown words and irregular words in decodable text.

`--strict` also requires a `stage` and `ref` for every lesson, a lesson file for
every curriculum lesson, and an approved audition for every pilot clip.

## Audio and audition

Clip IDs are `ph:<phone>` (isolated phoneme), `b:<word>` (connected, stretched
blend), `w:<word>` (whole word), `s:<hash>` (sentence) and `p:<id>` (prompt).

`audio-lock.json` maps each ID to `{ file, source, credit, voice?, method? }`, with
`file` under `audio/reading/`. Phoneme and blend clips need `source` (`recorded` or
`tts`) and `credit`. A blend is one connected recording; `method: "concatenated"`
is rejected.

`audio-review.json` records each audition as `{ status, reviewer, at, notes? }`
with `status` `approved`, `rejected` or `pending`. Listen for an added schwa on
stops ("puh" for /p/), clipped or distorted vowels, and whether a blend sounds
connected and natural.

`compile` ships phoneme and blend clips only when approved, never ships rejected
clips, and the publisher refuses reading data that lists an unauditioned phoneme or
blend. The app never synthesises isolated sounds: the Sound Explorer offers
**The sound** only when an approved `ph:` clip exists. There is no browser speech
at all: a word or sentence without a clip stays silent and is reported in the console.
Instructions (`p:<id>`) are feature lines: their words are `reading-<id>` in
`dist/feature-voice.js`, and the publisher records them with the other features
(docs/atlas-storage.md, Feature narration); a `p:` clip in the reading data is
used only when no feature clip exists.

`node scripts/reading.mjs audio` lists the pilot's audition worklist: every
phoneme its lesson files teach, every key, practice and tricky word, and a blend for
each blending word, as `missing`, `pending`, `rejected` or `approved`.

`node scripts/reading-audio.mjs narrate` records every missing word, sentence and
prompt clip from `$READING_SRC` with the Atlas Kokoro voice (`ATLAS_KOKORO_DIR`),
updates `audio-lock.json` and marks each new clip `pending` for audition; `check`
reports coverage and `redo <id>` marks a clip `rejected` for re-recording. It never
records isolated phonemes or blends. A text that writes a sound as `/k/` or `k-s` is
recorded only from a reviewed spoken version in `$READING_SRC/spoken.json` (displayed
text → what the voice says, naming the sound through a whole word such as "the
sound in cat"); without one it is listed for a human recording.

Book art is authored as SVG in `books/art/`, but the browser release accepts raster
media only. `node scripts/reading-art.mjs` (Playwright's Chromium) renders each SVG
to an 800-pixel WebP beside it; once a WebP is newer than its SVG, `build` ships the
WebP and the compiled pages name it. The checker warns about art with no current
WebP.

## Screens for children who cannot read

Every screen works without reading. Headings exist for screen readers only, and
the section opts out of heading narration (`data-heading-audio="off"`).

- **Hub:** one big play button that starts or continues the current lesson, a
  path with a sticker for each finished lesson, and picture tiles for Sounds,
  Word Games and My Books. Today's Mission is still a route but no longer a tile.
- **Lesson:** a rocket flying to a trophy shows progress. Each activity opens
  with its picture while its instruction is said, then starts by itself; there
  is no Start or Skip-activity choice. Each task has a big speaker that repeats
  the instruction. After the instruction, a glowing pointing hand marks the one
  thing to tap next, and it comes back with the instruction when the child is
  idle.
- **Feedback:** a right answer plays a chime, bursts stars and adds one to the
  star counter, picks one of 12 cheers (never the same twice running, with
  special cheers for 3, 5 and 10 in a row), and moves on once the cheer has been
  said. A miss models the answer, shows the round arrow and plays no buzzer. A
  finished lesson earns a sticker with confetti and a fanfare. Stars and
  stickers are kept in `wonder-reading-rewards`, apart from the evidence record.
- **Voice trouble:** when a clip cannot load (offline, a failed download, no
  start after 9 seconds), a banner shows 📶🔇 and a retry button. When the
  browser blocks sound until a tap, it shows a tap-to-hear button instead. Going
  back online replays the last clip.
- **Pictures:** `pictures/*.json` keeps only pictures a child would name as the
  word. Leave a word out when its emoji suggests another word (🪑 for "sat") or
  when one emoji would stand for two words.
