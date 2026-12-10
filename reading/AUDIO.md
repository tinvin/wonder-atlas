# Learn to Read audio

Learn to Read plays three kinds of recorded clip through `app.audio` in `dist/reading-ui.js`:

| id | what | played by |
|---|---|---|
| `w:<word>` | one whole word, for example `w:sat` | `app.audio.word(w)` |
| `s:<hash>` | a sentence-level text: lesson sentences, read-and-do texts, book titles and pages (Listen to Me and Read Together), questions, vocabulary meanings, tricky-word notes, curriculum skill tips, adventure narration. `<hash>` is `ReadingEngine.hash(text.trim()).toString(36)` | `app.audio.text(t)` |
| `p:<id>` | a spoken instruction, from `reading/prompts/*.json` or a literal `app.audio.prompt('id', 'text')` in `dist/reading-*.js` | `app.audio.prompt(id, text)` |

When a clip is missing, or its file cannot load (404, or not cached while offline), `reading-ui.js` falls back to
the browser's speech for words and sentences, or to silence. Isolated phoneme sounds are never synthesised, by Kokoro
or by browser speech.

## Whole-word, sentence and prompt clips (generated)

```sh
bash scripts/setup-narration.sh                # one-time: the Atlas Kokoro voice (ATLAS_KOKORO_DIR)
node scripts/reading-audio.mjs list            # every clip the current content needs
node scripts/reading-audio.mjs narrate         # record only new or changed clips (--limit N for a trial)
node scripts/reading.mjs build                 # put the clips into dist/reading-data.js (data.audio)
node scripts/reading-audio.mjs check           # every needed clip recorded and current; sizes; review counts
```

- **Voice.** Clips use the Atlas narration voice and settings (`scripts/narration-voice.json`, `scripts/narrate.py`):
  Kokoro `af_heart` at speed 0.9, loudness-normalised mono MP3 at 48 kb/s and 24 kHz. A word clip is about
  4–6 KB, and a sentence about 10–30 KB. Files are `dist/audio/reading/<id>-<scriptHash12>.mp3`, so a changed text
  gets a new file name.
- **Lock.** `reading/audio-lock.json` stores `{id: {file, scriptHash, text, spoken?, phonemes?, pron?, lesson}}`.
  `lesson` is the first lesson that needs the clip. The offline manifest uses it to order reading audio, so a new
  reader's current and next lessons download first. `narrate` is incremental: it records only clips whose text,
  lexicon pronunciation, voice or planning changed, and it removes clips that no content uses any more.
- **Word pronunciation.** For each word, `narrate` compares the lexicon's pronunciations
  (`reading/lexicon/*.tsv`) with Kokoro's own reading of the word:
  - If Kokoro's reading matches one of them, the plain word is recorded.
  - If not, a one-syllable word is voiced from the first lexicon pronunciation, passed to Kokoro as phonemes
    (`phonemeParts`). Example: Kokoro reads the word "a" as the letter name, so it is recorded as /ə/.
  - A longer word is recorded as plain text, because the lexicon has no stress marks.
  - Words with two or more pronunciations get the review status `check-homograph` (for example *live*, *read*,
    *your*). Disagreements get `check-pronunciation`, and the note says what was recorded.
  - A word clip is the same in every context. A homograph whose meaning depends on the sentence must be heard in a
    sentence clip.
- **Sound demonstrations in text.** In text like "Smile and let air hiss out: sss." or "…mouth: o, like…", the sound
  after the colon is left out of the spoken clip. The screen still shows it, and the key-word clip models the sound
  inside a word. Text that writes a sound as `/uh/` or `k-w` is **not recorded at all**, because it would be phoneme
  TTS. `list` and `check` count these texts as "left for a human recording". Until a person records them, the app
  falls back to browser speech, which reads them just as badly. The lesson UI should show such notes as text, or
  play them only when `app.audio.reviewed(id)` is true.

## Review and audition

Every new or changed clip starts with the status `unreviewed`, `check-homograph` or `check-pronunciation` in
`reading/audio-review.json`. A person's `approved` or `redo` is kept until the clip's script changes. Then the
status resets and the previous verdict is noted.

```sh
node scripts/reading-audio.mjs sheet /path/to/reading-audition.html   # listening sheet, grouped by lesson and book
node scripts/reading-audio.mjs approve w:sat 's:1ed4g9g' --by "Name"  # or: redo <ids…> --by "Name" --note "clipped start"
node scripts/reading.mjs build                                         # data.audioReviewed lists approved clips
```

The sheet shows each clip with a player, the text (and spoken text, lexicon pronunciation and phonemes), and its
current status. It has approve and redo choices, and a button that writes the matching `approve` and `redo`
commands to copy into a checkout. Open it from the checkout's machine, because its players point at `dist/audio/reading/`.

What to listen for: natural US English; the right word (homograph, lexicon pronunciation); no added schwa
("s-uh"); no clipped start or end; no letter names where a sound or word is meant; even loudness. For a redo, fix
the cause: correct the lexicon (`reading/lexicon/overrides.tsv`, reviewed), reword the text, or mark it for a human
recording. Then run `narrate` again.

