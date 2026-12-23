import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import { KO } from "../src/i18n-ko.js";
import { t, setLang, resolveUiLang, defaultChatLangs } from "../src/i18n.js";
import { features, matchSkill, classify, SKILL_PRESETS, CHORE_PRESETS, skillLabel, withKoreanKeywords, explainWhy } from "../src/classify.js";

const { keys } = createRequire(import.meta.url)("./i18n-keys.cjs");
const slots = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (s) => [...s.matchAll(/<\/?(\w+)/g)].map((m) => m[0]).sort();
const hrefs = (s) => [...s.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).sort();

test("every English string has a Korean translation", () => {
  const missing = keys().filter((k) => !Object.prototype.hasOwnProperty.call(KO, k));
  assert.deepEqual(missing, []);
});

test("no leftover Korean entries for strings that no longer exist", () => {
  const live = new Set(keys());
  assert.deepEqual(Object.keys(KO).filter((k) => !live.has(k)), []);
});

test("translations keep the same {slots}, tags and links", () => {
  for (const [en, ko] of Object.entries(KO)) {
    assert.deepEqual(slots(ko), slots(en), `slots in ${en}`);
    assert.deepEqual(tags(ko), tags(en), `tags in ${en}`);
    assert.deepEqual(hrefs(ko), hrefs(en), `links in ${en}`);
    assert.ok(ko.trim(), `empty translation for ${en}`);
  }
});

test("t falls back to English and fills slots", () => {
  setLang("ko");
  assert.equal(t("Settings"), "설정");
  assert.equal(t("Day {n} of 7", { n: 3 }), "7일 중 3일째");
  assert.equal(t("not a real key {x}", { x: 1 }), "not a real key 1");
  setLang("en");
  assert.equal(t("Day {n} of 7", { n: 3 }), "Day 3 of 7");
});

test("interface language follows the computer unless chosen", () => {
  assert.equal(resolveUiLang("auto", "ko-KR"), "ko");
  assert.equal(resolveUiLang("auto", "ko"), "ko");
  assert.equal(resolveUiLang("auto", "en-CA"), "en");
  assert.equal(resolveUiLang("auto", "ja"), "en");
  assert.equal(resolveUiLang("en", "ko-KR"), "en");
  assert.equal(resolveUiLang("ko", "en-US"), "ko");
  assert.deepEqual(defaultChatLangs("ko"), ["ko", "en"]);
  assert.deepEqual(defaultChatLangs("en"), ["en"]);
});

const keep = SKILL_PRESETS.slice(0, 3); // Essay writing, Coding, Math

test("Korean keywords match inside words, with or without spaces", () => {
  assert.equal(matchSkill("에세이를 써줘", keep), "Essay writing");
  assert.equal(matchSkill("파이썬 코드에서 에러가 나", keep), "Coding");
  assert.equal(matchSkill("이 적분 어떻게 풀어?", keep), "Math");
  assert.equal(matchSkill("결론 문단 바꿔써 줘", keep), "Essay writing");
  assert.equal(matchSkill("오늘 날씨 어때", keep), null);
});

test("chat languages limit which words count", () => {
  assert.equal(matchSkill("에세이를 써줘", keep, ["en"]), null);
  assert.equal(matchSkill("fix my essay", keep, ["ko"]), null);
  assert.equal(matchSkill("my 에세이 intro", keep, ["en", "ko"]), "Essay writing");
});

test("English typo tolerance still works with Korean keywords present", () => {
  assert.equal(matchSkill("help with my esay intro", keep, ["en"]), "Essay writing");
});

test("Korean chats are classified", () => {
  const settings = { keepList: keep, chatLangs: ["ko", "en"] };
  assert.equal(classify({ firstMsg: "에세이 결론 문단 써줘", firstPasteChars: 1200, thinkMs: 8000 }, settings).tag, "offload");
  assert.equal(classify({ firstMsg: "이 증명이 왜 틀렸는지 설명해 줄래?", thinkMs: 120000 }, settings).tag, "augment");
});

test("Korean skill names show only in Korean", () => {
  setLang("ko");
  assert.equal(skillLabel("Coding"), "코딩");
  assert.equal(skillLabel("Lab reports"), "Lab reports");
  setLang("en");
  assert.equal(skillLabel("Coding"), "Coding");
});

test("why text is translated with the skill name", () => {
  const r = classify({ firstMsg: "에세이 결론 문단 써줘", firstPasteChars: 1200, thinkMs: 8000 }, { keepList: keep, chatLangs: ["ko"] });
  setLang("ko");
  const why = explainWhy(r);
  setLang("en");
  assert.match(why, /에세이·글쓰기/);
  assert.doesNotMatch(why, /[a-z]{4,}/);
});

test("older keep-lists gain Korean keywords without losing edits", () => {
  const old = [{ name: "Coding", keywords: ["code", "rust"] }, { name: "Lab reports", keywords: ["lab"] }];
  const out = withKoreanKeywords(old);
  assert.ok(out[0].keywords.includes("rust"));
  assert.ok(out[0].keywords.includes("코드"));
  assert.deepEqual(out[1], old[1]);
  assert.deepEqual(withKoreanKeywords(out), out); // runs twice safely
});

test("the content script's Korean skill names match the presets", () => {
  const src = fs.readFileSync(new URL("../src/content.js", import.meta.url), "utf8");
  const map = JSON.parse(src.match(/KO_SKILL_NAMES = (\{[^}]+\})/)[1]);
  assert.deepEqual(map, Object.fromEntries(SKILL_PRESETS.map((p) => [p.name, p.ko])));
  assert.ok(CHORE_PRESETS.every((p) => p.ko));
});

test("Korean wording moves the water temperature like English does", () => {
  const f = (firstMsg, s = {}) => features({ firstMsg }, s);
  assert.equal(f("에세이 써줘").doIt, 1);
  assert.equal(f("이 증명이 왜 틀렸어?").learn, 1);
  assert.equal(f("이 수업 드랍해야 할까", { deferEnabled: true }).judgment, 1);
  assert.equal(f("에세이 써줘", { chatLangs: ["en"] }).doIt, 0, "only languages you chat in");
  assert.equal(f("write my essay", { chatLangs: ["ko"] }).doIt, 0);
  const heat = (firstMsg) => classify({ firstMsg, thinkMs: 600000 }, { keepList: SKILL_PRESETS }).handover;
  assert.ok(heat("에세이 써줘") > heat("에세이가 왜 어색한지 설명해 줄래?"));
});
