// quantity.js — how MUCH you used AI, next to the temperature's "how".
// Pure logic, unit tested in tests/quantity.test.js.
//
//   minutes  time the chat tab was in front of you and in use (content.js
//            counts it; older chats without it get a rough estimate)
//   turns    messages you sent: each one is a back-and-forth with the AI
//   words    words you typed into the message box
//
// The "real life" comparisons are deliberately round and labelled "about".

const MIN = 60 * 1000;
export const SPEAKING_WPM = 130;      // a relaxed speaking pace
export const COFFEE_CHAT_MIN = 30;    // one coffee with a friend
export const TYPED_PAGE_WORDS = 250;  // one double-spaced page

/** Active minutes for one chat; estimates for chats saved before timing existed. */
export function chatMinutes(chat) {
  if (chat.activeMs != null) return chat.activeMs / MIN;
  if (chat.firstSendAt && chat.lastSendAt) return Math.min(chat.lastSendAt - chat.firstSendAt + MIN, 60 * MIN) / MIN;
  return chat.msgCount ? chat.msgCount : 0; // about a minute a message
}

/** Words typed for one chat; estimated from the first message's length if not counted. */
export function chatWords(chat) {
  if (chat.wordsTyped != null) return chat.wordsTyped;
  return Math.round((chat.firstMsgLen || 0) / 5.5);
}

/** Totals for a list of chats. */
export function usage(chats) {
  let minutes = 0, turns = 0, words = 0;
  for (const c of chats) {
    minutes += chatMinutes(c);
    turns += c.msgCount || 0;
    words += chatWords(c);
  }
  return {
    chats: chats.length,
    minutes: Math.round(minutes),
    turns,
    words,
    perChat: chats.length ? Math.round((turns / chats.length) * 10) / 10 : 0,
    spokenMinutes: Math.round(words / SPEAKING_WPM),
    pages: Math.round((words / TYPED_PAGE_WORDS) * 10) / 10,
  };
}

/** "1 h 20 min", "45 min", "under a minute" */
export function formatMinutes(min) {
  if (min < 1) return "under a minute";
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** The time with AI as a real-life conversation. */
export function conversationEquivalent(min) {
  if (min < 1) return "less than saying hello";
  if (min < 10) return "about a quick hallway chat";
  if (min < 45) return `about a ${Math.round(min / 5) * 5}-minute phone call`;
  const n = Math.round(min / COFFEE_CHAT_MIN);
  return `about ${n} coffee chats with a friend`;
}

/** A Wrapped-style one-word read of the temperature. Cooler is better. */
export function waterMood(t) {
  if (!t || t.warmingUp) return "Warming up";
  if (t.temp < 25) return "Cool-headed";
  if (t.temp < 50) return "Lukewarm";
  if (t.temp < 75) return "Getting warm";
  return "Simmering";
}

/**
 * Per-skill tally for the summary card: for each keep-list skill, how many
 * chats touched it and how many of those you kept (did your own thinking).
 * Ranked by chats, most first. Chats are classified (have .result).
 */
export function skillTally(classified, keepList) {
  const rows = (keepList || []).map((s) => {
    const touched = classified.filter((c) => c.result.skill === s.name);
    const kept = touched.filter((c) => c.result.kept >= c.result.handover).length;
    return { name: s.name, chats: touched.length, kept };
  });
  const other = classified.filter((c) => !c.result.skill).length;
  return { skills: rows.sort((a, b) => b.chats - a.chats), other };
}
