"""Turns a message into numbers: counts of its short letter patterns, plus how long it is.

src/model.js does exactly the same thing in the extension. If you change one,
change the other; tests/model.test.js fails when they disagree.
"""
import re
import unicodedata

import numpy as np

SIZE = 4096      # how many slots the patterns are sorted into
LONGEST = 4      # patterns are 1 to 4 letters long
MAX_CHARS = 300  # only the start of a message is read
LONG = [150, 500, 1500]  # one extra number for each of these lengths the message passes
LONG_VALUE = 0.5


def patterns(text):
    """ "is it" -> " ", "i", "s", " i", "is", "s ", " is", "is ", " is ", ... """
    text = unicodedata.normalize("NFC", text)[:MAX_CHARS].lower()
    for word in re.split("[ \t\r\n\u00a0\u3000]+", text):
        if not word:
            continue
        padded = f" {word} "
        for n in range(1, LONGEST + 1):
            for i in range(len(padded) - n + 1):
                yield padded[i : i + n]


def slot(pattern):
    """FNV-1a hash: a fixed way to turn a pattern into a slot number."""
    h = 2166136261
    for byte in pattern.encode("utf-8"):
        h = ((h ^ byte) * 16777619) & 0xFFFFFFFF
    return h % SIZE


def vector(text, chars=None):
    """`chars` is the full length, for when `text` is only the start of a message."""
    chars = len(text) if chars is None else chars
    counts = np.zeros(SIZE)
    for p in patterns(text):
        counts[slot(p)] += 1
    length = np.linalg.norm(counts)
    letters = counts / length if length else counts
    return np.append(letters, [LONG_VALUE * (chars > n) for n in LONG])
