// Builds delivery-tracker/index.html (single self-contained page) and apps-script/Code.gs.
// Run from anywhere:  node delivery-tracker/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(root, "src", f), "utf8");
const safeJs = (s) => { if (/<\/script/i.test(s)) throw new Error("Inline script contains </script"); return s; };
const logic = src("logic.js");
// The team's Google Sheet web app link (not a secret: it does nothing without the team password).
const team = JSON.parse(readFileSync(join(root, "team.json"), "utf8"));
if (team.sheetUrl && !/^https:\/\/script\.google(usercontent)?\.com\//.test(team.sheetUrl)) throw new Error("team.json: sheetUrl must be the Apps Script web app URL");

const html = src("template.html")
  .replace("/*__STYLES__*/", () => src("styles.css"))
  .replace("/*__LOGIC__*/", () => safeJs(logic))
  .replace("/*__APP__*/", () => safeJs(src("app.js").replace("__TEAM_SHEET_URL__", team.sheetUrl || "")))
  .replaceAll("__LOGO_ICON__", () => `data:image/jpeg;base64,${readFileSync(join(root, "src", "logo-icon.jpg")).toString("base64")}`);
// The tracker is the main page of the site (repo root); the Foundation Builder opens inside it as the "Build foundation" tab.
writeFileSync(join(root, "index.html"), html.replace("__FOUNDATION_URL__", "../foundation-builder/index.html"));
writeFileSync(join(root, "..", "index.html"), html.replace("__FOUNDATION_URL__", "foundation-builder/index.html"));

const gs = src("server.gs.js").replace("/*__LOGIC__*/", () => logic.replace(/\nif \(typeof module[^\n]*\n?/, "\n"));
writeFileSync(join(root, "apps-script", "Code.gs"), gs);
console.log(`Wrote index.html (${Math.round(html.length / 1024)} KB) and apps-script/Code.gs (${Math.round(gs.length / 1024)} KB)`);
