# Quiz v2: design

How the Quiz Arcade works and how its questions are authored. The question bank itself is content: keep
`content/quizzes/*.md`, card `quiz:` lines and the compiled `quiz-bank.js` in R2 or a private working directory,
not in public Git (see [AGENTS.md](AGENTS.md) and the [agent guide](AGENT-BRIEF.md)). Use neutral names in anything
committed here.

## Where things live

- Rules: `dist/quiz-logic.js` (tested by `scripts/quiz-logic.test.mjs`). Progress: `dist/quiz-store.js`. Sounds: `quiz-sfx.js`. Mascot: `quiz-mascot.js`. Chest, stickers, confetti: `quiz-rewards.js`. Screens and rounds: `quiz.js`, styled by `quiz.css`.
- `scripts/quiz-bank.mjs` parses, checks and compiles questions (`node scripts/quiz-bank.mjs check [file ...]`). `scripts/content.mjs` runs it when the authoring tree has questions and writes `dist/quiz-bank.js`.
- `dist/quiz-bank.js` is published to R2 like the other browser data scripts (`npm run ship`, see [CONTENT.md](CONTENT.md)). Without it the quiz shows an empty screen and nothing breaks.
- `node scripts/quiz-local.mjs` compiles every quiz file in the authoring tree into `dist/quiz-bank.js` without the narration recorder. `npm run try:quiz` writes the neutral sample in `scripts/fixtures/quiz-sample.md` there and starts the preview server; it needs the authoring tree's `dist/atlas-content.js` and card names that match the sample.
- Stickers are not stored data: each hub's 12 stickers are its cards in a fixed hashed order (`L.stickerSet`), rarity by position.
- `listen` plays the card's own narration, skipping the title (its length is measured from the title's heading clip in the browser) and stopping after 9 seconds.
- The size line-up uses a child silhouette, plus a house when either animal is 4 m or more.

## Decisions

| Topic | Decision |
| --- | --- |
| Audience | **Decided:** ages 5–7, most not yet reading. Nothing on screen may need reading. |
| Difficulty | Questions test knowledge from the cards (facts, narration, comparisons), not matching a spoken description to the one picture that shows it. |
| Old decks | **Decided:** retire `quiz-data.js`, `quiz-volume2.js` and `immune-quiz.js`, including every old round. Nothing is migrated. |
| Authoring | Quiz questions are **optional** when cards are written. **Decided:** no check ever fails because a card or pack has no quiz. Questions are written either inline on a card or in a quiz file per section, usually in separate "quiz tranches". |
| Rewards | **Decided:** full gamification. The calm rule in the roadmap (no streaks or loss mechanics) does not apply to the quiz. Accessibility rules still apply: `prefers-reduced-motion`, no flashing, iPad Air 2 / Safari 15. |
| Mascot | A new original character, drawn as inline SVG in code (see *Mascot*). No existing game or film characters. |
| Sound effects | Made with the Web Audio API in code. No audio files, works offline. |
| Voice | All spoken lines are recorded ahead of time by the existing narration pipeline. No speech synthesis in the browser. |

## Question bank

### Question types

| Type | Child does | Built from | Unlocks at explorer level |
| --- | --- | --- | --- |
| `pick` | Picks the picture that answers the spoken question | 1 answer card + 2–3 wrong cards | 1 |
| `odd` | Picks the one that doesn't belong | 3 cards that share something + 1 that doesn't | 2 |
| `closeup` | Sees a zoomed crop of a card picture and picks the full picture | 1 card + crop box + wrong cards | 3 |
| `truefalse` | Hears a statement about the shown card and taps 👍 or 👎 | 1 card + statement + true/false | 2 |
| `order` | Taps pictures in order (smallest to biggest, first to last) | 3–4 cards in the right order | 4 |
| `sort` | Drags each picture into one of 2–3 baskets shown as pictures | 4–6 cards, 2–3 basket labels with a picture | 5 |
| `listen` | Hears a short part of a card's narration and picks which card it was | 1 card's narration clip + wrong cards | 3 |
| `versus` | Two pictures face each other; hears "Which one is bigger?" (heavier, faster, older…) and taps one | 2 cards + a stat, written or generated from card stats (see *Head-to-head and sizes*) | 1 |

`pick` is the only type allowed inline on a card. All types may appear in quiz files.

### Levels

