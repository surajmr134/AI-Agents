/* HT Syndicate team app. Plain JavaScript, no build step. Talks to the server's /api. */
const $app = document.getElementById("app");
const fmtDate = (s) => (s ? new Date(s).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");
marked.use({ gfm: true, renderer: { html: (t) => esc(t.text ?? t.raw ?? "") } }); // raw HTML in output is shown as text
const md = (s) => marked.parse(String(s ?? ""));

let ME = null;        // signed-in user
let STEPS = [];       // foundation parts, from the server
let SETTINGS = null;  // public settings
let viewCleanup = null;

// ============================================================ helpers
class HttpError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, { method, headers: body !== undefined ? { "content-type": "application/json" } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && path !== "/api/login" && path !== "/api/me/password") { ME = null; boot(); throw new HttpError("Please sign in.", 401); }
  if (!res.ok) throw new HttpError(data?.error || `Request failed (${res.status})`, res.status);
  return data;
}
const h = (html) => { $app.innerHTML = html; window.scrollTo(0, 0); };
function toast(msg, bad) {
  let t = $("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.className = "toast" + (bad ? " bad" : ""); t.textContent = msg;
  requestAnimationFrame(() => t.classList.add("show"));
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove("show"), 2600);
}
const isAdmin = () => ME?.role === "admin";
const progressBar = (n) => `<div class="progress"><div style="width:${Math.round((n / (STEPS.length || 9)) * 100)}%"></div></div>`;
const busy = async (btn, fn) => {
  const label = btn.innerHTML; btn.disabled = true;
  try { await fn(); } catch (e) { if (e.status !== 401) toast(e.message, true); } finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; } }
};
const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); toast("Copied"); }
  catch { prompt("Copy this:", text); }
};

// ============================================================ sign-in screens
function authShell(inner) {
  document.body.classList.add("auth");
  $("topbar").hidden = true;
  h(`<div class="auth-box"><img src="/logo-full.jpg" alt="High Ticket Syndicate" class="auth-logo">${inner}</div>`);
}
function viewLogin() {
  authShell(`
    <h1>Sign in</h1><p class="muted">Use the email and password your admin gave you.</p>
    <form id="loginForm" class="card">
      <label class="q" for="email">Email</label><input type="email" id="email" autocomplete="username" required>
      <label class="q" for="password">Password</label><input type="password" id="password" autocomplete="current-password" required>
      <div id="loginErr" class="errtext small" style="margin-top:10px"></div>
      <button class="primary big wide" type="submit" style="margin-top:16px">Sign in</button>
    </form>`);
  $("email").focus();
  $("loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    await busy(btn, async () => {
      try { const r = await api("/api/login", { method: "POST", body: { email: $("email").value, password: $("password").value } }); ME = r.user; start(); }
      catch (err) { $("loginErr").textContent = err.message; }
    });
  };
}
function viewSetup() {
  authShell(`
    <h1>Welcome</h1><p class="muted">Create the first admin account. You can add the rest of the team after this.</p>
    <form id="setupForm" class="card">
      <label class="q" for="name">Your name</label><input type="text" id="name" required>
      <label class="q" for="email">Email</label><input type="email" id="email" autocomplete="username" required>
      <label class="q" for="password">Password <span class="muted small">(at least 8 characters)</span></label><input type="password" id="password" autocomplete="new-password" required minlength="8">
      <div id="setupErr" class="errtext small" style="margin-top:10px"></div>
      <button class="primary big wide" type="submit" style="margin-top:16px">Create admin account</button>
    </form>`);
  $("name").focus();
  $("setupForm").onsubmit = async (e) => {
    e.preventDefault();
    await busy(e.submitter, async () => {
      try { const r = await api("/api/setup", { method: "POST", body: { name: $("name").value, email: $("email").value, password: $("password").value } }); ME = r.user; start(); }
      catch (err) { $("setupErr").textContent = err.message; }
    });
  };
}

// ============================================================ start + router
async function boot() {
  try {
    const s = await api("/api/session");
    ME = s.user;
    if (s.needsSetup) return viewSetup();
    if (!ME) return viewLogin();
    start();
  } catch (e) { h(`<div class="error">Could not reach the server: ${esc(e.message)}</div>`); }
}
async function start() {
  document.body.classList.remove("auth");
  $("topbar").hidden = false;
  try {
    const [meta, q, s] = await Promise.all([api("/api/meta"), api("/api/questionnaire"), api("/api/settings")]);
    STEPS = meta.steps; QUESTIONNAIRE = q; SETTINGS = s;
  } catch (e) { if (e.status !== 401) h(`<div class="error">${esc(e.message)}</div>`); return; }
  $("userName").textContent = ME.name;
  $("userRole").textContent = isAdmin() ? "Admin" : "Team member";
  route();
}
async function refreshSettings() { SETTINGS = await api("/api/settings"); const m = await api("/api/meta"); STEPS = m.steps; }

