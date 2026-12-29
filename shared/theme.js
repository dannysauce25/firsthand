// theme.js — dark mode: the moon/sun button at the top of each page. The
// choice is settings.dark (off unless you turn it on) and applies to every
// Firsthand page and the "Try first?" note. Colours are in ui.css.

const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
<path class="moon" d="M19.6 14.8 Q12.4 16.6 9.6 11.2 Q7.8 7.2 10.2 3.6 Q3.6 5.4 3.8 12.2 Q4.6 20 12.2 20.4 Q17.4 20.2 19.6 14.8Z"/>
<g class="sun"><path d="M12 7.6 Q16.2 7.5 16.4 11.8 Q16.3 16.3 12.1 16.4 Q7.7 16.4 7.6 12.1 Q7.6 7.8 12 7.6Z"/><path d="M12 2.4 l.1 2.2 M12 19.6 l-.1 2.1 M2.5 12.1 l2.1 -.1 M19.5 12 l2.1 .1 M5.2 5.4 l1.5 1.4 M17.4 17.3 l1.4 1.5 M18.9 5.2 l-1.5 1.5 M6.7 17.4 l-1.5 1.4"/></g></svg>`;

function applyTheme(dark) {
  if (dark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  const button = document.getElementById("theme");
  if (button) button.setAttribute("aria-checked", String(dark));
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {} // for theme-boot.js
}

/** Show the saved theme, wire the button, and follow changes made on other open pages. */
export function initTheme(settings) {
  const button = document.getElementById("theme");
  button.innerHTML = ICON; // our own constant markup
  button.addEventListener("click", async () => {
    const { settings: saved } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...saved, dark: !(saved && saved.dark) } });
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.settings) applyTheme(!!(changes.settings.newValue && changes.settings.newValue.dark));
  });
  applyTheme(!!settings.dark);
}
