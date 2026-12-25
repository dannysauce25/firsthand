import { test } from "node:test";
import assert from "node:assert/strict";
import { temperature, formatTemp, tempChange, endOfDay, dayKey, previousDay, summarizeDay, pickCheckinChats, morningNotice, summarizeWeek } from "../src/temperature.js";
import { SKILL_PRESETS, CHORE_PRESETS } from "../src/classify.js";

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

const label = (all, tags) => Object.fromEntries(Object.entries(all).map(([k, c]) => [k, tags[k] ? { ...c, self: { override: tags[k] } } : c]));
const DAY = "2026-12-19";

test("chats you haven't labelled carry no label and don't move the water", () => {
  const s = summarizeDay(chats, settings, DAY);
  assert.equal(s.count, 3);
  assert.equal(s.labelled, 0);
  assert.equal(s.handedOver, 0);
  assert.equal(s.mainCause, null);
  assert.ok(s.chats.every((c) => c.result.tag === null));
  assert.equal(s.temp.n, 0);
  assert.equal(formatTemp(s.temp), "Warming up");
  const one = label(chats, { "claude:b": "augment" });
  const alone = { "claude:b": one["claude:b"] };
  assert.deepEqual(summarizeDay(one, settings, DAY).temp, summarizeDay(alone, settings, DAY).temp, "the unlabelled chats add nothing");
});

test("summarizeDay counts your labels and finds the main cause", () => {
  const s = summarizeDay(label(chats, { "chatgpt:a": "offload", "claude:b": "augment", "claude:c": "offload" }), settings, DAY);
  assert.equal(s.counts.offload, 2);
  assert.equal(s.mainCause, "offload");
  assert.equal(s.handedOver, 2);
  assert.ok(s.temp.temp > 40);
});

test("your fine-to-outsource list labels chores without asking", () => {
  const s = { ...settings, choreList: CHORE_PRESETS.filter((c) => c.name === "Formatting") };
  const [c] = summarizeDay(chats, s, "2026-12-18").chats;
  assert.equal(c.result.tag, "delegate");
  assert.equal(c.result.source, "list");
  assert.equal(pickCheckinChats(chats, s, "2026-12-18").length, 0);
});

test("check-in asks about keep-list chats first, then the longest, and skips labelled ones", () => {
  const extra = { ...chats,
    "claude:e": { key: "claude:e", firstSendAt: at(DAY, 9), firstMsg: "capital of peru", msgCount: 2 },
    "claude:f": { key: "claude:f", firstSendAt: at(DAY, 9), firstMsg: "gift ideas for mum", msgCount: 9 } };
  assert.deepEqual(pickCheckinChats(extra, settings, DAY).map((c) => c.key), ["chatgpt:a", "claude:b", "claude:c", "claude:f", "claude:e"]);
  assert.ok(!pickCheckinChats(label(extra, { "chatgpt:a": "delegate" }), settings, DAY).some((c) => c.key === "chatgpt:a"));
});

test("morning notice asks when there are chats to label, and reports once they are", () => {
  const ask = morningNotice(chats, settings, DAY);
  assert.equal(ask.title, "Who did the thinking yesterday?");
  assert.match(ask.message, /^3 chats with AI/);
  const done = morningNotice(label(chats, { "chatgpt:a": "offload", "claude:b": "augment", "claude:c": "offload" }), settings, DAY);
  assert.match(done.title, /^Yesterday's water: warming up$/); // 3 labels is not enough evidence yet
  assert.match(done.message, /chats? with no first try/);
  const skipped = Object.fromEntries(Object.entries(chats).map(([k, c]) => [k, { ...c, checkinSkipped: true }]));
  assert.equal(morningNotice(skipped, settings, DAY).message, "3 chats", "nothing claimed about skipped chats");
  assert.equal(morningNotice(chats, settings, "2026-12-10"), null);
});

test("week summary covers 7 days", () => {
  const w = summarizeWeek(chats, settings, "2026-12-20");
  assert.equal(w.days.length, 7);
  assert.equal(w.count, 4);
});
