import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// sites.js is a classic script (content scripts can't be modules), so load it in a sandbox.
const sandbox = { globalThis: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(readFileSync(new URL("../src/sites.js", import.meta.url), "utf8"), sandbox);
const S = sandbox.FirsthandSites;

test("recognises the sites", () => {
  assert.equal(S.siteForHost("chatgpt.com"), "chatgpt");
  assert.equal(S.siteForHost("claude.ai"), "claude");
  assert.equal(S.siteForHost("example.com"), null);
});

test("reads chat ids from addresses", () => {
  assert.equal(S.chatIdFromPath("chatgpt", "/c/6760a1b2-1234-8000-abcd-0123456789ab"), "6760a1b2-1234-8000-abcd-0123456789ab");
  assert.equal(S.chatIdFromPath("chatgpt", "/g/g-abc-tutor/c/xyz-1"), "xyz-1");
  assert.equal(S.chatIdFromPath("chatgpt", "/"), null);
  assert.equal(S.chatIdFromPath("claude", "/chat/0f3e9a2c-aaaa-bbbb-cccc-111122223333"), "0f3e9a2c-aaaa-bbbb-cccc-111122223333");
  assert.equal(S.chatIdFromPath("claude", "/new"), null);
});

test("cleans titles", () => {
  assert.equal(S.SITES.chatgpt.cleanTitle("ChatGPT"), null);
  assert.equal(S.SITES.chatgpt.cleanTitle("Essay intro help"), "Essay intro help");
  assert.equal(S.SITES.claude.cleanTitle("Lemma vs theorem - Claude"), "Lemma vs theorem");
  assert.equal(S.SITES.claude.cleanTitle("Claude"), null);
});

test("Gemini: chat ids and titles", () => {
  assert.equal(S.siteForHost("gemini.google.com"), "gemini");
  assert.equal(S.chatIdFromPath("gemini", "/app/9a8b7c6d5e4f"), "9a8b7c6d5e4f");
  assert.equal(S.chatIdFromPath("gemini", "/app"), null);
  assert.equal(S.SITES.gemini.cleanTitle("Gemini"), null);
  assert.equal(S.SITES.gemini.cleanTitle("\u200eGemini"), null);
  assert.equal(S.SITES.gemini.cleanTitle("Essay outline - Gemini"), "Essay outline");
});

test("ChatGPT's own page titles are not chat titles", () => {
  assert.equal(S.SITES.chatgpt.cleanTitle("ChatGPT: Chat, Work, Create & Code with AI"), null);
  assert.equal(S.SITES.chatgpt.cleanTitle("ChatGPT - Free"), null);
  assert.equal(S.SITES.chatgpt.cleanTitle("ChatGPT tips for essays"), "ChatGPT tips for essays");
});

test("Grok: chat ids and titles", () => {
  assert.equal(S.siteForHost("grok.com"), "grok");
  assert.equal(S.siteForHost("x.com"), null, "Grok inside X is not covered");
  assert.equal(S.chatIdFromPath("grok", "/c/4f1c2b3a-1111-2222-3333-444455556666"), "4f1c2b3a-1111-2222-3333-444455556666");
  assert.equal(S.chatIdFromPath("grok", "/"), null);
  assert.equal(S.SITES.grok.cleanTitle("Grok"), null);
  assert.equal(S.SITES.grok.cleanTitle("Essay outline - Grok"), "Essay outline");
});
