import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guess } from "../src/model.js";
import { classify, SKILL_PRESETS, TEXT_MODEL_ON } from "../src/classify.js";

const on = { keepList: [], choreList: [], textModel: true };

test("the extension gives the same answers as the Python that trained the model", () => {
  const samples = JSON.parse(readFileSync(new URL("fixtures/model-parity.json", import.meta.url), "utf8"));
  for (const { text, probs } of samples) {
    const got = guess(text);
    for (const label of Object.keys(probs)) assert.ok(Math.abs(got[label] - probs[label]) < 1e-5, `${JSON.stringify(text.slice(0, 40))} ${label}: ${got[label]} vs ${probs[label]}`);
  }
});

test("the model is off by default, so the keyword rules decide", () => {
  assert.equal(TEXT_MODEL_ON, false);
  assert.equal(classify({ firstMsg: "here's my proof, is step 3 valid?" }, { keepList: [] }).source, "rules");
});

test("turned on, it labels English and Korean messages", () => {
  const tag = (firstMsg, s = on) => classify({ firstMsg }, s).tag;
  assert.equal(tag("here's my proof, did i get step 3 right?"), "augment");
  assert.equal(tag("내가 풀어봤는데 이 부분 맞는지 봐줘"), "augment");
  assert.equal(tag("write a 1500 word essay about the french revolution"), "reflex"); // shown as Outsourced
  assert.equal(tag("convert this list to a table"), "delegate");
  assert.equal(tag("write my essay about the french revolution", { ...on, keepList: SKILL_PRESETS }), "offload");
});

test("your own answer, your chore list and the defer tag still win over the model", () => {
  const self = classify({ firstMsg: "write my essay", self: { override: "augment" } }, on);
  assert.equal(self.source, "you");
  const chore = classify({ firstMsg: "write an email to my landlord" }, { ...on, choreList: [{ name: "Emails", keywords: ["email"] }] });
  assert.deepEqual([chore.source, chore.tag, chore.handover, chore.kept], ["rules", "delegate", 0, 0]);
  assert.equal(classify({ firstMsg: "should i drop my stats course" }, { ...on, deferEnabled: true }).tag, "defer");
});

test("keywords take over when the model isn't sure or has no text", () => {
  assert.equal(classify({ title: "Essay help" }, on).source, "rules");
  const p = Math.max(...Object.values(guess("zzqx")));
  assert.equal(classify({ firstMsg: "zzqx" }, on).source, p >= 0.4 ? "model" : "rules");
});

test("the probabilities stay valid and behaviour still moves them", () => {
  for (const firstMsg of ["write my essay", "why is the sky blue", "표로 만들어줘", "fix this code", "코드 고쳐줘"]) {
    for (const keepList of [[], SKILL_PRESETS]) {
      const calm = classify({ firstMsg, thinkMs: 600000, msgCount: 12 }, { ...on, keepList });
      const heavy = classify({ firstMsg, thinkMs: 2000, firstPasteChars: 900, copyChars: 1500 }, { ...on, keepList });
      for (const r of [calm, heavy]) assert.ok(r.handover >= 0 && r.kept >= 0 && r.handover + r.kept <= 1 + 1e-9);
      assert.ok(heavy.handover >= calm.handover, firstMsg);
    }
  }
});
