#!/usr/bin/env python3
"""Learn to Read lexicon builder: aligns spellings with CMUdict pronunciations into
grapheme.phoneme tokens, the unit the decodability checker counts as a taught skill.

  pip install cmudict wordfreq english-words           # authoring tools only; CI never runs this script
  python3 scripts/reading-lexicon.py base [N]         rebuild reading/lexicon/base.tsv from the top N words
  python3 scripts/reading-lexicon.py show word ...    print alignments (does not write)
  python3 scripts/reading-lexicon.py add FILE word ...  append alignments to reading/lexicon/FILE.tsv

Token format: grapheme.phones, phones joined by '+', e.g.  c.k a_e.ey (cake),  ar.aa+r (car),
+ed.ih+d (landed), e. (silent final e). A split digraph token a_e sits at the vowel; its 'e' is implied.
Phones are lower-case ARPAbet without stress; unstressed AH is 'ax' (schwa), 'y+uw' is the long u in cute.
Words the aligner cannot explain are skipped, never guessed. Review new entries before use."""
import re
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
import os
LEX = (Path(os.environ['READING_SRC']).resolve() if os.environ.get('READING_SRC') else ROOT / 'reading') / 'lexicon'

# grapheme -> allowed phone sequences (space-separated ARPAbet). '' = silent.
G = {
  'b': ['b'], 'bb': ['b'], 'c': ['k', 's'], 'cc': ['k', 'k s'], 'ch': ['ch', 'k', 'sh'], 'ck': ['k'],
  'd': ['d'], 'dd': ['d'], 'dge': ['jh'], 'f': ['f'], 'ff': ['f'], 'g': ['g', 'jh'], 'gg': ['g'],
  'gh': ['g'], 'gn': ['n'], 'h': ['hh'], 'j': ['jh'], 'k': ['k'], 'kn': ['n'], 'l': ['l'], 'll': ['l'],
  'm': ['m'], 'mm': ['m'], 'mb': ['m'], 'n': ['n', 'ng'], 'nn': ['n'], 'ng': ['ng', 'ng g'], 'p': ['p'], 'pp': ['p'],
  'ph': ['f'], 'qu': ['k w'], 'r': ['r'], 'rr': ['r'], 's': ['s', 'z', 'zh', 'sh'], 'ss': ['s', 'sh'],
  'sh': ['sh'], 't': ['t', 'ch'], 'tt': ['t'], 'tch': ['ch'], 'th': ['th', 'dh'], 'v': ['v'], 'w': ['w'],
  'wh': ['w', 'hh'], 'wr': ['r'], 'x': ['k s', 'g z', 'z'], 'y': ['y', 'iy', 'ay', 'ih'], 'z': ['z'], 'zz': ['z'],
  'tion': ['sh ax n'], 'sion': ['zh ax n', 'sh ax n'], 'ture': ['ch er'], 'le': ['ax l'],
  'a': ['ae', 'ey', 'aa', 'ax', 'ao', 'eh', 'ih'], 'e': ['eh', 'iy', 'ax', 'ih'],
  'i': ['ih', 'ay', 'iy', 'ax'], 'o': ['aa', 'ow', 'ah', 'ax', 'uw', 'ao', 'uh'], 'u': ['ah', 'uw', 'y uw', 'uh', 'ax', 'ih'],
  'ai': ['ey'], 'ay': ['ey'], 'ee': ['iy'], 'ea': ['iy', 'eh', 'ey'], 'oa': ['ow'], 'oe': ['ow'],
  'ow': ['ow', 'aw'], 'ou': ['aw', 'uw', 'ah', 'ax'], 'oo': ['uw', 'uh'], 'oi': ['oy'], 'oy': ['oy'],
  'au': ['ao', 'aa'], 'aw': ['ao', 'aa'], 'ew': ['uw', 'y uw'], 'ue': ['uw', 'y uw'], 'ui': ['uw'],
  'ie': ['ay', 'iy'], 'igh': ['ay'], 'eigh': ['ey'], 'ei': ['ey', 'iy'], 'ey': ['ey', 'iy'], 'al': ['ao'],
  'ar': ['aa r', 'er'], 'or': ['ao r', 'er'], 'ore': ['ao r'], 'er': ['er'], 'ir': ['er'], 'ur': ['er'],
  'ear': ['ih r', 'iy r', 'er'], 'eer': ['ih r', 'iy r'], 'air': ['eh r'], 'are': ['eh r'],
  'oar': ['ao r'], 'our': ['aw er', 'ao r', 'aw r'],
}
SPLIT = {'a': ['ey'], 'e': ['iy'], 'i': ['ay'], 'o': ['ow'], 'u': ['y uw', 'uw']}
NOT_INFLECTED = set('this thus bus gas yes plus us his has was is its does goes'.split())
SUFFIXES = [('ing', ['ih ng']), ('es', ['ih z', 'ax z']), ('ed', ['t', 'd', 'ih d', 'ax d']), ('s', ['s', 'z'])]
# Prefer the commonest reading when several alignments fit: lower cost wins.
RARE = {('a', 'aa'), ('a', 'ao'), ('a', 'eh'), ('a', 'ih'), ('e', 'ih'), ('i', 'iy'), ('o', 'uw'), ('o', 'ao'), ('o', 'uh'),
        ('u', 'ih'), ('s', 'zh'), ('s', 'sh'), ('ss', 'sh'), ('t', 'ch'), ('ch', 'sh'), ('ch', 'k'), ('ou', 'ah')}