async function route() {
  if (!ME) return;
  if (viewCleanup) { viewCleanup(); viewCleanup = null; }
  $("userMenu").open = false;
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const section = parts[0] === "p" || parts[0] === "new" ? "clients" : parts[0] || "";
  document.querySelectorAll("#topbar nav a").forEach((a) => a.classList.toggle("active", a.dataset.section === section));
  try {
    if (parts[0] === "clients") return await viewClients();
    if (parts[0] === "new") return viewNew();
    if (parts[0] === "p" && parts[2] === "answers") return await viewAnswers(parts[1]);
    if (parts[0] === "p") return await viewProject(parts[1], parts[2]);
    if (parts[0] === "questionnaire") return viewQuestionnaire();
    if (parts[0] === "team") return await viewTeam();
    if (parts[0] === "settings") return viewSettings();
    if (parts[0] === "frameworks") return await viewFrameworks(parts[1]);
    if (parts[0] === "account") return viewAccount();
    return await viewHome();
  } catch (e) {
    if (e.status !== 401) h(`<div class="error">${esc(e.message || e)}</div><a href="#/">← Home</a>`);
  }
}
window.addEventListener("hashchange", route);

const noKeyNotice = () => SETTINGS?.apiKey?.connected || SETTINGS?.mock ? "" :
  `<div class="callout"><span>${isAdmin() ? `Add the Claude API key in <a href="#/settings">Settings</a> so the team can build foundations.` : "The Claude API key hasn't been added yet. Ask an admin to add it in Settings."}</span></div>`;

// ============================================================ home (dashboard)
async function viewHome() {
  const list = await api("/api/projects");
  const fresh = list.filter((p) => p.unread);
  const inProgress = list.filter((p) => p.done > 0 && p.done < STEPS.length).length;
  const complete = list.filter((p) => p.done === STEPS.length).length;
  h(`
    ${noKeyNotice()}
    <div class="pagehead"><div><p class="eyebrow">HT SYNDICATE</p><h1>Hi ${esc(ME.name.split(" ")[0])} 👋</h1><p class="muted">What are we building today?</p></div></div>
    <div class="tools">
      <a class="card tool" href="#/clients">
        <div class="tool-icon">◆</div>
        <div><h2>Foundation Builder</h2><p class="muted">Turn a client's onboarding answers into the full foundation: niche, positioning, avatar, offer, ads, landing page and VSLs.</p>
          <div class="stats"><span><b>${list.length}</b> clients</span><span><b>${inProgress}</b> in progress</span><span><b>${complete}</b> complete</span></div></div>
        <span class="tool-go">Open →</span>
      </a>
      <div class="card tool soon"><div class="tool-icon">+</div><div><h2>More tools</h2><p class="muted">New tools for the team will appear here.</p></div></div>
    </div>
    ${fresh.length ? `<h2>New from the client form</h2><div class="cards">${fresh.map(clientCard).join("")}</div>` : ""}
    ${list.length ? `<div class="row" style="margin-top:28px"><h2 style="margin:0">Recent clients</h2><span class="spacer"></span><a href="#/clients">All clients →</a></div>
      <div class="cards" style="margin-top:12px">${list.filter((p) => !p.unread).slice(0, 3).map(clientCard).join("")}</div>` : ""}`);
}
function clientCard(p) {
  return `<a class="card client" href="#/p/${p.id}">
    <div class="row"><b class="name">${esc(p.name)}</b><span class="spacer"></span>
      ${p.unread ? `<span class="badge new">New</span>` : p.done === STEPS.length ? `<span class="badge approved">Complete</span>` : `<span class="badge">${p.done} of ${STEPS.length}</span>`}</div>
    ${progressBar(p.done)}
    <div class="muted small">${p.source === "form" ? "Filled the client form" : `Added by ${esc(p.createdBy || "—")}`} · ${fmtDate(p.updatedAt)}</div></a>`;
}

// ============================================================ clients list
async function viewClients() {
  const list = await api("/api/projects");
  h(`
    ${noKeyNotice()}
    <div class="pagehead"><div><p class="eyebrow">FOUNDATION BUILDER</p><h1>Clients</h1><p class="muted">Every client gets a complete foundation in ${STEPS.length} parts.</p></div>
      <a class="btn primary big" href="#/new">+ New client</a></div>
    ${list.length ? `<input type="search" id="search" placeholder="Search clients…" class="search">
      <div class="cards" id="clientCards">${list.map(clientCard).join("")}</div>`
    : `<div class="card empty">
        <h2>How it works</h2>
        <div class="how">
          <div><span class="num">1</span><b>Add the client</b><p>Fill the onboarding questions with them, or send them the client form link.</p></div>
          <div><span class="num">2</span><b>Build the ${STEPS.length} parts</b><p>Claude researches and writes each part. You review and decide.</p></div>
          <div><span class="num">3</span><b>Download</b><p>Get the whole foundation as one Word file.</p></div>
        </div>
        <a class="btn primary big" href="#/new">+ Add your first client</a></div>`}`);
  if ($("search")) $("search").oninput = (e) => {
    const q = norm(e.target.value);
    $("clientCards").innerHTML = list.filter((p) => norm(p.name).includes(q)).map(clientCard).join("") || `<p class="muted">No clients match.</p>`;
  };
}

