// End-to-end test: loads the real extension into Chromium and drives
// stand-in pages shaped like ChatGPT and Claude.ai (served locally by
// intercepting those addresses, so nothing touches the real sites).
//
// Run:  npm run test:e2e        (needs Playwright: `npm i -g playwright` or a local install)
//
// What it checks, end to end through content.js -> background.js -> storage:
//   - a send by Enter and by the send button is captured once, not twice
//   - first message, title and chat id, and nothing beyond what the welcome page lists
//   - a new chat's "pending" record is renamed to its real id
//   - "Store first message" off keeps lengths but drops the text
//   - the popup, report and settings pages render with no errors

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { chromium } = require("playwright");

const EXT = path.resolve(__dirname, "../..");

const CHATGPT_PAGE = `<!doctype html><title>ChatGPT</title>
<textarea id="prompt-textarea"></textarea><textarea id="custom-instructions"></textarea><button data-testid="send-button" id="send">Send</button>
<script>
  const box = document.getElementById("prompt-textarea");
  function send(){ if(!box.value.trim()) return; box.value="";
    const id = new URLSearchParams(location.search).get("id") || "abc-123";
    if(!location.pathname.startsWith("/c/")) setTimeout(()=>{ history.pushState({}, "", "/c/" + id); setTimeout(()=>document.title="Essay intro help", 300); }, 200); }
  box.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); send(); }});
  document.getElementById("send").addEventListener("click", send);
</script>`;

const CLAUDE_PAGE = `<!doctype html><title>Claude</title>
<div class="ProseMirror" contenteditable="true" style="min-height:40px;border:1px solid"></div>
<button aria-label="Send message" id="send">↑</button>
<script>
  const box = document.querySelector(".ProseMirror");
  function send(){ if(!box.innerText.trim()) return; box.innerText="";
    if(!location.pathname.startsWith("/chat/")) setTimeout(()=>{ history.pushState({}, "", "/chat/0f3e9a2c-aaaa-bbbb-cccc-111122223333"); setTimeout(()=>document.title="Lemma vs theorem - Claude", 300); }, 200); }
  box.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); send(); }});
  document.getElementById("send").addEventListener("click", send);
</script>`;

// Like grok.com (Dec 2026): a Tiptap editor in a form, a button labelled "Submit",
// and Trusted Types, like the other rich-text sites.
const GROK_PAGE = `<!doctype html><title>Grok</title>
<form onsubmit="return false"><div class="tiptap ProseMirror" contenteditable="true" style="min-height:40px;border:1px solid"><p></p></div>
<button type="button" aria-label="Submit" id="send">↑</button></form>
<script>
  const box = document.querySelector(".tiptap");
  function send(){ if(!box.innerText.trim()) return; box.replaceChildren(document.createElement("p"));
    if(!location.pathname.startsWith("/c/")) setTimeout(()=>{ history.pushState({}, "", "/c/4f1c2b3a-1111-2222-3333-444455556666"); setTimeout(()=>document.title="Essay outline - Grok", 300); }, 200); }
  box.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); send(); }});
  document.getElementById("send").addEventListener("click", send);
</script>`;

const GEMINI_PAGE = `<!doctype html><title>Gemini</title>
<rich-textarea><div class="ql-editor" contenteditable="true" style="min-height:40px;border:1px solid"></div></rich-textarea>
<button aria-label="Send message" id="send">➤</button>
<script>
  const box = document.querySelector(".ql-editor");
  function send(){ if(!box.innerText.trim()) return; box.innerText="";
    if(location.pathname === "/app") setTimeout(()=>history.pushState({}, "", "/app/9a8b7c6d5e4f"), 200); }
  box.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); send(); }});
  document.getElementById("send").addEventListener("click", send);
</script>`;

// Signed-out ChatGPT (seen live, Dec 2026): a plain <textarea name="prompt">
// in a <form>, sent by submitting the form.
const CHATGPT_SIGNED_OUT_PAGE = `<!doctype html><title>ChatGPT: Chat, Work, Create & Code with AI</title>
<form id="f"><div><div><textarea id="mobile-composer-prompt" name="prompt"></textarea></div><button type="submit" aria-label="Send message">↑</button></div></form>
<script>
  const f = document.getElementById("f"), box = document.getElementById("mobile-composer-prompt");
  box.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); f.requestSubmit(); }});
  f.addEventListener("submit", e => { e.preventDefault(); if(!box.value.trim()) return; box.value="";
    if(!location.pathname.startsWith("/c/")) setTimeout(()=>history.pushState({}, "", "/c/signed-out-1"), 200); });
</script>`;

// A redesigned page whose message box matches none of our known selectors.
const UNKNOWN_LAYOUT_PAGE = `<!doctype html><title>Claude</title>
<main><div class="composer"><div class="editor"><div contenteditable="true" class="brand-new-editor" style="min-height:40px;border:1px solid"><p></p></div></div>
<div class="tools"><button aria-label="Send message" id="send">↑</button></div></div></main>
<div role="dialog"><div><textarea id="settings-box"></textarea><button aria-label="Send feedback">Send</button></div></div>
<script>
  const box = document.querySelector(".brand-new-editor");
  function send(){ if(!box.innerText.trim()) return; box.replaceChildren(document.createElement("p"));
    if(!location.pathname.startsWith("/chat/")) setTimeout(()=>history.pushState({}, "", "/chat/aaaa-unknown-layout"), 200); }
  box.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); send(); }});
  document.getElementById("send").addEventListener("click", send);
</script>`;

