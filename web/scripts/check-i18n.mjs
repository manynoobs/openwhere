// Fails the build when interface text is written into the code instead of the message catalogues
// (src/i18n/en.ts and zh.ts). No dependency beyond the TypeScript compiler the build already uses.
//
// What counts as interface text (a pragmatic heuristic, not a proof):
//   .tsx  - JSX text with a word in it: <p>Saved on this device.</p>
//         - a string in a user-facing prop (aria-label, title, placeholder, alt, label, ...): title="Print"
//         - any other string or template text with two words in a row: "Show all", `${n} shops`
//   .ts   - a string or template text that reads like a sentence: a capital, then two words in a row
// Not counted: imports, className / key / style / SVG geometry, the argument of t() / tMaybe(),
// literal types, object keys, and anything on a line ending in `// i18n-ok` (say why on that line).
// Words in ALLOW may stand alone (names that stay the same in both languages).
//
// Run: node scripts/check-i18n.mjs [--list]   (--list prints every hit, without failing)

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = fileURLToPath(new URL("../src/", import.meta.url));
const SKIP_DIRS = new Set(["i18n"]);

/** words that may appear as text on their own: product, source and format names */
const ALLOW = new Set([
  "OpenWhere", "Open", "Where", "OpenRice", "OpenStreetMap", "Protomaps", "Centaline", "DATA.GOV.HK", "FEHD",
  "CSV", "HK", "A4", "MTR", "EN", "sq", "ft", "km", "iGeoCom",
]);

/** props whose string is read or heard by a person */
const USER_PROPS = new Set([
  "aria-label", "aria-description", "aria-roledescription", "aria-valuetext", "title", "placeholder", "alt", "label",
  "says", "aria", "note", "upLabel", "downLabel", "refLabel", "caption", "missing", "sub", "second", "main", "heading",
  "empty", "question", "summary", "text", "hint", "value-text",
]);
/** props that never hold interface text */
const CODE_PROPS = new Set([
  "className", "key", "style", "d", "viewBox", "points", "transform", "id", "htmlFor", "type", "role", "href", "src",
  "rel", "target", "name", "fill", "stroke", "strokeLinecap", "strokeLinejoin", "inputMode", "autoComplete", "lang",
  "data-feature", "aria-controls", "aria-labelledby", "aria-describedby", "aria-haspopup", "aria-live", "enterKeyHint",
  "accept", "pattern", "mode", "look", "feature", "tool", "icon", "name", "media",
]);
const T_FUNCS = new Set(["t", "tMaybe", "tn"]);

const WORDS = /[A-Za-z][A-Za-z’']+/g;
const twoWords = (s) => /[A-Za-z][A-Za-z’']+[  ]+[A-Za-z][A-Za-z’']*/.test(s);
const hasWord = (s) => (s.match(WORDS) ?? []).some((w) => !ALLOW.has(w));
const looksLikeCode = (s) => {
  const toks = s.trim().split(/\s+/);
  // class lists, CSS, URLs, file paths, key names
  if (toks.every((w) => /^[a-z0-9_:.\-/#=()[\]>*,%]+$/.test(w)) && toks.some((w) => /[-_:/.#=]/.test(w))) return true;
  if (/^(rgba?|hsla?|var|calc|url|translate|scale)\(/.test(s.trim())) return true;
  if (/^[\w-]+\s*:\s*[\w#-]/.test(s.trim()) && !/[.!?]$/.test(s.trim()) && !/ [a-z]+ [a-z]+ /.test(s)) return true;
  return false;
};
const sentenceLike = (s) => /^[\s(“"']*[A-Z][a-z’']*[ ,][^\n]*[A-Za-z]{2,}/.test(s) && twoWords(s);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(p, out);
    } else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

function attrName(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isJsxAttribute(n)) return n.name.getText();
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isBlock(n) || ts.isSourceFile(n)) return null;
  }
  return null;
}
function insideTCall(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isCallExpression(n)) {
      const callee = n.expression.getText();
      if (T_FUNCS.has(callee) || /(^|\.)(querySelector|querySelectorAll|closest|matchMedia|getItem|setItem|removeItem|addEventListener|removeEventListener|getPropertyValue|setProperty|startsWith|endsWith|includes|split|replace|test|exec|match|fetch|loadData|loadOptional|setAttribute|getAttribute|createElement|toLocaleString|Error)$/.test(callee))
        return true;
      return false;
    }
    if (ts.isJsxAttribute(n) || ts.isBlock(n) || ts.isSourceFile(n)) return false;
  }
  return false;
}
function isTypeOrKey(node) {
  const p = node.parent;
  if (!p) return false;
  if (ts.isLiteralTypeNode(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isImportTypeNode?.(p)) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p)) && p.name === node) return true;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return true;
  if (ts.isCaseClause(p)) return true;
  if (ts.isBinaryExpression(p) && /===|!==|==|!=/.test(p.operatorToken.getText())) return true;
  return false;
}

const hits = [];
for (const file of walk(ROOT)) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  const isTsx = file.endsWith(".tsx");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, isTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const report = (node, s, why) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
    if (/\/\/\s*i18n-ok\b/.test(lines[line] ?? "") || /\/\/\s*i18n-ok\b/.test(lines[line - 1] ?? "")) return;
    hits.push(`${relative(join(ROOT, ".."), file)}:${line + 1}  ${why}: ${JSON.stringify(s.trim().slice(0, 70))}`);
  };
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const s = node.getText();
      if (isTsx && hasWord(s)) report(node, s, "JSX text");
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const s = node.text;
      if (s && !isTypeOrKey(node) && !insideTCall(node) && !looksLikeCode(s)) {
        const attr = isTsx ? attrName(node) : null;
        if (attr && CODE_PROPS.has(attr)) {
          /* code */
        } else if (attr && USER_PROPS.has(attr)) {
          if (hasWord(s)) report(node, s, `"${attr}" prop`);
        } else if (isTsx ? twoWords(s) && hasWord(s) : sentenceLike(s)) {
          report(node, s, "string");
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

if (process.argv.includes("--list")) {
  console.log(hits.join("\n") || "no hard-coded interface text");
  process.exit(0);
}
if (hits.length) {
  console.error(`Interface text outside src/i18n (${hits.length}). Move it into en.ts and zh.ts, or end the line with // i18n-ok and a reason:\n`);
  console.error(hits.join("\n"));
  process.exit(1);
}
console.log("check-i18n: no hard-coded interface text");
