// sites.js — the ONLY file that knows about specific chat websites.
//
// When ChatGPT, Claude, Gemini or Grok change their page and capture breaks, this is the
// file to fix. Everything else in the extension is site-independent.
//
// This is a "classic" script (not an ES module) because Chrome content scripts
// can't be modules. It puts one object on the global scope: FirsthandSites.
// content.js (loaded right after it) and the unit tests both use it.

(function () {
  const SITES = {
    chatgpt: {
      label: "ChatGPT",
      hosts: ["chatgpt.com"],
      // Chat pages look like /c/<id> or /g/<custom-gpt>/c/<id>.
      chatIdPattern: /\/c\/([a-zA-Z0-9-]+)/,
      // The tab title is the chat title. A brand-new chat is just "ChatGPT".
      cleanTitle(raw) {
        const t = (raw || "").trim();
        // A new or signed-out chat shows the site's own title ("ChatGPT", "ChatGPT: Chat, Work, …").
        return t === "" || /^ChatGPT(\s*[:|–-].*)?$/.test(t) ? null : t;
      },
      // The message box. Signed-out ChatGPT uses a plain <textarea name="prompt">
      // (seen live, Dec 2026). If none of these match, content.js falls back to a
      // text box with a "Send" button next to it, never one inside a dialog.
      composerSelectors: ["#prompt-textarea", "#mobile-composer-prompt", "form textarea[name='prompt']", "form textarea[name='prompt-textarea']"],
    },
    claude: {
      label: "Claude",
      hosts: ["claude.ai"],
      // Chat pages look like /chat/<uuid>. A new chat is /new.
      chatIdPattern: /\/chat\/([a-zA-Z0-9-]+)/,
      // Titles look like "My chat title - Claude". A new chat is just "Claude".
      cleanTitle(raw) {
        const t = (raw || "").replace(/\s*[-–]\s*Claude\s*$/, "").trim();
        return t === "" || t === "Claude" || t === "New chat" ? null : t;
      },
      composerSelectors: ["div.ProseMirror[contenteditable='true']", "[data-testid='chat-input'] [contenteditable='true']", "fieldset div[contenteditable='true']"],
    },
    gemini: {
      label: "Gemini",
      hosts: ["gemini.google.com"],
      // Chat pages look like /app/<id>. A new chat is just /app.
      chatIdPattern: /\/app\/([a-zA-Z0-9-]+)/,
      // Gemini's tab title is usually just "Gemini"; then the report shows
      // the start of your first message instead.
      cleanTitle(raw) {
        const t = (raw || "").replace(/^\u200e/, "").replace(/\s*[-–|]\s*Gemini\s*$/, "").trim();
        return t === "" || t === "Gemini" || t === "Google Gemini" ? null : t;
      },
      composerSelectors: ["rich-textarea div.ql-editor[contenteditable='true']", "div.ql-editor[contenteditable='true']"],
    },
    grok: {
      label: "Grok",
      hosts: ["grok.com"],
      // Chat pages look like /c/<id>. A new chat is just /.
      chatIdPattern: /\/c\/([a-zA-Z0-9-]+)/,
      // Titles look like "My chat title - Grok". A new chat is just "Grok".
      cleanTitle(raw) {
        const t = (raw || "").replace(/\s*[-–|]\s*Grok\s*$/, "").trim();
        return t === "" || t === "Grok" || t === "New chat" ? null : t;
      },
      // A Tiptap editor inside a form (seen in public userscripts, Dec 2026); an
      // older layout used a textarea. Its send button is labelled "Submit".
      composerSelectors: ["form div.tiptap.ProseMirror[contenteditable='true']", "div.tiptap.ProseMirror[contenteditable='true']", "form textarea"],
    },
  };

  /** Which site is this URL on? Returns e.g. "chatgpt", or null. */
  function siteForHost(hostname) {
    for (const [id, site] of Object.entries(SITES)) {
      if (site.hosts.includes(hostname)) return id;
    }
    return null;
  }

  /** The chat's id from its URL path, or null on a "new chat" page. */
  function chatIdFromPath(siteId, pathname) {
    const m = SITES[siteId].chatIdPattern.exec(pathname);
    return m ? m[1] : null;
  }

  /** True if a button looks like a "send message" button on any site. */
  function looksLikeSendButton(button) {
    if (!button) return false;
    const label = (button.getAttribute("aria-label") || "").toLowerCase();
    const testId = (button.getAttribute("data-testid") || "").toLowerCase();
    return /\bsend\b/.test(label) || testId.includes("send") || label === "submit";
  }

  globalThis.FirsthandSites = { SITES, siteForHost, chatIdFromPath, looksLikeSendButton };
})();