// A page that grabs Enter first (on window, capture phase) and stops it from
// reaching anyone else, then sends.
const STOPPER_PAGE = `<!doctype html><title>ChatGPT</title>
<div id="prompt-textarea" contenteditable="true" class="ProseMirror" style="min-height:40px;border:1px solid"></div>
<script>
  const box = document.getElementById("prompt-textarea");
  window.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); e.stopImmediatePropagation();
    if(!box.innerText.trim()) return; box.innerText=""; setTimeout(()=>history.pushState({}, "", "/c/stopper-1"), 200); }}, true);
</script>`;

// A page that sends with an unlabelled control we can't recognise at all.
const SILENT_PAGE = `<!doctype html><title>ChatGPT</title>
<textarea id="prompt-textarea"></textarea><div id="go" style="width:40px;height:40px;background:#000"></div>
<script>
  const box = document.getElementById("prompt-textarea");
  document.getElementById("go").addEventListener("mousedown", e => { e.preventDefault(); if(!box.value.trim()) return; box.value="";
    if(!location.pathname.startsWith("/c/")) setTimeout(()=>history.pushState({}, "", "/c/silent-1"), 200); });
</script>`;

// An editor that handles typing itself, so no normal "input" event fires
// (like Lexical-style editors), and whose send button only appears once
// there's text.
const SELF_TYPING_PAGE = `<!doctype html><title>Claude</title>
<div class="composer"><div contenteditable="true" aria-label="Write your prompt to Claude" class="editor" style="min-height:40px;border:1px solid"></div><span id="slot"></span></div>
<script>
  const box = document.querySelector(".editor"), slot = document.getElementById("slot");
  box.addEventListener("beforeinput", e => { e.preventDefault();
    if (e.inputType === "insertText") box.textContent += e.data;
    if (e.inputType === "deleteContentBackward") box.textContent = box.textContent.slice(0, -1);
    slot.innerHTML = box.textContent ? '<button aria-label="Send message" id="send">↑</button>' : ""; });
  box.addEventListener("keydown", e => { if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); if(!box.textContent.trim()) return; box.textContent=""; slot.innerHTML="";
    setTimeout(()=>history.pushState({}, "", "/chat/self-typing-1"), 200); }});
</script>`;

let context, worker, extId, userDir, tourOpenedOnInstall;
const errors = [];

async function storage() {
  return worker.evaluate(() => chrome.storage.local.get(null));
}
async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 200));
  }
  return last;
}

test.before(async () => {
  userDir = fs.mkdtempSync(path.join(os.tmpdir(), "firsthand-e2e-"));
  context = await chromium.launchPersistentContext(userDir, {
    headless: true,
    channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--headless=new"],
  });
  await context.route(/^https:\/\/chatgpt\.com\//, (r) => {
    const u = r.request().url();
    r.fulfill({ contentType: "text/html", body: u.includes("layout=signedout") ? CHATGPT_SIGNED_OUT_PAGE : u.includes("layout=stopper") ? STOPPER_PAGE : u.includes("layout=silent") ? SILENT_PAGE : CHATGPT_PAGE });
  });
  // Like the real Gemini (and Claude.ai), this page enforces Trusted Types.
  await context.route(/^https:\/\/gemini\.google\.com\//, (r) => r.fulfill({ contentType: "text/html", headers: { "content-security-policy": "require-trusted-types-for 'script'" }, body: GEMINI_PAGE }));
  await context.route(/^https:\/\/grok\.com\//, (r) => r.fulfill({ contentType: "text/html", headers: { "content-security-policy": "require-trusted-types-for 'script'" }, body: GROK_PAGE }));
  await context.route(/^https:\/\/claude\.ai\//, (r) => r.fulfill({ contentType: "text/html", body: r.request().url().includes("layout=unknown") ? UNKNOWN_LAYOUT_PAGE : r.request().url().includes("layout=selftyping") ? SELF_TYPING_PAGE : CLAUDE_PAGE }));
  worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"));
  extId = new URL(worker.url()).host;
  // The first-time tour opens by itself on install.
  await new Promise((r) => setTimeout(r, 1000));
  tourOpenedOnInstall = context.pages().some((p) => p.url().includes("report/report.html?tour=1"));
  // Start clean, with a keep-list.
  await worker.evaluate(() => chrome.storage.local.set({ chats: {}, settings: { onboarded: true, consentAt: Date.now(), keepList: [{ name: "Essay writing", keywords: ["essay", "intro"] }] } }));
  for (const p of context.pages()) if (p.url().startsWith("chrome-extension://")) await p.close();
});

test.after(async () => {
  await context?.close();
  fs.rmSync(userDir, { recursive: true, force: true });
});

test("ChatGPT: Enter send is captured once, with title and real id, and nothing extra", async () => {
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/");
  await page.waitForTimeout(1200); // let content.js start
  await page.focus("#prompt-textarea");
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.setData("text/plain", "x".repeat(400));
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
  });
  await page.fill("#prompt-textarea", "write my essay intro please");
  await page.keyboard.press("Enter");
  // A button click straight after the Enter must not count again.
  await page.click("#send");

  const chat = await waitFor(async () => {
    const { chats = {} } = await storage();
    const c = chats["chatgpt:abc-123"];
    return c && c.title ? c : null;
  });
  assert.ok(chat, "chat saved under its real id");
  const { chats } = await storage();
  assert.equal(Object.keys(chats).filter((k) => k.includes("pending")).length, 0, "pending record renamed");
  assert.equal(chat.msgCount, 1);
  assert.equal(chat.firstMsg, "write my essay intro please");
  // Only what the welcome page and privacy.html list. Pasting 400 characters left no trace.
  assert.deepEqual(Object.keys(chat).filter((k) => k !== "activeMs").sort(), ["firstMsg", "firstSendAt", "key", "lastSendAt", "msgCount", "site", "title", "url"]);
  assert.equal(chat.title, "Essay intro help");
  assert.ok(Math.abs(chat.firstSendAt - Date.now()) < 60000 && chat.lastSendAt >= chat.firstSendAt, "send times saved");
  // And the popup counts it for today (this broke live: times were dropped).
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  const detail = await popup.waitForFunction(() => { const t = document.getElementById("today-detail").textContent; return t && t; });
  assert.doesNotMatch(await detail.jsonValue(), /No chats yet/);
  await popup.close();
  assert.equal(chat.url, "https://chatgpt.com/c/abc-123"); // updated once the chat gets its address

  // A second message in the same chat adds to the count but keeps the first message.
  await page.fill("#prompt-textarea", "and the conclusion");
  await page.click("#send");
  const again = await waitFor(async () => ((await storage()).chats["chatgpt:abc-123"].msgCount === 2 ? true : null));
  assert.ok(again);
  assert.equal((await storage()).chats["chatgpt:abc-123"].firstMsg, "write my essay intro please");

  assert.deepEqual(Object.keys(await storage()).sort(), ["chats", "settings"], "nothing else is stored");
  await page.close();
});

