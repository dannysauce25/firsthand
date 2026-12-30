import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lookFor, morningLook } from "../src/look.js";
import { summaryCardMarkup, popupArt, cut, ems } from "../shared/card.js";

const deg = (temp) => ({ temp, warmingUp: false });

test("soft under 50°, original from 50°, messy from 75°, soft while there's no reading", () => {
  assert.deepEqual([0, 49, 50, 74, 75, 100].map((d) => lookFor(deg(d))), ["soft", "soft", "original", "original", "messy", "messy"]);
  assert.equal(lookFor(null), "soft");
  assert.equal(lookFor({ temp: 90, warmingUp: true }), "soft");
});

test("the look is set for the day: labels given today don't change it until tomorrow", () => {
  const settings = { keepList: [{ name: "Essay writing", keywords: ["essay"] }] };
  const day = 864e5;
  const now = new Date(2026, 11, 30, 10).getTime();
  const chat = (i, ago, label, at) => ({ key: `claude:${i}`, site: "claude", firstMsg: "my essay", firstSendAt: now - ago, self: label && { override: label, at } });
  const chats = {};
  for (let i = 0; i < 12; i++) chats[i] = chat(i, 2 * day + i, "augment", now - 2 * day);
  assert.equal(morningLook(chats, settings, now), "soft");
  for (let i = 12; i < 90; i++) chats[i] = chat(i, day, "offload", now); // yesterday's chats, labelled this morning
  assert.equal(morningLook(chats, settings, now), "soft");
  assert.equal(morningLook(chats, settings, now + 3600e3), "soft");
  assert.equal(morningLook(chats, settings, now + day), "messy");
});

const data = (over = {}) => ({
  range: "Dec 19 – Dec 25", temp: deg(56), mood: "Getting warm", minutesText: "4 h 48 min", equivalent: "about 10 coffee chats with a friend",
  usage: { chats: 20, turns: 117 }, busiest: "Thursday", skills: [{ name: "Essay writing", chats: 4, kept: 2 }, { name: "Coding", chats: 3, kept: 0 }, { name: "Math", chats: 3, kept: 1 }], other: 10, ...over,
});

test("every picture the cards and popup ask for is in the package", () => {
  for (const look of ["soft", "original", "messy"]) for (const temp of [null, deg(5), deg(60), deg(100)]) {
    for (const [, name] of (summaryCardMarkup(data({ look, temp })) + popupArt(temp, look)).matchAll(/look\/([a-z0-9-]+\.webp)/g)) {
      assert.ok(fs.existsSync(new URL(`../shared/look/${name}`, import.meta.url)), name);
    }
  }
});

test("the messy card only says ouch about a skill you kept none of", () => {
  assert.match(summaryCardMarkup(data({ look: "messy" })), /ouch/);
  assert.doesNotMatch(summaryCardMarkup(data({ look: "messy", skills: [{ name: "Math", chats: 3, kept: 1 }] })), /ouch/);
  assert.doesNotMatch(summaryCardMarkup(data({ look: "messy", skills: [{ name: "Math", chats: 0, kept: 0 }] })), /ouch/);
});

test("long names are cut to fit, short ones left alone", () => {
  assert.equal(cut("Math", "hand", 116, 17), "Math");
  const long = cut("Writing grant applications for the lab", "hand", 116, 17);
  assert.match(long, /…$/);
  assert.ok(ems(long, "hand") * 17 <= 125);
});
