import { marked } from "/vendor/marked.js";

// Raw HTML in generated text is shown as text, never executed.
marked.use({ gfm: true, renderer: { html: (t) => esc(t.text ?? t.raw ?? "") } });

const $app = document.getElementById("app");
const state = { meta: null, questionnaire: null, project: null, step: null, es: null, live: { text: "", thinking: "", status: "" } };

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: opts.body && typeof opts.body === "string" && !opts.raw ? { "Content-Type": "application/json", ...(opts.headers || {}) } : opts.headers,
  });
  const type = res.headers.get("content-type") || "";
  const data = type.includes("json") ? await res.json() : await res.text();
  if (!res.ok) throw new Error(data?.error || data || res.statusText);
  return data;
}
const fmtDate = (s) => (s ? new Date(s).toLocaleString() : "");
const h = (html) => { $app.innerHTML = html; };

// ---------------- Router ----------------
async function route() {
  if (state.es) { state.es.close(); state.es = null; }
  if (!state.meta) {
    state.meta = await api("/api/meta");
    document.getElementById("model").textContent = state.meta.mock ? "MOCK MODE (no API calls)" : `Model: ${state.meta.model}`;
  }
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  try {
    if (parts[0] === "new") return await viewNew();
    if (parts[0] === "frameworks") return await viewFrameworks(parts[1]);
    if (parts[0] === "p" && parts[2] === "intake") return await viewIntake(parts[1]);
    if (parts[0] === "p") return await viewProject(parts[1], parts[2]);
    return await viewHome();
  } catch (e) {
    h(`<div class="error">${esc(e.message)}</div>`);
  }
}
window.addEventListener("hashchange", route);
route();

// ---------------- Home ----------------
async function viewHome() {
  const list = await api("/api/projects");
  h(`
    <div class="row"><h1>Clients</h1><span class="spacer"></span><a class="btn primary" href="#/new">+ New client</a></div>
    <div class="panel" style="padding:0">
      ${list.length ? `<ul class="list">${list.map((p) => `
        <li><a href="#/p/${p.id}">${esc(p.name)}</a><span class="muted small">Updated ${fmtDate(p.updatedAt)}</span></li>`).join("")}</ul>`
      : `<p style="padding:20px" class="muted">No clients yet. Create one from a Google Form response or fill in the questionnaire.</p>`}
    </div>`);
}

// ---------------- Questionnaire form (shared by New + Edit intake) ----------------
async function getQuestionnaire() {
  return (state.questionnaire ??= await api("/api/questionnaire"));
}
function renderQuestion(q, value = "") {
  const name = `q_${q.id}`;
  const label = `<label class="q">${esc(q.title)} ${q.required ? '<span class="req">*</span>' : ""}</label>${q.help ? `<div class="help">${esc(q.help)}</div>` : ""}`;
  const vals = value.split(/,\s*/);
  switch (q.type) {
    case "paragraph": return label + `<textarea name="${name}">${esc(value)}</textarea>`;
    case "choice": case "dropdown": {
      const other = q.other && value && !q.options.includes(value) ? value : "";
      return label + `<div class="choices">${q.options.map((o) => `<label><input type="radio" name="${name}" value="${esc(o)}" ${o === value ? "checked" : ""}> ${esc(o)}</label>`).join("")}
        ${q.other ? `<label>Other: <input type="text" name="${name}__other" value="${esc(other)}" style="width:auto"></label>` : ""}</div>`;
    }
    case "checkbox": {
      const other = q.other ? vals.filter((v) => v && !q.options.includes(v)).join(", ") : "";
      return label + `<div class="choices">${q.options.map((o) => `<label><input type="checkbox" name="${name}" value="${esc(o)}" ${vals.includes(o) ? "checked" : ""}> ${esc(o)}</label>`).join("")}
        ${q.other ? `<label>Other: <input type="text" name="${name}__other" value="${esc(other)}" style="width:auto"></label>` : ""}</div>`;
    }
    case "scale": {
      const opts = []; for (let i = q.min; i <= q.max; i++) opts.push(`<option ${String(i) === value ? "selected" : ""}>${i}</option>`);
      return label + `<div class="row"><span class="small muted">${esc(q.minLabel)}</span><select name="${name}" style="width:auto"><option value=""></option>${opts.join("")}</select><span class="small muted">${esc(q.maxLabel)}</span></div>`;
    }
    default: return label + `<input type="${q.type === "email" ? "email" : "text"}" name="${name}" value="${esc(value)}">`;
  }
}
function questionnaireForm(qn, answers) {
  const byTitle = new Map(answers.map((a) => [a.question, a.answer]));
  return qn.sections.map((s) => `
    <div class="panel" style="margin-bottom:16px"><h2 style="margin-top:0">${esc(s.title)}</h2><div class="muted small">${esc(s.description)}</div>
      ${s.questions.map((q) => renderQuestion(q, byTitle.get(q.title) || "")).join("")}
    </div>`).join("");
}
function collectAnswers(form, qn, previous = []) {
  const fd = new FormData(form);
  const answers = [];
  const known = new Set();
  for (const s of qn.sections) for (const q of s.questions) {
    known.add(q.title);
    let v = fd.getAll(`q_${q.id}`).map(String).filter(Boolean);
    const other = String(fd.get(`q_${q.id}__other`) || "").trim();
    if (other) v = q.type === "checkbox" ? [...v, other] : [other];
    const answer = v.join(", ").trim();
    if (answer) answers.push({ question: q.title, answer, section: s.title });
  }
  // Keep answers that came from other form versions (CSV columns not in this questionnaire).
  for (const a of previous) if (!known.has(a.question)) answers.push(a);
  return answers;
}

