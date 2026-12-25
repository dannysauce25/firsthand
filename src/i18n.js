// i18n.js — English and Korean. English text is its own key: t("Settings")
// gives "설정" when Firsthand speaks Korean, and the English otherwise, so a
// missing translation shows English instead of breaking. {name} fills in values.
//
// The language follows the computer's (Chrome's) language unless you pick one
// in Settings. Pure apart from reading that language; no network.
import { KO } from "./i18n-ko.js";

let current = "en";

/** Chrome's (or the computer's) language, e.g. "ko-KR" or "en-CA". */
export function systemLang() {
  try {
    if (globalThis.chrome && chrome.i18n && chrome.i18n.getUILanguage) return chrome.i18n.getUILanguage();
  } catch (e) {}
  return (globalThis.navigator && navigator.language) || "en";
}

/** "en" or "ko" from the setting ("auto", "en" or "ko"). */
export function resolveUiLang(setting, sys = systemLang()) {
  if (setting === "en" || setting === "ko") return setting;
  return /^ko\b/i.test(String(sys)) ? "ko" : "en";
}

/** Which chat languages to listen for when you haven't chosen. */
export function defaultChatLangs(uiLang) {
  return uiLang === "ko" ? ["ko", "en"] : ["en"];
}

export function setLang(lang) { current = lang === "ko" ? "ko" : "en"; }
export function getLang() { return current; }

/** The locale for dates and numbers, matching the language shown. */
export function locale() {
  if (current === "ko") return "ko-KR";
  const sys = systemLang();
  return /^en\b/i.test(sys) ? sys : "en-US";
}

/** Translate `en` (and fill {name} slots from `vars`). */
export function t(en, vars) {
  let s = current === "ko" && Object.prototype.hasOwnProperty.call(KO, en) ? KO[en] : en;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
  return s;
}

/**
 * Translate a page's fixed text: every element with data-i18n swaps its
 * contents (our own strings, which may hold <b>, <i> or <a>), and
 * data-i18n-attr="placeholder,title" swaps those attributes. Safe to call
 * again after switching language.
 */
export function applyI18n(root = document) {
  if (root.documentElement) root.documentElement.lang = current;
  for (const el of root.querySelectorAll("[data-i18n]")) {
    if (!el.dataset.i18nKey) el.dataset.i18nKey = el.innerHTML.trim().replace(/\s+/g, " ");
    el.innerHTML = t(el.dataset.i18nKey);
  }
  for (const el of root.querySelectorAll("[data-i18n-attr]")) {
    for (const attr of el.dataset.i18nAttr.split(",")) {
      const keyAttr = `data-i18n-${attr}`;
      if (!el.hasAttribute(keyAttr)) el.setAttribute(keyAttr, el.getAttribute(attr) || "");
      el.setAttribute(attr, t(el.getAttribute(keyAttr)));
    }
  }
}

/** Pick the language from settings (or the computer) and translate the page. */
export function initLang(settings) {
  setLang(resolveUiLang(settings && settings.uiLang));
  if (typeof document !== "undefined") applyI18n(document);
}
