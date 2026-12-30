import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { sanitizeUpdate, validKey, urlOnSite, fromChatTab, fromExtensionPage, pruneOldText, SITE_HOSTS } from "../src/store.js";
import { esc } from "../shared/art.js";
import { summaryCardMarkup } from "../shared/card.js";

test("only known, well-typed fields from a chat tab are kept", () => {
  const clean = sanitizeUpdate({
    type: "chat-update", key: "claude:abc-1", site: "claude",
    set: { title: "Hi", url: "https://claude.ai/chat/abc-1", self: { skill: "Math", triedFirst: true, glad: "yes" } },
    setOnce: { firstMsg: "x".repeat(501), firstSendAt: 1766000000000, thinkMs: 900 },
    inc: { msgCount: 1, activeMs: -5, copyChars: Infinity, wordsTyped: 3, evil: 1 },
  });
  assert.deepEqual(clean, { set: { title: "Hi", url: "https://claude.ai/chat/abc-1" }, setOnce: { firstSendAt: 1766000000000 }, inc: { msgCount: 1 } });
});

test("a chat tab can't forge a check-in answer or rename fields", () => {
  const clean = sanitizeUpdate({ key: "chatgpt:x", site: "chatgpt", set: { self: { skill: null, glad: "yes" }, checkinSkipped: true, __proto__: { a: 1 } } });
  assert.deepEqual(clean, {});
});

test("malformed keys and sites are refused", () => {
  assert.equal(sanitizeUpdate({ key: "evil:abc", site: "evil", set: { title: "x" } }), null);
  assert.equal(sanitizeUpdate({ key: "claude:abc", site: "chatgpt" }), null); // site doesn't match key
  assert.equal(sanitizeUpdate({ key: "claude:../../x", site: "claude" }), null);
  assert.equal(sanitizeUpdate({ key: "claude:abc", site: "claude", set: "nope" }), null);
  assert.equal(validKey("chatgpt:pending-1734650000000"), true);
  assert.equal(validKey("__proto__:x"), false);
});

test("saved addresses must be https on the chat's own site", () => {
  assert.equal(urlOnSite("https://chatgpt.com/c/1", "chatgpt"), true);
  assert.equal(urlOnSite("http://chatgpt.com/c/1", "chatgpt"), false);
  assert.equal(urlOnSite("javascript:alert(1)", "chatgpt"), false);
  assert.equal(urlOnSite("https://chatgpt.com.evil.example/c/1", "chatgpt"), false);
  assert.equal(urlOnSite("https://claude.ai/chat/1", "chatgpt"), false);
  const clean = sanitizeUpdate({ key: "chatgpt:1", site: "chatgpt", set: { url: "javascript:alert(1)" } });
  assert.deepEqual(clean, {});
});

test("messages are trusted only from the right place", () => {
  const id = "abcdefghijklmnop";
  assert.equal(fromChatTab({ id, tab: { id: 1 }, url: "https://claude.ai/chat/1" }, id), true);
  assert.equal(fromChatTab({ id, tab: { id: 1 }, url: "https://evil.example/" }, id), false);
  assert.equal(fromChatTab({ id: "other-extension", tab: { id: 1 }, url: "https://claude.ai/" }, id), false);
  assert.equal(fromChatTab({ id, url: "https://claude.ai/" }, id), false); // not from a tab
  const origin = `chrome-extension://${id}/`;
  assert.equal(fromExtensionPage({ id, url: `${origin}popup/popup.html` }, origin), true);
  assert.equal(fromExtensionPage({ id, tab: { id: 1 }, url: "https://claude.ai/chat/1" }, origin), false);
  assert.equal(fromExtensionPage({}, origin), false);
});

