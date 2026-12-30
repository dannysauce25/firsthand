// look.js — which of the three flea market looks to wear. Cool water looks
// soft, warm water plain and loud, hot water a mess. Pure logic, unit tested
// in tests/look.test.js.
import { classifyAll, temperature, dayKey, previousDay, endOfDay } from "./temperature.js";

export const ORIGINAL_FROM = 50; // the same steps as waterMood() in quantity.js:
export const MESSY_FROM = 75;    // "getting warm" from 50°, "simmering" from 75°

/** "soft", "original" or "messy" for a temperature() result. No reading yet: soft. */
export function lookFor(temp) {
  if (!temp || temp.warmingUp || temp.temp < ORIGINAL_FROM) return "soft";
  return temp.temp < MESSY_FROM ? "original" : "messy";
}

/**
 * Today's look: the water as it stood at midnight, leaving out labels you've
 * given since. So it changes at most once a day, never while you're labelling.
 * (Changing an old label counts as giving it today.)
 */
export function morningLook(chats, settings, now = Date.now()) {
  const midnight = endOfDay(previousDay(dayKey(now)));
  const asItWas = Object.fromEntries(Object.entries(chats).map(([key, c]) =>
    [key, c.self && c.self.at >= midnight ? { ...c, self: undefined } : c]));
  return lookFor(temperature(classifyAll(asItWas, settings), midnight));
}
