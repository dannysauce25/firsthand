import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, matchSkill, SKILL_PRESETS } from "../src/classify.js";
import { summarizeWeek, summarizeDay, pickCheckinChats, morningNotice, formatTemp } from "../src/temperature.js";
import { applyUpdate, mergeChats, DEFAULT_SETTINGS } from "../src/store.js";
import { ago } from "../shared/format.js";

const settings = { ...DEFAULT_SETTINGS, keepList: SKILL_PRESETS.slice(0, 3) };
const at = (day, h) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d, h).getTime(); };

test("classify copes with chats that have no text (privacy setting off)", () => {
  const r = classify({ firstMsgLen: 240, firstPasteChars: 0, thinkMs: 4000, msgCount: 1 }, settings);
  assert.ok(r.tag in { augment: 1, delegate: 1, reflex: 1, offload: 1, defer: 1 });
  assert.ok(r.handover >= 0 && r.handover <= 1);
});

test("classify copes with an empty keep-list and missing fields", () => {
  const r = classify({}, { keepList: [] });
  assert.equal(typeof r.tag, "string");
  assert.equal(r.skill, null);
});

test("matchSkill ignores blank keywords and special characters", () => {
  const list = [{ name: "C++", keywords: ["", "  ", "c++"] }];
  assert.equal(matchSkill("why does my c++ code segfault", list), "C++");
  assert.equal(matchSkill("anything at all", list), null);
});

test("an empty week has no temperature and no crash", () => {
  const w = summarizeWeek({}, settings, "2026-12-20");
  assert.equal(w.count, 0);
  assert.equal(w.temp, null);
  assert.equal(formatTemp(w.temp), "–");
  assert.equal(summarizeDay({}, settings, "2026-12-20").count, 0);
  assert.equal(morningNotice({}, settings, "2026-12-19"), null);
});

test("chats without a send time are ignored, not counted as today", () => {
  const chats = { "chatgpt:x": { key: "chatgpt:x", firstMsg: "write my essay" } };
  assert.equal(summarizeWeek(chats, settings, "2026-12-20").count, 0);
});

test("skipped chats are not asked about again", () => {
  const chats = {
    a: { key: "a", firstSendAt: at("2026-12-19", 10), firstMsg: "write my essay intro", checkinSkipped: true },
    b: { key: "b", firstSendAt: at("2026-12-19", 11), firstMsg: "solve this integral" },
  };
  const picked = pickCheckinChats(chats, settings, "2026-12-19");
  assert.deepEqual(picked.map((c) => c.key), ["b"]);
});

test("check-in asks about at most 5 chats, one tap each", () => {
  const chats = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`k${i}`, { key: `k${i}`, firstSendAt: at("2026-12-19", 8 + i), firstMsg: "write my essay" }]));
  assert.equal(pickCheckinChats(chats, settings, "2026-12-19").length, 5);
});

test("applyUpdate never turns a missing counter into NaN", () => {
  const c = applyUpdate({}, { inc: { pasteChars: undefined, msgCount: 1 } });
  assert.equal(c.pasteChars, 0);
  assert.equal(c.msgCount, 1);
});

test("mergeChats keeps the real chat's title over the pending one", () => {
  const m = mergeChats({ title: "old", copyChars: 5 }, { title: "real", copyChars: 10 });
  assert.equal(m.title, "real");
  assert.equal(m.copyChars, 15);
});

test("ago() reads naturally", () => {
  const now = Date.now();
  assert.equal(ago(now - 10_000), "just now");
  assert.equal(ago(now - 10 * 60_000), "10 min ago");
  assert.equal(ago(now - 5 * 3600_000), "5 h ago");
  assert.equal(ago(now - 3 * 86400_000), "3 days ago");
});

import { endOfToday, isPaused } from "../src/store.js";
import { PLAIN, TAGS } from "../src/classify.js";

test("pause lasts until midnight tonight", () => {
  const noon = new Date(2026, 11, 20, 12, 0).getTime();
  const end = endOfToday(noon);
  assert.equal(end, new Date(2026, 11, 21, 0, 0).getTime());
  assert.equal(isPaused({ pausedUntil: end }, noon), true);
  assert.equal(isPaused({ pausedUntil: end }, end + 1), false);
  assert.equal(isPaused({}, noon), false);
});

test("every tag has a plain-word label people see", () => {
  for (const info of Object.values(TAGS)) assert.ok(PLAIN[info.outcome].label);
  assert.deepEqual(Object.values(PLAIN).map((p) => p.label), ["I did it", "Outsourced", "Chore"]);
});

import { firstWeekDay } from "../src/store.js";
test("first week: day 1 to 7 from the first time it was turned on, then nothing", () => {
  const start = new Date(2026, 0, 5, 22, 30).getTime(); // late evening
  const at = (d, h = 9) => new Date(2026, 0, 5 + d, h).getTime();
  assert.equal(firstWeekDay({ startedAt: 0, consentAt: 0 }, at(0)), 0, "not turned on");
  assert.equal(firstWeekDay({ startedAt: start }, at(0, 23)), 1);
  assert.equal(firstWeekDay({ startedAt: start }, at(1, 0)), 2, "a new calendar day, not 24 hours");
  assert.equal(firstWeekDay({ startedAt: start }, at(6)), 7);
  assert.equal(firstWeekDay({ startedAt: start }, at(7)), 0, "over after a week");
  assert.equal(firstWeekDay({ startedAt: start, consentAt: at(3) }, at(4)), 5, "turning off and on doesn't restart it");
  assert.equal(firstWeekDay({ consentAt: start }, at(2)), 3, "older installs fall back to consentAt");
});