// ---------------- New client ----------------
async function viewNew() {
  const qn = await getQuestionnaire();
  h(`
    <h1>New client</h1>
    <div class="tabs"><button data-tab="csv" class="active">Import Google Form response (CSV)</button><button data-tab="form">Fill the questionnaire here</button></div>
    <form id="newForm">
      <div class="panel" style="margin-bottom:16px">
        <label class="q">Client name <span class="req">*</span></label><input type="text" name="name" required>
        <div id="csvPane">
          <label class="q">Google Form responses CSV</label>
          <div class="help">In the linked Google Sheet: File → Download → Comma-separated values. Upload it (or paste it) and pick the client's row.</div>
          <input type="file" id="csvFile" accept=".csv,text/csv">
          <textarea id="csvText" placeholder="…or paste CSV here" style="margin-top:8px"></textarea>
          <div class="row" style="margin-top:8px"><button type="button" id="parseCsv">Read CSV</button><select id="csvRow" style="width:auto;display:none"></select></div>
          <div id="csvInfo" class="muted small"></div>
        </div>
        <div id="formPane" style="display:none">${questionnaireForm(qn, [])}</div>
        <label class="q">Extra notes (optional)</label>
        <div class="help">Onboarding call notes or transcript, sales call notes, DMs, testimonials, anything else. All of it is used.</div>
        <textarea name="extraNotes" style="min-height:140px"></textarea>
      </div>
      <button class="primary" type="submit">Create client</button>
    </form>`);
  let mode = "csv", responses = [];
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = (e) => {
    e.preventDefault(); mode = b.dataset.tab;
    document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x === b));
    document.getElementById("csvPane").style.display = mode === "csv" ? "" : "none";
    document.getElementById("formPane").style.display = mode === "form" ? "" : "none";
  });
  document.getElementById("csvFile").onchange = async (e) => {
    const f = e.target.files[0]; if (f) { document.getElementById("csvText").value = await f.text(); document.getElementById("parseCsv").click(); }
  };
  const form = document.getElementById("newForm");
  document.getElementById("parseCsv").onclick = async () => {
    try {
      responses = await api("/api/import-csv", { method: "POST", body: JSON.stringify({ csv: document.getElementById("csvText").value }) });
      const sel = document.getElementById("csvRow");
      sel.innerHTML = responses.map((r, i) => `<option value="${i}">${esc(r.label)}</option>`).join("");
      sel.style.display = "";
      sel.onchange = () => { form.name.value ||= responses[sel.value].label; info(); };
      if (responses.length) sel.value = String(responses.length - 1);
      form.name.value ||= responses[sel.value]?.label || "";
      info();
    } catch (e) { document.getElementById("csvInfo").textContent = e.message; }
  };
  const info = () => {
    const r = responses[document.getElementById("csvRow").value];
    document.getElementById("csvInfo").textContent = r ? `${r.answers.length} answers found for ${r.label}.` : "";
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    let answers;
    if (mode === "csv") {
      const r = responses[document.getElementById("csvRow").value];
      if (!r) return alert("Read the CSV and pick a response first, or switch to filling the questionnaire here.");
      answers = r.answers;
    } else answers = collectAnswers(form, qn);
    try {
      const p = await api("/api/projects", { method: "POST", body: JSON.stringify({ name: form.name.value, answers, extraNotes: form.extraNotes.value }) });
      location.hash = `#/p/${p.id}`;
    } catch (err) { alert(err.message); }
  };
}

