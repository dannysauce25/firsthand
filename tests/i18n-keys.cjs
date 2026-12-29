// Lists every English string Firsthand translates (used by tests/i18n.test.js).
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const files = (dir, ext) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => path.join(ROOT, dir, f));
const js = [...files("src", ".js"), ...files("shared", ".js"), ...files("popup", ".js"), ...files("options", ".js"), ...files("report", ".js")]
  .filter((f) => !/i18n(-ko)?\.js$|nudge\.js$|content\.js$|sites\.js$/.test(f));
const html = [...files("popup", ".html"), ...files("options", ".html"), ...files("report", ".html")];

/** innerHTML of every element carrying data-i18n, respecting nested tags of the same name. */
function i18nElements(src) {
  const found = [];
  for (const m of src.matchAll(/<(\w+)\b[^>]*\sdata-i18n(?=[\s>])[^>]*>/g)) {
    const tag = m[1];
    const start = m.index + m[0].length;
    const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
    re.lastIndex = start;
    let depth = 1, end = -1, x;
    while ((x = re.exec(src))) {
      depth += x[1] ? -1 : 1;
      if (depth === 0) { end = x.index; break; }
    }
    if (end < 0) throw new Error(`unclosed <${tag} data-i18n>`);
    found.push(src.slice(start, end));
  }
  return found;
}

function keys() {
  const out = new Set();
  const unq = (s) => JSON.parse(s);
  for (const f of js) {
    const src = fs.readFileSync(f, "utf8");
    // t("…") / tr("…"), including the two arms of t(cond ? "a" : "b")
    for (const m of src.matchAll(/\b(?:t|tr)\(\s*("(?:[^"\\]|\\.)*")/g)) out.add(unq(m[1]));
    for (const m of src.matchAll(/\b(?:t|tr)\([^()"]*\?\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")/g)) { out.add(unq(m[1])); out.add(unq(m[2])); }
  }
  // Strings translated where they're used rather than where they're written.
  const classify = fs.readFileSync(path.join(ROOT, "src/classify.js"), "utf8");
  for (const m of classify.matchAll(/(?:label|example|meaning): ("(?:[^"\\]|\\.)*")/g)) out.add(unq(m[1]));
  for (const m of classify.matchAll(/rules\("\w+", [\d.]+, ("(?:[^"\\]|\\.)*")\)/g)) out.add(unq(m[1]));
  for (const m of classify.matchAll(/found\([^"]*(?:"\w+"[^"]*)+, ("(?:[^"\\]|\\.)*")\)/g)) out.add(unq(m[1]));
  for (const m of classify.matchAll(/why: chat\.self\.override \? ("(?:[^"\\]|\\.)*") : ("(?:[^"\\]|\\.)*")/g)) { out.add(unq(m[1])); out.add(unq(m[2])); }
  for (const m of classify.matchAll(/(\w+) && ("(?:[^"\\]|\\.)*")/g)) if (/^(doIt|bigPaste|quick)$/.test(m[1])) out.add(unq(m[2]));
  out.add(" and ");
  const temp = fs.readFileSync(path.join(ROOT, "src/temperature.js"), "utf8");
  for (const m of temp.matchAll(/^\s+\w+: ("\{n\} of \{total\}[^"]*")/gm)) out.add(unq(m[1]));
  for (const f of html) {
    const src = fs.readFileSync(f, "utf8");
    for (const inner of i18nElements(src)) out.add(inner.trim().replace(/\s+/g, " "));
    for (const [tag, attrs] of src.matchAll(/<[^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g)) {
      for (const a of attrs.split(",")) out.add(tag.match(new RegExp(`\\s${a}="([^"]+)"`))[1]);
    }
  }
  return [...out].filter(Boolean).sort();
}
module.exports = { keys };
if (require.main === module) for (const k of keys()) console.log(JSON.stringify(k));
