// options.js — settings: keep-list, notice time, privacy, export and delete.
import { getSettings, saveSettings, getChats } from "../src/store.js";
import { SKILL_PRESETS, CHORE_PRESETS, skillLabel, keywordsFor } from "../src/classify.js";
import { t, initLang, setLang, resolveUiLang, applyI18n, defaultChatLangs, locale, systemLang } from "../src/i18n.js";
import { el } from "../shared/checkin.js";
import { initTheme } from "../shared/theme.js";
import { installFilters, frogPot } from "../shared/art.js";

const saved = await getSettings();
initTheme(saved);
initLang(saved);
installFilters();
document.getElementById("welcome-pot").append(frogPot(15, { title: t("A frog relaxing in cool water") }));

const $ = (id) => document.getElementById(id);
const MAX_SKILLS = 3;
const MAX_CHORES = 6;
let settings;
// Dark mode is saved by its own button; keep this page's copy of the settings in step.
chrome.storage.onChanged.addListener((changes) => {
  if (settings && changes.settings) settings.dark = !!(changes.settings.newValue && changes.settings.newValue.dark);
});

function flash(id, text = t("Saved")) {
  $(id).textContent = text;
  setTimeout(() => ($(id).textContent = ""), 1500);
}

async function save(flashId) {
  settings.onboarded = settings.keepList.length > 0;
  await saveSettings(settings);
  await chrome.runtime.sendMessage({ type: "settings-changed" });
  if (flashId) flash(flashId);
}

function renderChores() {
  settings.choreList = settings.choreList || [];
  const chosen = settings.choreList.map((s) => s.name);
  const keep = settings.keepList.map((s) => s.name);
  $("chore-presets").replaceChildren(...CHORE_PRESETS.filter((p) => !keep.includes(p.name)).map((p) => {
    const on = chosen.includes(p.name);
    const b = el("button", { type: "button", "aria-pressed": String(on) }, skillLabel(p.name));
    b.addEventListener("click", () => {
      if (on) settings.choreList = settings.choreList.filter((s) => s.name !== p.name);
      else if (settings.choreList.length < MAX_CHORES) settings.choreList.push({ name: p.name, keywords: [...p.keywords] });
      else return flash("saved-chores", t("Six is the limit."));
      renderChores();
      save("saved-chores");
    });
    return b;
  }), ...settings.choreList.filter((c) => !CHORE_PRESETS.some((p) => p.name === c.name)).map((c) => {
    const b = el("button", { type: "button", "aria-pressed": "true", title: t("Click to remove") }, c.name);
    b.addEventListener("click", () => { settings.choreList = settings.choreList.filter((s) => s !== c); renderChores(); save("saved-chores"); });
    return b;
  }));
}

// A skill's keywords are filled in once, when its button is pressed, in the chat
// languages ticked at that moment. Ticking a language later never edits a box.
function renderSkills() {
  const chosenNames = settings.keepList.map((s) => s.name);
  $("presets").replaceChildren(...SKILL_PRESETS.map((p) => {
    const on = chosenNames.includes(p.name);
    const b = el("button", { type: "button", "aria-pressed": String(on) }, skillLabel(p.name));
    b.addEventListener("click", () => {
      if (on) settings.keepList = settings.keepList.filter((s) => s.name !== p.name);
      else if (settings.keepList.length < MAX_SKILLS) settings.keepList.push({ name: p.name, keywords: keywordsFor(p, settings.chatLangs) });
      else return flash("saved-skills", t("Three is the limit. Remove one first."));
      renderSkills();
      save("saved-skills");
    });
    return b;
  }));

  $("chosen").replaceChildren(...settings.keepList.map((skill) => {
    const area = el("textarea", { "aria-label": t("Keywords for {skill}", { skill: skillLabel(skill.name) }) });
    area.value = skill.keywords.join(", ");
    area.addEventListener("change", () => {
      skill.keywords = area.value.split(",").map((k) => k.trim()).filter(Boolean);
      save("saved-skills");
    });
    const remove = el("button", { type: "button" }, t("Remove"));
    remove.addEventListener("click", () => {
      settings.keepList = settings.keepList.filter((s) => s !== skill);
      renderSkills();
      save("saved-skills");
    });
    return el("div", { class: "skillcard" }, el("div", { class: "row", style: "justify-content:space-between" }, el("b", {}, skillLabel(skill.name)), remove), el("div", { class: "note" }, t("Keywords, separated by commas")), area);
  }));
}

/**
 * Language: what Firsthand speaks (follows the computer unless you pick), and
 * which languages your chats are in (English, Korean or both; at least one).
 */
