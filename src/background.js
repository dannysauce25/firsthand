// background.js — the extension's always-available helper (a "service worker").
//
// Jobs:
//   1. Save what content.js observes (all writes go through here, one at a time).
//   2. Fire the morning notice once a day, and a weekly one on Sundays.
//   3. Show how many check-in questions are waiting on the toolbar icon.
//   4. Open the setup page the first time the extension is installed.

import { applyUpdate, mergeChats, isRecording, getSettings, saveSettings, getChats, updateChats, updateChat, sanitizeUpdate, validKey, fromChatTab, fromExtensionPage, pruneOldText } from "./store.js";
import { dayKey, previousDay, morningNotice, pickCheckinChats } from "./temperature.js";
import { t, setLang, resolveUiLang } from "./i18n.js";
import { withKoreanKeywords } from "./classify.js";

// ---- 1. Saving --------------------------------------------------------------
// Who may send what: chat tabs may only report observations; only our own
// pages (popup, report, settings) may label, skip, delete or change settings.
const CHAT_TAB_MESSAGES = new Set(["chat-update", "chat-rename", "health"]);
const PAGE_MESSAGES = new Set(["self-label", "set-label", "skip-checkin", "delete-everything", "settings-changed", "test-notice"]);
const EXTENSION_ORIGIN = chrome.runtime.getURL("");

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const type = msg && msg.type;
  const allowed = (CHAT_TAB_MESSAGES.has(type) && fromChatTab(sender, chrome.runtime.id)) ||
    (PAGE_MESSAGES.has(type) && fromExtensionPage(sender, EXTENSION_ORIGIN));
  if (!allowed) {
    sendResponse({ error: "not allowed" });
    return false;
  }
  handleMessage(msg).then(sendResponse, (err) => sendResponse({ error: String(err) }));
  return true; // tells Chrome we'll answer asynchronously
});

async function handleMessage(msg) {
  switch (msg.type) {
    case "chat-update": {
      const clean = sanitizeUpdate(msg);
      if (!clean) return { error: "bad update" };
      const settings = await getSettings();
      if (!isRecording(settings)) return { ok: true, off: true }; // not turned on yet, or paused: record nothing
      await updateChats((chats) => {
        const existing = chats[msg.key] || { key: msg.key, site: msg.site };
        return { ...chats, [msg.key]: applyUpdate(existing, clean, settings) };
      });
      await refreshBadge();
      return { ok: true };
    }
    case "chat-rename": {
      if (!validKey(msg.from) || !validKey(msg.to) || msg.from.split(":")[0] !== msg.to.split(":")[0]) return { error: "bad rename" };
      await updateChats((chats) => {
        const pending = chats[msg.from];
        if (!pending) return chats;
        const next = { ...chats };
        delete next[msg.from];
        next[msg.to] = next[msg.to] ? mergeChats(pending, next[msg.to]) : { ...pending, key: msg.to };
        return next;
      });
      return { ok: true };
    }
    case "health": {
      if (!validKey(`${msg.site}:x`)) return { error: "bad site" };
      const { health = {} } = await chrome.storage.local.get("health");
      health[msg.site] = { ok: msg.ok === true, detail: String(msg.detail || "").slice(0, 120), at: Date.now() };
      await chrome.storage.local.set({ health });
      return { ok: true };
    }
    case "self-label": {
      const self = msg.self || {};
      if (typeof msg.key !== "string" || !["yes", "meh", "no"].includes(self.glad)) return { error: "bad label" };
      msg.self = { skill: typeof self.skill === "string" ? self.skill.slice(0, 80) : null, triedFirst: typeof self.triedFirst === "boolean" ? self.triedFirst : null, glad: self.glad };
      await updateChat(msg.key, (c) => ({ ...c, self: { ...msg.self, at: Date.now() } }));
      await refreshBadge();
      return { ok: true };
    }
    case "set-label": {
      if (typeof msg.key !== "string" || !["augment", "offload", "delegate"].includes(msg.tag)) return { error: "bad label" };
      await updateChat(msg.key, (c) => ({ ...c, self: { override: msg.tag, at: Date.now() } }));
      await refreshBadge();
      return { ok: true };
    }
    case "skip-checkin": {
      await updateChat(msg.key, (c) => ({ ...c, checkinSkipped: true }));
      await refreshBadge();
      return { ok: true };
    }
    case "delete-everything": {
      // Everything: chats, answers, keep-list, settings and consent. Like a fresh install.
      await updateChats(() => ({}));
      await chrome.storage.local.clear();
      await scheduleMorningAlarm();
      await refreshBadge();
      return { ok: true };
    }
    case "settings-changed": {
      await scheduleMorningAlarm();
      return { ok: true };
    }
    case "test-notice": {
      await showMorningNotice(true);
      return { ok: true };
    }
    default:
      return { error: `unknown message ${msg.type}` };
  }
}

