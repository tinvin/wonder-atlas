"""Shortlist words the narrator may mispronounce, for a cheap model review.

Reads the JSON array from pronunciation-lines.mjs. Keeps proper nouns and rare
words (wordfreq Zipf below the thresholds) that the dictionary, including
ATLAS_PRONUNCIATION_FILE, does not already cover; drops inflections of common
words. Each word gets the phonemes espeak-ng will actually produce (Kokoro's
G2P before dictionary overrides) and one short context, and the list is split
into TSV batches so reviewers read only their own batch.

Run with the Kokoro venv python after `pip install wordfreq` into it:
  python scripts/pronunciation-scan.py lines.json OUT_DIR [--batches 6]
"""
import argparse
import collections
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).parent))
from pronunciation import load_entries  # noqa: E402

WORD = re.compile(r"[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]*[A-Za-zÀ-ÿ]")
SUFFIXES = (("ies", "y"), ("es", ""), ("s", ""), ("ed", ""), ("ed", "e"), ("ing", ""),
            ("ing", "e"), ("ers", ""), ("er", ""), ("ly", ""), ("est", ""))


def shortlist(lines, known, zipf, *, rare=3.3, proper=2.9, plain=2.5):
    seen = collections.defaultdict(list)
    for line in lines:
        for match in WORD.finditer(line):
            seen[re.sub(r"['’]s$", "", match[0])].append((line, match.start()))
    picked = {}
    for word, places in seen.items():
        key = word.casefold()
        if key in known:
            continue
        if key in picked:
            picked[key]["count"] += len(places)
            continue
        score = min(zipf(part) for part in word.split("-") if part)
        acronym = word.isupper()
        if acronym and len(word) < 3:
            continue  # overrides ignore case: "SO" would also change "so"
        if not acronym:
            if word[0].isupper() and score >= proper:
                continue
            if word[0].islower() and (score >= plain or any(
                    word.endswith(end) and len(word) - len(end) >= 3 and
                    zipf(word[:-len(end)] + add) >= rare for end, add in SUFFIXES)):
                continue
        line, at = places[0]
        context = " ".join(line[max(0, at - 45):at + len(word) + 45].split())
        picked[key] = {"word": word, "count": len(places), "zipf": score, "context": context}
    return sorted(picked.values(), key=lambda item: (item["zipf"], -item["count"]))


def espeak():
    import espeakng_loader
    from phonemizer.backend import EspeakBackend
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    EspeakWrapper.set_library(espeakng_loader.get_library_path())
    EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
    backend = EspeakBackend("en-us", with_stress=True)
    return lambda words: [p.strip() for p in backend.phonemize(words)]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("lines", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--batches", type=int, default=6)
    parser.add_argument("--reviewed", type=Path, help="Private JSON array of already-reviewed words")
    args = parser.parse_args()
    from wordfreq import zipf_frequency
    lines = json.loads(args.lines.read_text(encoding="utf-8"))
    known = {entry[0].casefold() for entry in load_entries()}
    if args.reviewed:
        reviewed = json.loads(args.reviewed.read_text(encoding="utf-8"))
        if not isinstance(reviewed, list) or any(not isinstance(word, str) for word in reviewed):
            parser.error("--reviewed must contain a JSON array of words")
        known.update(word.casefold() for word in reviewed)
    items = shortlist(lines, known, lambda word: zipf_frequency(word, "en"))
    for item, phones in zip(items, espeak()([item["word"] for item in items])):
        item["espeak"] = phones
    args.output.mkdir(parents=True, exist_ok=True)
    size = -(-len(items) // args.batches) or 1
    for n in range(0, len(items), size):
        rows = ["word\tcount\tespeak_ipa\tcontext"] + [
            f"{i['word']}\t{i['count']}\t{i['espeak']}\t{i['context']}" for i in items[n:n + size]]
        (args.output / f"batch{n // size}.tsv").write_text("\n".join(rows) + "\n", encoding="utf-8")
    print(f"{len(lines)} lines, {len(items)} candidates in {-(-len(items) // size)} batches in {args.output}")


if __name__ == "__main__":
    main()
