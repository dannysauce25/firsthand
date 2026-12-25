// Compares today's keyword rules with the text model on real messages.
//
//   node training/compare.mjs training/real/messages.jsonl
//
// One message per line: {"text": "...", "lang": "en", "label": "mine"}
// Add "chars" when "text" is only the start of a longer message.
// Labels: mine (I did it), outsourced, chore. Both sides run the extension's own
// classify(), with only the message text and empty lists, so neither sees more.
// The files in training/real are private and never committed or trained on.
import { readFileSync } from "node:fs";
import { classify, TAGS } from "../src/classify.js";

const LABEL = { kept: "mine", handover: "outsourced", none: "chore" };
const file = process.argv[2];
if (!file) { console.error("Usage: node training/compare.mjs <messages.jsonl>"); process.exit(1); }
const read = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const rows = read(file);
for (const r of rows) {
  if (!r.text || !["en", "ko"].includes(r.lang) || !Object.values(LABEL).includes(r.label)) throw new Error(`Bad line: ${JSON.stringify(r)}`);
}
// Published messages are stored cut to 300 characters, so compare the starts.
const start = (r) => r.text.slice(0, 300);
const trained = new Set(["examples.jsonl", "web-examples.jsonl"].flatMap((f) => read(new URL(f, import.meta.url))).map(start));
if (!process.argv.includes("--allow-training-examples") && rows.some((r) => trained.has(start(r)))) {
  throw new Error("Some of these messages were used for training, so the test wouldn't be fair.");
}

const label = ({ text, chars }, textModel) => LABEL[TAGS[classify({ firstMsg: text, firstMsgLen: chars || text.length, msgCount: 1 }, { keepList: [], choreList: [], textModel }).tag].outcome];
const misses = [];
const wins = [];
for (const lang of ["en", "ko"]) {
  const set = rows.filter((r) => r.lang === lang);
  if (!set.length) { console.log(`${lang}: no messages, so there's no result for this language`); wins.push(false); continue; }
  const own = set.filter((r) => r.label === "mine");
  const score = (on) => ({
    right: set.filter((r) => label(r, on) === r.label).length,
    worst: own.filter((r) => label(r, on) === "outsourced").length,
  });
  const keywords = score(false), model = score(true);
  console.log(`${lang}: keywords ${keywords.right}/${set.length} right, model ${model.right}/${set.length} right`);
  console.log(`    own work called Outsourced: keywords ${keywords.worst}/${own.length}, model ${model.worst}/${own.length}`);
  wins.push(model.right > keywords.right && model.worst <= keywords.worst);
  for (const r of set) if (label(r, true) !== r.label) misses.push(`  [${r.label} -> ${label(r, true)}] ${r.text.slice(0, 90)}`);
}
console.log(wins.every(Boolean) ? "\nThe model wins in both languages." : "\nThe model does not win in both languages. Keep the keywords.");
if (misses.length) console.log(`\nWhat the model got wrong:\n${misses.join("\n")}`);
