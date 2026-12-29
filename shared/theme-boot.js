// theme-boot.js — runs before the page is drawn, so dark mode never flashes
// white first. Chrome's storage can't be read that early, so theme.js keeps a
// one-word copy of the setting in localStorage for this script.
try {
  if (localStorage.getItem("theme") === "dark") document.documentElement.dataset.theme = "dark";
} catch (e) {}