function renderLanguage() {
  const sysName = resolveUiLang("auto", systemLang()) === "ko" ? "한국어" : "English";
  $("ui-lang-auto").textContent = t("Same as my computer ({lang})", { lang: sysName });
  $("ui-lang").value = settings.uiLang || "auto";
  const langs = settings.chatLangs && settings.chatLangs.length ? settings.chatLangs : defaultChatLangs(resolveUiLang(settings.uiLang));
  for (const box of $("chat-langs").querySelectorAll("input")) box.checked = langs.includes(box.value);
}

function wireLanguage() {
  $("ui-lang").addEventListener("change", async () => {
    settings.uiLang = $("ui-lang").value;
    await save();
    // Redraw the page in the new language.
    setLang(resolveUiLang(settings.uiLang));
    applyI18n(document);
    renderLanguage();
    renderConsent();
    renderSkills();
    renderChores();
    flash("saved-lang");
  });
  $("chat-langs").addEventListener("change", (e) => {
    const picked = [...$("chat-langs").querySelectorAll("input:checked")].map((b) => b.value);
    if (!picked.length) { e.target.checked = true; return flash("saved-lang", t("Pick at least one.")); }
    settings.chatLangs = picked;
    save("saved-lang");
  });
}

/** The yes/no on the welcome card. Until you say yes, nothing is recorded. */
function renderConsent() {
  const on = !!settings.consentAt;
  $("consent-box").hidden = on;
  $("consent-done").hidden = !on;
  $("consent-done").textContent = on ? t("Firsthand is on (since {date}). You can turn it off at the bottom of this page.", { date: new Date(settings.consentAt).toLocaleDateString(locale()) }) : "";
  $("pick-first").hidden = !on || settings.keepList.length > 0;
  $("turn-off").hidden = !on;
}

async function init() {
  settings = await getSettings();
  $("welcome").hidden = !(location.hash === "#welcome" || !settings.onboarded || !settings.consentAt);
  renderConsent();
  $("consent").addEventListener("click", async () => {
    settings.consentAt = Date.now();
    if (!settings.startedAt) settings.startedAt = settings.consentAt;
    await save();
    renderConsent();
    $("presets").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("turn-off").addEventListener("click", async () => {
    settings.consentAt = 0;
    await save();
    renderConsent();
    $("welcome").hidden = false;
    $("welcome").scrollIntoView({ behavior: "smooth" });
  });
  renderLanguage();
  wireLanguage();
  renderSkills();

  $("add-custom").addEventListener("click", () => {
    const name = $("custom-name").value.trim();
    if (!name) return;
    if (settings.keepList.length >= MAX_SKILLS) return flash("saved-skills", t("Three is the limit. Remove one first."));
    settings.keepList.push({ name, keywords: [name.toLowerCase()] });
    $("custom-name").value = "";
    renderSkills();
    save("saved-skills");
  });

  renderChores();
  $("add-chore").addEventListener("click", () => {
    const name = $("chore-name").value.trim();
    if (!name) return;
    if (settings.choreList.length >= MAX_CHORES) return flash("saved-chores", t("Six is the limit."));
    settings.choreList.push({ name, keywords: [name.toLowerCase()] });
    $("chore-name").value = "";
    renderChores();
    save("saved-chores");
  });

  $("notice-time").value = settings.noticeTime;
  $("notice-time").addEventListener("change", () => { settings.noticeTime = $("notice-time").value || "09:00"; save(); });
  $("test-notice").addEventListener("click", () => chrome.runtime.sendMessage({ type: "test-notice" }));

  $("store-msg").checked = settings.storeFirstMsg;
  $("store-msg").addEventListener("change", () => { settings.storeFirstMsg = $("store-msg").checked; save("saved-privacy"); });

  $("try-first").checked = !!settings.tryFirst;
  $("try-first").addEventListener("change", () => { settings.tryFirst = $("try-first").checked; save("saved-try"); });

  const chats = await getChats();
  const nChats = Object.keys(chats).length;
  $("data-count").textContent = t(nChats === 1 ? "{n} chat saved so far." : "{n} chats saved so far.", { n: nChats });

  $("export").addEventListener("click", async () => {
    const data = { exportedAt: new Date().toISOString(), version: chrome.runtime.getManifest().version, settings: await getSettings(), chats: await getChats() };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    el("a", { href: url, download: `firsthand-export-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });

  // Delete asks once, in words, before anything is erased.
  // Only one delete button shows at a time: the first opens the confirm, which replaces it.
  $("delete").addEventListener("click", () => { $("delete").hidden = true; $("delete-confirm").hidden = false; $("delete-no").focus(); });
  $("delete-no").addEventListener("click", () => { $("delete-confirm").hidden = true; $("delete").hidden = false; $("delete").focus(); });
  $("delete-yes").addEventListener("click", async () => {
    await chrome.runtime.sendMessage({ type: "delete-everything" });
    location.hash = "welcome";
    location.reload(); // starts over, as after a fresh install
  });
}

init();

document.getElementById("replay-tour").addEventListener("click", () => { location.href = chrome.runtime.getURL("report/report.html?tour=1"); });