// ---------------- Edit intake ----------------
async function viewIntake(id) {
  const [p, qn] = await Promise.all([api(`/api/projects/${id}`), getQuestionnaire()]);
  h(`
    <div class="row"><h1>Intake: ${esc(p.name)}</h1><span class="spacer"></span><a href="#/p/${id}">← Back to foundation</a></div>
    <p class="muted small">Changes here affect steps you generate or regenerate from now on.</p>
    <form id="intakeForm">
      <div class="panel" style="margin-bottom:16px"><label class="q">Client name</label><input type="text" name="name" value="${esc(p.name)}">
        <label class="q">Extra notes</label><textarea name="extraNotes" style="min-height:160px">${esc(p.extraNotes)}</textarea></div>
      ${questionnaireForm(qn, p.answers)}
      <button class="primary" type="submit">Save intake</button>
    </form>`);
  const form = document.getElementById("intakeForm");
  form.onsubmit = async (e) => {
    e.preventDefault();
    await api(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify({ name: form.name.value, extraNotes: form.extraNotes.value, answers: collectAnswers(form, qn, p.answers) }) });
    location.hash = `#/p/${id}`;
  };
}

// ---------------- Project / foundation ----------------
function stepBadge(st, running) {
  if (running) return `<span class="badge running">running</span>`;
  if (!st || (!st.output && st.status !== "error")) return `<span class="badge">not started</span>`;
  if (st.status === "error" && !st.output) return `<span class="badge error">error</span>`;
  if (st.approved) return `<span class="badge approved">approved</span>`;
  return `<span class="badge done">draft</span>`;
}

