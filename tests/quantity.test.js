import { test } from "node:test";
import assert from "node:assert/strict";
import { chatMinutes, chatWords, usage, formatMinutes, conversationEquivalent, waterMood, skillTally } from "../src/quantity.js";

const MIN = 60000;

test("active time wins; older chats get a capped estimate", () => {
  assert.equal(chatMinutes({ activeMs: 5 * MIN, firstSendAt: 0, lastSendAt: 90 * MIN }), 5);
  assert.equal(chatMinutes({ firstSendAt: MIN, lastSendAt: 10 * MIN }), 10); // span + a minute
  assert.equal(chatMinutes({ firstSendAt: MIN, lastSendAt: 5 * 3600 * 1000 }), 60); // capped at an hour
  assert.equal(chatMinutes({ msgCount: 3 }), 3);
  assert.equal(chatMinutes({}), 0);
});

test("words typed are counted, or estimated from length", () => {
  assert.equal(chatWords({ wordsTyped: 42, firstMsgLen: 1000 }), 42);
  assert.equal(chatWords({ firstMsgLen: 55 }), 10);
  assert.equal(chatWords({}), 0);
});

test("usage adds up a week", () => {
  const u = usage([
    { activeMs: 20 * MIN, msgCount: 6, wordsTyped: 300 },
    { activeMs: 40 * MIN, msgCount: 2, wordsTyped: 220 },
  ]);
  assert.deepEqual(u, { chats: 2, minutes: 60, turns: 8, words: 520, perChat: 4, spokenMinutes: 4, pages: 2.1 });
  assert.equal(usage([]).perChat, 0);
});

test("minutes read naturally", () => {
  assert.equal(formatMinutes(0.4), "under a minute");
  assert.equal(formatMinutes(45), "45 min");
  assert.equal(formatMinutes(60), "1 h");
  assert.equal(formatMinutes(80), "1 h 20 min");
});

test("conversation equivalents scale with time", () => {
  assert.equal(conversationEquivalent(0), "less than saying hello");
  assert.equal(conversationEquivalent(6), "about a quick hallway chat");
  assert.equal(conversationEquivalent(22), "about a 20-minute phone call");
  assert.equal(conversationEquivalent(180), "about 6 coffee chats with a friend");
});

test("water mood names the temperature, cooler is better", () => {
  assert.equal(waterMood(null), "Warming up");
  assert.equal(waterMood({ temp: 90, warmingUp: true }), "Warming up");
  assert.equal(waterMood({ temp: 10 }), "Cool-headed");
  assert.equal(waterMood({ temp: 40 }), "Lukewarm");
  assert.equal(waterMood({ temp: 60 }), "Getting warm");
  assert.equal(waterMood({ temp: 80 }), "Simmering");
});

test("skill tally ranks skills and counts the rest", () => {
  const c = (skill, handover) => ({ result: { skill, handover, kept: 1 - handover } });
  const t = skillTally([c("Math", 0.9), c("Math", 0.2), c("Coding", 0.1), c(null, 0.5)], [{ name: "Coding" }, { name: "Math" }, { name: "Essay writing" }]);
  assert.deepEqual(t.skills, [{ name: "Math", chats: 2, kept: 1 }, { name: "Coding", chats: 1, kept: 1 }, { name: "Essay writing", chats: 0, kept: 0 }]);
  assert.equal(t.other, 1);
});
