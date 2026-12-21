// report.js — the weekly page: a Wrapped-style summary card you can save as
// an image, yesterday's check-in, then the details. Works from day one.
import { getChats, getSettings } from "../src/store.js";
import { TAGS, PLAIN, skillLabel, explainWhy } from "../src/classify.js";
import { t, initLang, locale, getLang } from "../src/i18n.js";
const pill = (outcome) => el("span", { class: "tag", style: `background:${PLAIN[outcome].color}` }, t(PLAIN[outcome].label));
import { dayKey, previousDay, summarizeWeek, pickCheckinChats, classifyAll, formatTemp, tempChange } from "../src/temperature.js";
import { usage, formatMinutes, conversationEquivalent, waterMood, skillTally } from "../src/quantity.js";
import { renderCheckin, el, tagPill } from "../shared/checkin.js";
import { installFilters, summaryCardMarkup, inlineFontCss, downloadCardPng, waterColor } from "../shared/art.js";
import { timeOfDay, siteLabel } from "../shared/format.js";
import { startTour } from "../shared/tour.js";
import { demoChats, demoSettings } from "../src/demo.js";

initLang(await getSettings());
installFilters();
const $ = (id) => document.getElementById(id);
const dayName = (key, opts) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale(), opts); };
let cardData = null;
// ?tour=1: the first-time tour, over a made-up example week (never saved).
const TOUR = new URLSearchParams(location.search).has("tour");

async function load() {
  if (TOUR) return [demoChats(Date.now(), getLang()), demoSettings(getLang())];
  return Promise.all([getChats(), getSettings()]);
}

async function render() {
  const [chats, settings] = await load();
  const today = dayKey(Date.now());
  const all = classifyAll(chats, settings);
  const week = summarizeWeek(chats, settings, today, all);
  const lastWeek = summarizeWeek(chats, settings, previousDay(today, 7), all);
  const range = `${dayName(week.days[0].day, { month: "short", day: "numeric" })} – ${dayName(today, { month: "short", day: "numeric" })}`;
  $("range").textContent = range;

  renderHero(week, lastWeek, settings, range);

  // ---- Check-in for yesterday
  const waiting = pickCheckinChats(chats, settings, previousDay(today));
  $("checkin-section").hidden = waiting.length === 0 || settings.keepList.length === 0;
  renderCheckin($("checkin-box"), waiting, settings, () => setTimeout(renderNumbersOnly, 300), { demo: TOUR });
  if (location.hash === "#checkin" && waiting.length) $("checkin").scrollIntoView();

  renderBody(week, settings);
}

function renderHero(week, lastWeek, settings, range) {
  const u = usage(week.chats);
  const tally = skillTally(week.chats, settings.keepList);
  cardData = {
    range,
    temp: week.temp,
    mood: waterMood(week.temp),
    minutesText: formatMinutes(u.minutes),
    equivalent: conversationEquivalent(u.minutes),
    usage: u,
    busiest: (() => {
      const best = [...week.days].sort((a, b) => usage(b.chats).minutes - usage(a.chats).minutes)[0];
      return best && best.count ? dayName(best.day, { weekday: "long" }) : null;
    })(),
    skills: tally.skills.map((sk) => ({ ...sk, name: skillLabel(sk.name) })),
    other: tally.other,
  };
  // Our own markup; every piece of user text in it goes through esc().
  $("card").innerHTML = summaryCardMarkup(cardData);

  // The story beside the card, in plain sentences.
  const lines = [];
  if (week.count === 0) {
    lines.push(t("No chats yet this week."), t("Use ChatGPT, Claude, Gemini or Grok as usual and come back."));
  } else {
    lines.push(t("You spent <em>{time}</em> with AI this week.", { time: formatMinutes(u.minutes) }));
    lines.push(t("That's {what}.", { what: conversationEquivalent(u.minutes) }));
    lines.push(t("{turns} back-and-forths, {per} per chat.", { turns: u.turns, per: u.perChat }));
    const diff = tempChange(week.temp, lastWeek.temp);
    if (week.temp.warmingUp) lines.push(t("The water is still warming up. A few more chats and Firsthand can read it."));
    else if (diff == null) lines.push(t("Your water: {temp}. Next week you'll see the change.", { temp: formatTemp(week.temp) }));
    else lines.push(diff === 0 ? t("Same water as last week.") : diff < 0 ? t("Down <em>{n}°</em> from last week. Cooler water.", { n: -diff }) : t("Up {n}° from last week.", { n: diff }));
  }
  // Only numbers and our own words go into these lines, never chat text.
  $("story").innerHTML = lines.map((l) => `<p>${l}</p>`).join("");
}

