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
    task: "Run the full micro-niche process for this client: categories → subcategories (specific issues) → 6-point scoring with inverse competition → top 3 → one recommendation. Research the market before scoring severity, awareness, competition and paying capacity." },
  { id: "positioning", title: "2. Positioning", file: "03-positioning.md", maxSearches: 15,
    task: "Build the 7-petal 'me only' positioning for the chosen micro-niche. Research competitors and the outcomes/timeframes they promise before writing petal 4. Aim for all six petals combined." },
  { id: "avatar", title: "3. Customer avatar (PQFRR)", file: "04-avatar.md", maxSearches: 25,
    task: "Do deep voice-of-customer research for this avatar first (Reddit, Quora, YouTube comments, reviews, forums; India-specific where possible), then build the PQFRR avatar with 10 distinct angles and 11 pm thoughts." },
  { id: "offer", title: "4. Offer", file: "05-offer.md", maxSearches: 12,
    task: "Research competitor offers and prices in this niche, then build the no-brainer offer with the value equation, worked at a deep level." },
  { id: "ads", title: "5. Ad scripts", file: "06-ad-scripts.md", maxSearches: 8,
    task: "Write the ad scripts. Every script uses a different creative angle; hooks come from the avatar's 11 pm thoughts and questions; the offer, guarantee and mechanism must match the earlier steps exactly." },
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
const Store = {
  all: () => idb("projects", "readonly", (s) => s.getAll()),
  get: (id) => idb("projects", "readonly", (s) => s.get(id)),
  put: (p) => { p.updatedAt = nowIso(); return idb("projects", "readwrite", (s) => s.put(p)); },
  del: (id) => idb("projects", "readwrite", (s) => s.delete(id)),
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

// ============================================================ intake
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function parseCsv(text) {
  const rows = []; let row = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
function csvToResponses(text) {
  const rows = parseCsv(String(text).replace(/^﻿/, ""));
  if (rows.length < 2) throw new Error("The CSV needs a header row and at least one response row.");
  const [header, ...data] = rows;
  const sectionOf = new Map();
  for (const s of QUESTIONNAIRE.sections) for (const item of s.questions) sectionOf.set(norm(item.title), s.title);
  const nameCol = header.findIndex((h) => /full name|^name$/i.test(h.trim()));
  return data.map((r, i) => ({
    label: (nameCol >= 0 && r[nameCol]?.trim()) || `Response ${i + 1}`,
    answers: header
      .map((h, c) => ({ question: h.trim(), answer: (r[c] ?? "").trim(), section: sectionOf.get(norm(h)) }))
      .filter((a) => a.question && a.answer && !/^timestamp$/i.test(a.question))
      .map((a) => (a.section ? a : { question: a.question, answer: a.answer })),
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
      context += hasOutput(st) ? `<output>\n${st.output.trim()}\n</output>\n` : `<output>(not generated)</output>\n`;
      context += `</step>`;
    }
  }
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
  cb.onStatus("Researching: practice query");
  cb.onThinking("Practice reasoning summary.");
  for (const chunk of body.match(/[\s\S]{1,40}/g) || []) {
    if (cb.signal.aborted) throw new Error("Stopped.");
    await sleep(12);
    cb.onText(chunk);
  }
  return { text: body.trim(), reasoning: "Practice reasoning summary.", sources: [{ title: "Example source", url: "https://example.com" }], usage: { input: 0, output: 0, searches: 0 }, model: "practice" };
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
          p.steps[stepId].status = "running"; p.steps[stepId].error = "";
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
          Object.assign(st, { output: result.text, reasoning: result.reasoning, sources: result.sources, usage: result.usage, model: result.model, status: "done", approved: false, error: "", updatedAt: nowIso() });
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
    .map((s) => p.steps[s.id].output.trim().replace(/^(#{1,5}) /gm, "#$1 "));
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
const formSyncOn = () => { const s = settings(); return !!(s.formSyncUrl && s.formSyncKey); };
const SECTION_OF = new Map(QUESTIONNAIRE.sections.flatMap((s) => s.questions.map((q) => [norm(q.title), s.title])));
const withSections = (list) => list.map((a) => { const section = SECTION_OF.get(norm(a.question)); return section ? { question: a.question, answer: a.answer, section } : { question: a.question, answer: a.answer }; });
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

let syncing = null; let lastSync = null;
/** Pulls form responses: new ones become clients, edited ones update that client's intake. */
async function syncForm({ quiet = false } = {}) {
  if (!formSyncOn()) return null;
  if (syncing) return syncing;
  syncing = (async () => {
    const s = settings();
    try {
      const data = await fetchFormResponses(s.formSyncUrl, s.formSyncKey);
      const st = syncState();
      const all = await Store.all();
      const byResp = new Map(all.filter((p) => p.formResponseId).map((p) => [p.formResponseId, p]));
      const byEmail = new Map(all.filter((p) => !p.formResponseId && emailOf(p.answers)).map((p) => [emailOf(p.answers), p]));
      const added = [], updated = [];
      for (const r of data.responses || []) {
        if (!r?.id) continue;
        const answers = withSections(r.answers || []);
        const existing = byResp.get(r.id);
        if (existing) {
          if (existing.formSubmittedAt !== r.submittedAt && !(job && job.projectId === existing.id)) {
            await updateProject(existing.id, (p) => { p.answers = answers; p.formSubmittedAt = r.submittedAt; p.intakeChangedAt = nowIso(); });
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
            await Store.put({ id: uid(), name, createdAt: now, updatedAt: now, answers, extraNotes: "", steps: {}, formResponseId: r.id, formSubmittedAt: r.submittedAt, fromForm: true });
            added.push(name);
          }
        }
        st.seen[r.id] = r.submittedAt;
      }
      saveSyncState(st);
      lastSync = { at: nowIso(), ok: true, total: (data.responses || []).length, added, updated };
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
  return `Google Form: last checked ${new Date(lastSync.at).toLocaleTimeString()} · ${lastSync.total} response${lastSync.total === 1 ? "" : "s"} in the form${bits.length ? " · " + bits.join(" · ") : " · nothing new"}`;
}
async function autoSync() {
  if (!formSyncOn()) return;
  const r = await syncForm({ quiet: true });
  if (r && /^#?\/?$/.test(location.hash) && !job) route(); // refresh the client list
  else if (r?.added?.length || r?.updated?.length) { const el = document.getElementById("syncStatus"); if (el) el.innerHTML = syncSummary(); }
}
setInterval(autoSync, 5 * 60 * 1000);

// ============================================================ router
const h = (html) => { $app.innerHTML = html; };
let viewCleanup = null;
async function route() {
  if (viewCleanup) { const c = viewCleanup; viewCleanup = null; await c(); }
  document.body.classList.remove("has-dock");
  const s = settings();
  $("model").textContent = s.practice ? "PRACTICE MODE (no API calls)" : s.apiKey ? `Model: ${s.model} · effort ${s.effort}` : "No API key yet → Settings";
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  try {
    if (parts[0] === "new") return await viewNew();
    if (parts[0] === "settings") return viewSettings();
    if (parts[0] === "questionnaire") return viewQuestionnaire();
    if (parts[0] === "intel") return await viewIntel();
    if (parts[0] === "frameworks") return await viewFrameworks(parts[1]);
    if (parts[0] === "p" && parts[2] === "intake") return await viewIntake(parts[1]);
    if (parts[0] === "p" && parts[2] === "client") return await viewClientDoc(parts[1]);
    if (parts[0] === "p") return await viewProject(parts[1], parts[2]);
    return await viewHome();
  } catch (e) {
    h(`<div class="error">${esc(e.message || e)}</div>`);
  }
}
window.addEventListener("hashchange", route);

// ============================================================ views: home + backup
async function viewHome() {
  const list = (await Store.all()).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const s = settings();
  h(`
    ${!s.apiKey && !s.practice ? `<div class="notice">Start in <a href="#/settings">Settings</a>: add your Anthropic API key (or turn on Practice mode to try the tool for free).</div>` : ""}
    <div class="row"><h1>Clients</h1><span class="spacer"></span>
      <button id="importBackup">Restore from backup</button>
      ${list.length ? `<button id="backupAll">Back up all clients</button>` : ""}
      ${formSyncOn() ? `<button id="syncNow">Check Google Form now</button>` : ""}
      <a class="btn primary" href="#/new">+ New client</a></div>
    <p class="small" id="syncStatus" style="margin:0 0 12px">${syncSummary()}</p>
    <div class="panel" style="padding:0">
      ${list.length ? `<ul class="list">${list.map((p) => `
        <li><a href="#/p/${p.id}">${esc(p.name)}</a>${p.fromForm && !Object.values(p.steps || {}).some((x) => x?.output) ? ' <span class="badge done">new from form</span>' : ""}${p.intakeChangedAt && Object.values(p.steps || {}).some((x) => x?.output && x.updatedAt < p.intakeChangedAt) ? ' <span class="badge running" title="The client edited their form answers after steps were generated">answers changed</span>' : ""}<span class="muted small">Updated ${fmtDate(p.updatedAt)}</span></li>`).join("")}</ul>`
      : `<p style="padding:20px" class="muted">No clients yet. Create one from a Google Form response, or fill in the questionnaire.</p>`}
    </div>
    <p class="muted small">Clients are saved in this browser only. Use "Back up all clients" regularly, and "Restore from backup" to move them to another computer or browser.</p>
    <input type="file" id="backupFile" accept=".json,application/json" style="display:none">`);
  if ($("backupAll")) $("backupAll").onclick = () => download(`foundation-builder-backup-${nowIso().slice(0, 10)}.json`, JSON.stringify({ app: "foundation-builder", version: 1, projects: list }, null, 2), "application/json");
  $("importBackup").onclick = () => $("backupFile").click();
  if ($("syncNow")) $("syncNow").onclick = async () => {
    $("syncNow").disabled = true; $("syncNow").textContent = "Checking…";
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
        await idb("projects", "readwrite", (s) => s.put(p));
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
          <div class="help">In the Google Sheet linked to the form: File → Download → Comma-separated values (.csv). Choose the file (or paste its contents) and pick the client's row.</div>
          <input type="file" id="csvFile" accept=".csv,text/csv">
          <textarea id="csvText" placeholder="…or paste the CSV here" style="margin-top:8px"></textarea>
          <div class="row" style="margin-top:8px"><button type="button" id="parseCsv">Read CSV</button><select id="csvRow" style="width:auto;display:none"></select></div>
          <div id="csvInfo" class="muted small"></div>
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
    $("csvInfo").textContent = r ? `${r.answers.length} answers found for ${r.label}.` : "";
  };
  $("csvFile").onchange = async (e) => { const f = e.target.files[0]; if (f) { $("csvText").value = await f.text(); $("parseCsv").click(); } };
  $("parseCsv").onclick = () => {
    try {
      responses = csvToResponses($("csvText").value);
      const sel = $("csvRow");
      sel.innerHTML = responses.map((r, i) => `<option value="${i}">${esc(r.label)}</option>`).join("");
      sel.style.display = "";
      sel.value = String(responses.length - 1);
      sel.onchange = () => { form.clientName.value = responses[sel.value].label; info(); };
      if (!form.clientName.value.trim()) form.clientName.value = responses[sel.value].label;
      info();
    } catch (err) { $("csvInfo").textContent = err.message; }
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
    <div class="row"><h1>Intake: ${esc(p.name)}</h1><span class="spacer"></span><a href="#/p/${id}">← Back to foundation</a></div>
    <p class="muted small">Changes here affect the steps you generate or regenerate from now on.</p>
    <form id="intakeForm" novalidate>
      <div class="panel" style="margin-bottom:16px"><label class="q">Client name</label><input type="text" name="clientName" value="${esc(p.name)}">
        <label class="q">Extra notes</label><textarea name="extraNotes" style="min-height:160px">${esc(p.extraNotes)}</textarea></div>
      ${questionnaireForm(p.answers)}
      <div class="row"><button class="primary" type="submit">Save intake</button><span class="spacer"></span><button type="button" class="danger" id="deleteClient">Delete this client</button></div>
    </form>`);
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
    if (!confirm(`Delete ${p.name} and their whole foundation from this browser? This cannot be undone unless you have a backup.`)) return;
    await Store.del(id); location.hash = "#/";
  };
}

// ============================================================ views: project / foundation
const dockMin = () => { try { return localStorage.getItem("fb.dockMin") === "1"; } catch { return false; } };
function stepBadge(st, running) {
  if (running) return `<span class="badge running">running</span>`;
  if (!st || (!st.output && st.status !== "error")) return `<span class="badge">not started</span>`;
  if (!st.output) return `<span class="badge error">error</span>`;
  if (!hasOutput(st)) return `<span class="badge practice" title="Placeholder text from Practice mode. Generate this step for real.">practice text</span>`;
  if (st.approved) return `<span class="badge approved">approved</span>`;
  return `<span class="badge done">draft</span>`;
}

async function viewProject(id, stepId) {
  const p = await Store.get(id);
  if (!p) return h(`<div class="error">Client not found. <a href="#/">Back to clients</a></div>`);
  // A step left "running" by a closed tab is reset.
  let fixed = false;
  for (const st of Object.values(p.steps)) if (st?.status === "running" && job?.projectId !== id) { st.status = st.output ? "done" : "error"; st.error = "Interrupted (the tab was closed or reloaded). Run it again."; fixed = true; }
  if (fixed) await Store.put(p);

  const running = job && job.projectId === id ? job : null;
  const otherRunning = job && job.projectId !== id ? job : null;
  const step = stepById(stepId) || (running && stepById(running.step)) || STEPS.find((s) => !hasOutput(p.steps[s.id])) || STEPS[0];
  const st = p.steps[step.id] || emptyStep();
  const isRunningHere = running && running.step === step.id;
  const missing = missingPrereqs(p, step.id);
  const sNow = settings();
  const practiceSteps = STEPS.filter((s) => isPracticeOutput(p.steps[s.id]));
  const real = hasOutput(st);

  h(`
    ${sNow.practice ? `<div class="notice warn"><b>Practice mode is on.</b> Nothing is sent to Claude, so every step gets placeholder text. To build the real foundation, open <a href="#/settings">Settings</a>, add your API key and click Save.</div>` : ""}
    ${!sNow.practice && !sNow.apiKey ? `<div class="notice warn"><b>No API key yet.</b> Add it in <a href="#/settings">Settings</a> to generate this foundation.</div>` : ""}
    ${!sNow.practice && practiceSteps.length ? `<div class="notice warn"><b>${practiceSteps.length} step${practiceSteps.length > 1 ? "s hold" : " holds"} practice placeholder text</b>, not a real answer. ${!running ? `<button id="realAll" class="primary" ${otherRunning ? "disabled" : ""}>Generate the real foundation from ${esc(STEPS.find((s) => !hasOutput(p.steps[s.id]))?.title || STEPS[0].title)}</button>` : ""}</div>` : ""}
    <div class="row" style="margin-bottom:12px">
      <h1 style="margin:0">${esc(p.name)}</h1><span class="spacer"></span>
      <a class="btn" href="#/p/${id}/intake">Edit intake</a>
      <button id="exportDocx">Export .docx</button>
      <button id="exportMd">Export .md</button>
      <button id="backupOne" title="Save this client to a file you can restore later">Back up</button>
      <a class="btn primary" href="#/p/${id}/client" title="One clean PDF for the client: final decisions, why, outcome and next steps">Client PDF</a>
    </div>
    <div class="project">
      <div class="panel steps">
        ${STEPS.map((s) => `<a href="#/p/${id}/${s.id}" class="${s.id === step.id ? "active" : ""}"><span>${esc(s.title)}</span>${stepBadge(p.steps[s.id], running?.step === s.id)}</a>`).join("")}
        <hr style="border:0;border-top:1px solid var(--line)">
        <p class="small muted">Work top to bottom. Your decisions on each step are fed into every later step.</p>
      </div>
      <div>
        <div class="panel">
          <div class="row">
            <h2 style="margin:0">${esc(step.title)}</h2>
            ${step.maxSearches ? `<span class="badge">web research</span>` : ""}
            <span class="spacer"></span>
            ${running ? `<button class="danger" id="stop">Stop</button>` : `
              <button class="primary" id="run" ${missing.length || otherRunning ? "disabled" : ""}>${real ? "Regenerate" : "Generate"}</button>
              <button id="runAll" ${missing.length || otherRunning ? "disabled" : ""} title="Runs this step and every later step that has no output yet, using the recommendations as-is.">Run this + all remaining</button>`}
          </div>
          ${missing.length ? `<div class="status">Generate the earlier steps first: ${missing.map(esc).join(", ")}.</div>` : ""}
          ${otherRunning ? `<div class="status">Another client is generating right now. <a href="#/p/${otherRunning.projectId}/${otherRunning.step}">Open it</a>.</div>` : ""}
          ${running && !isRunningHere ? `<div class="status">Currently generating <a href="#/p/${id}/${running.step}">${esc(stepById(running.step).title)}</a>${running.queue.length ? ` (then ${running.queue.length} more)` : ""}.</div>` : ""}
          ${st.error && !isRunningHere ? `<div class="error">${esc(st.error)}</div>` : ""}
          ${!running && !missing.length && !otherRunning && !real ? `
            <details ${real ? "" : "open"}><summary>${real ? "Regenerate with feedback" : "Extra direction for this step (optional)"}</summary>
              <textarea id="feedback" placeholder="${real ? "What should change? e.g. 'Competition scores are too generous, recheck with research. Add a niche for working mothers.'" : "e.g. 'Client wants to stay in women's health. Avoid PCOS, too crowded.'"}"></textarea>
            </details>` : ""}
          <div id="live" style="${isRunningHere ? "" : "display:none"}">
            <div class="status" id="liveStatus">${esc(running?.status || "Starting…")}</div>
            <details><summary>Claude's reasoning (live summary)</summary><div class="reasoning" id="liveThinking"></div></details>
            <div class="doc" id="liveText"></div>
          </div>
        </div>

        <aside class="dock ${dockMin() ? "min" : ""}" id="dock" aria-label="Your decisions for this step">
          <div class="dock-head">
            <div class="dock-tabs">
              <button type="button" data-dock="notes" class="active">Your decisions${st.notes?.trim() ? " ✓" : ""}</button>
              ${real && !running && !missing.length && !otherRunning ? `<button type="button" data-dock="fb">Regenerate with feedback</button>` : ""}
            </div>
            <span class="spacer"></span>
            <button type="button" id="dockMin" class="dock-btn" title="Minimise / open (Alt+D)">${dockMin() ? "▴" : "▾"}</button>
          </div>
          <div class="dock-body">
            <div data-pane="notes">
              <div class="help">Type as you read: pick the niche, override a score, reject a petal, correct a fact. Passed to every later step and overrides the draft. <b>Saved automatically.</b></div>
              <textarea id="notes" placeholder="e.g. 'Go with niche #2. Client confirmed passion 9 / mastery 8. Drop the guarantee, client can't afford it.'">${esc(st.notes)}</textarea>
              <div class="row">
                ${st.output ? `<button type="button" id="quoteSel" title="Select a sentence in the document, then click here to add it to your decisions">❝ Quote selected text</button>` : ""}
                ${st.output ? `<label><input type="checkbox" id="approved" ${st.approved ? "checked" : ""}> Approved</label>` : ""}
                <span class="spacer"></span>
                <span class="muted small" id="notesSaved">${st.notes?.trim() ? "Saved" : ""}</span>
              </div>
            </div>
            ${real && !running && !missing.length && !otherRunning ? `
            <div data-pane="fb" style="display:none">
              <div class="help">What should change? Claude rewrites the whole step using this feedback, and keeps the current version in history.</div>
              <textarea id="feedback" placeholder="e.g. 'Competition scores are too generous, recheck with research. Add a niche for working mothers.'"></textarea>
              <div class="row">${st.output ? `<button type="button" id="quoteSelFb">❝ Quote selected text</button>` : ""}<span class="spacer"></span><button type="button" class="primary" id="regenFb">Regenerate with this feedback</button></div>
            </div>` : ""}
          </div>
        </aside>

        ${st.output ? `
        <div class="panel" style="margin-top:16px">
          <div class="row">
            ${!real ? `<div class="notice warn" style="margin:0 0 10px">This is practice placeholder text, not a real answer. Click <b>Generate</b> above.</div>` : ""}
            <span class="muted small">Last updated ${fmtDate(st.updatedAt)}${st.usage ? ` · ${st.usage.searches} searches · ${Math.round(st.usage.input / 1000)}k in / ${Math.round(st.usage.output / 1000)}k out tokens` : ""}${st.model ? ` · ${esc(st.model)}` : ""}</span>
            <span class="spacer"></span>
            ${st.history?.length ? `<select id="history" style="width:auto"><option value="">Previous versions (${st.history.length})</option>${st.history.map((v, i) => `<option value="${i}">${fmtDate(v.at)}${v.feedback ? " · " + esc(v.feedback.slice(0, 40)) : ""}</option>`).join("")}</select>` : ""}
            <button id="copy">Copy</button>
            <button id="stepDocx">.docx</button>
            <button id="edit" ${isRunningHere ? "disabled" : ""}>Edit</button>
          </div>
          <div id="viewer" class="doc">${md(st.output)}</div>
          <div id="editor" style="display:none"><textarea class="code" id="editText">${esc(st.output)}</textarea>
            <div class="row" style="margin-top:8px"><button class="primary" id="saveEdit">Save edits</button><button id="cancelEdit">Cancel</button></div></div>
          ${st.reasoning ? `<details><summary>Claude's reasoning summary</summary><div class="reasoning">${esc(st.reasoning)}</div></details>` : ""}
          ${st.sources?.length ? `<details><summary>Research sources (${st.sources.length})</summary><ul class="small">${st.sources.map((s) => `<li><a href="${esc(/^https?:/i.test(s.url) ? s.url : "#")}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)}</a></li>`).join("")}</ul></details>` : ""}
        </div>` : ""}
      </div>
    </div>`);

  const patchStep = (fn) => updateProject(id, (x) => { const s = (x.steps[step.id] ??= emptyStep()); fn(s); s.updatedAt = nowIso(); });
  const run = async (all) => {
    const fresh = await Store.get(id);
    const queue = all ? STEPS.slice(STEPS.indexOf(step)).filter((s, i) => i === 0 || !hasOutput(fresh.steps[s.id])).map((s) => s.id) : [step.id];
    try {
      await startJob(id, queue, $("feedback")?.value || "");
      if (location.hash === `#/p/${id}/${step.id}`) route(); else location.hash = `#/p/${id}/${step.id}`;
    } catch (e) { alert(e.message); }
  };
  if ($("run")) $("run").onclick = () => {
    const s = settings();
    if (!s.practice && !s.apiKey) { alert("Add your Anthropic API key in Settings first (or turn on Practice mode)."); location.hash = "#/settings"; return; }
    run(false);
  };
  if ($("runAll")) $("runAll").onclick = () => {
    const s = settings();
    if (!s.practice && !s.apiKey) { alert("Add your Anthropic API key in Settings first (or turn on Practice mode)."); location.hash = "#/settings"; return; }
    if (confirm("Run this step and every later step that has no output yet, back to back, accepting each recommendation as-is?\n\nKeep this tab open until it finishes. You can still edit and regenerate any step afterwards.")) run(true);
  };
  if ($("realAll")) $("realAll").onclick = async () => {
    const s = settings();
    if (!s.apiKey) { alert("Add your Anthropic API key in Settings first."); location.hash = "#/settings"; return; }
    if (!confirm("Generate every step that has no real answer yet, back to back, accepting each recommendation as-is?\n\nKeep this tab open until it finishes (it can take a while: research steps search the web). You can edit and regenerate any step afterwards.")) return;
    const fresh = await Store.get(id);
    const queue = STEPS.filter((x) => !hasOutput(fresh.steps[x.id])).map((x) => x.id);
    if (!queue.length) return;
    try { await startJob(id, queue, ""); location.hash = `#/p/${id}/${queue[0]}`; if (step.id === queue[0]) route(); }
    catch (e) { alert(e.message); }
  };
  if ($("stop")) $("stop").onclick = () => { stopJob(); $("stop").disabled = true; $("stop").textContent = "Stopping…"; };
  // ---- floating decisions panel: stays on screen while reading, saves as you type
  document.body.classList.toggle("has-dock", !dockMin());
  let savedNotes = st.notes || "", saveTimer = null;
  const saveNotes = async () => {
    clearTimeout(saveTimer); saveTimer = null;
    const el = $("notes"); if (!el) return;
    const v = el.value; if (v === savedNotes) return;
    savedNotes = v;
    await patchStep((s) => { s.notes = v; });
    const m = $("notesSaved"); if (m && $("notes") === el) m.textContent = "Saved " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };
  $("notes").oninput = () => { $("notesSaved").textContent = "Saving…"; clearTimeout(saveTimer); saveTimer = setTimeout(saveNotes, 600); };
  $("notes").onblur = saveNotes;
  const dockCleanup = saveNotes;
  const setMin = (min) => {
    try { localStorage.setItem("fb.dockMin", min ? "1" : "0"); } catch { /* ignore */ }
    $("dock").classList.toggle("min", min); $("dockMin").textContent = min ? "▴" : "▾";
    document.body.classList.toggle("has-dock", !min);
  };
  $("dockMin").onclick = () => setMin(!$("dock").classList.contains("min"));
  document.querySelectorAll("[data-dock]").forEach((b) => b.onclick = () => {
    if ($("dock").classList.contains("min")) setMin(false);
    document.querySelectorAll("[data-dock]").forEach((x) => x.classList.toggle("active", x === b));
    document.querySelectorAll("[data-pane]").forEach((x) => { x.style.display = x.dataset.pane === b.dataset.dock ? "" : "none"; });
    $(b.dataset.dock === "fb" ? "feedback" : "notes")?.focus();
  });
  // Quote the text selected in the document into a box, then put the cursor after it.
  let lastSel = "";
  const viewerSel = () => {
    const sel = window.getSelection(); const v = $("viewer");
    if (!sel || sel.isCollapsed || !v || !v.contains(sel.anchorNode)) return "";
    return sel.toString().replace(/\s+/g, " ").trim();
  };
  const onSel = () => { const t = viewerSel(); if (t) lastSel = t; };
  document.addEventListener("selectionchange", onSel);
  const quoteInto = (boxId) => {
    const t = viewerSel() || lastSel; const box = $(boxId);
    if (!t) { alert("Select a sentence in the document first, then click Quote."); return; }
    const q = `On "${t.length > 300 ? t.slice(0, 300) + "…" : t}": `;
    const before = box.value.slice(0, box.selectionEnd ?? box.value.length), after = box.value.slice(box.selectionEnd ?? box.value.length);
    const prefix = before && !before.endsWith("\n") ? "\n" : "";
    box.value = before + prefix + q + after;
    const pos = (before + prefix + q).length;
    box.focus(); box.setSelectionRange(pos, pos);
    box.dispatchEvent(new Event("input"));
    lastSel = "";
  };
  for (const [btn, box] of [["quoteSel", "notes"], ["quoteSelFb", "feedback"]]) if ($(btn)) {
    $(btn).onmousedown = (e) => e.preventDefault(); // keep the selection in the document
    $(btn).onclick = () => quoteInto(box);
  }
  if ($("regenFb")) $("regenFb").onclick = () => {
    if (!$("feedback").value.trim()) { alert("Write what should change first."); $("feedback").focus(); return; }
    $("run").click();
  };
  const onKey = (e) => { if (e.altKey && (e.key === "d" || e.key === "D" || e.code === "KeyD")) { e.preventDefault(); setMin(!$("dock").classList.contains("min")); if (!$("dock").classList.contains("min")) $("notes").focus(); } };
  document.addEventListener("keydown", onKey);
  viewCleanup = async () => { document.removeEventListener("keydown", onKey); document.removeEventListener("selectionchange", onSel); await dockCleanup(); };
  if ($("approved")) $("approved").onchange = async (e) => { await saveNotes(); await patchStep((s) => { s.approved = e.target.checked; }); route(); };
  $("exportDocx").onclick = () => exportProject(id, "docx");
  $("exportMd").onclick = () => exportProject(id, "md");
  $("backupOne").onclick = async () => download(`${safeName(p.name)}-backup-${nowIso().slice(0, 10)}.json`, JSON.stringify({ app: "foundation-builder", version: 1, projects: [await Store.get(id)] }, null, 2), "application/json");
  if (st.output) {
    $("stepDocx").onclick = () => exportProject(id, "docx", [step.id]);
    $("copy").onclick = async () => {
      try { await navigator.clipboard.writeText(st.output); $("copy").textContent = "Copied"; }
      catch { $("edit").click(); $("editText").select(); alert("Your browser blocked the clipboard. The text is selected: press Ctrl+C (Cmd+C on Mac)."); }
    };
    $("edit").onclick = () => { $("viewer").style.display = "none"; $("editor").style.display = ""; };
    $("cancelEdit").onclick = () => { $("viewer").style.display = ""; $("editor").style.display = "none"; };
    $("saveEdit").onclick = async () => {
      const text = $("editText").value;
      await patchStep((s) => {
        if (text === s.output) return;
        if (s.output) s.history.push({ output: s.output, at: s.updatedAt || nowIso(), feedback: "(before manual edit)" });
        s.history = s.history.slice(-10);
        if (s.output) s.history[s.history.length - 1].model = s.model || "";
        s.output = text;
        s.model = s.model === "practice" ? "edited by hand" : s.model;
        if (text.trim()) s.status = "done";
      });
      route();
    };
  }
  if ($("history")) $("history").onchange = async (e) => {
    if (e.target.value === "") return;
    const idx = Number(e.target.value);
    const v = st.history[idx];
    if (!confirm(`Restore the version from ${fmtDate(v.at)}? The current version is kept in history.`)) { e.target.value = ""; return; }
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
      if (!job || job.step !== step.id || !$("liveText")) return;
      $("live").style.display = "";
      $("liveText").innerHTML = md(job.text);
      $("liveThinking").textContent = job.thinking;
      $("liveStatus").textContent = job.status;
    };
    const schedule = () => { if (!pending) { pending = true; setTimeout(paint, 200); } };
    const listener = (type, data) => {
      if (type === "step") {
        // "Run all": follow the run to the next step.
        if (data !== step.id) { location.hash = `#/p/${id}/${data}`; }
        return;
      }
      if (type === "done" && data === step.id && job?.queue.length) {
        // "Run all": this step finished and another is queued, so move on to it.
        const next = job.queue[0];
        location.hash = `#/p/${id}/${next}`;
        return;
      }
      if (type === "done" || type === "error" || type === "idle") { route(); return; }
      schedule();
    };
    running.listeners.add(listener);
    const prev = viewCleanup;
    viewCleanup = async () => { running.listeners.delete(listener); await prev?.(); };
    if (isRunningHere) paint();
  }
}

// ============================================================ client document (clean, client-facing PDF of the whole foundation)
const CLIENT_STEPS = STEPS.filter((s) => s.id !== "diagnosis"); // the diagnosis is internal
const CLIENT_TITLES = { niche: "Your micro-niche", positioning: "Your positioning", avatar: "Your ideal client", offer: "Your offer", ads: "Your ad scripts", landing: "Your landing page", vsl1: "Your VSL 1 (before the call)", vsl2: "Your VSL 2 (after booking)" };
const hashStr = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const sectionSource = (st) => hashStr(`${st?.output || ""}\u0000${st?.notes || ""}`);
const clientDocOf = (p) => p.clientDoc || { sections: {}, summary: null };
function clientDocState(p) {
  const cd = clientDocOf(p);
  const missing = CLIENT_STEPS.filter((s) => !hasOutput(p.steps[s.id]));
  const rows = CLIENT_STEPS.map((s) => {
    const sec = cd.sections[s.id];
    return { step: s, sec, state: !sec?.text ? "missing" : sec.basedOn !== sectionSource(p.steps[s.id]) ? "stale" : "ok" };
  });
  const summaryBasis = hashStr(rows.map((r) => r.sec?.text || "").join("\u0000"));
  const summaryState = !cd.summary?.text ? "missing" : cd.summary.basedOn !== summaryBasis ? "stale" : "ok";
  return { cd, missing, rows, summaryBasis, summaryState };
}
async function clientPromptContext(p) {
  // The same context for every section, so it is cached after the first call.
  let context = `# Client: ${p.name}\n\n## Onboarding answers\n\n${intakeToMarkdown(p.answers, "")}\n\n---\n\n# The agency's internal foundation document\n\nWhere the owner has written decisions or corrections for a step, they override that step's recommendations.\n`;
  for (const s of CLIENT_STEPS) {
    const st = p.steps[s.id];
    context += `\n\n<step id="${s.id}" name="${s.title}">\n`;
    if (st?.notes?.trim()) context += `<owner_decisions>\n${st.notes.trim()}\n</owner_decisions>\n`;
    context += `<internal_output>\n${(st?.output || "").trim()}\n</internal_output>\n</step>`;
  }
  return context;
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
      const st0 = clientDocState(p);
      if (st0.missing.length) throw new Error("Generate these steps first: " + st0.missing.map((s) => s.title).join(", "));
      const system = `${await frameworkText("00-core.md")}\n\n---\n\n${await frameworkText("10-client-document.md")}`;
      const context = await clientPromptContext(p);
      const todo = st0.rows.filter((r) => (only ? only.includes(r.step.id) : r.state !== "ok"));
      for (const r of todo) {
        if (j.abort.signal.aborted) break;
        j.current = r.step.id; j.status = `Writing “${CLIENT_TITLES[r.step.id]}”…`; emit("status", j.status);
        const source = sectionSource(p.steps[r.step.id]);
        const result = await runClaude({ system, context, instruction: `# Your task now: ${CLIENT_TITLES[r.step.id]}\n\nWrite the client-facing version of the internal step "${r.step.title}" (step id ${r.step.id}) following the client document format. Use "${CLIENT_TITLES[r.step.id]}" as the top heading. Apply the owner's decisions for this step. Reproduce every script, page section and message in full.\n\nOutput only the finished Markdown section, starting with its top-level heading.` }, 0, {
          signal: j.abort.signal,
          onStatus: (m) => { j.status = `${CLIENT_TITLES[r.step.id]}: ${m}`; emit("status", j.status); },
          onText: () => {}, onThinking: () => {}, onReset: () => {},
        });
        if (!result.text.trim()) throw new Error("Claude returned an empty answer. Try again.");
        p = await updateProject(id, (x) => { x.clientDoc ??= { sections: {}, summary: null }; x.clientDoc.sections[r.step.id] = { text: result.text, basedOn: source, at: nowIso(), edited: false }; });
        emit("section", r.step.id);
      }
      const st1 = clientDocState(p);
      if (!j.abort.signal.aborted && !only?.length && st1.rows.every((r) => r.sec?.text) && st1.summaryState !== "ok") {
        j.current = "summary"; j.status = "Writing the summary and 30-day action plan…"; emit("status", j.status);
        const sections = st1.rows.map((r) => r.sec.text).join("\n\n---\n\n");
        const result = await runClaude({ system, context: `# Client: ${p.name}\n\n# The client-facing foundation sections\n\n${sections}`, instruction: `# Your task now: Your foundation at a glance\n\nWrite the opening section of the client's foundation document, using only the sections above. Use exactly these headings:\n\n# Your foundation at a glance\n## Who you serve\n## What makes you the only choice\n## Your offer (name, price, guarantee, in brief)\n## How clients will find and buy from you (ad → landing page → VSL 1 → call → VSL 2, one line each)\n## Your 30-day action plan (week by week, concrete)\n## Everything we need from you (every open request from the sections, merged and de-duplicated; omit if none)\n\nKeep it to about one to two pages. Warm, direct, "you" and "we". No new facts beyond the sections.\n\nOutput only the finished Markdown section, starting with its top-level heading.` }, 0, {
          signal: j.abort.signal, onStatus: (m) => { j.status = `Summary: ${m}`; emit("status", j.status); }, onText: () => {}, onThinking: () => {}, onReset: () => {},
        });
        await updateProject(id, (x) => { x.clientDoc.summary = { text: result.text, basedOn: st1.summaryBasis, at: nowIso() }; });
        emit("section", "summary");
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

function clientDocMarkdown(p) {
  const { cd, rows } = clientDocState(p);
  const parts = [];
  if (cd.summary?.text) parts.push(cd.summary.text.trim());
  for (const r of rows) if (r.sec?.text) parts.push(r.sec.text.trim());
  return `# ${p.name}: Your Marketing Foundation\n\n_Prepared by HT Syndicate · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}_\n\n${parts.map((x) => x.replace(/^(#{1,5}) /gm, "#$1 ")).join("\n\n---\n\n")}\n`;
}

/** Opens the client document as a print-ready page; the browser's "Save as PDF" makes the file. */
function printClientDoc(p) {
  const { cd, rows } = clientDocState(p);
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const secs = [cd.summary?.text, ...rows.map((r) => r.sec?.text)].filter(Boolean);
  const titleOf = (t) => (/^#\s+(.+)$/m.exec(t)?.[1] || "").trim();
  const title = `${p.name} - Marketing Foundation`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { size: A4; margin: 18mm 16mm 20mm; }
    * { box-sizing: border-box; }
    body { font: 11pt/1.55 Georgia, "Times New Roman", serif; color: #171a33; margin: 0; }
    h1, h2, h3, h4, .cover, .toc { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #12142a; }
    .cover { height: 250mm; display: flex; flex-direction: column; justify-content: center; border-left: 6px solid #c9a45c; padding-left: 14mm; page-break-after: always; }
    .cover small { letter-spacing: .25em; color: #a8853f; font-weight: 700; font-size: 10pt; }
    .cover h1 { font-size: 34pt; line-height: 1.1; margin: 10px 0 6px; }
    .cover p { font-size: 13pt; color: #555a78; margin: 4px 0; }
    .toc { page-break-after: always; } .toc h2 { font-size: 18pt; } .toc ol { font-size: 12pt; line-height: 2; }
    section { page-break-before: always; } section:first-of-type { page-break-before: auto; }
    h1 { font-size: 22pt; border-bottom: 2px solid #c9a45c; padding-bottom: 6px; margin: 0 0 14px; }
    h2 { font-size: 14pt; margin: 20px 0 6px; } h3 { font-size: 12pt; margin: 16px 0 4px; }
    h2, h3, h4 { page-break-after: avoid; } p, li { orphans: 3; widows: 3; }
    table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 10pt; page-break-inside: avoid; }
    th, td { border: 1px solid #d4d7e3; padding: 6px 8px; text-align: left; vertical-align: top; } th { background: #f6f7fb; }
    blockquote { margin: 10px 0; padding: 6px 12px; border-left: 3px solid #c9a45c; background: #fbf5e8; }
    code, pre { font-family: Consolas, monospace; font-size: 9.5pt; white-space: pre-wrap; }
    a { color: #12142a; }
    .bar { position: sticky; top: 0; background: #14172f; color: #fff; padding: 10px 16px; font: 14px system-ui, sans-serif; display: flex; gap: 12px; align-items: center; }
    .bar button { font: inherit; padding: 6px 14px; border-radius: 8px; border: 0; background: #c9a45c; color: #14172f; font-weight: 700; cursor: pointer; }
    .page { max-width: 180mm; margin: 0 auto; padding: 10mm 0; }
    @media print { .bar { display: none; } .page { padding: 0; max-width: none; } }
  </style></head><body>
  <div class="bar"><button onclick="print()">Save as PDF</button><span>In the print window, choose <b>Save as PDF</b> as the destination.</span></div>
  <div class="page">
    <div class="cover"><small>HT SYNDICATE</small><h1>${esc(p.name)}</h1><p>Your Marketing Foundation</p><p>${esc(date)}</p></div>
    <div class="toc"><h2>Contents</h2><ol>${secs.map((t) => `<li>${esc(titleOf(t))}</li>`).join("")}</ol></div>
    ${secs.map((t) => `<section>${md(t)}</section>`).join("\n")}
  </div></body></html>`;
  const w = window.open("", "_blank");
  if (w) {
    w.document.open(); w.document.write(html); w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch { /* the page has its own button */ } }, 400);
    return;
  }
  // Pop-ups blocked: print from a hidden frame instead.
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 400);
}

async function viewClientDoc(id) {
  const p = await Store.get(id);
  if (!p) return h(`<div class="error">Client not found. <a href="#/">Back to clients</a></div>`);
  const { cd, missing, rows, summaryState } = clientDocState(p);
  const running = clientJob && clientJob.projectId === id ? clientJob : null;
  const busyElsewhere = (clientJob && !running) || job;
  const todo = rows.filter((r) => r.state !== "ok").length + (summaryState !== "ok" ? 1 : 0);
  const any = rows.some((r) => r.sec?.text);
  const complete = rows.every((r) => r.sec?.text) && cd.summary?.text;
  const badge = (state, edited) => state === "missing" ? '<span class="badge">not written</span>' : state === "stale" ? '<span class="badge running" title="The step or your decisions changed after this was written">out of date</span>' : edited ? '<span class="badge approved">edited by you</span>' : '<span class="badge approved">ready</span>';
  h(`
    <div class="row" style="margin-bottom:6px"><a href="#/p/${id}">← ${esc(p.name)}</a></div>
    <div class="row" style="margin-bottom:12px">
      <h1 style="margin:0">Client document</h1><span class="spacer"></span>
      ${running ? `<button class="danger" id="stopCd">Stop</button>` : `<button class="${complete && !todo ? "" : "primary"}" id="buildCd" ${missing.length || busyElsewhere || !todo ? "disabled" : ""}>${!any ? "Write client document" : todo ? `Update ${todo} part${todo > 1 ? "s" : ""}` : "Up to date"}</button>`}
      <button class="${complete && !todo ? "primary" : ""}" id="pdfCd" ${any ? "" : "disabled"}>Download PDF</button>
      <button id="docxCd" ${any ? "" : "disabled"}>Download Word</button>
    </div>
    <p class="muted" style="margin-top:0">One clean document for the client: for each step, only the final decision, why we chose it, what it means for them, the full deliverable (scripts and copy), and their next steps. Options you didn't pick, scoring of rejected ideas, the diagnosis and the "Working with us" answers are left out. Your decisions on each step are applied.</p>
    ${missing.length ? `<div class="notice warn">Finish the foundation first. Still to generate: ${missing.map((s) => `<a href="#/p/${id}/${s.id}">${esc(s.title)}</a>`).join(", ")}.</div>` : ""}
    ${busyElsewhere && !running ? `<div class="status">Something else is generating right now. You can write the client document when it finishes.</div>` : ""}
    ${running ? `<div class="status" id="cdStatus">${esc(running.status)}</div>` : ""}
    <div id="cdError"></div>
    ${!any && !running && !missing.length ? `<div class="panel"><p style="margin:0">Click <b>Write client document</b>. Claude rewrites each of the ${CLIENT_STEPS.length} steps into its client version, then writes a one-page summary with a 30-day action plan. It takes a few minutes; keep this tab open.</p></div>` : ""}
    ${any ? `
    <div class="panel" style="margin-bottom:16px">
      <div class="row"><h2 style="margin:0">Your foundation at a glance</h2>${badge(summaryState)}<span class="spacer"></span></div>
      ${cd.summary?.text ? `<div class="doc">${md(cd.summary.text)}</div>` : `<p class="muted">Written after all sections are ready.</p>`}
    </div>
    ${rows.map((r) => `
    <div class="panel" style="margin-bottom:16px" id="sec-${r.step.id}">
      <div class="row"><h2 style="margin:0">${esc(CLIENT_TITLES[r.step.id])}</h2>${badge(r.state, r.sec?.edited)}<span class="spacer"></span>
        ${r.sec?.text ? `<button data-edit="${r.step.id}">Edit</button>` : ""}
        ${!running && !busyElsewhere && !missing.length ? `<button data-redo="${r.step.id}">${r.sec?.text ? "Rewrite" : "Write"}</button>` : ""}</div>
      ${r.sec?.text ? `<div class="doc" data-view="${r.step.id}">${md(r.sec.text)}</div>
        <div data-editor="${r.step.id}" style="display:none"><textarea class="code" style="min-height:420px">${esc(r.sec.text)}</textarea>
          <div class="row" style="margin-top:8px"><button class="primary" data-save="${r.step.id}">Save</button><button data-cancel="${r.step.id}">Cancel</button></div></div>` : `<p class="muted">Not written yet.</p>`}
    </div>`).join("")}` : ""}`);

  if ($("buildCd")) $("buildCd").onclick = async () => {
    const edited = rows.filter((r) => r.state === "stale" && r.sec?.edited);
    if (edited.length && !confirm(`Your hand edits to ${edited.map((r) => CLIENT_TITLES[r.step.id]).join(", ")} will be replaced because the step changed. Continue?`)) return;
    try { await buildClientDoc(id); route(); } catch (e) { alert(e.message); }
  };
  if ($("stopCd")) $("stopCd").onclick = () => { clientJob?.abort.abort(); $("stopCd").disabled = true; $("stopCd").textContent = "Stopping…"; };
  $("pdfCd").onclick = async () => {
    const fresh = await Store.get(id); const st = clientDocState(fresh);
    const gaps = st.rows.filter((r) => r.state !== "ok").length + (st.summaryState !== "ok" ? 1 : 0);
    if (gaps && !confirm(`${gaps} part${gaps > 1 ? "s are" : " is"} not written or out of date. Download the PDF anyway?`)) return;
    printClientDoc(fresh);
  };
  $("docxCd").onclick = async () => { const fresh = await Store.get(id); download(`${safeName(fresh.name)}-marketing-foundation.docx`, markdownToDocx(clientDocMarkdown(fresh))); };
  document.querySelectorAll("[data-redo]").forEach((b) => b.onclick = async () => {
    const sid = b.dataset.redo; const sec = cd.sections[sid];
    if (sec?.edited && !confirm("Replace your hand edits to this section?")) return;
    try { await buildClientDoc(id, { only: [sid] }); route(); } catch (e) { alert(e.message); }
  });
  document.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => { const sid = b.dataset.edit; document.querySelector(`[data-view="${sid}"]`).style.display = "none"; document.querySelector(`[data-editor="${sid}"]`).style.display = ""; });
  document.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => route());
  document.querySelectorAll("[data-save]").forEach((b) => b.onclick = async () => {
    const sid = b.dataset.save; const text = document.querySelector(`[data-editor="${sid}"] textarea`).value;
    await updateProject(id, (x) => { Object.assign(x.clientDoc.sections[sid], { text, edited: true }); });
    route();
  });
  if (running) {
    const listener = (type, data) => {
      if (type === "status") { const el = $("cdStatus"); if (el) el.textContent = data; }
      else if (type === "error") { const el = $("cdError"); if (el) el.innerHTML = `<div class="error">${esc(data)}</div>`; }
      else if (type === "idle") { const err = $("cdError")?.innerHTML; route().then(() => { if (err && $("cdError")) $("cdError").innerHTML = err; }); }
      else if (type === "section") route();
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
    <h2 id="form-sync">Google Form sync</h2>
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
    </div>
    <p class="muted small" style="margin-top:16px">Each step is one request to Claude. Token use is shown under every step. A full foundation typically costs a few US dollars, more with higher effort and more research.</p>`);
  $("dlSync").onclick = () => download("form-sync.gs", FORM_SYNC_SCRIPT, "text/plain");
  $("saveSync").onclick = async () => {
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
