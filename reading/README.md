# Learn to Read content factory

Everything the reading section teaches lives here as source. `node scripts/reading.mjs build` validates it and compiles
`dist/reading-data.js` (plus book art and the full lexicon under `dist/media/reading/`). `npm test` runs
`node scripts/reading.mjs check`, which fails on any content error or on a stale `dist/` copy.

| Path | What it holds | Who changes it |
| --- | --- | --- |
| `curriculum.json` | Scope and sequence: lessons in order, the grapheme–phoneme skills each introduces, tricky (heart) words, focus. | Reviewed changes only. Agents never invent phonics rules or reorder the sequence. |
| `CURRICULUM.md` | How the sequence maps to the reference programmes, and every deliberate deviation. | With `curriculum.json`. |
| `lexicon/*.tsv` | `word<TAB>tokens[<TAB>rank]`. `base.tsv` is generated from CMUdict; `overrides.tsv` replaces a word's entries; other files add entries. | `python3 scripts/reading-lexicon.py add <file> <words>` then review. |
| `lessons/L###.json` | One file per curriculum lesson. | Content authors. |
| `books/B###.json`, `books/art/*.svg` | Mini-books and their original illustrations. | Content authors. |
| `adventures/*.json` | Themed missions. | Content authors. |
| `pictures/*.json` | `{ "word": "emoji" }` picture cues for spelling and Read and Reveal. | Content authors. |
| `prompts/*.json` | `{ "id": "spoken instruction" }` for narrated controls. | UI authors. |
| `atlas/*.json` | Easy-read encyclopedia descriptions. | Content authors. |
| `audio-lock.json`, `audio-review.json` | Recorded clip files and their human review status. | `scripts/reading-audio.mjs`, reviewers. |

## Tokens and decodability

A lexicon entry splits a word into grapheme–phoneme tokens, `grapheme.phone+phone`:
`cake  c.k a_e.ey k.k`, `ship  sh.sh i.ih p.p`, `jumped  j.jh u.ah m.m p.p +ed.t`, `box  b.b o.aa x.k+s`.
Phones are lower-case ARPAbet without stress (`ax` = schwa, `y+uw` = long u in *cute*). A split digraph token
(`a_e`) sits at the vowel and implies the final *e*. A suffix token starts with `+`. `e.` is a silent final e.

A token's **skill key** is `grapheme:phones` (`a_e:ey`, `+ed:t`). `curriculum.json` lists the keys each lesson teaches.
A word is **decodable at lesson n** when every token's key is taught by lesson n, or the word is a tricky word
introduced by lesson n. Irregular parts of heart words use a mapping the curriculum never teaches
(`said  s.s ai.eh d.d`), so they stay tricky until introduced. Proper names must be decodable too
(add them to `lexicon/names.tsv`). Unknown words are errors, never guesses.

Useful commands:

```sh
node scripts/reading.mjs words 12 --new     # decodable words that use lesson 12's new pattern, commonest first
node scripts/reading.mjs words 12           # everything decodable at lesson 12
node scripts/reading.mjs why bread 60       # tokens, first readable lesson, what blocks it
node scripts/reading.mjs lint L012 B004     # errors in your files only
node scripts/reading.mjs build && node scripts/reading.mjs check
python3 scripts/reading-lexicon.py show word ...   # needs: pip install cmudict wordfreq english-words
```

## Lesson file (`lessons/L###.json`)

