// Makes the Chrome Web Store pictures from the real extension, with example
// data only: node store/render.cjs (needs Playwright).
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path");
const EXT = path.resolve(__dirname, "..");
const url = (type, buf) => `data:${type};base64,${buf.toString("base64")}`;
const file = (type, f) => url(type, fs.readFileSync(path.join(EXT, f)));
const look = (n) => file("image/webp", `shared/look/${n}.webp`);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "firsthand-store-"));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: "chromium", locale: "en-US", deviceScaleFactor: 2, viewport: { width: 1100, height: 900 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--headless=new"] });
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const base = `chrome-extension://${new URL(worker.url()).host}/`;
  // A stand-in chat page: no real site is opened or shown.
  await ctx.route(/^https:\/\/chatgpt\.com\//, (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><title>Chat</title><body style="margin:0;background:#f4f4f5;font:19px/26px Arial,sans-serif;color:#1c1c1e"><h1 style="font-size:32px;font-weight:500;text-align:center;margin:86px 0 28px">What are you working on?</h1><textarea id="prompt-textarea" style="display:block;box-sizing:border-box;width:780px;height:104px;margin:0 0 0 60px;border:0;border-radius:24px;padding:22px 26px;font:inherit;resize:none;outline:0;box-shadow:0 1px 8px rgba(0,0,0,.14)"></textarea>` }));
  const open = async (page, size) => { const p = await ctx.newPage(); if (size) await p.setViewportSize(size); await p.goto(page.startsWith("https") ? page : base + page); await p.waitForTimeout(700); return p; };
  const shot = async (p, opts) => url("image/png", await p.screenshot(opts));

  let p = await open("options/options.html#welcome", { width: 760, height: 900 });
  const welcome = await shot(await p.$("#welcome"));
  // The example week from the tour, with one more yesterday chat to label first.
  await p.evaluate(async () => {
    const m = await import("../src/demo.js");
    await chrome.storage.local.set({ chats: m.demoChats(Date.now()), settings: { ...m.demoSettings(), uiLang: "en", consentAt: 1.7e12, startedAt: 1.7e12, tryFirst: true } });
  });
  const cards = await p.evaluate(async () => {
    const { summaryCardMarkup, cardPng } = await import("../shared/card.js");
    const week = (temp, mood, minutesText, cups, chats, turns, busiest, kept, other) => summaryCardMarkup({ range: "Dec 19 – Dec 25", temp: { temp }, mood, minutesText, equivalent: `about ${cups} coffee chats with a friend`, usage: { chats, turns }, busiest, other,
      skills: ["Essay writing", "Coding", "Math"].map((name, i) => ({ name, kept: kept[i][0], chats: kept[i][1] })) });
    const out = [];
    for (const m of [week(18, "Cool-headed", "1 h 10 min", 2, 11, 46, "Monday", [[4, 4], [2, 3], [2, 2]], 2), week(56, "Getting warm", "4 h 48 min", 10, 20, 117, "Thursday", [[2, 4], [0, 3], [1, 3]], 10), week(82, "Simmering", "9 h 30 min", 19, 34, 231, "Tuesday", [[1, 4], [0, 4], [0, 3]], 23)]) {
      const png = await cardPng(m);
      out.push(await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(png); }));
    }
    return out;
  });
  await p.close();
  p = await open("options/options.html", { width: 760, height: 900 });
  const keep = await shot(await p.$("section:has(#presets)"));
  await p.close();
  p = await open("popup/popup.html", { width: 360, height: 600 });
  const popup = await shot(p);
  await p.close();
  p = await open("https://chatgpt.com/", { width: 1120, height: 590 });
  await p.click("#prompt-textarea");
  await p.keyboard.type("write the intro paragraph of my essay");
  await p.waitForSelector("[data-firsthand=try-first]", { state: "attached" });
  await p.waitForTimeout(700);
  const nudge = await shot(p);
  await p.close();

  const css = `@font-face{font-family:A;font-weight:100 900;font-stretch:62% 125%;src:url(${file("font/woff2", "shared/fonts/archivo.woff2")})}@font-face{font-family:N;src:url(${file("font/woff2", "shared/fonts/nanum-pen.woff2")})}
    *{box-sizing:border-box}body{margin:0;position:relative;overflow:hidden;background:#e7e7e3 url(${look("paper")}) 0 0/360px;color:#161415;font:500 22px/30px A}
    h1{margin:0;font-weight:900;font-stretch:115%;letter-spacing:-.035em;font-size:52px;line-height:1.02}p{margin:12px 0 0}img,.a{position:absolute}.s{box-shadow:0 12px 34px rgba(20,18,16,.3)}
    .h{font:400 34px/1 N;background:#fbfaf8;padding:9px 18px 3px;display:inline-block;transform:rotate(-2deg)}`;
  const page = await ctx.browser()?.newPage() || await ctx.newPage();
  const draw = async (name, width, height, html) => {
    // Drawn at twice the size, then shrunk by the browser to the exact size the store asks for.
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>${css}body{width:${width}px;height:${height}px}</style>${html}`);
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
    fs.writeFileSync(path.join(__dirname, name), await page.screenshot({ scale: "css" }));
  };
  const head = (h, s) => `<div class="a" style="left:64px;top:44px;right:64px"><h1>${h}</h1><p>${s}</p></div>`;
  const zebra = (w, y) => `<div class="a" style="left:0;top:${y}px;width:${w}px;height:125px;background:url(${look("zebra")}) 0 0/540px"></div>`;
  const frog = (n, l, t, w, r = 0) => `<img src="${look("burst")}" style="left:${l - w * 0.1}px;top:${t - w * 0.2}px;width:${w * 1.2}px"><img src="${look(n)}" style="left:${l}px;top:${t}px;width:${w}px;transform:rotate(${r}deg);filter:drop-shadow(2px 5px 4px rgba(20,18,16,.4))">`;

  await draw("screenshots/1-weekly.png", 1280, 800, head("Your week with AI, as warm water", "Cooler is better: hand over less of what you want to keep. Save it as a card to share.")
    + cards.map((c, i) => `<img class="s" src="${c}" style="left:${[92, 463, 834][i]}px;top:${[196, 176, 196][i]}px;width:354px;transform:rotate(${[-3, 0, 3][i]}deg)">`).join(""));
  await draw("screenshots/2-try-first.png", 1280, 800, head("A gentle nudge: try it first", "When a message looks like a skill you want to keep, a note offers 2 minutes on your own.<br>It never blocks sending.")
    + `<img class="s" src="${nudge}" style="left:64px;top:206px;width:1152px">`);
  await draw("screenshots/3-popup.png", 1280, 800, zebra(1280, 690) + `<div class="a" style="left:84px;top:230px;width:560px"><h1 style="font-size:72px">Who did the thinking?</h1><p style="font-size:25px;line-height:35px;margin-top:24px">Each morning Firsthand shows you a few of yesterday's chats. You label each one with a single tap.</p></div><img class="s" src="${popup}" style="left:740px;top:44px;width:428px">`);
  await draw("screenshots/4-keep-list.png", 1280, 800, frog("frog-calm", 920, 60, 300, 4) + head("Pick up to 3 skills to keep", "Essays, code, proofs, languages: you choose<br>what you want to keep doing yourself.") + `<img class="s" src="${keep}" style="left:64px;top:236px;width:1010px">`);
  await draw("screenshots/5-privacy.png", 1280, 800, head("Nothing leaves your computer", "No servers, no accounts, no analytics. It never sees the AI's replies, and it asks before it starts.") + `<img class="s" src="${welcome}" style="left:180px;top:182px;width:920px">`);
  await draw("promo/marquee-1400x560.png", 1400, 560, frog("frog-calm", 90, 90, 480) + `<div class="a" style="left:690px;top:150px"><h1 style="font-size:112px">firsthand</h1><p style="font-size:33px;line-height:44px;margin:22px 0 0">Notice how you use AI.<br>Keep the skills you care about.</p></div>` + zebra(1400, 478));
  await draw("promo/small-tile-440x280.png", 440, 280, frog("frog-calm", 14, 62, 186) + `<div class="a" style="left:216px;top:78px"><h1 style="font-size:39px">firsthand</h1><p style="font-size:17px;line-height:23px;margin-top:10px">Notice how you use AI.<br>Keep the skills<br>you care about.</p></div>`);
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
