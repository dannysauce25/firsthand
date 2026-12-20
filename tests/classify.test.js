import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, matchSkill, tagFromSelfLabel, SKILL_PRESETS } from "../src/classify.js";

const settings = { keepList: SKILL_PRESETS.slice(0, 3), deferEnabled: false };

test("matchSkill finds whole words only", () => {
  assert.equal(matchSkill("help with my essay intro", settings.keepList), "Essay writing");
  assert.equal(matchSkill("the codex of hammurabi", settings.keepList), null); // "code" inside "codex"
  assert.equal(matchSkill("prove this lemma", settings.keepList), "Math");
});

test("your own answer always wins", () => {
  const chat = { firstMsg: "write my essay", firstPasteChars: 900, thinkMs: 2000, self: { skill: "Essay writing", triedFirst: true, glad: "yes" } };
  const r = classify(chat, settings);
  assert.equal(r.tag, "augment");
  assert.equal(r.confidence, 1);
  assert.equal(r.source, "you");
});

test("self labels map to tags", () => {
  assert.equal(tagFromSelfLabel({ skill: "Math", triedFirst: false }), "offload");
  assert.equal(tagFromSelfLabel({ skill: "Math", triedFirst: true }), "augment");
  assert.equal(tagFromSelfLabel({ skill: null, glad: "yes" }), "delegate");
  assert.equal(tagFromSelfLabel({ skill: null, glad: "meh" }), "reflex");
});

test("keep-list skill + do-it ask + big paste + quick = confident offload", () => {
  const r = classify({ firstMsg: "write the conclusion paragraph for this essay", firstPasteChars: 1200, thinkMs: 8000 }, settings);
  assert.equal(r.tag, "offload");
  assert.equal(r.confidence, 0.75);
  assert.equal(r.skill, "Essay writing");
});

test("asking to understand a keep-list skill is augment", () => {
  const r = classify({ firstMsg: "why does my python function return None?", thinkMs: 600000 }, settings);
  assert.equal(r.tag, "augment");
  assert.equal(r.skill, "Coding");
});

test("chores outside the keep-list are delegate", () => {
  assert.equal(classify({ firstMsg: "format this into a table please" }, settings).tag, "delegate");
});

test("short one-off questions are reflex", () => {
  assert.equal(classify({ firstMsg: "capital of australia", firstMsgLen: 19, msgCount: 1 }, settings).tag, "reflex");
});

test("defer only fires when turned on", () => {
  const chat = { firstMsg: "should i drop my stats course or keep going this term, I am really unsure what to do", firstMsgLen: 90, msgCount: 4 };
  assert.notEqual(classify(chat, settings).tag, "defer");
  assert.equal(classify(chat, { ...settings, deferEnabled: true }).tag, "defer");
});
