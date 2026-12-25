// model.js — a small text model that guesses whose thinking is in a message.
//
// It looks at short letter patterns ("is m", "써줘") and adds up a weight for
// each one. The weights come from training/train.py; training/letters.py does
// the same letter counting, and tests/model.test.js checks that both agree.
// No Chrome APIs, no network.
import DATA from "./model-data.js";

const LONGEST = 4;
const MAX_CHARS = 300;
const LONG = [150, 500, 1500]; // one extra number for each of these lengths the message passes
const LONG_VALUE = 0.5;
const ROW = DATA.size + LONG.length;
const bytes = Uint8Array.from(atob(DATA.weights), (c) => c.charCodeAt(0));
const WEIGHTS = new Int8Array(bytes.buffer);
const encoder = new TextEncoder();

function slot(pattern) {
  let h = 2166136261;
  for (const byte of encoder.encode(pattern)) h = Math.imul(h ^ byte, 16777619) >>> 0;
  return h % DATA.size;
}

/** Counts of each letter pattern, scaled to length 1, then the length: a Map of slot -> value. */
function vector(text, chars) {
  const counts = new Map();
  const start = [...String(text || "").normalize("NFC")].slice(0, MAX_CHARS).join("").toLowerCase();
  for (const word of start.split(/[ \t\r\n\u00a0\u3000]+/)) {
    if (!word) continue;
    const padded = [" ", ...word, " "];
    for (let n = 1; n <= LONGEST; n++) {
      for (let i = 0; i + n <= padded.length; i++) {
        const s = slot(padded.slice(i, i + n).join(""));
        counts.set(s, (counts.get(s) || 0) + 1);
      }
    }
  }
  const length = Math.hypot(...counts.values()) || 1;
  for (const [s, c] of counts) counts.set(s, c / length);
  LONG.forEach((n, i) => { if (chars > n) counts.set(DATA.size + i, LONG_VALUE); });
  return counts;
}

/**
 * How likely each label is, e.g. { chore: 0.1, mine: 0.7, outsourced: 0.2 }.
 * `chars` is the full length, because only the start of a long message is kept.
 */
export function guess(text, chars = [...String(text || "")].length) {
  const v = vector(text, chars);
  const scores = DATA.labels.map((_, row) => {
    let z = DATA.bias[row];
    for (const [s, value] of v) z += WEIGHTS[row * ROW + s] * DATA.scale * value;
    return z;
  });
  const top = Math.max(...scores);
  const odds = scores.map((z) => Math.exp(z - top));
  const total = odds.reduce((a, b) => a + b, 0);
  return Object.fromEntries(DATA.labels.map((label, i) => [label, odds[i] / total]));
}
