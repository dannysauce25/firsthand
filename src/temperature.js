// temperature.js — the frog's water temperature, daily summaries, and the
// morning notice text. Pure logic, unit tested in tests/.
//
// Water temperature = 100 × sum(weight × confidence) ÷ number of chats
// Cooler is better. 0° means every chat was augment; 100° means every chat
// was a confident offload. The weights live in classify.js and are guesses.

import { TAGS, classify } from "./classify.js";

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

/** Chats whose first message was sent on that day, each with its tag attached. */
export function chatsOnDay(chats, settings, day) {
  return Object.values(chats)
    .filter((c) => c.firstSendAt && dayKey(c.firstSendAt) === day)
    .map((c) => ({ ...c, result: classify(c, settings) }))
    .sort((a, b) => a.firstSendAt - b.firstSendAt);
}

/** Water temperature for a list of classified chats, or null if there are none. */
export function temperature(classified) {
  if (classified.length === 0) return null;
  let sum = 0;
  for (const c of classified) sum += TAGS[c.result.tag].weight * c.result.confidence;
  return Math.round((100 * sum) / classified.length);
}

/** Counts of each tag. */
export function tagCounts(classified) {
  const counts = Object.fromEntries(Object.keys(TAGS).map((t) => [t, 0]));
  for (const c of classified) counts[c.result.tag] += 1;
  return counts;
}

/** Everything the popup and morning notice need about one day. */
export function summarizeDay(chats, settings, day) {
  const list = chatsOnDay(chats, settings, day);
  const counts = tagCounts(list);
  // The main cause: the tag that added the most heat.
  let mainCause = null;
  let mostHeat = 0;
  for (const [tag, info] of Object.entries(TAGS)) {
    const heat = list.filter((c) => c.result.tag === tag).reduce((s, c) => s + info.weight * c.result.confidence, 0);
    if (heat > mostHeat) { mostHeat = heat; mainCause = tag; }
  }
  // Which keep-list skill was offloaded most?
  const offloadedSkills = {};
  for (const c of list) {
    if (c.result.tag === "offload" && c.result.skill) offloadedSkills[c.result.skill] = (offloadedSkills[c.result.skill] || 0) + 1;
  }
  const topSkill = Object.entries(offloadedSkills).sort((a, b) => b[1] - a[1])[0] || null;
  return { day, chats: list, count: list.length, temp: temperature(list), counts, mainCause, topSkill };
}

/**
 * Which chats to ask about in the morning check-in: at most `max`, unlabelled,
 * likeliest offloads first, then the ones the rules are least sure about.
 */
export function pickCheckinChats(chats, settings, day, max = 3) {
  return chatsOnDay(chats, settings, day)
    .filter((c) => !c.self && !c.checkinSkipped)
    .sort((a, b) => {
      const aRisk = TAGS[a.result.tag].weight;
      const bRisk = TAGS[b.result.tag].weight;
      if (aRisk !== bRisk) return bRisk - aRisk;
      return a.result.confidence - b.result.confidence;
    })
    .slice(0, max);
}

const NUDGES = {
  offload: (skill) => `Today: give your next ${skill || "keep-list"} task five minutes on your own before you ask.`,
  reflex: () => "Today: before opening a chat, guess the answer first. Ask only if your guess feels shaky.",
  delegate: () => "Mostly chores yesterday. That's fine. Keep it that way.",
  defer: () => "Today: write down your own answer to the decision before asking anyone, AI included.",
};

/** The text of the morning notice about `day`, or null if there were no chats. */
export function morningNotice(chats, settings, day) {
  const today = summarizeDay(chats, settings, day);
  if (today.count === 0) return null;
  const before = summarizeDay(chats, settings, previousDay(day));

  let change = "";
  if (before.temp != null) {
    const diff = today.temp - before.temp;
    change = diff === 0 ? " (same as the day before)" : diff < 0 ? ` (down ${-diff}°)` : ` (up ${diff}°)`;
  }
  const title = `Yesterday's water: ${today.temp}°${change}`;

  let cause;
  if (today.topSkill) {
    const [skill, n] = today.topSkill;
    cause = `${n} ${skill} chat${n > 1 ? "s" : ""} with no first try.`;
  } else if (today.mainCause) {
    const n = today.counts[today.mainCause];
    cause = `${n} of ${today.count} chats were ${TAGS[today.mainCause].label.toLowerCase()}.`;
  } else {
    cause = `${today.count} chat${today.count > 1 ? "s" : ""}, all augment. Cool water.`;
  }
  const nudge = today.mainCause ? NUDGES[today.mainCause](today.topSkill && today.topSkill[0]) : "Keep it up.";
  return { title, message: `${cause} ${nudge}` };
}

/** Summary of the 7 days ending on `endDay`, for the report page. */
export function summarizeWeek(chats, settings, endDay) {
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(summarizeDay(chats, settings, previousDay(endDay, i)));
  const all = days.flatMap((d) => d.chats);
  return { days, chats: all, count: all.length, temp: temperature(all), counts: tagCounts(all) };
}
