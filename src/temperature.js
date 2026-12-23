// temperature.js — the frog's water temperature, daily summaries, and the
// morning notice text. Pure logic, unit tested in tests/.
//
// Water temperature = a recency-weighted handover rate. Of the recent times a
// task you care about came up, what share did you hand to AI without a first
// try? It is the mean of a Beta posterior over that probability:
//
//   a = A0 + sum(r × m × P(handed over))     r = 2^(-days ago / HALF_LIFE_DAYS)
//   b = B0 + sum(r × m × P(kept))            m = 1 for keep-list chats, KAPPA otherwise
//   temperature = 100 × a / (a + b)
//
// Chores (delegate) are not counted at all, so asking for more chores can't
// cool the water. Neither are chats you haven't labelled: Firsthand asks, it
// doesn't guess. Cooler is better. The reasoning and the literature behind it
// are in the design doc linked from the README. Every constant below is a
// first guess, to be refit with pilot data.

import { TAGS, labelChat, skillLabel } from "./classify.js";
import { t } from "./i18n.js";

export const HALF_LIFE_DAYS = 7;  // last week counts half as much as yesterday
export const KAPPA = 0.3;         // a chat outside the keep-list counts 0.3 of one inside it (a value judgment)
export const PRIOR = { a: 0.6, b: 1.4 }; // weak prior: 30°, worth 2 chats
export const WARMUP_N = 5;        // below this much evidence, show "warming up"
export const APPROX_HALF_WIDTH = 15; // show "≈" when the 80% interval is wider than ±15°

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-12-19" for a timestamp, in the computer's local time zone. */
export function dayKey(ts) {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** The day before a "YYYY-MM-DD" key. */
export function previousDay(key, n = 1) {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d - n, 12).getTime());
}

/** Midnight at the end of a "YYYY-MM-DD" day, local time. */
export function endOfDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d + 1).getTime();
}

/** Every chat with its label attached (tag null = not labelled yet), oldest first. */
export function classifyAll(chats, settings) {
  const list = Object.values(chats).filter((c) => c.firstSendAt);
  return list.map((c) => ({ ...c, result: labelChat(c, settings) })).sort((a, b) => a.firstSendAt - b.firstSendAt);
}

/** Chats whose first message was sent on that day, each with its result attached. */
export function chatsOnDay(chats, settings, day, all = classifyAll(chats, settings)) {
  return all.filter((c) => dayKey(c.firstSendAt) === day);
}

/** How much a chat counts: 1 if it touched a keep-list skill, KAPPA otherwise. */
const chatWeight = (c) => (c.result.skill ? 1 : KAPPA);

/**
 * Water temperature as of `asOf` (a timestamp), from classified chats.
 * Returns null if there are no chats before `asOf`, otherwise
 *   { temp, low, high, n, warmingUp, approx }
 * temp/low/high are degrees (low–high = 80% interval, normal approximation to
 * the Beta posterior); n is the weighted amount of evidence.
 */
export function temperature(classified, asOf) {
  const before = classified.filter((c) => c.firstSendAt < asOf);
  if (before.length === 0) return null;
  let a = PRIOR.a;
  let b = PRIOR.b;
  for (const c of before) {
    const days = (asOf - c.firstSendAt) / DAY_MS;
    if (days > 8 * HALF_LIFE_DAYS) continue; // weight below 0.4%
    const w = Math.pow(2, -days / HALF_LIFE_DAYS) * chatWeight(c);
    a += w * c.result.handover;
    b += w * c.result.kept;
  }
  const mean = a / (a + b);
  const sd = Math.sqrt((a * b) / ((a + b) ** 2 * (a + b + 1)));
  const half = 1.2816 * sd;
  const n = a + b - PRIOR.a - PRIOR.b;
  return {
    temp: Math.round(100 * mean),
    low: Math.round(100 * Math.max(0, mean - half)),
    high: Math.round(100 * Math.min(1, mean + half)),
    n: Math.round(n * 10) / 10,
    warmingUp: n < WARMUP_N,
    approx: 100 * half > APPROX_HALF_WIDTH,
  };
}

/** "–", "Warming up" or "40°" for a temperature() result. Always a plain number (no "≈"). */
export function formatTemp(temp) {
  if (!temp) return "–";
  if (temp.warmingUp) return t("Warming up");
  return `${temp.temp}°`;
}

/** Degrees of change between two temperatures, or null if either can't be read yet. */
export function tempChange(now, before) {
  if (!now || !before || now.warmingUp || before.warmingUp) return null;
  return now.temp - before.temp;
}

/** Counts of each tag, over the chats that have one. */
export function tagCounts(classified) {
  const counts = Object.fromEntries(Object.keys(TAGS).map((t) => [t, 0]));
  for (const c of classified) if (c.result.tag) counts[c.result.tag] += 1;
  return counts;
}

/**
 * Everything the popup and morning notice need about one day. `temp` is the
 * temperature at the end of that day, so it includes earlier days, faded.
 */
