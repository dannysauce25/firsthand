// classify.js — tags each chat as augment, delegate, reflex, offload or defer.
//
// Pure logic: no Chrome APIs, no network. That's why it can be unit tested
// with `node --test` (see tests/).
//
// v0.1 uses simple, readable rules. They will be wrong sometimes, which is
// why your own morning check-in answer always wins over the rules.

/**
 * The five tags. `outcome` says how a tag feeds the water temperature
 * (see temperature.js): "kept" = you did the thinking, "handover" = handed
 * over without a first try, "none" = an endorsed chore, not counted at all.
 */
// `label` is the research name (fine print); `plain` is what people see.
export const PLAIN = {
  kept: { label: "I did it", color: "#9dbb84", example: "\"Why is my proof wrong?\" You did the thinking; AI helped." },
  handover: { label: "Outsourced", color: "#e8603c", example: "\"Write my essay intro.\" A skill you want to keep, handed over without a try." },
  none: { label: "Chore", color: "#9cc5d6", example: "\"Format my references.\" Fine to hand off. Doesn't change your water." },
};

export const TAGS = {
  augment:  { label: "Augment",  outcome: "kept",     color: "#9dbb84", meaning: "You used AI to think better, not to skip the thinking." },
  delegate: { label: "Delegate", outcome: "none",     color: "#9cc5d6", meaning: "A chore you don't need to get good at." },
  reflex:   { label: "Reflex",   outcome: "handover", color: "#e9b949", meaning: "Asked out of habit; you could have done it in your head." },
  offload:  { label: "Offload",  outcome: "handover", color: "#e8603c", meaning: "A skill on your keep-list, handed over without a first try." },
  defer:    { label: "Defer",    outcome: "handover", color: "#c97a9a", meaning: "You let AI make a judgment call that was yours." },
};

export const OUTCOME_LABELS = { kept: "Kept", handover: "Handed over", none: "Not counted" };

/** Skills people can pick for their keep-list, with starter keywords. */
export const SKILL_PRESETS = [
  { name: "Essay writing", keywords: ["essay", "paragraph", "thesis", "argument", "introduction", "intro", "conclusion", "draft", "paraphrase", "reword"] },
  { name: "Coding", keywords: ["code", "function", "bug", "error", "python", "java", "javascript", "debug", "compile", "stack trace", "class", "method", "loop"] },
  { name: "Math", keywords: ["proof", "prove", "lemma", "theorem", "integral", "derivative", "equation", "matrix", "probability", "calculate"] },
  { name: "Reading", keywords: ["summarize", "summary", "article", "paper", "chapter", "reading", "tl;dr", "tldr"] },
  { name: "Writing messages", keywords: ["email", "reply", "message", "text to", "dm"] },
  { name: "Language learning", keywords: ["translate", "grammar", "korean", "french", "spanish", "japanese", "vocabulary"] },
];

/** Things people are usually happy to outsource, for the "fine to outsource" list. */
export const CHORE_PRESETS = [
  { name: "Emails", keywords: ["email", "reply to", "cover letter"] },
  { name: "Formatting", keywords: ["format", "table", "markdown", "latex", "convert"] },
  { name: "Citations", keywords: ["cite", "citation", "bibliography", "references", "apa", "mla"] },
  { name: "Translating", keywords: ["translate", "translation"] },
  { name: "Scheduling and admin", keywords: ["schedule", "calendar", "agenda", "itinerary", "form"] },
  { name: "Recipes and errands", keywords: ["recipe", "grocery", "shopping list", "packing list"] },
];

/** Labels you can set on any chat in the weekly report. */
export const OVERRIDES = ["augment", "offload", "delegate"];