| Level | Choices | What it may ask | Wrong answers |
| --- | --- | --- | --- |
| 1 | 3 | Something you can see, but not a word from the card's title (`skill: see`) | Any card in the section |
| 2 | 4 | A fact from the card's description, fact line or narration (`skill: recall`) | Same shelf first |
| 3 | 4 | Recall or comparison, with wrong answers that look alike (`skill: recall` or `compare`) | Must be listed by hand (`wrong:`) |

Spoken limits: `ask` ≤ 14 words, `hint` ≤ 14 words, `why` ≤ 25 words, a `truefalse` statement ≤ 12 words. Short words a 6-year-old knows; one idea per sentence.

### Inline on a card (optional)

In a Markdown pack, any number of `quiz:` lines after the card's other fields, before its narration paragraph. Fields are separated by ` | `; only the question is required:

```markdown
### Axolotl
description: …
alt: …
quiz: Which one can grow back a lost leg? | hint: It keeps feathery gills its whole life. | level: 2

An axolotl is a salamander from Mexico…
```

- The card is the answer. Wrong answers are drawn when the round is played (see *Levels*).
- `also-true: <card title>, …` lists cards in the section the question also fits, so they're never drawn as wrong answers. The checker prints the shelf's other cards so the author can check this.
- `wrong: <card title>, …` fixes the wrong answers. Required at level 3.
- `level:` defaults to 2; `skill:` defaults to `see` at level 1 and `recall` above.
- Fields allowed after the question: `hint`, `why`, `level`, `skill`, `wrong`, `also-true`.
- `why:` defaults to the card's `fact`, then the card description's first sentence.
- In JSON packs the same fields go in a `"quiz": [{ "ask", "hint", "level", "why", "wrong", "alsoTrue" }]` array on the card.

### Quiz files

`content/quizzes/<sectionId>[-<n>].md`, one or more per section, with the same front matter as packs (`model:` and `generated-at:`):

```markdown
---
model: <model ID>
generated-at: 2026-12-07T17:30:00Z
---
# quiz amazing-animals

## pick
ask: Which one can grow back a lost leg?
answer: Axolotl
wrong: Komodo dragon, Short-beaked echidna, Okapi
hint: It keeps feathery gills its whole life.
level: 3

## odd
ask: Which one does NOT lay eggs?
answer: Okapi
others: Short-beaked echidna, Komodo dragon, Axolotl
why: An okapi baby is born, not hatched.
level: 2

## truefalse
card: Okapi
say: Its closest cousin is the giraffe.
true: yes
level: 2

## closeup
answer: Okapi
crop: 0.55 0.6 0.3 0.3
wrong: Zebra, Giraffe, Bongo
level: 3

## order
ask: Tap them from smallest to biggest.
order: Axolotl, Short-beaked echidna, Komodo dragon
level: 2

## sort
ask: Put each one where it lives.
basket: Water | Axolotl
basket: Land | Okapi, Komodo dragon
level: 2

## listen
card: Komodo dragon
level: 3
```

- Cards are named by title within the file's section, or by full card ID from any section (the authoring tree's `content/catalog-index.tsv` lists them).
- `crop:` is x, y, width, height as fractions of the picture.
- A `sort` basket's first card supplies its picture.
- `ask` is optional for `closeup`, `truefalse` and `listen`, which have a standard spoken instruction (`DEFAULT_ASK` in `scripts/quiz-bank.mjs`).
- `listen` uses a 6–10 second part of the card's existing narration clip, no new recording. The clip starts with the card title, so the part must start after it; the title clip's length is measured in the browser.
- Only published cards can be used, plus the cards of the same pack for inline lines. Legacy sections built into the app shell have no card IDs yet, so they can't have questions until their cards move to `content/sections`.

### Question IDs

`<sectionId>-<type>-<slug of the first 6 words of ask, say or the answer>`, made unique with `-2`, `-3`. Progress is stored by ID, so editing a question's wording resets its progress, which is fine. The same question written twice (same type, section, wording and answer) is an error.

### Build output and checks

