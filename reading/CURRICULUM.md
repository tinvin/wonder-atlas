# Learn to Read: scope and sequence

This is the scope and sequence behind `reading/curriculum.json`: 105 short lessons that take a child from the first
four letter sounds to reading long, multi-syllable words. It is an **original sequence**. It follows the general
practice of systematic synthetic phonics, as described in two public references:

- **UFLI Foundations** (University of Florida Literacy Institute), an explicit, systematic phonics programme for
  kindergarten to grade 2: <https://ufli.education.ufl.edu/foundations/>
- **IES What Works Clearinghouse practice guide**, *Foundational Skills to Support Reading for Understanding in
  Kindergarten Through 3rd Grade* (Foorman et al., 2016): <https://ies.ed.gov/ncee/wwc/PracticeGuide/21>

We use these references for the *order of ideas* and for the *kinds of practice* that evidence supports. We do not
copy their lessons, word lists, decodable texts, slides or other teaching materials. All Wonder Atlas words, sentences,
stories and pictures are written for this app.

The table below is generated from `reading/curriculum.json` (the source of truth), so it lists exactly what the app
teaches. If the JSON changes, regenerate the table rather than editing it by hand.

## Principles

**Phonemes, graphemes and letter names are different things.** A *phoneme* is a single speech sound (/sh/ in *ship*).
A *grapheme* is the letter or letters that write one phoneme (`sh`, `ck`, `igh`, `a_e`). A *letter name* ("ay",
"bee", "see") is neither: children read by sounds, not names. Every skill is stored as a key `grapheme:phones`
(`sh:sh`, `a_e:ey`, `x:k+s`), so one grapheme can carry two sounds (`x` says /k/+/s/) and one sound can have many
spellings (`c:k`, `k:k`, `ck:k`). The app never synthesises isolated phoneme audio: each sound is taught with a key
word, a mouth tip and whole-word clips (see `README.md`).

**Connected text from day one.** We do not wait for the alphabet to be complete. Lesson 1 teaches four high-utility
sounds (s, a, t, p) and the child already reads *Pat sat.* and *Tap, tap, tap!* Every new grapheme is chosen so it
immediately adds useful words, and every lesson ends with sentences the child can read with only what has been taught.

**Every strand, every lesson.** In line with the IES guide's recommendations, each lesson combines:

1. *Phonemic awareness* (oral, heard not read): first and last sounds, rhymes, counting phonemes, deleting a sound.
   Counting is always by phoneme (*ship* has 3 sounds, *box* has 4).
2. *Explicit grapheme–phoneme teaching* with a key word and articulation tip.
3. *Blending* (read words sound by sound) and *segmenting/spelling* (encode words from their sounds).
4. *Word chains* (Word Lab): change, add or remove one sound to make the next word, which builds full alphabetic
   mapping instead of guessing from the first letter.
5. *Irregular (heart) words*, taught with the regular part decoded and only the irregular part learned by heart.
6. *Vocabulary*: short, concrete meanings for less familiar words.
7. *Connected text, fluency and comprehension*: decodable sentences checked by a picture choice or question that can
   only be answered by reading (pictures are shown after reading; questions are about the text), a read-and-do
   instruction, and decodable mini-books.
8. *Transfer*: real words never practised before and invented "alien" words, so the app can tell decoding from
   memorised word shapes.

**Cumulative and spiralled.** Sentences reuse earlier patterns and heart words. Review lessons (13, the blend
lessons 37–41, and 105) and the spaced review in the app bring old skills back.

**Kind and child-paced.** Feedback models the right answer and retries later on a different item. There are no
timers, lives or penalties.

## Lesson table