test("other text boxes and fake key presses are never read", async () => {
  await new Promise((r) => setTimeout(r, 500)); // let the last test's tab finish saving its active time
  await worker.evaluate(() => chrome.storage.local.set({ chats: {} }));
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/");
  await page.waitForTimeout(500);
  // Enter in a different box on the page (like custom instructions).
  await page.fill("#custom-instructions", "my private custom instructions");
  await page.focus("#custom-instructions");
  await page.keyboard.press("Enter");
  // A script on the page faking an Enter in the real message box.
  await page.evaluate(() => {
    const box = document.getElementById("prompt-textarea");
    box.value = "forged by a script";
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await page.waitForTimeout(1500);
  const { chats } = await storage();
  const captured = Object.values(chats).filter((c) => c.msgCount || c.firstMsg);
  assert.deepEqual(captured, []);
  await page.close();
});

test("Claude: button send in a rich-text box, title cleaned", async () => {
  const page = await context.newPage();
  await page.goto("https://claude.ai/new");
  await page.waitForTimeout(500);
  await page.click(".ProseMirror");
  await page.keyboard.type("explain how a lemma differs from a theorem");
  await page.click("#send");
  const key = "claude:0f3e9a2c-aaaa-bbbb-cccc-111122223333";
  const chat = await waitFor(async () => {
    const c = (await storage()).chats[key];
    return c && c.title ? c : null;
  });
  assert.ok(chat, "claude chat saved");
  assert.equal(chat.title, "Lemma vs theorem");
  assert.equal(chat.firstMsg, "explain how a lemma differs from a theorem");
  assert.equal(chat.msgCount, 1);
  await page.close();
});

test("Grok: Enter send in its rich-text box, title cleaned", async () => {
  const page = await context.newPage();
  await page.goto("https://grok.com/");
  await page.waitForTimeout(500);
  await page.click(".tiptap");
  await page.keyboard.type("write my essay intro for me");
  await page.keyboard.press("Enter");
  const chat = await waitFor(async () => {
    const c = (await storage()).chats["grok:4f1c2b3a-1111-2222-3333-444455556666"];
    return c && c.title ? c : null;
  });
  assert.ok(chat, "grok chat saved under its real id");
  assert.equal(chat.title, "Essay outline");
  assert.equal(chat.firstMsg, "write my essay intro for me");
  assert.equal(chat.msgCount, 1);
  await page.close();
});

test("Gemini: a send is captured (Gemini titles are often blank)", async () => {
  const page = await context.newPage();
  await page.goto("https://gemini.google.com/app");
  await page.waitForTimeout(500);
  await page.click(".ql-editor");
  await page.keyboard.type("explain the proof of this lemma");
  await page.keyboard.press("Enter");
  const chat = await waitFor(async () => (await storage()).chats["gemini:9a8b7c6d5e4f"] || null);
  assert.ok(chat, "gemini chat saved under its real id");
  assert.equal(chat.firstMsg, "explain the proof of this lemma");
  assert.equal(chat.title, undefined);
  await page.close();
});

test("signed-out ChatGPT layout: textarea in a form, sent by form submit", async () => {
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/?layout=signedout");
  await page.waitForTimeout(400);
  await page.click("#mobile-composer-prompt");
  await page.keyboard.type("summarise an essay for me");
  await page.keyboard.press("Enter");
  const chat = await waitFor(async () => (await storage()).chats["chatgpt:signed-out-1"] || null);
  assert.ok(chat, "captured");
  assert.equal(chat.firstMsg, "summarise an essay for me");
  assert.equal(chat.msgCount, 1, "Enter and form submit count once");
  assert.equal(chat.title, undefined, "the site's own title is not a chat title");
  await page.close();
});

test("an unknown redesign: a text box next to a Send button still works; dialogs don't", async () => {
  const page = await context.newPage();
  await page.goto("https://claude.ai/new?layout=unknown");
  await page.waitForTimeout(400);
  await page.click("#settings-box");
  await page.keyboard.type("private feedback text");
  await page.keyboard.press("Enter");
  await page.click(".brand-new-editor");
  await page.keyboard.type("explain this proof to me");
  await page.click("#send");
  const chat = await waitFor(async () => (await storage()).chats["claude:aaaa-unknown-layout"] || null);
  assert.ok(chat, "captured with no known selector");
  assert.equal(chat.firstMsg, "explain this proof to me");
  assert.ok(!JSON.stringify((await storage()).chats).includes("private feedback"));
  await page.close();
});

test("a page with no message box: the popup is told so", async () => {
  await context.route(/^https:\/\/gemini\.google\.com\/nobox/, (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>Gemini</title><p>nothing here</p>" }));
  const page = await context.newPage();
  await page.goto("https://gemini.google.com/nobox");
  const answer = await waitFor(() => worker.evaluate(async () => {
    for (const t of await chrome.tabs.query({})) {
      const a = await chrome.tabs.sendMessage(t.id, { type: "ping" }).catch(() => null);
      if (a && a.site === "gemini") return a;
    }
    return null;
  }));
  assert.equal(answer.box, false);
  assert.equal(answer.how, "no message box");
  await page.close();
});

test("with 'store first message' off, the text is not kept", async () => {
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, storeFirstMsg: false } });
  });
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/");
  await page.waitForTimeout(500);
  await page.fill("#prompt-textarea", "a private message");
  await page.keyboard.press("Enter");
  const chat = await waitFor(async () => (await storage()).chats["chatgpt:abc-123"] || null);
  assert.ok(chat);
  assert.equal(chat.firstMsg, undefined);
  assert.equal(chat.msgCount, 1);
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, storeFirstMsg: true } });
  });
  await page.close();
});

