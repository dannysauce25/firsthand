// checkin.js — the morning check-in, used by both the popup and the report
// page. For each chat it asks one thing, "Who did the thinking?", answered with
// one tap: I did it, Outsourced or Chore. It shows no guess, so the answer is
// really yours. Answers go to background.js, which saves them.

import { TAGS, PLAIN } from "../src/classify.js";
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

/** A label's colours: blue for cool, red for hot, yellow for neither. A page can soften them (see look.css). */
export const labelStyle = (outcome) => `background:var(--${outcome},${PLAIN[outcome].color});color:${PLAIN[outcome].ink}`;

export function tagPill(tag) {
  const plain = PLAIN[TAGS[tag].outcome];
  return el("span", { class: "tag", style: labelStyle(TAGS[tag].outcome), title: `${t(TAGS[tag].label)}: ${t(TAGS[tag].meaning)}` }, t(plain.label));
}

/** The three labels as buttons: one tap picks one. onPick gets the tag to save. */
export function labelChoices(onPick) {
  return el("div", { class: "row label-choices", role: "group", "aria-label": t("Choose a label") },
    ...[["augment", "kept"], ["offload", "handover"], ["delegate", "none"]].map(([tag, outcome]) => el("button", {
      type: "button", class: "tag", style: labelStyle(outcome), title: t(PLAIN[outcome].example), onclick: () => onPick(tag),
    }, t(PLAIN[outcome].label))));
}

/**
 * Render the check-in for `chats` (from pickCheckinChats) into `container`.
 * `onChange` runs after each saved answer, so the page can refresh numbers.
 */
export function renderCheckin(container, chats, onChange = () => {}, { demo = false } = {}) {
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
    const answered = () => { onChange(); i += 1; setTimeout(show, 700); };
    container.append(el("p", { class: "note" }, t("{n} of {total}", { n: i + 1, total: chats.length })), renderOne(chats[i], answered, demo));
  };
  show();
}

function renderOne(chat, onAnswer, demo) {
  const send = (msg) => (demo ? Promise.resolve() : chrome.runtime.sendMessage(msg)); // the tour saves nothing
  const box = el("div", { class: "checkin-chat" });
  let answered = false; // a quick double tap must not skip the next chat
  const finish = async (msg, ...said) => {
    if (answered) return;
    answered = true;
    await send({ ...msg, key: chat.key });
    box.replaceChildren(...said);
    onAnswer();
  };
  const name = chat.title || (chat.firstMsg || t("Untitled chat")).slice(0, 80);
  box.append(
    el("div", { class: "t" }, name),
    el("div", { class: "note" }, siteLabel(chat.site)),
    el("div", { class: "q" }, t("Who did the thinking?")),
    labelChoices((tag) => finish({ type: "set-label", tag }, el("div", { class: "t" }, name), el("p", { class: "done" }, t("Saved as"), " ", tagPill(tag)))),
    el("button", { type: "button", class: "link", style: "margin-top:10px", onclick: () => finish({ type: "skip-checkin" }, el("p", { class: "note" }, t("Skipped."))) }, t("Skip this one")),
  );
  return box;
}