// ============================================================ new client
function viewNew() {
  h(`
    <a href="#/clients" class="back">← Clients</a>
    <h1>New client</h1>
    <div class="card" id="stepA">
      <label class="q" for="clientName" style="margin-top:0">Client name <span class="req">*</span></label>
      <input type="text" id="clientName" placeholder="e.g. Rahul Sharma" autocomplete="off">
      <label class="q">How do you want to add their answers?</label>
      <div class="choice-cards three">
        <button type="button" class="choice-card" id="pickForm"><b>Fill the questions here</b><span>Go through the onboarding questions section by section, for example on the onboarding call.</span></button>
        <button type="button" class="choice-card" id="pickCsv"><b>Import a Google Form</b><span>Upload the responses file (.csv) from the form's Google Sheet.</span></button>
        <a class="choice-card" href="#/questionnaire"><b>Send the client a link</b><span>The client fills the form themselves and appears in your list automatically.</span></a>
      </div>
    </div>
    <form id="newForm" novalidate style="display:none">
      <div id="formMode" style="display:none">
        ${wizardNav()}
        <div class="card">${sectionPanes([])}</div>
        ${wizardButtons()}
      </div>
      <div id="csvMode" class="card" style="display:none">
        <h2 style="margin-top:0">Import from Google Form</h2>
        <ol class="small muted"><li>Open the Google Sheet linked to your form.</li><li>File → Download → Comma-separated values (.csv).</li><li>Choose that file below and pick the client.</li></ol>
        <input type="file" id="csvFile" accept=".csv,text/csv">
        <div id="csvPick" style="display:none"><label class="q" for="csvRow">Which response is this client?</label><select id="csvRow"></select></div>
        <div id="csvInfo" class="small" style="margin-top:10px"></div>
      </div>
      <div id="notesStep" class="card" style="display:none">
        <h2 style="margin-top:0">Extra notes <span class="muted small">(optional)</span></h2>
        <p class="help">Paste onboarding call notes or transcript, sales call notes, DMs, testimonials, anything else about the client. All of it is used.</p>
        <textarea name="extraNotes" style="min-height:160px"></textarea>
        <div class="wizard-buttons"><button type="button" id="notesBack">← Back</button><span class="spacer"></span><button class="primary big" type="submit">Create client →</button></div>
      </div>
    </form>`);
  const form = $("newForm");
  let mode = ""; let responses = []; let showSection = null;
  const needName = () => { const v = $("clientName").value.trim(); if (!v) { $("clientName").focus(); $("clientName").classList.add("invalid"); } return v; };
  $("clientName").oninput = () => $("clientName").classList.remove("invalid");
  $("clientName").focus();
  const toNotes = () => { $("formMode").style.display = "none"; $("csvMode").style.display = "none"; $("notesStep").style.display = ""; window.scrollTo(0, 0); };
  $("pickForm").onclick = () => {
    if (!needName()) return;
    mode = "form"; $("stepA").style.display = "none"; form.style.display = ""; $("formMode").style.display = "";
    showSection = setupSectionWizard(form, toNotes, "Continue →");
  };
  $("pickCsv").onclick = () => {
    if (!needName()) return;
    mode = "csv"; $("stepA").style.display = "none"; form.style.display = ""; $("csvMode").style.display = "";
  };
  $("notesBack").onclick = () => {
    $("notesStep").style.display = "none";
    if (mode === "form") { $("formMode").style.display = ""; showSection(QUESTIONNAIRE.sections.length - 1); } else $("csvMode").style.display = "";
  };
  $("csvFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      responses = await api("/api/import-csv", { method: "POST", body: { csv: await f.text() } });
      const sel = $("csvRow");
      sel.innerHTML = responses.map((r, i) => `<option value="${i}">${esc(r.label)} (${r.answers.length} answers)</option>`).join("");
      const match = responses.findIndex((r) => norm(r.label) === norm($("clientName").value));
      sel.value = String(match >= 0 ? match : responses.length - 1);
      $("csvPick").style.display = "";
      $("csvInfo").innerHTML = `<span class="ok">✓ Found ${responses.length} response(s).</span> <button type="button" class="primary" id="csvNext">Continue →</button>`;
      $("csvNext").onclick = toNotes;
    } catch (err) { $("csvPick").style.display = "none"; $("csvInfo").innerHTML = `<span class="errtext">${esc(err.message)}</span>`; }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    let answers;
    if (mode === "csv") {
      const r = responses[$("csvRow").value];
      if (!r) return toast("Choose the CSV file and pick the client's response first.", true);
      answers = r.answers;
    } else answers = collectAnswers(form);
    await busy(e.submitter, async () => {
      const p = await api("/api/projects", { method: "POST", body: { name: $("clientName").value.trim(), answers, extraNotes: form.extraNotes.value } });
      toast("Client created"); location.hash = `#/p/${p.id}`;
    });
  };
}