test("pause for today: nothing is recorded until resumed", async () => {
  await new Promise((r) => setTimeout(r, 800)); // let earlier tabs finish saving
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, pausedUntil: Date.now() + 3600e3 } });
  });
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/");
  await page.waitForTimeout(500);
  await page.fill("#prompt-textarea", "while paused");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(2500);
  assert.equal((await storage()).chats["chatgpt:abc-123"], undefined);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  assert.equal(await popup.isVisible("#paused"), true);
  await popup.click("#pause"); // resume
  await popup.waitForTimeout(300);
  assert.equal(await popup.isVisible("#paused"), false);
  assert.equal((await storage()).settings.pausedUntil, 0);
  await popup.close();
  await page.close();
});

test("Try first?: off by default; when on, shows for a keep-list chat and never blocks sending", async () => {
  await new Promise((r) => setTimeout(r, 800));
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, pausedUntil: 0, tryFirst: false } });
  });
  let page = await context.newPage();
  await page.goto("https://chatgpt.com/");
  await page.waitForTimeout(400);
  await page.click("#prompt-textarea");
  await page.keyboard.type("help me with my essay intro");
  await page.waitForTimeout(1800);
  assert.equal(await page.$("[data-firsthand=try-first]"), null, "off by default");
  await page.close();

  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, tryFirst: true } });
  });
  page = await context.newPage();
  await page.goto("https://chatgpt.com/");
  await page.waitForTimeout(400);
  await page.click("#prompt-textarea");
  await page.keyboard.type("what is the capital of peru");
  await page.waitForTimeout(1800);
  assert.equal(await page.$("[data-firsthand=try-first]"), null, "not for chats outside the keep-list");
  await page.fill("#prompt-textarea", "");
  await page.keyboard.type("help me with my essay intro");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 4000 });
  await page.keyboard.press("Enter"); // sending still works with the note open
  const chat = await waitFor(async () => (await storage()).chats["chatgpt:abc-123"] || null);
  assert.equal(chat.msgCount, 1);
  await page.close();
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, tryFirst: false } });
  });
});

test("a page that swallows Enter before anyone else still gets recorded", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(() => chrome.storage.local.set({ chats: {} }));
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/?layout=stopper");
  await page.waitForTimeout(400);
  await page.click("#prompt-textarea");
  await page.keyboard.type("summarise this article for me");
  await page.keyboard.press("Enter");
  const chat = await waitFor(async () => (await storage()).chats["chatgpt:stopper-1"] || null);
  assert.ok(chat, "captured");
  assert.equal(chat.firstMsg, "summarise this article for me");
  assert.ok(Math.abs(chat.firstSendAt - Date.now()) < 60000, "send time saved, so it counts for today");
  assert.equal(chat.msgCount, 1);
  await page.close();
});

test("backup: a send we can't see is caught when the box empties by itself; deleting is not a send", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(() => chrome.storage.local.set({ chats: {} }));
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/?layout=silent");
  await page.waitForTimeout(400);
  await page.click("#prompt-textarea");
  await page.keyboard.type("not sending this");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(1200);
  assert.deepEqual(Object.values((await storage()).chats).filter((c) => c.msgCount), [], "deleting your text is not a send");
  await page.keyboard.type("explain this proof to me");
  await page.waitForTimeout(1700); // past the delete grace period
  await page.click("#go");
  const chat = await waitFor(async () => (await storage()).chats["chatgpt:silent-1"] || null);
  assert.ok(chat, "captured by the backup");
  assert.equal(chat.firstMsg, "explain this proof to me");
  assert.equal(chat.msgCount, 1);
  await page.close();
});

test("several AI tabs at once: same site in two tabs and different sites", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(() => chrome.storage.local.set({ chats: {} }));
  const a = await context.newPage(), b = await context.newPage(), c = await context.newPage();
  await Promise.all([a.goto("https://chatgpt.com/?id=tab-a"), b.goto("https://chatgpt.com/?id=tab-b"), c.goto("https://claude.ai/new")]);
  await a.waitForTimeout(400);
  await a.fill("#prompt-textarea", "first tab essay question");
  await b.fill("#prompt-textarea", "second tab coding question");
  await c.click(".ProseMirror"); await c.keyboard.type("third tab, on claude");
  // Send all three at nearly the same moment.
  await Promise.all([a.press("#prompt-textarea", "Enter"), b.press("#prompt-textarea", "Enter"), c.click("#send")]);
  const chats = await waitFor(async () => {
    const all = (await storage()).chats;
    return all["chatgpt:tab-a"] && all["chatgpt:tab-b"] && all["claude:0f3e9a2c-aaaa-bbbb-cccc-111122223333"] ? all : null;
  });
  assert.ok(chats, "all three chats saved");
  assert.equal(chats["chatgpt:tab-a"].firstMsg, "first tab essay question");
  assert.equal(chats["chatgpt:tab-b"].firstMsg, "second tab coding question");
  assert.equal(chats["claude:0f3e9a2c-aaaa-bbbb-cccc-111122223333"].firstMsg, "third tab, on claude");
  assert.equal(Object.keys(chats).filter((k) => k.includes("pending")).length, 0, "no leftover pending records");
  await Promise.all([a.close(), b.close(), c.close()]);
});

