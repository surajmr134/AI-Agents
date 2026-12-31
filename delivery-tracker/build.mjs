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

// The wording of the Google Form: foundation-builder/intake/small-questions.json. A big question is a topic with small
// sub-questions ([question, help, "o" optional / "s" one line, earlier wording]); the others only get a new title.
// The plan lists every item of the form in order: ["page", names, help], ["topic", names] or ["q", names, help, required, one line, may be added].
const intake = (f) => JSON.parse(readFileSync(join(root, "..", "foundation-builder", "intake", f), "utf8"));
const { sections: sectionHelp, questions: wording } = intake("small-questions.json"), titles = new Set(), originals = new Map();
const formPlan = intake("questionnaire.json").sections.flatMap((s, si) => [["page", [s.title], sectionHelp[s.id]], ...s.questions.flatMap((q, qi) => {
  const w = wording[q.id], no = `${si + 1}.${qi + 1}`, was = [q.title, ...(q.oldTitles || [])];
  const before = (list, n) => [].concat(list || []).flatMap((t) => [t, `${n} ${t}`]); // wordings the form may have from an earlier run
  if (!w) throw new Error("small-questions.json: no wording for " + q.id);
  for (const t of was) originals.set(t, q.id);
  for (const t of w.parts ? w.parts.map((x) => x[0]) : [w.title]) { if (titles.has(t)) throw new Error("Two questions are called " + t); titles.add(t); }
  if (!w.parts) return [["q", [`${no} ${w.title}`, ...before(w.earlier, no), ...was], w.help ?? null, q.required, q.type !== "paragraph", false]];
  if (q.type !== "paragraph") throw new Error(q.id + ": only a long question can have sub-questions");
  return [["topic", [`${no} ${w.topic}`, ...before(w.earlierTopic, no)], null], ...w.parts.map(([t, help, flags, earlier], i) => {
    const required = q.required && !flags.includes("o");
    if (!i && required !== q.required) throw new Error(q.id + ": the first sub-question must be " + (q.required ? "required" : "optional"));
    const n = `${no}${String.fromCharCode(97 + i)}.`;
    return ["q", [`${n} ${t}`, ...before(earlier, n), ...(i ? [] : was)], help, required, flags.includes("s"), i > 0];
  })];
})]);

const gs = (src("server.gs.js") + "\n" + src("forms.gs.js").replace("/*__FORM_PLAN__*/", () => formPlan.map((x) => JSON.stringify(x)).join(",\n  "))).replace("/*__LOGIC__*/", () => logic.replace(/\nif \(typeof module[^\n]*\n?/, "\n"));
writeFileSync(join(root, "apps-script", "Code.gs"), gs);
console.log(`Wrote index.html (${Math.round(html.length / 1024)} KB) and apps-script/Code.gs (${Math.round(gs.length / 1024)} KB)`);
