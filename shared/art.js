// art.js — Firsthand's hand-drawn look: ink lines that wobble, watercolour
// washes, and the frog in its pot. Everything is drawn here as SVG, on your
// computer, so the same picture appears in the pages and in the saved image.
//
// installFilters() adds the "wobble" and "wash" filters to a page; the pages'
// cards and buttons use them through CSS (see ui.css).
import { t as tr, locale } from "../src/i18n.js";

// Hangul and Korean punctuation: the range the Korean Gaegu file covers.
const KO_RANGE = "U+AC00-D7A3,U+3131-318E,U+3000-303F,U+FF01-FF5E";

const NS = "http://www.w3.org/2000/svg";

/** The SVG filters, as markup. Prefixed fh- so they can't clash. */
export const FILTER_DEFS = `
<filter id="fh-ink" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G"/>
</filter>
<filter id="fh-wash" x="-15%" y="-15%" width="130%" height="130%">
  <feTurbulence type="fractalNoise" baseFrequency="0.016" numOctaves="3" seed="8" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="18" xChannelSelector="R" yChannelSelector="G" result="d"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="2" result="grain"/>
  <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.45 1.15" result="ga"/>
  <feComposite in="d" in2="ga" operator="in" result="g"/>
  <feGaussianBlur in="g" stdDeviation="0.5"/>
</filter>
<filter id="fh-rough" x="-3%" y="-3%" width="106%" height="106%">
  <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="5" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="3.5" xChannelSelector="R" yChannelSelector="G"/>
</filter>`;

/** Put the filters into the page once, so CSS can say filter:url(#fh-rough). */
export function installFilters(doc = document) {
  if (doc.getElementById("fh-filters")) return;
  const holder = doc.createElementNS(NS, "svg");
  holder.setAttribute("id", "fh-filters");
  holder.setAttribute("aria-hidden", "true");
  holder.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
  holder.innerHTML = `<defs>${FILTER_DEFS}</defs>`; // our own constant markup, no user text
  doc.body.prepend(holder);
}

// ---- Colours -----------------------------------------------------------------
// Lines and paper follow the page's theme (ui.css); a saved image has no page,
// so cardColorCss() writes the current colours into it.
export const INK = "#2b2118";              // on the frog, water and flames: same in the dark
const LINE = "var(--ink,#2b2118)";         // on the paper: turns to chalk in the dark
const PAPER = "var(--paper,#eef5e8)";
const COOL = [140, 195, 189];   // teal
const MID = [233, 185, 73];     // mustard
const HOT = [232, 96, 60];      // tomato

function mix(a, b, t) {
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
}

/** Water colour for a temperature, cool teal through mustard to tomato. */
export function waterColor(temp) {
  if (temp == null) return mix(COOL, COOL, 0);
  const t = Math.max(0, Math.min(100, temp)) / 100;
  return t < 0.5 ? mix(COOL, MID, t * 2) : mix(MID, HOT, (t - 0.5) * 2);
}

/** Escape text for SVG markup (titles and skill names are user text). */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---- The frog in the pot -------------------------------------------------------
/**
 * Markup for the frog in its pot, drawn in a 300 × 260 box. `temp` (0–100 or
 * null) sets the water colour, the flames, steam, bubbles and the frog's face.
 */
/**
 * Which face the frog makes. Five stages as the water heats up:
 * cool (content) → warm (fine) → hot (worried) → boiling (panicking) → cooked.
 * Cooked is a cartoon joke, never gory: pink frog, X eyes, parsley, a bay leaf.
 */
export function frogStage(temp) {
  const t = temp == null ? 15 : temp;
  return t < 25 ? "cool" : t < 50 ? "warm" : t < 75 ? "hot" : t < 90 ? "boiling" : "cooked";
}