async function viewProject(id, stepId) {
  const p = await api(`/api/projects/${id}`);
  state.project = p;
  const steps = state.meta.steps;
  const step = steps.find((s) => s.id === stepId) || steps.find((s) => !p.steps[s.id]?.output) || steps[0];
  state.step = step.id;
  const st = p.steps[step.id] || { output: "", notes: "", approved: false, history: [] };
  const running = p.running;
  const isRunningHere = running && running.step === step.id;
  const idx = steps.indexOf(step);
  const missing = steps.slice(0, idx).filter((s) => !p.steps[s.id]?.output);

  h(`
    <div class="row" style="margin-bottom:12px">
      <h1 style="margin:0">${esc(p.name)}</h1><span class="spacer"></span>
      <a class="btn" href="#/p/${id}/intake">Edit intake</a>
      <a class="btn" href="/api/projects/${id}/export.docx">Export .docx</a>
      <a class="btn" href="/api/projects/${id}/export.md">Export .md</a>
    </div>
    <div class="project">
      <div class="panel steps">
        ${steps.map((s) => `<a href="#/p/${id}/${s.id}" class="${s.id === step.id ? "active" : ""}"><span>${esc(s.title)}</span>${stepBadge(p.steps[s.id], running?.step === s.id)}</a>`).join("")}
        <hr style="border:0;border-top:1px solid var(--line)">
        <p class="small muted">Work top to bottom. Your decisions on each step are fed into every later step.</p>
      </div>
      <div>
        <div class="panel">
          <div class="row">
            <h2 style="margin:0">${esc(step.title)}</h2>
            ${step.research ? `<span class="badge">web research</span>` : ""}
            <span class="spacer"></span>
            ${running ? `<button class="danger" id="stop">Stop</button>` : `
              <button class="primary" id="run" ${missing.length ? "disabled" : ""}>${st.output ? "Regenerate" : "Generate"}</button>
              <button id="runAll" ${missing.length ? "disabled" : ""} title="Runs this step and every later step that has no output yet, using the recommendations as-is.">Run this + all remaining</button>`}
          </div>
          ${missing.length ? `<div class="status">Generate the earlier steps first: ${missing.map((s) => esc(s.title)).join(", ")}.</div>` : ""}
          ${running && !isRunningHere ? `<div class="status">Currently generating <a href="#/p/${id}/${running.step}">${esc(steps.find((s) => s.id === running.step)?.title)}</a>${running.queue?.length ? ` (then ${running.queue.length} more)` : ""}.</div>` : ""}
          ${st.error ? `<div class="error">${esc(st.error)}</div>` : ""}
          ${!running && !missing.length ? `
            <details ${st.output ? "" : "open"}><summary>${st.output ? "Regenerate with feedback" : "Extra direction for this step (optional)"}</summary>
              <textarea id="feedback" placeholder="${st.output ? "What should change? e.g. 'Scores for competition are too generous, recheck with research. Add a niche for working mothers.'" : "e.g. 'Client wants to stay in women's health. Avoid PCOS, too crowded.'"}"></textarea>
            </details>` : ""}
          <div id="live" style="${isRunningHere ? "" : "display:none"}">
            <div class="status" id="liveStatus">Starting…</div>
            <details><summary>Claude's reasoning (live summary)</summary><div class="reasoning" id="liveThinking"></div></details>
            <div class="doc" id="liveText"></div>
          </div>
        </div>

        <div class="panel" style="margin-top:16px">
          <div class="row">
            <h2 style="margin:0">Your decisions for this step</h2>
          </div>
          <div class="help" style="margin-top:6px">Pick the niche, override a score, reject a petal, correct a fact. This is passed to every later step and overrides the draft.</div>
          <textarea id="notes" placeholder="e.g. 'Go with niche #2. Client confirmed passion 9 / mastery 8. Drop the guarantee, client can't afford it.'">${esc(st.notes)}</textarea>
          <div class="row" style="margin-top:8px">
            <button id="saveNotes">Save decisions</button>
            ${st.output ? `<label><input type="checkbox" id="approved" ${st.approved ? "checked" : ""}> Approved</label>` : ""}
            <span class="muted small" id="notesSaved"></span>
          </div>
        </div>

        ${st.output ? `
        <div class="panel" style="margin-top:16px">
          <div class="row">
            <span class="muted small">Last updated ${fmtDate(st.updatedAt)}${st.usage ? ` · ${st.usage.searches} searches · ${(st.usage.input / 1000).toFixed(0)}k in / ${(st.usage.output / 1000).toFixed(0)}k out tokens` : ""}</span>
            <span class="spacer"></span>
            ${st.history?.length ? `<select id="history" style="width:auto"><option value="">Previous versions (${st.history.length})</option>${st.history.map((v, i) => `<option value="${i}">${fmtDate(v.at)}${v.feedback ? " · " + esc(v.feedback.slice(0, 40)) : ""}</option>`).join("")}</select>` : ""}
            <button id="copy">Copy</button>
            <a class="btn" href="/api/projects/${id}/export.docx?steps=${step.id}">.docx</a>
            <button id="edit">Edit</button>
          </div>
          <div id="viewer" class="doc">${marked.parse(st.output)}</div>
          <div id="editor" style="display:none"><textarea class="code" id="editText">${esc(st.output)}</textarea>
            <div class="row" style="margin-top:8px"><button class="primary" id="saveEdit">Save edits</button><button id="cancelEdit">Cancel</button></div></div>
          ${st.reasoning ? `<details><summary>Claude's reasoning summary</summary><div class="reasoning">${esc(st.reasoning)}</div></details>` : ""}
          ${st.sources?.length ? `<details><summary>Research sources (${st.sources.length})</summary><ul class="small">${st.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a></li>`).join("")}</ul></details>` : ""}
        </div>` : ""}
      </div>
    </div>`);

  const $ = (sel) => document.getElementById(sel);
  const patchStep = (body) => api(`/api/projects/${id}/steps/${step.id}`, { method: "PATCH", body: JSON.stringify(body) });
  const run = async (all) => {
    try {
      await api(`/api/projects/${id}/run`, { method: "POST", body: JSON.stringify({ step: step.id, feedback: $("feedback")?.value || "", all }) });
      if (location.hash === `#/p/${id}/${step.id}`) route(); else location.hash = `#/p/${id}/${step.id}`;
    } catch (e) { alert(e.message); }
  };
  if ($("run")) $("run").onclick = () => run(false);
  if ($("runAll")) $("runAll").onclick = () => confirm("Run this step and every later step with no output yet, back to back, accepting each recommendation as-is? You can still edit and regenerate any step afterwards.") && run(true);
  if ($("stop")) $("stop").onclick = async () => { await api(`/api/projects/${id}/stop`, { method: "POST" }); };
  $("saveNotes").onclick = async () => { await patchStep({ notes: $("notes").value }); $("notesSaved").textContent = "Saved."; };
  if ($("approved")) $("approved").onchange = async (e) => { await patchStep({ approved: e.target.checked }); route(); };
  if ($("edit")) {
    $("edit").onclick = () => { $("viewer").style.display = "none"; $("editor").style.display = ""; };
    $("cancelEdit").onclick = () => { $("viewer").style.display = ""; $("editor").style.display = "none"; };
    $("saveEdit").onclick = async () => { await patchStep({ output: $("editText").value }); route(); };
    $("copy").onclick = async () => { await navigator.clipboard.writeText(st.output); $("copy").textContent = "Copied"; };
  }
  if ($("history")) $("history").onchange = async (e) => {
    if (e.target.value === "") return;
    const v = st.history[Number(e.target.value)];
    if (confirm(`Restore the version from ${fmtDate(v.at)}? The current version is kept in history.`)) { await patchStep({ restore: Number(e.target.value) }); route(); }
    else e.target.value = "";
  };

  if (running) subscribe(id, step.id);
}