// ---- Word lists the rules use ---------------------------------------------
// "Do it for me" wording.
const DO_IT = /\b(write|solve|do|fix|finish|complete|generate|make|create|draft|rewrite|answer|give me|code up|implement)\b/i;
// "Help me understand" wording.
const ASK_TO_LEARN = /\b(explain|why|how does|how do|what is|what's|check my|review my|feedback|is this (right|correct)|hint|understand|teach|where did i go wrong)\b/i;
// Chores that are usually fine to hand over.
const CHORE = /\b(email|format|translate|summari[sz]e|convert|schedule|cover letter|outline|rename|regex|table|cite|citation|bibliography|list of)\b/i;
// Judgment calls (only used when the defer tag is turned on).
const JUDGMENT = /\b(should i|what should i|help me decide|which (one )?should|is it okay (to|if)|am i wrong|do you think i)\b/i;

const QUICK_THINK_MS = 30 * 1000;
const BIG_PASTE = 300;


/**
 * Word matching shared by the classifier and the "Try first?" note (the same
 * code is copied into src/nudge.js; a test checks they agree). Whole words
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

/** Does the text mention one of the keep-list skills? Returns the best match. */
export function matchSkill(text, keepList) {
  const words = tokens(text);
  let best = null;
  let bestHits = 0;
  for (const skill of keepList || []) {
    const hits = (skill.keywords || []).filter((kw) => hasKeyword(words, kw)).length;
    if (hits > bestHits) { best = skill.name; bestHits = hits; }
  }
  return best;
}

/** Turn your three check-in answers into a tag. */
export function tagFromSelfLabel(self) {
  if (OVERRIDES.includes(self.override)) return self.override; // set directly in the weekly report
  if (self.skill) return self.triedFirst ? "augment" : "offload";
  return self.glad === "yes" ? "delegate" : "reflex";
}

// ---- Handover probability ---------------------------------------------------
// The temperature needs a real probability that a chat was handed over, not a
// tag with a confidence. A small logistic model in log-odds does that:
//   logit P(handover) = bias + sum(weight × signal)
// Each starting weight is the log of a guessed likelihood ratio (e.g. a "do it
// for me" ask makes a handover 3× likelier). Your check-in answers then nudge
// the weights (fitWeights), pulled back toward these guesses so a handful of
// answers can't swing them wildly. All values are first guesses.
export const PRIOR_WEIGHTS = {
  bias: 0,
  doIt: Math.log(3),       // "write / solve / fix ..." wording
  learn: Math.log(0.3),    // "explain / why / check my ..." wording
  bigPaste: Math.log(2),   // first paste of 300+ characters
  quick: Math.log(1.5),    // under 30 s on the page before the first send (weak)
  copyOut: Math.log(2.5),  // per 500 characters copied out of the chat (max 2)
  longChat: Math.log(0.7), // per 5 messages sent (max 2): back-and-forth = engaged
  oneOff: Math.log(2),     // short one-off question
  judgment: Math.log(3),   // "should I ..." wording (only when defer is on)
};

// How likely a chat outside the keep-list is an endorsed chore (guesses).
const CHORE_PROB = 0.6;
const OTHER_CHORE_PROB = 0.15;

/** The signals the handover model reads from a saved chat. */
export function features(chat, settings = {}) {
  const opening = (chat.firstMsg || chat.title || "").slice(0, 160);
  const doIt = DO_IT.test(opening);
  return {
    bias: 1,
    doIt: doIt ? 1 : 0,
    learn: ASK_TO_LEARN.test(opening) && !doIt ? 1 : 0,
    bigPaste: (chat.firstPasteChars || 0) >= BIG_PASTE ? 1 : 0,
    quick: chat.thinkMs != null && chat.thinkMs < QUICK_THINK_MS ? 1 : 0,
    copyOut: Math.min((chat.copyChars || 0) / 500, 2),
    longChat: Math.min(Math.max((chat.msgCount || 1) - 1, 0) / 5, 2),
    oneOff: (chat.firstMsgLen || opening.length) < 80 && (chat.msgCount || 1) <= 2 ? 1 : 0,
    judgment: settings.deferEnabled && JUDGMENT.test(opening) ? 1 : 0,
  };
}

function logistic(z) {
  return 1 / (1 + Math.exp(-z));
}

/** P(handed over | signals), ignoring whether it was a chore. */
export function handoverProb(x, weights = PRIOR_WEIGHTS) {
  let z = 0;
  for (const k of Object.keys(PRIOR_WEIGHTS)) z += (weights[k] ?? PRIOR_WEIGHTS[k]) * (x[k] || 0);
  return logistic(z);
}

/**
 * Tune the weights to your check-in answers. Only keep-list answers are used:
 * "tried first: no" = handed over (1), "yes" = kept (0). Penalized logistic
 * regression by gradient descent, pulled toward PRIOR_WEIGHTS with strength
 * `lambda`. Pure and deterministic, so nothing extra needs to be stored.
 */
export function fitWeights(chats, settings = {}, { lambda = 1, steps = 200, rate = 0.05 } = {}) {
  const examples = chats
    .filter((c) => c.self && c.self.skill && c.self.triedFirst != null)
    .map((c) => ({ x: features(c, settings), y: c.self.triedFirst ? 0 : 1 }));
  const w = { ...PRIOR_WEIGHTS };
  if (examples.length === 0) return w;
  const keys = Object.keys(PRIOR_WEIGHTS);
  for (let s = 0; s < steps; s++) {
    const grad = Object.fromEntries(keys.map((k) => [k, lambda * (w[k] - PRIOR_WEIGHTS[k])]));
    for (const { x, y } of examples) {
      const err = handoverProb(x, w) - y;
      for (const k of keys) grad[k] += err * (x[k] || 0);
    }
    for (const k of keys) w[k] -= rate * grad[k];
  }
  return w;
}

/** P(handed over) and P(kept) for a chat; the rest is P(chore). */
function outcomeProbs(tag, skill, chat, settings, weights, chore = false) {
  if (chore) return { handover: 0, kept: 0 }; // on your "fine to outsource" list: never counts
  const choreProb = skill ? 0 : tag === "delegate" ? CHORE_PROB : OTHER_CHORE_PROB;
  const h = handoverProb(features(chat, settings), weights);
  return { handover: (1 - choreProb) * h, kept: (1 - choreProb) * (1 - h) };
}

function selfOutcome(tag) {
  const outcome = TAGS[tag].outcome;
  return { handover: outcome === "handover" ? 1 : 0, kept: outcome === "kept" ? 1 : 0 };
}

/**
 * Classify one chat.
 * @param {object} chat      a saved chat (see background.js for its fields)
 * @param {object} settings  { keepList: [{name, keywords}], deferEnabled }
 * @param {object} weights   handover-model weights (default: the starting guesses)
 * @returns {{tag, confidence, why, skill, source: "you"|"rules", handover, kept}}
 *   `tag` and `why` are for display; `handover` and `kept` are probabilities
 *   that feed the temperature.
 */
export function classify(chat, settings, weights = PRIOR_WEIGHTS) {
  const r = classifyTag(chat, settings);
  const probs = r.source === "you" ? selfOutcome(r.tag) : outcomeProbs(r.tag, r.skill, chat, settings, weights, r.chore);
  return { ...r, ...probs };
}

/** The display tag: your answer if you gave one, otherwise the keyword rules. */
function classifyTag(chat, settings) {
  // 1. Your own answer always wins.
  const text = `${chat.title || ""} ${chat.firstMsg || ""}`;
  if (chat.self) {
    const tag = tagFromSelfLabel(chat.self);
    const skill = chat.self.override ? matchSkill(text, settings.keepList) : chat.self.skill || null;
    return { tag, confidence: 1, why: chat.self.override ? "You set this label." : "Your check-in answer.", skill, source: "you" };
  }

  const opening = (chat.firstMsg || chat.title || "").slice(0, 160);
  const skill = matchSkill(text, settings.keepList);
  const doIt = DO_IT.test(opening);
  const learn = ASK_TO_LEARN.test(opening);
  const bigPaste = (chat.firstPasteChars || 0) >= BIG_PASTE;
  const quick = chat.thinkMs != null && chat.thinkMs < QUICK_THINK_MS;
  const rules = (tag, confidence, why) => ({ tag, confidence, why, skill, source: "rules" });

  // 2. Judgment calls, if you turned the defer tag on.
  if (settings.deferEnabled && JUDGMENT.test(opening)) {
    return rules("defer", 0.5, "Reads like asking AI to make a decision for you.");
  }

  // 3. Chats that touch a skill on your keep-list.
  if (skill) {
    if (learn && !doIt) return rules("augment", 0.6, `Asks to understand something in ${skill}.`);
    const signals = [doIt && "a \"do it for me\" ask", bigPaste && "a big paste", quick && "under 30 seconds before asking"].filter(Boolean);
    if (signals.length >= 2) return rules("offload", 0.75, `${skill}, with ${signals.join(" and ")}.`);
    if (doIt) return rules("offload", 0.55, `${skill}, with a "do it for me" ask.`);
    return rules("augment", 0.45, `${skill}, but no sign you skipped your own attempt.`);
  }

  // 4. On your "fine to outsource" list: always a chore, never counted.
  const choreSkill = matchSkill(text, settings.choreList);
  if (choreSkill) return { ...rules("delegate", 0.9, `On your "fine to outsource" list: ${choreSkill}.`), chore: true };

  // 5. Everything else.
  if (CHORE.test(opening) || doIt) return rules("delegate", 0.6, "A task-type request outside your keep-list.");
  if ((chat.firstMsgLen || opening.length) < 80 && (chat.msgCount || 1) <= 2) {
    return rules("reflex", 0.55, "A quick one-off question.");
  }
  if (learn) return rules("augment", 0.5, "A question to learn something.");
  return rules("reflex", 0.4, "Nothing specific matched.");
}
