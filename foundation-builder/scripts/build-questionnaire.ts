// Generates the Google Apps Script (creates the Google Form automatically) and a
// readable Markdown copy of the questionnaire from intake/questionnaire.json.
// Run: npm run build:form
import { readFileSync, writeFileSync } from "node:fs";
import type { Questionnaire, Question } from "../src/intake.js";

const q: Questionnaire = JSON.parse(readFileSync("intake/questionnaire.json", "utf8"));

const TYPE_LABEL: Record<Question["type"], string> = {
  short: "Short answer",
  paragraph: "Paragraph",
  email: "Short answer (email validation)",
  choice: "Multiple choice",
  checkbox: "Checkboxes",
  dropdown: "Dropdown",
  scale: "Linear scale",
};

// ---------- Markdown ----------
let md = `# ${q.title}\n\n${q.description}\n\n`;
md += `> Field types match Google Forms. Each numbered section should be its own Form section (page break).\n`;
md += `> Faster: run \`intake/create-google-form.gs\` in Google Apps Script to build the whole form in one click (see README).\n\n`;
let n = 0;
for (const s of q.sections) {
  md += `## ${s.title}\n\n_${s.description}_\n\n`;
  if (s.internal) md += `> Agency intel only: these answers appear under Client intel in the tool and are never used to generate the foundation.\n\n`;
  md += `| # | Question | Type | Required | Options |\n|---|---|---|---|---|\n`;
  for (const item of s.questions) {
    n++;
    let opts = "";
    if (item.options) opts = item.options.join(" / ") + (item.other ? " / Other: ___" : "");
    if (item.type === "scale") opts = `${item.min}–${item.max} (${item.minLabel} → ${item.maxLabel})`;
    const title = item.title + (item.help ? `<br>_${item.help}_` : "");
    md += `| ${n} | ${title.replace(/\|/g, "\\|")} | ${TYPE_LABEL[item.type]} | ${item.required ? "Yes" : "No"} | ${opts.replace(/\|/g, "\\|")} |\n`;
  }
  md += `\n`;
}
md += `## Diagnosing the client's clarity type\n\nSection 4 is the diagnostic block. The tool's Diagnosis step reads these answers (and the substance of the one-liner, differentiator and method answers, not just the self-ratings) to classify the client as **Clear**, **Falsely clear** or **No clarity**. Rough guide:\n\n`;
md += `- **Clear:** turns away people outside the niche, 6+ of the last 10 clients fit, a named method, a differentiator a competitor couldn't copy.\n`;
md += `- **Falsely clear:** high confidence score, but the one-liner could describe thousands of coaches, takes most people who come, differentiator is experience/passion/"personalised", 4+ near-identical competitors.\n`;
md += `- **No clarity:** works with anyone, can't state the result in one sentence, few of the last 10 clients look alike.\n`;
writeFileSync("docs/onboarding-questionnaire.md", md);

// ---------- Google Apps Script ----------
const js = (v: unknown) => JSON.stringify(v);
let gs = `/**
 * Creates the "${q.title}" Google Form.
 * How to use: go to https://script.google.com → New project → paste this file → Run "createFoundationForm"
 * → approve permissions. The form's edit and live links are printed in the execution log.
 * Generated from intake/questionnaire.json by scripts/build-questionnaire.ts. Do not edit by hand.
 */
function createFoundationForm() {
  var form = FormApp.create(${js(q.title)});
  form.setDescription(${js(q.description)});
  form.setCollectEmail(false);
  form.setAllowResponseEdits(true);
  form.setProgressBar(true);
  var item;
`;
q.sections.forEach((s, i) => {
  gs += `\n  // ${s.title}\n`;
  if (i === 0) gs += `  form.addSectionHeaderItem().setTitle(${js(s.title)}).setHelpText(${js(s.description)});\n`;
  else gs += `  form.addPageBreakItem().setTitle(${js(s.title)}).setHelpText(${js(s.description)});\n`;
  for (const item of s.questions) {
    const help = item.help ? `.setHelpText(${js(item.help)})` : "";
    const req = `.setRequired(${item.required})`;
    switch (item.type) {
      case "short":
        gs += `  form.addTextItem().setTitle(${js(item.title)})${help}${req};\n`;
        break;
      case "email":
        gs += `  form.addTextItem().setTitle(${js(item.title)})${help}${req}.setValidation(FormApp.createTextValidation().requireTextIsEmail().build());\n`;
        break;
      case "paragraph":
        gs += `  form.addParagraphTextItem().setTitle(${js(item.title)})${help}${req};\n`;
        break;
      case "choice":
        gs += `  item = form.addMultipleChoiceItem().setTitle(${js(item.title)})${help}${req};\n  item.setChoiceValues(${js(item.options)})${item.other ? ".showOtherOption(true)" : ""};\n`;
        break;
      case "checkbox":
        gs += `  item = form.addCheckboxItem().setTitle(${js(item.title)})${help}${req};\n  item.setChoiceValues(${js(item.options)})${item.other ? ".showOtherOption(true)" : ""};\n`;
        break;
      case "dropdown":
        gs += `  form.addListItem().setTitle(${js(item.title)})${help}${req}.setChoiceValues(${js(item.options)});\n`;
        break;
      case "scale":
        gs += `  form.addScaleItem().setTitle(${js(item.title)})${help}${req}.setBounds(${item.min}, ${item.max}).setLabels(${js(item.minLabel)}, ${js(item.maxLabel)});\n`;
        break;
    }
  }
});
gs += `
  Logger.log("Edit the form: " + form.getEditUrl());
  Logger.log("Send to clients: " + form.getPublishedUrl());
  Logger.log("Tip: in the form's Responses tab, link it to a Google Sheet. Download a client's row as CSV and import it into the Foundation Builder.");
}
`;
writeFileSync("intake/create-google-form.gs", gs);
console.log(`Wrote docs/onboarding-questionnaire.md and intake/create-google-form.gs (${n} questions)`);
