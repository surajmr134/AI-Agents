// Shared by the team app and the public client form: questionnaire fields, the section-by-section wizard,
// and the Google Form / Markdown exports. Uses the global QUESTIONNAIRE (set after loading it from the server).
/* exported renderQuestion sectionPanes collectAnswers setupSectionWizard wizardNav wizardButtons questionnaireMarkdown questionnaireAppsScript */
let QUESTIONNAIRE = null;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const TYPE_LABEL = { short: "Short answer", paragraph: "Paragraph", email: "Short answer (email validation)", choice: "Multiple choice", checkbox: "Checkboxes", dropdown: "Dropdown", scale: "Linear scale" };
function questionnaireMarkdown(q = QUESTIONNAIRE) {
  let out = `# ${q.title}\n\n${q.description}\n\n> Field types match Google Forms. Each numbered section is its own Form section (page break).\n\n`;
  let n = 0;
  for (const s of q.sections) {
    out += `## ${s.title}\n\n_${s.description}_\n\n| # | Question | Type | Required | Options |\n|---|---|---|---|---|\n`;
    for (const item of s.questions) {
      n++;
      let opts = item.options ? item.options.join(" / ") + (item.other ? " / Other: ___" : "") : "";
      if (item.type === "scale") opts = `${item.min}–${item.max} (${item.minLabel} → ${item.maxLabel})`;
      const title = item.title + (item.help ? `<br>_${item.help}_` : "");
      out += `| ${n} | ${title.replace(/\|/g, "\\|")} | ${TYPE_LABEL[item.type]} | ${item.required ? "Yes" : "No"} | ${opts.replace(/\|/g, "\\|")} |\n`;
    }
    out += "\n";
  }
  return out;
}
function questionnaireAppsScript(q = QUESTIONNAIRE) {
  const js = (v) => JSON.stringify(v);
  let gs = `/**\n * Creates the "${q.title}" Google Form.\n * How to use: go to https://script.google.com → New project → paste this file → Run "createFoundationForm"\n * → approve permissions. The form's edit and live links are printed in the execution log.\n */\nfunction createFoundationForm() {\n  var form = FormApp.create(${js(q.title)});\n  form.setDescription(${js(q.description)});\n  form.setCollectEmail(false);\n  form.setAllowResponseEdits(true);\n  form.setProgressBar(true);\n  var item;\n`;
  q.sections.forEach((s, i) => {
    gs += `\n  // ${s.title}\n`;
    gs += i === 0 ? `  form.addSectionHeaderItem().setTitle(${js(s.title)}).setHelpText(${js(s.description)});\n` : `  form.addPageBreakItem().setTitle(${js(s.title)}).setHelpText(${js(s.description)});\n`;
    for (const it of s.questions) {
      const help = it.help ? `.setHelpText(${js(it.help)})` : "";
      const req = `.setRequired(${it.required})`;
      const other = it.other ? ".showOtherOption(true)" : "";
      switch (it.type) {
        case "short": gs += `  form.addTextItem().setTitle(${js(it.title)})${help}${req};\n`; break;
        case "email": gs += `  form.addTextItem().setTitle(${js(it.title)})${help}${req}.setValidation(FormApp.createTextValidation().requireTextIsEmail().build());\n`; break;
        case "paragraph": gs += `  form.addParagraphTextItem().setTitle(${js(it.title)})${help}${req};\n`; break;
        case "choice": gs += `  item = form.addMultipleChoiceItem().setTitle(${js(it.title)})${help}${req};\n  item.setChoiceValues(${js(it.options)})${other};\n`; break;
        case "checkbox": gs += `  item = form.addCheckboxItem().setTitle(${js(it.title)})${help}${req};\n  item.setChoiceValues(${js(it.options)})${other};\n`; break;
        case "dropdown": gs += `  form.addListItem().setTitle(${js(it.title)})${help}${req}.setChoiceValues(${js(it.options)});\n`; break;
        case "scale": gs += `  form.addScaleItem().setTitle(${js(it.title)})${help}${req}.setBounds(${it.min}, ${it.max}).setLabels(${js(it.minLabel)}, ${js(it.maxLabel)});\n`; break;
      }
    }
  });
  gs += `\n  Logger.log("Edit the form: " + form.getEditUrl());\n  Logger.log("Send to clients: " + form.getPublishedUrl());\n  Logger.log("Tip: in the form's Responses tab, link it to a Google Sheet. Download it as CSV and import it into Foundation Builder.");\n}\n`;
  return gs;
}


