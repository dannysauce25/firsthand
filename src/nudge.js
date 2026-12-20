// nudge.js — the optional "Try first?" note (off by default; turn on in
// Settings). Loaded into chat tabs right before content.js.
//
// While you type the FIRST message of a NEW chat, if it mentions a skill on
// your keep-list, a small note offers a 2-minute timer to try it yourself.
// It never blocks sending: you can ignore it, close it, or send anyway.
// It shows at most once per chat. It reads only the message box, on this
// computer, and remembers only whether you took the offer.

(function () {
  /** Whole-word keyword match, same rule as src/classify.js matchSkill. */
  function matchSkill(text, keepList) {
    const hay = ` ${(text || "").toLowerCase()} `;
    let best = null, bestHits = 0;
    for (const skill of keepList || []) {
      let hits = 0;
      for (const kw of skill.keywords || []) {
        const k = String(kw).trim().toLowerCase();
        if (!k) continue;
        const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, "i").test(hay)) hits += 1;
      }
      if (hits > bestHits) { best = skill.name; bestHits = hits; }
    }
    return best;
  }

  const STYLE = `
    :host{all:initial}
    .n{position:fixed;right:24px;bottom:132px;z-index:2147483646;width:300px;box-sizing:border-box;
      font:15px/1.45 "Iowan Old Style",Palatino,Georgia,serif;color:#2b2118;padding:16px 18px 14px}
    .bg{position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse 60% 70% at 70% 35%,rgba(255,255,240,.6),transparent 70%),radial-gradient(ellipse 120% 120% at 50% 50%,#d3ead0 40%,#b5d9ae 100%);border:1.8px solid #2b2118;
      border-radius:18px 12px 20px 10px/12px 20px 10px 18px;box-shadow:0 8px 24px rgba(43,33,24,.18);filter:url(#w)}
    h2{font:700 22px/1.1 "Comic Sans MS","Chalkboard SE",cursive;margin:0 22px 6px 0}
    p{margin:0 0 10px}
    .row{display:flex;gap:8px;flex-wrap:wrap}
    button{font:600 14px/1.2 inherit;font-family:inherit;cursor:pointer;color:#2b2118;background:#fffaf0;border:1.8px solid #2b2118;
      border-radius:255px 14px 225px 14px/14px 225px 14px 255px;padding:7px 12px}
    button.p{background:#e8603c;color:#fffaf0}
    .x{position:absolute;top:6px;right:10px;border:0;background:none;font-size:18px;padding:4px}
    .t{font:700 34px/1 "Comic Sans MS","Chalkboard SE",cursive;margin:4px 0 8px}
    button:focus-visible{outline:2.5px dashed #e8603c;outline-offset:2px}`;

  /**
   * Show the note. `skill` is the keep-list skill's name (the person's own
   * text, set with textContent). `onChoice(choice)` gets "accepted" or "dismissed".
   */
  function show(skill, onChoice) {
    const host = document.createElement("div");
    host.setAttribute("data-firsthand", "try-first");
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>${STYLE}</style>
      <svg width="0" height="0" style="position:absolute"><filter id="w"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="5"/><feDisplacementMap in="SourceGraphic" scale="3.5" xChannelSelector="R" yChannelSelector="G"/></filter></svg>
      <div class="n" role="dialog" aria-label="Try first?">
        <div class="bg"></div>
        <button class="x" aria-label="Close">✕</button>
        <h2>Try first?</h2>
        <p>This looks like <b class="s"></b>, one of the skills you want to keep. Give it 2 minutes on your own first?</p>
        <div class="row"><button class="p go">Start 2 minutes</button><button class="no">Not now</button></div>
      </div>`;
    root.querySelector(".s").textContent = skill;
    const box = root.querySelector(".n");
    const close = () => { clearInterval(timer); host.remove(); };
    let timer = null, chose = false;
    const choose = (c) => { if (!chose) { chose = true; onChoice(c); } };

    root.querySelector(".x").addEventListener("click", () => { choose("dismissed"); close(); });
    root.querySelector(".no").addEventListener("click", () => { choose("dismissed"); close(); });
    root.querySelector(".go").addEventListener("click", () => {
      choose("accepted");
      let left = 120;
      box.innerHTML = `<div class="bg"></div><button class="x" aria-label="Close">✕</button><h2>Your 2 minutes</h2>
        <div class="t" aria-live="polite">2:00</div><p>Jot your own first attempt. You can send whenever you like.</p>`;
      box.querySelector(".x").addEventListener("click", close);
      const t = box.querySelector(".t");
      timer = setInterval(() => {
        left -= 1;
        t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
        if (left <= 0) {
          clearInterval(timer);
          t.textContent = "Time's up";
          box.querySelector("p").textContent = "Nice. If you still want help, send it. Asking after a try is how you keep the skill.";
          setTimeout(close, 12000);
        }
      }, 1000);
    });
    document.documentElement.append(host);
    return { close };
  }

  globalThis.FirsthandNudge = { matchSkill, show };
})();