## Isolated phoneme clips (human recordings only)

The app may model an isolated sound (/s/, /a/, /sh/) only with a recording made by a person and approved by a reviewer.

1. Record each phoneme from `reading/curriculum.json` `phonemes` (US English) in a quiet room:
   - Continuous sounds (/s/ /m/ /f/ /sh/ /a/) are held for about 1 second.
   - Stop sounds (/t/ /p/ /k/ /b/ /d/ /g/) are clipped short, with **no added schwa** (say "t", not "tuh").
   - Export mono MP3, loudness-normalised like the clips above (ffmpeg
     `-af loudnorm=I=-22.5:TP=-2.5:LRA=9 -ar 24000 -b:a 48k`).
2. Name each file after its phone key: `reading/audio/phonemes/<phone>.mp3` (for example `sh.mp3`, `ae.mp3`).
   Commit it with its provenance (who recorded it, and consent to use their voice) to
   `dist/audio/reading/phonemes/<phone>.mp3`.
3. Review: a second person listens and records `{"ph:<phone>": {"status": "approved", "by": …, "date": …}}` in
   `reading/audio-review.json`. A recording is approved only when it is the pure sound, with no schwa and no
   letter name.
4. How the app picks them up: the build adds `ph:<phone>` to `data.audio` only when the review marks it approved.
   This rule is not implemented yet; it is a requested change to `scripts/reading.mjs` compile, below. The UI plays a
   phoneme only when `app.audio.has('ph:' + phone) && app.audio.reviewed('ph:' + phone)`. Otherwise it shows the
   grapheme, a mouth tip and the key-word clip. It never falls back to speech for a phoneme.

Requested change to `scripts/reading.mjs` `compile()` (shared file, not yet applied):

```js
for (const [id, entry] of Object.entries(src.audioLock)) if (entry.file && existsSync(join(DIST, entry.file))) audio[id] = entry.file;
// Human phoneme recordings: only approved ones reach the app.
const phDir = join(DIST, 'audio', 'reading', 'phonemes');
if (existsSync(phDir)) for (const f of readdirSync(phDir).filter(f => f.endsWith('.mp3'))) {
  const id = 'ph:' + f.replace(/\.mp3$/, '');
  if (src.audioReview[id]?.status === 'approved') audio[id] = 'audio/reading/phonemes/' + f;
}
```

## Offline and deploys

- `scripts/offline-shell.mjs` writes `offline-manifest.json` in this order: reading pictures (`/media/reading/`),
  then Atlas pictures, then reading audio by first lesson, then Atlas narration.
- When the service worker fills its cache, it moves every `/audio/reading/` and `/media/reading/` file ahead of the
  Atlas pictures (`isPriority` in `dist/sw.js`). So reading audio downloads first on a fresh device.
- The page can also ask for specific files at once with
  `navigator.serviceWorker.controller.postMessage({type: 'offline-prefetch', paths: [...]}, [port])`. It should do
  this for the active and next lesson's clips. Those files may evict least recently used ones.
- `dist/offline.js` does not apply a deploy reload while `#learn-to-read.reading-active` is visible.
  `app.setActive(true)` sets that class during a lesson.
- CI (`.github/workflows/atlas-content.yml`, build job) runs `reading-audio.mjs narrate`, `reading.mjs build`,
  `reading-audio.mjs check` and `reading.mjs check` before `stamp-build`. New clips travel between builds in the
  narration delta (`scripts/narration-delta.mjs`, kind `reading`, plus review entries). The persist job commits
  `dist/audio/reading/`, `dist/reading-data.js`, `reading/audio-lock.json` and `reading/audio-review.json` back to
  `main` the same way it commits Atlas narration.
- Agents with the Kokoro voice can also record locally and commit the same files.
- After the R2 cutover (`docs/atlas-storage.md`), reading clips are ordinary browser assets listed in
  `offline-manifest.json`. Stage them as reviewed assets together with `dist/reading-data.js`.

## Current status

The status at the time of writing is below. Run `node scripts/reading-audio.mjs check` for the live numbers.

- All whole-word, sentence and prompt clips for the content then in `reading/` were recorded with Kokoro.
  **None has been auditioned by a person.** Every clip is `unreviewed`, `check-homograph` or `check-pronunciation`.
- No isolated phoneme recordings exist. Text that writes sounds as `/…/` is not recorded.
- **Before claiming the foundations audio criterion** ("audition each US English phoneme, natural whole-word clip
  and connected blending example used in the pilot"), a person must:
  1. Audition every pilot word and sentence clip on the sheet, and approve or redo each one. Resolve every
     `check-homograph` and `check-pronunciation` clip first.
  2. Record and approve human phoneme clips for the pilot's phonemes, if the pilot plays isolated sounds.
  3. Approve connected blending examples. These need human recordings: synthetic stretched blends are not allowed.
  4. Listen on the target iPad speaker, in a quiet room and in a normal family room.