test("message text and titles are deleted after 60 days; counts stay", () => {
  const now = Date.UTC(2027, 2, 1);
  const old = { key: "a", firstSendAt: now - 61 * 864e5, firstMsg: "secret", title: "Secret", msgCount: 4, activeMs: 1000 };
  const fresh = { key: "b", firstSendAt: now - 5 * 864e5, firstMsg: "recent", title: "Recent" };
  const out = pruneOldText({ a: old, b: fresh }, now);
  assert.deepEqual(out.a, { key: "a", firstSendAt: old.firstSendAt, msgCount: 4, activeMs: 1000 });
  assert.equal(out.b, fresh);
  assert.equal(pruneOldText(out, now), out); // nothing left to prune: same object, no write
});

test("store.js and sites.js agree on which sites are watched", () => {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(readFileSync(new URL("../src/sites.js", import.meta.url), "utf8"), sandbox);
  const fromSites = Object.fromEntries(Object.entries(sandbox.FirsthandSites.SITES).map(([id, s]) => [id, [...s.hosts]]));
  assert.deepEqual(fromSites, SITE_HOSTS);
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  const matches = manifest.content_scripts[0].matches;
  assert.deepEqual(matches.sort(), Object.values(SITE_HOSTS).flat().map((h) => `https://${h}/*`).sort());
});

test("the manifest stays minimal: no network hosts, no incognito, strict page policy", () => {
  const m = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  // activeTab only lets the popup see the tab you're on when you click the icon (no install warning).
  assert.deepEqual(m.permissions.sort(), ["activeTab", "alarms", "notifications", "storage"]);
  assert.equal(m.host_permissions, undefined);
  assert.equal(m.incognito, "not_allowed");
  assert.match(m.content_security_policy.extension_pages, /connect-src 'self'/);
  assert.match(m.content_security_policy.extension_pages, /script-src 'self';/);
});

test("the shareable card escapes user text and never includes chat titles", () => {
  for (const look of ["soft", "original", "messy"]) {
    const markup = summaryCardMarkup({
      look, range: "Dec 14 – 20", temp: { temp: 40 }, mood: "Lukewarm", minutesText: "1 h", equivalent: "about 2 coffee chats",
      usage: { chats: 1, turns: 2 }, busiest: "Monday", skills: [{ name: '<img src=x onerror="alert(1)">', chats: 1, kept: 1 }], other: 0,
    });
    assert.ok(!markup.includes("<img src=x"));
    assert.ok(markup.includes("&lt;img"));
    // Every picture on the card is one of ours, by a fixed relative address.
    for (const [, src] of markup.matchAll(/<img[^>]* src="([^"]*)"/g)) assert.match(src, /^\.\.\/shared\/look\/[a-z0-9-]+\.webp$/);
  }
  assert.equal(esc(`"'&<>`), "&quot;&#39;&amp;&lt;&gt;");
});

test("real timestamps (today's date) are kept; nonsense times are dropped", () => {
  const now = Date.now();
  const clean = sanitizeUpdate({ key: "chatgpt:x", site: "chatgpt", set: { lastSendAt: now }, setOnce: { firstSendAt: now } });
  assert.equal(clean.set.lastSendAt, now, "a send today is saved (this was silently dropped before)");
  assert.equal(clean.setOnce.firstSendAt, now);
  const bad = sanitizeUpdate({ key: "chatgpt:x", site: "chatgpt", set: { lastSendAt: now + 30 * 864e5 }, setOnce: { firstSendAt: 5 } });
  assert.equal(bad.set, undefined, "far future dropped");
  assert.equal(bad.setOnce, undefined, "1970 dropped");
});

test("runs on exactly four AI chat sites", () => {
  const m = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  const hosts = ["https://chatgpt.com/*", "https://claude.ai/*", "https://gemini.google.com/*", "https://grok.com/*"];
  assert.deepEqual(m.content_scripts.flatMap((c) => c.matches).sort(), hosts.sort());
  assert.deepEqual(m.web_accessible_resources.flatMap((w) => w.matches).sort(), hosts.sort());
  assert.equal(m.host_permissions, undefined);
});