function subscribe(id, viewingStep) {
  const es = new EventSource(`/api/projects/${id}/events`);
  state.es = es;
  let text = "", thinking = "", current = null, pending = false;
  const paint = () => {
    pending = false;
    if (state.es !== es || current !== viewingStep) return;
    document.getElementById("live").style.display = "";
    document.getElementById("liveText").innerHTML = marked.parse(text);
    document.getElementById("liveThinking").textContent = thinking;
  };
  const schedule = () => { if (!pending) { pending = true; setTimeout(paint, 250); } };
  es.addEventListener("step", (e) => {
    const s = JSON.parse(e.data);
    // During "run all", follow the run to the step it is working on.
    if (current === viewingStep && s !== viewingStep) { es.close(); location.hash = `#/p/${id}/${s}`; return; }
    current = s; text = ""; thinking = ""; schedule();
  });
  es.addEventListener("text", (e) => { text += JSON.parse(e.data); schedule(); });
  es.addEventListener("thinking", (e) => { thinking += JSON.parse(e.data); schedule(); });
  es.addEventListener("status", (e) => {
    const s = JSON.parse(e.data);
    if (s === "idle") { es.close(); route(); return; }
    const el = document.getElementById("liveStatus"); if (el && current === viewingStep) el.textContent = s;
  });
  // A finished step re-renders the page (which re-subscribes if a queued run continues).
  es.addEventListener("done", () => { es.close(); route(); });
  es.addEventListener("error", (e) => { if (e.data) { es.close(); route(); } });
}

// ---------------- Framework editor ----------------
async function viewFrameworks(name) {
  const files = await api("/api/frameworks");
  const current = name || files[0];
  const text = await api(`/api/frameworks/${current}`);
  h(`
    <h1>Frameworks</h1>
    <p class="muted">These are the instructions the tool follows for each step. Edit them to change how the foundation is built. For permanent changes on a hosted server, edit the files in the <code>frameworks/</code> folder of the GitHub repo, since some hosts reset local files on every deploy.</p>
    <div class="project">
      <div class="panel steps">${files.map((f) => `<a href="#/frameworks/${f}" class="${f === current ? "active" : ""}"><span>${esc(f)}</span></a>`).join("")}</div>
      <div class="panel">
        <textarea class="code" id="fw">${esc(text)}</textarea>
        <div class="row" style="margin-top:8px"><button class="primary" id="saveFw">Save</button><span id="fwSaved" class="muted small"></span></div>
      </div>
    </div>`);
  document.getElementById("saveFw").onclick = async () => {
    try {
      await api(`/api/frameworks/${current}`, { method: "PUT", body: document.getElementById("fw").value, raw: true, headers: { "Content-Type": "text/plain" } });
      document.getElementById("fwSaved").textContent = "Saved. Applies to the next generation.";
    } catch (e) { alert(e.message); }
  };
}
