// popup.js — what you see when you click the Firsthand icon.
import { getChats, getSettings, getHealth } from "../src/store.js";
import { dayKey, previousDay, summarizeDay, pickCheckinChats, formatTemp } from "../src/temperature.js";
import { renderCheckin, el } from "../shared/checkin.js";
import { SITES_FOR_UI, ago } from "../shared/format.js";

async function render() {
  const [chats, settings, health] = await Promise.all([getChats(), getSettings(), getHealth()]);
  const today = dayKey(Date.now());
  const yesterday = previousDay(today);

  // Is capture working? Green = seen recently, red = an error, grey = not seen yet.
  const lights = document.getElementById("lights");
  lights.replaceChildren();
  for (const [id, label] of SITES_FOR_UI) {
    const h = health[id];
    const cls = !h ? "" : h.ok ? "ok" : "bad";
    const text = !h ? `${label}: not seen yet` : h.ok ? `${label}: working, ${ago(h.at)}` : `${label}: problem (${h.detail})`;
    lights.append(el("span", { title: text }, el("i", { class: cls }), text.split(",")[0].replace(": working", " ✓")));
  }

  // Today so far.
  const s = summarizeDay(chats, settings, today);
  document.getElementById("today-label").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  showTemp(s.temp);
  document.getElementById("today-detail").textContent = s.count === 0 ? "No chats yet today." :
    `Today: ${s.count} chat${s.count > 1 ? "s" : ""}, ${Object.entries(s.counts).filter(([, n]) => n).map(([t, n]) => `${n} ${t}`).join(", ")}`;

  // Setup or check-in.
  document.getElementById("setup-card").hidden = settings.keepList.length > 0;
  document.getElementById("checkin-card").hidden = settings.keepList.length === 0;
  renderCheckin(document.getElementById("checkin"), pickCheckinChats(chats, settings, yesterday), settings, refreshNumbersSoon);
}

// One number. "Warming up" until there's enough to go on; "≈" while it's rough.
function showTemp(t) {
  const node = document.getElementById("temp");
  node.textContent = formatTemp(t);
  node.classList.toggle("small", !!t && t.warmingUp);
  node.title = !t ? "" : t.warmingUp ? "Firsthand needs a few more chats before it can read your temperature." : `Likely between ${t.low}° and ${t.high}°.`;
}

let timer;
function refreshNumbersSoon() {
  clearTimeout(timer);
  // Re-read after a moment so the temperature reflects your answer, but keep
  // the check-in as it is so the "Saved" confirmations stay visible.
  timer = setTimeout(async () => {
    const [chats, settings] = await Promise.all([getChats(), getSettings()]);
    const s = summarizeDay(chats, settings, dayKey(Date.now()));
    showTemp(s.temp);
  }, 300);
}

document.getElementById("open-report").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("report/report.html") }));
document.getElementById("open-settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
document.getElementById("setup").addEventListener("click", () => chrome.runtime.openOptionsPage());
render();
