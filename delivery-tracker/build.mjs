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
const sections = questionnaire.sections.map((s) => ({ title: s.title, description: s.description, questions: s.questions.map(({ oldTitles, ...q }) => {
  if (!oldTitles) return q;
  const { help, ...rest } = q; // "share a Drive link" was a way around the limit: here clients can paste everything
  return { ...rest, title: oldTitles[0] };
}) }));
mkdirSync(join(root, "..", "onboarding"), { recursive: true });
writeFileSync(join(root, "..", "onboarding", "index.html"), src("onboarding.html").replace("__QUESTIONS__", () => JSON.stringify(sections).replace(/</g, "\\u003c"))
  .replace("__SEND_URL__", teamUrl).replaceAll("__LOGO_ICON__", () => `data:image/jpeg;base64,${readFileSync(join(root, "src", "logo-icon.jpg")).toString("base64")}`));

const gs = (src("server.gs.js") + "\n" + src("forms.gs.js")).replace("/*__LOGIC__*/", () => logic.replace(/\nif \(typeof module[^\n]*\n?/, "\n"));
writeFileSync(join(root, "apps-script", "Code.gs"), gs);
console.log(`Wrote index.html (${Math.round(html.length / 1024)} KB) and apps-script/Code.gs (${Math.round(gs.length / 1024)} KB)`);