- `scripts/quiz-bank.mjs` reads inline questions straight from `content/packs/*` and the files in `content/quizzes/`. `expandPack` in `scripts/sources.mjs` moves a card's questions out of the card, so the importer never sees them, and `packKey` in `scripts/build-cache.mjs` ignores `quiz:` lines, so adding questions to a pack doesn't replay it.
- `scripts/content.mjs` writes `dist/quiz-bank.js` (`atlasQuizBank.items`): one item per question with `id, type, section, shelf, root, level, skill, ask`, the card IDs it uses (`answer`, `wrong`, `alsoTrue`, `others`, `card`, `order`, `baskets`), and `hint`, `why`, `say`, `truth`, `crop` where they apply. `root` is the section's top-level destination in the compiled taxonomy. A question whose card didn't publish is skipped with a warning; any other problem fails the build.
- Spoken lines are added to the heading clips, so the browser finds each one's recording in `atlasHeadingNarration[text]`. A bank published with the queued `quiz` job is narrated by the publisher's feature narration step (docs/atlas-storage.md, Feature narration), which records every bank line, card name and quiz place name that has no clip yet; `npm run narration:check` lists any that are missing. The quiz screens' own lines (home, mystery mix, second try, sticker book, locked game, end, yes/no) are `qz-…` clips from `dist/feature-voice.js`. A missing clip is reported in the console; nothing is spoken in another voice.
- Every `ask`, `hint`, `why`, `say` and basket name is recorded like a heading (`headingSpeech` in `scripts/narration-text.mjs`, same lock and CI cache). Card names are spoken with the card title clips that already exist.
- `npm run packs:check` (all packs and quiz files, or the files named) checks quiz lines and files; `node scripts/quiz-bank.mjs check` checks quiz files alone. Errors: unknown card, card without a picture, too few wrong answers (or too few cards in the section to draw them from), a level outside 1–3, level 3 without `wrong:`, spoken limits exceeded, a repeated question, missing `model:`/`generated-at:` in a quiz file, and malformed fields. Warnings: a `pick` above `skill: see` whose `ask` shares a content word with the answer's title or `alt` (the "too easy" smell), a level-1 question with another skill.
- A section with no questions is valid. Nothing requires a quiz.

## Head-to-head and sizes

**Decided (2026-12-09):** head-to-head battles between animals or characters, and bigger/smaller questions.

### Card stats

Optional numbers on a card, written like quiz lines and handled the same way (taken off the card before import, ignored by the pack cache key):

```markdown
### African elephant
stats: length 7 m | height 3.3 m | weight 6000 kg | speed 40 km/h | lifespan 70 years
stats-source: https://www.britannica.com/animal/African-elephant
```

- Stats and units: `length`, `height` (m, cm); `weight` (kg, g, t); `speed` (km/h); `lifespan` (years); `bite`, `jump` (m). The build converts to one unit per stat. Use typical adult values, the larger end for animals that vary a lot.
- `stats-source:` is required when the numbers aren't on the card's `source:` page.
- Stats can also be added without touching a pack, in a quiz file: `## stats` with `card:` plus the same `stats:` and `stats-source:` lines.
- Characters use the same lines where a height or speed is published by an official source; most will only have `height`.
- Checks: known stat names and units, positive numbers, plausible ranges per stat (for example nothing over 200 km/h on land), a source.

### Versus questions

- **Generated:** the engine pairs two cards from the same section or destination that share a stat and asks "Which one is bigger / heavier / faster / lives longer?" (or "smaller / lighter / slower"). The pair must differ enough to be fair: at least ×4 at level 1, ×2 at level 2, ×1.3 at level 3. Each generated question's spoken line is one of a fixed list (`VERSUS_ASK` in `scripts/quiz-bank.mjs`), so all of them are recorded once.
- **Written:** `## versus` in a quiz file, for comparisons that aren't numbers ("Which one can breathe underwater?"):

```markdown
## versus
ask: Which one could swim across a lake?
left: Hippopotamus
right: Giraffe
answer: Hippopotamus
why: Hippos spend most of the day in water.
```

- **Size line-up:** after a size or weight question, both pictures slide onto a ground line drawn to scale, next to a 6-year-old silhouette, so the child sees how big "7 metres" is. Very large differences use a second reference (a school bus, a house).

### Showdown (battle mode)

Route `#quiz/showdown`. Two cards face off in 3 rounds, like a stat card game:

1. Pick a fighter from 3 offered (or 🎲 for random). The opponent comes from the same destination.
2. Each round names a stat with an icon (📏 size, ⚖️ weight, 💨 speed, ⏳ lifespan…). The child taps who they think wins; bars grow to the real numbers and the winner's card glows.
3. Best of 3 wins the showdown: trophy animation, XP, and a chest (see *Rewards*). Guessing right earns stars either way.

- Only cards with at least 3 stats can fight, so showdowns unlock per section as stats are added.
- Wording stays friendly: "Who is faster?", never fighting or injury. Characters compare published facts only.
- A **Champions** shelf on the quiz home shows each child's most-picked and undefeated fighters.

### Writing stats cheaply

Stats are added one section per run, from each card's source, in a quiz file holding `## stats` blocks. Big/small and showdown questions then appear with no further writing.

