// nudge.js — the optional "Try first?" note (off by default; turn on in
// Settings). Loaded into chat tabs right before content.js.
//
// While you type the FIRST message of a NEW chat, if it mentions a skill on
// your keep-list, a small note offers a 2-minute timer to try it yourself.
// It never blocks sending: you can ignore it, close it, or send anyway.
// It shows at most once per chat. It reads only the message box, on this
// computer, and remembers only whether you took the offer.

(function () {
  /**
   * Word matching shared by the classifier and the "Try first?" note (copied from
   * src/classify.js; a test checks they agree). Whole words
   * only, and forgiving about word endings and British spelling, so
   * "summarise", "summarised" and "summarizing" all match "summarize".
   */
  function stem(word) {
    let w = word;
    if (w.length <= 3) return w;
    w = w.replace(/is(e|es|ed|ing|ation)$/, "iz$1");
    if (/ies$/.test(w)) w = w.slice(0, -3) + "y";
    else if (/(ing|ed)$/.test(w) && w.length > 5) {
      w = w.replace(/(ing|ed)$/, "");
      if (/([b-df-hj-kmnp-rtv-z])\1$/.test(w)) w = w.slice(0, -1); // debugging -> debug
    }
    else if (/[^s]es$/.test(w) && /(ss|x|ch|sh|z)es$/.test(w)) w = w.slice(0, -2);
    else if (/[^s]s$/.test(w)) w = w.slice(0, -1);
    if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
    return w;
  }
  const tokens = (s) => (String(s || "").toLowerCase().match(/[a-z0-9]+/g) || []).map(stem);

  /**
   * Typos count as a match when the word is close enough: same first letter,
   * and at most 1 letter off for words of 5-7 letters, 2 for 8 or more
   * ("summahrase" -> "summarise"). Words of 4 letters or fewer must be exact,
   * so "math" never matches "path". A swap of two letters counts as one.
   */
  function typoDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
        cur.push(d);
        best = Math.min(best, d);
      }
      if (best > max) return max + 1; // already too far
      prev2 = prev; prev = cur;
    }
    return prev[b.length];
  }
  function sameWord(word, key) {
    if (word === key) return true;
    const a = word.replace(/z/g, "s"), b = key.replace(/z/g, "s");
    const shorter = Math.min(a.length, b.length);
    const max = shorter >= 8 ? 2 : shorter >= 5 ? 1 : 0;
    return max > 0 && a[0] === b[0] && typoDistance(a, b, max) <= max;
  }

  /** True if the keyword (a word or a phrase) appears in the text's words. */
  function hasKeyword(words, keyword) {
    const k = tokens(keyword);
    if (!k.length) return false;
    outer: for (let i = 0; i + k.length <= words.length; i++) {
      for (let j = 0; j < k.length; j++) if (!sameWord(words[i + j], k[j])) continue outer;
      return true;
    }
    return false;
  }

  // Korean keywords match anywhere in the text, spaces ignored (as in classify.js).
  const HANGUL = /[\u3131-\u318e\uac00-\ud7a3]/;
  const squash = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");

  function matchSkill(text, keepList, langs = ["en", "ko"]) {
    const en = langs.includes("en"), ko = langs.includes("ko");
    const words = en ? tokens(text) : [];
    const flat = ko ? squash(text) : "";
    let best = null, bestHits = 0;
    for (const skill of keepList || []) {
      const hits = (skill.keywords || []).filter((kw) => HANGUL.test(kw)
        ? ko && flat.includes(squash(kw))
        : en && hasKeyword(words, kw)).length;
      if (hits > bestHits) { best = skill.name; bestHits = hits; }
    }
    return best;
  }

  // The flea market look (shared/look.css), on its own: chat pages have their own styles.
  const FONT = '"Firsthand Archivo","Apple SD Gothic Neo","Malgun Gothic",Arial,sans-serif';
  const STYLE = `.n:lang(ko){word-break:keep-all;overflow-wrap:break-word}
    :host{all:initial}
    .n{position:fixed;right:24px;bottom:132px;z-index:2147483646;width:310px;box-sizing:border-box;transform:rotate(-1.5deg);
      font:500 15px/22px ${FONT};color:#161415;padding:22px 20px 20px;filter:drop-shadow(0 8px 14px rgba(20,18,16,.3))}
    .bg{position:absolute;inset:0;z-index:-1;background:#f6cd26;clip-path:polygon(0 1%,35% 0,99% 2%,100% 60%,98% 99%,50% 98%,1% 100%)}
    canvas{position:absolute;pointer-events:none}
    .frog{right:0;top:-76px;width:112px;height:91px;transform:rotate(5deg)}
    .tape{left:18px;top:-12px;width:74px;height:24px;transform:rotate(-6deg)}
    h2,.t{font-weight:900;font-stretch:115%;letter-spacing:-1px}
    h2{font-size:28px;line-height:32px;margin:0 30px 8px 0}
    p{margin:0 0 14px}
    .row{display:flex;gap:8px;flex-wrap:wrap}
    button{font:700 15px/20px ${FONT};cursor:pointer;color:#161415;background:none;border:0;box-shadow:inset 0 0 0 2px #161415;min-height:44px;padding:0 14px}
    button.p{background:#161415;color:#fff}
    .x{position:absolute;top:14px;right:8px;box-shadow:none;font-size:16px;width:40px;min-height:40px;padding:0}
    .t{font-size:44px;line-height:48px;margin:0 0 8px}
    button:focus-visible{outline:3px solid #2c4c9c;outline-offset:2px}`;

  // Built with createElement, never innerHTML: Gemini and Claude.ai enforce
  // "Trusted Types", which blocks innerHTML even from extensions.
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    for (const kid of kids) el.append(kid);
    return el;
  }
  /**
   * One of our pictures, drawn on a canvas. Fetched as bytes and drawn, never
   * set as an address, so the chat page's own rules can't block it. If it
   * fails, the note simply has no picture.
   */
  function picture(name, cls, width, height) {
    const canvas = h("canvas", { class: cls, width, height, "aria-hidden": "true" });
    try {
      fetch(chrome.runtime.getURL(`shared/look/${name}.webp`)).then((r) => r.blob()).then((b) => createImageBitmap(b))
        .then((img) => {
          const pen = canvas.getContext("2d");
          pen.imageSmoothingQuality = "high";
          pen.drawImage(img, 0, 0, width, height);
        }).catch(() => {});
    } catch (e) {}
    return canvas;
  }

  /**
   * Show the note. `skill` is the keep-list skill's name (the person's own
   * text, set with textContent). `onChoice(choice)` gets "accepted" or "dismissed".
   */
  // The heavy font, loaded once from the extension (as bytes, so the page's
  // own rules can't block it). Falls back to system fonts if it fails, and
  // for Korean, which this font doesn't have.
  let fontLoaded = false;
  function loadFont() {
    if (fontLoaded || typeof FontFace === "undefined") return;
    fontLoaded = true;
    try {
      fetch(chrome.runtime.getURL("shared/fonts/archivo.woff2")).then((r) => r.arrayBuffer())
        .then((buf) => new FontFace("Firsthand Archivo", buf, { weight: "100 900", stretch: "62% 125%" }).load())
        .then((face) => document.fonts.add(face)).catch(() => {});
    } catch (e) {}
  }

  // The note's words. Kept here because content scripts can't import modules.
  const WORDS = {
    en: { close: "Close", start: "Start 2 minutes", notNow: "Not now", title: "Try first?", before: "This looks like ", after: ", one of the skills you want to keep. Give it 2 minutes on your own first?",
      yours: "Your 2 minutes", jot: "Jot your own first attempt. You can send whenever you like.", up: "Time's up", nice: "Nice. If you still want help, send it. Asking after a try is how you keep the skill." },
    ko: { close: "닫기", start: "2분 시작", notNow: "다음에", title: "먼저 해볼까요?", before: "", after: "처럼 보여요. 직접 지키고 싶은 실력이죠. 먼저 2분만 혼자 해볼까요?",
      yours: "나만의 2분", jot: "먼저 직접 해본 것을 적어보세요. 보내는 건 언제든 괜찮아요.", up: "시간 끝", nice: "잘했어요. 그래도 도움이 필요하면 보내세요. 해보고 나서 묻는 게 실력을 지키는 방법이에요." },
  };

  /** `skill` is the name to show (already in the note's language); `lang` is "en" or "ko". */
  function show(skill, onChoice, lang = "en") {
    const w = WORDS[lang] || WORDS.en;
    loadFont();
    const host = document.createElement("div");
    host.setAttribute("data-firsthand", "try-first");
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = STYLE;
    const xBtn = h("button", { class: "x", "aria-label": w.close }, "✕");
    const go = h("button", { class: "p go" }, w.start);
    const no = h("button", { class: "no" }, w.notNow);
    const box = h("div", { class: "n", role: "dialog", "aria-label": w.title, lang },
      h("div", { class: "bg" }), picture("frog-worried", "frog", 336, 273), picture("tape", "tape", 222, 71), xBtn, h("h2", {}, w.title),
      h("p", {}, w.before, h("b", {}, skill), w.after),
      h("div", { class: "row" }, go, no));
    root.append(style, box);

    const close = () => { clearInterval(timer); timer = null; host.remove(); };
    let timer = null, chose = false;
    const choose = (c) => { if (!chose) { chose = true; onChoice(c); } };

    xBtn.addEventListener("click", () => { choose("dismissed"); close(); });
    no.addEventListener("click", () => { choose("dismissed"); close(); });
    go.addEventListener("click", () => {
      choose("accepted");
      let left = 120;
      const x2 = h("button", { class: "x", "aria-label": w.close }, "✕");
      const t = h("div", { class: "t", "aria-live": "polite" }, "2:00");
      const note = h("p", {}, w.jot);
      box.replaceChildren(box.querySelector(".bg"), box.querySelector(".frog"), box.querySelector(".tape"), x2, h("h2", {}, w.yours), t, note);
      x2.addEventListener("click", close);
      timer = setInterval(() => {
        left -= 1;
        t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
        if (left <= 0) {
          clearInterval(timer);
          t.textContent = w.up;
          note.textContent = w.nice;
          setTimeout(close, 12000);
        }
      }, 1000);
    });
    document.documentElement.append(host);
    // busy: you started the 2 minutes, so the note stays until you close it.
    return { close, busy: () => timer !== null, open: () => host.isConnected };
  }

  globalThis.FirsthandNudge = { matchSkill, show };
})();