### First sounds and short vowels (lessons 1–20)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 1 | s, a, t, p | s → /s/ (`s:s`); a → /a/ (`a:ae`); t → /t/ (`t:t`); p → /p/ (`p:p`) | — | Blend and spell two- and three-sound words: at, sat, tap. |
| 2 | i | i → /i/ (`i:ih`) | a | First sentences with the heart word a. |
| 3 | n | n → /n/ (`n:n`) | I |  |
| 4 | m | m → /m/ (`m:m`) | the |  |
| 5 | d | d → /d/ (`d:d`) | is |  |
| 6 | o | o → /o/ (`o:aa`, `o:ao`) | to |  |
| 7 | g | g → /g/ (`g:g`) | of |  |
| 8 | c | c → /k/ (`c:k`) | — |  |
| 9 | k | k → /k/ (`k:k`) | was |  |
| 10 | ck | ck → /k/ (`ck:k`) | no | Two letters can make one sound. |
| 11 | e | e → /e/ (`e:eh`) | he, she, we, me, be |  |
| 12 | u | u → /u/ (`u:ah`) | you |  |
| 13 | Short vowel review | — (review) | little | Tell a, e, i, o and u apart in the middle of words: pat, pet, pit, pot, putt. |
| 14 | r | r → /r/ (`r:r`) | said |  |
| 15 | h | h → /h/ (`h:hh`) | are |  |
| 16 | b | b → /b/ (`b:b`) | do |  |
| 17 | f | f → /f/ (`f:f`) | have |  |
| 18 | l | l → /l/ (`l:l`) | they |  |
| 19 | ff, ll, ss | ff → /f/ (`ff:f`); ll → /l/ (`ll:l`); ss → /s/ (`ss:s`) | all | The floss rule: double f, l, s after a short vowel. |
| 20 | -s endings | -s → /s/ (`+s:s`); -s → /z/ (`+s:z`); s → /z/ (`s:z`) | go, so | Plurals and verbs with -s. |

### More consonants and digraphs (lessons 21–36)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 21 | j | j → /j/ (`j:jh`) | put |  |
| 22 | v | v → /v/ (`v:v`) | give, live |  |
| 23 | w | w → /w/ (`w:w`) | were, what |  |
| 24 | x | x → /ks/ (`x:k+s`) | there, where |  |
| 25 | y | y → /y/ (`y:y`) | my, by |  |
| 26 | z, zz | z → /z/ (`z:z`); zz → /z/ (`zz:z`) | come, some |  |
| 27 | qu | qu → /kw/ (`qu:k+w`) | one, two |  |
| 28 | sh | sh → /sh/ (`sh:sh`) | want | Digraphs: two letters, one sound. |
| 29 | ch | ch → /ch/ (`ch:ch`) | from |  |
| 30 | th | th → /th/ quiet (`th:th`); th → /th/ voiced (`th:dh`) | could, would, should |  |
| 31 | ng | ng → /ng/ (`ng:ng`) | your |  |
| 32 | nk | n (in nk) → /ng/ (`n:ng`) | look |  |
| 33 | wh | wh → /w/ (`wh:w`) | who, why |  |
| 34 | -ed endings | -ed → /t/ (`+ed:t`); -ed → /d/ (`+ed:d`); -ed → /id/ (`+ed:ih+d`, `+ed:ax+d`) | walk, talk | Past tense with -ed. |
| 35 | -ing endings | -ing → /ing/ (`+ing:ih+ng`) | very |  |
| 36 | tch | tch → /ch/ (`tch:ch`) | many, any |  |

### Consonant blends and longer words (lessons 37–43)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 37 | Final blends | — (review) | again | Ending blends: lamp, desk, best, hand, jump. Each letter keeps its sound. |
| 38 | s blends | — (review) | because | Starting blends: stop, spot, snap, skip, swim. |
| 39 | l blends | — (review) | friend | Starting blends: flag, clap, plan, slip, glad. |
| 40 | r blends | — (review) | about | Starting blends: frog, crab, drip, trip, grin. |
| 41 | Three-letter blends | — (review) | through | str, spl, scr, spr: strap, splash, scrub. |
| 42 | Compound words | — (review) | people | Two small words make one: sunset, bathtub. |
| 43 | Two-syllable words | vowel in a quiet beat → /uh/ (schwa) (`a:ax`, `e:ax`, `i:ax`, `o:ax`, `u:ax`, `e:ih`) | water | Split between two consonants: rab-bit, nap-kin. |

### Silent e and long vowels (lessons 44–54)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 44 | a_e | a_e → /ay/ (`a_e:ey`) | eye |  |
| 45 | i_e | i_e → /ie/ (`i_e:ay`) | once |  |
| 46 | o_e | o_e → /oa/ (`o_e:ow`) | done |  |
| 47 | u_e | u_e → /yoo/ or /oo/ (`u_e:y+uw`, `u_e:uw`) | gone |  |
| 48 | e_e | e_e → /ee/ (`e_e:iy`) | only |  |
| 49 | Soft c | c (before e, i, y) → /s/ (`c:s`) | other |  |
| 50 | Soft g and dge | g (before e, i, y) → /j/ (`g:jh`); dge → /j/ (`dge:jh`) | mother, brother |  |
| 51 | Open syllables | o → /oa/ (long) (`o:ow`); e → /ee/ (long) (`e:iy`); i → /ie/ (long) (`i:ay`) | father |  |
| 52 | y says /ie/ | y → /ie/ (`y:ay`) | laugh |  |
| 53 | y says /ee/ | y → /ee/ (`y:iy`) | busy |  |
| 54 | -le | -le → /ul/ (`le:ax+l`) | early |  |