function renderBody(week, settings) {
  // ---- Day bars: height = water at the end of the day, colour = how warm.
  $("bars").replaceChildren(...week.days.map((d) => {
    const readable = d.temp && !d.temp.warmingUp;
    const h = readable ? Math.max(6, d.temp.temp) : 3;
    const mins = usage(d.chats).minutes;
    const fill = el("div", { class: "fill", style: `height:${h}%;background:${readable ? waterColor(d.temp.temp) : "var(--rule)"}` });
    const bar = el("div", { class: "b", title: `${d.day}: ${formatTemp(d.temp)}, ${t(d.count === 1 ? "{n} chat" : "{n} chats", { n: d.count })}, ${formatMinutes(mins)}` }, fill);
    if (readable) bar.append(el("span", { class: "v", style: `bottom:calc(${h}% + 2px)` }, formatTemp(d.temp)));
    return bar;
  }));
  $("bar-labels").replaceChildren(...week.days.map((d) => {
    const mins = usage(d.chats).minutes;
    return el("span", {}, dayName(d.day, { weekday: "short" }), el("br"), d.count ? t("{n}m", { n: mins }) : "");
  }));

  // ---- Keep-list skills
  if (settings.keepList.length === 0) $("skills").replaceChildren(el("p", {}, t("No keep-list yet. Pick up to 3 skills in Settings.")));
  else $("skills").replaceChildren(...settings.keepList.map((skill) => {
    const dots = el("div", { class: "dots", "aria-label": t("{skill}, last 7 days", { skill: skillLabel(skill.name) }) });
    for (const d of week.days) {
      const touched = d.chats.filter((c) => c.result.skill === skill.name);
      const offloaded = touched.some((c) => c.result.tag === "offload");
      const color = offloaded ? PLAIN.handover.color : touched.length ? PLAIN.kept.color : "";
      dots.append(el("i", { style: color ? `background:${color}` : "", title: `${d.day}: ${offloaded ? t("handed over") : touched.length ? t("used AI, did own thinking") : t("no AI")}` }));
    }
    return el("div", { class: "skill" }, el("span", {}, skillLabel(skill.name)), dots);
  }));

  // ---- Every chat (folded away by default)
  $("all-chats-label").textContent = t("Every chat this week ({n})", { n: week.count });
  const days = [...week.days].reverse().filter((d) => d.count);
  $("days").replaceChildren(...(days.length ? days.map((d) => el("div", { class: "day" },
    el("h3", {}, `${dayName(d.day, { weekday: "long", month: "short", day: "numeric" })} · ${t("{n} of {total} handed over", { n: d.handedOver, total: d.count })}`),
    ...d.chats.map((c) => el("div", { class: "chat" },
      el("time", {}, timeOfDay(c.firstSendAt)),
      labelButton(c),
      el("span", { class: "t" }, c.title || (c.firstMsg || t("Untitled chat")).slice(0, 90)),
      el("span", { class: "w" }, `${siteLabel(c.site)} · ${t(c.msgCount === 1 ? "{n} message" : "{n} messages", { n: c.msgCount || 0 })} · ${c.result.source === "you" ? t("You") : t("Guess")}: ${explainWhy(c.result)}`),
    )),
  )) : [el("p", { class: "note" }, t("No chats this week yet."))]));

  // ---- Rubric
  // One row per label you see; research terms that share a label share a row.
  const shown = Object.entries(TAGS).filter(([t]) => t !== "defer" || settings.deferEnabled);
  $("rubric").tBodies[0].replaceChildren(...["kept", "none", "handover"].map((outcome) => {
    const tags = shown.filter(([, info]) => info.outcome === outcome);
    return el("tr", {}, el("td", {}, tagPill(tags[0][0])), el("td", {}, tags.map(([, i]) => t(i.label)).join(" / ")),
      el("td", {}, ...tags.map(([, i], n) => (tags.length > 1 ? el("div", {}, el("b", {}, `${t(i.label)}: `), t(i.meaning)) : t(i.meaning)))));
  }));
}

