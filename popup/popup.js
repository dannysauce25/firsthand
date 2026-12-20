// popup.js — what you see when you click the Firsthand icon.
import { getChats, getSettings, getHealth, saveSettings, isPaused, endOfToday, SITE_HOSTS } from "../src/store.js";
import { dayKey, previousDay, summarizeDay, pickCheckinChats, formatTemp } from "../src/temperature.js";
import { usage, formatMinutes } from "../src/quantity.js";
import { renderCheckin } from "../shared/checkin.js";
import { installFilters, frogPot } from "../shared/art.js";
import { SITES_FOR_UI, ago } from "../shared/format.js";

installFilters();
checkThisTab();

async function render() {
  const [chats, settings, health] = await Promise.all([getChats(), getSettings(), getHealth()]);
  const today = dayKey(Date.now());
  const yesterday = previousDay(today);

  // Capture problems only show up when there is one.
  const broken = SITES_FOR_UI.filter(([id]) => health[id] && !health[id].ok);
  const problem = document.getElementById("problem");
  problem.hidden = broken.length === 0;
  problem.textContent = broken.map(([id, label]) => `Firsthand can't read ${label} right now (${health[id].detail}, ${ago(health[id].at)}).`).join(" ");

  // Today so far.
  const s = summarizeDay(chats, settings, today);
  document.getElementById("today-label").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  showTemp(s.temp);
  const u = usage(s.chats);
  document.getElementById("today-detail").textContent = s.count === 0 ? "No chats yet today." :
    `Today: ${formatMinutes(u.minutes)} with AI, ${u.turns} back-and-forth${u.turns === 1 ? "" : "s"} in ${s.count} chat${s.count > 1 ? "s" : ""}.`;

  // Pause for today.
  const paused = isPaused(settings);
  document.getElementById("paused").hidden = !paused;
  document.getElementById("pause").textContent = paused ? "Resume now" : "Pause for today";
  document.getElementById("pause-note").textContent = paused ? "" : "Stops recording until midnight.";

  // Setup or check-in.
  document.getElementById("setup-card").hidden = settings.keepList.length > 0;
  document.getElementById("checkin-card").hidden = settings.keepList.length === 0;
  renderCheckin(document.getElementById("checkin"), pickCheckinChats(chats, settings, yesterday), settings, refreshNumbersSoon);
}

// One number. "Warming up" until there's enough to go on; "≈" while it's rough.
function showTemp(t) {
  const node = document.getElementById("temp");
  node.textContent = formatTemp(t);
  node.classList.toggle("small", !t || t.warmingUp);
  node.title = !t ? "" : t.warmingUp ? "Firsthand needs a few more chats before it can read your temperature." : `Likely between ${t.low}° and ${t.high}°.`;
  document.getElementById("pot").replaceChildren(frogPot(t && !t.warmingUp ? t.temp : null, { title: `Your water: ${formatTemp(t)}` }));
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
  if (!answer) line.textContent = `Firsthand isn't running in this ${label} tab yet. Refresh the page.`;
  else if (!answer.box) line.textContent = `Firsthand can't find the message box on this ${label} page.`;
  else line.textContent = `✓ Watching this ${label} tab.`;
  if (answer) line.title = `Message box: ${answer.how}. Try first: ${answer.tryFirst}.`;
}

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
