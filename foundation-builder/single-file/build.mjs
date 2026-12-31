// Builds the single self-contained index.html (all CSS, JS, frameworks and questionnaire inline).
// Run from the foundation-builder folder:  node single-file/build.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

// Inside <script> blocks, "</" could end the tag early; JSON and JS both read "<\/" the same as "</".
const safeJson = (v) => JSON.stringify(v).replace(/<\//g, "<\\/").replace(/<!--/g, "<\\!--");
const safeJs = (s) => {
  if (/<\/script/i.test(s)) throw new Error("Inline script contains </script");
  return s;
};

const frameworks = {};
for (const f of readdirSync(join(root, "frameworks")).filter((f) => f.endsWith(".md")).sort()) {
  frameworks[f] = readFileSync(join(root, "frameworks", f), "utf8");
}
const questionnaire = JSON.parse(readFileSync(join(root, "intake", "questionnaire.json"), "utf8"));
// How the Google Form words each question (a big one as several sub-questions), so answers can be put back under the original question.
const small = JSON.parse(readFileSync(join(root, "intake", "small-questions.json"), "utf8")).questions;
for (const q of questionnaire.sections.flatMap((s) => s.questions)) q.small = small[q.id].parts ? small[q.id].parts.map((x) => x[0]) : [small[q.id].title];
const markedPath = join(root, "node_modules", "marked", "lib", "marked.umd.js");
if (!existsSync(markedPath)) throw new Error("Run `npm install` in the foundation-builder folder first (needs the 'marked' package).");

const out = readFileSync(join(here, "template.html"), "utf8")
  .replace("/*__STYLES__*/", () => readFileSync(join(here, "styles.css"), "utf8"))
  .replace("/*__FRAMEWORKS__*/", () => safeJson(frameworks))
  .replace("/*__QUESTIONNAIRE__*/", () => safeJson(questionnaire))
  .replace("/*__FORM_SYNC__*/", () => safeJson(readFileSync(join(root, "intake", "form-sync.gs"), "utf8")))
  .replace("/*__MARKED__*/", () => safeJs(readFileSync(markedPath, "utf8").replace(/\/\/# sourceMappingURL=.*$/m, "")))
  .replace("/*__APP__*/", () => safeJs(readFileSync(join(here, "app.js"), "utf8")))
  .replaceAll("__LOGO_ICON__", () => `data:image/jpeg;base64,${readFileSync(join(here, "assets", "logo-icon.jpg")).toString("base64")}`);

// The site's main page (repo root index.html) is the Delivery Tracker, which shows this tool in its "Build foundation" tab.
writeFileSync(join(root, "index.html"), out);
console.log(`Wrote index.html (${Math.round(out.length / 1024)} KB)`);