### Vowel teams (lessons 55–63)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 55 | ai | ai → /ay/ (`ai:ey`) | great |  |
| 56 | ay | ay → /ay/ (`ay:ey`) | say, says |  |
| 57 | ee | ee → /ee/ (`ee:iy`) | been |  |
| 58 | ea says /ee/ | ea → /ee/ (`ea:iy`) | sure |  |
| 59 | ea says /e/ | ea → /e/ (`ea:eh`) | word, work |  |
| 60 | oa | oa → /oa/ (`oa:ow`) | toward |  |
| 61 | ow says /oa/ | ow → /oa/ (`ow:ow`) | know |  |
| 62 | oe and ie | oe → /oa/ (`oe:ow`); ie → /ie/ (`ie:ay`) | does, shoe |  |
| 63 | igh | igh → /ie/ (`igh:ay`) | buy |  |

### R-controlled vowels (lessons 64–69)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 64 | ar | ar → /ar/ (`ar:aa+r`) | heart |  |
| 65 | or and ore | or → /or/ (`or:ao+r`); ore → /or/ (`ore:ao+r`) | door, floor |  |
| 66 | er | er → /er/ (`er:er`) | earth |  |
| 67 | ir and ur | ir → /er/ (`ir:er`); ur → /er/ (`ur:er`) | learn |  |
| 68 | air and are | air → /air/ (`air:eh+r`); are → /air/ (`are:eh+r`) | their |  |
| 69 | ear and eer | ear → /eer/ (`ear:ih+r`, `ear:iy+r`); eer → /eer/ (`eer:ih+r`, `eer:iy+r`) | bear, pear |  |

### Other vowel patterns (lessons 70–80)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 70 | oo says /oo/ | oo → /oo/ long (`oo:uw`) | move |  |
| 71 | oo says /u/ | oo → /oo/ short (`oo:uh`) | push, pull, full |  |
| 72 | ou | ou → /ow/ (`ou:aw`) | country |  |
| 73 | ow says /ow/ | ow → /ow/ (`ow:aw`) | touch |  |
| 74 | oi and oy | oi → /oy/ (`oi:oy`); oy → /oy/ (`oy:oy`) | young |  |
| 75 | au and aw | au → /aw/ (`au:ao`, `au:aa`); aw → /aw/ (`aw:ao`, `aw:aa`) | caught, bought |  |
| 76 | ew and ue | ew → /oo/ (`ew:uw`, `ew:y+uw`); ue → /oo/ (`ue:uw`, `ue:y+uw`) | though |  |
| 77 | al and a after w | al → /aw/ (`al:ao`); a → /aw/ (`a:ao`, `a:aa`) | warm |  |
| 78 | o says /u/ | o → /u/ (`o:ah`) | nothing |  |
| 79 | Silent letters kn, wr, mb | kn → /n/ (`kn:n`); wr → /r/ (`wr:r`); mb → /m/ (`mb:m`) | listen |  |
| 80 | ph | ph → /f/ (`ph:f`) | island |  |

### Morphology (lessons 81–90)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 81 | -es endings | -es → /iz/ (`+es:ih+z`, `+es:ax+z`) | ocean |  |
| 82 | Doubling before endings | doubled consonant → same sound (`bb:b`, `dd:d`, `gg:g`, `mm:m`, `nn:n`, `pp:p`, `rr:r`, `tt:t`) | machine |  |
| 83 | Drop the e before endings | — (review) | half | hope, hoping, hoped: drop the e, keep the long vowel. |
| 84 | y changes to i | -ies → /eez/ or /ize/ (`+es:z`) | piece |  |
| 85 | -er and -est | — (review) | enough | Compare things: fast, faster, fastest. |
| 86 | Prefix un- | — (review) | above | un- means not: unhappy, unpack. |
| 87 | Prefix re- | — (review) | build | re- means again: redo, retell. The e in re- says its name, as in me. |
| 88 | -ful and -less | — (review) | beautiful | -ful means full of, -less means without: helpful, helpless. |
| 89 | -ly | — (review) | usually | -ly tells how: quickly, slowly. |
| 90 | -ness and -ment | — (review) | science |  |

