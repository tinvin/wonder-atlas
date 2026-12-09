"""Speech-only pronunciation overrides for Kokoro Heart.

Candidate entries are deliberately inactive until auditioned in isolation and
sentence context. Canonical text is never mutated by this module.
"""
import json
import os
from pathlib import Path
import re
import sys
import unittest

VERSION = 1
# (canonical name, Kokoro English phonemes, listening review approved)
ENTRIES = (
    ("Cassini", "kəˈsini", True),
    ("Enceladus", "ɛnˈsɛlədəs", True),
    ("Cassiopeia", "ˌkæsiəˈpiə", True),
    ("Sirius", "ˈsɪɹiəs", True),
    ("Etna", "ˈɛtnə", False),
    ("Masada", "məˈsɑdə", True),
    ("Guelph", "ɡwɛlf", True),
    ("Kenilworth", "ˈkɛnɪlwɚθ", True),
    ("Bohemia", "boʊˈhimiə", True),
    ("Hussites", "ˈhʌsaɪts", True),
    ("Hussite", "ˈhʌsaɪt", True),
    ("Appian", "ˈæpiən", True),
    ("Bessemer", "ˈbɛsəmɚ", True),
    ("Sundback", "ˈsʌndbæk", True),
)

def load_entries():
    path = os.environ.get("ATLAS_PRONUNCIATION_FILE")
    if not path:
        return ENTRIES
    overrides = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(overrides, list) or any(
        not isinstance(entry, list) or len(entry) != 3 or
        not all(isinstance(value, str) and value for value in entry[:2]) or
        not isinstance(entry[2], bool) for entry in overrides
    ):
        raise ValueError("Invalid pronunciation overrides.")
    return (*overrides, *ENTRIES)


def resolve(text, entries=None, *, audition=False):
    """Return ordinary text and tagged phoneme spans, or the original text."""
    if entries is None:
        entries = load_entries()
    selected = sorted(
        ((name, spoken) for name, spoken, approved in entries
         if approved or audition),
        key=lambda pair: (-len(pair[0]), pair[0].casefold()),
    )
    if not selected:
        return text

    def pattern(name):
        return "".join(
            "['’]" if char in "'’" else r"(?:[-‐‑]|\s+)" if char in "-‐‑"
            else r"\s+" if char.isspace() else re.escape(char)
            for char in name
        )

    alternatives = "|".join(
        "(?P<n" + str(i) + ">" + pattern(name) + ")"
        for i, (name, _) in enumerate(selected)
    )
    matcher = re.compile(
        r"(?<!\w)(?:" + alternatives + r")(?P<possessive>['’]s)?(?!\w)",
        re.IGNORECASE,
    )
    parts = []
    cursor = 0
    for match in matcher.finditer(text):
        name_group = next(i for i in range(len(selected)) if match[f"n{i}"])
        phones = selected[name_group][1]
        if match["possessive"]:
            if phones.endswith(("s", "z", "ʃ", "ʒ", "tʃ", "dʒ")):
                phones += "ɪz"
            else:
                phones += "s" if phones.endswith(("p", "t", "k", "f", "θ")) else "z"
        if match.start() > cursor:
            parts.append(text[cursor:match.start()])
        parts.append({"phonemes": phones})
        cursor = match.end()
    if not parts:
        return text
    if cursor < len(text):
        parts.append(text[cursor:])
    return parts


def phonemize_parts(parts, tokenizer, lang):
    """Convert surrounding prose using the same tokenizer as ordinary clips."""
    output = []
    for part in parts:
        if isinstance(part, str):
            if part[0].isspace():
                output.append(" ")
            output.append(tokenizer.phonemize(part, lang))
            if part[-1].isspace() and part.strip():
                output.append(" ")
        else:
            phones = part["phonemes"]
            if not phones or any(phone not in tokenizer.vocab for phone in phones):
                raise ValueError(f"Unsupported Kokoro phonemes: {phones!r}")
            output.append(phones)
    return "".join(output)


class ResolverTests(unittest.TestCase):
    entries = (("Mira", "short", True),
               ("Mira Vale-Snow", "long", True),
               ("Drum'let", "alien", True),
               ("Finch", "jin", True))

    def test_longest_and_case(self):
        self.assertEqual(resolve("MIRA VALE SNOW, Mira.", self.entries),
                         [{"phonemes": "long"}, ", ", {"phonemes": "short"}, "."])

    def test_punctuation(self):
        self.assertEqual(resolve("Drum’let! Mira's", self.entries),
                         [{"phonemes": "alien"}, "! ", {"phonemes": "shorts"}])

    def test_boundaries(self):
        self.assertEqual(resolve("Finchley preFinch Finch", self.entries),
                         ["Finchley preFinch ", {"phonemes": "jin"}])

    def test_no_cascade(self):
        self.assertEqual(resolve("A", (("A", "B", True), ("B", "C", True))),
                         [{"phonemes": "B"}])

    def test_phoneme_boundary_spacing(self):
        class Tokenizer:
            vocab = "jin"

            def phonemize(self, text, lang):
                return text.strip()

        parts = resolve("Ask Finch, then Finch again.", self.entries)
        self.assertEqual(phonemize_parts(parts, Tokenizer(), "en-us"),
                         "Ask jin, then jin again.")

    def test_unapproved(self):
        for name, phones, approved in ENTRIES:
            with self.subTest(name=name):
                if not approved:
                    self.assertEqual(resolve(name), name)
                self.assertEqual(resolve(name, audition=True), [{"phonemes": phones}])


if __name__ == "__main__":
    if sys.argv[1:] == ["resolve"]:
        json.dump([resolve(text) for text in json.load(sys.stdin)], sys.stdout)
    else:
        unittest.main()