// ---- 2. The morning notice --------------------------------------------------
/** Next time the clock shows `hh:mm`, as a timestamp. */
function nextTimeOfDay(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  const next = new Date();
  next.setHours(h, m, 0, 0);
  if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
  return next.getTime();
}

async function scheduleMorningAlarm() {
  const settings = await getSettings();
  await chrome.alarms.clear("morning");
  chrome.alarms.create("morning", { when: nextTimeOfDay(settings.noticeTime), periodInMinutes: 24 * 60 });
}

async function showMorningNotice(force = false) {
  const [chats, settings] = await Promise.all([getChats(), getSettings()]);
  setLang(resolveUiLang(settings.uiLang));
  const yesterday = previousDay(dayKey(Date.now()));
  const notice = morningNotice(chats, settings, yesterday);
  const isSunday = new Date().getDay() === 0;

  if (notice) {
    const waiting = pickCheckinChats(chats, settings, yesterday).length;
    chrome.notifications.create("morning", {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: notice.title,
      message: notice.message + (waiting ? " " + t(waiting === 1 ? "Tap for 1 quick question." : "Tap for {n} quick questions.", { n: waiting }) : "") + (isSunday ? " " + t("Your weekly card is ready.") : ""),
      priority: 1,
    });
  } else if (force) {
    chrome.notifications.create("morning", {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: t("No chats yesterday"),
      message: t("Nothing to report. The water is cool."),
    });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "morning") pruneText().then(showMorningNotice).then(refreshBadge);
});

// Message text and titles are kept for 60 days (long enough for every number
// Firsthand shows), then deleted. Counts and times stay.
async function pruneText() {
  await updateChats((chats) => pruneOldText(chats, Date.now()));
}

chrome.notifications.onClicked.addListener((id) => {
  const page = "report/report.html#checkin";
  chrome.tabs.create({ url: chrome.runtime.getURL(page) });
  chrome.notifications.clear(id);
});

// ---- 3. Badge: how many check-in questions are waiting ----------------------
async function refreshBadge() {
  const [chats, settings] = await Promise.all([getChats(), getSettings()]);
  const yesterday = previousDay(dayKey(Date.now()));
  const n = pickCheckinChats(chats, settings, yesterday).length;
  await chrome.action.setBadgeBackgroundColor({ color: "#ff6b2c" });
  await chrome.action.setBadgeText({ text: n ? String(n) : "" });
}

// ---- 4. First install, and every browser start -----------------------------
chrome.runtime.onInstalled.addListener(async (details) => {
  await scheduleMorningAlarm();
  await refreshBadge();
  const settings = await getSettings();
  if (!settings.koKeywords) {
    // Korean support arrived: give saved preset skills their Korean keywords, once.
    await saveSettings({ ...settings, keepList: withKoreanKeywords(settings.keepList), choreList: withKoreanKeywords(settings.choreList), koKeywords: true });
  }
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("report/report.html?tour=1") });
  } else if (!settings.consentAt) {
    // An update from a version without the welcome page's yes/no: ask once.
    chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html#welcome") });
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await pruneText();
  await scheduleMorningAlarm();
  await refreshBadge();
});
