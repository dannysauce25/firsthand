// tour.js — the first-time tour: a few skippable steps over an example week.
// Each step either opens a note in the middle of the page or lights up one
// part of the page with a note beside it. Back, Next, Skip, and the keyboard
// (← → Esc) all work.

import { el } from "./checkin.js";
import { calmFrog } from "./card.js";
import { t } from "../src/i18n.js";

/**
 * steps: [{ target?: "#css-selector", title, body, next?: "button text" }]
 * onDone(skipped): runs when the tour ends.
 */
export function startTour(steps, onDone) {
  const shade = el("div", { class: "tour-shade" });
  const spot = el("div", { class: "tour-spot", hidden: "" });
  const note = el("div", { class: "tour-note card", role: "dialog", "aria-modal": "true", "aria-labelledby": "tour-title" });
  document.body.append(shade, spot, note);
  // The page stays put during the tour: only Back / Next move it.
  document.documentElement.classList.add("touring");
  const block = (e) => { if (!note.contains(e.target)) e.preventDefault(); };
  const SCROLL_KEYS = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"]);
  const blockKeys = (e) => { if (SCROLL_KEYS.has(e.key) && !(e.key === " " && e.target.closest && e.target.closest("button"))) e.preventDefault(); };
  window.addEventListener("wheel", block, { passive: false });
  window.addEventListener("touchmove", block, { passive: false });
  window.addEventListener("keydown", blockKeys);
  let i = 0;

  function end(skipped) {
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", place);
    window.removeEventListener("wheel", block);
    window.removeEventListener("touchmove", block);
    window.removeEventListener("keydown", blockKeys);
    document.documentElement.classList.remove("touring");
    shade.remove(); spot.remove(); note.remove();
    onDone(skipped);
  }

  function onKey(e) {
    if (e.key === "Escape") end(true);
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  }

  function go(d) {
    const n = i + d;
    if (n < 0) return;
    if (n >= steps.length) return end(false);
    i = n;
    show();
  }

  function place() {
    const step = steps[i];
    const target = step.target && document.querySelector(step.target);
    if (!target) {
      spot.hidden = true;
      shade.classList.add("dim");
      note.classList.add("center");
      note.style.left = note.style.top = "";
      return;
    }
    shade.classList.remove("dim");
    note.classList.remove("center");
    const r = target.getBoundingClientRect();
    const pad = 10;
    spot.hidden = false;
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
    // The note goes beside the target if there's room, otherwise below or above it.
    const w = note.offsetWidth, h = note.offsetHeight, vw = innerWidth, vh = innerHeight;
    let left, top;
    if (r.right + pad + 20 + w < vw) { left = r.right + pad + 20; top = Math.min(Math.max(16, r.top), vh - h - 16); }
    else if (r.bottom + pad + 16 + h < vh) { left = Math.min(Math.max(16, r.left), vw - w - 16); top = r.bottom + pad + 16; }
    else if (r.top - pad - 16 - h > 16) { left = Math.min(Math.max(16, r.left), vw - w - 16); top = r.top - pad - 16 - h; }
    else { left = vw - w - 24; top = vh - h - 24; } // tall target: bottom-right corner, clear of its heading
    note.style.left = `${left}px`;
    note.style.top = `${top}px`;
  }

  function show() {
    const step = steps[i];
    const first = i === 0, last = i === steps.length - 1;
    const progress = el("div", { class: "tour-progress", "aria-label": t("Step {n} of {total}", { n: i + 1, total: steps.length }) }, el("i", { style: `width:${(100 * (i + 1)) / steps.length}%` }));
    const buttons = el("div", { class: `row tour-buttons${first ? " start" : ""}` });
    if (!first) buttons.append(el("button", { type: "button", onclick: () => go(-1) }, t("Back")));
    buttons.append(el("button", { type: "button", class: "primary", onclick: () => go(1) }, step.next || (last ? t("Done") : t("Next"))));
    const close = el("button", { type: "button", class: "tour-close link", "aria-label": t("Skip the tour"), onclick: () => end(true) }, "✕");
    const art = step.art ? el("div", { class: "tour-art" }) : "";
    if (art) art.innerHTML = calmFrog(); // our own drawing, no user text
    note.replaceChildren(close, art, el("h3", { id: "tour-title" }, step.title), ...[].concat(step.body).map((p) => el("p", {}, p)), first ? "" : progress, buttons);
    if (first) note.append(el("button", { type: "button", class: "link", style: "display:block;margin:10px auto 0", onclick: () => end(true) }, t("Skip this short tour")));
    const target = step.target && document.querySelector(step.target);
    if (target) target.scrollIntoView({ block: "center", behavior: "instant" });
    requestAnimationFrame(place);
    note.querySelector(".primary").focus();
  }

  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", place);
  show();
}