def phones(pron):
    out = []
    for p in pron:
        base = re.sub(r'\d', '', p).lower()
        if base == 'ah' and p.endswith('0'):
            base = 'ax'
        out.append(base)
    # Merge Y UW into the single long-u phone sequence handled by u/u_e/ew/ue.
    return out


def align(word, ph):
    """Return a list of tokens or None. ph: list of phones."""
    word = word.lower()
    if not re.fullmatch(r"[a-z]+", word):
        return None
    best = None

    @lru_cache(None)
    def go(i, j, pending_e):
        # pending_e: index of a silent e owed by a split digraph (or -1)
        if i == len(word):
            return (0, ()) if j == len(ph) and pending_e < 0 else None
        if i == pending_e:
            if word[i] != 'e':
                return None
            return go(i + 1, j, -1)
        results = []
        for size in (4, 3, 2, 1):
            g = word[i:i + size]
            if len(g) < size or g not in G:
                continue
            if g == 'le' and i + 2 != len(word):
                continue
            for seq in G[g]:
                parts = seq.split()
                if ph[j:j + len(parts)] == parts:
                    nxt = go(i + size, j + len(parts), pending_e)
                    if nxt is not None:
                        cost = nxt[0] + (2 if (g, seq) in RARE else 0) + (0 if size > 1 else 0.1)
                        results.append((cost, ((g, seq),) + nxt[1]))
        # split digraph: vowel, one consonant grapheme, then e
        c = word[i]
        if c in SPLIT and pending_e < 0:
            for cons in (1, 2):
                k = i + 1 + cons
                if k < len(word) and word[k] == 'e' and all(ch not in 'aeiouy' for ch in word[i + 1:k]):
                    for seq in SPLIT[c]:
                        parts = seq.split()
                        if ph[j:j + len(parts)] == parts:
                            nxt = go(i + 1, j + len(parts), k)
                            if nxt is not None:
                                results.append((nxt[0] - 0.5, ((c + '_e', seq),) + nxt[1]))
        # silent final e (have, give, love) or silent h/gh/l(k)/b in a few common words
        if c == 'e' and i == len(word) - 1:
            nxt = go(i + 1, j, pending_e)
            if nxt is not None:
                results.append((nxt[0] + 3, (('e', ''),) + nxt[1]))
        if c in 'hlbtwu' and i > 0:
            nxt = go(i + 1, j, pending_e)
            if nxt is not None:
                results.append((nxt[0] + 4, ((c, ''),) + nxt[1]))
        return min(results) if results else None

    r = go(0, 0, -1)
    return list(r[1]) if r else None


