// content.js — runs inside ChatGPT, Claude and Gemini.ai tabs.
//
// It watches YOUR side of the conversation only:
//   - the message you type, at the moment you press send
//   - how much you paste into the message box, and how much you copy out
//   - the chat's title and address
//   - how long you spent on a new chat before your first send ("think time")
//   - how long the chat tab was in front of you and in use ("active time")
//
// It never reads the AI's replies, and it never sends anything over the
// network. Every observation goes to background.js, which saves it locally.

(function () {
  const Sites = globalThis.FirsthandSites;
  const siteId = Sites.siteForHost(location.hostname);
  if (!siteId) return;
  const site = Sites.SITES[siteId];

  // ---- State for the chat that is open in this tab ----------------------
  let chatId = Sites.chatIdFromPath(siteId, location.pathname);
  let pendingKey = null;          // used for a new chat until it gets an id
  let openedAt = Date.now();      // when this (new) chat page was opened
  let sentInThisChat = 0;         // sends since this chat was opened in this tab
  let pasteSinceLastSend = 0;     // characters pasted into the box before sending
  let lastSendHandledAt = 0;      // so Enter + button click don't count twice

  /** Storage key for the current chat. */
  function currentKey() {
    if (chatId) return `${siteId}:${chatId}`;
    if (!pendingKey) pendingKey = `${siteId}:pending-${Date.now()}`;
    return pendingKey;
  }

  /** Send an update to background.js. It merges updates into the saved chat. */
  function report(update) {
    try {
      chrome.runtime.sendMessage({ type: "chat-update", key: currentKey(), site: siteId, ...update });
    } catch (e) {
      // The extension was reloaded while this tab stayed open. Nothing to do.
    }
  }

  function reportHealth(ok, detail) {
    try {
      chrome.runtime.sendMessage({ type: "health", site: siteId, ok, detail, at: Date.now() });
    } catch (e) {}
  }

  // ---- Finding the message box -------------------------------------------
  // Only the site's own message box counts. Other text boxes on the page
  // (custom instructions, renaming a chat, search) are never read.
  //
  // Sites change their pages often and show different pages to different
  // people (signed in or not, narrow windows, experiments), so the message
  // box is recognised two ways:
  //   1. it matches one of the site's known selectors (src/sites.js), or
  //   2. it's a text box with a "send" button close by (in the same form, or
  //      within a few levels of the page), and not inside a pop-up dialog.

  /** The text box an element belongs to: a <textarea> or a rich-text editor. */
  function editableRoot(el) {
    if (!el || !el.closest) return null;
    if (el.tagName === "TEXTAREA") return el;
    let root = el.closest("[contenteditable='true'], [contenteditable='']");
    if (!root) return null;
    // Rich-text editors nest editable parts; the outermost is the box.
    while (root.parentElement && root.parentElement.closest("[contenteditable='true'], [contenteditable='']")) {
      root = root.parentElement.closest("[contenteditable='true'], [contenteditable='']");
    }
    return root;
  }

  /** A "send" button near this box: same form, or a close ancestor (not <body>). */
  function sendButtonNear(box) {
    const form = box.closest("form");
    const scopes = [];
    if (form) scopes.push(form);
    let a = box.parentElement;
    for (let i = 0; i < 7 && a && a !== document.body && a !== document.documentElement; i++, a = a.parentElement) scopes.push(a);
    for (const scope of scopes) {
      for (const b of scope.querySelectorAll("button")) if (Sites.looksLikeSendButton(b)) return b;
    }
    return null;
  }

  function composerFor(el) {
    const box = editableRoot(el);
    if (!box) return null;
    if (site.composerSelectors.some((sel) => box.matches(sel) || box.closest(sel))) return box;
    if (box.closest("[role='dialog'], dialog")) return null; // settings pop-ups, never the chat box
    return sendButtonNear(box) ? box : null;
  }

  function isComposer(el) {
    return !!composerFor(el);
  }

  function findComposer(nearButton) {
    const active = composerFor(document.activeElement);
    if (active) return active;
    for (const sel of site.composerSelectors) {
      const el = document.querySelector(sel);
      if (el) return editableRoot(el) || el;
    }
    // No known selector matched: look for a text box sharing a form or a
    // close ancestor with the button that was clicked.
    if (nearButton) {
      let a = nearButton.closest("form") || nearButton.parentElement;
      for (let i = 0; i < 7 && a && a !== document.body; i++, a = a.parentElement) {
        const box = [...a.querySelectorAll("textarea, [contenteditable='true']")].map(editableRoot).find((b) => b && composerFor(b));
        if (box) return box;
      }
    }
    return null;
  }

  function composerText(el) {
    const box = editableRoot(el) || el;
    if (!box) return "";
    return (box.tagName === "TEXTAREA" ? box.value : box.innerText || "").trim();
  }

  // ---- What happens when you send a message ------------------------------
  function handleSend(composer) {
    const now = Date.now();
    if (now - lastSendHandledAt < 800) return; // same send, seen twice
    const text = composerText(composer);
    if (!text) return;
    lastSendHandledAt = now;

    const isFirstSendOfNewChat = sentInThisChat === 0 && !chatId;
    sentInThisChat += 1;

    const update = { inc: { msgCount: 1, pasteChars: pasteSinceLastSend }, set: { lastSendAt: now, url: location.href } };
    if (isFirstSendOfNewChat) {
      const thinkMs = now - openedAt;
      update.setOnce = {
        openedAt,
        firstSendAt: now,
        // Over 30 minutes means the tab was just left open; don't trust it.
        thinkMs: thinkMs <= 30 * 60 * 1000 ? thinkMs : null,
        firstMsg: text.slice(0, 500),
        firstMsgLen: text.length,
        firstPasteChars: pasteSinceLastSend,
      };
    } else {
      // An existing chat: only fill these if this is the first send we've seen.
      update.setOnce = { firstSendAt: now, firstMsg: text.slice(0, 500), firstMsgLen: text.length, firstPasteChars: pasteSinceLastSend };
    }
    pasteSinceLastSend = 0;
    report(update);
    reportHealth(true, "captured a send");
  }

  // Enter (without Shift) inside the message box. We listen in the "capture"
  // phase so we read the text before the site clears the box.
  document.addEventListener("keydown", (e) => {
    if (!e.isTrusted || e.key !== "Enter" || e.shiftKey || e.isComposing) return; // only real key presses
    const box = composerFor(e.target);
    if (!box) return;
    handleSend(box);
  }, true);

  // Some pages send by submitting a form (e.g. signed-out ChatGPT).
  document.addEventListener("submit", (e) => {
    if (!e.isTrusted) return;
    const box = [...e.target.querySelectorAll("textarea, [contenteditable='true']")].map(editableRoot).find((b) => b && composerFor(b));
    if (box) handleSend(box);
  }, true);

  // Clicking the send button.
  document.addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    const button = e.target.closest && e.target.closest("button");
    if (!Sites.looksLikeSendButton(button)) return;
    const composer = findComposer(button);
    if (!composer) {
      reportHealth(false, "send button clicked but no message box found");
      return;
    }
    handleSend(composer);
  }, true);

  // Pasting into the message box.
  document.addEventListener("paste", (e) => {
    if (!isComposer(e.target) && !isComposer(document.activeElement)) return;
    const pasted = (e.clipboardData && e.clipboardData.getData("text")) || "";
    pasteSinceLastSend += pasted.length;
  }, true);

  // Copying text out of the page (usually the AI's answer). We count
  // characters only; we don't keep what was copied.
  document.addEventListener("copy", () => {
    const copied = String(window.getSelection() || "");
    if (copied.length > 0) report({ inc: { copyChars: copied.length } });
  }, true);

  // ---- Watching the address and title ------------------------------------
  // Both sites are single-page apps: the URL changes without a page load.
  // Checking once a second is simple and survives site redesigns.
  let lastPath = location.pathname;
  let lastTitle = null;

  setInterval(() => {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      const newId = Sites.chatIdFromPath(siteId, location.pathname);

      if (newId && !chatId && pendingKey) {
        // The new chat we were typing in just got its real id.
        const oldKey = pendingKey;
        chatId = newId;
        pendingKey = null;
        chrome.runtime.sendMessage({ type: "chat-rename", from: oldKey, to: currentKey() });
        report({ set: { url: location.href } });
      } else if (newId !== chatId) {
        // You switched to another chat (or to "new chat").
        flushActive();
        chatId = newId;
        pendingKey = null;
        openedAt = Date.now();
        sentInThisChat = 0;
        pasteSinceLastSend = 0;
        lastTitle = null;
        nudgedThisChat = false;
      }
    }

    const title = site.cleanTitle(document.title);
    if (title && title !== lastTitle && sentInThisChat > 0) {
      lastTitle = title;
      report({ set: { title } });
    }
  }, 1000);

  // ---- "Try first?" (optional, off by default) ---------------------------
  // While you type the first message of a new chat, check it against your
  // keep-list once you pause typing. At most one note per chat, never blocks.
  let nudgedThisChat = false;
  let nudgeTimer = null;
  document.addEventListener("input", (e) => {
    if (!e.isTrusted || nudgedThisChat || chatId || sentInThisChat > 0 || !isComposer(e.target)) return;
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(async () => {
      const text = composerText(findComposer());
      if (text.length < 12 || nudgedThisChat || chatId || sentInThisChat > 0) return;
      let settings;
      try { ({ settings } = await chrome.storage.local.get("settings")); } catch { return; }
      if (!settings || !settings.tryFirst || Date.now() < (settings.pausedUntil || 0)) return;
      const skill = globalThis.FirsthandNudge.matchSkill(text, settings.keepList);
      if (!skill) return;
      nudgedThisChat = true;
      const keyAtShow = currentKey();
      globalThis.FirsthandNudge.show(skill, (choice) => {
        try { chrome.runtime.sendMessage({ type: "chat-update", key: keyAtShow, site: siteId, setOnce: { nudge: choice } }); } catch (err) {}
      });
    }, 1200);
  }, true);

  // ---- Active time ------------------------------------------------------
  // A second counts when this tab is visible, the window is focused, and you
  // did something (typed, clicked, scrolled, moved the mouse) in the last
  // 3 minutes. That covers reading a long answer, but not a tab left open.
  // Seconds are sent in small batches, and only for chats you've sent in.
  const IDLE_MS = 3 * 60 * 1000;
  let lastActivity = Date.now();
  let unsentActiveMs = 0;
  for (const ev of ["keydown", "pointerdown", "pointermove", "wheel", "scroll"]) {
    document.addEventListener(ev, () => { lastActivity = Date.now(); }, { capture: true, passive: true });
  }
  function flushActive() {
    if (unsentActiveMs >= 1000 && (sentInThisChat > 0 || chatId)) report({ inc: { activeMs: unsentActiveMs } });
    unsentActiveMs = 0;
  }
  setInterval(() => {
    if (document.visibilityState === "visible" && document.hasFocus() && Date.now() - lastActivity < IDLE_MS) unsentActiveMs += 1000;
    if (unsentActiveMs >= 15000) flushActive();
  }, 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushActive(); });
  window.addEventListener("pagehide", flushActive);

  // Capture health: a few seconds after the page loads, make sure the message
  // box can be found. If not, the popup shows a red warning for this site.
  setTimeout(() => {
    if (findComposer()) reportHealth(true, "message box found");
    else {
      const box = [...document.querySelectorAll("textarea, [contenteditable='true']")].map(editableRoot).find((b) => b && b.offsetParent && composerFor(b));
      if (box) reportHealth(true, "message box found");
      else if (!location.pathname.match(/login|signin|auth/i)) reportHealth(false, "can't find the message box");
    }
  }, 6000);
})();