// ============================================================ client answers
async function viewAnswers(id) {
  const p = await api(`/api/projects/${encodeURIComponent(id)}`);
  h(`
    <a href="#/p/${id}" class="back">← Back to ${esc(p.name)}</a>
    <h1>Client answers</h1>
    <p class="muted">${p.source === "form" ? "Filled in by the client through the form link." : `Added by ${esc(p.createdBy || "the team")}.`} Changes apply to the parts you build or rebuild from now on.</p>
    <form id="answersForm" novalidate>
      <div class="card">
        <label class="q" style="margin-top:0">Client name</label><input type="text" name="clientName" value="${esc(p.name)}">
        <label class="q">Extra notes</label><textarea name="extraNotes" style="min-height:140px" placeholder="Call notes, transcripts, DMs, testimonials…">${esc(p.extraNotes)}</textarea>
      </div>
      ${wizardNav()}
      <div class="card">${sectionPanes(p.answers)}</div>
      ${wizardButtons()}
      <div class="row" style="margin-top:28px"><button class="primary" type="submit">Save answers</button><span class="spacer"></span><button type="button" class="danger" id="deleteClient">Delete this client</button></div>
    </form>`);
  const form = $("answersForm");
  const save = async () => {
    await api(`/api/projects/${id}`, { method: "PATCH", body: { name: form.clientName.value.trim(), extraNotes: form.extraNotes.value, answers: collectAnswers(form, p.answers) } });
    toast("Answers saved"); location.hash = `#/p/${id}`;
  };
  setupSectionWizard(form, save, "Save answers ✓");
  form.onsubmit = (e) => { e.preventDefault(); busy(e.submitter, save); };
  $("deleteClient").onclick = async () => {
    if (!confirm(`Delete ${p.name} and their whole foundation for everyone? This cannot be undone.`)) return;
    await busy($("deleteClient"), async () => { await api(`/api/projects/${id}`, { method: "DELETE" }); toast("Client deleted"); location.hash = "#/clients"; });
  };
}

