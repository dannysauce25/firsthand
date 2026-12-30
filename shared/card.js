// card.js — the flea market look: the weekly card in its three versions, and
// the popup's picture of the frog. The art is cut-out paper: our own drawings,
// photocopied (shared/look/). Which version you get is decided in src/look.js.
//
// The card is HTML inside an SVG, 540 × 960 (a phone-story shape). The page
// shows it as is; to save it as a picture, every image and font it uses is
// packed inside it first, because a picture can't load files of its own.
import { t as tr, locale } from "../src/i18n.js";
import { lookFor } from "../src/look.js";

/** Escape text for markup (skill names are your own words). */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const ART = "../shared/look/"; // from popup/ and report/
const INK = "#161415", WHITE = "#faf9f6", RED = "#d92419", YELLOW = "#f6cd26", BLUE = "#2c4c9c", PLUM = "#4a3440", CREAM = "#fcf8f4";
const SANS = "Archivo,'Apple SD Gothic Neo','Malgun Gothic',Arial,sans-serif";
const SERIF = "Gloock,AppleMyungjo,Batang,Georgia,serif";
const HAND = "font-family:'Nanum Pen Script',Gaegu,cursive;";
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3\u3000-\u9fff]/;

// ---- Fitting text --------------------------------------------------------------
// Letter widths in em, measured from the fonts and rounded up: [narrow, wide, capital, digit, other].
const WIDTHS = {
  big: [0.42, 1.23, 0.95, 0.83, 0.82],
  head: [0.36, 1.09, 0.86, 0.73, 0.73],
  body: [0.32, 0.95, 0.73, 0.58, 0.6],
  hand: [0.29, 0.65, 0.48, 0.42, 0.42],
  serif: [0.32, 1, 0.75, 0.64, 0.61],
};
/** How wide `text` is at 1px in one of the fonts above, estimated on the wide side. */
export function ems(text, font) {
  const [narrow, wide, capital, digit, other] = WIDTHS[font];
  let w = 0;
  for (const ch of String(text)) {
    w += HANGUL.test(ch) ? 1 : /[ .,:;'’!|iljt°/-]/.test(ch) ? narrow : /[mwMW@%&]/.test(ch) ? wide : /[A-Z]/.test(ch) ? capital : /[0-9]/.test(ch) ? digit : other;
  }
  return w;
}
/** The largest size, at most `max`, at which `text` fits in `room` px. */
const fit = (text, font, room, max) => Math.min(max, Math.floor((10 * room) / Math.max(0.1, ems(text, font))) / 10);
/** `text` cut with "…" if it doesn't fit in `room` px even at `min` px. */
export function cut(text, font, room, min) {
  const chars = [...String(text)];
  if (ems(text, font) * min <= room) return String(text);
  while (chars.length > 1 && (ems(chars.join(""), font) + 0.9) * min > room) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

// ---- Pieces ----------------------------------------------------------------------
const box = (css, inner = "", attrs = "") => `<div style="position:absolute;${css}"${attrs}>${inner}</div>`;
const art = (name, l, t, w, rot = 0, css = "") => `<img alt="" src="${ART}${name}.webp" style="position:absolute;left:${l}px;top:${t}px;width:${w}px;height:auto;${rot ? `transform:rotate(${rot}deg);` : ""}${css}"/>`;
const line = (d, color, w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const drawing = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960" style="position:absolute;left:0;top:0">${inner}</svg>`;
export const flame = (l, t, color, edge, core) => `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="74" viewBox="0 0 44 74" style="position:absolute;left:${l}px;top:${t}px;overflow:visible"><path d="M23 1 C27 18 42 28 40 49 C39 65 31 73 21 73 C10 73 3 64 4 50 C5 37 14 33 14 19 C19 23 21 27 22 31 C25 22 25 12 23 1Z" fill="${color}" stroke="${edge}" stroke-width="5" paint-order="stroke" stroke-linejoin="round"/><path d="M22 44 C24 52 30 55 28 63 C27 68 17 68 16 62 C15 56 21 52 22 44Z" fill="${core}"/></svg>`;
const SHADOW = "filter:drop-shadow(1px 4px 3px rgba(20,18,16,.4));";

const degrees = (temp) => (temp && !temp.warmingUp ? temp.temp : null);
/** The frog's face follows the water right now, whatever today's look is. */
const frogArt = (deg, look) => `frog-${look === "soft" ? "soft-" : ""}${deg == null || deg < 50 ? "calm" : deg < 75 ? "worried" : "panic"}`;
/** One candle per 20°. Left edges of the candles, centred under the bowl. */
function candleSpots(deg) {
  const n = Math.max(0, Math.min(5, Math.round((deg == null ? 20 : deg) / 20)));
  const gap = n > 3 ? 49 : 58;
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(222 + (i - (n - 1) / 2) * gap), dy: [8, 0, 11, 3, 7][i], tilt: n > 1 ? Math.round(-8 + (16 * i) / (n - 1)) : 0 }));
}

