// sites.js — the ONLY file that knows about specific chat websites.
//
// When ChatGPT, Claude or Gemini.ai change their page and capture breaks, this is the
// file to fix. Everything else in the extension is site-independent.
//
// This is a "classic" script (not an ES module) because Chrome content scripts
// can't be modules. It puts one object on the global scope: FirsthandSites.
// content.js (loaded right after it) and the unit tests both use it.

(function () {
  const SITES = {
    chatgpt: {
      label: "ChatGPT",
      hosts: ["chatgpt.com", "chat.openai.com"],
      // Chat pages look like /c/<id> or /g/<custom-gpt>/c/<id>.
      chatIdPattern: /\/c\/([a-zA-Z0-9-]+)/,
      // The tab title is the chat title. A brand-new chat is just "ChatGPT".
      cleanTitle(raw) {
        const t = (raw || "").trim();
        return t === "" || t === "ChatGPT" ? null : t;
      },
      // The message box. Only these are ever read; no catch-all, so other
      // text boxes on the page (custom instructions, search) are never read.
      composerSelectors: ["#prompt-textarea", "form textarea[name='prompt-textarea']"],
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
      composerSelectors: ["div.ProseMirror[contenteditable='true']", "fieldset div[contenteditable='true']"],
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
    return label.includes("send") || testId.includes("send");
  }

  globalThis.FirsthandSites = { SITES, siteForHost, chatIdFromPath, looksLikeSendButton };
})();