// ============================================================ client foundation
async function viewProject(id, stepId) {
  const p = await api(`/api/projects/${encodeURIComponent(id)}`);
  const running = p.running;
  const doneOf = (sid) => !!p.steps[sid]?.output?.trim();
  const n = STEPS.filter((s) => doneOf(s.id)).length;
  const step = STEPS.find((s) => s.id === stepId) || (running && STEPS.find((s) => s.id === running.step)) || STEPS.find((s) => !doneOf(s.id)) || STEPS[STEPS.length - 1];
  const idx = STEPS.indexOf(step);
  const st = p.steps[step.id] || { output: "", notes: "", history: [] };
  const isRunningHere = running?.step === step.id;
  const firstMissing = STEPS.slice(0, idx).find((s) => !doneOf(s.id));
  const prev = STEPS[idx - 1], next = STEPS[idx + 1];
  const canRun = SETTINGS.apiKey.connected || SETTINGS.mock;
  const here = `#/p/${id}/${step.id}`;
  const stay = () => { if (location.hash === here) route(); else location.hash = here; };

  const actionArea = () => {
    if (firstMissing) return `<div class="callout"><span>First finish <b>${esc(firstMissing.title)}</b>. Each part builds on the ones before it.</span> <a class="btn primary" href="#/p/${id}/${firstMissing.id}">Go to ${esc(firstMissing.title)} →</a></div>`;
    if (running && !isRunningHere) return `<div class="callout"><span>Claude is building <a href="#/p/${id}/${running.step}">${esc(STEPS.find((s) => s.id === running.step)?.title)}</a>${running.queue.length ? ` (then ${running.queue.length} more)` : ""}…</span></div>`;
    if (isRunningHere) return `
      <div class="live"><div class="row"><span class="spinner"></span><b id="liveStatus">Starting…</b><span class="spacer"></span><button class="danger" id="stop">Stop</button></div>
        <p class="muted small">This takes a few minutes. You can close this page: it keeps going on the server.</p>
        <details><summary>What Claude is thinking</summary><div class="reasoning" id="liveThinking"></div></details>
        <div class="doc" id="liveText"></div></div>`;
    return `
      ${canRun ? "" : noKeyNotice()}
      <div class="row">
        <button class="primary big" id="run" ${canRun ? "" : "disabled"}>${st.output ? "Build a new version" : `Build ${esc(step.title)}`}</button>
        ${idx < STEPS.length - 1 && !st.output ? `<button id="runAll" ${canRun ? "" : "disabled"}>Build this and all remaining parts</button>` : ""}
      </div>
      ${step.searches ? `<p class="muted small" style="margin-top:10px">Researches the web first (up to ${step.searches} searches).</p>` : ""}
      <details class="changes"><summary>${st.output ? "Want changes? Tell Claude what to change" : "Any special direction for this part? (optional)"}</summary>
        <textarea id="feedback" placeholder="${st.output ? "e.g. Competition scores are too generous, recheck them. Add a niche for working mothers." : "e.g. Client wants to stay in women's health. Avoid PCOS, too crowded."}"></textarea></details>`;
  };

  h(`
    <a href="#/clients" class="back">← Clients</a>
    <div class="pagehead">
      <div><h1>${esc(p.name)}</h1><div class="row small muted"><span>${n} of ${STEPS.length} parts done</span>
        <a href="#/p/${id}/answers">View / edit answers</a></div></div>
      <div class="row"><a class="btn ${n ? "" : "hidden"}" href="/api/projects/${id}/export.md">.md</a><a class="btn ${n === STEPS.length ? "primary big" : ""} ${n ? "" : "disabled"}" href="/api/projects/${id}/export.docx">⬇ Download Word file</a></div>
    </div>
    <nav class="stepper">${STEPS.map((x, i) => {
      const cls = [x.id === step.id ? "current" : "", doneOf(x.id) ? "done" : "", running?.step === x.id ? "running" : ""].join(" ");
      return `<a href="#/p/${id}/${x.id}" class="${cls}" title="${esc(x.title)}"><span class="dot">${doneOf(x.id) ? "✓" : i + 1}</span><span class="lbl">${esc(x.title)}</span></a>`;
    }).join("")}</nav>
    ${n === STEPS.length && !running ? `<div class="callout success"><span><b>🎉 The foundation is complete.</b> Review each part, then download the Word file.</span> <a class="btn primary" href="/api/projects/${id}/export.docx">⬇ Download Word file</a></div>` : ""}

    <section class="card stepcard">
      <div class="muted small">Part ${idx + 1} of ${STEPS.length}</div>
      <h2 class="steptitle">${esc(step.title)} ${st.approved ? `<span class="badge approved">Approved</span>` : st.output ? `<span class="badge done">Done</span>` : ""}</h2>
      <p class="muted">${esc(step.desc)}</p>
      ${st.error && !isRunningHere ? `<div class="error">${esc(st.error)}</div>` : ""}
      ${actionArea()}
    </section>

    ${st.output ? `
    <section class="card">
      <div class="row toolbar">
        <h2 style="margin:0">Result</h2><span class="spacer"></span>
        ${st.history?.length ? `<select id="history" class="jump"><option value="">Earlier versions (${st.history.length})</option>${st.history.map((v, i) => `<option value="${i}">${fmtDate(v.at)}${v.feedback ? " · " + esc(v.feedback.slice(0, 40)) : ""}</option>`).join("")}</select>` : ""}
        <button id="copy">Copy</button><button id="edit" ${isRunningHere ? "disabled" : ""}>Edit</button><a class="btn" href="/api/projects/${id}/export.docx?steps=${step.id}">⬇ This part</a>
      </div>
      <div id="viewer" class="doc">${md(st.output)}</div>
      <div id="editor" style="display:none"><textarea class="code" id="editText">${esc(st.output)}</textarea>
        <div class="row" style="margin-top:8px"><button class="primary" id="saveEdit">Save edits</button><button id="cancelEdit">Cancel</button></div></div>
      ${st.sources?.length ? `<details><summary>Research sources (${st.sources.length})</summary><ul class="small">${st.sources.map((x) => `<li><a href="${esc(/^https?:/i.test(x.url) ? x.url : "#")}" target="_blank" rel="noopener noreferrer">${esc(x.title || x.url)}</a></li>`).join("")}</ul></details>` : ""}
      <div class="muted small meta">${[st.by ? `By ${esc(st.by)}` : "", st.updatedAt ? fmtDate(st.updatedAt) : "", st.usage ? `${st.usage.searches} searches · ${Math.round(st.usage.input / 1000)}k in / ${Math.round(st.usage.output / 1000)}k out tokens` : ""].filter(Boolean).join(" · ")}</div>
    </section>

    <section class="card">
      <h2 style="margin-top:0">Your decisions</h2>
      <p class="help">Pick an option, correct a fact or override something. Every later part will follow this.</p>
      <textarea id="notes" placeholder="e.g. Go with niche #2. Client confirmed passion 9 / mastery 8.">${esc(st.notes)}</textarea>
      <div class="row" style="margin-top:10px"><button id="saveNotes">Save decisions</button>
        <label class="approve"><input type="checkbox" id="approved" ${st.approved ? "checked" : ""}> Mark this part as approved</label></div>
    </section>` : ""}

    <div class="wizard-buttons">
      ${prev ? `<a class="btn" href="#/p/${id}/${prev.id}">← ${esc(prev.title)}</a>` : ""}
      <span class="spacer"></span>
      ${next ? `<a class="btn ${st.output ? "primary big" : ""}" href="#/p/${id}/${next.id}">Next: ${esc(next.title)} →</a>` : ""}
    </div>`);

  const patchStep = (body) => api(`/api/projects/${id}/steps/${step.id}`, { method: "PATCH", body });
  const run = (all) => busy(all ? $("runAll") : $("run"), async () => {
    await api(`/api/projects/${id}/run`, { method: "POST", body: { step: step.id, all, feedback: $("feedback")?.value || "" } });
    stay();
  });
  if ($("run")) $("run").onclick = () => run(false);
  if ($("runAll")) $("runAll").onclick = () => { if (confirm("Build this part and every part after it, one after another, accepting each recommendation as it is?\n\nIt keeps going on the server even if you close this page. You can change any part afterwards.")) run(true); };
  if ($("stop")) $("stop").onclick = () => busy($("stop"), async () => { await api(`/api/projects/${id}/stop`, { method: "POST" }); });
  if (st.output) {
    $("saveNotes").onclick = () => busy($("saveNotes"), async () => { await patchStep({ notes: $("notes").value }); toast("Decisions saved"); });
    $("approved").onchange = async (e) => { await patchStep({ approved: e.target.checked }); stay(); };
    $("copy").onclick = () => copyText(st.output);
    $("edit").onclick = () => { $("viewer").style.display = "none"; $("editor").style.display = ""; };
    $("cancelEdit").onclick = () => { $("viewer").style.display = ""; $("editor").style.display = "none"; };
    $("saveEdit").onclick = () => busy($("saveEdit"), async () => { await patchStep({ output: $("editText").value }); toast("Edits saved"); stay(); });
  }
  if ($("history")) $("history").onchange = async (e) => {
    if (e.target.value === "") return;
    const k = Number(e.target.value);
    if (!confirm(`Go back to the version from ${fmtDate(st.history[k].at)}? The current version is kept in the list.`)) { e.target.value = ""; return; }
    await patchStep({ restore: k }); toast("Earlier version restored"); stay();
  };

  // Live progress from the server while a part is being built.
  if (running) {
    const es = new EventSource(`/api/projects/${id}/events`);
    let text = "", thinking = "", pending = false;
    const paint = () => {
      pending = false;
      if (!$("liveText")) return;
      $("liveText").innerHTML = md(text);
      $("liveThinking").textContent = thinking;
    };
    const schedule = () => { if (!pending) { pending = true; setTimeout(paint, 250); } };
    es.addEventListener("step", (e) => {
      const s = JSON.parse(e.data); text = ""; thinking = "";
      if (s !== step.id) { es.close(); location.hash = `#/p/${id}/${s}`; }
    });
    es.addEventListener("status", (e) => {
      const s = JSON.parse(e.data);
      if (s === "idle") { es.close(); route(); return; }
      if ($("liveStatus")) $("liveStatus").textContent = s;
    });
    es.addEventListener("text", (e) => { text += JSON.parse(e.data); schedule(); });
    es.addEventListener("thinking", (e) => { thinking += JSON.parse(e.data); schedule(); });
    es.addEventListener("done", (e) => { if (JSON.parse(e.data) === step.id) { es.close(); setTimeout(route, 300); } });
    es.addEventListener("error", (e) => { if (e.data) { es.close(); route(); } });
    viewCleanup = () => es.close();
  }
}

// ============================================================ questionnaire + client form link
function viewQuestionnaire() {
  const n = QUESTIONNAIRE.sections.reduce((a, s) => a + s.questions.length, 0);
  const link = SETTINGS.formToken ? `${location.origin}/f/${SETTINGS.formToken}` : "";
  h(`
    <div class="pagehead"><div><p class="eyebrow">FOUNDATION BUILDER</p><h1>Onboarding questions</h1><p class="muted">${n} questions in ${QUESTIONNAIRE.sections.length} sections.</p></div></div>
    <section class="card highlight">
      <h2 style="margin-top:0">Client form link</h2>
      <p class="muted">Send this link to a client. They fill the questions on their phone or laptop, and they appear in your client list automatically, marked <span class="badge new">New</span>.</p>
      ${isAdmin() ? `
        <div class="linkbox"><input type="text" readonly value="${esc(link)}" id="formLink"><button class="primary" id="copyLink">Copy link</button><a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Preview ↗</a></div>
        <div class="row" style="margin-top:12px">
          <label class="approve"><input type="checkbox" id="formEnabled" ${SETTINGS.formEnabled ? "checked" : ""}> Link is active</label>
          <span class="spacer"></span><button class="link" id="newLink">Make a new link (the old one stops working)</button></div>`
      : `<p class="muted small">Ask an admin for the link.</p>`}
    </section>
    <section class="card">
      <h2 style="margin-top:0">Prefer Google Forms?</h2>
      <ol>
        <li><button id="dlGs" class="link">Download the Google Form script</button></li>
        <li>Open <a href="https://script.google.com" target="_blank" rel="noopener">script.google.com</a> → <b>New project</b> → delete the sample code → paste the file's contents.</li>
        <li>Click <b>Run</b> and approve. The <b>Execution log</b> shows the form's links.</li>
        <li>Link the form to a Google Sheet. For each client: File → Download → CSV, then <b>New client → Import a Google Form</b>.</li>
      </ol>
    </section>
    <details class="card"><summary><b>See all the questions</b></summary><div class="doc" style="margin-top:12px">${md(questionnaireMarkdown())}</div></details>`);
  $("dlGs").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([questionnaireAppsScript()], { type: "text/plain" })); a.download = "create-google-form.gs"; a.click(); };
  if (isAdmin()) {
    $("copyLink").onclick = () => copyText(link);
    $("formEnabled").onchange = async (e) => { SETTINGS = await api("/api/settings", { method: "PATCH", body: { formEnabled: e.target.checked } }); toast(e.target.checked ? "Link turned on" : "Link turned off"); };
    $("newLink").onclick = async () => {
      if (!confirm("Make a new link? Anyone with the old link won't be able to use it any more.")) return;
      SETTINGS = await api("/api/settings/form-link", { method: "POST" }); toast("New link ready"); route();
    };
  }
}