/** A chat's label as a button: tap it to choose I did it / Outsourced / Chore. */
function labelButton(chat) {
  const pillEl = tagPill(chat.result.tag);
  const b = el("button", { type: "button", class: "label-btn", "aria-label": t("Label: {label}. Change it", { label: pillEl.textContent }), title: t("Change this label") }, pillEl);
  b.addEventListener("click", () => {
    const menu = el("span", { class: "row label-menu", role: "group", "aria-label": t("Choose a label") },
      ...[["augment", "kept"], ["offload", "handover"], ["delegate", "none"]].map(([tag, outcome]) => {
        const opt = el("button", { type: "button", class: "tag", style: `background:${PLAIN[outcome].color};border:0` }, t(PLAIN[outcome].label));
        opt.addEventListener("click", async () => {
          if (!TOUR) await chrome.runtime.sendMessage({ type: "set-label", key: chat.key, tag });
          renderNumbersOnly();
        });
        return opt;
      }));
    b.replaceWith(menu);
    menu.querySelector("button").focus();
  });
  return b;
}

async function renderNumbersOnly() {
  if (TOUR) return;
  const [chats, settings] = await load();
  const today = dayKey(Date.now());
  const all = classifyAll(chats, settings);
  const week = summarizeWeek(chats, settings, today, all);
  renderHero(week, summarizeWeek(chats, settings, previousDay(today, 7), all), settings, $("range").textContent);
  renderBody(week, settings);
}

$("save").addEventListener("click", async () => {
  if (!cardData) return;
  const button = $("save");
  button.disabled = true;
  try {
    await downloadCardPng(summaryCardMarkup(cardData, await inlineFontCss()), `firsthand-${dayKey(Date.now())}.png`);
  } finally {
    button.disabled = false;
  }
});

render().then(() => { if (TOUR) runTour(); });

async function runTour() {
  document.querySelector(".top h1").append(el("span", { class: "demo-ribbon" }, t("example week")));
  startTour([
    { art: true, title: t("Let's take a quick tour"), body: t("It takes about 30 seconds. We'll walk through an example week, so you know what to expect."), next: t("Take the tour") },
    { target: "#card", title: t("Your week, as a card"), body: [t("Every week Firsthand draws your water."), t("Cooler water means you did more of your own thinking on the skills you care about. Hotter means you handed more of them to AI.")] },
    { target: "#story", title: t("How much, in real life"), body: t("Time with AI, how many back-and-forths, and what that would be as a real conversation.") },
    { target: "#save", title: t("Share it if you like"), body: t("Save the card as an image for your story. It shows totals only, never your chats.") },
    { target: "#checkin-section", title: t("Three taps each morning"), body: t("Firsthand guesses how each chat went. For a few of yesterday's chats it asks you, and your answer always wins.") },
    { title: t("Three kinds of chats"), body: ["kept", "handover", "none"].map((o) => el("span", { style: "display:block;text-align:left" }, pill(o), " ", t(PLAIN[o].example))) },
    { target: "#skills", title: t("Your keep-list"), body: t("Up to 3 skills you want to keep doing yourself. One circle a day shows whether you handed it over.") },
    { title: t("Everything stays here"), body: [t("Firsthand reads only what you type into ChatGPT, Claude, Gemini or Grok, never the AI's replies."), t("Nothing is sent anywhere. Message text is deleted after 60 days.")] },
    { title: t("Turn it on, pick your keep-list"), body: t("Next you'll see exactly what Firsthand saves and turn it on. Then choose up to 3 skills and use AI as you normally would. Tip: pin the frog to your toolbar (puzzle-piece menu → pin)."), next: t("Choose my skills") },
  ], async (skipped) => {
    const settings = await getSettings();
    if (!settings.onboarded || !settings.consentAt) location.href = chrome.runtime.getURL("options/options.html#welcome");
    else location.href = chrome.runtime.getURL("report/report.html");
  });
}