test("Try first?: hides when you delete the text, comes back if you retype; stays while the 2 minutes run", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, pausedUntil: 0, tryFirst: true } });
  });
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/?id=nudge-1");
  await page.waitForTimeout(400);
  await page.click("#prompt-textarea");
  await page.keyboard.type("help with my essays");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 1500 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "detached", timeout: 1000 });
  await page.keyboard.type("my essay intro");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 1500 });
  await page.keyboard.type(" and other things"); // still matches: stays
  await page.waitForTimeout(500);
  assert.ok(await page.$("[data-firsthand=try-first]"));
  // Start the 2 minutes (inside a closed shadow root, so click by position).
  const host = await page.$("[data-firsthand=try-first]");
  await host.evaluate(() => {});
  await page.mouse.click(page.viewportSize().width - 24 - 300 + 70, page.viewportSize().height - 132 - 40);
  await page.waitForTimeout(300);
  await page.click("#prompt-textarea");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(600);
  const kept = await page.$("[data-firsthand=try-first]");
  const accepted = (await storage()).chats;
  await page.close();
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, tryFirst: false } });
  });
  assert.ok(kept, "the note stays while the timer runs");
  assert.ok(!JSON.stringify(accepted).includes("nudge"), "the answer to the note isn't saved");
});

test("Try first? works on pages that enforce Trusted Types (Gemini, Grok)", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, pausedUntil: 0, tryFirst: true } });
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("console", (m) => { if (/TrustedHTML/.test(m.text())) pageErrors.push(m.text()); });
  await page.goto("https://gemini.google.com/app");
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => { try { document.body.innerHTML += ""; return "allowed"; } catch { return "blocked"; } }), "blocked", "the stand-in really enforces Trusted Types");
  await page.waitForTimeout(100);
  pageErrors.length = 0;
  await page.click(".ql-editor");
  await page.keyboard.type("my essay intro");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 1500 });
  assert.deepEqual(pageErrors, []);
  await page.close();
  // Grok's Tiptap editor too.
  const grok = await context.newPage();
  await grok.goto("https://grok.com/");
  await grok.waitForTimeout(400);
  await grok.click(".tiptap");
  await grok.keyboard.type("my essay intro");
  await grok.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 1500 });
  await grok.close();
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, tryFirst: false } });
  });
});

test("the popup can ask a chat tab whether Firsthand is watching it", async () => {
  const page = await context.newPage();
  await page.goto("https://claude.ai/new");
  await page.waitForTimeout(500);
  const answer = await worker.evaluate(async () => {
    for (const t of await chrome.tabs.query({})) {
      const a = await chrome.tabs.sendMessage(t.id, { type: "ping" }).catch(() => null);
      if (a && a.site === "claude") return a;
    }
    return "no tab answered";
  });
  assert.equal(answer.site, "claude");
  assert.equal(answer.box, true);
  assert.match(answer.how, /message box/);
  await page.close();
});

test("an editor that fires no input events: box found while empty, Try first? still shows, send recorded", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, pausedUntil: 0, tryFirst: true } });
  });
  const page = await context.newPage();
  await page.goto("https://claude.ai/new?layout=selftyping");
  const ping = async () => worker.evaluate(async () => {
    for (const t of await chrome.tabs.query({})) {
      const a = await chrome.tabs.sendMessage(t.id, { type: "ping" }).catch(() => null);
      if (a && a.site === "claude") return a;
    }
    return null;
  });
  await page.waitForTimeout(400);
  assert.equal((await ping()).box, true, "found while empty, with no send button yet");
  await page.click(".editor");
  await page.keyboard.type("my essay intro");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 1500 });
  await page.keyboard.press("Enter");
  const chat = await waitFor(async () => (await storage()).chats["claude:self-typing-1"] || null);
  assert.ok(chat && chat.firstMsg === "my essay intro" && chat.firstSendAt, "send recorded");
  await page.close();
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, tryFirst: false } });
  });
});

test("Try first?: after ✕ it comes back once you clear the box and type a match again; works in existing chats", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, pausedUntil: 0, tryFirst: true } });
  });
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/c/existing-chat-1"); // an existing chat
  await page.waitForTimeout(400);
  await page.click("#prompt-textarea");
  await page.keyboard.type("fix my essay intro");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 1500 });
  // ✕ is inside a closed shadow root: press Escape-free route, click by position.
  const vp = page.viewportSize();
  await page.mouse.click(vp.width - 24 - 18, vp.height - 132 - 150);
  await page.waitForTimeout(200);
  const closedByX = !(await page.$("[data-firsthand=try-first]"));
  await page.click("#prompt-textarea");
  await page.keyboard.type(" again");
  await page.waitForTimeout(600);
  if (closedByX) assert.equal(await page.$("[data-firsthand=try-first]"), null, "stays away while the same text is there");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("my essay intro");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 1500 });
  await page.close();
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, tryFirst: false } });
  });
  assert.ok(closedByX, "the ✕ click closed the note");
});

