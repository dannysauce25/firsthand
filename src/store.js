// store.js — reading and writing Firsthand's data in Chrome's local storage.
//
// Everything stays on this computer. chrome.storage.local holds two keys:
//   "chats":    { "<site>:<chatId>": chat, ... }
//   "settings": { keepList, noticeTime, storeFirstMsg, deferEnabled, onboarded }
//   "health":   { "<site>": { ok, detail, at } }   (is capture working?)
//
// A saved chat looks like:
//   { key, site, url, title, openedAt, firstSendAt, lastSendAt, thinkMs,
//     firstMsg, firstMsgLen, firstPasteChars, msgCount, pasteChars, copyChars,
//     activeMs, wordsTyped,
//     self: { skill, triedFirst, glad, at } | undefined, checkinSkipped }

export const DEFAULT_SETTINGS = {
  keepList: [],
  noticeTime: "09:00",
  storeFirstMsg: true,
  deferEnabled: false,
  onboarded: false,
};

/**
 * Merge one update from content.js into a chat. Pure function (tested).
 *   set:     always overwrite these fields
 *   setOnce: only fill these fields if they're still empty
 *   inc:     add to these counters
 */
export function applyUpdate(chat, update, { storeFirstMsg = true } = {}) {
  const next = { ...chat };
  for (const [k, v] of Object.entries(update.set || {})) next[k] = v;
  for (const [k, v] of Object.entries(update.setOnce || {})) {
    if (next[k] === undefined || next[k] === null) next[k] = v;
  }
  for (const [k, v] of Object.entries(update.inc || {})) next[k] = (next[k] || 0) + (v || 0);
  if (!storeFirstMsg) delete next.firstMsg; // the length and paste size stay
  return next;
}

/** Merge a "pending" chat into its real id once the site assigns one. Pure. */
export function mergeChats(older, newer) {
  const merged = { ...newer };
  for (const [k, v] of Object.entries(older)) {
    if (typeof v === "number" && ["msgCount", "pasteChars", "copyChars", "activeMs", "wordsTyped"].includes(k)) merged[k] = (merged[k] || 0) + v;
    else if (merged[k] === undefined || merged[k] === null) merged[k] = v;
  }
  return merged;
}

// ---- Chrome storage helpers (not used by tests) ---------------------------

export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
}

export async function getChats() {
  const { chats } = await chrome.storage.local.get("chats");
  return chats || {};
}

export async function getHealth() {
  const { health } = await chrome.storage.local.get("health");
  return health || {};
}

// Writes go through this queue one at a time, so two tabs updating at once
// can't overwrite each other's changes.
let queue = Promise.resolve();
export function updateChats(fn) {
  queue = queue.then(async () => {
    const chats = await getChats();
    const next = fn(chats);
    await chrome.storage.local.set({ chats: next });
    return next;
  });
  return queue;
}

export function updateChat(key, fn) {
  return updateChats((chats) => (chats[key] ? { ...chats, [key]: fn(chats[key]) } : chats));
}