/** A skill's price tag: its name, and how many chats you kept. */
function priceTag(skill, { l, t, rot, paper, ring, ink, string, serif, gap = serif ? 6 : 10 }) {
  const font = serif ? "serif" : "head";
  const count = skill.empty ? "" : skill.chats ? `${skill.kept}/${skill.chats}` : "–";
  // "Essay writing" → "essay writing", but "MAT137" stays as you typed it.
  const name = /^[A-Z][a-z ]+$/.test(skill.name) ? skill.name.toLowerCase() : skill.name;
  const face = serif ? `font-family:${SERIF};letter-spacing:-.5px` : "font-weight:900;font-stretch:115%;letter-spacing:-1.5px";
  return box(`left:${l}px;top:${t}px;width:158px;height:84px;transform:rotate(${rot}deg);color:${ink};filter:drop-shadow(1px 3px 2px rgba(20,12,10,.38))`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="158" height="84" viewBox="0 0 158 84" style="position:absolute;left:0;top:0;overflow:visible"><path d="M17 42 C2 34 -4 12 16 -22" fill="none" stroke="${string}" stroke-width="1.5"/><path fill-rule="evenodd" d="M25 1 L157 3 L156 82 L24 83 L2 60 L3 23Z M23 42 a6 6 0 1 0 -12 0 a6 6 0 1 0 12 0Z" fill="${paper}"/><circle cx="17" cy="42" r="8" fill="none" stroke="${ring}" stroke-width="3.5"/></svg>`
    + box(`left:36px;top:${skill.empty ? 30 : 9}px;width:118px;${HAND}font-size:${Math.max(17, fit(name, "hand", 116, 25))}px;line-height:24px;white-space:nowrap`, esc(cut(name, "hand", 116, 17)))
    + (count ? box(`left:36px;top:33px;line-height:40px;white-space:nowrap;font-size:${fit(count, font, 78, 34)}px;${face}`, `${count}${skill.chats ? `<span style="font:600 13px ${SANS};letter-spacing:0;margin-left:${gap}px;text-transform:lowercase">${esc(tr("KEPT"))}</span>` : ""}`) : ""));
}

/** Everything the three cards share, already worded, sized and escaped. */
function words(data) {
  const n = (v) => Number(v).toLocaleString(locale());
  const deg = degrees(data.temp);
  const { chats, turns } = data.usage;
  const week = [
    tr(chats === 1 ? "{n} chat" : "{n} chats", { n: n(chats) }),
    tr(turns === 1 ? "{n} back-and-forth" : "{n} back-and-forths", { n: n(turns) }),
    data.busiest ? tr("busiest on {day}", { day: data.busiest }) : tr("no chats yet"),
    tr(data.other === 1 ? "+ {n} other chat" : "+ {n} other chats", { n: n(data.other) }),
  ];
  return {
    deg,
    // No reading yet: words instead of a number, one to a line.
    waiting: deg == null ? tr("warming up").split(/\s+/) : null,
    mood: deg == null ? "" : data.mood,
    label: `<span style="text-transform:lowercase">${esc(tr("THIS WEEK'S WATER"))}</span><br/>${esc(data.range)}`,
    time: data.minutesText,
    like: esc(tr("with AI. That's {what}.", { what: data.equivalent })),
    week: (room) => week.map((l) => `<div style="font-size:${fit(l, "body", room, 14)}px;white-space:nowrap">${esc(l)}</div>`).join(""),
    skills: data.skills.length ? data.skills.slice(0, 3) : [{ name: tr("No keep-list yet"), empty: true }],
    cooler: esc(tr("cooler is better")),
    by: `<span style="font:600 13px ${SANS};letter-spacing:0">, ${esc(tr("by daniel"))}</span>`,
  };
}
/** Where one, two or three tags go, given the places for three. */
const places = (n, [a, b, c]) => (n === 1 ? [b] : n === 2 ? [a, c] : [a, b, c]);
const waitingLines = (lines, font, room, max, css) => {
  const size = Math.min(...lines.map((l) => fit(l, font, room, max)));
  return box(`left:20px;top:12px;font-size:${size}px;line-height:.98;white-space:nowrap;${css}`, lines.map((l) => `<div>${esc(l)}</div>`).join(""));
};

// ---- The three cards ---------------------------------------------------------------
function softCard(w) {
  const shadow = "filter:drop-shadow(1px 4px 3px rgba(80,40,46,.35));";
  const lace = Array.from({ length: 9 }, (_, i) => `<g transform="translate(${i * 60} 0)"><path d="M0 0 H60 V26 A30 30 0 0 1 0 26Z" fill="${CREAM}"/><circle cx="30" cy="30" r="9" fill="#ecd3cf"/><circle cx="30" cy="30" r="4" fill="${CREAM}"/>${Array.from({ length: 7 }, (_, a) => `<circle cx="${(30 + 20 * Math.cos(a * 0.5236)).toFixed(1)}" cy="${(29 + 20 * Math.sin(a * 0.5236)).toFixed(1)}" r="3" fill="#ecd3cf"/>`).join("")}<circle cx="0" cy="12" r="4" fill="#ecd3cf"/><circle cx="60" cy="12" r="4" fill="#ecd3cf"/></g>`).join("");
  const number = w.waiting ? waitingLines(w.waiting, "serif", 330, 92, `font-family:${SERIF};color:${BLUE}`)
    : box(`left:20px;top:-6px;font-family:${SERIF};font-size:${w.deg > 99 ? 206 : 250}px;line-height:1.02;letter-spacing:-.05em;color:${BLUE};white-space:nowrap`, `${w.deg}°`);
  return box("left:0;top:0;width:540px;height:960px;background:#f3d3cd;opacity:.62")
    + number
    + art("wear", 0, 0, 540, 0, "opacity:.7;")
    + art("plate", 14, 164, 512, 0, "filter:drop-shadow(2px 8px 8px rgba(80,40,46,.35));")
    + art("leaf", 2, 560, 120, 150) + art("leaf", 420, 556, 120, 24) + art("leaf", 396, 606, 110, 64) + art("leaf", 44, 608, 110, 118)
    + candleSpots(w.deg).map(({ x, dy }) => flame(x + 26, 606 + dy, "#d9653f", CREAM, "#fbe3b0") + art("candle", x, 674 + dy, 96, 0, "clip-path:inset(0 0 24% 0);")).join("")
    + art(frogArt(w.deg, "soft"), 20, 226, 500, 0, "filter:drop-shadow(2px 6px 5px rgba(80,40,46,.4));")
    + art("flower1", -14, 552, 126, 0, shadow) + art("flower3", 74, 590, 90, 20, shadow) + art("flower2", 428, 546, 126, 0, shadow) + art("flower3", 382, 598, 84, 0, shadow)
    + box("right:24px;top:134px;text-align:right;font-size:13px;line-height:17px;font-weight:600", w.label)
    + (w.mood ? box(`right:24px;top:180px;transform:rotate(-4deg);${HAND}font-size:43px;line-height:1;white-space:nowrap;background:${CREAM};padding:5px 18px 1px;border-radius:3px;box-shadow:0 2px 5px rgba(80,40,46,.25);text-transform:lowercase`, esc(w.mood)) : "")
    + box("left:18px;top:684px;width:148px", `<div style="font-family:${SERIF};font-size:${fit(w.time, "serif", 146, 32)}px;line-height:34px;color:${BLUE};white-space:nowrap">${esc(w.time)}</div><div style="font-size:14px;line-height:18px;font-weight:500;padding-top:2px">${w.like}</div>`)
    + box("right:16px;top:688px;width:140px;line-height:21px;font-weight:500", w.week(140))
    + `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="62" viewBox="0 0 540 62" style="position:absolute;left:0;top:888px;transform:scaleY(-1);filter:drop-shadow(0 2px 3px rgba(80,40,46,.25))">${lace}</svg>`
    + box(`left:0;top:944px;width:540px;height:16px;background:${CREAM}`)
    + places(w.skills.length, [[16, 796, -3], [191, 804, 2], [366, 794, -1]]).map(([l, t, rot], i) => priceTag(w.skills[i], { l, t, rot, paper: CREAM, ring: BLUE, ink: PLUM, string: "#8d6a70", serif: true })).join("")
    + box(`left:20px;bottom:10px;background:${CREAM};padding:3px 12px 5px;border-radius:3px;font-family:${SERIF};font-size:23px;line-height:26px;white-space:nowrap`, `firsthand${w.by}`)
    + box(`right:20px;bottom:10px;background:${BLUE};color:#fff;border-radius:3px;padding:6px 13px 3px;${HAND}font-size:25px;line-height:25px;white-space:nowrap`, w.cooler);
}

function originalCard(w) {
  const heavy = "font-weight:900;font-stretch:125%;letter-spacing:-.065em";
  const number = w.waiting ? waitingLines(w.waiting, "big", 500, 120, heavy)
    : box(`left:14px;top:2px;font-size:${w.deg > 99 ? 178 : 262}px;line-height:1;${heavy};white-space:nowrap`, `${w.deg}°`);
  return number
    + art("burst", -14, 150, 568) + art("wear", 0, 0, 540)
    + candleSpots(w.deg).map(({ x, dy }) => flame(x + 26, 596 + dy, RED, WHITE, WHITE) + art("candle", x, 664 + dy, 96)).join("")
    + art(frogArt(w.deg, "original"), 5, 212, 530, 0, "filter:drop-shadow(2px 5px 3px rgba(20,18,16,.4));")
    + box("right:18px;top:132px;text-align:right;font-size:13px;line-height:17px;font-weight:700", w.label)
    + (w.mood ? box(`right:16px;top:188px;transform:rotate(-6deg);${HAND}font-size:44px;line-height:1;white-space:nowrap;background:${WHITE};padding:5px 14px 1px;clip-path:polygon(1% 8%,99% 0,97% 94%,0 100%);text-transform:lowercase`, esc(w.mood)) : "")
    + box(`left:12px;top:650px;width:164px;transform:rotate(-3deg);background:${INK};color:${WHITE};padding:12px 11px 11px;box-sizing:border-box;clip-path:polygon(0 2%,98% 0,100% 97%,2% 100%)`, `<div style="font-size:${fit(w.time, "head", 140, 25)}px;line-height:27px;font-weight:900;font-stretch:110%;letter-spacing:-1px;white-space:nowrap">${esc(w.time)}</div><div style="font-size:14px;line-height:18px;font-weight:600;padding-top:4px">${w.like}</div>`)
    + box(`right:10px;top:654px;width:162px;transform:rotate(2deg);background:${WHITE};padding:11px 12px;box-sizing:border-box;line-height:20px;font-weight:600;clip-path:polygon(2% 0,100% 3%,98% 100%,0 97%)`, w.week(138))
    + art("zebra", 0, 838, 540)
    + places(w.skills.length, [[14, 790, -5], [190, 802, 3], [366, 786, -2]]).map(([l, t, rot], i) => priceTag(w.skills[i], { l, t, rot, paper: WHITE, ring: RED, ink: INK, string: INK })).join("")
    + box(`left:18px;bottom:14px;background:${WHITE};padding:5px 11px 6px;font-size:21px;line-height:24px;font-weight:900;font-stretch:118%;letter-spacing:-.8px;transform:rotate(-1.5deg);white-space:nowrap`, `firsthand${w.by}`)
    + box(`right:16px;bottom:15px;background:${RED};color:#fff;padding:5px 12px 3px;${HAND}font-size:25px;line-height:25px;transform:rotate(2deg);white-space:nowrap`, w.cooler);
}

function messyCard(w) {
  // The digits are cut from different posters: the first on white, the next on red.
  const digit = (d, l, t, size, stretch, color, rot) => box(`left:${l}px;top:${t}px;font-size:${size}px;line-height:1;font-weight:900;font-stretch:${stretch}%;color:${color};transform:rotate(${rot}deg)`, d);
  const d = String(w.deg);
  const ring = line("M452 40 C424 44 414 84 438 98 C466 112 496 84 484 56 C476 36 446 32 430 52", INK, 11); // the degree sign
  const number = w.waiting ? waitingLines(w.waiting, "big", 500, 120, "font-weight:900;font-stretch:125%;letter-spacing:-.065em")
    : (d.length === 1 ? digit(d, 236, -8, 246, 100, WHITE, 5)
      : d.length === 2 ? digit(d[0], 14, -20, 252, 112, INK, -6) + digit(d[1], 228, 2, 246, 88, WHITE, 5)
        : digit(d[0], 16, 0, 216, 88, INK, -6) + digit(d[1], 112, 8, 200, 70, INK, 3) + digit(d[2], 238, 6, 236, 88, WHITE, 5)) + drawing(ring);
  const poster = `left:-60px;top:430px;width:390px;transform:rotate(-7deg);${SHADOW}`;
  const rows = Array.from({ length: 5 }, (_, i) => `<div style="margin-left:${-30 * (i % 3)}px">firsthand firsthand</div>`).join("");
  // The skill you kept least goes in the middle, on yellow, and gets circled if you kept none.
  const least = (s) => (s.chats ? s.kept / s.chats : 2);
  const skills = [...w.skills];
  if (skills.length === 3) {
    const low = skills.reduce((best, s) => (least(s) < least(best) ? s : best), skills[1]);
    skills.splice(skills.indexOf(low), 1);
    skills.splice(1, 0, low);
  }
  const middle = skills.length === 2 ? null : skills[skills.length >> 1];
  const ouch = middle && middle.chats > 0 && middle.kept === 0;
  const count = ouch ? `0/${middle.chats}` : "";
  const stretch = Math.max(1, (ems(count, "head") * fit(count, "head", 78, 34) + 8) / 68);
  return art("torn-yellow", 250, -40, 350, 7, SHADOW)
    + box(poster, `<img alt="" src="${ART}torn-black.webp" style="display:block;width:390px"/>${box(`left:26px;top:26px;width:338px;height:262px;overflow:hidden;color:${WHITE};font-size:52px;line-height:50px;font-weight:800;font-stretch:112%;letter-spacing:-2.5px;white-space:nowrap`, rows)}`, ` aria-hidden="true"`)
    + art("torn-white", -28, -34, 262, -5, SHADOW) + (w.waiting ? "" : art("torn-red", 196, -14, 236, 4, SHADOW))
    + number
    + art("burst", -34, 176, 600, 9, "filter:grayscale(1) brightness(.25);") + art("burst", -44, 166, 600, 9)
    + art("wear", 0, 0, 540)
    + candleSpots(w.deg).map(({ x, dy, tilt }) => box(`left:${x}px;top:${596 + dy}px;width:96px;height:330px;transform:rotate(${tilt}deg)`, flame(26, 2, RED, WHITE, YELLOW) + art("candle", 0, 70, 96))).join("")
    + art(frogArt(w.deg, "messy"), -8, 214, 556, -5, "filter:drop-shadow(3px 7px 4px rgba(20,18,16,.45));")
    + box("right:10px;top:114px;text-align:right;font-size:12.5px;line-height:16px;font-weight:700;transform:rotate(2deg)", w.label)
    + (w.mood ? box(`right:26px;top:184px;transform:rotate(-6deg);${HAND}line-height:1;background:${WHITE};padding:5px 14px 2px;white-space:nowrap;clip-path:polygon(1% 8%,40% 3%,99% 0,97% 60%,99% 96%,30% 94%,0 100%)`, `${w.deg >= 75 ? `<span style="font-size:27px;text-decoration:line-through;text-decoration-thickness:3px;margin-right:8px">${esc(tr("i'm fine"))}</span>` : ""}<span style="font-size:40px;text-transform:lowercase">${esc(w.mood)}</span>`) + art("tape", 206, 212, 60, -40) : "")
    + box(`left:4px;top:634px;width:172px;transform:rotate(-8deg);background:${INK};color:${WHITE};padding:13px 12px;box-sizing:border-box;clip-path:polygon(0 4%,30% 0,98% 2%,100% 60%,97% 97%,40% 100%,2% 96%)`, `<div style="font-size:${fit(w.time, "head", 146, 27)}px;line-height:28px;font-weight:900;font-stretch:110%;letter-spacing:-1px;white-space:nowrap">${esc(w.time)}</div><div style="font-size:14px;line-height:18px;font-weight:600;padding-top:4px">${w.like}</div>`)
    + box(`right:4px;top:664px;width:164px;transform:rotate(6deg);background:${YELLOW};padding:14px 10px;box-sizing:border-box;line-height:20px;font-weight:650;clip-path:polygon(2% 0,60% 3%,100% 1%,98% 50%,100% 98%,45% 96%,0 99%)`, w.week(142)) + art("tape", 424, 650, 76, -10)
    + art("zebra", -20, 850, 590, -3)
    + places(skills.length, [[6, 776, -11], [186, 812, -3], [372, 790, 8]]).map(([l, t, rot], i) => priceTag(skills[i], { l, t, rot, paper: skills[i] === middle ? YELLOW : WHITE, ring: skills[i] === middle ? INK : RED, ink: INK, string: INK, gap: ouch && skills[i] === middle ? 19 : 10 })).join("")
    + drawing((ouch ? `<g transform="translate(${212 - 212 * stretch} 0) scale(${stretch} 1)">${line("M282 846 C246 838 210 850 212 870 C216 894 284 892 288 868 C290 850 262 842 238 846", RED, 5)}</g>${line("M296 850 C316 842 326 828 326 810 M316 819 L326 808 L336 819", RED, 5)}` : "") + line("M20 598 L48 560 L40 602 L78 556 L66 604 L106 562 L98 600 L128 572", WHITE, 7))
    + (ouch ? box(`left:300px;top:764px;transform:rotate(-8deg);${HAND}font-size:40px;line-height:1;color:${RED};background:${WHITE};padding:3px 10px 0;white-space:nowrap;clip-path:polygon(0 6%,100% 0,97% 100%,2% 95%)`, esc(tr("ouch"))) : "")
    + box(`left:12px;bottom:12px;background:${RED};color:#fff;padding:5px 11px 6px;font-size:23px;line-height:26px;font-weight:900;font-stretch:118%;letter-spacing:-.8px;transform:rotate(-4deg);white-space:nowrap`, `firsthand${w.by}`)
    + box(`right:10px;bottom:14px;background:${WHITE};padding:6px 14px 3px;${HAND}font-size:32px;line-height:28px;transform:rotate(4deg);white-space:nowrap;clip-path:polygon(0 5%,98% 0,100% 92%,3% 100%)`, w.cooler);
}

const CARDS = { soft: softCard, original: originalCard, messy: messyCard };

/**
 * The weekly card as markup, 540 × 960.
 * data: { look, range, temp (temperature() result or null), mood, minutesText,
 *         equivalent, busiest, usage: {chats, turns}, skills: [{name, chats, kept}], other }
 */
export function summaryCardMarkup(data) {
  const look = CARDS[data.look] ? data.look : lookFor(data.temp);
  const deg = degrees(data.temp);
  const label = tr("Your Firsthand week: {temp}, {time} with AI", { temp: deg == null ? tr("warming up") : `${deg}°`, time: data.minutesText });
  const korean = locale() === "ko-KR" ? ` lang="ko"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" class="fh-card" viewBox="0 0 540 960" width="540" height="960" role="img" aria-label="${esc(label)}"><style>/*fonts*/</style><foreignObject width="540" height="960"><div xmlns="http://www.w3.org/1999/xhtml"${korean} style="position:relative;width:540px;height:960px;overflow:hidden;word-break:keep-all;background:${look === "soft" ? "#f6ece9" : "#e7e7e3"} url(${ART}paper.webp) 0 0/360px 360px;color:${look === "soft" ? PLUM : INK};font-family:${SANS}">${CARDS[look](words(data))}</div></foreignObject></svg>`;
}

// ---- The popup's picture ---------------------------------------------------------------
/** The art beside today's temperature in the popup. Only our own markup, no user text. */
export function popupArt(temp, look) {
  const frog = frogArt(degrees(temp), look);
  if (look === "soft") return art("plate", -46, -14, 252) + art("flower1", -22, 150, 74, 0, SHADOW) + art("flower3", 36, 176, 50, 20, SHADOW) + art(frog, -8, 34, 206, 0, SHADOW);
  if (look === "original") return art("burst", -28, -22, 262) + art(frog, -4, 30, 212, 0, SHADOW);
  return art("torn-yellow", 186, -66, 240, 4, SHADOW) + art("burst", -24, -10, 248, 9, "filter:grayscale(1) brightness(.25);") + art("burst", -30, -16, 248, 9) + art(frog, -10, 26, 224, -5, SHADOW);
}

/** The frog at ease on its plate, 210 × 210: for the welcome card and the tour. */
export function calmFrog() {
  return `<div style="position:relative;width:210px;height:210px">${art("plate", 0, 0, 210)}${art("frog-soft-calm", 14, 40, 182, 0, SHADOW)}${art("flower1", -10, 148, 62, 0, SHADOW)}${art("flower3", 38, 168, 42, 20, SHADOW)}</div>`;
}

/** One day's candle on the weekly page: taller means hotter. No reading: a stub, not lit. */
export function dayCandle(deg) {
  const lit = deg != null;
  return `${lit ? `<div style="position:relative;width:26px;height:44px">${flame(-9, -15, RED, WHITE, WHITE).replace("overflow:visible", "overflow:visible;transform:scale(.6)")}</div>` : ""}<div style="width:34px;height:${lit ? Math.round(14 + deg * 1.6) : 12}px;background:url(${ART}wax.webp) center top/38px auto ${WHITE}"></div><div style="width:54px;height:7px;background:${INK};border-radius:1px 1px 8px 8px"></div>`;
}

// ---- Saving it as a picture ----------------------------------------------------------------
async function dataUrl(path, type) {
  const bytes = new Uint8Array(await (await fetch(chrome.runtime.getURL(path))).arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

/** The card with every image and font it uses packed inside. */
export async function packCard(markup) {
  const names = [...new Set([...markup.matchAll(/\.\.\/shared\/look\/([a-z0-9-]+)\.webp/g)].map((m) => m[1]))];
  const images = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await dataUrl(`shared/look/${n}.webp`, "image/webp")])));
  const face = async (family, file, css = "") => `@font-face{font-family:${family};${css}src:url(${await dataUrl(`shared/fonts/${file}.woff2`, "font/woff2")}) format("woff2")}`;
  const fonts = [face("Archivo", "archivo", "font-weight:100 900;font-stretch:62% 125%;"), face("'Nanum Pen Script'", "nanum-pen")];
  if (markup.includes("Gloock")) fonts.push(face("Gloock", "gloock"));
  if (HANGUL.test(markup)) fonts.push(face("Gaegu", "gaegu-ko-700")); // larger, so only when there's Korean to write
  const css = (await Promise.all(fonts)).join("");
  return markup.replace("/*fonts*/", () => css).replace(/\.\.\/shared\/look\/([a-z0-9-]+)\.webp/g, (_, n) => images[n]);
}

/** Card markup as a PNG, 1080 × 1920. */
export async function cardPng(markup) {
  const img = new Image();
  // A data: address, not a blob: one. Chrome won't let a page save a picture
  // that has HTML in it when it came from a blob.
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await packCard(markup))}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  // The fonts inside a picture finish loading a little after it says it's
  // ready, and until then their text is invisible. So draw it again until
  // nothing changes any more.
  let before = null;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 150));
    pen.clearRect(0, 0, 1080, 1920);
    pen.drawImage(img, 0, 0, 1080, 1920);
    const now = new Uint32Array(pen.getImageData(0, 0, 1080, 1920).data.buffer);
    if (i > 1 && before && now.every((v, k) => v === before[k])) break;
    before = now;
  }
  return new Promise((r) => canvas.toBlob(r, "image/png"));
}

/** Save card markup as a PNG. */
export async function downloadCardPng(markup, filename = "firsthand-week.png") {
  const png = await cardPng(markup);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(png);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