test("nothing is recorded until you turn Firsthand on from the welcome page; turning it off stops it again", async () => {
  await new Promise((r) => setTimeout(r, 500));
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, consentAt: 0, pausedUntil: 0 } });
  });
  let page = await context.newPage();
  await page.goto("https://chatgpt.com/?id=before-consent");
  await page.waitForTimeout(400);
  await page.fill("#prompt-textarea", "write my essay intro");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  assert.deepEqual(Object.values((await storage()).chats).filter((c) => c.msgCount), [], "nothing saved before consent");
  await page.close();

  // The popup says it's off.
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector("#off-card:not([hidden])");
  await popup.close();

  // The welcome page lists what's saved; the button turns it on.
  const opts = await context.newPage();
  await opts.goto(`chrome-extension://${extId}/options/options.html#welcome`);
  await opts.waitForSelector("#consent-box:not([hidden])");
  assert.match(await opts.textContent("#consent-box"), /never sees the AI's replies/);
  await opts.click("#consent");
  await waitFor(async () => (await storage()).settings.consentAt > 0);
  assert.ok(await opts.isHidden("#consent-box"));

  page = await context.newPage();
  await page.goto("https://chatgpt.com/?id=after-consent");
  await page.waitForTimeout(400);
  await page.fill("#prompt-textarea", "write my essay intro");
  await page.keyboard.press("Enter");
  assert.ok(await waitFor(async () => (await storage()).chats["chatgpt:after-consent"]), "saved after consent");
  await page.close();

  // Turning it off again.
  await opts.click("#turn-off");
  await waitFor(async () => !(await storage()).settings.consentAt);
  await opts.click("#consent"); // back on for the other tests
  await waitFor(async () => (await storage()).settings.consentAt > 0);
  await opts.close();
});

test("the bundled privacy policy opens from the welcome page", async () => {
  const p = await context.newPage();
  await p.goto(`chrome-extension://${extId}/privacy.html`);
  assert.match(await p.textContent("h1"), /privacy policy/i);
  assert.match(await p.textContent("body"), /never sends anything over the network/);
  await p.close();
});

test("popup, report and settings render without errors", async () => {
  // Seed a week of chats so every section has something to draw.
  await worker.evaluate(() => {
    const now = Date.now(), day = 86400000, chats = {};
    const msgs = ["write my essay intro", "explain my essay thesis", "format this as a table", "capital of peru"];
    for (let i = 0; i < 12; i++) {
      const t = now - (i % 6) * day - 3600000;
      chats[`chatgpt:seed-${i}`] = { key: `chatgpt:seed-${i}`, site: i % 2 ? "claude" : "chatgpt", firstSendAt: t, lastSendAt: t, title: `Chat ${i}`, firstMsg: msgs[i % 4], firstMsgLen: 20, thinkMs: 5000 + i * 20000, msgCount: 1 + i, firstPasteChars: i % 3 ? 0 : 900 };
    }
    return chrome.storage.local.set({ chats });
  });
  for (const pagePath of ["popup/popup.html", "report/report.html", "options/options.html"]) {
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") pageErrors.push(m.text()); });
    await page.goto(`chrome-extension://${extId}/${pagePath}`);
    await page.waitForTimeout(800);
    assert.deepEqual(pageErrors, [], `${pagePath} had errors`);
    const text = await page.evaluate(() => document.body.innerText);
    assert.ok(text.length > 50, `${pagePath} rendered text`);
    await page.close();
  }
});

test("weekly list: one tap labels a chat, tapping the label changes it, and no guess is shown", async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/report/report.html`);
  await page.waitForTimeout(500);
  await page.click("#all-chats summary");
  assert.equal(await page.locator(".chat .label-btn").count(), 0, "nothing labelled yet, so no label shown");
  assert.equal(await page.locator(".chat .label-choices").count(), 12);
  assert.match(await page.textContent("#all-chats-label"), /12 to label/);
  await page.click(".chat >> nth=0 >> button:has-text('I did it')");
  await page.waitForSelector(".chat .label-btn");
  assert.match(await page.textContent("#all-chats-label"), /11 to label/);
  assert.ok(Object.values((await storage()).chats).some((c) => c.self && c.self.override === "augment"));
  await page.click(".chat .label-btn");
  await page.click(".chat >> nth=0 >> button:has-text('Chore')");
  assert.ok(await waitFor(async () => Object.values((await storage()).chats).some((c) => c.self && c.self.override === "delegate")), "changed");
  await page.close();
});

test("popup check-in: one tap per chat, double taps are safe, skip works", async () => {
  await worker.evaluate(async () => {
    const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(12, 0, 0, 0);
    const chats = {};
    ["write my essay intro", "capital of peru", "gift ideas"].forEach((firstMsg, i) => {
      chats[`claude:ask-${i}`] = { key: `claude:ask-${i}`, site: "claude", firstSendAt: d.getTime() + i, lastSendAt: d.getTime() + i, title: `Ask ${i}`, firstMsg, msgCount: 9 - i };
    });
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats, settings: { ...settings, startedAt: Date.now() - 20 * 86400000 } });
  });
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/popup/popup.html`);
  await page.waitForSelector("#checkin .label-choices");
  assert.match(await page.textContent("#checkin"), /1 of 3.*Ask 0.*Who did the thinking\?/s);
  assert.doesNotMatch(await page.textContent("#checkin"), /guess/i);
  await page.dblclick("#checkin button:has-text('Outsourced')");
  await page.waitForSelector("#checkin :text('2 of 3')");
  await page.click("#checkin button:has-text('Chore')");
  await page.waitForSelector("#checkin :text('3 of 3')");
  await page.click("#checkin button:has-text('Skip this one')");
  await page.waitForSelector("#checkin :text('All done')");
  const { chats } = await storage();
  assert.equal(chats["claude:ask-0"].self.override, "offload");
  assert.equal(chats["claude:ask-1"].self.override, "delegate");
  assert.equal(chats["claude:ask-2"].self, undefined);
  assert.equal(chats["claude:ask-2"].checkinSkipped, true);
  assert.equal(await worker.evaluate(() => chrome.action.getBadgeText({})), "");
  await page.close();
});

