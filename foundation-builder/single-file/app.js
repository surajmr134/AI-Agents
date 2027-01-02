"use strict";
/* Foundation Builder — single-file edition.
 * Everything runs in the browser: clients are saved in this browser (IndexedDB),
 * and Claude is called directly with the API key entered in Settings.
 * Source: foundation-builder/single-file/app.js — build with `node single-file/build.mjs`.
 */

// Shown inside the Delivery Tracker's "Build foundation" tab: drop our own logo bar (the tracker already has one).
try { if (window.self !== window.top) document.documentElement.classList.add("embedded"); } catch { document.documentElement.classList.add("embedded"); }

// ============================================================ data
const FRAMEWORKS_DEFAULT = JSON.parse(document.getElementById("data-frameworks").textContent);
const QUESTIONNAIRE = JSON.parse(document.getElementById("data-questionnaire").textContent);
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2026-10-21";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MODELS = ["claude-opus-5-5", "claude-fable-5-2", "claude-sonnet-5-5"];
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

const STEPS = [
  { id: "diagnosis", title: "0. Client diagnosis", file: "01-diagnosis.md", maxSearches: 0,
    task: "Diagnose this client following the framework. Be blunt: the owner needs the truth, not a compliment." },
  { id: "niche", title: "1. Micro-niche", file: "02-micro-niche.md", maxSearches: 20,
    task: "Run the full micro-niche process for this client: categories → subcategories (specific issues) → 6-point scoring with inverse competition → top 3 → one recommendation. Research the market before scoring severity, awareness, competition and paying capacity. End the document with the niche-options block exactly as the framework shows, with nothing after it: the tool shows those 3 options as the cards the client picks from." },
  { id: "positioning", title: "2. Positioning", file: "03-positioning.md", maxSearches: 15,
    task: "Build the 7-petal 'me only' positioning for the chosen micro-niche. Research competitors and the outcomes/timeframes they promise before writing petal 4. Aim for all six petals combined." },
  { id: "avatar", title: "3. Customer avatar (PQFRR)", file: "04-avatar.md", maxSearches: 25,
    task: "Do deep voice-of-customer research for this avatar first (Reddit, Quora, YouTube comments, reviews, forums; India-specific where possible), then build the PQFRR avatar with 10 distinct angles and 11 pm thoughts." },
  { id: "offer", title: "4. Offer", file: "05-offer.md", maxSearches: 12,
    task: "Research competitor offers and prices in this niche, then build the no-brainer offer with the value equation, worked at a deep level." },
  { id: "ads", title: "5. Ad scripts", file: "06-ad-scripts.md", maxSearches: 8,
    task: "Write the full set of 12 ad scripts (3 per awareness stage) in the exact layout from the framework: the plan, every script with its persona table, three hooks, spoken script, production table, thumbnail, shoot note, proof slot, caption and headline, then the testing plan. No two scripts share the same persona, angle, stage and format. Hooks come from the avatar's 11 pm thoughts and voice-of-customer phrases; the offer, guarantee, method and call to action must match the earlier steps exactly." },
  { id: "landing", title: "6. Landing page copy", file: "07-landing-page.md", maxSearches: 0,
    task: "Write the full call-booking landing page copy in the exact output template from the framework." },
  { id: "vsl1", title: "7. VSL 1 script", file: "08-vsl1.md", maxSearches: 0,
    task: "Write the front-end VSL 1 script following the section framework. Make it bold and specific, and keep the promise consistent with the landing page headline." },
  { id: "vsl2", title: "8. VSL 2 script (post-booking)", file: "09-vsl2.md", maxSearches: 0,
    task: "Write the full 20-30 minute post-booking VSL 2 script with slide directions, including the full offer and the investment." },
];
const stepById = (id) => STEPS.find((s) => s.id === id);

// ============================================================ utils
const $app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (s) => (s ? new Date(s).toLocaleString() : "");
const nowIso = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safeName = (s) => String(s).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "foundation";
const $ = (id) => document.getElementById(id);

// Raw HTML inside generated text is displayed as text, never executed.
marked.use({ gfm: true, renderer: { html: (t) => esc(t.text ?? t.raw ?? "") } });
const md = (s) => marked.parse(String(s ?? ""));

function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ============================================================ settings (localStorage)
const SETTINGS_KEY = "fb.settings";
const DEFAULT_SETTINGS = { apiKey: "", model: "claude-opus-5-5", effort: "high", research: true, fallbacks: true, practice: false, formSyncUrl: "", formSyncKey: "" };
function getSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") }; }
  catch { return { ...DEFAULT_SETTINGS }; }
}
function saveSettings(patch) {
  const s = { ...getSettings(), ...patch };
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { alert("This browser blocked saving settings (private window?). They will be lost when you close the tab."); }
  memSettings = s;
  return s;
}
let memSettings = null;
const settings = () => memSettings || (memSettings = getSettings());
// Older versions let Practice mode stay on after a key was added, so nothing real was generated.
// A saved key always means real generation.
if (getSettings().apiKey && getSettings().practice) saveSettings({ practice: false });

/** True when a step holds a usable output. Practice placeholders only count while Practice mode is on. */
// The micro-niche step ends with a machine-readable block of its top 3 options (shown as cards, hidden in the text).
// It is found wherever it sits (a closing line after it no longer hides the options), and a ```json block with the same
// shape counts too.
const NICHE_BLOCK_ALL = /```(?:niche-options|json)[^\n]*\n([\s\S]*?)```/g;
const nicheBlocks = (t) => [...String(t || "").matchAll(NICHE_BLOCK_ALL)].filter((m) => /^```niche-options/.test(m[0]) || (/"options"\s*:/.test(m[1]) && /"problem"\s*:/.test(m[1])));
const visibleText = (t) => { let s = String(t || "").trim(); for (const m of nicheBlocks(s)) s = s.replace(m[0], ""); return s.trim(); };
/** What the micro-niche step's options block holds: null when there is no readable block, { options: [] } when the research gave none. */
function readNicheBlock(st) {
  const blocks = nicheBlocks(st?.output);
  for (const m of blocks.reverse()) {
    let j = null;
    try { j = JSON.parse(m[1]); } catch { try { j = JSON.parse(m[1].replace(/,\s*([\]}])/g, "$1")); } catch { continue; } }
    if (!j || !Array.isArray(j.options)) continue;
    const options = j.options.filter((o) => o && (o.problem || o.label)).slice(0, 5);
    return { recommended: Math.min(Math.max(Number(j.recommended) || 1, 1), Math.max(options.length, 1)), options };
  }
  return null;
}
function nicheOptions(st) {
  const r = readNicheBlock(st);
  return r && r.options.length ? r : null;
}
function hasOutput(st) {
  return !!st?.output?.trim() && (st.model !== "practice" || settings().practice);
}
const isPracticeOutput = (st) => !!st?.output?.trim() && st.model === "practice";

// ============================================================ storage (IndexedDB)
let dbPromise = null;
function db() {
  return (dbPromise ??= new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("This browser does not allow saving data (IndexedDB unavailable). Use Chrome, Edge or Safari outside private mode."));
    const req = indexedDB.open("foundation-builder", 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("projects")) d.createObjectStore("projects", { keyPath: "id" });
      if (!d.objectStoreNames.contains("frameworks")) d.createObjectStore("frameworks", { keyPath: "name" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error("Could not open browser storage: " + (req.error?.message || "unknown error")));
  }));
}
async function idb(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error || new Error("Storage error"));
    tx.onabort = () => reject(tx.error || new Error("Storage aborted (browser storage may be full)"));
  });
}
const localPut = (p) => idb("projects", "readwrite", (s) => s.put(p));
const localDel = (id) => idb("projects", "readwrite", (s) => s.delete(id));
const Store = {
  all: () => idb("projects", "readonly", (s) => s.getAll()),
  get: (id) => idb("projects", "readonly", (s) => s.get(id)),
  put: async (p) => { p.updatedAt = nowIso(); p.updatedBy = Team.me(); p.synced = false; await localPut(p); Team.queuePush(p.id); },
  del: async (id) => { await localDel(id); await Team.remove(id); },
  fwAll: () => idb("frameworks", "readonly", (s) => s.getAll()),
  fwPut: (name, text) => idb("frameworks", "readwrite", (s) => s.put({ name, text, updatedAt: nowIso() })),
  fwDel: (name) => idb("frameworks", "readwrite", (s) => s.delete(name)),
};
async function frameworkText(name) {
  const o = await idb("frameworks", "readonly", (s) => s.get(name));
  return o?.text ?? FRAMEWORKS_DEFAULT[name];
}
const emptyStep = () => ({ status: "idle", output: "", notes: "", approved: false, history: [] });
async function updateProject(id, fn) {
  const p = await Store.get(id);
  if (!p) throw new Error("Client not found");
  fn(p);
  await Store.put(p);
  return p;
}

// ============================================================ team storage (the Delivery Tracker's Google Sheet)
// Every foundation is saved to the team's Google Sheet through the Delivery Tracker's Apps Script, so everyone on the
// team sees the same work. This browser keeps a copy (IndexedDB) for speed and offline use. The connection is the
// one the Delivery Tracker saved (same site, so the same localStorage): nothing to set up here.
const DEVICE = (() => { try { let d = localStorage.getItem("fb.device"); if (!d) { d = uid(); localStorage.setItem("fb.device", d); } return d; } catch { return "this-browser"; } })();
const Team = {
  state: "local", // local (no team connection) | ok | outdated (script not redeployed yet) | offline | error
  error: "", lastSync: null, names: {}, pushing: new Set(), timers: new Map(), listeners: new Set(),
  conn() { try { const c = JSON.parse(localStorage.getItem("dt_conn") || "{}"); return c.url && c.key ? c : null; } catch { return null; } },
  on() { return !!this.conn() && this.state !== "outdated"; },
  meId() { try { return localStorage.getItem("dt_acting") || ""; } catch { return ""; } },
  me() { const id = this.meId(); return this.names[id] || (id ? id : "you"); },
  async loadNames() {
    // Team names come from the Delivery Tracker's own browser copy (IndexedDB "ht_tracker").
    try {
      const d = await new Promise((res) => { const r = indexedDB.open("ht_tracker"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onupgradeneeded = () => { r.transaction.abort(); res(null); }; });
      if (!d || !d.objectStoreNames.contains("kv")) { d?.close(); return; }
      // The tracker keeps one table per entry ("dt_cache:users"); older copies had everything under "dt_cache".
      const read = (k) => new Promise((res) => { const q = d.transaction("kv", "readonly").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
      const users = (await read("dt_cache:users")) || (await read("dt_cache"))?.users;
      d.close();
      for (const u of users || []) if (u?.id) this.names[u.id] = u.shortName || u.name || u.id;
    } catch { /* names are a nicety */ }
  },
  who(name) { return name && name !== "you" ? this.names[name] || (/^USR-\d+$/i.test(name) ? "" : name) : ""; }, // never show a bare "USR-003"
  emit() { for (const l of this.listeners) try { l(); } catch { /* ignore */ } },
  async api(action, body = {}) {
    const c = this.conn(); if (!c) throw new Error("Not connected");
    const r = await fetch(c.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ key: c.key, action, ...body }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "Request failed");
    return j;
  },
  say(m) { return /wrong passcode/i.test(m) ? "Your login has ended. Log in to the Delivery Tracker again." : m; },
  fail(e) {
    const m = this.say(String(e?.message || e));
    if (/unknown action fb/i.test(m)) this.state = "outdated";
    else if (/failed to fetch|networkerror|load failed/i.test(m)) this.state = "offline";
    else { this.state = "error"; this.error = m; }
    this.emit();
  },
  meta(p) {
    const done = STEPS.filter((s) => hasOutput(p.steps?.[s.id])).map((s) => s.id);
    return { done, approved: !!p.approval?.approvedAt, form: !!p.fromForm };
  },
  queuePush(id, delay = 1200) {
    if (!this.conn() || this.state === "outdated") return;
    clearTimeout(this.timers.get(id));
    this.timers.set(id, setTimeout(() => { this.timers.delete(id); this.push(id); }, delay));
    this.emit();
  },
  pending() { return this.timers.size + this.pushing.size; },
  async push(id, force = false) {
    if (this.pushing.has(id)) { this.queuePush(id, 1500); return; }
    const p = await Store.get(id); if (!p) return;
    this.pushing.add(id); this.emit();
    try {
      const body = { project: p, meta: this.meta(p), by: p.updatedBy || this.me() };
      if (!force) body.baseUpdatedAt = p.serverAt || "";
      const r = await this.api("fbPut", force ? { ...body, force: true } : body);
      if (r.conflict) {
        if (!r.project) { // a teammate deleted it after this browser loaded it
          await localDel(id); notice(`${p.name} was deleted by a teammate.`); this.emit(); return;
        }
        // A teammate saved in between: keep the newest version of each part, then save the combined copy.
        const merged = mergeProjects(p, r.project);
        merged.serverAt = r.project.updatedAt;
        await localPut(merged);
        this.pushing.delete(id);
        this.queuePush(id, 50);
        return;
      }
      const cur = await Store.get(id);
      if (cur) { cur.serverAt = r.updatedAt; if (cur.updatedAt === p.updatedAt) cur.synced = true; await localPut(cur); }
      if (this.state !== "ok") { this.state = "ok"; }
    } catch (e) { this.fail(e); }
    finally { this.pushing.delete(id); this.emit(); }
  },
  async remove(id) {
    if (!this.conn() || this.state === "outdated") return;
    try { await this.api("fbDelete", { id, by: this.me() }); } catch (e) { this.fail(e); }
  },
  syncing: null,
  /** Pulls the team's list: newer copies come down, copies only this browser has go up (moves old browser work over). */
  sync({ force = false } = {}) {
    if (!this.conn()) { this.state = "local"; return Promise.resolve(null); }
    if (this.syncing) return this.syncing;
    if (!force && this.lastSync && Date.now() - this.lastSync < 15000) return Promise.resolve(null);
    this.syncing = (async () => {
      let changed = [];
      try {
        if (!Object.keys(this.names).length) await this.loadNames();
        const { items } = await this.api("fbList");
        this.state = "ok"; this.error = "";
        const local = new Map((await Store.all()).map((p) => [p.id, p]));
        const server = new Map(items.map((i) => [i.id, i]));
        for (const it of items) {
          const mine = local.get(it.id);
          if (it.meta?.deleted) {
            if (mine && !(job?.projectId === it.id)) { await localDel(it.id); changed.push(it.id); }
            continue;
          }
          if (job?.projectId === it.id || this.timers.has(it.id) || this.pushing.has(it.id)) continue;
          if (mine && it.updatedAt === mine.serverAt) { // the team copy hasn't changed since this browser last saw it
            if (mine.synced !== true) this.queuePush(it.id, 300);
            continue;
          }
          const { project } = await this.api("fbGet", { id: it.id });
          if (!project) continue;
          if (!mine || mine.synced === true) { project.serverAt = it.updatedAt; project.synced = true; await localPut(project); }
          else { const m = mergeProjects(mine, project); m.serverAt = it.updatedAt; await localPut(m); this.queuePush(it.id, 300); }
          changed.push(it.id);
        }
        // Foundations only this browser has (made before team storage existed, or while offline): upload them.
        const team = (await Store.all()).filter((p) => server.has(p.id));
        for (const p of local.values()) if (!server.has(p.id)) {
          // The same form response, already on the team sheet: nothing was built here, so there is nothing to add.
          if (!built(p) && !p.serverAt && team.some((t) => sameResponse(t, p) && sameAnswers(t, p))) { await localDel(p.id); changed.push(p.id); continue; }
          if (p.serverAt) { await localDel(p.id); changed.push(p.id); } // was on the team sheet, and the row is gone
          else this.queuePush(p.id, 300);
        }
      } catch (e) { this.fail(e); }
      this.lastSync = Date.now(); this.syncing = null; this.emit();
      return changed;
    })();
    return this.syncing;
  },
};
const built = (p) => Object.values(p.steps || {}).some((x) => x?.output || x?.notes) || !!p.extraNotes || !!p.approval;
const sameResponse = (a, b) => !!a.formResponseId && a.formResponseId === b.formResponseId;
const sameAnswers = (a, b) => { const t = (p) => JSON.stringify((p.answers || []).map((x) => x.answer)); return t(a) === t(b); };
/** The client list without spare copies: one form response imported twice shows once, unless work was done in both. Hidden, not deleted. */
function withoutCopies(list) {
  const rank = (p) => `${built(p) ? 1 : 0}${p.updatedAt || ""}${p.id}`;
  return list.filter((p) => built(p) || !list.some((q) => q !== p && sameResponse(p, q) && rank(q) > rank(p)));
}
/** Combines two copies of one foundation: for each step (and the client document) the most recently changed one wins. */
function mergeProjects(a, b) {
  const newer = (x, y) => (String(x?.updatedAt || x?.at || "") >= String(y?.updatedAt || y?.at || "") ? x : y);
  const base = structuredClone(newer(a, b));
  const other = base.updatedAt === a.updatedAt ? b : a;
  for (const id of new Set([...Object.keys(a.steps || {}), ...Object.keys(b.steps || {})])) {
    const x = base.steps?.[id], y = other.steps?.[id];
    if (!x) base.steps[id] = structuredClone(y);
    else if (y && String(y.updatedAt || "") > String(x.updatedAt || "")) base.steps[id] = structuredClone(y);
  }
  if (other.approval?.at && (!base.approval?.at || other.approval.at > base.approval.at)) base.approval = structuredClone(other.approval);
  if (other.doc?.plan?.at && (!base.doc?.plan?.at || other.doc.plan.at > base.doc.plan.at)) { base.doc ??= {}; base.doc.plan = structuredClone(other.doc.plan); }
  for (const k of Object.keys(other.doc?.ext || {})) {
    const x = base.doc?.ext?.[k], y = other.doc.ext[k];
    if (!x || String(y.at || "") > String(x.at || "")) { base.doc ??= {}; base.doc.ext ??= {}; base.doc.ext[k] = structuredClone(y); }
  }
  base.updatedAt = nowIso();
  base.synced = false;
  return base;
}
function teamLine() {
  const c = Team.conn();
  if (!c) return `<span class="sync-dot local"></span><span>Saved in this browser only. <a href="../" target="_top">Log in to the Delivery Tracker</a> so teammates see this work.</span>`;
  if (Team.state === "outdated") return `<span class="sync-dot warn"></span>Team saving is waiting for the Delivery Tracker's script update (Apps Script → Deploy → Manage deployments → New version). Work is saved in this browser and moves to the team sheet automatically after the update.`;
  if (Team.state === "offline") return `<span class="sync-dot warn"></span>Offline. Saved in this browser; it goes to the team sheet when you're back online.`;
  if (Team.state === "error") return `<span class="sync-dot err"></span>Team sheet error: ${esc(Team.error.replace(/\.$/, ""))}. Saved in this browser.`;
  if (Team.pending()) return `<span class="sync-dot busy"></span>Saving to the team sheet…`;
  return `<span class="sync-dot ok"></span>Saved to the team sheet${Team.lastSync ? ` · checked ${new Date(Team.lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}`;
}
Team.listeners.add(() => document.querySelectorAll("[data-team-line]").forEach((el) => { el.innerHTML = teamLine(); }));
let noticeTimer = null;
function notice(text) {
  let el = document.getElementById("toast");
  if (!el) { el = document.createElement("div"); el.id = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = text; el.classList.add("show");
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

// ============================================================ intake
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Which section a question belongs to, including the wording older forms used (oldTitles).
const SECTION_OF = new Map(QUESTIONNAIRE.sections.flatMap((s) => s.questions.flatMap((q) => [q.title, ...(q.oldTitles || [])].map((t) => [norm(t), s.title]))));
/** The separator a pasted or downloaded table uses: tabs (pasted straight from Google Sheets or Excel), semicolons (some Excel setups) or commas. */
function csvDelimiter(text) {
  const line = String(text).split(/\r?\n/).find((l) => l.trim()) || "";
  const count = (ch) => line.split(ch).length - 1;
  const tabs = count("\t"), semis = count(";"), commas = count(",");
  return tabs > 0 && tabs >= commas ? "\t" : semis > commas ? ";" : ",";
}
function parseCsv(text, sep = csvDelimiter(text)) {
  const rows = []; let row = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
/** True when a cell holds one of our questions (the questionnaire's wording, an older wording, or the Google Form's small sub-question). */
const isKnownQuestion = (cell) => { const t = norm(String(cell).replace(/^\s*q?\s*\d+(\.\d+)?[a-z]?[.):]?\s+/i, "")); return t.length > 3 && (SECTION_OF.has(t) || BIG_OF.has(t)); };
const FEW_ANSWERS = 10; // fewer answers than this means the wrong file or the wrong row
const QUESTION_HEAD = /^(question|questions|question text|form question|our question)$/i;
const ANSWER_HEAD = /^(answer|answers|response|responses|client answer|client's answer|clients answer|your answer|reply|value)$/i;
const SKIP_HEAD = /^(timestamp|submitted at|status|q ?no\.?|q\.? ?no\.?|question no\.?|#|no\.?|sr\.? ?no\.?)$/i;
/**
 * Reads a CSV of onboarding answers in either shape:
 * - one client per row (the Google Form's responses sheet): the header row holds the questions;
 * - one question per row (a sheet with Question and Answer columns, e.g. Section | Q No. | Topic | Question | Answer | Status):
 *   the whole file is one client.
 * Title lines above the table are skipped, and the Google Form's small sub-questions are put back under the original question.
 */
function csvToResponses(text) {
  const rows = parseCsv(String(text).replace(/^﻿/, ""));
  if (!rows.length) throw new Error("This CSV is empty. In Google Sheets use File → Download → Comma-separated values (.csv).");
  if (rows.length === 1 && rows[0].length === 1) throw new Error("This doesn't look like a CSV table (only one cell was found). Download the sheet as .csv, or paste the rows straight from the sheet.");
  const cell = (r, c) => String(r?.[c] ?? "").trim();
  const top = rows.slice(0, 30);
  // 1. One question per row, with a header row naming the Question and Answer columns.
  let hi = top.findIndex((r) => r.some((x) => QUESTION_HEAD.test(x.trim())) && r.some((x) => ANSWER_HEAD.test(x.trim())));
  let qCol = -1, aCol = -1, start = 0;
  if (hi >= 0) {
    qCol = rows[hi].findIndex((x) => QUESTION_HEAD.test(x.trim())); aCol = rows[hi].findIndex((x) => ANSWER_HEAD.test(x.trim())); start = hi + 1;
  } else {
    // 2. One question per row without an Answer header: the column that holds our questions, answers in the column with the most text.
    const width = Math.max(...rows.map((r) => r.length));
    const inCol = Array.from({ length: width }, (_, c) => rows.filter((r) => isKnownQuestion(cell(r, c))).length);
    const bestCol = inCol.indexOf(Math.max(...inCol));
    const inRow = Math.max(...top.map((r) => r.filter(isKnownQuestion).length));
    if (inCol[bestCol] >= 3 && inCol[bestCol] > inRow) {
      qCol = bestCol;
      const headRow = top.findIndex((r) => QUESTION_HEAD.test(cell(r, qCol)));
      start = headRow >= 0 ? headRow + 1 : 0;
      const body = rows.slice(start).filter((r) => isKnownQuestion(cell(r, qCol)));
      let most = -1;
      for (let c = 0; c < width; c++) {
        if (c === qCol || (headRow >= 0 && SKIP_HEAD.test(cell(rows[headRow], c)))) continue;
        const vals = body.map((r) => cell(r, c)).filter(Boolean);
        const distinct = new Set(vals).size; // a status column repeats a few words ("Answered", "Left blank")
        const score = vals.reduce((n, v) => n + v.length, 0) * (vals.length && distinct / vals.length > 0.3 ? 1 : 0.1);
        if (score > most) { most = score; aCol = c; }
      }
    }
  }
  if (qCol >= 0 && aCol >= 0) {
    const list = rows.slice(start)
      .map((r) => ({ question: cell(r, qCol), answer: cell(r, aCol) }))
      .filter((a) => a.question && a.answer && !QUESTION_HEAD.test(a.question));
    if (!list.length) throw new Error("Found the Question and Answer columns, but every answer is empty.");
    const answers = withSections(list);
    const name = answers.find((a) => /full name|^name$|your name/i.test(a.question))?.answer;
    return [{ label: name || "Client (one question per row)", answers, layout: "rows" }];
  }
  // 3. One client per row: the header is the row that holds the most of our questions (title lines above it are skipped).
  let head = 0, best = -1;
  top.forEach((r, i) => { const n = r.filter(isKnownQuestion).length; if (n > best) { best = n; head = i; } });
  if (best <= 0) head = 0;
  const header = rows[head], data = rows.slice(head + 1);
  if (!data.length) throw new Error("The CSV needs a header row and at least one response row.");
  const nameCol = header.findIndex((h) => /full name|^name$/i.test(h.trim()));
  return data.map((r, i) => ({
    label: (nameCol >= 0 && r[nameCol]?.trim()) || `Response ${i + 1}`,
    answers: withSections(header
      .map((h, c) => ({ question: h.trim(), answer: cell(r, c) }))
      .filter((a) => a.question && a.answer && !/^timestamp$/i.test(a.question))),
    layout: "columns",
  }));
}
// Sections marked "internal" (e.g. "Working with us") are the agency's own intel: shown in the tool, never sent to Claude.
const INTERNAL_SECTIONS = QUESTIONNAIRE.sections.filter((s) => s.internal);
const INTERNAL_TITLES = new Set(INTERNAL_SECTIONS.flatMap((s) => s.questions.map((q) => norm(q.title))));
const isInternalAnswer = (a) => INTERNAL_TITLES.has(norm(a.question)) || INTERNAL_SECTIONS.some((s) => s.title === a.section);
// ============================================================ Word (.docx) import
/** Reads one file out of a .zip (stored or deflated) using the browser's own decompressor. */
async function unzipEntry(buf, wanted) {
  const v = new DataView(buf); const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This file is not a Word .docx document.");
  let off = v.getUint32(eocd + 16, true); const n = v.getUint16(eocd + 10, true);
  for (let k = 0; k < n; k++) {
    if (v.getUint32(off, true) !== 0x02014b50) break;
    const method = v.getUint16(off + 10, true), csize = v.getUint32(off + 20, true);
    const nlen = v.getUint16(off + 28, true), xlen = v.getUint16(off + 30, true), clen = v.getUint16(off + 32, true), local = v.getUint32(off + 42, true);
    const name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nlen));
    off += 46 + nlen + xlen + clen;
    if (name !== wanted) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = u8.subarray(start, start + csize);
    if (method === 0) return new TextDecoder().decode(data);
    if (method !== 8) throw new Error("This .docx uses an unsupported compression.");
    if (typeof DecompressionStream === "undefined") throw new Error("This browser can't read .docx files. Use a recent Chrome, Edge or Safari.");
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return await new Response(stream).text();
  }
  throw new Error("No document text found in this file. Is it a Word .docx document?");
}
const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
/** Text of a paragraph or cell: text runs, tabs, line breaks and ticked/unticked Word checkboxes. */
function wordText(el) {
  let out = "";
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType !== 1) continue;
      const ln = c.localName;
      if (ln === "t" && c.namespaceURI === W_NS) out += c.textContent;
      else if (ln === "tab" && c.namespaceURI === W_NS) out += "\t";
      else if ((ln === "br" || ln === "cr") && c.namespaceURI === W_NS) out += "\n";
      else if (ln === "p" && c.namespaceURI === W_NS) { if (out && !out.endsWith("\n")) out += "\n"; walk(c); }
      else if (ln === "checkbox") { const ch = [...c.childNodes].find((x) => x.localName === "checked"); const val = ch && [...ch.attributes].find((a) => a.localName === "val")?.value; out += val === "1" || val === "true" ? "☒ " : "☐ "; }
      else if (ln === "delText" || ln === "instrText") continue;
      else walk(c);
    }
  };
  walk(el);
  return out.replace(/[ \t]+\n/g, "\n").trim();
}
/** Flattens the document body into paragraphs (with heading flag) and table rows. */
function wordBlocks(xml) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const body = doc.getElementsByTagNameNS(W_NS, "body")[0];
  if (!body) throw new Error("Could not read this Word document.");
  const blocks = [];
  const visit = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType !== 1 || c.namespaceURI !== W_NS) continue;
      if (c.localName === "p") {
        const text = wordText(c); if (!text) continue;
        const style = c.getElementsByTagNameNS(W_NS, "pStyle")[0]?.getAttributeNS(W_NS, "val") || "";
        blocks.push({ kind: "p", text, heading: /^(heading|title|subtitle)/i.test(style) });
      } else if (c.localName === "tbl") {
        for (const tr of c.childNodes) {
          if (tr.localName !== "tr") continue;
          const cells = [...tr.childNodes].filter((x) => x.localName === "tc").map(wordText);
          const filled = cells.filter(Boolean);
          if (filled.length >= 2) blocks.push({ kind: "row", cells: filled });
          else if (filled.length === 1) for (const line of filled[0].split("\n")) if (line.trim()) blocks.push({ kind: "p", text: line.trim(), heading: false });
        }
      } else if (c.localName === "sdt") {
        const content = [...c.childNodes].find((x) => x.localName === "sdtContent");
        if (content) visit(content);
      }
    }
  };
  visit(body);
  return blocks;
}
const stripQ = (t) => String(t).replace(/^\s*(q(uestion)?\s*\d*\s*[:.)-]|\d{1,3}\s*[.):-])\s*/i, "").replace(/\s*\*\s*$/, "").trim();
/** Finds the questionnaire question a line of text asks, if any (tolerates numbering, a trailing "*" and small edits). */
function matchQuestion(text) {
  const t = norm(stripQ(text));
  if (t.length < 4) return null;
  let best = null, bestScore = 0;
  for (const s of QUESTIONNAIRE.sections) for (const q of s.questions) {
    const qt = norm(q.title);
    if (t === qt) return { q, s };
    const qw = qt.split(" "), tw = new Set(t.split(" "));
    const overlap = qw.filter((w) => tw.has(w)).length / qw.length;
    const lenOk = t.length <= qt.length * 1.4 + 10 && t.length >= qt.length * 0.6;
    const score = (t.startsWith(qt) && t.length <= qt.length + 40) ? 0.99 : lenOk ? overlap : 0;
    if (score > bestScore) { bestScore = score; best = { q, s }; }
  }
  return bestScore >= 0.85 ? best : null;
}
const isSectionTitle = (text) => QUESTIONNAIRE.sections.some((s) => norm(s.title) === norm(text) || norm(s.title).replace(/^\d+ /, "") === norm(stripQ(text)));
const looksLikeQuestion = (text) => text.length <= 400 && !text.includes("\n") && (/\?\s*\*?$/.test(text) || (/:\s*\*?$/.test(text) && text.length <= 200));

/** Turns a filled-in onboarding form saved as Word (.docx) into question/answer pairs, like a CSV row. */
async function docxToResponse(file) {
  if (!/\.docx$/i.test(file.name)) throw new Error(/\.doc$/i.test(file.name) ? "This is an old-style .doc file. Open it in Word and use File → Save As → Word Document (.docx), then upload that." : "Choose a Word document (.docx).");
  const blocks = wordBlocks(await unzipEntry(await file.arrayBuffer(), "word/document.xml"));
  const pairs = []; let cur = null; const intro = [];
  // A document laid out on our own questionnaire: only our questions start a new answer, so a client's
  // answer that contains a question ("Will this work for me?") stays part of that answer.
  const ourForm = blocks.filter((b) => b.kind === "p" && matchQuestion(b.text)).length >= 5;
  const push = () => { if (cur && cur.lines.join("").trim()) pairs.push(cur); cur = null; };
  for (const b of blocks) {
    if (b.kind === "row") {
      push();
      const m = matchQuestion(b.cells[0]);
      if (m || looksLikeQuestion(b.cells[0]) || b.cells[0].length <= 120) pairs.push({ m, question: stripQ(b.cells[0]), lines: [b.cells.slice(1).join("\n")] });
      else (cur ? cur.lines : intro).push(b.cells.join(" | "));
      continue;
    }
    if (isSectionTitle(b.text)) { push(); continue; }
    // "Question? Answer" or "Question: Answer" written on one line.
    const text = b.text.replace(/\s*\*\s*$/, "");
    const whole = matchQuestion(text);
    if (whole && norm(stripQ(text)).length <= norm(whole.q.title).length + 3) { push(); cur = { m: whole, question: stripQ(text), lines: [] }; continue; }
    let inline = null;
    for (const mm of text.slice(0, 400).matchAll(/[?:]\s+(?=\S)/g)) {
      const q = text.slice(0, mm.index + 1);
      const nq = norm(stripQ(q));
      const hit = matchQuestion(q) || (nq.length >= 15 ? QUESTIONNAIRE.sections.flatMap((s) => s.questions.map((x) => ({ q: x, s }))).find((x) => norm(x.q.title).startsWith(nq)) : null);
      if (hit) { inline = { m: hit, question: stripQ(q), rest: text.slice(mm.index + mm[0].length).trim() }; break; }
    }
    if (inline) { push(); pairs.push({ m: inline.m, question: inline.question, lines: [inline.rest] }); continue; }
    if (whole) { push(); cur = { m: whole, question: stripQ(text), lines: [] }; continue; }
    const insideAnswer = cur && (!cur.lines.length || (ourForm && cur.m));
    if (!insideAnswer && looksLikeQuestion(b.text) && !b.text.startsWith("☒") && !b.text.startsWith("☐")) { push(); cur = { m: null, question: stripQ(b.text).replace(/:\s*$/, ""), lines: [] }; continue; }
    if (b.heading) { push(); continue; }
    (cur ? cur.lines : pairs.length ? pairs[pairs.length - 1].lines : intro).push(b.text);
  }
  push();
  // Ticked Word checkboxes: keep only the ticked options when any are ticked.
  const tidy = (t) => { const ls = t.split("\n"); return ls.some((l) => l.startsWith("☒")) ? ls.filter((l) => !l.startsWith("☐")).map((l) => l.replace(/^☒\s*/, "")).join(", ") : t; };
  const answers = []; const seen = new Map();
  for (const p of pairs) {
    const answer = tidy(p.lines.join("\n").trim()); if (!answer) continue;
    const question = p.m ? p.m.q.title : p.question;
    const key = norm(question);
    if (seen.has(key)) { seen.get(key).answer += "\n" + answer; continue; }
    const a = p.m ? { question, answer, section: p.m.s.title } : { question, answer };
    seen.set(key, a); answers.push(a);
  }
  const fullText = blocks.map((b) => (b.kind === "row" ? b.cells.join(" | ") : b.text)).join("\n");
  const questions = answers.length;
  if (!answers.length && fullText.trim()) answers.push({ question: "Onboarding document (full text)", answer: fullText.trim() });
  else if (intro.join("").trim()) answers.unshift({ question: "Onboarding document (text before the first question)", answer: intro.join("\n").trim() });
  const nameA = answers.find((a) => /full name|^your name|^name$/i.test(a.question));
  return { label: nameA?.answer.split("\n")[0].trim() || file.name.replace(/\.docx$/i, ""), answers, questions, matched: answers.filter((a) => a.section).length };
}

function intakeToMarkdown(answers, extraNotes) {
  const groups = new Map();
  for (const a of (answers || []).filter((x) => !isInternalAnswer(x))) {
    const key = a.section || "Other answers";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  let out = "";
  for (const [section, items] of groups) {
    out += `### ${section}\n\n`;
    for (const a of items) out += `**Q: ${a.question}**\n${a.answer}\n\n`;
  }
  if ((extraNotes || "").trim()) out += `### Additional notes from the agency (call notes, transcripts, DMs, etc.)\n\n${extraNotes.trim()}\n`;
  return out || "(No intake provided.)";
}

