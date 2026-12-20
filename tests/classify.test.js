import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, matchSkill, tagFromSelfLabel, features, handoverProb, fitWeights, PRIOR_WEIGHTS, SKILL_PRESETS } from "../src/classify.js";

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

test("your answer sets the handover probability exactly", () => {
  const off = classify({ firstMsg: "x", self: { skill: "Math", triedFirst: false } }, settings);
  assert.deepEqual([off.handover, off.kept], [1, 0]);
  const chore = classify({ firstMsg: "x", self: { skill: null, glad: "yes" } }, settings);
  assert.deepEqual([chore.handover, chore.kept], [0, 0]);
});

test("handover probability rises with offload signals", () => {
  const plain = classify({ firstMsg: "my essay about rivers", thinkMs: 600000, msgCount: 1 }, settings);
  const heavy = classify({ firstMsg: "write my essay about rivers", firstPasteChars: 900, thinkMs: 5000, copyChars: 1500 }, settings);
  const learning = classify({ firstMsg: "explain why my essay thesis is weak", thinkMs: 600000, msgCount: 12 }, settings);
  assert.ok(heavy.handover > 0.9);
  assert.ok(plain.handover > learning.handover);
  assert.ok(Math.abs(plain.handover + plain.kept - 1) < 1e-9); // keep-list chats are never chores
});

test("chores outside the keep-list are mostly not counted", () => {
  const r = classify({ firstMsg: "format this into a table please" }, settings);
  assert.ok(r.handover + r.kept <= 0.4 + 1e-9);
});

test("check-in answers tune the weights toward what you said", () => {
  // You keep saying big pastes were your own drafts, tried first.
  const labelled = Array.from({ length: 12 }, () => ({ firstMsg: "my essay", firstPasteChars: 900, self: { skill: "Essay writing", triedFirst: true } }));
  const w = fitWeights(labelled, settings);
  assert.ok(w.bigPaste < PRIOR_WEIGHTS.bigPaste);
  const x = features({ firstMsg: "my essay", firstPasteChars: 900 }, settings);
  assert.ok(handoverProb(x, w) < handoverProb(x));
  assert.deepEqual(fitWeights([], settings), PRIOR_WEIGHTS);
});

test("the 'fine to outsource' list always counts as a chore, but the keep-list wins", () => {
  const s = { ...settings, choreList: [{ name: "Emails", keywords: ["email"] }] };
  const r = classify({ firstMsg: "write an email to my landlord", firstPasteChars: 900, thinkMs: 2000 }, s);
  assert.equal(r.tag, "delegate");
  assert.deepEqual([r.handover, r.kept], [0, 0]);
  const both = classify({ firstMsg: "write my essay and email it", thinkMs: 2000 }, s);
  assert.equal(both.skill, "Essay writing");
  assert.notEqual(both.tag, "delegate");
});

test("a label set in the report beats the rules and keeps the skill", () => {
  const r = classify({ firstMsg: "write my essay intro", self: { override: "augment" } }, settings);
  assert.equal(r.tag, "augment");
  assert.equal(r.skill, "Essay writing");
  assert.equal(r.source, "you");
  assert.deepEqual([r.handover, r.kept], [0, 1]);
  assert.equal(tagFromSelfLabel({ override: "delegate" }), "delegate");
  assert.equal(tagFromSelfLabel({ override: "nonsense", skill: null, glad: "no" }), "reflex");
});

test("matching forgives word endings and British spelling", () => {
  const kl = SKILL_PRESETS;
  assert.equal(matchSkill("summarise this for me?", kl), "Reading");
  assert.equal(matchSkill("I summarised it", kl), "Reading");
  assert.equal(matchSkill("debugging my loop", kl), "Coding");
  assert.equal(matchSkill("coding help", kl), "Coding");
  assert.equal(matchSkill("prove these theorems", kl), "Math");
  assert.equal(matchSkill("this is it", kl), null);
  assert.equal(matchSkill("a recipe for dinner", kl), null);
  assert.equal(matchSkill("the codex", kl), null, "still whole words");
});

test("the Try first? note matches exactly like the classifier", async () => {
  const { readFileSync } = await import("node:fs");
  const vm = await import("node:vm");
  const sandbox = { globalThis: {}, document: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(readFileSync(new URL("../src/nudge.js", import.meta.url), "utf8"), sandbox);
  const texts = ["summahrase this", "theorm", "essya help", "path finding", "summarise this for me?", "debugging my loop", "write my essay intro", "translating korean grammar", "capital of peru", "tl;dr this chapter", "explain the stack trace", "reply to this email"];
  for (const t of texts) assert.equal(sandbox.FirsthandNudge.matchSkill(t, SKILL_PRESETS), matchSkill(t, SKILL_PRESETS), t);
});

test("typos still match, but short words and look-alikes don't", () => {
  const kl = SKILL_PRESETS;
  for (const t of ["summahrase this", "sumarise this", "summarsie it", "debuging", "theorm", "essya help", "grammer", "messsage"]) assert.ok(matchSkill(t, kl), t);
  for (const t of ["the codex", "augmented reality", "a recipe for dinner", "path finding", "prof"]) assert.equal(matchSkill(t, kl), null, t);
});
