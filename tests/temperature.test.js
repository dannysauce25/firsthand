import { test } from "node:test";
import assert from "node:assert/strict";
import { temperature, dayKey, previousDay, summarizeDay, pickCheckinChats, morningNotice, summarizeWeek } from "../src/temperature.js";
import { SKILL_PRESETS } from "../src/classify.js";

const settings = { keepList: SKILL_PRESETS.slice(0, 3) };
const at = (day, h) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d, h).getTime(); };

test("temperature follows the formula", () => {
  const mk = (tag, confidence) => ({ result: { tag, confidence } });
  assert.equal(temperature([]), null);
  assert.equal(temperature([mk("augment", 1), mk("offload", 1)]), 50);
  assert.equal(temperature([mk("offload", 0.5), mk("reflex", 1)]), 50); // (0.5 + 0.5) / 2
  assert.equal(temperature([mk("delegate", 1)]), 20);
});

test("day keys and previous days, across a month boundary", () => {
  assert.equal(dayKey(new Date(2026, 11, 19, 23, 59).getTime()), "2026-12-19");
  assert.equal(previousDay("2027-01-01"), "2026-12-31");
  assert.equal(previousDay("2026-12-20", 6), "2026-12-14");
});

const chats = {
  "chatgpt:a": { key: "chatgpt:a", firstSendAt: at("2026-12-19", 10), firstMsg: "write my essay intro", firstPasteChars: 800, thinkMs: 5000 },
  "claude:b": { key: "claude:b", firstSendAt: at("2026-12-19", 14), firstMsg: "explain how a lemma differs from a theorem", thinkMs: 400000 },
  "claude:c": { key: "claude:c", firstSendAt: at("2026-12-19", 16), firstMsg: "solve this integral for me", firstPasteChars: 50, thinkMs: 9000 },
  "claude:d": { key: "claude:d", firstSendAt: at("2026-12-18", 9), firstMsg: "format this as a table" },
};

test("summarizeDay counts and finds the main cause", () => {
  const s = summarizeDay(chats, settings, "2026-12-19");
  assert.equal(s.count, 3);
  assert.equal(s.counts.offload, 2);
  assert.equal(s.mainCause, "offload");
  assert.ok(s.temp > 40);
});

test("check-in picks likeliest offloads first and skips labelled chats", () => {
  const picked = pickCheckinChats(chats, settings, "2026-12-19", 2);
  assert.equal(picked.length, 2);
  assert.ok(picked.every((c) => c.result.tag === "offload"));
  const labelled = { ...chats, "chatgpt:a": { ...chats["chatgpt:a"], self: { skill: null, glad: "yes" } } };
  assert.ok(!pickCheckinChats(labelled, settings, "2026-12-19").some((c) => c.key === "chatgpt:a"));
});

test("morning notice compares with the day before", () => {
  const n = morningNotice(chats, settings, "2026-12-19");
  assert.match(n.title, /^Yesterday's water: \d+° \(up \d+°\)$/);
  assert.match(n.message, /chats? with no first try/);
  assert.equal(morningNotice(chats, settings, "2026-12-10"), null);
});

test("week summary covers 7 days", () => {
  const w = summarizeWeek(chats, settings, "2026-12-20");
  assert.equal(w.days.length, 7);
  assert.equal(w.count, 4);
});
