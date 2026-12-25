// format.js — small display helpers shared by the pages.
import { t, locale } from "../src/i18n.js";
export const SITES_FOR_UI = [["chatgpt", "ChatGPT"], ["claude", "Claude"], ["gemini", "Gemini"], ["grok", "Grok"]];

/** "5 min ago", "3 h ago", "2 days ago" */
export function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 90) return t("just now");
  if (s < 3600) return t("{n} min ago", { n: Math.round(s / 60) });
  if (s < 86400 * 2) return t("{n} h ago", { n: Math.round(s / 3600) });
  return t("{n} days ago", { n: Math.round(s / 86400) });
}

export function timeOfDay(ts) {
  return new Date(ts).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
}

export function siteLabel(site) {
  return Object.fromEntries(SITES_FOR_UI)[site] || site;
}