## Engine

New files: `dist/quiz.js` (rewritten), `dist/quiz.css` (rewritten), `dist/quiz-store.js`, `dist/quiz-sfx.js`, `dist/quiz-rewards.js`, `dist/quiz-mascot.js`. Plain scripts, Safari 15 syntax, like the rest of `dist/`.

### Answering

1. The question plays automatically when it appears. 🔊 replays it.
2. Tapping a tile selects it, highlights it and speaks its name. Tapping never answers. Children can tap around to hear every choice.
3. A big green ✓ button appears once something is selected. Tapping it answers.
4. A wrong answer goes through hint steps:
   - 1st miss: the mascot looks puzzled and the spoken `hint` plays (or "Listen again" if there's no hint).
   - 2nd miss: one wrong tile fades away.
   - 3rd miss: the answer is shown (see *Explaining*).
5. 💡 can be tapped at any time and moves one hint step on. It costs a star.

`order` and `sort` are checked on ✓ when every picture is placed. Wrong placements wiggle and go back; the hint steps still apply.

### Explaining

When the answer is shown, or after a wrong answer is finally corrected, the right picture zooms up and the `why` line plays. Under it:

- **🔍 Go see it** opens that card in the picture reader. If no card link route exists yet, add one (for example `#<sectionId>/card/<cardId>`) in `dist/picture-shelves.js`.
- A floating **↩ Back to quiz** button on the card returns to the same place in the round. The round state is kept in memory and in `sessionStorage`.
- The question goes into the review pile.

### Layout

- Choices in a 2×2 grid (3 choices: three across in landscape, 2 + 1 in portrait). Tiles at least 160 px.
- Each tile has a colour-and-shape marker (🔴 circle, 🔷 diamond, 🟢 square, ⭐ star) instead of A/B/C. Spoken names don't use letters either.
- A picture of the question's subject at the top for `truefalse`, `closeup` and `listen`.
- Progress is a path of footprints; the boss question is a flag at the end.
- Big icon-only controls: 🔊 replay, 💡 hint, ✓ check, ✕ leave. Every control has an `aria-label` and a spoken label on long press.
- "Grown-up mode" (a small switch under ⚙) shows the question text.
- After the celebration, the next question starts by itself after 1.5 s; tapping skips the wait.

### Choosing questions

Routes:

| Route | Round |
| --- | --- |
| `#quiz` | Quiz home: journey maps by hub, plus tiles for Mystery mix, Daily challenge, Try again, Lightning round, Sticker book |
| `#quiz/<sectionId>` | 8 questions from that section. The "Quiz me" button on each section and shelf page links here; a shelf link adds `?shelf=<title slug>` |
| `#quiz/<hubId>` | 8 questions across the hub |
| `#quiz/mix` | 8 from everything, weighted 2:1 toward cards the child has heard |
| `#quiz/daily` | 5 questions, the same set all day (seeded by date) |
| `#quiz/review` | Up to 8 questions from the review pile |
| `#quiz/lightning` | 60 seconds, as many `pick` questions as possible |
| `#immune-quiz` | Redirects to `#quiz/immune` |

"Quiz me" buttons only appear where the section has at least 5 questions.

Difficulty adjusts within a round: start at the child's level for that hub (stored), go up after 3 first-try right answers, down after 2 revealed answers. A round mixes in 1–2 review questions when there are any. The 8th question of a section or hub round is the boss (see *Rewards*).

Review pile: boxes 1–5 per question. Right on the first try moves it up a box; a reveal moves it to box 1. A question in box n is due after 1, 2, 4, 8, 16 rounds. "Try again" shows a count badge.

### Saved progress

`localStorage['wonder-atlas-quiz']`, all access wrapped in try/catch, a bad value resets only this key:

```json
{
  "version": 1,
  "questions": { "<questionId>": { "box": 2, "due": 14, "right": 3, "seen": 4 } },
  "rounds": 13,
  "hubLevel": { "nature": 2 },
  "stars": 120, "xp": 1450, "explorerLevel": 6,
  "bestCombo": 9, "lightningBest": 14,
  "daily": { "lastDate": "2026-12-07", "streak": 4, "freezes": 1 },
  "stickers": { "<stickerId>": 2 }, "dust": 30,
  "foil": ["<cardId>"],
  "journey": { "<hubId>": 3 },
  "sectionsDone": { "<sectionId>": [1, 2, 3] },
  "unlocked": ["odd", "truefalse"],
  "settings": { "sfx": true, "grownUp": false }
}
```

Passport coordination: the Wonder Passport does not read `sectionsDone`, which needs half the stars. When any round
reaches its end screen, `quizPassport` in `quiz.js` records the section and level of every bank question answered in it,
whatever the score, in the passport's `quizDone` (`wonder-atlas-passport`). A section's quiz is complete when each
level its live questions offer has been played (`WonderPassport.quizSections()`); generated head-to-head and line-up
questions don't count. A newly recorded level fires `wonder-passport:quiz` with `{sectionId, levels, finished}`.

## Rewards

- **Stars:** 3 for right on the first try with no hint, 2 after one miss or hint, 1 after two, 0 when revealed. The boss question gives double.
- **Combo:** first-try right answers in a row. Each one raises the success chime a step. At 3 the tiles get a flame trail; at 5 XP doubles and the mascot dances; at 10 there's a screen-wide burst. A miss resets the combo with a deflating sound.
- **XP and explorer levels:** XP = stars × 10, + 20 per finished round, + 50 for a boss. Level n needs 100 × n XP more than the level before. Ranks with badges: Rookie (1), Scout (3), Ranger (5), Pathfinder (8), Captain (12), Legend (16). Levelling up plays a fanfare and shows the new badge full screen. New question types unlock at the levels in *Question types*.
- **Treasure chest** at the end of every round. Tapping cracks it open (3 taps). Contents: one sticker from the round's hub. Rarity: common 70 %, rare 22 %, epic 7 %, legendary 1 %; 3 stars on the boss gives at least rare. Duplicates turn into sparkle dust; 50 dust buys a mystery sticker.
- **Stickers:** 12 per hub (6 common, 3 rare, 2 epic, 1 legendary), drawn from that hub's card pictures with a die-cut border, holographic shimmer for epic and legendary. Defined as data in `dist/quiz-rewards.js`. Sticker book at `#quiz/stickers`, one page per hub.
- **Foil cards:** a card answered right on the first try in 3 different rounds gets a gold foil frame and shine on its shelf and in the reader.
- **Journey maps:** each hub's map is a path of stages. Each round finished moves the mascot one stage on, and every 4 stages reveal part of a hidden picture (a hub illustration). The last stage gives a hub trophy.
- **Boss question:** the last question of a section or hub round. Level 3, drumroll before, special lighting, double stars.
- **Daily challenge:** a streak flame counter. Missing a day uses a freeze if there is one (one freeze earned per 7-day streak, at most 2 kept), otherwise the streak resets to 0.
- **Lightning round:** unlocked at explorer level 5; a 60-second timer, `pick` questions only, beat your best score.
- **Section mastery:** finishing a round at each of levels 1, 2 and 3 for a section fills `sectionsDone` and gives a medal on the section's quiz tile (and the passport stamp later).

### Motion and sound

- Confetti and bursts are drawn on one `<canvas>`, using only transform and opacity for DOM effects. Under `prefers-reduced-motion`, effects become a still badge plus sound. No flashing faster than 3 times a second.
- `dist/quiz-sfx.js` makes these with Web Audio oscillators and noise: tap, select, check, right (pitch rises with combo), wrong, hint, reveal, star, combo, level-up fanfare, chest crack, chest open (by rarity), sticker, boss drumroll, timer tick. A mute switch under ⚙. The audio context starts on the first tap (iPadOS rule). Effects never play over narration; they wait for it or play quietly underneath.

## Mascot

Working name **Pip**: a small round explorer owl with big eyes, a leaf-green scarf and a map satchel. The owner may rename it.

- Drawn as inline SVG in `dist/quiz-mascot.js`, animated with CSS transforms. Poses: idle (blinks), listen, cheer, dance, think (hint), oops (wrong), gasp (boss), sleepy (after 30 s of no taps), level-up.
- 20–30 short spoken reactions ("Hoo! You got it!", "Hmm, let's look closer", "Boss question!"), recorded by the same narration pipeline, with 3+ versions of common ones so they don't repeat back to back.
- Pip walks along the journey map and sits in the corner of every question.

## Retiring the old quiz

- The app shell no longer loads `quiz-data.js`, `quiz-volume2.js` or `immune-quiz.js`, and the `#immune-quiz` link now redirects to `#quiz`. Their files and narration clips can be dropped from R2 and the authoring tree once the new bank is live; never edit `content/narration-lock.json` by hand.
- Keep `dist/quiz-art.js`: `window.medievalArt` is used by `dist/picture-shelves.js` and `dist/index.html`.
