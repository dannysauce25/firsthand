import { test } from "node:test";
import assert from "node:assert/strict";
import { temperature, formatTemp, tempChange, endOfDay, dayKey, previousDay, summarizeDay, pickCheckinChats, morningNotice, summarizeWeek } from "../src/temperature.js";
import { SKILL_PRESETS } from "../src/classify.js";

const settings = { keepList: SKILL_PRESETS.slice(0, 3) };
const at = (day, h) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d, h).getTime(); };

// A classified chat sent `daysAgo` before `asOf`, with given outcome probabilities.
const asOf = endOfDay("2026-12-19");
const mk = (handover, kept, { daysAgo = 0.5, skill = "Math" } = {}) => ({ firstSendAt: asOf - daysAgo * 86400000, result: { handover, kept, skill } });
const repeat = (n, f) => Array.from({ length: n }, f);

test("no chats means no temperature", () => {
  assert.equal(temperature([], asOf), null);
  assert.equal(formatTemp(null), "–");
});

test("one handover reads as warming up, not 100°", () => {
  const t = temperature([mk(1, 0)], asOf);
  assert.equal(t.temp, 53); // (0.6 + 1) / (2 + 1) with the 30° prior
  assert.equal(t.warmingUp, true);
  assert.equal(formatTemp(t), "Warming up");
});

test("chores don't cool the water", () => {
  const offloads = repeat(10, () => mk(0.75, 0.25));
  const chores = repeat(20, () => mk(0, 0, { skill: null }));
  const alone = temperature(offloads, asOf);
  assert.equal(alone.temp, temperature([...offloads, ...chores], asOf).temp);
  assert.ok(Math.abs(alone.temp - 68) <= 1); // the design doc example: 8.1 / 12, less a little fading
});

test("older chats fade with a 7-day half-life", () => {
  const recentKept = [...repeat(6, () => mk(1, 0, { daysAgo: 7 })), ...repeat(6, () => mk(0, 1, { daysAgo: 0.1 }))];
  assert.ok(temperature(recentKept, asOf).temp < 50);
  const recentHanded = [...repeat(6, () => mk(0, 1, { daysAgo: 7 })), ...repeat(6, () => mk(1, 0, { daysAgo: 0.1 }))];
  assert.ok(temperature(recentHanded, asOf).temp > 50);
});

test("chats outside the keep-list count less", () => {
  const inside = temperature([...repeat(5, () => mk(0, 1)), ...repeat(5, () => mk(1, 0))], asOf);
  const outsideHanded = temperature([...repeat(5, () => mk(0, 1)), ...repeat(5, () => mk(1, 0, { skill: null }))], asOf);
  assert.ok(outsideHanded.temp < inside.temp);
});

test("the number is always plain; approx only marks a wide range", () => {
  const many = temperature(repeat(60, (_, i) => mk(i % 2, 1 - (i % 2))), asOf);
  assert.equal(many.warmingUp, false);
  assert.equal(many.approx, false);
  assert.equal(formatTemp(many), `${many.temp}°`);
  const some = temperature(repeat(6, (_, i) => mk(i % 2, 1 - (i % 2))), asOf);
  assert.equal(some.approx, true);
  assert.match(formatTemp(some), /^\d+°$/, "no ≈ sign");
  assert.equal(tempChange(many, some), many.temp - some.temp);
  assert.equal(tempChange(many, temperature([mk(1, 0)], asOf)), null);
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
  assert.equal(s.handedOver, 2);
  assert.ok(s.temp.temp > 40);
});

test("check-in picks the most informative chats and skips labelled ones", () => {
  const picked = pickCheckinChats(chats, settings, "2026-12-19", 2);
  assert.equal(picked.length, 2);
  const score = (c) => c.result.handover * c.result.kept;
  assert.ok(score(picked[0]) >= score(picked[1]));
  const labelled = { ...chats, "chatgpt:a": { ...chats["chatgpt:a"], self: { skill: null, glad: "yes" } } };
  assert.ok(!pickCheckinChats(labelled, settings, "2026-12-19").some((c) => c.key === "chatgpt:a"));
});

test("morning notice compares with the day before", () => {
  const n = morningNotice(chats, settings, "2026-12-19");
  assert.match(n.title, /^Yesterday's water: warming up$/); // 4 chats is not enough evidence yet
  assert.match(n.message, /chats? with no first try/);
  assert.equal(morningNotice(chats, settings, "2026-12-10"), null);
});

test("week summary covers 7 days", () => {
  const w = summarizeWeek(chats, settings, "2026-12-20");
  assert.equal(w.days.length, 7);
  assert.equal(w.count, 4);
});
