// background.js — the extension's always-available helper (a "service worker").
//
// Jobs:
//   1. Save what content.js observes (all writes go through here, one at a time).
//   2. Fire the morning notice once a day, and a weekly one on Sundays.
//   3. Show how many check-in questions are waiting on the toolbar icon.
//   4. Open the setup page the first time the extension is installed.

import { applyUpdate, mergeChats, getSettings, getChats, updateChats, updateChat } from "./store.js";
import { dayKey, previousDay, morningNotice, pickCheckinChats } from "./temperature.js";

// ---- 1. Saving --------------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg).then(sendResponse, (err) => sendResponse({ error: String(err) }));
  return true; // tells Chrome we'll answer asynchronously
});

async function handleMessage(msg) {
  switch (msg.type) {
    case "chat-update": {
      const settings = await getSettings();
      await updateChats((chats) => {
        const existing = chats[msg.key] || { key: msg.key, site: msg.site };
        return { ...chats, [msg.key]: applyUpdate(existing, msg, settings) };
      });
      await refreshBadge();
      return { ok: true };
    }
    case "chat-rename": {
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
      const { health = {} } = await chrome.storage.local.get("health");
      health[msg.site] = { ok: msg.ok, detail: msg.detail, at: msg.at };
      await chrome.storage.local.set({ health });
      return { ok: true };
    }
    case "self-label": {
      await updateChat(msg.key, (c) => ({ ...c, self: { ...msg.self, at: Date.now() } }));
      await refreshBadge();
      return { ok: true };
    }
    case "skip-checkin": {
      await updateChat(msg.key, (c) => ({ ...c, checkinSkipped: true }));
      await refreshBadge();
      return { ok: true };
    }
    case "delete-everything": {
      await updateChats(() => ({}));
      await chrome.storage.local.remove("health");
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
  const yesterday = previousDay(dayKey(Date.now()));
  const notice = morningNotice(chats, settings, yesterday);
  const isSunday = new Date().getDay() === 0;

  if (notice) {
    const waiting = pickCheckinChats(chats, settings, yesterday).length;
    chrome.notifications.create("morning", {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: notice.title,
      message: notice.message + (waiting ? ` Tap for ${waiting} quick question${waiting > 1 ? "s" : ""}.` : ""),
      priority: 1,
    });
  } else if (force) {
    chrome.notifications.create("morning", {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: "No chats yesterday",
      message: "Nothing to report. The water is cool.",
    });
  }
  if (isSunday) {
    chrome.notifications.create("weekly", {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: "Your weekly Firsthand report is ready",
      message: "Seven days of water temperature, and which skills you kept firsthand.",
    });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "morning") showMorningNotice().then(refreshBadge);
});

chrome.notifications.onClicked.addListener((id) => {
  const page = id === "weekly" ? "report/report.html" : "report/report.html#checkin";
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
  if (details.reason === "install" || !settings.onboarded) {
    chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html#welcome") });
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await scheduleMorningAlarm();
  await refreshBadge();
});