### Bigger words (lessons 91–105)

| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |
| --- | --- | --- | --- | --- |
| 91 | Open and closed syllables | vowel at a syllable end → long vowel (`a:ey`, `u:y+uw`, `u:uw`) | animal |  |
| 92 | -tion | -tion → /shun/ (`tion:sh+ax+n`) | question |  |
| 93 | -sion | -sion → /zhun/ or /shun/ (`sion:zh+ax+n`, `sion:sh+ax+n`) | television |  |
| 94 | -ture | -ture → /cher/ (`ture:ch+er`) | adventure |  |
| 95 | Schwa in longer words | — (review) | banana | Many long words have a lazy /uh/ beat: a-bout, a-gain. |
| 96 | ei and eigh | ei → /ay/ or /ee/ (`ei:ey`, `ei:iy`); eigh → /ay/ (`eigh:ey`) | weird |  |
| 97 | ey | ey → /ay/ or /ee/ (`ey:ey`, `ey:iy`) | money |  |
| 98 | ie says /ee/ | ie → /ee/ (`ie:iy`) | field |  |
| 99 | ui and ou say /oo/ | ui → /oo/ (`ui:uw`); ou → /oo/ (`ou:uw`) | group |  |
| 100 | Prefixes dis-, mis-, pre- | — (review) | different | dis- and mis- change meaning: dislike, misspell. |
| 101 | -able and -ible | — (review) | vegetable |  |
| 102 | -er and -or people | -or → /er/ (`or:er`) | doctor |  |
| 103 | ar and or in longer words | ar → /er/ (`ar:er`) | calendar |  |
| 104 | Three-syllable words | — (review) | dinosaur | Break long words into beats: fan-tas-tic. |
| 105 | Review: reading long words | — (review) | library | Mixed review of every pattern. |

## How the units map to the references

The broad order matches the progression common to systematic phonics programmes and described in the IES guide:
single letter sounds with short vowels → consonant digraphs and simple suffixes → blends and two-syllable words →
long vowels with silent e → vowel teams → r-controlled and other vowel patterns → morphology (prefixes, suffixes) →
multi-syllable words. Within that frame:

| Unit | Lessons | Corresponds to | Deliberate choices |
| --- | --- | --- | --- |
| First sounds and short vowels | 1–20 | The opening alphabet units of systematic phonics (short vowels with high-frequency consonants, ck, the doubled-consonant "floss" spelling, plural -s). | We start with **s, a, t, p** (then i, n, m, d) rather than UFLI's opening letters, because these few letters already make many words and the first sentence (*Pat sat.*). Short vowels are spread out (a, i, o, e, u) and contrasted in review lesson 13. **o** is taught with two keys, `o:aa` and `o:ao`, because in many US accents *dog*, *on* and *hot* use the same or very similar vowel: both are accepted as "short o". **c** (`c:k`) comes before **k**, and **ck** follows. The **-s** ending (lesson 20) introduces `s:z` (*is*, *has*, *dogs*) at the same time. |
| More consonants and digraphs | 21–36 | The remaining single consonants (j, v, w, x, y, z, qu) and the digraphs sh, ch, th, ng, wh, tch, with nk, -ed and -ing. | **x** is one grapheme for two phonemes (`x:k+s`), so *box* has four sounds. **th** is taught voiced and unvoiced together. The **n** in **nk** is a separate key (`n:ng`) because it says /ng/. **-ed** (three pronunciations) and **-ing** come early (34–35) so stories can be told in the past and present. |
| Consonant blends and longer words | 37–43 | Blend units and the first syllable division. | Blends add no new graphemes: each letter keeps its sound, so blends such as *stop* and *frog* are readable from the earlier lessons; these lessons give explicit practice and longer blends (str, spl, scr). **Schwa** is introduced only here, with two-syllable words (`a:ax`, `e:ax`…, lesson 43), because it only occurs in unstressed syllables. |
| Silent e and long vowels | 44–54 | Vowel–consonant–e, soft c and g, open syllables, y as a vowel, final -le. | Split digraphs are stored as one token (`a_e`) at the vowel. Soft c and g come after VCe so that *ice*, *page* and *cage* are readable. |
| Vowel teams | 55–63 | Long-vowel teams (ai, ay, ee, ea, oa, ow, oe, ie, igh). | Both sounds of **ea** are taught (lesson 58 /ee/, 59 /e/) so readers learn to try a second sound. |
| R-controlled vowels | 64–69 | ar, or/ore, er, ir/ur, air/are, ear/eer. | ear/eer accept both US realisations (`ih+r` and `iy+r`). |
| Other vowel patterns | 70–80 | oo (two sounds), ou/ow, oi/oy, au/aw, ew/ue, al, o as /u/, silent letters, ph. | au/aw accept both `ao` and `aa`, matching US accents with and without the cot–caught merger. |
| Morphology | 81–90 | Inflectional endings with spelling changes, comparatives, common prefixes and suffixes. | Spelling rules (doubling, drop the e, y to i) are taught as rules for adding endings, with the doubled letters as new keys. |
| Bigger words | 91–105 | Advanced syllable types, -tion, -sion, -ture, schwa in long words, less common spellings, Latin-derived suffixes, three-syllable words. | Ends with a mixed review of long words. |