test("Save image downloads a 1080 x 1920 PNG of the weekly card", async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/report/report.html`);
  await page.waitForTimeout(600);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
  const file = path.join(userDir, "card.png");
  await download.saveAs(file);
  const png = fs.readFileSync(file);
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1920);
  if (process.env.KEEP_CARD) fs.copyFileSync(file, process.env.KEEP_CARD);
  await page.close();
});

test("dark mode: one button switches every page, is remembered, and other settings survive", async () => {
  const theme = (p) => p.evaluate(() => document.documentElement.dataset.theme || "light");
  const paper = (p) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const settingsPage = await context.newPage();
  await settingsPage.goto(`chrome-extension://${extId}/options/options.html`);
  await settingsPage.waitForSelector("#theme svg");
  const report = await context.newPage();
  await report.goto(`chrome-extension://${extId}/report/report.html`);
  await report.waitForSelector("#theme svg");
  assert.equal(await theme(report), "light", "light unless you choose dark");
  const lightPaper = await paper(report);
  await report.click("#theme");
  assert.ok(await waitFor(async () => (await theme(report)) === "dark"));
  assert.equal(await report.getAttribute("#theme", "aria-checked"), "true");
  assert.notEqual(await paper(report), lightPaper);
  assert.ok(await waitFor(async () => (await theme(settingsPage)) === "dark"), "an open page follows");
  // Changing something else on that already-open page must not undo it.
  const { settings: before } = await storage();
  await settingsPage.click("#store-msg");
  assert.ok(await waitFor(async () => (await storage()).settings.storeFirstMsg === false));
  assert.equal((await storage()).settings.dark, true);
  await settingsPage.click("#store-msg");
  assert.ok(await waitFor(async () => (await storage()).settings.storeFirstMsg === true));
  assert.deepEqual((await storage()).settings.keepList, before.keepList);
  // A page opened later is dark before its own script runs, so it never flashes white.
  const popup = await context.newPage();
  await popup.route("**/popup.js", (r) => r.abort());
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  assert.equal(await theme(popup), "dark");
  await popup.close();
  await settingsPage.click("#theme");
  assert.ok(await waitFor(async () => (await theme(report)) === "light"));
  await report.close();
  await settingsPage.close();
});

test("first-time tour: opens on install, steps through, saves nothing, can be skipped", async () => {
  assert.equal(tourOpenedOnInstall, true);
  const before = JSON.stringify((await storage()).chats);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/report/report.html?tour=1`);
  await page.waitForSelector(".tour-note");
  assert.match(await page.textContent(".tour-note"), /quick tour/);
  // The page can't be scrolled by hand during the tour.
  const y0 = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 800);
  await page.keyboard.press("PageDown");
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => scrollY), y0);
  let steps = 0;
  while (await page.$(".tour-note")) {
    await page.click(".tour-note .primary");
    steps += 1;
    await page.waitForTimeout(150);
    if (steps > 20) break;
  }
  assert.equal(steps, 9);
  await page.waitForURL(/report\/report\.html$|options\.html/);
  assert.equal(JSON.stringify((await storage()).chats), before, "the example week was never saved");

  await page.goto(`chrome-extension://${extId}/report/report.html?tour=1`);
  await page.waitForSelector(".tour-note");
  await page.keyboard.press("Escape");
  await page.waitForURL(/report\/report\.html$|options\.html/);
  await page.close();
});


test("popup: first-week card and feedback link; settings: delete asks first, then erases everything", async () => {
  const before = (await storage()).settings;
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    const { chats = {} } = await chrome.storage.local.get("chats");
    await chrome.storage.local.set({ settings: { ...settings, startedAt: Date.now() - 2 * 86400000 },
      chats: { ...chats, "claude:delete-me": { site: "claude", openedAt: Date.now(), msgCount: 1 } } });
  });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
  await popup.waitForSelector("#first-week:not([hidden])");
  assert.equal(await popup.textContent("#fw-day"), "Day 3 of 7");
  assert.equal(await popup.locator("#fw-days span.done").count(), 2);
  await context.route(/^https:\/\/docs\.google\.com\//, (r) => r.fulfill({ contentType: "text/html", body: "<title>form</title>" }));
  const [form] = await Promise.all([context.waitForEvent("page"), popup.click("#feedback")]);
  await form.waitForURL(/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/); // nothing added to the address
  await form.close();
  if (!popup.isClosed()) await popup.close();

  const opts = await context.newPage();
  await opts.goto(`chrome-extension://${extId}/options/options.html`);
  assert.match(await opts.textContent("#your-data"), /stays on this computer/);
  assert.ok(await opts.isHidden("#delete-yes"), "the confirm button shows only after the first press");
  await opts.click("#delete");
  await opts.waitForSelector("#delete-confirm:not([hidden])");
  assert.ok(await opts.isHidden("#delete"), "one delete button at a time");
  await opts.click("#delete-no");
  assert.ok(await opts.isHidden("#delete-confirm"));
  assert.ok(await opts.isVisible("#delete"));
  assert.ok(Object.keys((await storage()).chats || {}).length > 0, "cancel keeps everything");
  await opts.click("#delete");
  await opts.click("#delete-yes");
  await waitFor(async () => { const s = await storage(); return !s.settings && !s.chats; });
  await opts.waitForSelector("#consent-box:not([hidden])"); // back to the welcome page, off
  await opts.close();
  await worker.evaluate((s) => chrome.storage.local.set({ chats: {}, settings: s }), before);
});

