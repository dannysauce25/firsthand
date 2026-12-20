// report.js — the weekly page: a Wrapped-style summary card you can save as
// an image, yesterday's check-in, then the details. Works from day one.
import { getChats, getSettings } from "../src/store.js";
import { TAGS, OUTCOME_LABELS } from "../src/classify.js";
import { dayKey, previousDay, summarizeWeek, pickCheckinChats, classifyAll, formatTemp, tempChange } from "../src/temperature.js";
import { usage, formatMinutes, conversationEquivalent, waterMood, skillTally } from "../src/quantity.js";
import { renderCheckin, el, tagPill } from "../shared/checkin.js";
import { installFilters, summaryCardMarkup, inlineFontCss, downloadCardPng, waterColor } from "../shared/art.js";
import { timeOfDay, siteLabel } from "../shared/format.js";

installFilters();
const $ = (id) => document.getElementById(id);
const dayName = (key, opts) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, opts); };
let cardData = null;

async function render() {
  const [chats, settings] = await Promise.all([getChats(), getSettings()]);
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
  renderCheckin($("checkin-box"), waiting, settings, () => setTimeout(renderNumbersOnly, 300));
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
    skills: tally.skills,
    other: tally.other,
  };
  // Our own markup; every piece of user text in it goes through esc().
  $("card").innerHTML = summaryCardMarkup(cardData);

  // The story beside the card, in plain sentences.
  const lines = [];
  if (week.count === 0) {
    lines.push("No chats yet this week.", "Use ChatGPT or Claude as usual and come back.");
  } else {
    lines.push(`You spent <em>${formatMinutes(u.minutes)}</em> with AI this week.`);
    lines.push(`That's ${conversationEquivalent(u.minutes)}.`);
    lines.push(`${u.turns} back-and-forths, ${u.perChat} per chat.`);
    const diff = tempChange(week.temp, lastWeek.temp);
    if (week.temp.warmingUp) lines.push("The water is still warming up. A few more chats and Firsthand can read it.");
    else if (diff == null) lines.push(`Your water: ${formatTemp(week.temp)}. Next week you'll see the change.`);
    else lines.push(diff === 0 ? "Same water as last week." : diff < 0 ? `Down <em>${-diff}°</em> from last week. Cooler water.` : `Up ${diff}° from last week.`);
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
    const bar = el("div", { class: "b", title: `${d.day}: ${formatTemp(d.temp)}, ${d.count} chat${d.count === 1 ? "" : "s"}, ${formatMinutes(mins)}` }, fill);
    if (readable) bar.append(el("span", { class: "v", style: `bottom:calc(${h}% + 2px)` }, formatTemp(d.temp)));
    return bar;
  }));
  $("bar-labels").replaceChildren(...week.days.map((d) => {
    const mins = usage(d.chats).minutes;
    return el("span", {}, dayName(d.day, { weekday: "short" }), el("br"), d.count ? `${mins}m` : "");
  }));

  // ---- Keep-list skills
  if (settings.keepList.length === 0) $("skills").replaceChildren(el("p", {}, "No keep-list yet. Pick up to 3 skills in Settings."));
  else $("skills").replaceChildren(...settings.keepList.map((skill) => {
    const dots = el("div", { class: "dots", "aria-label": `${skill.name}, last 7 days` });
    for (const d of week.days) {
      const touched = d.chats.filter((c) => c.result.skill === skill.name);
      const offloaded = touched.some((c) => c.result.tag === "offload");
      const color = offloaded ? TAGS.offload.color : touched.length ? TAGS.augment.color : "";
      dots.append(el("i", { style: color ? `background:${color}` : "", title: `${d.day}: ${offloaded ? "handed over" : touched.length ? "used AI, did own thinking" : "no AI"}` }));
    }
    return el("div", { class: "skill" }, el("span", {}, skill.name), dots);
  }));

  // ---- Every chat (folded away by default)
  $("all-chats-label").textContent = `Every chat this week (${week.count})`;
  const days = [...week.days].reverse().filter((d) => d.count);
  $("days").replaceChildren(...(days.length ? days.map((d) => el("div", { class: "day" },
    el("h3", {}, `${dayName(d.day, { weekday: "long", month: "short", day: "numeric" })} · ${d.handedOver} of ${d.count} handed over`),
    ...d.chats.map((c) => el("div", { class: "chat" },
      el("time", {}, timeOfDay(c.firstSendAt)),
      tagPill(c.result.tag),
      el("span", { class: "t" }, c.title || (c.firstMsg || "Untitled chat").slice(0, 90)),
      el("span", { class: "w" }, `${siteLabel(c.site)} · ${c.msgCount || 0} message${c.msgCount === 1 ? "" : "s"} · ${c.result.source === "you" ? "You" : "Guess"}: ${c.result.why}`),
    )),
  )) : [el("p", { class: "note" }, "No chats this week yet.")]));

  // ---- Rubric
  $("rubric").tBodies[0].replaceChildren(...Object.entries(TAGS).filter(([t]) => t !== "defer" || settings.deferEnabled).map(([t, info]) => el("tr", {}, el("td", {}, tagPill(t)), el("td", {}, OUTCOME_LABELS[info.outcome]), el("td", {}, info.meaning))));
}

async function renderNumbersOnly() {
  const [chats, settings] = await Promise.all([getChats(), getSettings()]);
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

render();