// ============================================================ prompt assembly
async function buildPrompt(project, step, feedback) {
  const system = `${await frameworkText("00-core.md")}\n\n---\n\n${await frameworkText(step.file)}`;
  const idx = STEPS.findIndex((s) => s.id === step.id);
  let context = `# Client: ${project.name}\n\n## Onboarding answers\n\n${intakeToMarkdown(project.answers, project.extraNotes)}\n`;
  const earlier = STEPS.slice(0, idx);
  if (earlier.length) {
    context += `\n---\n\n# Foundation so far (earlier steps)\n\nWhere the owner has written decisions or corrections for a step, they override that step's recommendations.\n`;
    for (const s of earlier) {
      const st = project.steps[s.id];
      context += `\n\n<step name="${s.title}">\n`;
      if (st?.notes?.trim()) context += `<owner_decisions>\n${st.notes.trim()}\n</owner_decisions>\n`;
      context += hasOutput(st) ? `<output>\n${visibleText(st.output)}\n</output>\n` : `<output>(not generated)</output>\n`;
      context += `</step>`;
    }
  }
  if (idx > STEPS.findIndex((s) => s.id === "niche") && project.approval?.approvedAt) context += `\n\n${approvalBlock(project.approval)}\n`;
  let instruction = `# Your task now: ${step.title}\n\n${step.task}\n`;
  const own = project.steps[step.id];
  if (own?.notes?.trim()) instruction += `\n## The owner's notes for this step (follow them)\n${own.notes.trim()}\n`;
  if (feedback?.trim() && hasOutput(own)) {
    instruction += `\n## Revision request\nYou already wrote a version of this step (below). The owner wants it revised. Produce the complete revised deliverable (not a diff), keeping what was good and fixing what the feedback asks for.\n\n<previous_version>\n${own.output.trim()}\n</previous_version>\n\n<owner_feedback>\n${feedback.trim()}\n</owner_feedback>\n`;
  } else if (feedback?.trim()) {
    instruction += `\n## Extra direction from the owner\n${feedback.trim()}\n`;
  }
  instruction += `\nOutput only the finished Markdown deliverable, starting with its top-level heading.`;
  return { system, context, instruction };
}

function approvalBlock(a) {
  return `<client_approved_niche>\nThe client approved this micro-niche on ${a.approvedAt.slice(0, 10)}. It overrides the micro-niche step's recommendation: build everything for exactly this problem and this avatar.\nProblem: ${a.problem}\nAvatar: ${a.avatar}${a.label ? `\nNiche: ${a.label}` : ""}${a.note?.trim() ? `\nClient's comments: ${a.note.trim()}` : ""}\n</client_approved_niche>`;
}

// ============================================================ Claude API (direct from the browser, streaming)
class ApiError extends Error {
  constructor(message, { status = 0, type = "", retryable = false, retryAfter = 0 } = {}) {
    super(message); this.status = status; this.type = type; this.retryable = retryable; this.retryAfter = retryAfter;
  }
}
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504, 529]);
const RETRYABLE_TYPES = new Set(["overloaded_error", "api_error", "rate_limit_error", "timeout_error"]);

function friendlyError(status, type, message) {
  if (status === 401 || type === "authentication_error") return "Your API key was rejected. Check it in Settings.";
  if (status === 403 || type === "permission_error") return `The API key doesn't have permission for this request: ${message}`;
  if (status === 404 || type === "not_found_error") return `Not found (check the model name in Settings): ${message}`;
  if (status === 413) return "The request is too large. Shorten the extra notes or intake.";
  if (/credit balance|billing/i.test(message)) return `Billing issue on your Anthropic account: ${message}`;
  return message || `Request failed (HTTP ${status})`;
}