export function frogPotMarkup(temp) {
  const t = temp == null ? 15 : temp;
  const stage = frogStage(temp);
  const water = waterColor(temp);
  const flames = Math.round(t / 20); // 0–5
  const flameXs = [150, 118, 182, 88, 212].slice(0, flames).sort((a, b) => a - b);
  const skin = { cool: "#9dbb84", warm: "#a3bb80", hot: "#b3b874", boiling: "#c2b06a", cooked: "#e8907e" }[stage];
  const worried = stage === "hot" || stage === "boiling";
  const mouth = {
    cool: `<path d="M131 90 Q150 100 169 90" fill="none"/>`,
    warm: `<path d="M132 92 Q150 96 168 92" fill="none"/>`,
    hot: `<path d="M133 93 Q141 89 150 93 Q159 97 167 93" fill="none"/>`,
    boiling: `<ellipse cx="150" cy="93" rx="7" ry="6" fill="${INK}"/>`,
    cooked: `<path d="M134 91 q8 4 16 0 q8 -4 16 0" fill="none"/><path d="M152 92 q2 9 8 9 q5 -1 3 -8" fill="#e0607a" stroke-width="1.4"/>`,
  }[stage];
  const eyes = stage === "cooked"
    ? [132, 168].map((x) => `<path d="M${x - 4} 59 l8 8 M${x + 4} 59 l-8 8" stroke-width="1.8"/>`).join("")
    : stage === "boiling"
      ? `<circle cx="132" cy="63" r="1.8" fill="${INK}" stroke="none"/><circle cx="168" cy="63" r="1.8" fill="${INK}" stroke="none"/>`
      : `<circle cx="${worried ? 134 : 130}" cy="64" r="3" fill="${INK}" stroke="none"/><circle cx="${worried ? 170 : 166}" cy="64" r="3" fill="${INK}" stroke="none"/>`;
  const steamCount = stage === "cool" || stage === "warm" ? (t >= 45 ? 2 : 0) : stage === "hot" ? 2 : 3;
  const steam = [92, 128, 164, 200].slice(0, steamCount + (stage === "cooked" ? 1 : 0)).map((x, i) => `<path d="M${x + i * 6} 58 q-9 -10 0 -20 q9 -10 0 -20" />`).join("");
  const bubbles = t >= 60 ? `<circle cx="96" cy="99" r="3.5"/><circle cx="206" cy="97" r="2.6"/><circle cx="214" cy="103" r="2"/><circle cx="90" cy="105" r="2"/>` : "";
  const sweat = stage === "hot" || stage === "boiling" ? `<path d="M118 70 q-4 7 0 10 q4 -3 0 -10z" fill="#9cc5c0"/><path d="M184 72 q-3 6 0 8 q3 -2 0 -8z" fill="#9cc5c0"/>${stage === "boiling" ? `<path d="M110 84 q-3 6 0 8 q3 -2 0 -8z" fill="#9cc5c0"/><path d="M192 86 q-3 5 0 7 q3 -2 0 -7z" fill="#9cc5c0"/>` : ""}` : "";
  const brows = worried ? `<path d="M121 52 q8 -6 17 -2"/><path d="M162 50 q9 -4 17 2"/>` : "";
  // Cooked: a sprig of parsley on its head and a bay leaf floating by.
  const garnish = stage === "cooked" ? `
  <g filter="url(#fh-ink)" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round">
    <path d="M150 67 q2 -12 -2 -22" fill="none"/>
    <path d="M148 47 q-12 -6 -14 -15 q10 0 14 8z" fill="#6f9a52"/><path d="M149 46 q8 -12 17 -11 q-2 10 -15 13z" fill="#7fae5e"/><path d="M149 55 q-11 0 -16 6 q9 4 16 -2z" fill="#6f9a52"/>
  </g>` : "";
  const bayLeaf = stage === "cooked" ? `<g filter="url(#fh-ink)" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"><path d="M196 108 q14 -10 30 -4 q-12 10 -30 4z" fill="#8a9a4e"/><path d="M198 108 q12 -3 26 -4" fill="none" stroke-width="1"/></g>` : "";
  const cheeks = stage === "cooked" ? `<ellipse cx="122" cy="88" rx="6" ry="3.5" fill="#d9546a" opacity=".45"/><ellipse cx="178" cy="88" rx="6" ry="3.5" fill="#d9546a" opacity=".45"/>` : "";

  return `
<g class="frog-pot">
  <!-- soft wash behind everything -->
  <ellipse cx="150" cy="150" rx="140" ry="105" fill="${water}" opacity=".28" filter="url(#fh-wash)"/>
  <!-- burner and flames -->
  <g filter="url(#fh-ink)" stroke="${LINE}" stroke-width="1.6" fill="none" stroke-linecap="round">
    <path d="M50 240 q100 22 200 0" /><path d="M64 249 q86 15 172 0" opacity=".6"/>
  </g>
  <!-- back of the pot's rim, behind the frog -->
  <path d="M46 103 A104 17 0 0 1 254 103" filter="url(#fh-ink)" stroke="${LINE}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
  <!-- frog head, sitting in the water (higher when panicking, so you see its face) -->
  <g transform="translate(0 ${stage === "boiling" ? -18 : -12})">
  <g filter="url(#fh-ink)" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M108 104 Q110 70 150 66 Q190 70 192 104 Z" fill="${skin}"/>
    <circle cx="132" cy="64" r="12" fill="${skin}"/><circle cx="168" cy="64" r="12" fill="${skin}"/>
    <circle cx="132" cy="63" r="${stage === "boiling" ? 7.5 : 6.5}" fill="#fffaf0" stroke-width="1.4"/><circle cx="168" cy="63" r="${stage === "boiling" ? 7.5 : 6.5}" fill="#fffaf0" stroke-width="1.4"/>
    ${eyes}
    ${cheeks}
    ${mouth}
    <g fill="none">${brows}</g>
    <circle cx="124" cy="82" r="1.3" fill="${INK}" stroke="none"/><circle cx="176" cy="82" r="1.3" fill="${INK}" stroke="none"/>
  </g>
  ${sweat}
  ${garnish}
  </g>
  <!-- water surface -->
  <ellipse cx="150" cy="104" rx="100" ry="15" fill="${water}" opacity=".9" filter="url(#fh-wash)"/>
  <g filter="url(#fh-ink)" stroke="${INK}" stroke-width="1.4" fill="none" stroke-linecap="round">
    <path d="M112 104 q10 5 22 0"/><path d="M160 105 q12 5 26 -1"/><path d="M76 108 q8 3 16 0" opacity=".7"/><path d="M200 109 q10 3 18 -1" opacity=".7"/>
    ${bubbles}
  </g>
  ${bayLeaf}
  <!-- the pot -->
  <path d="M46 104 Q50 176 66 214 Q150 232 234 214 Q250 176 254 104 Q150 126 46 104Z" fill="#8d7d6f" opacity=".62" filter="url(#fh-wash)"/>
  <g filter="url(#fh-ink)" stroke="${LINE}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M46 104 Q50 176 66 214 Q150 232 234 214 Q250 176 254 104"/>
    <path d="M46 103 A104 17 0 0 0 254 103"/>
    <path d="M47 116 q-26 -2 -28 12 q2 12 30 8"/><path d="M253 116 q26 -2 28 12 q-2 12 -30 8"/>
    <path d="M70 140 q2 30 10 56" stroke-width="1.2" opacity=".55"/><path d="M84 150 q2 22 6 40" stroke-width="1" opacity=".4"/>
    <path d="M226 142 q-2 28 -9 52" stroke-width="1.2" opacity=".55"/>
  </g>
  ${flameXs.map((x) => `<g filter="url(#fh-ink)"><path d="M${x} 244 q-10 -12 -2 -24 q3 8 7 6 q-1 -10 6 -16 q4 14 4 22 q0 10 -15 12z" fill="#f2a65a" fill-opacity=".85" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/></g>`).join("")}
  <g filter="url(#fh-ink)" stroke="${LINE}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7">${steam}</g>
</g>`;
}

