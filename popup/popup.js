// popup.js — what you see when you click the Firsthand icon.
import { getChats, getSettings, saveSettings, isPaused, endOfToday, SITE_HOSTS, FEEDBACK_URL, firstWeekDay } from "../src/store.js";
import { dayKey, previousDay, summarizeDay, pickCheckinChats, formatTemp } from "../src/temperature.js";
import { usage, formatMinutes, waterMood } from "../src/quantity.js";
import { renderCheckin, el } from "../shared/checkin.js";
import { popupArt } from "../shared/card.js";
import { morningLook } from "../src/look.js";
import { SITES_FOR_UI, ago } from "../shared/format.js";
import { t, initLang, locale, getLang } from "../src/i18n.js";

initLang(await getSettings());

checkThisTab();

async function render() {
  const [chats, settings] = await Promise.all([getChats(), getSettings()]);
  const today = dayKey(Date.now());
  const yesterday = previousDay(today);

  // Capture problems are shown for the tab you're on (checkThisTab), live,
  // rather than from an old note that may be about another tab.

  // Today so far.
  document.body.dataset.look = morningLook(chats, settings);
  const s = summarizeDay(chats, settings, today);
  document.getElementById("today-label").textContent = new Date().toLocaleDateString(locale(), { weekday: getLang() === "ko" ? "short" : "long", month: "short", day: "numeric" });
  showTemp(s.temp);
  const u = usage(s.chats);
  document.getElementById("today-detail").textContent = s.count === 0 ? t("No chats yet today.") :
    t("Today: {time} with AI, {turns} in {chats}.", { time: formatMinutes(u.minutes),
      turns: t(u.turns === 1 ? "{n} back-and-forth" : "{n} back-and-forths", { n: u.turns }),
      chats: t(s.count === 1 ? "{n} chat" : "{n} chats", { n: s.count }) });

  // Not turned on yet: say so first.
  const off = !settings.consentAt;
  document.getElementById("off-card").hidden = !off;
  showFirstWeek(off ? 0 : firstWeekDay(settings));

  // Pause for today.
  const paused = isPaused(settings);
  document.getElementById("paused").hidden = !paused;
  document.getElementById("pause").textContent = paused ? t("Resume now") : t("Pause for today");
  document.getElementById("pause-note").textContent = paused ? "" : `: ${t("stops recording until midnight.")}`;

  // Setup or check-in.
  document.getElementById("setup-card").hidden = off || settings.keepList.length > 0;
  // Day 1 has no yesterday to ask about.
  const waiting = pickCheckinChats(chats, settings, yesterday);
  document.getElementById("checkin-card").hidden = off || firstWeekDay(settings) === 1 || (!waiting.length && settings.keepList.length === 0);
  renderCheckin(document.getElementById("checkin"), waiting, refreshNumbersSoon);
}

// Your first seven days: so a new popup never looks empty or broken.
function showFirstWeek(day) {
  document.getElementById("first-week").hidden = !day;
  if (!day) return;
  document.getElementById("fw-title").textContent = day === 1 ? t("The water's still cool.") : t("Your first week");
  document.getElementById("fw-text").textContent = day === 1 ? t("Your first week starts now.") :
    day === 7 ? t("Last day. Tomorrow your water has a full week behind it.") : t("Firsthand is getting to know your water.");
  const days = document.getElementById("fw-days");
  days.setAttribute("aria-label", t("Day {n} of 7", { n: day }));
  days.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
    const dot = document.createElement("span");
    if (i + 1 < day) dot.className = "done"; else if (i + 1 === day) dot.className = "today";
    return dot;
  }));
  document.getElementById("fw-day").textContent = t("Day {n} of 7", { n: day });
}

// One number. "Warming up" until there's enough to go on; the likely range is in the tooltip.
function showTemp(temp) {
  const node = document.getElementById("temp");
  const reading = !!temp && !temp.warmingUp;
  const text = formatTemp(temp);
  // Each digit is its own scrap of paper when the look is messy, so read it out as one number.
  node.replaceChildren(...(reading ? [...text].map((d) => el("i", { "aria-hidden": "true" }, d)) : [text]));
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", t("Your water: {temp}", { temp: text }));
  node.classList.toggle("small", !reading);
  node.classList.toggle("long", reading && temp.temp > 99);
  node.title = !temp ? "" : temp.warmingUp ? t("Label a few more chats and Firsthand can read your temperature.") : t("Likely between {low}° and {high}°.", { low: temp.low, high: temp.high });
  const mood = document.getElementById("mood");
  mood.hidden = !reading;
  mood.textContent = waterMood(temp);
  document.getElementById("pot").innerHTML = popupArt(temp, document.body.dataset.look); // our own drawings, no user text
}

// One line about the tab you're on: is Firsthand watching it?
async function checkThisTab() {
  const line = document.getElementById("tab-status");
  let tab;
  try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch { return; }
  let host = "";
  try { host = new URL(tab.url).hostname; } catch { return; }
  const site = Object.keys(SITE_HOSTS).find((id) => SITE_HOSTS[id].includes(host));
  if (!site) return; // not an AI chat tab: say nothing
  const label = (SITES_FOR_UI.find(([id]) => id === site) || [site, site])[1];
  const answer = await Promise.race([
    chrome.tabs.sendMessage(tab.id, { type: "ping" }).catch(() => null),
    new Promise((r) => setTimeout(() => r(null), 800)),
  ]);
  line.hidden = false;
  line.classList.toggle("bad", !answer || !answer.box);
  if (!answer) line.textContent = t("Firsthand isn't running in this {site} tab yet. Refresh the page.", { site: label });
  else if (!answer.box) line.textContent = t("Firsthand can't find the message box on this {site} page.", { site: label });
  else line.textContent = t("✓ Watching this {site} tab.", { site: label });
  // Tooltip, for troubleshooting: what this tab sees, and what's saved for this site.
  const mine = Object.values(await getChats()).filter((c) => c.site === site);
  const last = Math.max(0, ...mine.map((c) => c.lastSendAt || 0));
  const today = mine.filter((c) => dayKey(c.lastSendAt || 0) === dayKey(Date.now())).length;
  line.title = `${answer ? `Message box: ${answer.how}. Try first: ${answer.tryFirst}. ` : ""}${label} chats saved: ${mine.length} (${today} today)${last ? `, last send ${ago(last)}` : ""}.`;
}

document.getElementById("turn-on").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html#welcome") });
  window.close();
});

let timer;
function refreshNumbersSoon() {
  clearTimeout(timer);
  // Re-read after a moment so the temperature reflects your answer, but keep
  // the check-in as it is so the "Saved" confirmations stay visible.
  timer = setTimeout(async () => {
    const [chats, settings] = await Promise.all([getChats(), getSettings()]);
    showTemp(summarizeDay(chats, settings, dayKey(Date.now())).temp);
  }, 300);
}

document.getElementById("feedback-line").hidden = !FEEDBACK_URL;
document.getElementById("feedback").addEventListener("click", () => { chrome.tabs.create({ url: FEEDBACK_URL }); window.close(); });
document.getElementById("open-report").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("report/report.html") }));
document.getElementById("open-settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
document.getElementById("pause").addEventListener("click", async () => {
  const settings = await getSettings();
  settings.pausedUntil = isPaused(settings) ? 0 : endOfToday();
  await saveSettings(settings);
  render();
});
document.getElementById("setup").addEventListener("click", () => chrome.runtime.openOptionsPage());
render();
