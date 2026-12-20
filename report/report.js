// report.js — the weekly report page. Works from day one ("this week so far").
import { getChats, getSettings } from "../src/store.js";
import { TAGS } from "../src/classify.js";
import { dayKey, previousDay, summarizeWeek, pickCheckinChats } from "../src/temperature.js";
import { renderCheckin, el, tagPill } from "../shared/checkin.js";
import { timeOfDay, siteLabel } from "../shared/format.js";

const $ = (id) => document.getElementById(id);
const dayName = (key, opts) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, opts); };

async function render() {
  const [chats, settings] = await Promise.all([getChats(), getSettings()]);
  const today = dayKey(Date.now());
  const week = summarizeWeek(chats, settings, today);
  const lastWeek = summarizeWeek(chats, settings, previousDay(today, 7));

  // ---- Hero
  $("range").textContent = `${dayName(week.days[0].day, { month: "short", day: "numeric" })} to ${dayName(today, { month: "short", day: "numeric" })}`;
  $("temp").textContent = week.temp == null ? "–" : `${week.temp}°`;
  if (week.temp == null) $("change").textContent = "No chats captured yet. Use ChatGPT or Claude as usual and come back.";
  else if (lastWeek.temp == null) $("change").textContent = "Your first week. Next week you'll see the change.";
  else {
    const diff = week.temp - lastWeek.temp;
    $("change").textContent = diff === 0 ? "Same as last week." : diff < 0 ? `Down ${-diff}° from last week. Cooler water.` : `Up ${diff}° from last week.`;
  }
  const labelled = week.chats.filter((c) => c.result.source === "you").length;
  $("figs").replaceChildren(
    el("div", {}, el("b", {}, String(week.count)), "chats"),
    el("div", {}, el("b", {}, String(week.counts.offload)), "offloads"),
    el("div", {}, el("b", {}, String(week.counts.augment)), "augments"),
    el("div", {}, el("b", {}, `${labelled}`), "labelled by you"),
  );
  const level = week.temp == null ? 0 : Math.max(8, week.temp) / 100;
  $("water").setAttribute("y", String(220 - 160 * level));
  $("water").setAttribute("height", String(160 * level));

  // ---- Check-in for yesterday
  const waiting = pickCheckinChats(chats, settings, previousDay(today));
  $("checkin-section").hidden = waiting.length === 0 || settings.keepList.length === 0;
  renderCheckin($("checkin-box"), waiting, settings, () => setTimeout(renderNumbersOnly, 300));
  if (location.hash === "#checkin" && waiting.length) $("checkin").scrollIntoView();

  renderBody(week, settings);
}

function renderBody(week, settings) {
  // ---- Day bars
  $("bars").replaceChildren(...week.days.map((d) => {
    const bar = el("div", { class: d.temp == null ? "empty" : "", style: `height:${d.temp == null ? 2 : Math.max(4, d.temp)}%`, title: `${d.day}: ${d.temp == null ? "no chats" : d.temp + "°"}` });
    if (d.temp != null) bar.append(el("span", {}, `${d.temp}°`));
    return bar;
  }));
  $("bar-labels").replaceChildren(...week.days.map((d) => el("span", {}, dayName(d.day, { weekday: "short" }))));

  // ---- Tag split
  $("split").replaceChildren(...Object.entries(week.counts).filter(([, n]) => n).map(([t, n]) => el("span", { style: `width:${(100 * n) / week.count}%;background:${TAGS[t].color}`, title: `${TAGS[t].label}: ${n}` })));
  $("keys").replaceChildren(...Object.entries(TAGS).filter(([t]) => t !== "defer" || settings.deferEnabled).map(([t, info]) => el("span", {}, el("i", { style: `background:${info.color}` }), `${info.label} ${week.counts[t]}`)));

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

  // ---- Every chat
  const days = [...week.days].reverse().filter((d) => d.count);
  $("days").replaceChildren(...(days.length ? days.map((d) => el("div", { class: "day" },
    el("h3", {}, `${dayName(d.day, { weekday: "long", month: "short", day: "numeric" })} · ${d.temp}°`),
    ...d.chats.map((c) => el("div", { class: "chat" },
      el("time", {}, timeOfDay(c.firstSendAt)),
      tagPill(c.result.tag),
      el("span", { class: "t" }, c.title || (c.firstMsg || "Untitled chat").slice(0, 90)),
      el("span", { class: "w" }, `${siteLabel(c.site)} · ${c.result.source === "you" ? "You" : "Guess"}: ${c.result.why}`),
    )),
  )) : [el("p", { class: "note" }, "No chats this week yet.")]));

  // ---- Rubric
  $("rubric").tBodies[0].replaceChildren(...Object.entries(TAGS).map(([t, info]) => el("tr", {}, el("td", {}, tagPill(t)), el("td", {}, String(info.weight)), el("td", {}, info.meaning + (t === "defer" && !settings.deferEnabled ? " (off; turn on in Settings)" : "")))));
}

async function renderNumbersOnly() {
  const [chats, settings] = await Promise.all([getChats(), getSettings()]);
  const week = summarizeWeek(chats, settings, dayKey(Date.now()));
  $("temp").textContent = week.temp == null ? "–" : `${week.temp}°`;
  renderBody(week, settings);
}

render();