/** An <svg> element with the frog in its pot, for the popup and pages. */
export function frogPot(temp, { title = tr("A frog in a pot of water") } = {}) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 300 260");
  svg.setAttribute("role", "img");
  svg.innerHTML = `<title>${esc(title)}</title>${frogPotMarkup(temp)}`;
  return svg;
}

// ---- The weekly summary card (Wrapped-style) -----------------------------------
/**
 * Width of `text` at `size` px, estimated on the wide side (serif Latin about
 * 0.6 em a letter, Korean a full em), so text cut to fit never spills over.
 */
export function textWidth(text, size) {
  let em = 0;
  for (const ch of String(text)) {
    if (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3\u3000-\u9fff]/.test(ch)) em += 1;
    else if (/[A-Z@%&MWmw]/.test(ch)) em += 0.8;
    else if (/[ .,:;'!|il1]/.test(ch)) em += 0.32;
    else em += 0.6;
  }
  return em * size;
}

/** `text`, cut with "…" so it fits in `width` px at `size` px. */
export function fitText(text, width, size) {
  const s = String(text);
  if (textWidth(s, size) <= width) return s;
  const chars = [...s];
  while (chars.length > 1 && textWidth(chars.join("") + "…", size) > width) chars.pop();
  return chars.join("").trimEnd() + "…";
}

/**
 * The weekly card as SVG markup, 360 × 640 (a phone-story shape).
 * data: { range, temp (temperature() result or null), mood, minutesText,
 *         equivalent, busiest, usage: {chats, turns}, skills: [{name, chats, kept}], other }
 * fontCss: optional extra CSS (fonts and colours), inlined so the saved image keeps them.
 */
export function summaryCardMarkup(data, fontCss = "") {
  const tempText = !data.temp ? "–" : data.temp.warmingUp ? (data.warmingText || tr("warming up")) : `${data.temp.temp}°`;
  // The temperature sits top right, in the space clear of the frog's head
  // (x 232 to 332): sized down, or split over two lines, to fit there.
  const TEMP_RIGHT = 332, TEMP_ROOM = 100;
  const handWidth = (s) => [...String(s)].reduce((w, ch) => w + (/[\uac00-\ud7a3\u3130-\u318f]/.test(ch) ? 0.85 : ch === "°" ? 0.4 : 0.52), 0);
  // Words stack downward from below the header (first baseline 86); the
  // number sits a little lower, beside the frog's head, never on it.
  const tempLines = handWidth(tempText) * 24 > TEMP_ROOM && tempText.includes(" ") ? tempText.split(/\s+/) : [tempText];
  const tempSize = Math.min(data.temp && !data.temp.warmingUp ? 54 : 28, ...tempLines.map((l) => Math.floor(TEMP_ROOM / handWidth(l))));
  const firstBaseline = tempSize > 40 ? 108 : 86;
  const tempSvg = tempLines.map((l, i) => `<text x="${TEMP_RIGHT}" y="${firstBaseline + i * Math.round(tempSize * 0.95)}" class="c-hand" text-anchor="end" style="font-size:${tempSize}px">${esc(l)}</text>`).join("");
    // Each skill name gets the room left of its "kept" count (right edge x=182),
  // measured on the generous side so a long name is cut, never overlapping.
  const skillRows = data.skills.slice(0, 3).map((s, i) => {
    const count = s.chats ? `${s.kept}/${s.chats}` : "–";
    const room = 182 - 28 - textWidth(count, 14) - 10;
    return `<text x="28" y="${383 + i * 22}">${esc(fitText(`${i + 1}  ${s.name}`, room, 14))}</text><text x="182" y="${383 + i * 22}" text-anchor="end" class="c-dim">${esc(count)}</text>`;
  });
  if (data.skills.length === 0) skillRows.push(`<text x="28" y="383" class="c-dim">${esc(tr("No keep-list yet"))}</text>`);
  skillRows.push(`<text x="28" y="${383 + Math.min(Math.max(data.skills.length, 1), 3) * 22}" class="c-dim">${esc(tr(data.other === 1 ? "+ {n} other chat" : "+ {n} other chats", { n: data.other }))}</text>`);
  const n = (v) => Number(v).toLocaleString(locale());
  // Gaegu is about 0.52 em wide per letter; shrink long words to fit a column.
  const fit = (text, width, max) => Math.min(max, Math.floor((max * width) / Math.max(1, textWidth(text, max))));
  return `<svg xmlns="${NS}" class="fh-card" viewBox="0 0 360 640" width="360" height="640" role="img" aria-label="${esc(tr("Your Firsthand week: {temp}, {time} with AI", { temp: tempText, time: data.minutesText }))}">
<defs>${FILTER_DEFS}<style>${fontCss}
 .fh-card text{font-family:Georgia,"Iowan Old Style",serif;font-size:14px;fill:${LINE}}
 .fh-card .c-hand{font-family:Gaegu,"Comic Sans MS",cursive;font-weight:700}
 .fh-card .c-label{font-size:12px;letter-spacing:.04em;fill:var(--card-label,#6b5b4d)}
 .fh-card .c-dim{fill:var(--card-dim,#7a6a5e)}
</style></defs>
<rect width="360" height="640" fill="${PAPER}"/>
<path d="M14 18 Q180 10 346 16 Q352 320 345 624 Q180 632 15 625 Q8 320 14 18Z" fill="none" stroke="${LINE}" stroke-width="2" filter="url(#fh-ink)"/>
<text x="28" y="50" class="c-label">${esc(tr("THIS WEEK'S WATER"))}</text>
<text x="332" y="50" class="c-label" text-anchor="end">${esc(data.range)}</text>
<g transform="translate(30 64)">${frogPotMarkup(data.temp && !data.temp.warmingUp ? data.temp.temp : null)}</g>
${tempSvg}
<path d="M28 344 Q180 338 332 343" stroke="${LINE}" stroke-width="1.2" fill="none" opacity=".5" filter="url(#fh-ink)"/>
<text x="28" y="362" class="c-label">${esc(tr("TOP SKILLS"))}</text>
<text x="182" y="362" class="c-label" text-anchor="end">${esc(tr("KEPT"))}</text>
${skillRows.join("\n")}
<text x="196" y="362" class="c-label">${esc(tr("YOUR WEEK"))}</text>
<text x="196" y="383">${esc(tr(data.usage.chats === 1 ? "{n} chat" : "{n} chats", { n: n(data.usage.chats) }))}</text>
<text x="196" y="405">${esc(tr(data.usage.turns === 1 ? "{n} back-and-forth" : "{n} back-and-forths", { n: n(data.usage.turns) }))}</text>
<text x="196" y="427">${esc(data.busiest ? tr("busiest on {day}", { day: data.busiest }) : tr("no chats yet"))}</text>
<text x="28" y="488" class="c-label">${esc(tr("TIME WITH AI"))}</text>
<text x="28" y="524" class="c-hand" style="font-size:${fit(data.minutesText, 160, 36)}px">${esc(data.minutesText)}</text>
<text x="196" y="488" class="c-label">${esc(tr("WATER"))}</text>
<text x="196" y="524" class="c-hand" style="font-size:${fit(data.mood, 140, 36)}px">${esc(data.mood)}</text>
<text x="28" y="560" class="c-dim" font-style="italic">${esc(tr("That's {what}.", { what: data.equivalent }))}</text>
<path d="M28 584 Q180 579 332 583" stroke="${LINE}" stroke-width="1.2" fill="none" opacity=".5" filter="url(#fh-ink)"/>
<text x="28" y="610" class="c-hand" style="font-size:24px">firsthand<tspan class="c-dim" style="font-size:16px;font-weight:400">, ${esc(tr("by daniel"))}</tspan></text>
<text x="332" y="608" class="c-label" text-anchor="end">${esc(tr("cooler is better"))}</text>
</svg>`;
}

/** The page's current colours as CSS, so a saved image matches the card on screen. */
export function cardColorCss() {
  const page = getComputedStyle(document.documentElement);
  return `:root{${["--ink", "--paper", "--card-label", "--card-dim"].map((v) => `${v}:${page.getPropertyValue(v).trim()}`).join(";")}}`;
}

/** Fonts as @font-face rules with the files inlined, for the saved image. */
export async function inlineFontCss() {
  const toData = async (path) => {
    const buf = await (await fetch(chrome.runtime.getURL(path))).arrayBuffer();
    let bin = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:font/woff2;base64,${btoa(bin)}`;
  };
  const latin = `@font-face{font-family:Gaegu;font-weight:700;src:url(${await toData("shared/fonts/gaegu-700.woff2")}) format("woff2")}`;
  // The Korean letters are a separate, larger file: only added when the card is in Korean.
  if (locale() !== "ko-KR") return latin;
  return `${latin}@font-face{font-family:Gaegu;font-weight:700;src:url(${await toData("shared/fonts/gaegu-ko-700.woff2")}) format("woff2");unicode-range:${KO_RANGE}}`;
}

/** Turn card markup into a PNG download, 3× size (1080 × 1920). */
export async function downloadCardPng(markup, filename = "firsthand-week.png") {
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    canvas.getContext("2d").drawImage(img, 0, 0, 1080, 1920);
    const png = await new Promise((r) => canvas.toBlob(r, "image/png"));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(png);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