// ============================================================ team
async function viewTeam() {
  const users = await api("/api/users");
  h(`
    <div class="pagehead"><div><h1>Team</h1><p class="muted">Everyone here can sign in, add clients and build foundations. Admins can also manage the team and settings.</p></div></div>
    <section class="card" style="padding:0">
      <table class="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th>${isAdmin() ? "<th></th>" : ""}</tr></thead><tbody>
      ${users.map((u) => `<tr><td><b>${esc(u.name)}</b>${u.id === ME.id ? ` <span class="muted small">(you)</span>` : ""}</td><td>${esc(u.email)}</td>
        <td>${isAdmin() && u.id !== ME.id ? `<select data-role="${u.id}" class="jump"><option value="member" ${u.role === "member" ? "selected" : ""}>Team member</option><option value="admin" ${u.role === "admin" ? "selected" : ""}>Admin</option></select>` : u.role === "admin" ? "Admin" : "Team member"}</td>
        ${isAdmin() ? `<td class="actions">${u.id !== ME.id ? `<button class="link" data-reset="${u.id}">Reset password</button> <button class="link danger-link" data-remove="${u.id}">Remove</button>` : ""}</td>` : ""}</tr>`).join("")}
      </tbody></table>
    </section>
    ${isAdmin() ? `
    <section class="card">
      <h2 style="margin-top:0">Add a team member</h2>
      <form id="addUser" class="grid2">
        <div><label class="q" style="margin-top:0">Name</label><input type="text" name="name" required></div>
        <div><label class="q" style="margin-top:0">Email</label><input type="email" name="email" required></div>
        <div><label class="q">First password <span class="muted small">(8+ characters; they can change it)</span></label><input type="text" name="password" required minlength="8" autocomplete="off"></div>
        <div><label class="q">Role</label><select name="role"><option value="member">Team member</option><option value="admin">Admin</option></select></div>
        <div><button class="primary" type="submit">Add to team</button></div>
      </form>
      <p class="muted small">Send them the app's address, their email and this password.</p>
    </section>` : ""}`);
  if (!isAdmin()) return;
  $("addUser").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    busy(e.submitter, async () => {
      await api("/api/users", { method: "POST", body: { name: f.name.value, email: f.email.value, password: f.password.value, role: f.role.value } });
      toast(`${f.name.value} added`); route();
    });
  };
  document.querySelectorAll("[data-role]").forEach((s) => s.onchange = async () => {
    try { await api(`/api/users/${s.dataset.role}`, { method: "PATCH", body: { role: s.value } }); toast("Role updated"); }
    catch (e) { toast(e.message, true); route(); }
  });
  document.querySelectorAll("[data-reset]").forEach((b) => b.onclick = async () => {
    const pw = prompt("New password for this person (at least 8 characters):");
    if (!pw) return;
    try { await api(`/api/users/${b.dataset.reset}`, { method: "PATCH", body: { password: pw } }); toast("Password changed. Send it to them."); } catch (e) { toast(e.message, true); }
  });
  document.querySelectorAll("[data-remove]").forEach((b) => b.onclick = async () => {
    if (!confirm("Remove this person from the team? They won't be able to sign in. Their clients stay.")) return;
    try { await api(`/api/users/${b.dataset.remove}`, { method: "DELETE" }); toast("Removed"); route(); } catch (e) { toast(e.message, true); }
  });
}

