// store.js — reading and writing Firsthand's data in Chrome's local storage.
//
// Everything stays on this computer. chrome.storage.local holds two keys:
//   "chats":    { "<site>:<chatId>": chat, ... }
//   "settings": { keepList, noticeTime, storeFirstMsg, deferEnabled, onboarded, consentAt, ... }
//   "health":   { "<site>": { ok, detail, at } }   (is capture working?)
//
// A saved chat looks like:
//   { key, site, url, title, openedAt, firstSendAt, lastSendAt, thinkMs,
//     firstMsg, firstMsgLen, firstPasteChars, msgCount, pasteChars, copyChars,
//     activeMs, nudge,
//     self: { skill, triedFirst, glad, at } | undefined, checkinSkipped }
import { defaultChatLangs, resolveUiLang } from "./i18n.js";

export const DEFAULT_SETTINGS = {
  keepList: [],
  choreList: [],     // "fine to outsource": these never heat the water
  noticeTime: "09:00",
  storeFirstMsg: true,
  deferEnabled: false,
  onboarded: false,
  pausedUntil: 0,   // while Date.now() < this, nothing is recorded
  tryFirst: false,  // the optional "Try first?" note
  consentAt: 0,     // when you said yes on the welcome page; nothing is recorded before that
  uiLang: "auto",   // "auto" (the computer's language), "en" or "ko"
  chatLangs: null,  // languages your chats are in, e.g. ["ko", "en"]; null = from uiLang
  koKeywords: false, // preset skills have their Korean keywords (added once, on update)
  startedAt: 0,     // the first time you turned it on: day 1 of your first week
};

/** Where "How's it going?" in the popup goes. Replace before sharing the store link. */
export const FEEDBACK_URL = "https://forms.gle/REPLACE-WITH-FIRSTHAND-FEEDBACK-FORM";

/** Day 1 to 7 of your first week, or 0 once it's over (or before you turn it on). */
export function firstWeekDay(settings, now = Date.now()) {
  const start = settings.startedAt || settings.consentAt;
  if (!start) return 0;
  const a = new Date(start); a.setHours(0, 0, 0, 0);
  const b = new Date(now); b.setHours(0, 0, 0, 0);
  const day = Math.round((b - a) / 86400000) + 1;
  return day >= 1 && day <= 7 ? day : 0;
}

/** Midnight tonight, local time: "pause for today" lasts until then. */
export function endOfToday(now = Date.now()) {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export function isPaused(settings, now = Date.now()) {
  return now < (settings.pausedUntil || 0);
}

/** Recording happens only after you've said yes, and not while paused. */
export function isRecording(settings, now = Date.now()) {
  return !!settings.consentAt && !isPaused(settings, now);
}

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
    if (typeof v === "number" && ["msgCount", "pasteChars", "copyChars", "activeMs"].includes(k)) merged[k] = (merged[k] || 0) + v;
    else if (merged[k] === undefined || merged[k] === null) merged[k] = v;
  }
  return merged;
}

// ---- Chrome storage helpers (not used by tests) ---------------------------

export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  // Not chosen yet: listen for the languages that go with Firsthand's own.
  if (!Array.isArray(merged.chatLangs) || !merged.chatLangs.length) merged.chatLangs = defaultChatLangs(resolveUiLang(merged.uiLang));
  return merged;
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

// ---- Safety checks (pure, tested) ------------------------------------------
// Everything content.js sends is checked before it's saved: only known fields,
// the right types, bounded sizes. So even a confused or tampered-with chat tab
// can't write anything else (for example a fake check-in answer).

/** The chat sites and their hosts. Must match src/sites.js (a test checks). */
export const SITE_HOSTS = {
  chatgpt: ["chatgpt.com"],
  claude: ["claude.ai"],
  gemini: ["gemini.google.com"],
  grok: ["grok.com"],
};

export const TEXT_RETENTION_DAYS = 60; // after this, message text and titles are deleted; counts stay

const KEY_RE = /^([a-z]+):([A-Za-z0-9-]{1,100})$/;
const isNum = (v, max = 1e12) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
const isStr = (v, max) => typeof v === "string" && v.length <= max;
// A moment in time (ms since 1970): after 2020 and not more than a day ahead.
const isTime = (v) => isNum(v, Date.now() + 864e5) && v >= 1577836800000;

const FIELDS = {
  set: { lastSendAt: isTime, url: (v) => isStr(v, 2048), title: (v) => isStr(v, 300) },
  setOnce: {
    openedAt: isTime, firstSendAt: isTime, thinkMs: (v) => v === null || isNum(v, 864e5),
    firstMsg: (v) => isStr(v, 500), firstMsgLen: (v) => isNum(v, 1e7), firstPasteChars: (v) => isNum(v, 1e8),
    nudge: (v) => v === "accepted" || v === "dismissed",
  },
  inc: {
    msgCount: (v) => isNum(v, 100), pasteChars: (v) => isNum(v, 1e8), copyChars: (v) => isNum(v, 1e8),
    activeMs: (v) => isNum(v, 864e5),
  },
};

/** Is this a well-formed chat key ("claude:abc-123") for a known site? */
export function validKey(key, site) {
  const m = typeof key === "string" && KEY_RE.exec(key);
  return !!m && m[1] in SITE_HOSTS && (site === undefined || m[1] === site);
}

/** Is `url` an https address on one of that site's hosts? */
export function urlOnSite(url, site) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (SITE_HOSTS[site] || []).includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Check a "chat-update" message. Returns a clean update with only allowed,
 * well-typed fields, or null if the message itself is malformed.
 */
export function sanitizeUpdate(msg) {
  if (!msg || !validKey(msg.key, msg.site)) return null;
  const clean = {};
  for (const [part, rules] of Object.entries(FIELDS)) {
    const given = msg[part];
    if (given == null) continue;
    if (typeof given !== "object") return null;
    const out = {};
    for (const [k, v] of Object.entries(given)) {
      if (!(k in rules) || !rules[k](v)) continue; // unknown or bad field: dropped
      if (k === "url" && !urlOnSite(v, msg.site)) continue;
      out[k] = v;
    }
    if (Object.keys(out).length) clean[part] = out;
  }
  return clean;
}

/** Was this message sent by our own content script, from a chat site tab? */
export function fromChatTab(sender, extensionId) {
  if (!sender || sender.id !== extensionId || !sender.tab || !sender.url) return false;
  try {
    const host = new URL(sender.url).hostname;
    return Object.values(SITE_HOSTS).some((hosts) => hosts.includes(host));
  } catch {
    return false;
  }
}

/** Was this message sent by one of our own pages (popup, report, settings)? */
export function fromExtensionPage(sender, extensionOrigin) {
  return !!sender && typeof sender.url === "string" && sender.url.startsWith(extensionOrigin);
}

/** Delete message text and titles from chats older than TEXT_RETENTION_DAYS. Pure. */
export function pruneOldText(chats, now, days = TEXT_RETENTION_DAYS) {
  const cutoff = now - days * 864e5;
  let changed = false;
  const next = {};
  for (const [k, c] of Object.entries(chats)) {
    if ((c.firstSendAt || c.lastSendAt || now) < cutoff && (c.firstMsg !== undefined || c.title !== undefined)) {
      const { firstMsg, title, ...rest } = c;
      next[k] = rest;
      changed = true;
    } else next[k] = c;
  }
  return changed ? next : chats;
}