```jsonc
{
 "id": "L012",                       // must match curriculum.json
 "names": ["Pat"],                   // character names used in sentences (decodable)
 "oral": [                           // heard, not read: words need lexicon entries, not decodability
  {"type": "first-sound", "word": "sun", "options": ["sock","map","dog"], "answer": "sock"},
  {"type": "count-sounds", "word": "ship", "answer": 3},           // phonemes, not letters
  {"type": "delete-first", "word": "sat", "options": ["at","it","sit"], "answer": "at"},
  {"type": "rhyme", "word": "cat", "options": ["hat","dog","sun"], "answer": "hat"}
 ],                                  // types: first-sound last-sound rhyme count-sounds delete-first delete-last same-sound
 "blend": ["…"],                     // 4–8 words; at least 3 use this lesson's new keys
 "wordLab": [["sat","sit","pit","pat"]],   // chains changing, adding or removing one sound each step
 "spell": ["…"],                     // 3–5 words to encode from sound
 "tricky": [{"word": "the", "heart": "e", "note": "Here e says /uh/."}],  // exactly the curriculum's tricky words
 "sentences": [                      // decodable; Read and Reveal pictures appear only after reading
  {"text": "Pat sat.", "pictures": ["🧒🪑","🧒🏃","🐶🛏️"], "answer": "🧒🪑"},
  {"text": "Tip sat at a pit.", "question": {"q": "Where did Tip sit?", "options": ["a pit","a tap"], "answer": "a pit"}}
 ],                                  // question "q" is narrated; options are read, so must be decodable
 "readAndDo": [{"text": "Tap the red hat.", "scene": [{"id":"hat","emoji":"🎩","label":"red hat"}, …], "answer": "hat"}],
 "transfer": ["…"],                  // 2–4 real words NOT practised in this or any earlier lesson (unfamiliar-word check)
 "alien": [{"word": "tas", "tokens": "t.t a.ae s.s"}],   // invented, pronounceable, taught keys only, not real words
 "vocab": [{"word": "sap", "meaning": "Sap is sticky juice inside a tree."}]   // meaning is narrated
}
```

## Book file (`books/B###.json`)

```jsonc
{
 "id": "B003", "title": "Pip and the Big Bus",   // title is decodable at afterLesson
 "afterLesson": 16, "theme": "animals",          // themes: robots jets knights space animals dinosaurs …
 "genre": "fiction",                             // fiction | information | instructions | adventure
 "names": ["Pip"],
 "credit": "Original text and illustrations, Wonder Atlas.",
 "readTogether": false,                          // true: alternate narrated (grown-up/app) pages with decodable pages
 "pages": [
  {"text": "Pip sat on a log.", "art": "B003-1.svg", "alt": "A small pig sits on a log by a pond."},
  {"text": "Long ago, in a land of tall green hills…", "narrated": true, "art": "B003-2.svg", "alt": "…"}
 ],
 "vocab": [{"word": "log", "meaning": "A log is a big piece of a tree trunk."}],
 "questions": [{"q": "Where did Pip sit?", "options": ["on a log", "in a bus"], "answer": "on a log"}]
}
```

Art is an original SVG (no scripts, no external references, under 16 KB, 4:3 `viewBox="0 0 400 300"`), drawn so it
does not give away the words a child must decode (show the scene, never the printed answer).

## Editorial checklist (every lesson, book and adventure)

1. Every independently read word is decodable at its lesson (the checker enforces this); narrated text is labelled.
2. Natural, kind, age-appropriate language; no scary or violent content; fiction is clearly fiction, facts are true.
3. Distractors are plausible and decodable, differ by one sound where possible, and are never offensive words.
4. No picture reveals the answer before the child decodes it. Transfer words are new to the child.
5. Vocabulary meanings are short, concrete and correct. Comprehension questions need the text, not the picture.
6. Art is original, small, and has accurate alt text. Credit says who made it.

## Audio review workflow

`node scripts/reading-audio.mjs narrate` records whole-word and sentence clips with the Atlas Kokoro voice into
`dist/audio/reading/` and records them in `audio-lock.json`. Clips start as `unreviewed` in `audio-review.json`;
`node scripts/reading-audio.mjs sheet` writes a listening sheet, and a person marks each clip `approved` or
`redo` with `node scripts/reading-audio.mjs approve <ids> --by "<name>"`. **Isolated phoneme sounds are never
synthesised**; they need human recordings, reviewed the same way. Until then the app teaches each sound with a key
word, a mouth tip and the whole-word clip.
