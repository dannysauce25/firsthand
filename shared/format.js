// format.js — small display helpers shared by the pages.
export const SITES_FOR_UI = [["chatgpt", "ChatGPT"], ["claude", "Claude"], ["gemini", "Gemini"], ["grok", "Grok"]];

/** "5 min ago", "3 h ago", "2 days ago" */
export function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export function timeOfDay(ts) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function siteLabel(site) {
  return Object.fromEntries(SITES_FOR_UI)[site] || site;
}