export function summarizeDay(chats, settings, day, all = classifyAll(chats, settings)) {
  const list = chatsOnDay(chats, settings, day, all);
  const counts = tagCounts(list);
  // The main cause: the handover tag that added the most heat that day.
  let mainCause = null;
  let mostHeat = 0;
  for (const [tag, info] of Object.entries(TAGS)) {
    if (info.outcome !== "handover") continue;
    const heat = list.filter((c) => c.result.tag === tag).reduce((s, c) => s + chatWeight(c) * c.result.handover, 0);
    if (heat > mostHeat) { mostHeat = heat; mainCause = tag; }
  }
  // Which keep-list skill was offloaded most?
  const offloadedSkills = {};
  for (const c of list) {
    if (c.result.tag === "offload" && c.result.skill) offloadedSkills[c.result.skill] = (offloadedSkills[c.result.skill] || 0) + 1;
  }
  const topSkill = Object.entries(offloadedSkills).sort((a, b) => b[1] - a[1])[0] || null;
  const labelled = list.filter((c) => c.result.tag);
  const handedOver = labelled.filter((c) => TAGS[c.result.tag].outcome === "handover").length;
  return { day, chats: list, count: list.length, labelled: labelled.length, temp: temperature(all, endOfDay(day)), counts, mainCause, topSkill, handedOver };
}

/**
 * Which chats to ask about in the morning check-in: at most `max`, one tap
 * each. Chats about a keep-list skill come first, since they count most, then
 * the ones you spent the most messages on.
 */
export function pickCheckinChats(chats, settings, day, max = 5) {
  return chatsOnDay(chats, settings, day)
    .filter((c) => !c.result.tag && !c.checkinSkipped)
    .sort((a, b) => chatWeight(b) - chatWeight(a) || (b.msgCount || 0) - (a.msgCount || 0) || a.firstSendAt - b.firstSendAt)
    .slice(0, max);
}

const CAUSE_WORDS = {
  offload: "{n} of {total} chats were handed over without a first try.",
  reflex: "{n} of {total} chats were asked out of habit.",
  defer: "{n} of {total} chats handed a decision to AI.",
};

const NUDGES = {
  offload: (skill) => (skill ? t("Today: give your next {skill} task five minutes on your own before you ask.", { skill: skillLabel(skill) })
    : t("Today: give your next keep-list task five minutes on your own before you ask.")),
  reflex: () => t("Today: before opening a chat, guess the answer first. Ask only if your guess feels shaky."),
  defer: () => t("Today: write down your own answer to the decision before asking anyone, AI included."),
};

/** The text of the morning notice about `day`, or null if there were no chats. */
export function morningNotice(chats, settings, day) {
  const all = classifyAll(chats, settings);
  const today = summarizeDay(chats, settings, day, all);
  if (today.count === 0) return null;
  // Not labelled yet: ask, rather than say how it went.
  if (pickCheckinChats(chats, settings, day).length) {
    return { title: t("Who did the thinking yesterday?"), message: t(today.count === 1 ? "{n} chat with AI. One tap to label it." : "{n} chats with AI. One tap each to label them.", { n: today.count }) };
  }
  const before = summarizeDay(chats, settings, previousDay(day), all);

  const diff = tempChange(today.temp, before.temp);
  const change = diff == null ? "" : diff === 0 ? t(" (same as the day before)") : diff < 0 ? t(" (down {n}°)", { n: -diff }) : t(" (up {n}°)", { n: diff });
  const title = t("Yesterday's water: {temp}", { temp: today.temp.warmingUp ? t("warming up") : formatTemp(today.temp) }) + change;

  let cause;
  if (today.topSkill) {
    const [skill, n] = today.topSkill;
    cause = t(n === 1 ? "{n} {skill} chat with no first try." : "{n} {skill} chats with no first try.", { n, skill: skillLabel(skill) });
  } else if (today.mainCause) {
    const n = today.counts[today.mainCause];
    cause = t(CAUSE_WORDS[today.mainCause], { n, total: today.labelled });
  } else if (today.labelled === 0) { // all skipped: nothing to say about them
    return { title, message: t(today.count === 1 ? "{n} chat" : "{n} chats", { n: today.count }) };
  } else {
    cause = t(today.labelled === 1 ? "{n} chat, none handed over. Cool water." : "{n} chats, none handed over. Cool water.", { n: today.labelled });
  }
  const nudge = today.mainCause ? NUDGES[today.mainCause](today.topSkill && today.topSkill[0]) : t("Keep it up.");
  return { title, message: `${cause} ${nudge}` };
}

/** Summary of the 7 days ending on `endDay`, for the report page. */
export function summarizeWeek(chats, settings, endDay, all = classifyAll(chats, settings)) {
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(summarizeDay(chats, settings, previousDay(endDay, i), all));
  const week = days.flatMap((d) => d.chats);
  return { days, chats: week, count: week.length, temp: days.at(-1).temp, counts: tagCounts(week) };
}
