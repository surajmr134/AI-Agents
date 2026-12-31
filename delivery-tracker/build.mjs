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

// Big onboarding questions are asked as several small ones: foundation-builder/intake/small-questions.json
// ([question, help, "o" optional / "s" one line]). For each: the original wordings, then [question, help, required, one line].
const intake = (f) => JSON.parse(readFileSync(join(root, "..", "foundation-builder", "intake", f), "utf8"));
const questions = intake("questionnaire.json").sections.flatMap((s) => s.questions), small = intake("small-questions.json"), titles = new Set();
const splitList = Object.entries(small).map(([id, list]) => {
  const q = questions.find((x) => x.id === id); if (!q || q.type !== "paragraph") throw new Error("small-questions.json: no long question " + id);
  const parts = list.map(([title, help = "", flags = ""]) => [title, help, q.required && !flags.includes("o"), flags.includes("s")]);
  if (q.required !== parts[0][2]) throw new Error(id + ": the first small question must be " + (q.required ? "required" : "optional"));
  return [[q.title, ...(q.oldTitles || [])], parts];
});
for (const t of [...questions.filter((q) => !small[q.id]).map((q) => q.title), ...splitList.flatMap((x) => x[1].map((p) => p[0]))]) { if (titles.has(t)) throw new Error("Two questions are called " + t); titles.add(t); }

const gs = (src("server.gs.js") + "\n" + src("forms.gs.js").replace("/*__SMALL_QUESTIONS__*/", () => splitList.map((x) => JSON.stringify(x)).join(",\n  "))).replace("/*__LOGIC__*/", () => logic.replace(/\nif \(typeof module[^\n]*\n?/, "\n"));
writeFileSync(join(root, "apps-script", "Code.gs"), gs);
console.log(`Wrote index.html (${Math.round(html.length / 1024)} KB) and apps-script/Code.gs (${Math.round(gs.length / 1024)} KB)`);