def fmt(tokens):
    return ' '.join(g + '.' + '+'.join(seq.split()) for g, seq in tokens)


def with_suffix(word, ph, cmu):
    """Mark a trailing inflection as a +suffix token when the base word is known."""
    for suf, seqs in SUFFIXES:
        if not word.endswith(suf) or len(word) - len(suf) < 3 or word in NOT_INFLECTED:
            continue
        stem = word[:-len(suf)]
        stems = [stem]
        if suf in ('ed', 'ing', 'es'):
            stems += [stem + 'e']
            if len(stem) > 2 and stem[-1] == stem[-2]:
                stems += [stem[:-1]]
            if stem.endswith('i'):
                stems += [stem[:-1] + 'y']
        for seq in seqs:
            parts = seq.split()
            if ph[-len(parts):] != parts:
                continue
            base_ph = ph[:-len(parts)]
            for s in stems:
                if s in cmu:
                    t = align(stem, base_ph)
                    if t:
                        return t + [('+' + suf, seq)]
    return None


def entries(word, cmu):
    out = []
    for pron in cmu.get(word, [])[:2]:
        ph = phones(pron)
        t = with_suffix(word, ph, cmu) or align(word, ph)
        if t:
            line = fmt(t)
            if line not in out:
                out.append(line)
    return out


# Kept out of the generated base so authors never see them suggested. Content can still add a word explicitly.
BLOCK = set('''sex sexy sexual kill killed killing kills dead die died dies death gun guns drug drugs beer wine drunk hell damn
god shit fuck bitch ass asses porn nazi rape suicide murder bomb bombs weapon weapons slave slaves war wars blood cancer
dick cock tit tits piss pissed crap slut whore bastard fag gay lesbian retard nude naked booze vodka whisky whiskey
cigarette cigarettes smoke smoking jew muslim christian islam penis vagina breast breasts boob boobs butt kiss kissed
sexy hate hated stupid idiot dumb fat ugly'''.split())


def main():
    import cmudict
    cmu = cmudict.dict()
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'show'
    if cmd == 'base':
        import wordfreq
        n = int(sys.argv[2]) if len(sys.argv) > 2 else 12000
        from english_words import get_english_words_set
        common = {w for w in get_english_words_set(['web2'], lower=False, alpha=True) if w.islower()}
        ranked = [w for w in wordfreq.top_n_list('en', n) if re.fullmatch('[a-z]+', w) and w not in BLOCK
                  and (w in common or len(w) <= 2 or w.endswith(('s', 'ed', 'ing')))]
        rank = {}
        for i, w in enumerate(ranked):
            rank.setdefault(w, i + 1)
        LEX.mkdir(parents=True, exist_ok=True)
        lines, skipped = [], 0
        for w in sorted(rank):
            e = entries(w, cmu)
            if not e:
                skipped += 1
            for x in e:
                lines.append(w + '\t' + x + '\t' + str(rank[w]))
        (LEX / 'base.tsv').write_text('# word<TAB>tokens<TAB>frequency rank  (generated by scripts/reading-lexicon.py base; put corrections in overrides.tsv)\n' + '\n'.join(lines) + '\n')
        print(f'{len(lines)} entries, {skipped} words skipped (not in CMUdict or not alignable).')
    elif cmd == 'show':
        for w in sys.argv[2:]:
            print(w, '|', ' || '.join(entries(w.lower(), cmu)) or '(no alignment)')
    elif cmd == 'add':
        target = LEX / (sys.argv[2] + '.tsv')
        existing = target.read_text() if target.exists() else ''
        added = []
        for w in sys.argv[3:]:
            for x in entries(w.lower(), cmu):
                line = w.lower() + '\t' + x
                if line not in existing:
                    added.append(line)
            if not entries(w.lower(), cmu):
                print('No alignment for', w, '- add it by hand to', target.name)
        with target.open('a') as f:
            for line in added:
                f.write(line + '\n')
        print('\n'.join(added))


if __name__ == '__main__':
    main()