### Heart-word schedule

Each lesson introduces at most a few high-frequency irregular words (the **Tricky words** column). They are chosen for
when the sentences need them: *a* (2) and *I* (3) so the first sentences work; *the* (4), *is* (5), *to* (6) and
*of* (7) because they are the most frequent words in English text; then pronouns and common verbs (*he, she, we, me,
be* at 11; *you* 12; *said* 14; *are* 15; *have* 17; *they* 18). Many are only **temporarily** irregular: *she*
uses only taught keys once sh (28) and open-syllable e (51) are taught, *they* once th (30) and ey (97) are, and *my*
and *by* once y says /ie/ (52). Others stay
irregular for good (*one*, *two*, *said*, *of*). In every lesson the app shows the heart word with its regular letters
decoded and only the **heart part** (the irregular letters) to learn by heart, with a one-line note
(for example *said*: the heart part is `ai`, which says /e/ here).

## How decodability and heart words are enforced

- `reading/lexicon/*.tsv` splits every word into grapheme–phoneme tokens (`ship  sh.sh i.ih p.p`).
- A word is **decodable at lesson n** if every token's skill key has been taught by lesson n, or it is a tricky word
  introduced by lesson n. Irregular parts of heart words use mappings the curriculum never teaches (`said  s.s ai.eh
  d.d`), so the word cannot become "decodable" by accident.
- `node scripts/reading.mjs lint` (and `check`, run by `npm test`) rejects any lesson, book or adventure that asks a
  child to read a word that is not decodable at that point, including names, question options, Read and Reveal text
  and mini-book pages. Unknown words are errors, never guesses.
- Lesson files must list exactly the curriculum's tricky words for that lesson, each with a heart part that occurs in
  the word. Blend lists must practise the lesson's new keys; Word Lab chains must change one sound at a time; transfer
  words must not have been practised in this or any earlier lesson; alien words must use taught keys only and must not
  be real words; oral count-sounds answers are checked against the lexicon's phoneme count.
- See `README.md` for the file formats and the editorial checklist.

## Regenerating the table

The lesson table is generated from `reading/curriculum.json` with a short Node script that groups lessons by `unit`
and prints, for each lesson, its number, title, each skill as `grapheme → sound (keys)`, its tricky words and focus.

Run it from the repository root and paste the output over the "Lesson table" section:

```js
// Prints the lesson table for reading/CURRICULUM.md from reading/curriculum.json.
const c = require('./reading/curriculum.json');
const esc = s => String(s).replace(/\|/g, '\\|');
let unit = null, out = [];
for (const l of c.lessons) {
  if (l.unit !== unit) {
    unit = l.unit;
    const ls = c.lessons.filter(x => x.unit === unit);
    out.push('', `### ${unit} (lessons ${ls[0].n}–${ls[ls.length - 1].n})`, '',
      '| n | Title | New grapheme → phoneme (skill keys) | Tricky words | Focus |', '| --- | --- | --- | --- | --- |');
  }
  const maps = l.skills.map(s => `${esc(s.grapheme)} → ${esc(s.sound)} (${s.keys.map(k => '`' + k + '`').join(', ')})`).join('; ') || '— (review)';
  out.push(`| ${l.n} | ${esc(l.title)} | ${maps} | ${l.tricky.map(esc).join(', ') || '—'} | ${esc(l.focus || '')} |`);
}
console.log(out.join('\n'));
```