// ============================================================ questionnaire fields
function renderQuestion(q, value = "") {
  const name = `q_${q.id}`;
  const label = `<label class="q">${esc(q.title)} ${q.required ? '<span class="req">*</span>' : ""}</label>${q.help ? `<div class="help">${esc(q.help)}</div>` : ""}`;
  let field;
  switch (q.type) {
    case "paragraph": field = `<textarea name="${name}">${esc(value)}</textarea>`; break;
    case "choice": case "dropdown": {
      const other = q.other && value && !q.options.includes(value) ? value : "";
      field = `<div class="choices">${q.options.map((o) => `<label><input type="radio" name="${name}" value="${esc(o)}" ${o === value ? "checked" : ""}> ${esc(o)}</label>`).join("")}
        ${q.other ? `<label class="other">Other: <input type="text" name="${name}__other" value="${esc(other)}"></label>` : ""}</div>`;
      break;
    }
    case "checkbox": {
      let rest = value;
      const checked = new Set();
      for (const o of [...q.options].sort((a, b) => b.length - a.length)) if (rest.includes(o)) { checked.add(o); rest = rest.replace(o, ""); }
      const other = q.other ? rest.split(",").map((x) => x.trim()).filter(Boolean).join(", ") : "";
      field = `<div class="choices">${q.options.map((o) => `<label><input type="checkbox" name="${name}" value="${esc(o)}" ${checked.has(o) ? "checked" : ""}> ${esc(o)}</label>`).join("")}
        ${q.other ? `<label class="other">Other: <input type="text" name="${name}__other" value="${esc(other)}"></label>` : ""}</div>`;
      break;
    }
    case "scale": {
      const opts = []; for (let i = q.min; i <= q.max; i++) opts.push(`<label><input type="radio" name="${name}" value="${i}" ${String(i) === String(value).trim() ? "checked" : ""}><span>${i}</span></label>`);
      field = `<div class="scale"><span class="small muted">${esc(q.minLabel)}</span><div class="scale-opts">${opts.join("")}</div><span class="small muted">${esc(q.maxLabel)}</span></div>`;
      break;
    }
    default: field = `<input type="${q.type === "email" ? "email" : "text"}" name="${name}" value="${esc(value)}">`;
  }
  return `<div class="question" data-q="${esc(q.id)}" data-required="${q.required ? 1 : ""}">${label}${field}</div>`;
}
function sectionPanes(answers) {
  const byTitle = new Map((answers || []).map((a) => [norm(a.question), a.answer]));
  return QUESTIONNAIRE.sections.map((s, i) => `
    <div class="section-pane" data-sec="${i}">
      <h2>${esc(s.title)}</h2>${s.description ? `<p class="muted">${esc(s.description)}</p>` : ""}
      ${s.questions.map((q) => renderQuestion(q, byTitle.get(norm(q.title)) || "")).join("")}
    </div>`).join("");
}
function collectAnswers(form, previous = []) {
  const fd = new FormData(form);
  const answers = []; const known = new Set();
  for (const s of QUESTIONNAIRE.sections) for (const q of s.questions) {
    known.add(norm(q.title));
    let v = fd.getAll(`q_${q.id}`).map(String).filter(Boolean);
    const other = String(fd.get(`q_${q.id}__other`) || "").trim();
    if (other) v = q.type === "checkbox" ? [...v, other] : [other];
    const answer = v.join(", ").trim();
    if (answer) answers.push({ question: q.title, answer, section: s.title });
  }
  for (const a of previous) if (!known.has(norm(a.question))) answers.push(a); // keep CSV columns not in this questionnaire
  return answers;
}
/** Questions marked required that are still empty inside one section pane. */
function emptyRequired(pane) {
  return [...pane.querySelectorAll('.question[data-required="1"]')].filter((q) => {
    const fields = [...q.querySelectorAll("input, textarea")];
    return !fields.some((f) => ((f.type === "radio" || f.type === "checkbox") ? f.checked : f.value.trim()));
  });
}
/** Section-by-section wizard inside a form. Returns a function that shows a section. */
function setupSectionWizard(form, onFinish, finishLabel, onShow) {
  const panes = [...form.querySelectorAll(".section-pane")];
  const total = panes.length;
  let cur = 0;
  const show = (i) => {
    cur = Math.max(0, Math.min(total - 1, i));
    panes.forEach((p, k) => p.style.display = k === cur ? "" : "none");
    $("secLabel").textContent = `Section ${cur + 1} of ${total}`;
    $("secBar").style.width = `${Math.round(((cur + 1) / total) * 100)}%`;
    $("secBack").style.visibility = cur ? "visible" : "hidden";
    $("secNext").textContent = cur === total - 1 ? finishLabel : "Next →";
    if (onShow) onShow(cur);
    $("secJump").value = String(cur);
    window.scrollTo(0, 0);
  };
  $("secJump").innerHTML = QUESTIONNAIRE.sections.map((s, i) => `<option value="${i}">${esc(s.title)}</option>`).join("");
  $("secJump").onchange = (e) => show(Number(e.target.value));
  $("secBack").onclick = () => show(cur - 1);
  $("secNext").onclick = () => {
    form.querySelectorAll(".question.missing").forEach((q) => q.classList.remove("missing"));
    const missing = emptyRequired(panes[cur]);
    if (missing.length) {
      missing.forEach((q) => q.classList.add("missing"));
      if (!confirm(`${missing.length} required question(s) in this section are empty (marked in red). Continue anyway?`)) { missing[0].scrollIntoView({ block: "center" }); return; }
    }
    if (cur === total - 1) onFinish(); else show(cur + 1);
  };
  show(0);
  return show;
}
const wizardNav = () => `
  <div class="wizard-top card">
    <div class="row"><b id="secLabel"></b><span class="spacer"></span><select id="secJump" class="jump" title="Jump to a section"></select></div>
    <div class="progress"><div id="secBar"></div></div>
  </div>`;
const wizardButtons = () => `
  <div class="wizard-buttons"><button type="button" id="secBack">← Back</button><span class="spacer"></span><button type="button" class="primary big" id="secNext">Next →</button></div>`;

