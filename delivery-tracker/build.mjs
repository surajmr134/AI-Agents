// Builds delivery-tracker/index.html (single self-contained page) and apps-script/Code.gs.
// Run from anywhere:  node delivery-tracker/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(root, "src", f), "utf8");
const safeJs = (s) => { if (/<\/script/i.test(s)) throw new Error("Inline script contains </script"); return s; };
const logic = src("logic.js");

const html = src("template.html")
  .replace("/*__STYLES__*/", () => src("styles.css"))
  .replace("/*__LOGIC__*/", () => safeJs(logic))
  .replace("/*__APP__*/", () => safeJs(src("app.js")))
  .replaceAll("__LOGO_ICON__", () => `data:image/jpeg;base64,${readFileSync(join(root, "src", "logo-icon.jpg")).toString("base64")}`);
// The tracker is the main page of the site (repo root); the Foundation Builder opens inside it as the "Build foundation" tab.
writeFileSync(join(root, "index.html"), html.replace("__FOUNDATION_URL__", "../foundation-builder/index.html"));
writeFileSync(join(root, "..", "index.html"), html.replace("__FOUNDATION_URL__", "foundation-builder/index.html"));

// The onboarding page: the questionnaire's questions, sent straight to the tracker's Apps Script (no Google Forms limit).
const teamUrl = src("app.js").match(/"(https:\/\/script\.google\.com\/macros\/s\/[^"]+\/exec)"/)[1];
const questionnaire = JSON.parse(readFileSync(join(root, "..", "foundation-builder", "intake", "questionnaire.json"), "utf8"));
// Big questions are asked as several small ones (src/onboarding-parts.json: [question, help, "o" optional / "s" one line]).
// "of" is the original question: the page joins the small answers under it, so everything that reads answers stays the same.
const parts = JSON.parse(src("onboarding-parts.json")), used = new Set();
const sections = questionnaire.sections.map((s) => ({ title: s.title, description: s.description, questions: s.questions.flatMap(({ oldTitles, ...q }) => {
  const of = oldTitles ? oldTitles[0] : q.title; // the newer wording asks for a Drive link, a way around Google's limit
  if (!parts[q.id]) { if (oldTitles) throw new Error("Add " + q.id + " to onboarding-parts.json"); return [q]; }
  used.add(q.id);
  const list = parts[q.id].map(([title, help = "", flags = ""], i) => ({ id: q.id + "__" + (i + 1), of, title, ...(help && { help }), type: flags.includes("s") ? "short" : "paragraph", required: q.required && !flags.includes("o") }));
  if (q.required !== list.some((x) => x.required)) throw new Error(q.id + ": required doesn't match the questionnaire");
  return list;
}) }));
for (const id of Object.keys(parts)) if (!used.has(id)) throw new Error("onboarding-parts.json: no question " + id);
// Long sections are shown over several screens of about 9 questions; small questions of one original question stay together.
const screens = sections.flatMap((s) => {
  const pages = [[]], groups = [];
  for (const q of s.questions) { const g = groups[groups.length - 1]; if (g && q.of && g[0].of === q.of) g.push(q); else groups.push([q]); }
  for (const g of groups) { const p = pages[pages.length - 1]; if (p.length && p.length + g.length > 9) pages.push([...g]); else p.push(...g); }
  return pages.map((questions, i) => ({ title: pages.length > 1 ? `${s.title} (${i + 1} of ${pages.length})` : s.title, description: i ? "" : s.description, questions }));
});
mkdirSync(join(root, "..", "onboarding"), { recursive: true });
writeFileSync(join(root, "..", "onboarding", "index.html"), src("onboarding.html").replace("__QUESTIONS__", () => JSON.stringify(screens).replace(/</g, "\\u003c"))
  .replace("__SEND_URL__", teamUrl).replaceAll("__LOGO_ICON__", () => `data:image/jpeg;base64,${readFileSync(join(root, "src", "logo-icon.jpg")).toString("base64")}`));

const gs = (src("server.gs.js") + "\n" + src("forms.gs.js")).replace("/*__LOGIC__*/", () => logic.replace(/\nif \(typeof module[^\n]*\n?/, "\n"));
writeFileSync(join(root, "apps-script", "Code.gs"), gs);
console.log(`Wrote index.html (${Math.round(html.length / 1024)} KB) and apps-script/Code.gs (${Math.round(gs.length / 1024)} KB)`);
