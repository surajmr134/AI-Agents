// Builds delivery-tracker/index.html (single self-contained page) and apps-script/Code.gs.
// Run from anywhere:  node delivery-tracker/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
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

// The onboarding form with small questions: src/form-questions.json asks big questions as several small ones
// ([question, help, "o" optional / "s" one line]). "of" is the original question that the answers are joined back under.
const questionnaire = JSON.parse(readFileSync(join(root, "..", "foundation-builder", "intake", "questionnaire.json"), "utf8"));
const parts = JSON.parse(src("form-questions.json")), used = new Set(), titles = new Set();
const smallForm = questionnaire.sections.flatMap((s) => {
  const pages = [[]];
  for (const q of s.questions) {
    let list = [{ title: q.title, type: q.type, required: q.required, help: q.help, options: q.options && q.options.filter((o) => !(q.other && o === "Other")), other: q.other, min: q.min, max: q.max, minLabel: q.minLabel, maxLabel: q.maxLabel }];
    if (parts[q.id]) {
      used.add(q.id);
      list = parts[q.id].map(([title, help, flags = ""]) => ({ title, of: q.title, type: flags.includes("s") ? "short" : "paragraph", required: q.required && !flags.includes("o"), help: help || undefined }));
      if (q.required !== list.some((x) => x.required)) throw new Error(q.id + ": required doesn't match the questionnaire");
    }
    for (const x of list) { if (titles.has(x.title)) throw new Error("Two questions are called " + x.title); titles.add(x.title); }
    const page = pages[pages.length - 1]; // about 9 questions a page, and the small questions of one original stay together
    if (page.length && page.length + list.length > 9) pages.push(list); else page.push(...list);
  }
  return pages.map((questions, i) => ({ title: pages.length > 1 ? `${s.title} (${i + 1} of ${pages.length})` : s.title, help: i ? "" : s.description, questions }));
});
for (const id of Object.keys(parts)) if (!used.has(id)) throw new Error("form-questions.json: no question " + id);

const gs = (src("server.gs.js") + "\n" + src("forms.gs.js").replace("/*__SMALL_FORM__*/", () => smallForm.map((p) => JSON.stringify(p)).join(",\n  "))).replace("/*__LOGIC__*/", () => logic.replace(/\nif \(typeof module[^\n]*\n?/, "\n"));
writeFileSync(join(root, "apps-script", "Code.gs"), gs);
console.log(`Wrote index.html (${Math.round(html.length / 1024)} KB) and apps-script/Code.gs (${Math.round(gs.length / 1024)} KB)`);