// ============================================================ settings
function viewSettings() {
  const s = SETTINGS;
  const ro = isAdmin() ? "" : "disabled";
  h(`
    <h1>Settings</h1>
    ${isAdmin() ? "" : `<p class="muted">Only admins can change these.</p>`}
    <section class="card">
      <h2 style="margin-top:0">Claude API key</h2>
      ${s.apiKey.connected ? `<p><span class="ok">● Connected</span> <span class="muted">(key ending ${esc(s.apiKey.hint)}${s.apiKey.source === "server" ? ", set on the server" : ""})</span></p>` : `<p><span class="errtext">● Not connected yet</span></p>`}
      ${isAdmin() && s.apiKey.source !== "server" ? `
        <label class="q" for="apiKey">${s.apiKey.connected ? "Replace the key" : "Paste the key"}</label>
        <div class="linkbox"><input type="password" id="apiKey" placeholder="sk-ant-..." autocomplete="off"><button id="saveKey" class="primary">Save key</button></div>
        <p class="help" style="margin-top:8px">Get it from <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com → API keys</a>. It is stored on the server only. Team members never see it.</p>` : ""}
      ${isAdmin() ? `<div class="row"><button id="testKey">Test the connection</button><span id="keyMsg" class="small"></span></div>` : ""}
    </section>
    <section class="card">
      <h2 style="margin-top:0">Quality and cost</h2>
      <label class="q" for="modelSel" style="margin-top:0">Claude model</label>
      <select id="modelSel" ${ro}>${s.models.map((m) => `<option value="${esc(m.id)}" ${m.id === s.model ? "selected" : ""}>${esc(m.label)}</option>`).join("")}</select>
      <label class="q" for="effortSel">Thinking depth</label>
      <select id="effortSel" ${ro}>${[["low", "Low (fastest, cheapest)"], ["medium", "Medium (recommended)"], ["high", "High (deeper, costs more)"], ["xhigh", "Extra high"], ["max", "Maximum (slowest, most expensive)"]].map(([v, l]) => `<option value="${v}" ${v === s.effort ? "selected" : ""}>${l}</option>`).join("")}</select>
      <label class="q" for="researchSel">Web research</label>
      <select id="researchSel" ${ro}>${[["light", "Light: Micro-niche and Customer avatar only (recommended)"], ["full", "Full: niche, positioning, avatar, offer and ads"], ["off", "Off (cheapest)"]].map(([v, l]) => `<option value="${v}" ${v === s.research ? "selected" : ""}>${l}</option>`).join("")}</select>
      <p class="muted small" style="margin:12px 0 0">Usage is shown under every finished part. Check spending in the Claude Console.</p>
      ${isAdmin() ? `<button class="primary" id="saveSettings" style="margin-top:16px">Save</button>` : ""}
    </section>
    <section class="card">
      <h2 style="margin-top:0">More</h2>
      <p><a href="#/frameworks">Frameworks</a> <span class="muted small">(the instructions Claude follows for each part)</span></p>
      <p style="margin-bottom:0"><a href="#/account">My account and password</a></p>
    </section>`);
  if (!isAdmin()) return;
  if ($("saveKey")) $("saveKey").onclick = () => busy($("saveKey"), async () => {
    const key = $("apiKey").value.trim();
    if (!key) throw new Error("Paste the key first.");
    await api("/api/settings/test-key", { method: "POST", body: { apiKey: key } });
    SETTINGS = await api("/api/settings", { method: "PATCH", body: { apiKey: key } });
    toast("Key saved and working"); route();
  });
  $("testKey").onclick = () => busy($("testKey"), async () => {
    $("keyMsg").textContent = "Testing…";
    try { await api("/api/settings/test-key", { method: "POST", body: {} }); $("keyMsg").innerHTML = `<span class="ok">✓ Claude is connected and working.</span>`; }
    catch (e) { $("keyMsg").innerHTML = `<span class="errtext">${esc(e.message)}</span>`; }
  });
  $("saveSettings").onclick = () => busy($("saveSettings"), async () => {
    await api("/api/settings", { method: "PATCH", body: { model: $("modelSel").value, effort: $("effortSel").value, research: $("researchSel").value } });
    await refreshSettings(); toast("Settings saved");
  });
}

