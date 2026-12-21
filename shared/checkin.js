// checkin.js — the 3-tap morning check-in, used by both the popup and the
// report page. For each chat it asks:
//   1. Which keep-list skill did this touch?
//   2. Did you try it yourself first?   (only asked if a skill was picked)
//   3. Glad you used AI here?
// Answers go to background.js, which saves them. Your answer always beats
// the automatic guess.

import { TAGS, PLAIN, tagFromSelfLabel, skillLabel, explainWhy } from "../src/classify.js";
import { t } from "../src/i18n.js";
import { siteLabel } from "./format.js";

/** Make an element: el("button", {class: "x"}, "text") */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const child of children) node.append(child); // strings become text, never HTML
  return node;
}

export function tagPill(tag) {
  const plain = PLAIN[TAGS[tag].outcome];
  return el("span", { class: "tag", style: `background:${plain.color}`, title: `${t(TAGS[tag].label)}: ${t(TAGS[tag].meaning)}` }, t(plain.label));
}

function choiceRow(options, onPick) {
  const row = el("div", { class: "row", role: "group" });
  for (const [value, label] of options) {
    const b = el("button", { type: "button", "aria-pressed": "false" }, label);
    b.addEventListener("click", () => {
      for (const other of row.children) other.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-pressed", "true");
      onPick(value);
    });
    row.append(b);
  }
  return row;
}

/**
 * Render the check-in for `chats` (from pickCheckinChats) into `container`.
 * `onChange` runs after each saved answer, so the page can refresh numbers.
 */
export function renderCheckin(container, chats, settings, onChange = () => {}, { demo = false } = {}) {
  container.replaceChildren();
  if (chats.length === 0) {
    container.append(el("p", { class: "note" }, t("Nothing to check in on. Nice.")));
    return;
  }
  // One chat at a time, so the check-in never looks like homework.
  let i = 0;
  const show = () => {
    container.replaceChildren();
    if (i >= chats.length) {
      container.append(el("p", { class: "done" }, t("All done for yesterday. Thanks.")));
      return;
    }
    const answered = () => { onChange(); i += 1; setTimeout(show, 900); };
    container.append(el("p", { class: "note" }, t("{n} of {total}", { n: i + 1, total: chats.length })), renderOne(chats[i], settings, answered, demo));
  };
  show();
}

function renderOne(chat, settings, onChange, demo) {
  const send = (msg) => (demo ? Promise.resolve() : chrome.runtime.sendMessage(msg)); // the tour saves nothing
  const box = el("div", { class: "checkin-chat" });
  const answer = { skill: undefined, triedFirst: undefined, glad: undefined };
  const guess = el("p", { class: "note" }, t("Firsthand guessed"), " ", tagPill(chat.result.tag), ` · ${explainWhy(chat.result)}`);
  const site = siteLabel(chat.site);
  box.append(el("div", { class: "t" }, chat.title || (chat.firstMsg || t("Untitled chat")).slice(0, 80)), el("div", { class: "note" }, site), guess);

  const skills = settings.keepList.map((s) => [s.name, skillLabel(s.name)]);
  skills.push([null, t("None of them")]);

  const triedBox = el("div");
  const gladBox = el("div");

  box.append(el("div", { class: "q" }, t("Which keep-list skill did this touch?")), choiceRow(skills, (v) => {
    answer.skill = v;
    answer.triedFirst = undefined;
    triedBox.replaceChildren();
    if (v) {
      triedBox.append(el("div", { class: "q" }, t("Did you try it yourself first?")), choiceRow([[true, t("Yes")], [false, t("No")]], (v) => { answer.triedFirst = v; maybeSave(); }));
    }
    maybeSave();
  }), triedBox);

  gladBox.append(el("div", { class: "q" }, t("Glad you used AI here?")), choiceRow([["yes", t("Yes")], ["meh", t("Meh")], ["no", t("No")]], (g) => { answer.glad = g; maybeSave(); }));
  box.append(gladBox);

  const skip = el("button", { type: "button", class: "link", style: "margin-top:10px" }, t("Skip this one"));
  skip.addEventListener("click", async () => {
    await send({ type: "skip-checkin", key: chat.key });
    box.replaceChildren(el("p", { class: "note" }, t("Skipped.")));
    onChange();
  });
  box.append(skip);

  async function maybeSave() {
    const complete = answer.skill !== undefined && answer.glad !== undefined && (answer.skill === null || answer.triedFirst !== undefined);
    if (!complete) return;
    const self = { skill: answer.skill, triedFirst: answer.triedFirst ?? null, glad: answer.glad };
    await send({ type: "self-label", key: chat.key, self });
    box.replaceChildren(el("div", { class: "t" }, chat.title || t("Chat")), el("p", { class: "done" }, t("Saved as"), " ", tagPill(tagFromSelfLabel(self))));
    onChange();
  }
  return box;
}