/** One streaming request. Returns the reconstructed message (content blocks, stop reason, usage). */
async function streamOnce(body, cb) {
  const s = settings();
  const headers = {
    "content-type": "application/json",
    "x-api-key": s.apiKey,
    "anthropic-version": API_VERSION,
    "anthropic-dangerous-direct-browser-access": "true",
  };
  if (body.fallbacks) headers["anthropic-beta"] = FALLBACK_BETA;
  let res;
  try {
    res = await fetch(API_URL, { method: "POST", headers, body: JSON.stringify(body), signal: cb.signal });
  } catch (e) {
    if (cb.signal.aborted) throw e;
    throw new ApiError("Could not reach the Anthropic API. Check your internet connection.", { retryable: true });
  }
  if (!res.ok) {
    let type = "", message = "";
    try { const j = await res.json(); type = j?.error?.type || ""; message = j?.error?.message || ""; } catch { /* not JSON */ }
    const retryAfter = Number(res.headers.get("retry-after")) || 0;
    throw new ApiError(friendlyError(res.status, type, message), { status: res.status, type, retryable: RETRYABLE_STATUS.has(res.status), retryAfter });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const blocks = [];
  const msg = { model: body.model, stop_reason: null, stop_details: null, usage: {} };
  let finished = false;

  const handle = (ev) => {
    switch (ev.type) {
      case "message_start":
        msg.model = ev.message?.model || msg.model;
        Object.assign(msg.usage, ev.message?.usage || {});
        break;
      case "content_block_start": {
        const b = { ...ev.content_block };
        if (b.type === "server_tool_use" || b.type === "tool_use") b._json = "";
        if (b.type === "text") { b.text = b.text || ""; cb.onStatus("Writing…"); }
        if (b.type === "thinking") { b.thinking = b.thinking || ""; cb.onStatus("Thinking…"); }
        blocks[ev.index] = b;
        break;
      }
      case "content_block_delta": {
        const b = blocks[ev.index]; const d = ev.delta || {};
        if (!b) break;
        if (d.type === "text_delta") { b.text += d.text; cb.onText(d.text); }
        else if (d.type === "thinking_delta") { b.thinking += d.thinking; cb.onThinking(d.thinking); }
        else if (d.type === "signature_delta") b.signature = d.signature;
        else if (d.type === "input_json_delta") b._json += d.partial_json;
        else if (d.type === "citations_delta") (b.citations ||= []).push(d.citation);
        break;
      }
      case "content_block_stop": {
        const b = blocks[ev.index];
        if (b && b._json !== undefined) {
          try { b.input = b._json ? JSON.parse(b._json) : (b.input || {}); } catch { b.input = b.input || {}; }
          delete b._json;
          if (b.type === "server_tool_use" && b.name === "web_search" && b.input?.query) cb.onStatus(`Researching: ${b.input.query}`);
        }
        break;
      }
      case "message_delta":
        if (ev.delta?.stop_reason) msg.stop_reason = ev.delta.stop_reason;
        if (ev.delta?.stop_details) msg.stop_details = ev.delta.stop_details;
        Object.assign(msg.usage, ev.usage || {});
        break;
      case "message_stop":
        finished = true;
        break;
      case "error": {
        const type = ev.error?.type || "api_error";
        throw new ApiError(friendlyError(0, type, ev.error?.message || "Stream error"), { type, retryable: RETRYABLE_TYPES.has(type) });
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (!data) continue;
        let ev; try { ev = JSON.parse(data); } catch { continue; }
        handle(ev);
      }
    }
  } catch (e) {
    if (cb.signal.aborted || e instanceof ApiError) throw e;
    throw new ApiError("The connection dropped while Claude was writing.", { retryable: true });
  }
  if (!finished) throw new ApiError("The connection closed before Claude finished.", { retryable: true });

  // Clean blocks so they can be sent back unchanged on a paused turn.
  const content = blocks.filter(Boolean).map((b) => {
    const c = { ...b };
    for (const k of Object.keys(c)) if (c[k] === null || c[k] === undefined) delete c[k];
    if (c.type === "text" && Array.isArray(c.citations) && !c.citations.length) delete c.citations;
    return c;
  });
  return { ...msg, content };
}

/** Drops any preamble before the deliverable's first top-level heading. */
function cleanOutput(text) {
  const t = String(text).trim();
  const i = t.search(/^# /m);
  return i > 0 ? t.slice(i) : t;
}

/** Runs one step: streaming, adaptive thinking, web search, refusal fallback, retries, pause/resume. */
async function runClaude(prompt, maxSearches, cb) {
  const s = settings();
  if (s.practice) return practiceRun(prompt, cb);
  if (!s.apiKey) throw new ApiError("Add your Anthropic API key in Settings first.");

  const useSearch = s.research && maxSearches > 0;
  const messages = [{
    role: "user",
    content: [
      { type: "text", text: prompt.context, cache_control: { type: "ephemeral" } },
      { type: "text", text: prompt.instruction },
    ],
  }];
  let finalText = "";
  let reasoning = "";
  const sources = new Map();
  const usage = { input: 0, output: 0, searches: 0 };
  let servedBy = s.model;
  let useFallbacks = s.fallbacks;

  for (let turn = 0; turn < 10; turn++) {
    const body = {
      model: s.model,
      max_tokens: 64000,
      stream: true,
      thinking: { type: "adaptive", display: "summarized" },
      output_config: { effort: s.effort },
      system: [{ type: "text", text: prompt.system, cache_control: { type: "ephemeral" } }],
      messages,
    };
    if (useSearch) body.tools = [{ type: "web_search_20260209", name: "web_search", max_uses: maxSearches, user_location: { type: "approximate", country: "IN" } }];
    if (useFallbacks) body.fallbacks = "default";

    let msg;
    for (let attempt = 0; ; attempt++) {
      try {
        msg = await streamOnce(body, cb);
        break;
      } catch (e) {
        if (cb.signal.aborted) throw new Error("Stopped.");
        // Account without the fallback beta: retry once without it, and remember.
        if (e.status === 400 && useFallbacks && /fallback/i.test(e.message)) {
          useFallbacks = false; delete body.fallbacks; saveSettings({ fallbacks: false });
          cb.onReset(finalText); attempt--; continue;
        }
        if (e.status === 400 && /web.?search/i.test(e.message)) {
          throw new ApiError(`Web search was refused by the API: ${e.message}. Enable web search for your organisation in the Claude Console (Settings → Privacy/Features), or turn off "Web research" in this app's Settings.`);
        }
        if (!e.retryable || attempt >= 4) throw e;
        const wait = Math.max(e.retryAfter * 1000, [3000, 8000, 15000, 30000][attempt]);
        cb.onStatus(`${e.message} Retrying in ${Math.round(wait / 1000)}s…`);
        cb.onReset(finalText);
        await sleep(wait);
        if (cb.signal.aborted) throw new Error("Stopped.");
      }
    }

    servedBy = msg.model || servedBy;
    const u = msg.usage || {};
    usage.input += (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    usage.output += u.output_tokens || 0;
    usage.searches += u.server_tool_use?.web_search_requests || 0;

    for (const b of msg.content) {
      if (b.type === "text") finalText += b.text;
      else if (b.type === "thinking" && b.thinking) reasoning += (reasoning ? "\n\n" : "") + b.thinking;
      else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
        for (const r of b.content) if (r.type === "web_search_result" && r.url) sources.set(r.url, r.title || r.url);
      }
    }

    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      cb.onStatus("Continuing research…");
      continue;
    }
    if (msg.stop_reason === "refusal") {
      throw new ApiError("Claude declined this request" + (msg.stop_details?.explanation ? `: ${msg.stop_details.explanation}` : ". Try rewording the extra direction or intake."));
    }
    if (msg.stop_reason === "max_tokens") {
      finalText += "\n\n> ⚠️ Output hit the length limit and may be cut off. Regenerate with feedback asking for a tighter version.";
    }
    break;
  }

  return { text: cleanOutput(finalText), reasoning, sources: [...sources].map(([url, title]) => ({ url, title })), usage, model: servedBy };
}

async function practiceRun(prompt, cb) {
  const title = prompt.instruction.match(/^# Your task now: (.*)$/m)?.[1] ?? "Step";
  const body = `# ${title} (practice output)\n\nThis is placeholder text because **Practice mode** is on in Settings. Turn it off and add your API key to generate the real foundation.\n\n## Example table\n\n| Item | Score |\n|---|---|\n| One | **9** |\n| Two | 7 |\n\n- Bullet with **bold** and _italic_\n- Second bullet\n\n## Open questions & assumptions\n\n- The prompt for this step was ${Math.round((prompt.system.length + prompt.context.length + prompt.instruction.length) / 1000)}k characters long.\n`;
  let out = body;
  if (/Write only the niche-options block/.test(prompt.instruction)) out = '```niche-options\n' + JSON.stringify({ recommended: 2, options: [1, 2, 3].map((n) => ({ label: `Practice niche ${n}`, problem: `Practice problem ${n}`, avatar: `Practice avatar ${n}`, statement: `I help practice ${n}`, why: `Practice reason ${n}`, score: 50 - n })) }) + '\n```';
  else if (/Part 1, the business foundation/.test(prompt.instruction)) out = JSON.stringify({
    tagline: "Practice: I help new mothers in Pune get back to their pre-pregnancy energy in 90 days",
    niche: { statement: "Practice: I help first-time mothers in Pune get their energy back after delivery", problem: "Practice problem: low energy and weight gain after pregnancy", avatar: "Practice avatar: first-time mothers, 6-18 months after delivery, working from home",
      why: ["Practice reason: she lived it herself.", "Practice reason: mothers here already ask her for help."], notFor: "Practice: mothers who want a 10-day crash diet." },
    positioning: { statement: "Practice statement: I am the only postnatal coach who helps new mothers regain energy in 90 days without crash diets.",
      petals: ["Who", "Problem", "Method", "Outcome", "Without", "Stage", "Only you"].map((n) => ({ name: n, text: `Practice ${n.toLowerCase()} petal text` })) },
    offer: { name: "Practice Offer", promise: "Practice promise in one sentence.", price: "₹24,999", includes: ["12 weekly calls", "Meal plan", "WhatsApp support"], bonuses: ["Recipe book"], guarantee: "Practice guarantee." },
    idealClient: { snapshot: "Practice: a first-time mother who can't find an hour for herself.", pains: ["Practice pain one", "Practice pain two", "Practice pain three"], tried: ["Practice: gym membership", "Practice: YouTube workouts"], wants: "Practice: to feel like herself again.", words: ["Practice: I'm tired all the time"] },
    mechanism: { name: "The Practice Method", summary: "Practice summary of the mechanism.", steps: [{ name: "Reset", text: "Practice step" }, { name: "Rebuild", text: "Practice step" }, { name: "Sustain", text: "Practice step" }] },
    needFromYou: ["Practice: two client testimonials"],
  });
  else if (/^# Your task now: 1\. Micro-niche/m.test(prompt.instruction)) out = body + '\n```niche-options\n' + JSON.stringify({ recommended: 1, options: [1, 2, 3].map((n) => ({ label: `Practice niche ${n}`, problem: `Practice problem ${n}`, avatar: `Practice avatar ${n}`, statement: `I help practice ${n}`, why: `Practice reason ${n}`, score: 50 - n })) }) + "\n```\n";
  cb.onStatus("Researching: practice query");
  cb.onThinking("Practice reasoning summary.");
  for (const chunk of out.match(/[\s\S]{1,40}/g) || []) {
    if (cb.signal.aborted) throw new Error("Stopped.");
    await sleep(12);
    cb.onText(chunk);
  }
  return { text: out.trim(), reasoning: "Practice reasoning summary.", sources: [{ title: "Example source", url: "https://example.com" }], usage: { input: 0, output: 0, searches: 0 }, model: "practice" };
}

// ============================================================ jobs (one generation at a time, survives page navigation)
let job = null; // { projectId, step, queue, text, thinking, status, abort, listeners }

function missingPrereqs(p, stepId) {
  const idx = STEPS.findIndex((s) => s.id === stepId);
  return STEPS.slice(0, idx).filter((s) => !hasOutput(p.steps[s.id])).map((s) => s.title);
}

function emitJob(type, data) { if (job) for (const l of job.listeners) l(type, data); }

async function startJob(projectId, steps, feedback) {
  if (job) throw new Error("A step is already running. Wait for it or stop it first.");
  if (clientJob) throw new Error("The client document is being written. Wait for it or stop it first.");
  job = { projectId, step: steps[0], queue: [...steps], text: "", thinking: "", status: "Starting…", abort: new AbortController(), listeners: new Set() };
  const j = job;
  (async () => {
    let first = true;
    while (j.queue.length && !j.abort.signal.aborted) {
      const stepId = j.queue.shift();
      const def = stepById(stepId);
      j.step = stepId; j.text = ""; j.thinking = ""; j.status = "Starting…";
      emitJob("step", stepId);
      try {
        const project = await updateProject(projectId, (p) => {
          p.steps[stepId] ??= emptyStep();
          Object.assign(p.steps[stepId], { status: "running", error: "", runOn: DEVICE, runAt: nowIso(), runBy: Team.me() });
        });
        const prompt = await buildPrompt(project, def, first ? feedback : "");
        const result = await runClaude(prompt, def.maxSearches, {
          signal: j.abort.signal,
          onStatus: (m) => { j.status = m; emitJob("status", m); },
          onText: (d) => { j.text += d; emitJob("text", d); },
          onThinking: (d) => { j.thinking += d; emitJob("thinking", d); },
          onReset: (t) => { j.text = t; emitJob("reset", t); },
        });
        if (!result.text.trim()) throw new Error("Claude returned an empty answer. Try again.");
        await updateProject(projectId, (p) => {
          const st = p.steps[stepId] ??= emptyStep();
          if (st.output) st.history.push({ output: st.output, at: st.updatedAt || nowIso(), model: st.model || "", ...(first && feedback ? { feedback } : {}) });
          st.history = st.history.slice(-10);
          if (first && feedback?.trim() && st.output) (st.changes ??= []).push({ text: feedback.trim(), at: nowIso(), by: Team.me() });
          Object.assign(st, { output: result.text, reasoning: result.reasoning, sources: result.sources, usage: result.usage, model: result.model, status: "done", approved: false, error: "", updatedAt: nowIso(), by: Team.me() });
        });
        emitJob("done", stepId);
      } catch (e) {
        const msg = j.abort.signal.aborted ? "Stopped." : (e?.message || String(e));
        try {
          await updateProject(projectId, (p) => {
            const st = p.steps[stepId] ??= emptyStep();
            st.status = st.output ? "done" : "error"; st.error = msg;
          });
        } catch { /* project deleted meanwhile */ }
        emitJob("error", msg);
        break;
      }
      first = false;
    }
    job = null;
    for (const l of j.listeners) l("idle", null);
  })();
}

function stopJob() { if (job) { job.queue = []; job.abort.abort(); } }
window.addEventListener("beforeunload", (e) => { if (job || clientJob) { e.preventDefault(); e.returnValue = ""; } });

// ============================================================ export: Markdown and .docx (built in the browser, no library)
function projectToMarkdown(p, only) {
  const parts = STEPS
    .filter((s) => (!only || only.includes(s.id)) && hasOutput(p.steps[s.id]))
    .map((s) => visibleText(p.steps[s.id].output).replace(/^(#{1,5}) /gm, "#$1 "));
  return `# Foundation: ${p.name}\n\n_Generated ${nowIso().slice(0, 10)}_\n\n${parts.join("\n\n---\n\n")}\n`;
}

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** Minimal ZIP writer (stored, no compression) — enough for a .docx package. */
function zip(files) {
  const enc = new TextEncoder();
  const chunks = []; const central = []; let offset = 0;
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const [name, content] of files) {
    const nameB = enc.encode(name); const data = enc.encode(content); const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true); local.setUint16(12, dosDate, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, nameB.length, true); local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), nameB, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true);
    cen.setUint16(12, dosTime, true); cen.setUint16(14, dosDate, true); cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameB.length, true); cen.setUint16(30, 0, true); cen.setUint16(32, 0, true); cen.setUint16(34, 0, true); cen.setUint16(36, 0, true); cen.setUint32(38, 0, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cenSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

const xml = (s) => String(s ?? "")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const decodeEntities = (s) => String(s ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function markdownToDocx(markdown) {
  const links = [];
  const run = (text, st = {}) => {
    if (!text) return "";
    // Child order inside w:rPr matters to Word: rStyle, rFonts, b, i.
    const rpr = (st.link ? '<w:rStyle w:val="Hyperlink"/>' : "") + (st.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : "") + (st.bold ? "<w:b/>" : "") + (st.italic ? "<w:i/>" : "");
    return String(text).split("\n").map((line, i) => (i ? "<w:r><w:br/></w:r>" : "") + (line ? `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(line)}</w:t></w:r>` : "")).join("");
  };
  const inline = (tokens, st = {}) => (tokens || []).map((t) => {
    switch (t.type) {
      case "strong": return inline(t.tokens, { ...st, bold: true });
      case "em": return inline(t.tokens, { ...st, italic: true });
      case "del": return inline(t.tokens, st);
      case "codespan": return run(decodeEntities(t.text), { ...st, code: true });
      case "br": return "<w:r><w:br/></w:r>";
      case "link": {
        if (!/^https?:\/\//i.test(t.href || "")) return inline(t.tokens, st);
        links.push(t.href);
        return `<w:hyperlink r:id="rIdLink${links.length}">${inline(t.tokens, { ...st, link: true })}</w:hyperlink>`;
      }
      case "text": return t.tokens?.length ? inline(t.tokens, st) : run(decodeEntities(t.text), st);
      case "escape": return run(decodeEntities(t.text), st);
      case "html": return run(t.text, st);
      default: return run(decodeEntities(t.text ?? t.raw ?? ""), st);
    }
  }).join("");
  let quoteDepth = 0;
  const para = (content, ppr = "") => {
    if (quoteDepth && !/<w:(ind|numPr)\b/.test(ppr)) ppr += `<w:ind w:left="${567 * quoteDepth}"/>`; // w:ind comes last in w:pPr
    return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${content}</w:p>`;
  };

  const blocks = (tokens, level = 0) => tokens.map((t) => {
    switch (t.type) {
      case "heading": return para(inline(t.tokens), `<w:pStyle w:val="Heading${Math.min(t.depth, 4)}"/>`);
      case "paragraph": return para(inline(t.tokens));
      case "text": return para(t.tokens ? inline(t.tokens) : run(decodeEntities(t.text)));
      case "space": return "";
      case "hr": return para('<w:r><w:br w:type="page"/></w:r>');
      case "code": return para(run(t.text, { code: true }), '<w:shd w:val="clear" w:color="auto" w:fill="F4F6F8"/>');
      case "blockquote": { quoteDepth++; const out = blocks(t.tokens, level); quoteDepth--; return out; }
      case "list": {
        let n = Number(t.start) || 1;
        return t.items.map((item) => {
          const [first, ...rest] = item.tokens;
          const inlineFirst = first && (first.type === "text" || first.type === "paragraph");
          const prefix = t.ordered ? run(`${n++}. `) : "";
          const task = item.task ? run(item.checked ? "☑ " : "☐ ") : "";
          const ppr = t.ordered
            ? `<w:ind w:left="${360 * (level + 1) + 360}" w:hanging="360"/>`
            : `<w:numPr><w:ilvl w:val="${Math.min(level, 3)}"/><w:numId w:val="1"/></w:numPr>`;
          const head = para(prefix + task + (inlineFirst ? (first.tokens ? inline(first.tokens) : run(decodeEntities(first.text))) : ""), ppr);
          return head + blocks(inlineFirst ? rest : item.tokens, level + 1);
        }).join("");
      }
      case "table": {
        const cols = t.header.length;
        const w = Math.floor(9000 / Math.max(cols, 1));
        const cell = (c, head) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF1F6"/>' : ""}</w:tcPr>${para(inline(c.tokens, head ? { bold: true } : {}))}</w:tc>`;
        const row = (cells, head) => `<w:tr>${head ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cells.map((c) => cell(c, head)).join("")}${"<w:tc><w:p/></w:tc>".repeat(Math.max(0, cols - cells.length))}</w:tr>`;
        return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(cols)}</w:tblGrid>${row(t.header, true)}${t.rows.map((r) => row(r.slice(0, cols), false)).join("")}</w:tbl>${para("")}`;
      }
      case "html": return para(run(t.text));
      default: return t.text ? para(run(decodeEntities(t.text))) : "";
    }
  }).join("");

  const body = blocks(marked.lexer(markdown)) || para("");
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const heading = (n, size, before) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="1F2A44"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1, 36, 360)}${heading(2, 30, 300)}${heading(3, 26, 240)}${heading(4, 23, 200)}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="2F5BEA"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/><w:left w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/><w:right w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/></w:tblBorders><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const lvl = (i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${["•", "◦", "▪", "•"][i]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 + 360 * i}" w:hanging="360"/></w:pPr></w:lvl>`;
  const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2, 3].map(lvl).join("")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${links.map((href, i) => `<Relationship Id="rIdLink${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xml(href)}" TargetMode="External"/>`).join("")}</Relationships>`;
  return zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ["word/document.xml", document],
    ["word/styles.xml", styles],
    ["word/numbering.xml", numbering],
    ["word/_rels/document.xml.rels", rels],
  ]);
}

async function exportProject(id, fmt, only) {
  const p = await Store.get(id);
  const content = projectToMarkdown(p, only);
  const base = `${safeName(p.name)}-foundation${only?.length === 1 ? "-" + only[0] : ""}`;
  if (fmt === "md") download(`${base}.md`, content, "text/markdown");
  else download(`${base}.docx`, markdownToDocx(content));
}

// ============================================================ questionnaire exports (Markdown + Google Apps Script)
const TYPE_LABEL = { short: "Short answer", paragraph: "Paragraph", email: "Short answer (email validation)", choice: "Multiple choice", checkbox: "Checkboxes", dropdown: "Dropdown", scale: "Linear scale" };
function questionnaireMarkdown(q = QUESTIONNAIRE) {
  let out = `# ${q.title}\n\n${q.description}\n\n> Field types match Google Forms. Each numbered section is its own Form section (page break).\n\n`;
  let n = 0;
  for (const s of q.sections) {
    out += `## ${s.title}\n\n_${s.description}_\n\n${s.internal ? "> Agency intel only: these answers appear under Client intel in the tool and are never used to generate the foundation.\n\n" : ""}| # | Question | Type | Required | Options |\n|---|---|---|---|---|\n`;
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

// ============================================================ Google Form sync (responses flow in automatically)
const FORM_SYNC_SCRIPT = JSON.parse(document.getElementById("data-form-sync").textContent);
const SYNC_STATE_KEY = "fb.formSync";
const syncState = () => { try { return { seen: {}, ...JSON.parse(localStorage.getItem(SYNC_STATE_KEY) || "{}") }; } catch { return { seen: {} }; } };
const saveSyncState = (st) => { try { localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(st)); } catch { /* private window */ } };
const oldFormSyncOn = () => { const s = settings(); return !!(s.formSyncUrl && s.formSyncKey); };
const formSyncOn = () => oldFormSyncOn() || !!Team.conn();
// The Google Form words questions differently and asks big ones as several sub-questions ("2.1a. ..."): the answers are put
// back under the original question.
const noNumber = (t) => String(t).replace(/^\d+\.\d+[a-z]?\.?\s+/, "");
const BIG_OF = new Map(QUESTIONNAIRE.sections.flatMap((s) => s.questions).flatMap((q) => (q.small || []).map((t) => [norm(t), q])));
function joinSmall(list) {
  const out = [], at = new Map();
  for (const a of list) {
    const q = BIG_OF.get(norm(noNumber(a.question)));
    if (!q) { out.push(a); continue; }
    if (!at.has(q)) { at.set(q, []); out.push({ question: q.title, parts: at.get(q) }); }
    const question = noNumber(a.question);
    at.get(q).push({ question, answer: a.answer, first: norm(question) === norm(q.small[0]) });
  }
  // Only the first small question answered: the older form's one big answer, or a complete answer by itself.
  return out.map((a) => !a.parts ? a : { question: a.question, answer: a.parts.length === 1 && a.parts[0].first ? a.parts[0].answer : a.parts.map((p) => p.question + "\n" + p.answer).join("\n\n") });
}
const withSections = (list) => joinSmall(list).map((a) => { const section = SECTION_OF.get(norm(a.question)); return section ? { question: a.question, answer: a.answer, section } : { question: a.question, answer: a.answer }; });
const emailOf = (answers) => (answers || []).find((a) => /^email/i.test(a.question))?.answer?.trim().toLowerCase() || "";

async function fetchFormResponses(url, key) {
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) throw new Error("The Web app URL should start with https://script.google.com/macros/s/…");
  let res;
  // text/plain keeps this a "simple" request, which Google Apps Script web apps accept from any page.
  try { res = await fetch(url, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ key }), redirect: "follow" }); }
  catch (e) { throw new Error("Could not reach the Google script. Check the Web app URL, and that the deployment's access is set to Anyone."); }
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { throw new Error(/<html/i.test(text) ? "Google returned a sign-in or error page. Redeploy the script with Who has access: Anyone, and use the Web app URL ending in /exec." : "The Google script sent back something unexpected."); }
  if (!data.ok) throw new Error(data.error || "The Google script refused the request.");
  return data;
}

/** All form responses. The Delivery Tracker's own script sends them to everyone who is logged in, with nothing to set up.
 * The form's older sync script (a link and key saved in one browser) is read only without a team login, or while the tracker's
 * script is older than version 19 and leaves the onboarding form out. */
async function allFormResponses() {
  const s = settings(); const out = []; const errors = []; let unmatched = [], main = false;
  if (Team.conn()) {
    try { const d = await Team.api("formResponses"); out.push(...(d.responses || [])); unmatched = d.unmatched || []; main = !!d.mainForm;
      if (!main && !oldFormSyncOn()) errors.push("New onboarding form answers can't arrive here yet: the Delivery Tracker's Google script needs its latest version (19)."); }
    catch (e) { errors.push(/unknown action/i.test(e.message) ? "The Delivery Tracker's Google script needs updating before form answers can be read." : Team.say(e.message)); }
  }
  if (!main && oldFormSyncOn()) {
    try { out.push(...((await fetchFormResponses(s.formSyncUrl, s.formSyncKey)).responses || [])); } catch (e) { errors.push(e.message); }
  }
  return { responses: [...new Map(out.map((r) => [r?.id, r])).values()], unmatched, errors };
}
let syncing = null; let lastSync = null;
/** Pulls form responses: new ones become clients, edited ones update that client's intake. */
async function syncForm({ quiet = false } = {}) {
  if (!formSyncOn()) return null;
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      const data = await allFormResponses();
      if (data.errors.length && !data.responses.length) throw new Error(data.errors.join(" "));
      await Team.sync({ force: true }); // a teammate may have imported these already
      const st = syncState();
      const all = await Store.all();
      const byResp = new Map(all.filter((p) => p.formResponseId).map((p) => [p.formResponseId, p]));
      const byEmail = new Map(all.filter((p) => !p.formResponseId && emailOf(p.answers)).map((p) => [emailOf(p.answers), p]));
      // 4-part questionnaire: a client who was already here (older form, CSV) keeps their answers until all 4 parts are in.
      const byParts = new Map(all.filter((p) => p.formPartsId).map((p) => [p.formPartsId, p]));
      const anyEmail = new Map(all.filter((p) => emailOf(p.answers)).map((p) => [emailOf(p.answers), p]));
      const added = [], updated = [];
      for (const r of data.responses || []) {
        if (!r?.id) continue;
        const answers = withSections(r.answers || []);
        const parts = Number(r.partsTotal) > 1 ? { done: Number(r.partsDone) || 0, total: Number(r.partsTotal) } : null;
        const earlier = parts && !byResp.has(r.id) ? byParts.get(r.id) || (st.seen[r.id] ? null : anyEmail.get(emailOf(answers))) : null;
        if (earlier) {
          if (parts.done >= parts.total && earlier.formPartsAt !== r.submittedAt && !(job && job.projectId === earlier.id)) {
            await updateProject(earlier.id, (p) => { p.answers = answers; p.formPartsId = r.id; p.formPartsAt = r.submittedAt; p.formParts = parts; p.intakeChangedAt = nowIso(); });
            updated.push(earlier.name);
          }
          continue;
        }
        const existing = byResp.get(r.id);
        if (existing) {
          if (existing.formSubmittedAt !== r.submittedAt && !(job && job.projectId === existing.id)) {
            await updateProject(existing.id, (p) => { p.answers = answers; p.formSubmittedAt = r.submittedAt; p.intakeChangedAt = nowIso(); if (parts) p.formParts = parts; });
            updated.push(existing.name);
          }
        } else if (st.seen[r.id]) {
          continue; // imported before and deleted here: don't bring it back
        } else {
          const twin = byEmail.get(emailOf(answers) || (r.email || "").toLowerCase());
          if (twin) { // added earlier by CSV: link it instead of making a duplicate
            await updateProject(twin.id, (p) => { p.formResponseId = r.id; p.formSubmittedAt = r.submittedAt; });
            byEmail.delete(emailOf(twin.answers));
          } else {
            const now = nowIso();
            const name = answers.find((a) => /full name/i.test(a.question))?.answer.trim() || r.email || `Form response ${String(r.submittedAt).slice(0, 10)}`;
            // The id comes from the response, so two teammates importing the same response make one client, not two.
            await Store.put({ id: "form-" + hashStr(String(r.id)), name, createdAt: now, updatedAt: now, answers, extraNotes: "", steps: {}, formResponseId: r.id, formSubmittedAt: r.submittedAt, fromForm: true, ...(parts ? { formParts: parts } : {}) });
            added.push(name);
          }
        }
        st.seen[r.id] = r.submittedAt;
      }
      saveSyncState(st);
      lastSync = { at: nowIso(), ok: true, total: data.responses.length, added, updated, unmatched: data.unmatched, warning: data.errors.join(" ") };
    } catch (e) {
      lastSync = { at: nowIso(), ok: false, error: e.message || String(e) };
      if (!quiet) throw e;
    } finally { syncing = null; }
    return lastSync;
  })();
  return syncing;
}
function syncSummary() {
  if (!formSyncOn()) return `<span class="muted">Google Form sync is off. <a href="#/settings">Connect your form</a> so new responses appear here automatically.</span>`;
  if (!lastSync) return `<span class="muted">Google Form: checking for new responses…</span>`;
  if (!lastSync.ok) return `<span style="color:var(--err)">Google Form sync failed: ${esc(lastSync.error)}</span> <a href="#/settings">Settings</a>`;
  const bits = [];
  if (lastSync.added.length) bits.push(`<b>${lastSync.added.length} new client${lastSync.added.length > 1 ? "s" : ""}</b> (${lastSync.added.map(esc).join(", ")})`);
  if (lastSync.updated.length) bits.push(`${lastSync.updated.length} updated answer${lastSync.updated.length > 1 ? "s" : ""} (${lastSync.updated.map(esc).join(", ")})`);
  return `Google Form: last checked ${new Date(lastSync.at).toLocaleTimeString()} · ${lastSync.total} response${lastSync.total === 1 ? "" : "s"} in the form${bits.length ? " · " + bits.join(" · ") : " · nothing new"}${lastSync.unmatched?.length ? ` · <span style="color:var(--err)">No Part 1 found for ${lastSync.unmatched.map((u) => `${esc(u.name || u.email)} (Part ${esc(u.part)})`).join(", ")}: check their email address</span>` : ""}${lastSync.warning ? ` · <span style="color:var(--err)">${esc(lastSync.warning)}</span>` : ""}`;
}
async function autoSync() {
  if (!formSyncOn()) return;
  const r = await syncForm({ quiet: true });
  if (r && /^#?\/?$/.test(location.hash) && !job) route(); // refresh the client list
  else { const el = document.getElementById("syncStatus"); if (r && el) el.innerHTML = syncSummary(); }
}
setInterval(autoSync, 5 * 60 * 1000);

// ============================================================ router
const h = (html) => { $app.innerHTML = html; addEyes(); };
// An eye button on every key box shows or hides what is in it.
const EYE = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg>';
function addEyes() {
  $app.querySelectorAll('input[type="password"]').forEach((inp) => {
    const box = document.createElement("span"), b = document.createElement("button");
    box.className = "pw-box"; b.type = "button"; b.className = "pw-eye"; b.innerHTML = EYE; b.setAttribute("aria-label", "Show key");
    inp.replaceWith(box); box.append(inp, b);
    b.onclick = () => { const show = inp.type === "password"; inp.type = show ? "text" : "password"; b.classList.toggle("on", show); b.setAttribute("aria-label", show ? "Hide key" : "Show key"); inp.focus(); };
  });
}
let viewCleanup = null;
window.addEventListener("hashchange", () => route());
let routing = 0;
async function route() {
  if (viewCleanup) { const c = viewCleanup; viewCleanup = null; await c(); }
  document.body.classList.remove("has-dock");
  closePopovers();
  const s = settings();
  $("model").textContent = s.practice ? "Practice mode" : s.apiKey ? `${s.model.replace("claude-", "")} · ${s.effort}` : "Add API key";
  $("model").className = s.practice || !s.apiKey ? "warn" : "";
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const top = parts[0] === "p" ? "" : parts[0] || "";
  document.querySelectorAll(".topbar nav a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#/${top}`));
  const mine = ++routing;
  // Pull teammates' work in the background; redraw when something changed and nobody is typing.
  Team.sync().then((changed) => {
    if (!changed?.length || mine !== routing) return;
    const a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT" || a.isContentEditable)) return;
    if (parts[0] === "p" && !changed.includes(parts[1])) return;
    route();
  });
  try {
    if (parts[0] === "new") return await viewNew();
    if (parts[0] === "settings") return viewSettings();
    if (parts[0] === "questionnaire") return viewQuestionnaire();
    if (parts[0] === "intel") return await viewIntel();
    if (parts[0] === "frameworks") return await viewFrameworks(parts[1]);
    if (parts[0] === "p" && parts[2] === "intake") return await viewIntake(parts[1]);
    if (parts[0] === "p" && parts[2] === "client") return await viewClientDoc(parts[1]);
    if (parts[0] === "p" && parts[2] === "approval") return await viewApproval(parts[1]);
    if (parts[0] === "p") return await viewProject(parts[1], parts[2]);
    return await viewHome();
  } catch (e) {
    h(`<div class="error">${esc(e.message || e)}</div>`);
  }
}
setInterval(() => { if (document.visibilityState === "visible" && !job && !clientJob) Team.sync().then((c) => { if (c?.length) { const a = document.activeElement; if (!(a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT" || a.isContentEditable))) route(); } }); }, 60000);

// ============================================================ icons (Lucide-style, inline)
const ICONS = {
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  sparkles: '<path d="M9.94 14.06 8 20l-1.94-5.94L0 12l6.06-1.94L8 4l1.94 6.06L16 12z" transform="translate(3 -1) scale(.85)"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 13H8"/><path d="M16 17H8"/><path d="M16 13h-2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.64l-19 6.5a.5.5 0 0 0-.03.94l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  flask: '<path d="M10 2v7.31"/><path d="M14 9.3V1.99"/><path d="M8.5 2h7"/><path d="M14 9.3a6.5 6.5 0 1 1-4 0"/><path d="M5.52 16h12.96"/>',
  hammer: '<path d="m15 12-8.37 8.37a2.12 2.12 0 0 1-3-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 11.7-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91"/>',
  package: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.7 5 7.7-5"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  quote: '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
};
const icon = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`;

// ============================================================ shared page pieces: breadcrumbs, client switcher, menus
function closePopovers() { document.querySelectorAll(".popover.open").forEach((p) => p.classList.remove("open")); }
document.addEventListener("click", (e) => { if (!e.target.closest(".popover, [data-pop]")) closePopovers(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePopovers(); });
function wirePopovers() {
  document.querySelectorAll("[data-pop]").forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const pop = $(b.dataset.pop); const open = !pop.classList.contains("open");
    closePopovers(); pop.classList.toggle("open", open);
    if (open) pop.querySelector("input")?.focus();
  });
}
/** Breadcrumb bar with a Back button and a switcher to jump to another client on the same page. */
function wireCrumbs() {
  if ($("clientFilter")) $("clientFilter").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll("#clientPop .pop-list a").forEach((a) => { a.style.display = !q || a.dataset.name.includes(q) ? "" : "none"; });
  };
  if ($("clientFilter")) $("clientFilter").onkeydown = (e) => { if (e.key === "Enter") document.querySelector("#clientPop .pop-list a:not([style*='none'])")?.click(); };
  wirePopovers();
}

// ============================================================ where a foundation stands
const RESEARCH = ["diagnosis", "niche"];
const BUILD = ["positioning", "avatar", "offer", "ads", "landing", "vsl1", "vsl2"];
const approved = (p) => !!p.approval?.approvedAt;
/** Everything is already written, only the client's choice was never recorded (older foundations, or built without approval). */
const builtUnapproved = (p) => !approved(p) && BUILD.every((id) => hasOutput(p.steps?.[id]));
function stageOf(p) {
  const done = (id) => hasOutput(p.steps?.[id]);
  const running = (job && job.projectId === p.id) || Object.values(p.steps || {}).some((s) => s?.status === "running" && s.runOn && s.runOn !== DEVICE && Date.now() - Date.parse(s.runAt || 0) < 45 * 60000);
  const builtN = BUILD.filter(done).length;
  if (running) return { key: "running", label: "Generating…", tone: "busy" };
  if (!RESEARCH.some(done)) return { key: "new", label: "Not started", tone: "" };
  if (!RESEARCH.every(done)) return { key: "research", label: "Research in progress", tone: "" };
  if (!approved(p)) return { key: "approval", label: builtUnapproved(p) ? "Written · note the client's choice" : "Waiting for client approval", tone: "gold" };
  if (builtN < BUILD.length) return { key: "build", label: `Building · ${builtN} of ${BUILD.length}`, tone: "" };
  return { key: "ready", label: p.doc?.plan?.data ? "Document ready" : "Foundation ready", tone: "ok" };
}
const stepDots = (p) => `<span class="dots" aria-hidden="true">${STEPS.map((s) => `<i class="${hasOutput(p.steps?.[s.id]) ? "on" : ""} ${s.id === "niche" && approved(p) ? "ap" : ""}" title="${esc(s.title)}"></i>`).join("")}</span>`;
const ago = (iso) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now"; if (m < 60) return `${m} min ago`;
  const hrs = Math.round(m / 60); if (hrs < 24) return `${hrs} h ago`;
  const d = Math.round(hrs / 24); if (d < 7) return `${d} day${d > 1 ? "s" : ""} ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const editedBy = (p) => `${ago(p.updatedAt)}${Team.who(p.updatedBy) ? ` · ${esc(Team.who(p.updatedBy))}` : ""}`;

// ============================================================ views: home + backup
// The client list is split by where each foundation stands, in the order the work happens.
const HOME_GROUPS = [
  { key: "new", title: "Not started", hint: "Open one and run the first step", stages: ["new"] },
  { key: "progress", title: "In progress", hint: "Your team is building these", stages: ["running", "research", "build"] },
  { key: "approval", title: "Waiting for client approval", hint: "The client needs to say yes to the niche", stages: ["approval"] },
  { key: "ready", title: "Finished", hint: "Everything is written", stages: ["ready"] },
];
const homeView = { group: "all", q: "" }; // kept while the list redraws itself
const sameName = (p) => norm(p.name) || p.id;
function clientRow(p, st, twins) {
  const outputs = Object.values(p.steps || {}).filter((x) => x?.output);
  const done = STEPS.filter((x) => hasOutput(p.steps?.[x.id])).length;
  const answers = (p.answers || []).filter((a) => String(a?.answer || "").trim()).length;
  const pills = [
    twins > 1 ? `<button type="button" class="pill twin" data-twin="${esc(p.name)}" title="Show all ${twins} together">${twins} with this name</button>` : "",
    p.formParts && p.formParts.done < p.formParts.total ? `<span class="pill gold" title="The client has not sent all parts of the questionnaire yet">${p.formParts.done} of ${p.formParts.total} form parts in</span>` : "",
    p.fromForm && !outputs.length ? '<span class="pill ok">new from form</span>' : "",
    p.intakeChangedAt && outputs.some((x) => x.updatedAt < p.intakeChangedAt) ? '<span class="pill gold" title="The client edited their form answers after steps were generated">answers changed</span>' : "",
  ].filter(Boolean).join(" ");
  const about = [p.formResponseId || p.formPartsId ? "Filled in the form" : "Added by hand", `${answers} answer${answers === 1 ? "" : "s"}`, p.createdAt ? `added ${new Date(p.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""].filter(Boolean).join(" · ");
  return `<tr data-href="#/p/${p.id}" data-name="${esc(p.name.toLowerCase())}">
    <td><div class="cline"><a href="#/p/${p.id}" class="cname">${esc(p.name)}</a>${pills}</div><div class="cabout">${about}</div></td>
    <td><span class="pill ${st.tone}">${esc(st.label)}</span></td>
    <td class="hide-sm"><span class="steps-cell">${stepDots(p)}<span class="muted small">${done} of ${STEPS.length}</span></span></td>
    <td class="hide-sm muted small">${editedBy(p)}</td></tr>`;
}
async function viewHome() {
  if (!Object.keys(Team.names).length) await Team.loadNames();
  const everything = (await Store.all()).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const list = withoutCopies(everything);
  const s = settings();
  const stages = new Map(list.map((p) => [p.id, stageOf(p)]));
  const count = new Map();
  for (const p of list) count.set(sameName(p), (count.get(sameName(p)) || 0) + 1);
  const groups = HOME_GROUPS.map((g) => ({ ...g, items: list.filter((p) => g.stages.includes(stages.get(p.id).key)) })).filter((g) => g.items.length);
  if (!groups.some((g) => g.key === homeView.group)) homeView.group = "all";
  const canSearch = list.length > 6 || [...count.values()].some((n) => n > 1);
  if (!canSearch) homeView.q = "";
  h(`
    ${!s.apiKey && !s.practice ? `<div class="notice">Start in <a href="#/settings">Settings</a>: add your Anthropic API key (or turn on Practice mode to try the tool for free).</div>` : ""}
    <div class="page-head">
      <div><h1>Clients</h1></div>
      <span class="spacer"></span>
      ${canSearch ? `<label class="search">${icon("search")}<input type="text" id="filter" placeholder="Search clients" value="${esc(homeView.q)}"></label>` : ""}
      <a class="btn primary" href="#/new">${icon("plus")} New client</a>
    </div>
    <div class="sync-box">
      <p class="team-line" data-team-line>${teamLine()}</p>
      <div class="form-line"><span id="syncStatus">${syncSummary()}</span>${formSyncOn() ? `<button class="small-btn" id="syncNow">${icon("refresh")} Check form now</button>` : ""}</div>
    </div>
    ${groups.length > 1 ? `<div class="chips" role="group" aria-label="Show clients">${[{ key: "all", title: "All", items: list }, ...groups].map((g) => `<button type="button" data-group="${g.key}">${g.title} <b>${g.items.length}</b></button>`).join("")}</div>` : ""}
    <div class="panel flush">
      ${list.length ? `<table class="clients"><thead><tr><th>Client</th><th>Where it stands</th><th class="hide-sm">Steps</th><th class="hide-sm">Last edited</th></tr></thead>
        ${groups.map((g) => `<tbody data-in="${g.key}"><tr class="ghead"><th colspan="4" scope="rowgroup">${g.title} <span class="n">${g.items.length}</span><span class="hint">${g.hint}</span></th></tr>
        ${g.items.map((p) => clientRow(p, stages.get(p.id), count.get(sameName(p)))).join("")}</tbody>`).join("")}
      </table><p class="none muted" id="noMatch" hidden>No client matches. <button type="button" class="linkish" id="showAll">Show all clients</button></p>`
      : `<div class="empty">${icon("users", "big")}<h3>No clients yet</h3><p class="muted">New Google Form responses appear here on their own. You can also add a client from a CSV, a Word file or by typing the answers.</p><a class="btn primary" href="#/new">${icon("plus")} New client</a></div>`}
    </div>
    <div class="row foot">
      <span class="spacer"></span>
      ${list.length ? `<button class="ghost small-btn" id="backupAll">${icon("download")} Back up all</button>` : ""}
      <button class="ghost small-btn" id="importBackup">Restore from backup</button>
    </div>
    <input type="file" id="backupFile" accept=".json,application/json" style="display:none">`);
  document.querySelectorAll("tr[data-href]").forEach((tr) => tr.onclick = (e) => { if (!e.target.closest("a, button")) location.hash = tr.dataset.href; });
  const applyView = () => {
    const q = homeView.q.trim().toLowerCase();
    let shown = 0;
    document.querySelectorAll("table.clients tbody").forEach((tb) => {
      let n = 0;
      tb.querySelectorAll("tr[data-name]").forEach((tr) => { tr.hidden = !!q && !tr.dataset.name.includes(q); if (!tr.hidden) n++; });
      tb.hidden = !n || (homeView.group !== "all" && tb.dataset.in !== homeView.group);
      if (!tb.hidden) shown += n;
    });
    document.querySelectorAll("[data-group]").forEach((b) => { const on = b.dataset.group === homeView.group; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); });
    if ($("noMatch")) $("noMatch").hidden = shown > 0;
  };
  const show = (group, q) => { homeView.group = group; homeView.q = q; if ($("filter")) $("filter").value = q; applyView(); };
  document.querySelectorAll("[data-group]").forEach((b) => b.onclick = () => show(b.dataset.group, homeView.q));
  document.querySelectorAll("[data-twin]").forEach((b) => b.onclick = () => show("all", b.dataset.twin.trim()));
  if ($("showAll")) $("showAll").onclick = () => show("all", "");
  if ($("filter")) $("filter").oninput = (e) => show(homeView.group, e.target.value);
  applyView();
  if ($("backupAll")) $("backupAll").onclick = () => download(`foundation-builder-backup-${nowIso().slice(0, 10)}.json`, JSON.stringify({ app: "foundation-builder", version: 1, projects: everything }, null, 2), "application/json");
  $("importBackup").onclick = () => $("backupFile").click();
  if ($("syncNow")) $("syncNow").onclick = async () => {
    $("syncNow").disabled = true; $("syncNow").innerHTML = `${icon("refresh", "spin")} Checking…`;
    try { await syncForm(); } catch { /* shown in the status line */ }
    route();
  };
  $("backupFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const projects = Array.isArray(data?.projects) ? data.projects : data?.id && data?.steps ? [data] : null;
      if (!projects) throw new Error("This file is not a Foundation Builder backup.");
      const existing = new Set((await Store.all()).map((p) => p.id));
      const clash = projects.filter((p) => existing.has(p.id)).length;
      if (clash && !confirm(`${clash} client(s) in this backup already exist here. Replace them with the backup version?`)) return;
      for (const p of projects) {
        if (!p.id || !p.name || typeof p.steps !== "object") throw new Error("This backup file is damaged.");
        for (const st of Object.values(p.steps)) if (st?.status === "running") st.status = st.output ? "done" : "idle";
        p.synced = false; delete p.serverAt;
        await localPut(p); Team.queuePush(p.id, 300);
      }
      alert(`Restored ${projects.length} client(s).`);
      route();
    } catch (err) { alert("Could not restore: " + err.message); }
  };
}


// ============================================================ questionnaire form (New + Edit intake)
function renderQuestion(q, value = "") {
  const name = `q_${q.id}`;
  const label = `<label class="q">${esc(q.title)} ${q.required ? '<span class="req">*</span>' : ""}</label>${q.help ? `<div class="help">${esc(q.help)}</div>` : ""}`;
  switch (q.type) {
    case "paragraph": return label + `<textarea name="${name}">${esc(value)}</textarea>`;
    case "choice": case "dropdown": {
      const other = q.other && value && !q.options.includes(value) ? value : "";
      return label + `<div class="choices">${q.options.map((o) => `<label><input type="radio" name="${name}" value="${esc(o)}" ${o === value ? "checked" : ""}> ${esc(o)}</label>`).join("")}
        ${q.other ? `<label>Other: <input type="text" name="${name}__other" value="${esc(other)}" style="width:auto"></label>` : ""}</div>`;
    }
    case "checkbox": {
      // Match known options inside the stored value (options can contain commas).
      let rest = value;
      const checked = new Set();
      for (const o of [...q.options].sort((a, b) => b.length - a.length)) if (rest.includes(o)) { checked.add(o); rest = rest.replace(o, ""); }
      const other = q.other ? rest.split(",").map((x) => x.trim()).filter(Boolean).join(", ") : "";
      return label + `<div class="choices">${q.options.map((o) => `<label><input type="checkbox" name="${name}" value="${esc(o)}" ${checked.has(o) ? "checked" : ""}> ${esc(o)}</label>`).join("")}
        ${q.other ? `<label>Other: <input type="text" name="${name}__other" value="${esc(other)}" style="width:auto"></label>` : ""}</div>`;
    }
    case "scale": {
      const opts = []; for (let i = q.min; i <= q.max; i++) opts.push(`<option ${String(i) === String(value).trim() ? "selected" : ""}>${i}</option>`);
      return label + `<div class="row"><span class="small muted">${esc(q.minLabel)}</span><select name="${name}" style="width:auto"><option value=""></option>${opts.join("")}</select><span class="small muted">${esc(q.maxLabel)}</span></div>`;
    }
    default: return label + `<input type="${q.type === "email" ? "email" : "text"}" name="${name}" value="${esc(value)}">`;
  }
}
function questionnaireForm(answers) {
  const byTitle = new Map((answers || []).map((a) => [norm(a.question), a.answer]));
  return QUESTIONNAIRE.sections.map((s) => `
    <div class="panel" style="margin-bottom:16px"><h2 style="margin-top:0">${esc(s.title)}</h2><div class="muted small">${esc(s.description)}</div>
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

// ============================================================ views: new client
async function viewNew() {
  h(`
    <h1>New client</h1>
    <div class="tabs"><button data-tab="csv" class="active">Import Google Form response (CSV)</button><button data-tab="docx">Upload Word document (.docx)</button><button data-tab="form">Fill the questionnaire here</button></div>
    <form id="newForm" novalidate>
      <div class="panel" style="margin-bottom:16px">
        <label class="q">Client name <span class="req">*</span></label><input type="text" name="clientName">
        <div id="csvPane">
          <label class="q">Google Form responses CSV</label>
          <div class="help">In the Google Sheet linked to the form: File → Download → Comma-separated values (.csv). Choose the file (or paste its contents) and pick the client's row. A sheet with one question per row (Question and Answer columns) works too: it is read as one client.</div>
          <input type="file" id="csvFile" accept=".csv,text/csv">
          <textarea id="csvText" placeholder="…or paste the CSV here" style="margin-top:8px"></textarea>
          <div class="row" style="margin-top:8px"><button type="button" id="parseCsv">Read CSV</button><select id="csvRow" style="width:auto;display:none"></select></div>
          <div id="csvInfo" class="muted small"></div>
          <div id="csvPreview" class="small" style="display:none;margin-top:6px"></div>
        </div>
        <div id="docxPane" style="display:none">
          <label class="q">Filled-in onboarding form (Word)</label>
          <div class="help">For clients who filled the form in a Word document. Any layout works: question then answer, a two-column table, or "Question? Answer" on one line. Answers to our questions are matched to them; other questions are kept as written. From Google Docs: File → Download → Microsoft Word (.docx).</div>
          <input type="file" id="docxFile" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document">
          <div id="docxInfo" class="muted small" style="margin-top:8px"></div>
          <details id="docxPreviewBox" style="display:none"><summary>Check what was read</summary><div id="docxPreview" class="small"></div></details>
        </div>
        <div id="formPane" style="display:none">${questionnaireForm([])}</div>
        <label class="q">Extra notes (optional)</label>
        <div class="help">Onboarding call notes or transcript, sales call notes, DMs, testimonials, anything else. All of it is used.</div>
        <textarea name="extraNotes" style="min-height:140px"></textarea>
      </div>
      <button class="primary" type="submit">Create client</button>
    </form>`);
  let mode = "csv"; let responses = []; let docResponse = null;
  const form = $("newForm");
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = (e) => {
    e.preventDefault(); mode = b.dataset.tab;
    document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x === b));
    $("csvPane").style.display = mode === "csv" ? "" : "none";
    $("formPane").style.display = mode === "form" ? "" : "none";
    $("docxPane").style.display = mode === "docx" ? "" : "none";
  });
  $("docxFile").onchange = async (e) => {
    const f = e.target.files[0]; docResponse = null; $("docxPreviewBox").style.display = "none";
    if (!f) return;
    $("docxInfo").textContent = "Reading…";
    try {
      const r = await docxToResponse(f);
      docResponse = r;
      const other = r.questions - r.matched;
      $("docxInfo").textContent = !r.questions
        ? "No question/answer layout found, so the whole document will be used as the client's answers."
        : `${r.questions} answers found: ${r.matched} matched to our questionnaire${other ? `, ${other} other question${other > 1 ? "s" : ""} kept as written` : ""}${r.answers.length > r.questions ? ". Text before the first question is kept too" : ""}.`;
      $("docxPreview").innerHTML = r.answers.map((a) => `<p style="margin:10px 0 0"><b>${esc(a.question)}</b>${a.section || a.question.startsWith("Onboarding document") ? "" : ' <span class="badge">not in our form</span>'}<br>${esc(a.answer.length > 400 ? a.answer.slice(0, 400) + "…" : a.answer).replace(/\n/g, "<br>")}</p>`).join("");
      $("docxPreviewBox").style.display = "";
      if (!form.clientName.value.trim()) form.clientName.value = r.label;
    } catch (err) { $("docxInfo").textContent = err.message || String(err); }
  };
  const info = () => {
    const r = responses[$("csvRow").value];
    const el = $("csvInfo");
    el.classList.toggle("warn-text", !!r && r.answers.length < FEW_ANSWERS);
    if (!r) { el.textContent = ""; return; }
    const shape = r.layout === "rows" ? "Read as one client, one question per row. " : responses.length > 1 ? `${responses.length} responses in this file; pick the client's row. ` : "";
    el.textContent = `${shape}${r.answers.length} answers found for ${r.label}.` + (r.answers.length < FEW_ANSWERS ? ` That is too few to build a foundation: check that this is the right file and row. The preview below shows what was read.` : "");
    $("csvPreview").innerHTML = r.answers.slice(0, 6).map((a) => `<p style="margin:6px 0 0"><b>${esc(a.question)}</b><br>${esc(a.answer.length > 160 ? a.answer.slice(0, 160) + "…" : a.answer)}</p>`).join("") + (r.answers.length > 6 ? `<p class="muted small">…and ${r.answers.length - 6} more.</p>` : "");
    $("csvPreview").style.display = r.answers.length ? "" : "none";
  };
  $("csvFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (/\.(xlsx|xls|ods|numbers)$/i.test(f.name)) { $("csvText").value = ""; $("csvInfo").textContent = "This is a spreadsheet file, not a CSV. Open it in Google Sheets or Excel and download or save it as .csv, or copy the rows and paste them in the box below."; $("csvInfo").classList.add("warn-text"); return; }
    if (/\.docx$/i.test(f.name)) { $("csvInfo").textContent = "This is a Word document. Use the “Upload Word document (.docx)” tab above."; $("csvInfo").classList.add("warn-text"); return; }
    $("csvText").value = await f.text(); $("parseCsv").click();
  };
  $("parseCsv").onclick = () => {
    $("csvPreview").style.display = "none";
    try {
      responses = csvToResponses($("csvText").value);
      const sel = $("csvRow");
      sel.innerHTML = responses.map((r, i) => `<option value="${i}">${esc(r.label)}</option>`).join("");
      sel.style.display = "";
      sel.value = String(responses.length - 1);
      sel.onchange = () => { form.clientName.value = responses[sel.value].label; info(); };
      if (!form.clientName.value.trim()) form.clientName.value = responses[sel.value].label;
      info();
    } catch (err) { $("csvInfo").textContent = err.message; $("csvInfo").classList.add("warn-text"); $("csvRow").style.display = "none"; responses = []; }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = form.clientName.value.trim();
    if (!name) return alert("Enter the client's name.");
    let answers;
    if (mode === "csv") {
      const r = responses[$("csvRow").value];
      if (!r) return alert("Read the CSV and pick a response first, or switch to “Fill the questionnaire here”.");
      answers = r.answers;
      if (answers.length < FEW_ANSWERS && !confirm(`Only ${answers.length} answer${answers.length === 1 ? " was" : "s were"} read from this CSV. Claude can't research a client from so little (it would only say the answers are missing).\n\nCreate the client anyway?`)) return;
    } else if (mode === "docx") {
      if (!docResponse) return alert("Choose the client's Word document (.docx) first.");
      answers = docResponse.answers;
    } else answers = collectAnswers(form);
    const now = nowIso();
    const p = { id: uid(), name, createdAt: now, updatedAt: now, answers, extraNotes: form.extraNotes.value, steps: {} };
    try { await Store.put(p); location.hash = `#/p/${p.id}`; } catch (err) { alert(err.message); }
  };
}

// ============================================================ views: edit intake
async function viewIntake(id) {
  const p = await Store.get(id);
  if (!p) return h(`<div class="error">Client not found.</div>`);
  h(`
    ${await projectHead(p, "intake")}
    <div class="project">
      ${railHtml(p, "intake")}
      <section class="main">
    <div class="step-head"><div><div class="eyebrow">Start</div><h2>Client's answers</h2><p class="muted small hint">Changes here affect the steps you generate or regenerate from now on.</p></div></div>
    <form id="intakeForm" novalidate>
      <div class="panel" style="margin-bottom:16px"><label class="q">Client name</label><input type="text" name="clientName" value="${esc(p.name)}">
        <label class="q">Extra notes</label><textarea name="extraNotes" style="min-height:160px">${esc(p.extraNotes)}</textarea></div>
      ${questionnaireForm(p.answers)}
      <div class="row"><button class="primary" type="submit">Save intake</button><span class="spacer"></span><button type="button" class="danger" id="deleteClient">Delete this client</button></div>
    </form></section></div>`);
  wireProjectChrome(p);
  const form = $("intakeForm");
  form.onsubmit = async (e) => {
    e.preventDefault();
    await updateProject(id, (x) => {
      x.name = form.clientName.value.trim() || x.name;
      x.extraNotes = form.extraNotes.value;
      x.answers = collectAnswers(form, x.answers);
    });
    location.hash = `#/p/${id}`;
  };
  $("deleteClient").onclick = async () => {
    if (job?.projectId === id) return alert("Stop the running step first.");
    if (!confirm(`Delete ${p.name} and their whole foundation for the whole team? This cannot be undone unless you have a backup.`)) return;
    await Store.del(id); location.hash = "#/";
  };
}

// ============================================================ views: project / foundation
const SHORT = { diagnosis: "Diagnosis", niche: "Micro-niche", positioning: "Positioning", avatar: "Customer avatar", offer: "Offer", ads: "Ad scripts", landing: "Landing page", vsl1: "VSL 1", vsl2: "VSL 2 (after booking)" };
const STEP_HINT = {
  diagnosis: "Internal only. How clear the client really is about their niche, positioning and offer.",
  niche: "The top 3 micro-niches with research and scores. The client picks one.",
  positioning: "The 7-petal “me only” positioning for the approved niche.",
  avatar: "Deep customer research: the avatar, 10 angles and 11 pm thoughts.",
  offer: "The no-brainer offer: stack, price, guarantee, unique mechanism.",
  ads: "Ad scripts, each from a different angle.",
  landing: "The call-booking landing page copy.",
  vsl1: "The front-end video sales letter.",
  vsl2: "The 20-30 minute video sent after a call is booked.",
};
/** A step built before the client's approval, or before an earlier step changed. */
function isStale(p, sid) {
  const st = p.steps?.[sid]; if (!hasOutput(st)) return false;
  const at = String(st.updatedAt || "");
  const idx = STEPS.findIndex((s) => s.id === sid);
  if (BUILD.includes(sid) && approved(p) && !p.approval.matchesBuilt && String(p.approval.approvedAt) > at) return true;
  return STEPS.slice(0, idx).some((s) => s.id !== "diagnosis" && hasOutput(p.steps[s.id]) && String(p.steps[s.id].updatedAt || "") > at);
}
function stepState(p, sid) {
  const st = p.steps?.[sid];
  if (job?.projectId === p.id && job.step === sid) return "running";
  if (job?.projectId === p.id && job.queue.includes(sid)) return "queued";
  if (st?.status === "running" && st.runOn && st.runOn !== DEVICE) return "running";
  if (!st?.output) return st?.status === "error" ? "error" : "empty";
  if (!hasOutput(st)) return "practice";
  return isStale(p, sid) ? "stale" : "done";
}
const STATE_MARK = {
  done: ["ok", "check", "Done"], running: ["busy", "refresh", "Generating"], queued: ["", "history", "Queued"], error: ["err", "x", "Error"],
  empty: ["", "", "Not started"], practice: ["gold", "", "Practice text"], stale: ["gold", "refresh", "Built before the latest change"], locked: ["", "lock", "Waits for the client's approval"],
};
const mark = (state) => { const [tone, ic, label] = STATE_MARK[state]; return `<span class="mark ${tone} ${state}" title="${label}">${ic ? icon(ic, state === "running" ? "spin" : "") : ""}</span>`; };

function railHtml(p, current) {
  const link = (sid) => {
    const state = BUILD.includes(sid) && !approved(p) && stepState(p, sid) === "empty" ? "locked" : stepState(p, sid);
    return `<a href="#/p/${p.id}/${sid}" class="${sid === current ? "active" : ""}">${mark(state)}<span>${esc(SHORT[sid])}</span>${sid === "diagnosis" ? '<span class="tag">internal</span>' : ""}</a>`;
  };
  const ap = p.approval;
  const head = (n, title, ids) => `<h4><span class="no">${n}</span>${title}${ids ? `<span class="cnt">${ids.filter((x) => hasOutput(p.steps?.[x])).length}/${ids.length}</span>` : ""}</h4>`;
  const docDone = p.doc?.plan?.data;
  return `
  <aside class="rail" aria-label="Foundation steps">
    <div class="group"><a href="#/p/${p.id}/intake" class="${current === "intake" ? "active" : ""}">${icon("clipboard")}<span>Client's answers</span></a></div>
    <div class="group">${head(1, "Research", RESEARCH)}${RESEARCH.map(link).join("")}</div>
    <div class="group">${head(2, "Client approval")}
      <a href="#/p/${p.id}/approval" class="${current === "approval" ? "active" : ""}">${approved(p) ? mark("done") : hasOutput(p.steps.niche) ? '<span class="mark gold dot"></span>' : mark("locked")}<span>Client's choice</span></a>
      ${ap?.approvedAt ? `<div class="rail-note">${esc(ap.label || ap.problem)}</div>` : ""}</div>
    <div class="group">${head(3, "Build", BUILD)}${BUILD.map(link).join("")}</div>
    <div class="group">${head(4, "Deliver")}<a href="#/p/${p.id}/client" class="${current === "client" ? "active" : ""}">${docDone ? mark("done") : '<span class="mark"></span>'}<span>Client document</span></a></div>
  </aside>`;
}

/** The one thing to do next, shown at the top of every foundation page. */
function nextAction(p) {
  const running = job && job.projectId === p.id ? job : null;
  if (running) {
    const total = running.total || 1, n = total - running.queue.length;
    return { tone: "busy", icon: "refresh", spin: true, title: `Generating ${SHORT[running.step]}${total > 1 ? ` · ${n} of ${total}` : ""}`, text: esc(running.status || "Starting…"), live: true, btn: `<button class="danger" id="stopJob">${icon("stop")} Stop</button>` };
  }
  if (job) return { tone: "", icon: "history", title: "Another client is generating", text: `Only one thing generates at a time. <a href="#/p/${job.projectId}/${job.step}">Open it</a>.` };
  const missingR = RESEARCH.filter((sid) => !hasOutput(p.steps[sid]));
  if (missingR.length) return { tone: "gold", icon: "flask", title: "1 · Research the client", text: "Claude diagnoses the client and finds their best micro-niches, with web research. It takes a few minutes.", btn: `<button class="primary" data-run="${missingR.join(",")}">${icon("sparkles")} Run research</button>` };
  if (builtUnapproved(p)) return { tone: "gold", icon: "users", title: "2 · Note which micro-niche the client chose", text: "Everything else is already written. This is the only thing missing before the client document.", btn: `<a class="btn primary" href="#/p/${p.id}/approval">${icon("clipboard")} Note the client's choice</a>` };
  if (!approved(p)) return { tone: "gold", icon: "users", title: "2 · Get the client's approval on the micro-niche", text: "Share the options with the client. When they choose one, record it here and everything else builds on its own. This is the only approval you need.", btn: `<a class="btn primary" href="#/p/${p.id}/approval">${icon("clipboard")} Record the client's choice</a>` };
  const missingB = BUILD.filter((sid) => !hasOutput(p.steps[sid]));
  if (missingB.length) return { tone: "gold", icon: "hammer", title: "3 · Build the foundation", text: `The client chose <b>${esc(p.approval.label || p.approval.problem)}</b>. Claude now builds ${missingB.length === BUILD.length ? "positioning, avatar, offer, ads, landing page and both VSLs" : missingB.map((x) => SHORT[x]).join(", ")} back to back. Keep this tab open.`, btn: `<button class="primary" data-run="${missingB.join(",")}">${icon("sparkles")} Build everything else (${missingB.length})</button>` };
  const stale = BUILD.filter((sid) => isStale(p, sid));
  if (stale.length) return { tone: "gold", icon: "refresh", title: `${stale.length} step${stale.length > 1 ? "s were" : " was"} built before the latest change`, text: `${stale.map((x) => SHORT[x]).join(", ")} may not match the newest version of the earlier steps.`, btn: `<button class="primary" data-run="${stale.join(",")}">${icon("refresh")} Rebuild ${stale.length === 1 ? "it" : `these ${stale.length}`}</button>` };
  return { tone: "ok", icon: "check", title: "4 · Foundation ready", text: "Create the client document: the business foundation on 2 pages, then the ad scripts, then VSL 1 and VSL 2.", btn: `<a class="btn primary" href="#/p/${p.id}/client">${icon("file")} Open client document</a>` };
}
const nextBarHtml = (n) => `<div class="next ${n.tone}" id="nextBar"><span class="next-ic">${icon(n.icon, n.spin ? "spin" : "")}</span><div class="next-body"><b>${n.title}</b><span id="nextText">${n.text}</span></div>${n.btn || ""}</div>`;

function requireKey() {
  const s = settings();
  if (!s.practice && !s.apiKey) { alert("Add your Anthropic API key in Settings first (or turn on Practice mode)."); location.hash = "#/settings"; return false; }
  return true;
}
async function runSteps(id, ids, feedback = "") {
  if (!requireKey()) return;
  // A client with almost no answers (the wrong CSV row, a link instead of answers) only gets "the answers are missing" back.
  if (ids.some((s) => s === "diagnosis" || s === "niche")) {
    const p = await Store.get(id);
    const n = (p?.answers || []).filter((a) => String(a.answer || "").trim() && !isInternalAnswer(a)).length;
    if (p && n < FEW_ANSWERS && !(p.extraNotes || "").trim() && !confirm(`${p.name} has only ${n} answer${n === 1 ? "" : "s"} to work from, so the research can't find any micro-niches (it will only say the answers are missing).\n\nOpen “Client's answers” to add them, or import the right CSV row. Run the research anyway?`)) { location.hash = `#/p/${id}/intake`; return; }
  }
  try { await startJob(id, ids, feedback); if (job) job.total = ids.length; const to = `#/p/${id}/${ids[0]}`; if (location.hash === to) route(); else location.hash = to; }
  catch (e) { alert(e.message); }
}
function wireProjectChrome(p) {
  wireCrumbs();
  document.querySelectorAll("[data-run]").forEach((b) => b.onclick = () => runSteps(p.id, b.dataset.run.split(",")));
  if ($("stopJob")) $("stopJob").onclick = () => { stopJob(); $("stopJob").disabled = true; $("stopJob").textContent = "Stopping…"; };
  if ($("exportDocx")) $("exportDocx").onclick = () => exportProject(p.id, "docx");
  if ($("exportMd")) $("exportMd").onclick = () => exportProject(p.id, "md");
  if ($("backupOne")) $("backupOne").onclick = async () => download(`${safeName(p.name)}-backup-${nowIso().slice(0, 10)}.json`, JSON.stringify({ app: "foundation-builder", version: 1, projects: [await Store.get(p.id)] }, null, 2), "application/json");
}
/** The same header on every page of a client: way back, client name (click to switch client), where it stands. */
async function projectHead(p, sub) {
  const all = (await Store.all()).sort((a, b) => a.name.localeCompare(b.name));
  const st = stageOf(p);
  return `
    <header class="client-head">
      <div class="client-top">
        <a class="back-link" href="#/">${icon("back")} All clients</a>
        <span class="spacer"></span>
        <span class="team-line" data-team-line>${teamLine()}</span>
      </div>
      <div class="client-title">
        <span class="switch">
          <h1><button type="button" class="ghost switch-btn" data-pop="clientPop" title="Switch to another client">${esc(p.name)} ${icon("chevron")}</button></h1>
          <div class="popover" id="clientPop">
            <div class="pop-search">${icon("search")}<input type="text" placeholder="Jump to a client…" id="clientFilter"></div>
            <div class="pop-list">${all.map((c) => `<a href="#/p/${c.id}${sub ? "/" + sub : ""}" data-name="${esc(c.name.toLowerCase())}" class="${c.id === p.id ? "current" : ""}"><span>${esc(c.name)}</span><span class="muted small">${esc(stageOf(c).label)}</span></a>`).join("")}</div>
          </div>
        </span>
        <span class="pill ${st.tone}">${esc(st.label)}</span>
        <span class="muted small">Last edited ${editedBy(p)}</span>
        <span class="spacer"></span>
        <span class="menu"><button type="button" class="btn small-btn" data-pop="moreMenu">${icon("download")} Download</button>
          <div class="popover right" id="moreMenu"><div class="pop-list">
            <button type="button" id="exportDocx">${icon("download")} Whole foundation (Word, internal)</button>
            <button type="button" id="exportMd">${icon("download")} Whole foundation (Markdown)</button>
            <button type="button" id="backupOne">${icon("download")} Back up this client (file)</button>
          </div></div></span>
      </div>
    </header>`;
}

async function loadProject(id) {
  const p = await Store.get(id);
  if (!p) return null;
  // A step left "running" by a closed tab on this computer is reset (a teammate's run is left alone).
  let fixed = false;
  for (const st of Object.values(p.steps)) if (st?.status === "running" && job?.projectId !== id && (!st.runOn || st.runOn === DEVICE || Date.now() - Date.parse(st.runAt || 0) > 45 * 60000)) { st.status = st.output ? "done" : "error"; st.error = "Interrupted (the tab was closed or reloaded). Run it again."; fixed = true; }
  if (fixed) await Store.put(p);
  return p;
}
const notFound = () => h(`<div class="empty">${icon("search", "big")}<h3>Client not found</h3><p class="muted">A teammate may have deleted it.</p><a class="btn" href="#/">Back to clients</a></div>`);

async function viewProject(id, stepId) {
  const p = await loadProject(id);
  if (!p) return notFound();
  const running = job && job.projectId === id ? job : null;
  const otherRunning = job && job.projectId !== id ? job : null;
  if (!stepById(stepId)) {
    if (!running && RESEARCH.every((s) => hasOutput(p.steps[s])) && !approved(p)) { history.replaceState(null, "", `#/p/${id}/approval`); return viewApproval(id); }
    stepId = running?.step || STEPS.find((s) => !hasOutput(p.steps[s.id]))?.id || "niche";
  }
  const step = stepById(stepId);
  const st = p.steps[step.id] || emptyStep();
  const isRunningHere = running && running.step === step.id;
  const missing = missingPrereqs(p, step.id);
  const locked = BUILD.includes(step.id) && !approved(p);
  const sNow = settings();
  const real = hasOutput(st);
  const changes = st.changes || [];
  const teammateRun = st.status === "running" && st.runOn && st.runOn !== DEVICE;

  h(`
    ${sNow.practice ? `<div class="notice warn"><b>Practice mode is on.</b> Nothing is sent to Claude, so steps get placeholder text. Add your API key in <a href="#/settings">Settings</a> to build for real.</div>` : ""}
    ${!sNow.practice && !sNow.apiKey ? `<div class="notice warn"><b>No API key yet.</b> Add it in <a href="#/settings">Settings</a> to generate this foundation.</div>` : ""}
    ${await projectHead(p, step.id)}
    ${nextBarHtml(nextAction(p))}
    <div class="project">
      ${railHtml(p, step.id)}
      <section class="main">
        <div class="panel step">
          <div class="step-head">
            <div><div class="eyebrow">${RESEARCH.includes(step.id) ? "Research" : "Build"}${step.id === "diagnosis" ? " · internal, never shown to the client" : ""}${step.maxSearches ? " · with web research" : ""}</div>
              <h2>${esc(SHORT[step.id])}</h2><p class="muted small hint">${STEP_HINT[step.id]}</p></div>
            <span class="spacer"></span>
            ${st.output && !isRunningHere ? `
              ${st.history?.length ? `<select id="history" class="compact" title="Earlier versions"><option value="">${st.history.length} earlier version${st.history.length > 1 ? "s" : ""}</option>${st.history.map((v, i) => `<option value="${i}">${fmtDate(v.at)}${v.feedback ? " · " + esc(v.feedback.slice(0, 40)) : ""}</option>`).join("")}</select>` : ""}
              <button class="icon-btn" id="copy" title="Copy the text">${icon("copy")}</button>
              <button class="icon-btn" id="stepDocx" title="Download this step (Word)">${icon("download")}</button>
              <button class="icon-btn" id="edit" title="Edit the text by hand">${icon("pencil")}</button>` : ""}
            ${!running && !otherRunning && !missing.length && real && !teammateRun ? `<button id="run" title="Write this step again from scratch">${icon("refresh")} Regenerate</button>` : ""}
          </div>
          ${st.error && !isRunningHere ? `<div class="error">${esc(st.error)}</div>` : ""}
          ${teammateRun && !running ? `<div class="status">${icon("refresh", "spin")} ${esc(Team.who(st.runBy) || "A teammate")} is generating this step right now. It appears here when it's done.</div>` : ""}
          ${!real && !isRunningHere && !teammateRun ? (missing.length ? `
            <div class="empty slim">${icon("lock", "big")}<h3>Not yet</h3><p class="muted">This step builds on ${missing.map((t) => esc(SHORT[STEPS.find((s) => s.title === t).id])).join(", ")}. Those come first.</p></div>`
            : locked ? `
            <div class="empty slim">${icon("lock", "big")}<h3>Waiting for the client's approval</h3><p class="muted">Everything from positioning onwards is built for the micro-niche the client chooses.</p>
              <a class="btn primary" href="#/p/${id}/approval">${icon("clipboard")} Record the client's choice</a>
              ${!running && !otherRunning ? `<button class="linkish" id="runAnyway">Generate without approval</button>` : ""}</div>`
            : `
            <div class="empty slim">${icon("sparkles", "big")}<h3>${st.output ? "Generate the real version" : "Not generated yet"}</h3>
              <details class="direction"><summary>Add direction for Claude (optional)</summary>
                <textarea id="feedback" placeholder="e.g. 'Client wants to stay in women's health. Avoid PCOS, it's too crowded.'"></textarea></details>
              <button class="primary" id="run" ${running || otherRunning ? "disabled" : ""}>${icon("sparkles")} Generate ${esc(SHORT[step.id])}</button></div>`) : ""}
          <div id="live" style="${isRunningHere ? "" : "display:none"}">
            <details class="reason"><summary>Claude's thinking (live)</summary><div class="reasoning" id="liveThinking"></div></details>
            <div class="doc" id="liveText"></div>
          </div>
          ${st.output && !isRunningHere ? `
            ${!real ? `<div class="notice warn">This is practice placeholder text, not a real answer.</div>` : ""}
            ${isStale(p, step.id) ? `<div class="notice warn">Built before the latest change to an earlier step or to the client's choice. <button class="linkish" id="rebuildThis">Rebuild this step</button></div>` : ""}
            <article id="viewer" class="doc">${md(visibleText(st.output))}</article>
            <div id="editor" style="display:none"><textarea class="code" id="editText">${esc(st.output)}</textarea>
              <div class="row" style="margin-top:10px"><button class="primary" id="saveEdit">Save</button><button id="cancelEdit">Cancel</button></div></div>
            <div class="meta-line">Updated ${ago(st.updatedAt)}${Team.who(st.by) ? ` by ${esc(Team.who(st.by))}` : ""}${st.usage ? ` · ${st.usage.searches} web searches` : ""}${st.model ? ` · ${esc(st.model)}` : ""}</div>
            ${st.reasoning ? `<details class="reason"><summary>Claude's reasoning summary</summary><div class="reasoning">${esc(st.reasoning)}</div></details>` : ""}
            ${st.sources?.length ? `<details class="reason"><summary>Research sources (${st.sources.length})</summary><ul class="small">${st.sources.map((s) => `<li><a href="${esc(/^https?:/i.test(s.url) ? s.url : "#")}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)}</a></li>`).join("")}</ul></details>` : ""}` : ""}
          ${st.notes?.trim() ? `<div class="legacy"><div class="row"><b class="small">Notes from the old decisions box</b><span class="spacer"></span><button class="linkish" id="dropNotes">Remove</button></div><p class="small muted">Still sent to Claude with this step.</p><div class="small pre">${esc(st.notes)}</div></div>` : ""}
        </div>
        ${changes.length ? `<div class="changes"><h4>${icon("history")} Changes you asked for</h4><ol>${changes.map((c) => `<li><span>${esc(c.text)}</span><span class="muted small">${ago(c.at)}${Team.who(c.by) ? " · " + esc(Team.who(c.by)) : ""}</span></li>`).join("")}</ol></div>` : ""}
        ${real && !running && !otherRunning && !teammateRun ? `
        <form class="composer" id="composer">
          <span class="composer-ic">${icon("message")}</span>
          <textarea id="changeText" rows="1" placeholder="Ask for a change to ${esc(SHORT[step.id].toLowerCase())}… e.g. “Make the hooks shorter and more direct”"></textarea>
          <button class="primary" type="submit" id="applyChange">${icon("send")} Apply</button>
          <div class="composer-help">Claude rewrites this step with your change and keeps the old version. Tip: select any sentence above to quote it.</div>
        </form>` : ""}
      </section>
    </div>
    <button type="button" id="quoteBtn" class="floating" style="display:none">${icon("quote")} Ask to change this</button>`);

  wireProjectChrome(p);
  const patchStep = (fn) => updateProject(id, (x) => { const s = (x.steps[step.id] ??= emptyStep()); fn(s); s.updatedAt = nowIso(); });
  if ($("run")) $("run").onclick = () => {
    if (real && !confirm(`Write ${SHORT[step.id]} again from scratch? The current version is kept under earlier versions.`)) return;
    runSteps(id, [step.id], $("feedback")?.value || "");
  };
  if ($("runAnyway")) $("runAnyway").onclick = () => { if (confirm("Build this step without the client's approval on the micro-niche? It uses the micro-niche step's recommendation.")) runSteps(id, [step.id]); };
  if ($("rebuildThis")) $("rebuildThis").onclick = () => runSteps(id, [step.id]);
  if ($("dropNotes")) $("dropNotes").onclick = async () => { if (confirm("Remove these notes? They will no longer be sent to Claude.")) { await patchStep((s) => { s.notes = ""; }); route(); } };

  // ---- request a change: one box, always at hand while reading
  const box = $("changeText");
  if (box) {
    const grow = () => { box.style.height = "auto"; box.style.height = Math.min(box.scrollHeight, 220) + "px"; };
    box.oninput = grow;
    box.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $("composer").requestSubmit(); } };
    $("composer").onsubmit = (e) => {
      e.preventDefault();
      const t = box.value.trim();
      if (!t) { box.focus(); box.classList.add("shake"); setTimeout(() => box.classList.remove("shake"), 400); return; }
      runSteps(id, [step.id], t);
    };
    // Select text in the document → a small button appears to quote it into the change box.
    const qb = $("quoteBtn");
    const onUp = () => setTimeout(() => {
      const sel = window.getSelection(); const v = $("viewer");
      if (!sel || sel.isCollapsed || !v || !v.contains(sel.anchorNode)) { qb.style.display = "none"; return; }
      const r = sel.getRangeAt(0).getBoundingClientRect();
      qb.style.display = ""; qb.style.top = `${window.scrollY + r.top - 44}px`; qb.style.left = `${Math.max(8, window.scrollX + r.left + r.width / 2 - 80)}px`;
      qb.dataset.text = sel.toString().replace(/\s+/g, " ").trim();
    }, 10);
    document.addEventListener("mouseup", onUp);
    qb.onmousedown = (e) => e.preventDefault();
    qb.onclick = () => {
      const t = qb.dataset.text || ""; qb.style.display = "none";
      const q = `On “${t.length > 300 ? t.slice(0, 300) + "…" : t}”: `;
      box.value = (box.value.trim() ? box.value.trimEnd() + "\n" : "") + q;
      box.focus(); box.setSelectionRange(box.value.length, box.value.length); grow();
      window.getSelection()?.removeAllRanges();
    };
    const prev = viewCleanup;
    viewCleanup = async () => { document.removeEventListener("mouseup", onUp); await prev?.(); };
  }

  if (st.output && $("copy")) {
    $("stepDocx").onclick = () => exportProject(id, "docx", [step.id]);
    $("copy").onclick = async () => {
      try { await navigator.clipboard.writeText(visibleText(st.output)); notice("Copied"); }
      catch { $("edit").click(); $("editText").select(); alert("Your browser blocked the clipboard. The text is selected: press Ctrl+C (Cmd+C on Mac)."); }
    };
    $("edit").onclick = () => { $("viewer").style.display = "none"; $("editor").style.display = ""; $("editText").focus(); };
    $("cancelEdit").onclick = () => { $("viewer").style.display = ""; $("editor").style.display = "none"; };
    $("saveEdit").onclick = async () => {
      const text = $("editText").value;
      await patchStep((s) => {
        if (text === s.output) return;
        if (s.output) s.history.push({ output: s.output, at: s.updatedAt || nowIso(), model: s.model || "", feedback: "(before manual edit)" });
        s.history = s.history.slice(-10);
        s.output = text; s.by = Team.me();
        s.model = s.model === "practice" ? "edited by hand" : s.model;
        if (text.trim()) s.status = "done";
      });
      notice("Saved"); route();
    };
  }
  if ($("history")) $("history").onchange = async (e) => {
    if (e.target.value === "") return;
    const idx = Number(e.target.value);
    const v = st.history[idx];
    if (!confirm(`Go back to the version from ${fmtDate(v.at)}? The current version is kept too.`)) { e.target.value = ""; return; }
    await patchStep((s) => {
      const old = s.history[idx];
      s.history.push({ output: s.output, at: s.updatedAt || nowIso(), model: s.model || "", feedback: "(replaced by a restore)" });
      s.output = old.output;
      if ("model" in old) s.model = old.model;
      s.history = s.history.slice(-10);
    });
    route();
  };

  // Live updates from the running job.
  if (running) {
    let pending = false;
    const paint = () => {
      pending = false;
      if (!job || !$("nextText")) return;
      $("nextText").textContent = job.status;
      if (job.step !== step.id || !$("liveText")) return;
      $("live").style.display = "";
      $("liveText").innerHTML = md(visibleText(job.text));
      $("liveThinking").textContent = job.thinking;
    };
    const schedule = () => { if (!pending) { pending = true; setTimeout(paint, 200); } };
    const listener = (type, data) => {
      if (type === "step") { if (data !== step.id) location.hash = `#/p/${id}/${data}`; return; }
      if (type === "done" && data === step.id && job?.queue.length) { location.hash = `#/p/${id}/${job.queue[0]}`; return; }
      if (type === "idle") {
        // Research just finished: take the user straight to the client's choice.
        Store.get(id).then((fresh) => { if (step.id === "niche" && fresh && hasOutput(fresh.steps.niche) && !approved(fresh)) location.hash = `#/p/${id}/approval`; else route(); });
        return;
      }
      if (type === "done" && !job?.queue.length) return; // the last step: "idle" follows at once
      if (type === "done" || type === "error") { route(); return; }
      schedule();
    };
    running.listeners.add(listener);
    const prev = viewCleanup;
    viewCleanup = async () => { running.listeners.delete(listener); await prev?.(); };
    paint();
  }
}

// ============================================================ views: the client's choice (the only client approval)
function approvalMessage(p, opts) {
  const first = String(p.name).split(/\s+/)[0];
  const lines = opts.options.map((o, i) => `*Option ${i + 1}: ${o.label}*\nProblem you solve: ${o.problem}\nWho you serve: ${o.avatar}${o.why ? `\nWhy it can work: ${o.why}` : ""}`);
  return `Hi ${first}, we've finished the research for your foundation. Here are the ${opts.options.length} strongest micro-niches for you:\n\n${lines.join("\n\n")}\n\nWe recommend Option ${opts.recommended}. Which one do you want to go with? Reply with the number (or tell us what you'd change), and we'll build everything else on it.`;
}
/** Why there are no option cards, and the way to get them. */
function noOptionsHtml(p, niche, block) {
  const n = (p.answers || []).filter((x) => String(x.answer || "").trim() && !isInternalAnswer(x)).length;
  const thin = n < FEW_ANSWERS && !(p.extraNotes || "").trim();
  if (block || thin) {
    // The research ran but could not score any niche, almost always because the client's answers were missing.
    const said = visibleText(niche.output).split(/\n+/).map((l) => l.replace(/[#*_`>]/g, "").trim()).find((l) => l && !/^micro.?niche research/i.test(l)) || "";
    return `<div class="notice warn"><b>The research gave no micro-niches to choose from.</b> ${thin ? `${esc(p.name)} has only ${n} answer${n === 1 ? "" : "s"} saved, so there was nothing to score.` : ""}${said ? ` It says: “${esc(said.length > 220 ? said.slice(0, 220) + "…" : said)}”` : ""}
      <div class="row" style="margin-top:10px"><a class="btn" href="#/p/${p.id}/intake">${icon("clipboard")} Check the client's answers</a><button type="button" data-run="diagnosis,niche" ${job ? "disabled" : ""}>${icon("refresh")} Run the research again</button></div></div>
      <p class="muted small">Add or import the client's answers first, then run the research again: it ends with the 3 options as cards. Or write the client's choice below yourself.</p>`;
  }
  return `<div class="notice"><b>This research was written before the options were shown as cards.</b> Pull the top 3 out of it (about a minute, no new research), then pick the client's choice.
    <div class="row" style="margin-top:10px"><button type="button" class="primary" id="pullOptions" ${job ? "disabled" : ""}>${icon("sparkles")} Get the 3 options from the research</button></div></div>
    <p class="muted small">Or read the research at the bottom of this page and write the client's choice below.</p>`;
}
/** Older micro-niche research has no options block: reads its top 3 into one (no web search) and adds it to the end of the step. */
async function pullNicheOptions(id) {
  if (!requireKey()) throw new Error("Add your Anthropic API key in Settings first.");
  const p = await Store.get(id); const st = p?.steps?.niche;
  if (!hasOutput(st)) throw new Error("Run the micro-niche research first.");
  const fw = await frameworkText("02-micro-niche.md");
  const shape = fw.slice(fw.indexOf("## Machine-readable options"));
  const system = "You turn an agency's finished micro-niche research into a small JSON block for its tool. Use only what the research says: do not invent niches, scores or wording. Keep the research's own top 3 and its own recommendation.";
  const context = `<micro_niche_research client="${p.name}">\n${visibleText(st.output)}\n</micro_niche_research>`;
  const instruction = `${shape}\n\n# Your task now\n\nWrite only the niche-options block for the research above, starting with \`\`\`niche-options and ending with \`\`\`. Nothing before or after it. If the research has no top micro-niches at all, use an empty options list.`;
  const r = await runClaude({ system, context, instruction }, 0, { signal: new AbortController().signal, onStatus: () => {}, onText: () => {}, onThinking: () => {}, onReset: () => {} });
  let text = r.text.trim();
  if (!/^```/.test(text)) text = "```niche-options\n" + text.replace(/^```\w*\s*|```\s*$/g, "") + "\n```";
  const got = readNicheBlock({ output: text });
  if (!got) throw new Error("Claude's answer could not be read as options. Try again, or write the client's choice yourself.");
  if (!got.options.length) throw new Error("The research has no top micro-niches to pull out. Run the research again, or write the client's choice yourself.");
  const block = "```niche-options\n" + JSON.stringify({ recommended: got.recommended, options: got.options }) + "\n```";
  // The research text itself does not change, so later steps are not marked as out of date.
  await updateProject(id, (x) => { x.steps.niche.output = visibleText(x.steps.niche.output) + "\n\n" + block + "\n"; x.steps.niche.optionsAddedAt = nowIso(); });
  return got.options.length;
}
async function viewApproval(id) {
  const p = await loadProject(id);
  if (!p) return notFound();
  const niche = p.steps.niche;
  const opts = nicheOptions(niche);
  const block = readNicheBlock(niche); // null: no options block (older research); options []: the research gave none
  const a = p.approval || {};
  const alreadyBuilt = builtUnapproved(p);
  const builtAfter = BUILD.filter((sid) => hasOutput(p.steps[sid]));
  const preIdx = a.approvedAt ? (opts?.options || []).findIndex((o) => o.problem === a.problem && o.avatar === a.avatar) : (opts ? opts.recommended - 1 : -1);
  h(`
    ${await projectHead(p, "approval")}
    ${approved(p) || job || !hasOutput(niche) ? nextBarHtml(nextAction(p)) : ""}
    <div class="project">
      ${railHtml(p, "approval")}
      <section class="main">
        <div class="panel step">
          <div class="step-head"><div><div class="eyebrow">Step 2 · Client approval</div><h2>Which micro-niche did the client choose?</h2>
            <p class="muted small hint">${alreadyBuilt ? "This foundation was written before the client's choice was noted. Write it here, and the client document is next." : "Ask the client, then write their choice here. Everything else is built on it. This is the only approval you need."}</p></div></div>
          ${!hasOutput(niche) ? `<div class="empty slim">${icon("lock", "big")}<h3>Research first</h3><p class="muted">The options come from the micro-niche research.</p><a class="btn" href="#/p/${id}/niche">Go to Micro-niche</a></div>` : `
          <div id="approvedCard" class="approved-card" style="${a.approvedAt ? "" : "display:none"}">
            <div class="ok-badge">${icon("check")} Approved by the client</div>
            <dl><dt>Problem</dt><dd>${esc(a.problem)}</dd><dt>Avatar</dt><dd>${esc(a.avatar)}</dd>${a.note ? `<dt>Client's comments</dt><dd>${esc(a.note)}</dd>` : ""}</dl>
            <p class="muted small">Recorded ${a.approvedAt ? fmtDate(a.approvedAt) : ""}${Team.who(a.by) ? ` by ${esc(Team.who(a.by))}` : ""}.</p>
            <div class="row"><button id="changeChoice">${icon("pencil")} Change the choice</button></div>
          </div>
          <form id="choiceForm" style="${a.approvedAt ? "display:none" : ""}">
            ${opts ? `
            <div class="row" style="margin-bottom:10px"><h3 class="h3">1. Share the options with the client</h3><span class="spacer"></span><button type="button" id="copyMsg">${icon("copy")} Copy message for WhatsApp</button></div>
            <div class="option-grid">
              ${opts.options.map((o, i) => `
              <label class="option ${i === preIdx ? "selected" : ""}">
                <input type="radio" name="opt" value="${i}" ${i === preIdx ? "checked" : ""}>
                <div class="option-top"><span class="num">${i + 1}</span>${i === opts.recommended - 1 ? '<span class="pill ok">recommended</span>' : ""}${o.score ? `<span class="muted small">${esc(o.score)}/60</span>` : ""}</div>
                <h4>${esc(o.label || o.problem)}</h4>
                <p><b>Problem:</b> ${esc(o.problem)}</p><p><b>Who:</b> ${esc(o.avatar)}</p>
                ${o.why ? `<p class="muted small">${esc(o.why)}</p>` : ""}
              </label>`).join("")}
              <label class="option ${preIdx === -1 && a.problem ? "selected" : ""}"><input type="radio" name="opt" value="custom" ${preIdx === -1 && a.problem ? "checked" : ""}>
                <div class="option-top"><span class="num">${icon("pencil")}</span></div><h4>Something else</h4><p class="muted small">The client wants a variation. Write it below.</p></label>
            </div>` : noOptionsHtml(p, niche, block)}
            ${opts ? '<h3 class="h3">2. Write what the client chose</h3>' : ""}
            <div class="grid2">
              <div><label class="q" for="apProblem">The problem they will solve</label><textarea id="apProblem" rows="3">${esc(a.problem || (opts && preIdx >= 0 ? opts.options[preIdx].problem : ""))}</textarea></div>
              <div><label class="q" for="apAvatar">The person they will serve</label><textarea id="apAvatar" rows="3">${esc(a.avatar || (opts && preIdx >= 0 ? opts.options[preIdx].avatar : ""))}</textarea></div>
            </div>
            <label class="q" for="apNote">Client's comments (optional)</label>
            <textarea id="apNote" rows="2" placeholder="e.g. 'Prefers to work with working mothers only. Wants online, not in person.'">${esc(a.note || "")}</textarea>
            <div class="row" style="margin-top:16px">
              ${alreadyBuilt ? `<button type="submit" class="primary">${icon("check")} Save the client's choice</button>
              <button type="button" id="saveRebuild" ${job ? "disabled" : ""}>${icon("refresh")} Save and write everything again</button>`
              : `<button type="submit" class="primary" ${job ? "disabled" : ""}>${icon("check")} Client approved: build everything else</button>
              <button type="button" id="saveOnly">Save without building</button>`}
              ${a.approvedAt ? `<button type="button" id="cancelChange" class="ghost">Cancel</button>` : ""}
            </div>
            ${alreadyBuilt ? '<p class="muted small">Write everything again only if the client chose something different from what the steps were written for.</p>' : ""}
            ${job ? `<p class="muted small">Something is generating right now; you can save and build when it finishes.</p>` : ""}
          </form>`}
        </div>
        ${hasOutput(niche) ? `<details class="panel reason" ${!opts && !a.approvedAt ? "open" : ""}><summary>Read the full micro-niche research</summary><div class="doc">${md(visibleText(niche.output))}</div></details>` : ""}
      </section>
    </div>`);
  wireProjectChrome(p);
  if (!hasOutput(niche)) return;
  if ($("pullOptions")) $("pullOptions").onclick = async () => {
    const b = $("pullOptions"); b.disabled = true; b.textContent = "Reading the research…";
    try { const n = await pullNicheOptions(id); notice(`${n} micro-niche option${n === 1 ? "" : "s"} ready to choose from.`); route(); }
    catch (e) { b.disabled = false; b.textContent = "Get the 3 options from the research"; alert(e.message); }
  };
  const pick = (i) => {
    document.querySelectorAll(".option").forEach((el) => el.classList.toggle("selected", el.querySelector("input").checked));
    if (i === "custom") { $("apProblem").focus(); return; }
    const o = opts.options[Number(i)]; $("apProblem").value = o.problem || ""; $("apAvatar").value = o.avatar || "";
  };
  document.querySelectorAll("input[name=opt]").forEach((r) => r.onchange = () => pick(r.value));
  if ($("copyMsg")) $("copyMsg").onclick = async () => {
    const t = approvalMessage(p, opts);
    try { await navigator.clipboard.writeText(t); notice("Message copied. Paste it into WhatsApp."); } catch { prompt("Copy this message:", t); }
  };
  if ($("changeChoice")) $("changeChoice").onclick = () => { $("approvedCard").style.display = "none"; $("choiceForm").style.display = ""; };
  if ($("cancelChange")) $("cancelChange").onclick = () => route();
  const save = async (build, rebuildAll = false) => {
    const problem = $("apProblem").value.trim(), avatar = $("apAvatar").value.trim();
    if (!problem || !avatar) { alert("Write both the problem and the person the client chose."); (problem ? $("apAvatar") : $("apProblem")).focus(); return; }
    const sel = document.querySelector("input[name=opt]:checked")?.value;
    const label = opts && sel && sel !== "custom" ? opts.options[Number(sel)].label || "" : "";
    const changed = !a.approvedAt || a.problem !== problem || a.avatar !== avatar || (a.note || "") !== $("apNote").value.trim();
    const fresh = await updateProject(id, (x) => { x.approval = { problem, avatar, label, note: $("apNote").value.trim(), approvedAt: changed ? nowIso() : a.approvedAt, at: nowIso(), by: Team.me(), ...((alreadyBuilt && !build) || (!changed && a.matchesBuilt) ? { matchesBuilt: true } : {}) }; });
    if (rebuildAll) return runSteps(id, [...BUILD]);
    if (!build) { notice("Saved"); route(); return; }
    let todo = BUILD.filter((sid) => !hasOutput(fresh.steps[sid]));
    if (builtAfter.length && changed) {
      if (confirm(`${builtAfter.length} step${builtAfter.length > 1 ? "s were" : " was"} already built for the earlier choice. Rebuild everything from positioning onwards for the new choice?\n\nOK rebuilds all ${BUILD.length} steps. Cancel only builds the missing ones.`)) todo = [...BUILD];
    }
    if (!todo.length) { notice("Saved"); location.hash = `#/p/${id}/positioning`; return; }
    runSteps(id, todo);
  };
  $("choiceForm").onsubmit = (e) => { e.preventDefault(); save(!alreadyBuilt); };
  if ($("saveOnly")) $("saveOnly").onclick = () => save(false);
  if ($("saveRebuild")) $("saveRebuild").onclick = () => { if (confirm(`Write all ${BUILD.length} steps again for the client's choice? The current versions are kept under earlier versions.`)) save(true, true); };
}

// ============================================================ client document: Part 1 business foundation (2 pages) + ad scripts + VSL scripts
// The order is the order the client reads: foundation, then every ad, then VSL 1 and VSL 2.
const EXTS = [
  { id: "ads", title: "Ad scripts", group: "Ad scripts", on: true },
  { id: "vsl1", title: "VSL 1: before the call", group: "VSL scripts", on: true },
  { id: "vsl2", title: "VSL 2: after booking", group: "VSL scripts", on: true },
  { id: "landing", title: "Landing page copy", group: "Landing page", on: false },
];
// Bump when the client document's layout changes, so documents written in the old layout show "out of date".
const DOC_LAYOUT = "v2";
const PLAN_FROM = ["niche", "positioning", "avatar", "offer"];
const hashStr = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const docOf = (p) => p.doc || {};
const extOn = (p, x) => (docOf(p).include?.[x.id] ?? x.on);
const planBasis = (p) => hashStr(DOC_LAYOUT + "\u0000" + PLAN_FROM.map((s) => p.steps[s]?.output || "").join("\u0000") + "\u0000" + JSON.stringify(p.approval || {}));
const extBasis = (p, sid) => hashStr(DOC_LAYOUT + "\u0000" + (p.steps[sid]?.output || ""));
/** Part numbers for the client document: Part 1 is the foundation, then one part per group (ad scripts, VSL scripts, landing page). */
function partLabels(onExts) {
  const groups = [...new Set(onExts.map((x) => x.group))];
  return Object.fromEntries(onExts.map((x) => [x.id, { n: groups.indexOf(x.group) + 2, group: x.group }]));
}
function contentsLine(onExts) {
  const names = { "Ad scripts": "the ad scripts", "Landing page": "the landing page copy" };
  const bits = [...new Set(onExts.map((x) => x.group))].map((g) => g === "VSL scripts"
    ? onExts.filter((x) => x.group === g).map((x) => x.id === "vsl1" ? "VSL 1 (before the call)" : "VSL 2 (after booking)").join(" and ")
    : names[g]);
  return `Your business foundation (2 pages)${bits.length ? ", then " + bits.join(", then ") : ""}.`;
}
function docState(p) {
  const d = docOf(p);
  const planState = !d.plan?.data ? "missing" : d.plan.basedOn !== planBasis(p) ? "stale" : "ok";
  const exts = EXTS.map((x) => ({ ...x, on: extOn(p, x), sec: d.ext?.[x.id], state: !d.ext?.[x.id]?.text ? "missing" : d.ext[x.id].basedOn !== extBasis(p, x.id) ? "stale" : "ok" }));
  const missingSteps = [...new Set([...PLAN_FROM, ...exts.filter((x) => x.on).map((x) => x.id)])].filter((s) => !hasOutput(p.steps[s]));
  const todo = (planState !== "ok" ? 1 : 0) + exts.filter((x) => x.on && x.state !== "ok").length;
  return { d, planState, exts, missingSteps, todo };
}
function clientContext(p) {
  // The same context for every part, so it is cached after the first call. The diagnosis is never included.
  let c = `# Client: ${p.name}\n\n## Onboarding answers\n\n${intakeToMarkdown(p.answers, "")}\n\n---\n\n# The agency's internal foundation work\n`;
  if (approved(p)) c += `\n${approvalBlock(p.approval)}\n`;
  for (const s of STEPS) {
    if (s.id === "diagnosis") continue;
    const st = p.steps[s.id];
    c += `\n\n<step id="${s.id}" name="${SHORT[s.id]}">\n`;
    if (st?.notes?.trim()) c += `<owner_decisions>\n${st.notes.trim()}\n</owner_decisions>\n`;
    c += `<internal_output>\n${visibleText(st?.output)}\n</internal_output>\n</step>`;
  }
  return c;
}
function parsePlan(text) {
  const t = String(text || ""); const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("Claude didn't return the business plan in the expected format. Try again.");
  const j = JSON.parse(t.slice(a, b + 1));
  if (!j.niche || !j.positioning || !j.offer || !j.mechanism) throw new Error("The business plan came back incomplete. Try again.");
  j.positioning.petals = (j.positioning.petals || []).slice(0, 7);
  for (const k of ["includes", "bonuses"]) j.offer[k] = Array.isArray(j.offer[k]) ? j.offer[k] : [];
  j.mechanism.steps = Array.isArray(j.mechanism.steps) ? j.mechanism.steps : [];
  j.needFromYou = Array.isArray(j.needFromYou) ? j.needFromYou : [];
  return normPlan(j);
}
/** Fills the fields the two-page layout expects; plans written in the older one-page shape still render. */
function normPlan(j) {
  const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter((x) => typeof x === "string" && x.trim());
  j.niche ??= {}; j.niche.why = arr(j.niche.why);
  if (j.idealClient) for (const k of ["pains", "tried", "words"]) j.idealClient[k] = arr(j.idealClient[k]);
  return j;
}

let clientJob = null; // { projectId, current, status, abort, listeners }
async function buildClientDoc(id, { only } = {}) {
  if (job) throw new Error("A step is still generating. Wait for it to finish first.");
  if (clientJob) throw new Error("The client document is already being written.");
  const j = clientJob = { projectId: id, current: "", status: "Starting…", abort: new AbortController(), listeners: new Set() };
  const emit = (t, d) => { for (const l of j.listeners) l(t, d); };
  (async () => {
    try {
      let p = await Store.get(id);
      const st0 = docState(p);
      if (st0.missingSteps.length) throw new Error("Generate these steps first: " + st0.missingSteps.map((s) => SHORT[s]).join(", "));
      const system = `${await frameworkText("00-core.md")}\n\n---\n\n${await frameworkText("10-client-document.md")}`;
      const context = clientContext(p);
      const parts = only || [...(st0.planState !== "ok" ? ["plan"] : []), ...st0.exts.filter((x) => x.on && x.state !== "ok").map((x) => x.id)];
      const cb = (label) => ({ signal: j.abort.signal, onStatus: (m) => { j.status = `${label}: ${m}`; emit("status", j.status); }, onText: () => {}, onThinking: () => {}, onReset: () => {} });
      for (const part of parts) {
        if (j.abort.signal.aborted) break;
        j.current = part;
        if (part === "plan") {
          j.status = "Writing the business foundation…"; emit("status", j.status);
          const basedOn = planBasis(p);
          let data = null, lastErr = null;
          for (let attempt = 0; attempt < 2 && !data; attempt++) {
            const r = await runClaude({ system, context, instruction: `# Your task now: Part 1, the business foundation\n\nWrite Part 1, the business foundation for ${p.name}, as JSON, exactly in the shape from the client document format. Keep every field to its word limit so it fits two pages with room to breathe.${attempt ? "\n\nYour last answer was not valid JSON. Output only the JSON object." : ""}` }, 0, cb("Business foundation"));
            try { data = parsePlan(r.text); } catch (e) { lastErr = e; }
          }
          if (!data) throw lastErr;
          p = await updateProject(id, (x) => { x.doc ??= {}; x.doc.plan = { data, basedOn, at: nowIso(), by: Team.me() }; });
        } else {
          const x = EXTS.find((e) => e.id === part);
          j.status = `Writing “${x.title}”…`; emit("status", j.status);
          const basedOn = extBasis(p, part);
          const r = await runClaude({ system, context, instruction: `# Your task now: the "${x.title}" part\n\nWrite the client-ready "${x.title}" from the internal step "${SHORT[part]}" (step id ${part}), following the layout for this part in the client document format exactly. Use "${x.title}" as the top heading. Reproduce every script in full, word for word.` }, 0, cb(x.title));
          if (!r.text.trim()) throw new Error("Claude returned an empty answer. Try again.");
          p = await updateProject(id, (y) => { y.doc ??= {}; y.doc.ext ??= {}; y.doc.ext[part] = { text: r.text.trim(), basedOn, at: nowIso(), by: Team.me() }; });
        }
        emit("section", part);
      }
      emit("done", null);
    } catch (e) {
      emit("error", j.abort.signal.aborted ? "Stopped." : (e?.message || String(e)));
    } finally {
      clientJob = null;
      for (const l of j.listeners) l("idle", null);
    }
  })();
}

// ---- the designed pages (the same markup for the preview, the PDF and the print window)
const DOC_CSS = `
.paper { --ink:#14172f; --ink2:#3d4163; --mute:#6b6f8a; --gold:#c9a45c; --goldd:#9a7631; --goldsoft:#fbf5e8; --line:#e6e8f0;
  font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: #fff; font-size: 10.5pt; line-height: 1.55; }
.paper * { box-sizing: border-box; }
.paper .sheet { width: 210mm; min-height: 297mm; padding: 16mm 16mm 14mm; margin: 0 auto 18px; background: #fff; position: relative; }
.paper .kicker { font-size: 7.5pt; letter-spacing: .22em; font-weight: 700; color: var(--goldd); text-transform: uppercase; }
.paper h1 { font-size: 24pt; line-height: 1.1; letter-spacing: -.02em; margin: 4px 0 6px; font-weight: 700; }
.paper .tagline { font-size: 12pt; color: var(--ink2); margin: 0; max-width: 150mm; }
.paper .plan-head { border-bottom: 1.5px solid var(--gold); padding-bottom: 10px; margin-bottom: 14px; display: flex; align-items: flex-end; gap: 16px; }
.paper .plan-head .date { margin-left: auto; color: var(--mute); font-size: 8.5pt; white-space: nowrap; }
.paper section.blk { margin-bottom: 13px; break-inside: avoid; }
.paper h2 { font-size: 8.5pt; letter-spacing: .16em; text-transform: uppercase; color: var(--goldd); margin: 0 0 7px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
.paper h2 .n { display: inline-flex; width: 20px; height: 20px; border-radius: 50%; background: var(--ink); color: #fff; font-size: 8pt; letter-spacing: 0; align-items: center; justify-content: center; }
.paper .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.paper .card { border: 1px solid var(--line); border-radius: 10px; padding: 9px 12px; background: #fff; }
.paper .card.soft { background: var(--goldsoft); border-color: #ecdcb8; }
.paper .lbl { font-size: 7.5pt; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--mute); margin-bottom: 2px; }
.paper .big { font-size: 11pt; font-weight: 600; line-height: 1.4; }
.paper .why { color: var(--ink2); font-size: 9.5pt; margin: 6px 0 0; }
.paper .statement { font-size: 11.5pt; line-height: 1.45; font-weight: 500; border-left: 3px solid var(--gold); padding: 6px 0 6px 12px; margin: 0 0 9px; }
.paper .petals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; }
.paper .petal { border: 1px solid var(--line); border-radius: 10px; padding: 7px 9px; }
.paper .petal.me { background: var(--ink); color: #fff; border-color: var(--ink); grid-column: 1 / -1; display: flex; gap: 10px; align-items: baseline; }
.paper .petal.me .lbl { margin: 0; white-space: nowrap; }
.paper .petal.me .lbl { color: var(--gold); }
.paper .petal .t { font-size: 9pt; line-height: 1.35; }
.paper .petal .lbl i { font-style: normal; color: var(--gold); margin-right: 4px; }
.paper .two { display: grid; grid-template-columns: 1.1fr 1fr; gap: 12px; }
.paper .offer-name { font-size: 13pt; font-weight: 700; margin: 0; }
.paper .price { display: inline-block; margin: 5px 0; padding: 3px 10px; border-radius: 99px; background: var(--ink); color: #fff; font-weight: 600; font-size: 9.5pt; }
.paper ul.ticks { list-style: none; padding: 0; margin: 5px 0 0; }
.paper ul.ticks li { padding-left: 16px; position: relative; margin: 2px 0; font-size: 9.5pt; }
.paper ul.ticks li::before { content: ""; position: absolute; left: 2px; top: 6px; width: 7px; height: 4px; border-left: 1.5px solid var(--goldd); border-bottom: 1.5px solid var(--goldd); transform: rotate(-45deg); }
.paper .guarantee { margin-top: 7px; font-size: 9pt; color: var(--ink2); }
.paper .flow { list-style: none; padding: 0; margin: 7px 0 0; counter-reset: s; }
.paper .flow li { counter-increment: s; position: relative; padding: 0 0 8px 28px; }
.paper .flow li::before { content: counter(s); position: absolute; left: 0; top: 0; width: 19px; height: 19px; border-radius: 50%; border: 1.5px solid var(--gold); color: var(--goldd); font-size: 8pt; font-weight: 700; display: flex; align-items: center; justify-content: center; }
.paper .flow li:not(:last-child)::after { content: ""; position: absolute; left: 9px; top: 21px; bottom: 2px; width: 1.5px; background: #ecdcb8; }
.paper .flow b { display: block; font-size: 9.5pt; } .paper .flow span { font-size: 9pt; color: var(--ink2); }
.paper .need { margin-top: 4px; font-size: 9pt; color: var(--ink2); border-top: 1px dashed var(--line); padding-top: 8px; }
.paper .need b { color: var(--ink); }
.paper .foot { position: absolute; left: 16mm; right: 16mm; bottom: 8mm; display: flex; justify-content: space-between; font-size: 7.5pt; color: var(--mute); letter-spacing: .08em; }
.paper .ext-head { border-bottom: 1.5px solid var(--gold); padding-bottom: 10px; margin-bottom: 18px; }
.paper .ext h1 { display: none; }
.paper .ext { font-size: 11pt; line-height: 1.75; max-width: 160mm; }
.paper .ext h2 { font-size: 12.5pt; letter-spacing: -.01em; text-transform: none; color: var(--ink); margin: 26px 0 8px; padding-top: 14px; border-top: 1px solid var(--line); display: block; }
.paper .ext h2:first-of-type { border-top: 0; padding-top: 0; margin-top: 6px; }
.paper .ext h3 { font-size: 10pt; letter-spacing: .12em; text-transform: uppercase; color: var(--goldd); margin: 18px 0 4px; }
.paper .ext p { margin: 0 0 11px; } .paper .ext em { color: var(--mute); }
.paper .ext strong { color: var(--ink); }
.paper .ext blockquote { margin: 10px 0; padding: 8px 14px; border-left: 3px solid var(--gold); background: var(--goldsoft); border-radius: 0 8px 8px 0; }
.paper .ext ul, .paper .ext ol { padding-left: 20px; margin: 0 0 11px; }
.paper .ext table { border-collapse: collapse; width: 100%; font-size: 9.5pt; margin: 10px 0; } .paper .ext th, .paper .ext td { border: 1px solid var(--line); padding: 6px 8px; text-align: left; vertical-align: top; }
.paper .cover { display: flex; flex-direction: column; justify-content: center; min-height: 260mm; border-left: 5px solid var(--gold); padding-left: 14mm; }
.paper .cover h1 { font-size: 34pt; } .paper .cover p { font-size: 13pt; color: var(--ink2); margin: 4px 0; }
.paper .toc { list-style: none; padding: 0; margin: 28px 0 0; font-size: 11pt; } .paper .toc li { padding: 7px 0; border-bottom: 1px solid var(--line); display: flex; gap: 12px; } .paper .toc li span { color: var(--goldd); font-weight: 700; width: 22px; }
.paper .research .doc-sec { break-before: page; }
.paper .reasonbox { margin-top: 12px; padding: 10px 14px; background: #f6f7fb; border-radius: 10px; font-size: 9pt; color: var(--ink2); white-space: pre-wrap; }
.paper .srcs { font-size: 8.5pt; color: var(--mute); word-break: break-word; }
.paper [contenteditable=true] { outline: 1px dashed #c9a45c; outline-offset: 2px; border-radius: 4px; }
.paper [contenteditable=true]:focus { outline: 2px solid #c9a45c; background: #fffdf7; }
.paper .contents { font-size: 9pt; color: var(--ink2); margin: -6px 0 14px; }
.paper .contents b { color: var(--ink); }
.paper .notfor { font-size: 9.5pt; color: var(--ink2); margin: 8px 0 0; padding-top: 7px; border-top: 1px dashed var(--line); }
.paper .notfor b { color: var(--ink); }
.paper .three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
.paper .three .t { font-size: 9.5pt; line-height: 1.4; }
.paper .quote { font-size: 9pt; font-style: italic; color: var(--ink2); margin: 3px 0; }
.paper ol.needs { margin: 4px 0 0; padding-left: 18px; font-size: 9.5pt; } .paper ol.needs li { margin: 3px 0; }
/* Ad and VSL parts: laid out like the agency's sample script document (clean tables, one ad per page). */
.paper .ext-ads h2, .paper .ext-vsl1 h2, .paper .ext-vsl2 h2, .paper .ext-landing h2 { font-size: 17pt; font-weight: 600; letter-spacing: -.015em; }
.paper .ext-ads h2 ~ h2 { break-before: page; border-top: 0; padding-top: 0; }
.paper .ext h3 { font-size: 11pt; letter-spacing: 0; text-transform: none; color: var(--ink); margin: 18px 0 6px; }
.paper .ext p.label { margin: 16px 0 6px; font-size: 10.5pt; }
.paper .ext table { border: 0; font-size: 9.5pt; }
.paper .ext th { border: 0; border-bottom: 1px solid var(--line); color: var(--mute); font-weight: 500; background: #f7f8fb; }
.paper .ext td { border: 0; border-bottom: 1px solid var(--line); }
.paper .ext tr { break-inside: avoid; }
@media print { .paper .sheet { margin: 0; width: auto; min-height: 0; padding: 0; break-after: page; } .paper .sheet:last-child { break-after: auto; } .paper .foot { position: static; margin-top: 10mm; } }
`;
const docDate = () => new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
function planHtml(p, data, edit = false) {
  const e = (path, v, tag = "span", cls = "") => `<${tag} class="${cls}" data-k="${path}"${edit ? ' contenteditable="true"' : ""}>${esc(v ?? "")}</${tag}>`;
  const d = normPlan(structuredClone(data)), n = d.niche, pos = d.positioning, of = d.offer, me = d.mechanism, ic = d.idealClient;
  const ticks = (key, xs) => `<ul class="ticks">${xs.map((x, i) => `<li>${e(`${key}.${i}`, x)}</li>`).join("")}</ul>`;
  const onExts = docState(p).exts.filter((x) => x.on);
  let sec = 0; const num = () => `<span class="n">${++sec}</span>`;
  const foot = () => `<div class="foot"><span>HT SYNDICATE</span><span>${esc(p.name)} · Business foundation</span></div>`;
  return `<div class="sheet plan">
    <div class="plan-head"><div><div class="kicker">Part 1 · Your business foundation</div><h1>${esc(p.name)}</h1>${e("tagline", d.tagline, "p", "tagline")}</div><div class="date">HT SYNDICATE · ${esc(docDate())}</div></div>
    <p class="contents"><b>In this document:</b> ${esc(contentsLine(onExts))}</p>
    <section class="blk niche-blk"><h2>${num()} Your micro-niche</h2>
      ${n.statement ? e("niche.statement", n.statement, "p", "statement") : ""}
      <div class="pair"><div class="card soft"><div class="lbl">The problem you solve</div>${e("niche.problem", n.problem, "div", "big")}</div>
        <div class="card soft"><div class="lbl">The person you serve</div>${e("niche.avatar", n.avatar, "div", "big")}</div></div>
      ${n.why.length ? `<div class="lbl" style="margin-top:9px">Why this niche is right for you</div>${ticks("niche.why", n.why)}` : ""}
      ${n.notFor ? `<p class="notfor"><b>Not for:</b> ${e("niche.notFor", n.notFor)}</p>` : ""}</section>
    <section class="blk"><h2>${num()} Your positioning</h2>
      ${e("positioning.statement", pos.statement, "p", "statement")}
      <div class="petals">${pos.petals.map((pt, i) => `<div class="petal ${i === 6 ? "me" : ""}"><div class="lbl"><i>${i + 1}</i>${e(`positioning.petals.${i}.name`, pt.name)}</div>${e(`positioning.petals.${i}.text`, pt.text, "div", "t")}</div>`).join("")}</div></section>
    ${foot()}
  </div>
  <div class="sheet plan">
    ${ic ? `<section class="blk"><h2>${num()} Your ideal client</h2>
      ${ic.snapshot ? e("idealClient.snapshot", ic.snapshot, "p", "statement") : ""}
      <div class="three">
        <div class="card"><div class="lbl">What hurts right now</div>${ticks("idealClient.pains", ic.pains)}</div>
        <div class="card"><div class="lbl">What they already tried</div>${ticks("idealClient.tried", ic.tried)}</div>
        <div class="card soft"><div class="lbl">What they want instead</div>${e("idealClient.wants", ic.wants, "div", "t")}
          ${ic.words.length ? `<div class="lbl" style="margin-top:7px">In their words</div>${ic.words.map((x, i) => `<div class="quote">“${e(`idealClient.words.${i}`, x)}”</div>`).join("")}` : ""}</div>
      </div></section>` : ""}
    <div class="two">
      <section class="blk card"><h2>${num()} Your offer</h2>
        ${e("offer.name", of.name, "p", "offer-name")}${e("offer.promise", of.promise, "div", "why")}
        ${of.price ? e("offer.price", of.price, "span", "price") : ""}
        <ul class="ticks">${of.includes.map((x, i) => `<li>${e(`offer.includes.${i}`, x)}</li>`).join("")}</ul>
        ${of.bonuses.length ? `<div class="lbl" style="margin-top:6px">Bonuses</div><ul class="ticks">${of.bonuses.map((x, i) => `<li>${e(`offer.bonuses.${i}`, x)}</li>`).join("")}</ul>` : ""}
        ${of.guarantee ? `<div class="guarantee"><b>Guarantee:</b> ${e("offer.guarantee", of.guarantee)}</div>` : ""}</section>
      <section class="blk card"><h2>${num()} Your method</h2>
        ${e("mechanism.name", me.name, "p", "offer-name")}${e("mechanism.summary", me.summary, "div", "why")}
        <ol class="flow">${me.steps.map((s, i) => `<li>${e(`mechanism.steps.${i}.name`, s.name, "b")}${e(`mechanism.steps.${i}.text`, s.text)}</li>`).join("")}</ol></section>
    </div>
    ${d.needFromYou.length ? `<section class="blk"><h2>${num()} What we need from you</h2><ol class="needs">${d.needFromYou.map((x, i) => `<li>${e(`needFromYou.${i}`, x)}</li>`).join("")}</ol></section>` : ""}
    ${foot()}
  </div>`;
}
function extHtml(p, x, text, part) {
  // The part's own "# Title" becomes the page title; the kicker says which part of the document this is.
  const body = String(text).replace(/^\s*#\s+.*\n?/, "");
  return `<div class="sheet"><div class="ext-head"><div class="kicker">Part ${part.n} · ${esc(part.group)}</div><h1 style="display:block">${esc(x.title)}</h1></div>
    <div class="ext ext-${x.id}">${md(body).replace(/<p><strong>([^<]*)<\/strong><\/p>/g, '<p class="label"><strong>$1</strong></p>')}</div><div class="foot"><span>HT SYNDICATE</span><span>${esc(p.name)} · ${esc(x.title)}</span></div></div>`;
}
function clientPackHtml(p) {
  const { d, exts } = docState(p);
  const onExts = exts.filter((x) => x.on), parts = partLabels(onExts);
  return (d.plan?.data ? planHtml(p, d.plan.data) : "") + onExts.filter((x) => x.sec?.text).map((x) => extHtml(p, x, x.sec.text, parts[x.id])).join("");
}
function researchHtml(p) {
  const steps = STEPS.filter((s) => hasOutput(p.steps[s.id]));
  const a = p.approval;
  return `<div class="sheet"><div class="cover"><div class="kicker">Internal · not for the client</div><h1>${esc(p.name)}</h1><p>Research &amp; reasoning behind the foundation</p><p style="font-size:10pt;color:#6b6f8a">HT Syndicate · ${esc(docDate())}</p>
      <ol class="toc">${a?.approvedAt ? `<li><span>✓</span>The client's approved micro-niche</li>` : ""}${steps.map((s, i) => `<li><span>${i + 1}</span>${esc(SHORT[s.id])}</li>`).join("")}</ol></div></div>
    <div class="research">
    ${a?.approvedAt ? `<div class="sheet"><div class="ext-head"><div class="kicker">Client approval</div><h1 style="display:block">The client's approved micro-niche</h1></div><div class="ext"><p><b>Problem:</b> ${esc(a.problem)}</p><p><b>Avatar:</b> ${esc(a.avatar)}</p>${a.note ? `<p><b>Client's comments:</b> ${esc(a.note)}</p>` : ""}<p><em>Approved ${esc(fmtDate(a.approvedAt))}${Team.who(a.by) ? `, recorded by ${esc(Team.who(a.by))}` : ""}.</em></p></div></div>` : ""}
    ${steps.map((s, i) => { const st = p.steps[s.id]; return `<div class="sheet doc-sec"><div class="ext-head"><div class="kicker">Part ${i + 1}${s.id === "diagnosis" ? " · internal" : ""}</div><h1 style="display:block">${esc(SHORT[s.id])}</h1></div>
      <div class="ext">${md(visibleText(st.output).replace(/^#\s+.*\n/, ""))}
      ${st.changes?.length ? `<h3>Changes the team asked for</h3><ol>${st.changes.map((c) => `<li>${esc(c.text)} <em>(${esc(fmtDate(c.at))})</em></li>`).join("")}</ol>` : ""}
      ${st.reasoning ? `<h3>Claude's reasoning summary</h3><div class="reasonbox">${esc(st.reasoning)}</div>` : ""}
      ${st.sources?.length ? `<h3>Research sources</h3><ol class="srcs">${st.sources.map((x) => `<li>${esc(x.title || "")} ${esc(x.url)}</li>`).join("")}</ol>` : ""}</div></div>`; }).join("")}
    </div>`;
}
function planMarkdown(p, data) {
  const d = normPlan(structuredClone(data)), n = d.niche, ic = d.idealClient;
  const b = (xs) => xs.map((x) => `- ${x}`).join("\n");
  let sec = 0; const h = (t) => `## ${++sec}. ${t}`;
  const onExts = docState(p).exts.filter((x) => x.on);
  let out = `_Part 1_\n\n# ${p.name}: Your business foundation\n\n_${d.tagline || ""}_\n\n**In this document:** ${contentsLine(onExts)}\n\n`;
  out += `${h("Your micro-niche")}\n\n${n.statement ? `> ${n.statement}\n\n` : ""}**The problem you solve:** ${n.problem}\n\n**The person you serve:** ${n.avatar}\n\n${n.why.length ? `**Why this niche is right for you**\n\n${b(n.why)}\n\n` : ""}${n.notFor ? `**Not for:** ${n.notFor}\n\n` : ""}`;
  out += `${h("Your positioning")}\n\n> ${d.positioning.statement}\n\n${d.positioning.petals.map((x, i) => `${i + 1}. **${x.name}:** ${x.text}`).join("\n")}\n\n`;
  if (ic) out += `${h("Your ideal client")}\n\n${ic.snapshot || ""}\n\n**What hurts right now**\n\n${b(ic.pains)}\n\n**What they already tried**\n\n${b(ic.tried)}\n\n**What they want instead:** ${ic.wants || ""}\n\n${ic.words.length ? `**In their words**\n\n${ic.words.map((x) => `- “${x}”`).join("\n")}\n\n` : ""}`;
  out += `${h(`Your offer: ${d.offer.name}`)}\n\n${d.offer.promise}\n\n**Investment:** ${d.offer.price}\n\n${b(d.offer.includes)}\n${d.offer.bonuses.length ? `\n**Bonuses**\n\n${b(d.offer.bonuses)}\n` : ""}${d.offer.guarantee ? `\n**Guarantee:** ${d.offer.guarantee}\n` : ""}\n`;
  out += `${h(`Your method: ${d.mechanism.name}`)}\n\n${d.mechanism.summary}\n\n${d.mechanism.steps.map((x, i) => `${i + 1}. **${x.name}:** ${x.text}`).join("\n")}\n`;
  if (d.needFromYou.length) out += `\n${h("What we need from you")}\n\n${d.needFromYou.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n`;
  return out;
}
function clientPackMarkdown(p) {
  const { d, exts } = docState(p);
  const onExts = exts.filter((x) => x.on), labels = partLabels(onExts);
  const parts = [];
  if (d.plan?.data) parts.push(planMarkdown(p, d.plan.data));
  onExts.filter((x) => x.sec?.text).forEach((x) => parts.push(`_Part ${labels[x.id].n} · ${labels[x.id].group}_\n\n${x.sec.text}`));
  return parts.join("\n\n---\n\n") + "\n";
}
function researchMarkdown(p) {
  const a = p.approval;
  let out = `# ${p.name}: Research & reasoning (internal)\n\n_HT Syndicate · ${docDate()} · not for the client_\n\n`;
  if (a?.approvedAt) out += `## The client's approved micro-niche\n\n**Problem:** ${a.problem}\n\n**Avatar:** ${a.avatar}\n\n${a.note ? `**Client's comments:** ${a.note}\n\n` : ""}_Approved ${fmtDate(a.approvedAt)}_\n\n---\n\n`;
  for (const s of STEPS) {
    const st = p.steps[s.id]; if (!hasOutput(st)) continue;
    out += visibleText(st.output).replace(/^(#{1,5}) /gm, "#$1 ").replace(/^##\s+.*$/m, `## ${SHORT[s.id]}`) + "\n\n";
    if (st.changes?.length) out += `### Changes the team asked for\n\n${st.changes.map((c) => `- ${c.text} (${fmtDate(c.at)})`).join("\n")}\n\n`;
    if (st.reasoning) out += `### Claude's reasoning summary\n\n${st.reasoning}\n\n`;
    if (st.sources?.length) out += `### Research sources\n\n${st.sources.map((x) => `- ${x.title || x.url}: ${x.url}`).join("\n")}\n\n`;
    out += "---\n\n";
  }
  return out;
}
/** Opens a print-ready page; the browser's "Save as PDF" makes the file. */
function printPages(title, body) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>@page { size: A4; margin: 14mm 14mm 16mm; } body { margin: 0; background: #eef0f5; } ${DOC_CSS}
  .bar { position: sticky; top: 0; z-index: 2; background: #14172f; color: #fff; padding: 10px 16px; font: 14px Inter, system-ui, sans-serif; display: flex; gap: 12px; align-items: center; }
  .bar button { font: inherit; padding: 7px 16px; border-radius: 8px; border: 0; background: #c9a45c; color: #14172f; font-weight: 700; cursor: pointer; }
  .paper { background: transparent; padding: 18px 0; } .paper .sheet { box-shadow: 0 2px 18px rgba(20,23,47,.08); }
  @media print { body { background: #fff; } .bar { display: none; } .paper { padding: 0; } .paper .sheet { box-shadow: none; } }</style></head><body>
  <div class="bar"><button onclick="print()">Save as PDF</button><span>In the print window, choose <b>Save as PDF</b>. Turn on <b>Background graphics</b> for the colours.</span></div>
  <div class="paper">${body}</div></body></html>`;
  const w = window.open("", "_blank");
  if (w) {
    w.document.open(); w.document.write(html); w.document.close();
    const go = () => { try { w.focus(); w.print(); } catch { /* the page has its own button */ } };
    if (w.document.fonts?.ready) w.document.fonts.ready.then(() => setTimeout(go, 150)); else setTimeout(go, 500);
    return;
  }
  // Pop-ups blocked: print from a hidden frame instead.
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 600);
}
(() => { const s = document.createElement("style"); s.textContent = DOC_CSS; document.head.appendChild(s); })();

let docTab = "plan";
/** Shrinks the A4 preview to the space it has, so the page never needs scrolling sideways. */
function fitPaper() {
  const el = $("paper"); if (!el) return;
  const cs = getComputedStyle(el), room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  el.style.setProperty("--fit", Math.min(1, room / 794).toFixed(3)); // A4 is 794px wide on screen
}
window.addEventListener("resize", fitPaper);
async function viewClientDoc(id) {
  const p = await loadProject(id);
  if (!p) return notFound();
  const { d, planState, exts, missingSteps, todo } = docState(p);
  const running = clientJob && clientJob.projectId === id ? clientJob : null;
  const busy = (clientJob && !running) || job;
  const anyPart = !!d.plan?.data || exts.some((x) => x.sec?.text);
  const tabs = [{ id: "plan", title: "Business foundation", state: planState }, ...exts.filter((x) => x.on).map((x) => ({ id: x.id, title: x.title, state: x.state }))];
  if (!tabs.some((t) => t.id === docTab)) docTab = "plan";
  const stateTxt = { ok: '<span class="pill ok">ready</span>', stale: '<span class="pill gold" title="The foundation changed after this was written">out of date</span>', missing: '<span class="pill">not written</span>' };
  const cur = tabs.find((t) => t.id === docTab);
  const curExt = exts.find((x) => x.id === docTab);
  h(`
    ${await projectHead(p, "client")}
    <div class="project">
      ${railHtml(p, "client")}
      <section class="doc-main">
      <div class="doc-side">
        <div class="panel">
          <div class="eyebrow">For the client</div>
          <h3 class="h3">Foundation + scripts</h3>
          <p class="muted small">Part 1 is the business foundation on 2 pages: micro-niche, positioning, ideal client, offer, method and what we need. Then every ad script, then VSL 1 and VSL 2. No diagnosis, no research, no options we didn't pick.</p>
          <ul class="parts">
            <li><span>Business foundation</span>${stateTxt[planState]}</li>
            ${exts.map((x) => `<li><label><input type="checkbox" data-inc="${x.id}" ${x.on ? "checked" : ""} ${running ? "disabled" : ""}> ${esc(x.title)}</label>${x.on ? stateTxt[x.state] : '<span class="muted small">left out</span>'}</li>`).join("")}
          </ul>
          ${missingSteps.length ? `<div class="notice warn small">Finish the foundation first: ${missingSteps.map((s) => `<a href="#/p/${id}/${s}">${esc(SHORT[s])}</a>`).join(", ")}.</div>` : ""}
          ${running ? `<div class="status" id="cdStatus">${icon("refresh", "spin")} <span>${esc(running.status)}</span></div><button class="danger wide" id="stopCd">${icon("stop")} Stop</button>`
            : `<button class="${todo ? "primary" : ""} wide" id="buildCd" ${missingSteps.length || busy || !todo ? "disabled" : ""}>${icon("sparkles")} ${!anyPart ? "Write the client document" : todo ? `Update ${todo} part${todo > 1 ? "s" : ""}` : "Up to date"}</button>`}
          <div id="cdError"></div>
          <div class="btn-pair"><button id="pdfCd" ${anyPart ? "" : "disabled"} class="${!todo && anyPart ? "primary" : ""}">${icon("download")} PDF</button><button id="docxCd" ${anyPart ? "" : "disabled"}>${icon("download")} Word</button></div>
        </div>
        <div class="panel">
          <div class="eyebrow">For your team</div>
          <h3 class="h3">Research &amp; reasoning</h3>
          <p class="muted small">The diagnosis, research, scores, sources and every change you asked for. Keep it for when a client asks how we reached a decision.</p>
          <div class="btn-pair"><button id="pdfRs">${icon("download")} PDF</button><button id="docxRs">${icon("download")} Word</button></div>
        </div>
      </div>
        <div class="tabs">${tabs.map((t) => `<button type="button" data-tab="${t.id}" class="${t.id === docTab ? "active" : ""}">${esc(t.title)}${t.state !== "ok" ? `<i class="tdot ${t.state}"></i>` : ""}</button>`).join("")}
          <span class="spacer"></span>
          ${(docTab === "plan" ? d.plan?.data : curExt?.sec?.text) && !running ? `<button type="button" id="editDoc">${icon("pencil")} Edit</button>${!busy && !missingSteps.length ? `<button type="button" id="redoDoc" title="Write this part again">${icon("refresh")} Rewrite</button>` : ""}` : ""}
        </div>
        <div class="paper preview" id="paper">
          ${docTab === "plan" ? (d.plan?.data ? planHtml(p, d.plan.data) : `<div class="sheet placeholder"><div class="empty">${icon("file", "big")}<h3>The business foundation</h3><p class="muted">Click <b>Write the client document</b>. Claude writes the foundation and the scripts in a few minutes. Keep this tab open.</p></div></div>`)
            : curExt?.sec?.text ? extHtml(p, curExt, curExt.sec.text, partLabels(exts.filter((x) => x.on))[curExt.id]) : `<div class="sheet placeholder"><div class="empty">${icon("file", "big")}<h3>${esc(cur.title)}</h3><p class="muted">Not written yet.</p></div></div>`}
        </div>
        <div id="extEditor" style="display:none"><textarea class="code" id="extText">${esc(curExt?.sec?.text || "")}</textarea></div>
        <div class="row edit-bar" id="editBar" style="display:none"><span class="muted small">${docTab === "plan" ? "Click any text on the page to change it." : "Edit the Markdown text."}</span><span class="spacer"></span><button id="cancelDoc">Cancel</button><button class="primary" id="saveDoc">Save</button></div>
      </section>
    </div>`);
  wireProjectChrome(p);
  fitPaper();
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { docTab = b.dataset.tab; route(); });
  document.querySelectorAll("[data-inc]").forEach((c) => c.onchange = async () => { await updateProject(id, (x) => { x.doc ??= {}; x.doc.include ??= {}; x.doc.include[c.dataset.inc] = c.checked; }); route(); });
  if ($("buildCd")) $("buildCd").onclick = async () => {
    const edited = (planState === "stale" && d.plan?.edited ? ["Business foundation"] : []).concat(exts.filter((x) => x.on && x.state === "stale" && x.sec?.edited).map((x) => x.title));
    if (edited.length && !confirm(`Your hand edits to ${edited.join(", ")} will be replaced because the foundation changed. Continue?`)) return;
    if (!requireKey()) return;
    try { await buildClientDoc(id); route(); } catch (e) { alert(e.message); }
  };
  if ($("redoDoc")) $("redoDoc").onclick = async () => {
    const edited = docTab === "plan" ? d.plan?.edited : curExt?.sec?.edited;
    if (!confirm(edited ? "Replace your edits and write this part again?" : "Write this part again?")) return;
    if (!requireKey()) return;
    try { await buildClientDoc(id, { only: [docTab] }); route(); } catch (e) { alert(e.message); }
  };
  if ($("stopCd")) $("stopCd").onclick = () => { clientJob?.abort.abort(); $("stopCd").disabled = true; $("stopCd").textContent = "Stopping…"; };
  $("pdfCd").onclick = async () => {
    const fresh = await Store.get(id); const st = docState(fresh);
    if (st.todo && !confirm(`${st.todo} part${st.todo > 1 ? "s are" : " is"} not written or out of date. Download the PDF anyway?`)) return;
    printPages(`${fresh.name} - Foundation and scripts`, clientPackHtml(fresh));
  };
  $("docxCd").onclick = async () => { const fresh = await Store.get(id); download(`${safeName(fresh.name)}-foundation-and-scripts.docx`, markdownToDocx(clientPackMarkdown(fresh))); };
  $("pdfRs").onclick = async () => { const fresh = await Store.get(id); printPages(`${fresh.name} - Research and reasoning (internal)`, researchHtml(fresh)); };
  $("docxRs").onclick = async () => { const fresh = await Store.get(id); download(`${safeName(fresh.name)}-research-and-reasoning-INTERNAL.docx`, markdownToDocx(researchMarkdown(fresh))); };
  if ($("editDoc")) $("editDoc").onclick = () => {
    $("editDoc").disabled = true; $("editBar").style.display = "";
    if (docTab === "plan") { $("paper").innerHTML = planHtml(p, d.plan.data, true); $("paper").querySelector("[contenteditable]")?.focus(); }
    else { $("paper").style.display = "none"; $("extEditor").style.display = ""; $("extText").focus(); }
  };
  if ($("cancelDoc")) $("cancelDoc").onclick = () => route();
  if ($("saveDoc")) $("saveDoc").onclick = async () => {
    if (docTab === "plan") {
      const data = normPlan(structuredClone(d.plan.data));
      $("paper").querySelectorAll("[data-k]").forEach((el) => {
        const path = el.dataset.k.split("."); let o = data;
        for (const k of path.slice(0, -1)) o = o[k];
        o[path.at(-1)] = el.innerText.replace(/\s+/g, " ").trim();
      });
      for (const k of ["includes", "bonuses"]) data.offer[k] = data.offer[k].filter(Boolean);
      data.needFromYou = data.needFromYou.filter(Boolean);
      data.niche.why = data.niche.why.filter(Boolean);
      if (data.idealClient) for (const k of ["pains", "tried", "words"]) data.idealClient[k] = data.idealClient[k].filter(Boolean);
      await updateProject(id, (x) => { Object.assign(x.doc.plan, { data, edited: true, at: nowIso(), by: Team.me() }); });
    } else {
      const text = $("extText").value;
      await updateProject(id, (x) => { Object.assign(x.doc.ext[docTab], { text, edited: true, at: nowIso(), by: Team.me() }); });
    }
    notice("Saved"); route();
  };
  if (running) {
    const listener = (type, data) => {
      if (type === "status") { const el = document.querySelector("#cdStatus span"); if (el) el.textContent = data; }
      else if (type === "error") { const el = $("cdError"); if (el) el.innerHTML = `<div class="error">${esc(data)}</div>`; }
      else if (type === "idle") { const err = $("cdError")?.innerHTML; route().then(() => { if (err && $("cdError")) $("cdError").innerHTML = err; }); }
      else if (type === "section") { docTab = data; route(); }
    };
    running.listeners.add(listener);
    viewCleanup = async () => { running.listeners.delete(listener); };
  }
}

// ============================================================ views: client intel (why clients chose the agency)
async function viewIntel() {
  const qs = INTERNAL_SECTIONS.flatMap((s) => s.questions);
  const list = (await Store.all()).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const answerOf = (p, q) => (p.answers || []).find((a) => norm(a.question) === norm(q.title))?.answer || "";
  const rows = list.filter((p) => qs.some((q) => answerOf(p, q)));
  h(`
    <div class="row"><h1>Client intel</h1><span class="spacer"></span>${rows.length ? `<button id="intelCsv">Download as CSV</button>` : ""}</div>
    <p class="muted">Answers to the "Working with us" section of the onboarding form: why clients chose you, what pushed them to book, what nearly stopped them. These are never used to generate a client's foundation.</p>
    ${rows.length ? `
    <div class="panel" style="margin-bottom:16px"><h2 style="margin-top:0">Biggest hesitations before joining</h2>
      ${(() => {
        const hq = qs.find((q) => q.type === "checkbox");
        if (!hq) return "";
        const counts = new Map();
        for (const p of rows) { const v = answerOf(p, hq); for (const o of hq.options) if (v.includes(o)) counts.set(o, (counts.get(o) || 0) + 1); }
        return `<ul>${hq.options.map((o) => `<li>${esc(o)}: <b>${counts.get(o) || 0}</b> of ${rows.length}</li>`).join("")}</ul>`;
      })()}
    </div>
    ${rows.map((p) => `<div class="panel" style="margin-bottom:16px">
      <div class="row"><h2 style="margin:0"><a href="#/p/${p.id}">${esc(p.name)}</a></h2><span class="muted small">Added ${fmtDate(p.createdAt)}</span></div>
      ${qs.map((q) => answerOf(p, q) ? `<p style="margin:12px 0 0"><b>${esc(q.title)}</b><br>${esc(answerOf(p, q)).replace(/\n/g, "<br>")}</p>` : "").join("")}
    </div>`).join("")}` : `<div class="panel"><p class="muted" style="margin:0">No answers yet. They appear here once a client who filled the "Working with us" section is added (from the Google Form CSV or the in-tool questionnaire).</p></div>`}`);
  if ($("intelCsv")) $("intelCsv").onclick = () => {
    const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [["Client", "Added", ...qs.map((q) => q.title)], ...rows.map((p) => [p.name, String(p.createdAt).slice(0, 10), ...qs.map((q) => answerOf(p, q))])].map((r) => r.map(cell).join(",")).join("\r\n");
    download(`client-intel-${nowIso().slice(0, 10)}.csv`, "\ufeff" + csv, "text/csv");
  };
}

// ============================================================ views: questionnaire
function viewQuestionnaire() {
  const n = QUESTIONNAIRE.sections.reduce((a, s) => a + s.questions.length, 0);
  h(`
    <div class="row"><h1>Onboarding questionnaire</h1><span class="spacer"></span>
      <button id="dlGs">Download Google Form script (.gs)</button><button id="dlMd">Download as Markdown</button></div>
    <div class="panel" style="margin-bottom:16px">
      <b>Build the Google Form in one click:</b>
      <ol>
        <li>Download the Google Form script above.</li>
        <li>Open <a href="https://script.google.com" target="_blank" rel="noopener">script.google.com</a> → New project → delete the sample code → paste the file's contents.</li>
        <li>Click Run (function <code>createFoundationForm</code>) and approve the permissions.</li>
        <li>Open the execution log: it shows the form's edit link and the link to send to clients.</li>
        <li>In the form's Responses tab, link it to a Google Sheet. To start a client, download the sheet as CSV and import it under New client.</li>
      </ol>
      <p class="muted small">${n} questions in ${QUESTIONNAIRE.sections.length} sections. Section 4 is the clarity diagnosis block. ${INTERNAL_SECTIONS.map((s) => `"${esc(s.title)}"`).join(", ")} is for your own intel: it shows under <a href="#/intel">Client intel</a> and is never sent to Claude.</p>
    </div>
    <div class="panel doc">${md(questionnaireMarkdown())}</div>`);
  $("dlGs").onclick = () => download("create-google-form.gs", questionnaireAppsScript(), "text/plain");
  $("dlMd").onclick = () => download("onboarding-questionnaire.md", questionnaireMarkdown(), "text/markdown");
}

// ============================================================ views: frameworks
async function viewFrameworks(name) {
  const names = Object.keys(FRAMEWORKS_DEFAULT).sort();
  const current = names.includes(name) ? name : names[0];
  const overrides = new Map((await Store.fwAll()).map((o) => [o.name, o]));
  const text = overrides.get(current)?.text ?? FRAMEWORKS_DEFAULT[current];
  h(`
    <h1>Frameworks</h1>
    <p class="muted">These are the instructions the tool follows for each step. Edit them to change how the foundation is built. Edits are saved in this browser and apply to the next generation; "Reset to original" brings back the built-in version.</p>
    <div class="project">
      <div class="panel steps">${names.map((f) => `<a href="#/frameworks/${encodeURIComponent(f)}" class="${f === current ? "active" : ""}"><span>${esc(f)}</span>${overrides.has(f) ? '<span class="badge done">edited</span>' : ""}</a>`).join("")}</div>
      <div class="panel">
        <textarea class="code" id="fw">${esc(text)}</textarea>
        <div class="row" style="margin-top:8px"><button class="primary" id="saveFw">Save</button>
          ${overrides.has(current) ? `<button id="resetFw">Reset to original</button>` : ""}
          <span id="fwSaved" class="muted small"></span></div>
      </div>
    </div>`);
  $("saveFw").onclick = async () => {
    const v = $("fw").value;
    if (v === FRAMEWORKS_DEFAULT[current]) await Store.fwDel(current); else await Store.fwPut(current, v);
    route();
  };
  if ($("resetFw")) $("resetFw").onclick = async () => { if (confirm("Discard your edits to this framework?")) { await Store.fwDel(current); route(); } };
}

// ============================================================ views: settings
function viewSettings() {
  const s = settings();
  h(`
    <h1>Settings</h1>
    <div class="panel">
      <div class="kv">
        <label for="apiKey"><b>Anthropic API key</b></label>
        <div><input type="password" id="apiKey" value="${esc(s.apiKey)}" placeholder="sk-ant-..." autocomplete="off">
          <div class="help" style="margin-top:6px">Create one at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com → API keys</a>. It is stored only in this browser and sent only to Anthropic. Don't use this file on a shared computer.</div></div>
        <label for="modelSel"><b>Model</b></label>
        <div><select id="modelSel" style="width:auto">${[...new Set([s.model, ...MODELS])].map((m) => `<option ${m === s.model ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>
          <span class="help">claude-opus-5-5 is recommended.</span></div>
        <label for="effortSel"><b>Thinking effort</b></label>
        <div><select id="effortSel" style="width:auto">${EFFORTS.map((e) => `<option ${e === s.effort ? "selected" : ""}>${e}</option>`).join("")}</select>
          <span class="help">Higher = deeper thinking, slower and more expensive. "high" is recommended.</span></div>
        <label for="research"><b>Web research</b></label>
        <label><input type="checkbox" id="research" ${s.research ? "checked" : ""}> Let research steps search the web (niche, positioning, avatar, offer, ads)</label>
        <label for="practice"><b>Practice mode</b></label>
        <label><input type="checkbox" id="practice" ${s.practice ? "checked" : ""}> Fill steps with placeholder text instead of calling the API (free, for trying the tool)</label>
      </div>
      <div class="row" style="margin-top:16px"><button class="primary" id="saveSettings">Save</button><button id="testKey">Test API key</button><span id="settingsMsg" class="small"></span></div>
    </div>
    <h2 id="form-sync">Onboarding form</h2>
    ${Team.conn() ? `<div class="panel">
      <p style="margin-top:0"><b>${lastSync && !lastSync.ok ? "Not syncing right now: see the message below." : `${icon("check")} Connected through your Delivery Tracker login.`}</b> There is no link or key to fill in. New form answers appear under Clients for the whole team. The tool checks when it opens and every 5 minutes while it's open.</p>
      <p id="syncStatus">${syncSummary()}</p>
      <div class="row"><button class="primary" id="syncNow">${icon("refresh")} Check form now</button></div>
    </div>` : `
    <div class="panel">
      <p style="margin-top:0">Connect your onboarding Google Form so every new response appears under Clients automatically, with no CSV downloads. If a client edits their response, their answers update here too. The tool checks when it opens and every 5 minutes while it's open.</p>
      <ol class="small">
        <li><button type="button" id="dlSync">Download the sync script</button> (it's already set to your form).</li>
        <li>Open <a href="https://script.google.com" target="_blank" rel="noopener">script.google.com</a> signed in to the account that owns the form → New project → delete the sample code → paste the file.</li>
        <li>Choose <code>setup</code> in the toolbar → Run → approve. The execution log shows your <b>sync key</b>.</li>
        <li>Deploy → New deployment → gear icon → Web app. Execute as: <b>Me</b>. Who has access: <b>Anyone</b>. Deploy, then copy the <b>Web app URL</b>.</li>
        <li>Paste both below and click Save sync.</li>
      </ol>
      <div class="kv">
        <label for="syncUrl"><b>Web app URL</b></label>
        <input type="text" id="syncUrl" value="${esc(s.formSyncUrl)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off">
        <label for="syncKey"><b>Sync key</b></label>
        <input type="password" id="syncKey" value="${esc(s.formSyncKey)}" autocomplete="off">
      </div>
      <div class="row" style="margin-top:16px"><button class="primary" id="saveSync">Save sync</button>${s.formSyncUrl ? `<button id="stopSync">Turn off</button>` : ""}<span id="syncMsg" class="small"></span></div>
      <p class="muted small">Only someone with both the URL and the key can read the responses. Keep them private. To cut access, archive the deployment in Apps Script.</p>
    </div>`}
    <p class="muted small" style="margin-top:16px">Each step is one request to Claude. Token use is shown under every step. A full foundation typically costs a few US dollars, more with higher effort and more research.</p>`);
  if ($("syncNow")) $("syncNow").onclick = async () => {
    $("syncNow").disabled = true; $("syncNow").innerHTML = `${icon("refresh", "spin")} Checking…`;
    try { await syncForm(); } catch { /* shown in the status line */ }
    if ($("syncNow")) { $("syncNow").disabled = false; $("syncNow").innerHTML = `${icon("refresh")} Check form now`; $("syncStatus").innerHTML = syncSummary(); }
  };
  if ($("dlSync")) $("dlSync").onclick = () => download("form-sync.gs", FORM_SYNC_SCRIPT, "text/plain");
  if ($("saveSync")) $("saveSync").onclick = async () => {
    const url = $("syncUrl").value.trim(), key = $("syncKey").value.trim();
    if (!url || !key) { $("syncMsg").textContent = "Paste both the Web app URL and the sync key."; return; }
    $("syncMsg").textContent = "Connecting…";
    try {
      const data = await fetchFormResponses(url, key);
      saveSettings({ formSyncUrl: url, formSyncKey: key });
      const r = await syncForm();
      $("syncMsg").innerHTML = `<span class="ok">Connected to "${esc(data.form)}": ${data.count} response${data.count === 1 ? "" : "s"}. ${r.added.length} new client${r.added.length === 1 ? "" : "s"} added${r.updated.length ? `, ${r.updated.length} updated` : ""}.</span> <a href="#/">See clients</a>`;
    } catch (e) { $("syncMsg").innerHTML = `<span style="color:var(--err)">${esc(e.message)}</span>`; }
  };
  if ($("stopSync")) $("stopSync").onclick = () => { saveSettings({ formSyncUrl: "", formSyncKey: "" }); lastSync = null; viewSettings(); $("syncMsg").textContent = "Sync turned off. Clients already imported stay."; };
  const read = () => ({ apiKey: $("apiKey").value.trim(), model: $("modelSel").value, effort: $("effortSel").value, research: $("research").checked, practice: $("practice").checked && !$("apiKey").value.trim(), fallbacks: true, formSyncUrl: settings().formSyncUrl, formSyncKey: settings().formSyncKey });
  // Practice mode only makes sense without a key: typing a key switches it off.
  $("apiKey").oninput = () => { if ($("apiKey").value.trim()) $("practice").checked = false; };
  $("practice").onchange = () => { if ($("practice").checked && $("apiKey").value.trim()) { $("practice").checked = false; $("settingsMsg").innerHTML = "Practice mode is only for trying the tool without a key. Clear the key first if you really want it."; } };
  $("saveSettings").onclick = async () => {
    const v = saveSettings(read());
    await route();
    $("settingsMsg").innerHTML = v.apiKey ? '<span class="ok">Saved. Real generation is on: steps now call Claude.</span>' : v.practice ? '<span class="ok">Saved. Practice mode is on (placeholder text, no API calls).</span>' : '<span class="ok">Saved.</span> Add your API key to generate.';
  };
  $("testKey").onclick = async () => {
    const v = read();
    if (!v.apiKey) { $("settingsMsg").textContent = "Enter a key first."; return; }
    $("settingsMsg").textContent = "Testing…";
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": v.apiKey, "anthropic-version": API_VERSION, "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify({ model: v.model, max_tokens: 64, output_config: { effort: "low" }, messages: [{ role: "user", content: "Reply with the single word OK." }] }),
      });
      if (res.ok) {
        saveSettings({ ...v, practice: false });
        await route();
        $("settingsMsg").innerHTML = `<span class="ok">The key works with ${esc(v.model)} and is saved. Real generation is on.</span>`;
        return;
      }
      let j = null; try { j = await res.json(); } catch { /* ignore */ }
      $("settingsMsg").innerHTML = `<span style="color:var(--err)">${esc(friendlyError(res.status, j?.error?.type || "", j?.error?.message || ""))}</span>`;
    } catch (e) {
      $("settingsMsg").innerHTML = `<span style="color:var(--err)">Could not reach the Anthropic API: ${esc(e.message)}</span>`;
    }
  };
}

// ============================================================ start
route();
autoSync();
