// classify.js — tags each chat as augment, delegate, reflex, offload or defer.
//
// Pure logic: no Chrome APIs, no network. That's why it can be unit tested
// with `node --test` (see tests/).
//
// v0.1 uses simple, readable rules. They will be wrong sometimes, which is
// why your own morning check-in answer always wins over the rules.

/** The five tags. `weight` feeds the water temperature (see temperature.js). */
export const TAGS = {
  augment:  { label: "Augment",  weight: 0.0, color: "#3b8f6e", meaning: "You used AI to think better, not to skip the thinking." },
  delegate: { label: "Delegate", weight: 0.2, color: "#7aa6c2", meaning: "A chore you don't need to get good at." },
  reflex:   { label: "Reflex",   weight: 0.5, color: "#e8b33a", meaning: "Asked out of habit; you could have done it in your head." },
  offload:  { label: "Offload",  weight: 1.0, color: "#ff6b2c", meaning: "A skill on your keep-list, handed over without a first try." },
  defer:    { label: "Defer",    weight: 1.0, color: "#c2366b", meaning: "You let AI make a judgment call that was yours." },
};

/** Skills people can pick for their keep-list, with starter keywords. */
export const SKILL_PRESETS = [
  { name: "Essay writing", keywords: ["essay", "paragraph", "thesis", "argument", "introduction", "intro", "conclusion", "draft", "paraphrase", "reword"] },
  { name: "Coding", keywords: ["code", "function", "bug", "error", "python", "java", "javascript", "debug", "compile", "stack trace", "class", "method", "loop"] },
  { name: "Math", keywords: ["proof", "prove", "lemma", "theorem", "integral", "derivative", "equation", "matrix", "probability", "calculate"] },
  { name: "Reading", keywords: ["summarize", "summary", "article", "paper", "chapter", "reading", "tl;dr", "tldr"] },
  { name: "Writing messages", keywords: ["email", "reply", "message", "text to", "dm"] },
  { name: "Language learning", keywords: ["translate", "grammar", "korean", "french", "spanish", "japanese", "vocabulary"] },
];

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

/** Does the text mention one of the keep-list skills? Returns the best match. */
export function matchSkill(text, keepList) {
  const hay = ` ${(text || "").toLowerCase()} `;
  let best = null;
  let bestHits = 0;
  for (const skill of keepList || []) {
    let hits = 0;
    for (const kw of skill.keywords || []) {
      const k = kw.trim().toLowerCase();
      if (!k) continue;
      // Match whole words (or whole phrases), not parts of words.
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(k)}([^a-z0-9]|$)`, "i");
      if (pattern.test(hay)) hits += 1;
    }
    if (hits > bestHits) { best = skill.name; bestHits = hits; }
  }
  return best;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Turn your three check-in answers into a tag. */
export function tagFromSelfLabel(self) {
  if (self.skill) return self.triedFirst ? "augment" : "offload";
  return self.glad === "yes" ? "delegate" : "reflex";
}

/**
 * Classify one chat.
 * @param {object} chat      a saved chat (see background.js for its fields)
 * @param {object} settings  { keepList: [{name, keywords}], deferEnabled }
 * @returns {{tag: string, confidence: number, why: string, skill: string|null, source: "you"|"rules"}}
 */
export function classify(chat, settings) {
  // 1. Your own answer always wins.
  if (chat.self) {
    const tag = tagFromSelfLabel(chat.self);
    return { tag, confidence: 1, why: "Your check-in answer.", skill: chat.self.skill || null, source: "you" };
  }

  const text = `${chat.title || ""} ${chat.firstMsg || ""}`;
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

  // 4. Everything else.
  if (CHORE.test(opening) || doIt) return rules("delegate", 0.6, "A task-type request outside your keep-list.");
  if ((chat.firstMsgLen || opening.length) < 80 && (chat.msgCount || 1) <= 2) {
    return rules("reflex", 0.55, "A quick one-off question.");
  }
  if (learn) return rules("augment", 0.5, "A question to learn something.");
  return rules("reflex", 0.4, "Nothing specific matched.");
}
