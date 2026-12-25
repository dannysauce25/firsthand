// quantity.js — how MUCH you used AI, next to the temperature's "how".
// Pure logic, unit tested in tests/quantity.test.js.
//
//   minutes  time the chat tab was in front of you and in use (content.js
//            counts it; older chats without it get a rough estimate)
//   turns    messages you sent: each one is a back-and-forth with the AI
//
// The "real life" comparisons are deliberately round and labelled "about".
import { t } from "./i18n.js";

const MIN = 60 * 1000;
export const COFFEE_CHAT_MIN = 30;    // one coffee with a friend

/** Active minutes for one chat; estimates for chats saved before timing existed. */
export function chatMinutes(chat) {
  if (chat.activeMs != null) return chat.activeMs / MIN;
  if (chat.firstSendAt && chat.lastSendAt) return Math.min(chat.lastSendAt - chat.firstSendAt + MIN, 60 * MIN) / MIN;
  return chat.msgCount ? chat.msgCount : 0; // about a minute a message
}

/** Totals for a list of chats. */
export function usage(chats) {
  let minutes = 0, turns = 0;
  for (const c of chats) {
    minutes += chatMinutes(c);
    turns += c.msgCount || 0;
  }
  return {
    chats: chats.length,
    minutes: Math.round(minutes),
    turns,
    perChat: chats.length ? Math.round((turns / chats.length) * 10) / 10 : 0,
  };
}

/** "1 h 20 min", "45 min", "under a minute" */
export function formatMinutes(min) {
  if (min < 1) return t("under a minute");
  if (min < 60) return t("{m} min", { m: Math.round(min) });
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? t("{h} h {m} min", { h, m }) : t("{h} h", { h });
}

/** The time with AI as a real-life conversation. */
export function conversationEquivalent(min) {
  if (min < 1) return t("less than saying hello");
  if (min < 10) return t("about a quick hallway chat");
  if (min < 45) return t("about a {n}-minute phone call", { n: Math.round(min / 5) * 5 });
  const n = Math.round(min / COFFEE_CHAT_MIN);
  return t(n === 1 ? "about 1 coffee chat with a friend" : "about {n} coffee chats with a friend", { n });
}

/** A Wrapped-style one-word read of the temperature. Cooler is better. */
export function waterMood(temp) {
  if (!temp || temp.warmingUp) return t("Warming up");
  if (temp.temp < 25) return t("Cool-headed");
  if (temp.temp < 50) return t("Lukewarm");
  if (temp.temp < 75) return t("Getting warm");
  return t("Simmering");
}

/**
 * Per-skill tally for the summary card: for each keep-list skill, how many
 * labelled chats touched it and how many of those you kept (did your own
 * thinking). Chores and chats not labelled yet are left out of the count and
 * land in "other". Ranked by chats, most first. Chats have .result.
 */
export function skillTally(classified, keepList) {
  const rows = (keepList || []).map((s) => {
    const touched = classified.filter((c) => c.result.skill === s.name && c.result.handover + c.result.kept > 0);
    const kept = touched.filter((c) => c.result.kept >= c.result.handover).length;
    return { name: s.name, chats: touched.length, kept };
  });
  const other = classified.length - rows.reduce((n, r) => n + r.chats, 0);
  return { skills: rows.sort((a, b) => b.chats - a.chats), other };
}