test("settings: keywords follow the ticked languages only when a skill is pressed; example text fits", async () => {
  const before = (await storage()).settings;
  await worker.evaluate((s) => chrome.storage.local.set({ settings: { ...s, keepList: [], uiLang: "en", chatLangs: ["en"] } }), before);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/options/options.html`);
  await page.waitForSelector("#presets button");
  const words = (skill) => page.inputValue(`#chosen textarea[aria-label="Keywords for ${skill}"]`);
  const press = (skill) => page.click(`#presets button:text-is("${skill}")`);
  await press("Reading");
  const english = await words("Reading");
  assert.doesNotMatch(english, /[가-힣]/, "only English ticked");
  await page.check("#chat-langs input[value=ko]");
  assert.equal(await words("Reading"), english, "ticking Korean leaves the box alone");
  await press("Math");
  assert.match(await words("Math"), /proof.*증명/, "pressed with both ticked");
  await page.uncheck("#chat-langs input[value=ko]");
  assert.match(await words("Math"), /증명/, "unticking leaves the box alone");
  await press("Math");
  await press("Math");
  assert.doesNotMatch(await words("Math"), /[가-힣]/, "pressed again with only English ticked");
  await page.reload();
  await page.waitForSelector("#chosen textarea");
  assert.equal(await words("Reading"), english, "saved as shown");

  for (const lang of ["en", "ko"]) {
    await page.selectOption("#ui-lang", lang);
    await page.waitForFunction((l) => document.documentElement.lang === l, lang);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    const room = await page.evaluate(() => ["custom-name", "chore-name"].map((id) => {
      const box = document.getElementById(id), cs = getComputedStyle(box), pen = document.createElement("canvas").getContext("2d");
      pen.font = cs.font;
      return box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - pen.measureText(box.placeholder).width;
    }));
    assert.ok(room.every((r) => r > 20), `example text fits in ${lang}: ${room}`);
  }
  await page.close();
  await worker.evaluate((s) => chrome.storage.local.set({ settings: s }), before);
});

test("Korean: every page speaks Korean, Korean chats match the keep-list, Try first? is in Korean", async () => {
  const before = (await storage()).settings;
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    const now = Date.now(), day = 86400000, chats = {};
    const msgs = ["에세이 서론 써줘", "이 증명이 왜 틀렸는지 설명해 줘", "이걸 표로 정리해줘", "페루 수도가 어디야"];
    for (let i = 0; i < 12; i++) {
      const t = now - (i % 6) * day - 3600000;
      chats[`chatgpt:ko-${i}`] = { key: `chatgpt:ko-${i}`, site: i % 2 ? "claude" : "chatgpt", firstSendAt: t, lastSendAt: t, title: `채팅 ${i}`, firstMsg: msgs[i % 4], firstMsgLen: 20, thinkMs: 5000 + i * 20000, msgCount: 1 + i, firstPasteChars: i % 3 ? 0 : 900 };
    }
    await chrome.storage.local.set({ chats, settings: { ...settings, keepList: [{ name: "Essay writing", keywords: ["essay", "intro", "에세이", "서론"] }], uiLang: "ko", chatLangs: ["ko", "en"], startedAt: now - 20 * day, pausedUntil: 0 } });
  });
  // Words that stay as they are in Korean: product and site names, and the like.
  const allowed = /\b([Ff]irsthand|ChatGPT|Claude|Gemini|Grok|AI|daniel|Chrome|English|PNG)\b/g;
  for (const pagePath of ["popup/popup.html", "report/report.html", "options/options.html"]) {
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e)));
    await page.goto(`chrome-extension://${extId}/${pagePath}`);
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    assert.deepEqual(pageErrors, [], `${pagePath} had errors`);
    assert.equal(await page.evaluate(() => document.documentElement.lang), "ko");
    const text = await page.evaluate(() => document.body.innerText + " " + document.title);
    const english = (text.replace(allowed, "").match(/[A-Za-z]{3,}/g) || []);
    assert.deepEqual([...new Set(english)], [], `${pagePath} has English left`);
    assert.match(text, /[가-힣]/);
    await page.close();
  }

  // Settings: switching the interface language takes effect at once.
  const opts = await context.newPage();
  await opts.goto(`chrome-extension://${extId}/options/options.html`);
  await opts.selectOption("#ui-lang", "en");
  await opts.waitForFunction(() => document.documentElement.lang === "en");
  assert.match(await opts.textContent("h1"), /settings/);
  assert.equal((await storage()).settings.uiLang, "en");
  await opts.selectOption("#ui-lang", "ko");
  await opts.waitForFunction(() => document.documentElement.lang === "ko");
  await opts.close();

  // Try first? on a Korean message, in Korean.
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ chats: {}, settings: { ...settings, tryFirst: true } });
  });
  const page = await context.newPage();
  await page.goto("https://chatgpt.com/");
  await page.waitForTimeout(400);
  await page.click("#prompt-textarea");
  await page.keyboard.type("에세이 서론 좀");
  await page.waitForSelector("[data-firsthand=try-first]", { state: "attached", timeout: 4000 });
  // The note lives in a closed shadow root; read its text through DevTools.
  const cdp = await context.newCDPSession(page);
  const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
  const texts = [];
  (function walk(n) { if (n.nodeType === 3) texts.push(n.nodeValue); for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c); })(root);
  const note = texts.join(" ");
  assert.match(note, /먼저/);
  assert.match(note, /에세이·글쓰기/);
  await page.close();
  await worker.evaluate((s) => chrome.storage.local.set({ chats: {}, settings: s }), before);
});