function viewAccount() {
  h(`
    <a href="#/settings" class="back">← Settings</a>
    <h1>My account</h1>
    <section class="card"><p style="margin:0"><b>${esc(ME.name)}</b> · ${esc(ME.email)} · ${isAdmin() ? "Admin" : "Team member"}</p></section>
    <section class="card">
      <h2 style="margin-top:0">Change password</h2>
      <form id="pwForm">
        <label class="q" style="margin-top:0">Current password</label><input type="password" name="current" autocomplete="current-password" required>
        <label class="q">New password <span class="muted small">(at least 8 characters)</span></label><input type="password" name="password" autocomplete="new-password" required minlength="8">
        <button class="primary" type="submit" style="margin-top:16px">Change password</button>
      </form>
    </section>`);
  $("pwForm").onsubmit = (e) => {
    e.preventDefault();
    busy(e.submitter, async () => { await api("/api/me/password", { method: "POST", body: { current: e.target.current.value, password: e.target.password.value } }); toast("Password changed"); e.target.reset(); });
  };
}

// ============================================================ frameworks
async function viewFrameworks(name) {
  const list = await api("/api/frameworks");
  const current = list.find((f) => f.name === name) || list[0];
  const fw = await api(`/api/frameworks/${encodeURIComponent(current.name)}`);
  h(`
    <a href="#/settings" class="back">← Settings</a>
    <h1>Frameworks</h1>
    <p class="muted">The instructions Claude follows for each part. ${isAdmin() ? "Changes are saved on the server and apply to everyone from the next build." : "Only admins can change them."}</p>
    <div class="fw">
      <div class="card fwlist">${list.map((f) => `<a href="#/frameworks/${encodeURIComponent(f.name)}" class="${f.name === current.name ? "active" : ""}"><span>${esc(f.step)}</span>${f.edited ? '<span class="badge done">edited</span>' : ""}</a>`).join("")}</div>
      <div class="card">
        <textarea class="code" id="fw" ${isAdmin() ? "" : "readonly"}>${esc(fw.text)}</textarea>
        ${isAdmin() ? `<div class="row" style="margin-top:10px"><button class="primary" id="saveFw">Save</button>${current.edited ? `<button id="resetFw">Reset to original</button>` : ""}</div>` : ""}
      </div>
    </div>`);
  if (!isAdmin()) return;
  $("saveFw").onclick = () => busy($("saveFw"), async () => { await api(`/api/frameworks/${current.name}`, { method: "PUT", body: { text: $("fw").value } }); toast("Framework saved"); route(); });
  if ($("resetFw")) $("resetFw").onclick = async () => { if (confirm("Discard the changes to this framework?")) { await api(`/api/frameworks/${current.name}`, { method: "DELETE" }); route(); } };
}

// ============================================================ top bar
$("logout").onclick = async () => { await api("/api/logout", { method: "POST" }); ME = null; location.hash = "#/"; boot(); };
document.addEventListener("click", (e) => { if (!$("userMenu").contains(e.target)) $("userMenu").open = false; });
boot();
