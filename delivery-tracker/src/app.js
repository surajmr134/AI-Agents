// HT Syndicate Delivery Tracker: the web page. Shared logic (dates, lifecycle, reminders) is in logic.js.
"use strict";

// ====================== basics ======================
const $app = document.getElementById("app");
const TABLE_NAMES = Object.keys(SCHEMA);
let DB = emptyDb();
let S = mergeSettings(null);
let CONN = JSON.parse(localStorage.getItem("dt_conn") || "{}"); // {url, key}
// The team's own Apps Script web app (public: the data is behind the logins). On the live site, the plain address opens its
// login page, so nobody needs a special link. After a new deployment with a new URL: change TEAM_URL and add the start of
// the previous URL to OLD_URLS, and every browser moves over by itself.
const TEAM_URL = location.hostname === "surajmr134.github.io" ? "https://script.google.com/macros/s/AKfycbyKbmK_AbjqrjFcf4n4ie2cMNWM8drFOcocoVRBKyRtnH4P4DnmALShDJWQ1CSwpPsp/exec" : "";
const OLD_URLS = ["https://script.google.com/macros/s/AKfycbx8WW"];
// Any other saved address is an old one too, unless it was chosen here (a #join= link or Settings → Connection: dt_own_url).
const currentUrl = (url) => (TEAM_URL && OLD_URLS.some((o) => url.startsWith(o)) ? TEAM_URL : url);
// Team link: ...#join=<web app URL>. Saves the Sheet's address in this browser; the person then only types the team password.
(function joinFromLink() {
  const m = location.hash.match(/^#join=(.+)$/); if (!m) return;
  const url = currentUrl(decodeURIComponent(m[1]));
  if (/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { CONN = { url, key: CONN.url === url ? CONN.key : "" }; localStorage.setItem("dt_conn", JSON.stringify(CONN)); localStorage.setItem("dt_own_url", url); }
  history.replaceState(null, "", location.pathname + "#/");
})();
// Invite or password-reset link from the email: ...#setup=<one-time token>@<web app URL>.
let SETUP = null;
(function setupFromLink() {
  const m = location.hash.match(/^#setup=([a-f0-9]{40,})@(.+)$/i); if (!m) return;
  const url = decodeURIComponent(m[2]);
  if (/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { CONN = { url, key: "" }; localStorage.setItem("dt_conn", JSON.stringify(CONN)); SETUP = { token: m[1] }; }
  history.replaceState(null, "", location.pathname + "#/");
})();
(function useTeamUrl() {
  if (!TEAM_URL || SETUP) return;
  // a login for the old script doesn't work on the new one: log in or sign up again
  if (CONN.url && CONN.url !== TEAM_URL && (currentUrl(CONN.url) !== CONN.url || localStorage.getItem("dt_own_url") !== CONN.url)) { CONN = { url: TEAM_URL, key: "" }; localStorage.setItem("dt_conn", JSON.stringify(CONN)); localStorage.removeItem("dt_me"); setTimeout(() => delCache(), 0); }
  // not for someone who pressed Disconnect or keeps their data in this browser only
  if (!CONN.url && !["dt_disconnected", "dt_local_ok", "dt_db", "dt_db_idb"].some((k) => localStorage.getItem(k))) CONN = { url: TEAM_URL, key: "" };
})();
function openTeamLogin() { CONN = { url: TEAM_URL, key: "" }; localStorage.setItem("dt_conn", JSON.stringify(CONN)); localStorage.removeItem("dt_disconnected"); location.hash = "#/"; render(); }
function needsLogin() { return !!(CONN.url && !CONN.key); }
// Who is logged in: {id, name, dept} from a personal login, or dept "admin" for the team password (the admin key).
let ME = (() => { try { return JSON.parse(localStorage.getItem("dt_me") || "null"); } catch (e) { return null; } })();
function setMe(me) { ME = me || null; if (!ME) { SAVED_KEYS = TEAM_WORD = null; TECH_WORD = ""; } try { if (ME) localStorage.setItem("dt_me", JSON.stringify(ME)); else localStorage.removeItem("dt_me"); } catch (e) {} }
// Data kept in this browser only (no Sheet) has no logins: everything is open, as before.
// full: the script gives this login everything (admins, and Tech since script version 18), so the page does too.
function myDept() { return !isSheet() || (ME && ME.full) ? "admin" : (ME && ME.dept) || "admin"; }
function isAdmin() { return myDept() === "admin"; }
// Someone who opened the plain address (not the team link) on a fresh browser: show how to get in instead of an empty demo.
function needsTeamLink() { return !CONN.url && !hasLocalDb() && !(DB.clients && DB.clients.length) && !localStorage.getItem("dt_local_ok"); }
let META_TOKEN = false, ZOOM = false, CASHFREE = false, GHL = false, SCRIPT_VERSION = 0, LAST_SYNC = {}, SCRIPT_OUTDATED = false, SOURCE_META = {}, ZOOM_STATUS = {}, TRIGGERS = null;
const UI = { gran: "month", period: null, metaMetric: "spend", perfMetric: "revenue", payMetric: "cash", clientTab: "overview", filters: {}, htsGran: "month", htsView: "exec", htsPeriod: null };

function emptyDb() { const d = {}; TABLE_NAMES.forEach((t) => (d[t] = [])); return d; }
function h(v) { return String(v === undefined || v === null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function uid(p) { return p + "_" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
function todayStr() { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
let TODAY = todayStr();
function fmtDate(s) { if (!s) return ""; s = normDate(s); if (!isDate(s)) return h(s); const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; const p = s.split("-"); return +p[2] + " " + M[+p[1] - 1] + " " + p[0]; }
function cur() { return S.currency || "₹"; }
function fmtMoney(v, compact) {
  if (v === null || v === undefined || !isFinite(v)) return "–";
  const n = Math.round(v);
  if (compact && Math.abs(n) >= 1e7) return cur() + (n / 1e7).toFixed(2).replace(/\.?0+$/, "") + " Cr";
  if (compact && Math.abs(n) >= 1e5) return cur() + (n / 1e5).toFixed(2).replace(/\.?0+$/, "") + " L";
  return (n < 0 ? "-" : "") + cur() + Math.abs(n).toLocaleString("en-IN");
}
function fmtVal(v, f, compact) {
  if (v === null || v === undefined || !isFinite(v)) return "–";
  if (f === "money") return fmtMoney(v, compact);
  if (f === "money2") return cur() + v.toFixed(2);
  if (f === "pct") return v.toFixed(2) + "%";
  if (f === "x") return v.toFixed(2) + "x";
  if (f === "dec2") return v.toFixed(2);
  if (compact && Math.abs(v) >= 1e5) return (v / 1e5).toFixed(1).replace(/\.0$/, "") + " L";
  return Math.round(v).toLocaleString("en-IN");
}
function change(curV, prevV, lowerBetter) {
  if (curV === null || prevV === null || !isFinite(curV) || !isFinite(prevV)) return '<span class="flat">no comparison</span>';
  if (prevV === 0) return curV === 0 ? '<span class="flat">no change</span>' : '<span class="flat">new</span>';
  const p = ((curV - prevV) / Math.abs(prevV)) * 100;
  if (Math.abs(p) < 0.5) return '<span class="flat">● no change</span>';
  const good = lowerBetter ? p < 0 : p > 0;
  return `<span class="${good ? "up" : "down"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p).toFixed(p >= 100 || p <= -100 ? 0 : 1)}%</span>`;
}
// hold: a message about work in progress; it stays until the next message (at most 6 minutes, Google's limit for one run).
// The rest stays long enough to read.
function toast(msg, err, hold) {
  const t = document.getElementById("toast"); t.textContent = msg; t.className = err ? "err" : ""; t.style.display = "block";
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = "none"), hold ? 36e4 : Math.min(15000, Math.max(err ? 6000 : 2200, String(msg).length * 70)));
}
let ID_IDX = null; // clients by id while a page is being drawn
function clientById(id) {
  if (!CLIENT_IDX) return DB.clients.find((c) => c.id === id);
  if (!ID_IDX || ID_IDX.of !== DB.clients) { ID_IDX = new Map(); ID_IDX.of = DB.clients; DB.clients.forEach((c) => { if (!ID_IDX.has(c.id)) ID_IDX.set(c.id, c); }); }
  return ID_IDX.get(id);
}
function clientName(id) { const c = clientById(id); return c ? c.name : String(id || "").startsWith("team:") ? "Team: " + String(id).slice(5) : "(deleted client)"; }
function liveClients() { return DB.clients.filter((c) => isLive(c, TODAY, S)); }
function sum(arr, f) { return arr.reduce((a, r) => a + num(typeof f === "function" ? f(r) : r[f]), 0); }

// tooltip for anything with data-tip
document.addEventListener("mouseover", (e) => { const el = e.target.closest && e.target.closest("[data-tip]"); const tip = document.getElementById("tip"); if (el) { tip.textContent = el.getAttribute("data-tip"); tip.style.display = "block"; } else tip.style.display = "none"; });
document.addEventListener("mousemove", (e) => { const tip = document.getElementById("tip"); if (tip.style.display === "block") { tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px"; tip.style.top = e.clientY + 14 + "px"; } });

// ====================== storage ======================
// Local mode: everything in this browser (localStorage). Sheet mode: Google Sheet via the Apps Script web app.
function isSheet() { return !!(CONN.url && CONN.key); }
// The browser copy lives in IndexedDB (hundreds of MB, written in the background) instead of localStorage (about 5 MB,
// and every write froze the page). Old localStorage copies are read once and moved over.
const IDB = { p: null };
function idb() {
  if (!IDB.p) IDB.p = new Promise((res) => { try { const r = indexedDB.open("ht_tracker", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
  return IDB.p;
}
function idbDo(mode, fn) { return idb().then((db) => db && new Promise((res) => { try { const t = db.transaction("kv", mode); const q = fn(t.objectStore("kv")); t.oncomplete = () => res(q && q.result !== undefined ? q.result : true); t.onerror = t.onabort = () => res(null); } catch (e) { res(null); } })); }
const hasLocalDb = () => !!(localStorage.getItem("dt_db") || localStorage.getItem("dt_db_idb"));
async function readLocal(key) {
  const v = await idbDo("readonly", (st) => st.get(key));
  if (v && typeof v === "object") return v;
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
}
async function writeLocal(key, obj) {
  if (await idbDo("readwrite", (st) => st.put(obj, key))) { localStorage.removeItem(key); if (key === "dt_db") localStorage.setItem("dt_db_idb", "1"); return; }
  try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) { toast("Browser storage is full: connect the Google Sheet in Settings.", true); }
}
// The copy of the Sheet is kept one table per entry ("dt_cache:clients"), so ticking one box doesn't rewrite everything.
let CACHE_DIRTY = null; // tables changed since the last write; "all" = every table
function markDirty(table) { if (!table) CACHE_DIRTY = "all"; else if (CACHE_DIRTY !== "all") (CACHE_DIRTY = CACHE_DIRTY || new Set()).add(table); }
async function writeCache() {
  const d = CACHE_DIRTY; CACHE_DIRTY = null; if (!d || !isSheet()) return;
  const names = d === "all" ? TABLE_NAMES : [...d], db = DB;
  const ok = await idbDo("readwrite", (st) => { names.forEach((t) => st.put(db[t] || [], "dt_cache:" + t)); return st.put({ split: 1 }, "dt_cache"); });
  if (!ok) CACHE_DIRTY = "all"; // try again in full with the next change
}
async function readCache() {
  const head = await readLocal("dt_cache"); if (!head) return null;
  if (!head.split) { CACHE_DIRTY = "all"; return head; } // a copy from before the split: the next write replaces all of it
  const out = {}, qs = {};
  if (!(await idbDo("readonly", (st) => { TABLE_NAMES.forEach((t) => (qs[t] = st.get("dt_cache:" + t))); return qs.clients; }))) return null;
  TABLE_NAMES.forEach((t) => { if (Array.isArray(qs[t].result)) out[t] = qs[t].result; });
  return out.clients ? out : null;
}
function delCache() { clearTimeout(_persistT); _persistT = null; CACHE_DIRTY = null; LAST_LOAD = null; delLocal("dt_cache"); return idbDo("readwrite", (st) => { let q; TABLE_NAMES.forEach((t) => (q = st.delete("dt_cache:" + t))); return q; }); }
function writeCopy() { return isSheet() ? writeCache() : writeLocal("dt_db", DB); }
function delLocal(key) { localStorage.removeItem(key); if (key === "dt_db") localStorage.removeItem("dt_db_idb"); return idbDo("readwrite", (st) => st.delete(key)); }
let _persistT = null;
function persistLocal(table) { markDirty(table); if (!isSheet()) localStorage.setItem("dt_db_idb", "1"); clearTimeout(_persistT); _persistT = setTimeout(() => { _persistT = null; writeCopy(); }, 250); }
function flushLocal() { if (_persistT) { clearTimeout(_persistT); _persistT = null; writeCopy(); } }

// ---- Writes to the Google Sheet happen in the background, in order, with retries. The page never waits for them. ----
// BASE: every row as last loaded from (or saved to) the Sheet. Saves send only the fields that differ from it.
const SYNC = { q: [], busy: false, tries: 0, lastError: "", queued: 0, clash: false, reload: false, redo: false, from: "", mine: "", redone: 0, fixing: null };
const BASE = {};
function setBase(db) { TABLE_NAMES.forEach((t) => { BASE[t] = new Map((db[t] || []).map((r) => [String(r.id), r])); }); }
function syncBadge() {
  const el = document.getElementById("conn"); if (!el || !isSheet()) return;
  const n = SYNC.q.length;
  el.textContent = n ? "● Saving…" : SYNC.lastError ? "● Not saved: retry" : "● Google Sheet";
  el.className = n ? "saving" : SYNC.lastError ? "local" : "";
  el.title = SYNC.lastError || (n ? n + " change(s) on the way to the Google Sheet" : "Everything is saved in the Google Sheet");
}
function queueSheet(job) {
  const last = SYNC.q[SYNC.q.length - 1];
  // ticking many boxes quickly: join into one request
  SYNC.queued++;
  if (last && last !== SYNC.inFlight && !job.atomic && !last.atomic && job.action === "bulk" && last.action === "bulk" && last.table === job.table && last.records.length + job.records.length <= 400) { last.records = last.records.concat(job.records); last.was = last.was.concat(job.was); }
  else SYNC.q.push(job);
  SYNC.lastError = ""; syncBadge(); runQueue();
}
async function runQueue() {
  if (SYNC.busy) return; SYNC.busy = true;
  while (SYNC.q.length) {
    const job = (SYNC.inFlight = SYNC.q[0]);
    // a delete that only makes sense if the save before it went through (matching a Cashfree payment)
    if (job.ifSaved && SYNC.clash) { SYNC.q.shift(); SYNC.inFlight = null; continue; }
    try {
      const j = await apiNow(job); SYNC.q.shift(); SYNC.tries = 0;
      const lost = (j.conflicts || []).concat(j.gone || []); SYNC.clash = !!lost.length;
      if (lost.length && job.table === "settings" && SYNC.from) { SYNC.redo = true; unsaved(job); } // all settings share one cell: see redoSettings
      else if (lost.length) { SYNC.reload = true; toast(clashText(job, j), true); }
    }
    catch (e) {
      const fatal = /wrong passcode|not allowed|unknown table|unknown action|sync key/i.test(e.message);
      if (fatal || ++SYNC.tries >= 5) { SYNC.q.shift(); SYNC.tries = 0; SYNC.clash = true; unsaved(job); SYNC.lastError = "Not saved to the Google Sheet: " + e.message; toast(SYNC.lastError, true); }
      else { syncBadge(); await new Promise((r) => setTimeout(r, 1500 * SYNC.tries)); }
    }
    SYNC.inFlight = null; syncBadge();
  }
  SYNC.busy = false; syncBadge();
  if (SYNC.redo) { SYNC.redo = SYNC.reload = false; SYNC.fixing = redoSettings().catch((e) => toast("Not saved: " + e.message, true)).then(() => { SYNC.fixing = null; }); return; }
  if (!SYNC.lastError) { SYNC.from = ""; SYNC.redone = 0; }
  if (SYNC.reload) { SYNC.reload = false; loadAll().then(softRerender); } // show the other person's version
}
// All settings are one cell in the Sheet, so a save is refused when any setting there differs from this page's copy, also
// when it is a different setting or this page's copy was simply old. Load the latest, put this person's own changes on top
// and save again. Only a setting that both sides changed is left as it is in the Sheet, with a message.
async function redoSettings() {
  await loadAll();
  if (needsLogin()) return;
  if (!SHEET_FRESH) { SYNC.lastError = "Not saved: couldn't load the latest settings from the Google Sheet"; syncBadge(); return toast(SYNC.lastError + ". Refresh the page and try again.", true); }
  const m = mergeChanges(JSON.parse(SYNC.from), JSON.parse(SYNC.mine), S);
  SYNC.from = "";
  if (m.lost.length || (m.changed && ++SYNC.redone > 3)) toast(clashText({ table: "settings" }, { conflicts: ["main"] }), true);
  if (m.changed && SYNC.redone <= 3) await saveSettings(false);
  else { if (m.changed) S = JSON.parse(S_LOADED); SYNC.redone = 0; } // given up: show what the Sheet has
  softRerender();
}
// Puts what changed between from and mine into now, setting by setting (and entry by entry in lists by name, such as access).
// The users are left out: they have their own table.
function mergeChanges(from, mine, now) {
  const out = { changed: false, lost: [] }, txt = (v) => JSON.stringify(v), obj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const step = (a, b, c, path) => Object.keys(b).forEach((k) => {
    if ((!path && k === "users") || txt(a[k]) === txt(b[k]) || txt(c[k]) === txt(b[k])) return;
    if (txt(c[k]) === txt(a[k])) { c[k] = b[k]; out.changed = true; }
    else if (obj(b[k]) && obj(c[k])) step(obj(a[k]) ? a[k] : {}, b[k], c[k], path + k + ".");
    else out.lost.push(path + k);
  });
  step(from, mine, now, "");
  return out;
}
// Waits until every save has its final answer, including a settings save that had to be done again.
async function settled() { do { await synced(); if (SYNC.fixing) await SYNC.fixing; } while (SYNC.q.length || SYNC.busy || SYNC.fixing); }
// A save that never arrived: remember the Sheet still has the old values, so saving again sends these fields again.
function unsaved(job) {
  if (job.action !== "bulk" || !BASE[job.table]) return;
  job.records.forEach((r, i) => { const id = String(r.id), b = BASE[job.table]; if (!job.was[i]) b.delete(id); else if (b.has(id)) b.set(id, Object.assign({}, b.get(id), job.was[i])); });
}
function clashText(job, j) {
  const id = (j.conflicts || [])[0] || (j.gone || [])[0], r = (job.records || []).find((x) => String(x.id) === id) || {};
  const c = job.table === "clients" ? r : clientById(r.clientId), who = c && c.name ? c.name + ": " : "";
  return who + ((j.conflicts || []).length ? "someone else changed this at the same time, so your change was not saved. The latest version is loading; check it and try again." : "someone else deleted this, so your change was not saved.");
}
// Reads and Sheet actions (reminders, Zoom, Meta…) first wait for pending saves, so the Sheet always sees the latest data.
function synced() { return new Promise((res) => { const t = () => (!SYNC.q.length && !SYNC.busy ? res() : setTimeout(t, 120)); t(); }); }
window.addEventListener("beforeunload", (e) => { flushLocal(); if (SYNC.q.length) { e.preventDefault(); e.returnValue = "Changes are still being saved to the Google Sheet."; } });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushLocal(); });
let S_LOADED = "{}"; // the settings as last loaded or saved, to tell which ones this person changed
function normalise() {
  TABLE_NAMES.forEach((t) => { DB[t] = (DB[t] || []).map((r) => { const o = {}; for (const k in r) o[k] = typeof r[k] === "string" || typeof r[k] === "number" || typeof r[k] === "boolean" ? r[k] : r[k] === null ? "" : String(r[k]); o.id = String(o.id); return o; }); });
  DB.meta = dedupeMeta(DB.meta);
  DB.call_analyser_logs = DB.call_analyser_logs || [];
  S = settingsFrom(DB);
  S.users = usersFrom(DB, S);
  // Shivani Sahu (team, closer) is not Shivani Lingwal (client): a bare "Shivani" user matched the client's name everywhere.
  S.users.forEach((u) => { if (u.id === "USR-005" && /^shivani$/i.test(String(u.name || "").trim())) { u.name = "Shivani Sahu"; if (!u.shortName || /^shivani$/i.test(u.shortName)) u.shortName = "Shivani Sahu"; normalise.fixUsers = true; } });
  S_LOADED = JSON.stringify(S);
  (DB.clients || []).forEach((c) => {
    if (!c.status) return;
    c.status = String(c.status).trim().toLowerCase();
    if (c.status === "canceled") c.status = "cancelled";
  });
}
let SHEET_FRESH = false;
async function persistAnalyserCodes() {
  // Never write generated codes from a stale cache or an old Apps Script: those writes can clobber live client rows.
  if (!canSave("clients") || (isSheet() && (!SHEET_FRESH || SCRIPT_OUTDATED || SCRIPT_VERSION < 4))) return;
  const used = usedAnalyserCodes(DB.clients);
  const dirty = [];
  (DB.clients || []).forEach((c) => {
    if (isInternal(c)) return;
    const next = ensureClientAnalyser(c, used);
    if (next.changed) { Object.assign(c, next.client); dirty.push(c); }
  });
  if (dirty.length) await saveRecs("clients", dirty);
}
// The script works on one change at a time and gives up after 20 seconds of waiting, before doing anything: try again.
async function api(body) {
  await synced();
  for (let tries = 1; ; tries++) {
    try { return await apiNow(body); }
    catch (e) { if (!e.busy || tries >= 3) throw e; toast("The Google Sheet is busy. Trying again…"); await new Promise((r) => setTimeout(r, 2000 * tries)); }
  }
}
async function apiNow(body) {
  const r = await fetch(CONN.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ key: CONN.key }, body)) });
  const j = await r.json();
  if (!j.ok) {
    const busy = /lock timeout|holding the lock/i.test(j.error || "");
    throw Object.assign(new Error(busy ? "The Google Sheet is busy with another update. Please try again in a minute." : j.error || "Request failed"), { busy });
  }
  return j;
}
// The Apps Script asks for a new login once (its LOGIN_EPOCH changed): true for a browser still logged in from before.
let FRESH_LOGIN = false;
function mustLoginAgain(epoch) {
  if (!epoch) return false;
  const old = localStorage.getItem("dt_login_epoch") !== epoch && !FRESH_LOGIN;
  FRESH_LOGIN = false; localStorage.setItem("dt_login_epoch", epoch);
  return old;
}
// All data. Sent as a POST so the login is never part of a web address; an Apps Script older than version 11 only knows GET.
let GET_ONLY = false;
// LAST_LOAD: the answer now on screen, as text. The same answer again (most 2-minute refreshes) needs no work and no redraw.
let LAST_LOAD = null;
async function fetchAll(url, key) {
  if (!GET_ONLY) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ key, action: "load" }) });
    const text = await r.text();
    if (LAST_LOAD && LAST_LOAD.text === text && LAST_LOAD.queued === SYNC.queued && LAST_LOAD.day === todayStr()) return { ok: true, same: true };
    const j = JSON.parse(text); if (!/unknown action|sync key/i.test(j.error || "")) { if (j.ok) Object.defineProperty(j, "text", { value: text }); return j; }
    GET_ONLY = true;
  }
  const j = await (await fetch(url + "?key=" + encodeURIComponent(key))).json();
  if (num(j.scriptVersion) >= 11) GET_ONLY = false; // the new script was deployed meanwhile
  return j;
}
// Returns false when nothing changed since the last load. first: the data that came with a login.
async function loadAll(first) {
  SHEET_FRESH = false;
  if (isSheet()) {
    try {
      let j, n, tries = 0;
      do { // a change saved while the data was on its way would be missing from it: load again
        await synced(); n = SYNC.queued;
        j = first || await fetchAll(CONN.url, CONN.key); first = null;
        if (!j.ok) throw new Error(j.error);
      } while (n !== SYNC.queued && ++tries < 4);
      if (j.same) { SHEET_FRESH = true; return false; }
      if (mustLoginAgain(j.loginEpoch)) { noteSharedKeys(j.teamKeys); forgetSharedKeys(); CONN.key = ""; localStorage.setItem("dt_conn", JSON.stringify(CONN)); setMe(null); delCache(); DB = emptyDb(); normalise(); setTimeout(() => toast("Please log in again. New here? Press Sign up."), 300); return; }
      // logged in before the script had tokens: swap the kept team password for one
      if (num(j.scriptVersion) >= 11 && j.me && !j.me.id && j.me.dept === "admin" && !/^[0-9a-f]{64}$/.test(CONN.key)) { try { CONN.key = await teamToken(CONN.url, CONN.key); localStorage.setItem("dt_conn", JSON.stringify(CONN)); } catch (e) { /* next load */ } }
      LAST_LOAD = j.text ? { text: j.text, queued: n, day: todayStr() } : null;
      setBase(j.data);
      DB = Object.assign(emptyDb(), j.data); META_TOKEN = !!j.metaToken; ZOOM = !!j.zoom; CASHFREE = !!j.cashfree; GHL = !!j.ghl; SCRIPT_VERSION = num(j.scriptVersion); LAST_SYNC = j.lastSync || {}; ZOOM_STATUS = j.zoomStatus || {}; TRIGGERS = Array.isArray(j.triggers) ? j.triggers : null; SCRIPT_OUTDATED = isSheet() && num(j.scriptVersion) < 4; SOURCE_META = { ghlLocationId: j.ghlLocationId, ghlPipelineId: j.ghlPipelineId, htsMetaAccount: j.htsMetaAccount }; applyTeamKeys(j.teamKeys);
      setMe(j.me && j.me.dept ? j.me : { id: "", name: "", dept: "admin" }); LOGINS = Array.isArray(j.logins) ? j.logins : null; SIGNUPS = Array.isArray(j.signups) ? j.signups : []; WEAK_PASSCODE = !!j.weakPasscode;
      if (ME && ME.id) { try { localStorage.setItem("dt_acting", ME.id); } catch (e) {} }
      persistLocal();
      SHEET_FRESH = true;
    } catch (e) {
      if (/wrong passcode/i.test(e.message)) { const personal = ME && ME.id; forgetSharedKeys(); CONN.key = ""; localStorage.setItem("dt_conn", JSON.stringify(CONN)); setMe(null); delCache(); DB = emptyDb(); setTimeout(() => toast(personal ? "Your login has ended. Please log in again." : "The team password has changed. Enter the new one.", true), 300); return; }
      if (!SYNC.queued) { DB = Object.assign(emptyDb(), (await readCache()) || {}); setBase(DB); } // else keep what is on screen: it is newer
      setTimeout(() => toast("Couldn't reach the Google Sheet (" + e.message + "). Showing the last saved copy.", true), 300);
    }
  } else DB = Object.assign(emptyDb(), (await readLocal("dt_db")) || {});
  normalise();
  if (!needsLogin()) await persistAnalyserCodes();
}
// May this login change this table? (The Apps Script checks it too.) Automatic steps are skipped when it can't.
function canSave(table) { return !isSheet() || canWriteTable(myDept(), table); }
function refused(table) { setTimeout(() => toast(`Your login can't change ${table === "payments" ? "payments" : table === "clients" ? "client details" : "this"}, so nothing was saved. Ask an admin.`, true), 50); return false; }
async function saveRecs(table, recs, opts) {
  if (!canSave(table)) return refused(table);
  const pos = new Map(); DB[table].forEach((r, i) => pos.set(r.id, i)); // one pass instead of searching the whole table for every row
  recs.forEach((rec) => { const i = pos.get(rec.id); if (i !== undefined) DB[table][i] = rec; else { pos.set(rec.id, DB[table].length); DB[table].push(rec); } });
  if (table === "settings") S = settingsFrom(DB);
  if (table === "meta") DB.meta = dedupeMeta(DB.meta);
  persistLocal(table);
  if (isSheet()) {
    const base = BASE[table] || (BASE[table] = new Map()), out = [], was = [];
    recs.forEach((rec) => {
      const id = String(rec.id), old = base.get(id), ch = rowChanges(table, old, rec);
      if (ch && !Object.keys(ch).length) return; // nothing changed
      out.push(Object.assign({}, old, rec)); was.push(ch); base.set(id, Object.assign({}, old, rec));
    });
    for (let i = 0; i < out.length; i += 400) queueSheet(Object.assign({ action: "bulk", table, records: out.slice(i, i + 400), was: was.slice(i, i + 400) }, opts));
  }
  return true;
}
async function save(table, rec) { return saveRecs(table, [rec]); }
async function remove(table, id, opts) {
  if (!canSave(table)) return refused(table);
  DB[table] = DB[table].filter((r) => r.id !== id); persistLocal(table);
  if (isSheet()) { if (BASE[table]) BASE[table].delete(String(id)); queueSheet(Object.assign({ action: "delete", table, id }, opts)); }
}
// withUsers false: for a change that has nothing to do with the team list.
async function saveSettings(withUsers) {
  const json = JSON.stringify(S);
  if (isSheet() && canSave("settings")) { SYNC.from = SYNC.from || S_LOADED; SYNC.mine = S_LOADED = json; }
  await save("settings", { id: "main", json });
  if (withUsers !== false && S.users && S.users.length) await saveRecs("users", S.users.map((u) => Object.assign({}, u, { id: u.id, active: u.active === false || u.active === "false" ? "false" : "true" })));
}

// ====================== router ======================
const ROUTES = {
  "": pageDashboard, today: pageToday, owners: pageOwners, clients: pageClients, client: pageClient, milestones: pageMilestones, meta: pageMeta, "meta-connect": pageMetaConnect, hts: pageHTS, results: pageResults,
  calls: pageCalls, attendance: pageAttendance, foundation: pageFoundation, mirror: pageMirror, payments: pagePayments, reminders: pageReminders, settings: pageSettings,
};
function route() { const p = location.hash.replace(/^#\/?/, "").split("/"); return { name: p[0] || "", arg: decodeURIComponent(p[1] || "") }; }
// The menu (and the phone "Menu" button) is hidden on the login and "open the team link" screens.
function navVisible(on) { document.body.classList.toggle("authmode", !on); ["nav", "acting"].map((id) => document.getElementById(id)).concat([...document.querySelectorAll(".menubtn")]).forEach((el) => el && (el.style.visibility = on ? "" : "hidden")); }
// Shrink the side menu to icons only (remembered on this browser).
function toggleSide() { const min = document.body.classList.toggle("side-min"); try { localStorage.setItem("dt_side", min ? "min" : ""); } catch (e) {} }
function render() {
  document.body.classList.remove("navopen"); // phone menu closes after picking a page
  TODAY = todayStr();
  const r = route();
  document.querySelectorAll("#nav a").forEach((a) => { const n = a.getAttribute("href").replace(/^#\/?/, ""); a.classList.toggle("on", n === r.name || (n === "clients" && r.name === "client") || (n === "" && r.name === "")); });
  const conn = document.getElementById("conn");
  conn.textContent = isSheet() ? "● Google Sheet" : "● This browser only";
  conn.className = isSheet() ? "" : "local";
  conn.onclick = () => (location.hash = "#/settings");
  syncBadge();
  renderActing();
  const y = scrollY;
  if (!needsLogin() && needsTeamLink() && r.name !== "settings") { navVisible(false); $app.innerHTML = pageNoLink(); return; }
  if (SETUP && CONN.url) { navVisible(false); $app.innerHTML = pageSetup(); addEyes($app); return; }
  if (needsLogin()) { navVisible(false); $app.innerHTML = pageLogin(); addEyes($app); afterLoginRender(); return; }
  navVisible(true);
  if (!canSeeRoute(myDept(), r.name) && !(r.name === "settings" && isAdmin())) { location.hash = "#/" + homeRoute(myDept()); return; }
  applyNavAccess();
  applyNavGroups();
  DREG = {};
  // Build foundation: the Foundation Builder runs inside an iframe. Redrawing the page would reload the iframe, which
  // sends it back to its client list and stops any step it is generating ("Interrupted"). The Sheet refresh every
  // 2 minutes (and form/Meta updates) redraws the current page, so keep the iframe that is already open.
  const keepFoundation = r.name === "foundation" && !!$app.querySelector("iframe[data-fb]");
  if (!keepFoundation) {
    $app.classList.toggle("still", !!render.keepScroll);
    try { CLIENT_IDX = new Map(); ID_IDX = null; const html = (ROUTES[r.name] || pageDashboard)(r.arg); CLIENT_IDX = null; $app.innerHTML = html; addEyes($app); if (r.name === "settings" || r.name === "meta-connect") fillSavedKeys(); if (r.name === "settings") loadTeamWord(); }
    catch (e) { console.error(e); $app.innerHTML = `<div class="error">Something went wrong on this page: ${h(e.message)}</div>`; }
    finally { CLIENT_IDX = ID_IDX = null; }
  }
  if (render.keepScroll || keepFoundation) scrollTo(0, y); else scrollTo(0, 0);
  render.keepScroll = false;
  if (DD.open) { if (DREG[DD.g]) drawDetail(); else closeDetail(); }
}
function rerender() { render.keepScroll = true; render(); }
// For updates that arrive by themselves (Sheet refresh, form, Meta): redraw only when nobody is typing or in a form.
function softRerender() {
  const a = document.activeElement, busy = document.querySelector(".modal-bg") || unsavedSettings() || (a && a !== document.body && $app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  if (busy) { softRerender.pending = true; return; }
  softRerender.pending = false; rerender();
}
window.addEventListener("hashchange", () => { if (DD.open) closeDetail(); render(); });

// ====================== modal forms ======================
// fields: {k, label, type: text|email|number|date|select|textarea|checkbox, options:[[v,l]], full, help, req}
// The eye button that shows or hides what is in a password or key box.
const EYE = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg>';
function addEyes(root) {
  root.querySelectorAll('input[type="password"]').forEach((inp) => {
    if (inp.parentNode.className === "pw-box") return;
    const box = document.createElement("span"), b = document.createElement("button");
    box.className = "pw-box"; b.type = "button"; b.className = "pw-eye"; b.innerHTML = EYE; b.setAttribute("aria-label", "Show password");
    inp.replaceWith(box); box.append(inp, b);
    b.onclick = () => { const show = inp.type === "password"; inp.type = show ? "text" : "password"; b.classList.toggle("on", show); b.setAttribute("aria-label", show ? "Hide password" : "Show password"); inp.focus(); };
  });
}
// Admins only: the saved keys are shown in their boxes on Settings, and on Meta integration when this browser has no token.
// Kept in memory, never in browser storage. When the script doesn't answer, the page says so: an empty box looks like a lost key.
let SAVED_KEYS = null;
async function fillSavedKeys() {
  if (!isSheet() || !isAdmin()) return;
  const say = (html) => document.querySelectorAll(".keys-state").forEach((el) => { el.innerHTML = html; el.hidden = !html; });
  const put = () => {
    if (!SAVED_KEYS) return;
    [["k_ghlToken", "ghlToken"], ["k_metaToken", "metaToken"], ["c_key", "passcode"], ["m_token", "metaToken"]].forEach(([id, k]) => {
      const el = document.getElementById(id); if (!el || el.value !== el.defaultValue || (id === "m_token" && metaToken())) return;
      el.value = el.defaultValue = SAVED_KEYS[k] || "";
    });
    [["k_ghl_help", "ghlToken"], ["k_meta_help", "metaToken"]].forEach(([id, k]) => { const el = document.getElementById(id); if (el) el.textContent = SAVED_KEYS[k] ? "Saved." : "Not saved yet."; });
    say("");
  };
  put();
  if (SAVED_KEYS && Date.now() - SAVED_KEYS.at < 60e3) return;
  if (!SAVED_KEYS) say("Loading your saved keys…");
  const login = CONN.key;
  if (fillSavedKeys.busy === login) return; // the call on its way fills whatever is on screen when it comes back
  fillSavedKeys.busy = login;
  let err = "";
  try {
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((res) => setTimeout(res, 1500 * i));
      if (CONN.key !== login) return;
      try {
        const x = await apiNow({ action: "getSavedKeys" }); if (CONN.key !== login) return;
        SAVED_KEYS = Object.assign({ at: Date.now() }, x.keys); GHL = !!SAVED_KEYS.ghlToken; META_TOKEN = !!SAVED_KEYS.metaToken;
        return put();
      } catch (e) { err = e.message; if (/unknown action|not allowed|wrong passcode/i.test(err)) break; }
    }
  } finally { if (fillSavedKeys.busy === login) fillSavedKeys.busy = ""; }
  if (SAVED_KEYS || CONN.key !== login) return;
  say(/unknown action/i.test(err) ? "The Sheet is running an older script, so saved keys can't be shown here. They are still saved." : `Couldn't load your saved keys just now. They have not been deleted. <button class="sm" onclick="fillSavedKeys()">Try again</button>`);
}
// Something typed in Settings that isn't saved yet: a refresh that arrives by itself must not wipe it.
function unsavedSettings() { return route().name === "settings" && [...$app.querySelectorAll("input")].some((i) => i.type !== "checkbox" && i.value !== i.defaultValue); }
function openForm(title, fields, values, onSave, opts) {
  opts = opts || {};
  values = values || {};
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  const field = (f) => {
    const v = values[f.k] === undefined ? (f.def === undefined ? "" : f.def) : values[f.k];
    let inp;
    if (f.type === "select") inp = `<select name="${f.k}">${f.options.map((o) => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${h(ov)}" ${String(ov) === String(v) ? "selected" : ""}>${h(ol)}</option>`; }).join("")}</select>`;
    else if (f.type === "textarea") inp = `<textarea name="${f.k}" rows="${f.rows || 4}" placeholder="${h(f.ph || "")}">${h(v)}</textarea>`;
    else if (f.type === "checkbox") return `<div class="${f.full ? "full" : ""}"><label class="chk" style="margin-top:16px"><input type="checkbox" name="${f.k}" ${truthy(v) ? "checked" : ""}> ${h(f.label)}</label>${f.help ? `<div class="help">${h(f.help)}</div>` : ""}</div>`;
    else if (f.type === "heading") return `<div class="full"><h3 style="margin:22px 0 0;font-size:15px;color:var(--gold-dark)">${h(f.label)}</h3>${f.help ? `<div class="help" style="margin-top:4px">${h(f.help)}</div>` : ""}</div>`;
    else inp = `<input type="${f.type || "text"}" name="${f.k}" value="${h(normDate(v))}" ${f.type === "number" ? 'step="any"' : ""} placeholder="${h(f.ph || "")}">`;
    return `<div class="${f.full || f.type === "textarea" ? "full" : ""}"><label class="q">${h(f.label)}${f.req ? ' <span class="req">*</span>' : ""}</label>${f.help ? `<div class="help">${h(f.help)}</div>` : ""}${inp}</div>`;
  };
  bg.innerHTML = `<form class="modal"><h2>${h(title)}</h2>${opts.intro ? `<p class="muted small">${opts.intro}</p>` : ""}<div class="fgrid">${fields.map(field).join("")}</div>
    <div class="error" style="display:none"></div>
    <div class="foot">${opts.danger ? `<button type="button" class="danger" data-x="del">${h(opts.danger)}</button><span class="spacer"></span>` : ""}<button type="button" data-x="cancel">Cancel</button><button class="primary" type="submit">${h(opts.saveLabel || "Save")}</button></div></form>`;
  document.body.appendChild(bg); addEyes(bg);
  const form = bg.querySelector("form");
  const close = () => bg.remove();
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) close(); });
  bg.querySelector('[data-x="cancel"]').onclick = close;
  if (opts.danger) bg.querySelector('[data-x="del"]').onclick = async () => { if (confirm("Delete this for good?")) { await opts.onDelete(); close(); rerender(); } };
  const first = form.querySelector("input,select,textarea"); if (first) first.focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const out = {};
    fields.forEach((f) => { if (f.type === "heading") return; const el = form.elements[f.k]; out[f.k] = f.type === "checkbox" ? el.checked : el.value.trim(); });
    const missing = fields.filter((f) => f.req && !out[f.k]).map((f) => f.label);
    const err = form.querySelector(".error");
    if (missing.length) { err.style.display = "block"; err.textContent = "Please fill in: " + missing.join(", "); return; }
    try {
      const btn = form.querySelector("button.primary"); btn.disabled = true; btn.textContent = "Saving…";
      const res = await onSave(out);
      if (res === false) { btn.disabled = false; btn.textContent = opts.saveLabel || "Save"; return; }
      close(); rerender();
    } catch (ex) { err.style.display = "block"; err.textContent = ex.message; const btn = form.querySelector("button.primary"); btn.disabled = false; btn.textContent = opts.saveLabel || "Save"; }
  };
}
const clientOptions = () => DB.clients.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, c.name]);
const teamOptions = () => {
  const names = [];
  (S.users || []).filter((u) => u.active !== false && u.active !== "false").forEach((u) => names.push(u.name));
  (S.team || []).forEach((t) => { if (t.name && !names.some((n) => namesMatch(n, t.name))) names.push(t.name); });
  return [["", "(not set)"]].concat(names.map((n) => [n, n]));
};
const userOptions = () => (S.users || []).filter((u) => u.active !== false && u.active !== "false" && u.active !== 0 && u.active !== "0").map((u) => [u.id, u.id + " · " + u.name]);
function actingId() { try { return localStorage.getItem("dt_acting") || "USR-001"; } catch (e) { return "USR-001"; } }
function actingUser() { return findUser(S.users, actingId()) || (S.users || [])[0] || { id: "USR-001", name: "Suraj More" }; }
function setActing(id) { try { localStorage.setItem("dt_acting", id); } catch (e) {} renderActing(); toast("Acting as " + userLabel(S.users, id)); }
function renderActing() {
  const el = document.getElementById("acting"); if (!el) return;
  const users = (S.users || []).filter((u) => u.active !== false && u.active !== "false");
  const cur = actingId();
  if (isSheet() && ME && ME.id) { el.innerHTML = `<label>Logged in as</label><div class="me"><b>${h(ME.name || ME.id)}</b> <span class="small">${h(deptLabel(ME.dept))}</span></div><div class="row" style="margin-top:6px"><button class="sm" onclick="changeMyPassword()">Change password</button><button class="sm" onclick="logout()">Log out</button></div>`; return; }
  el.innerHTML = `<label>Acting as</label><select onchange="setActing(this.value)">${users.map((u) => `<option value="${h(u.id)}" ${u.id === cur ? "selected" : ""}>${h(u.name)}</option>`).join("")}</select>`;
}
function stampNow() { return new Date().toISOString(); }
function fmtStamp(s) {
  if (!s) return "";
  const d = new Date(s); if (isNaN(d)) return h(s);
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
function hydratedActions() { return (DB.actions || []).map((a) => hydrateAction(a, TODAY, S.users)); }
const planOptions = () => (S.plans || []).map((p) => [p.name, p.name]);

// ====================== metrics + periods ======================
const META_METRICS = [
  { k: "spend", label: "Spend", f: "money" },
  { k: "impressions", label: "Impressions", f: "int" },
  { k: "reach", label: "Reach", f: "int" },
  { k: "frequency", label: "Frequency", f: "dec2", calc: (a) => (a.reach ? a.impressions / a.reach : null) },
  { k: "clicks", label: "Clicks", f: "int" },
  { k: "ctr", label: "CTR", f: "pct", calc: (a) => (a.impressions ? (a.clicks / a.impressions) * 100 : null) },
  { k: "cpc", label: "CPC", f: "money2", low: 1, calc: (a) => (a.clicks ? a.spend / a.clicks : null) },
  { k: "cpm", label: "CPM", f: "money", low: 1, calc: (a) => (a.impressions ? (a.spend / a.impressions) * 1000 : null) },
  { k: "leads", label: "Leads", f: "int" },
  { k: "cpl", label: "CPL", f: "money", low: 1, calc: (a) => (a.leads ? a.spend / a.leads : null) },
  { k: "purchases", label: "Purchases", f: "int" },
  { k: "cpp", label: "Cost / purchase", f: "money", low: 1, calc: (a) => (a.purchases ? a.spend / a.purchases : null) },
  { k: "purchaseValue", label: "Purchase value", f: "money" },
  { k: "roas", label: "ROAS", f: "x", calc: (a) => (a.spend ? a.purchaseValue / a.spend : null) },
];
const PERF_METRICS = [
  { k: "adSpend", label: "Ad spend", f: "money" },
  { k: "leads", label: "Leads", f: "int" },
  { k: "cpl", label: "CPL", f: "money", low: 1, calc: (a) => (a.leads ? a.adSpend / a.leads : null) },
  { k: "sales", label: "Sales", f: "int" },
  { k: "cps", label: "Cost / sale", f: "money", low: 1, calc: (a) => (a.sales ? a.adSpend / a.sales : null) },
  { k: "revenue", label: "Revenue", f: "money" },
  { k: "cash", label: "Cash collected", f: "money" },
  { k: "roas", label: "ROAS (revenue)", f: "x", calc: (a) => (a.adSpend ? a.revenue / a.adSpend : null) },
  { k: "cashRoas", label: "Cash ROAS", f: "x", calc: (a) => (a.adSpend ? a.cash / a.adSpend : null) },
];
function aggregate(rows, metrics) {
  const a = { _n: rows.length };
  metrics.forEach((m) => { if (!m.calc) a[m.k] = sum(rows, m.k); });
  metrics.forEach((m) => { if (m.calc) a[m.k] = m.calc(a); });
  return a;
}
function groupBy(rows, g) { const out = {}; rows.forEach((r) => { if (!r.date) return; const k = periodKey(normDate(r.date), g); (out[k] = out[k] || []).push(r); }); return out; }
function periodCount(g) { return g === "week" ? 12 : g === "month" ? 12 : 5; }
function lastKeys(g, n, endKey) { const out = []; let k = endKey || periodKey(TODAY, g); for (let i = 0; i < n; i++) { out.unshift(k); k = shiftPeriod(k, g, -1); } return out; }
function selectedPeriod() {
  const g = UI.gran; const curK = periodKey(TODAY, g);
  if (UI.period && periodKey(periodRange(UI.period, g)[0], g) === UI.period && UI.period <= curK) return UI.period;
  return shiftPeriod(curK, g, -1); // last complete period
}
function periodControls(extra) {
  const g = UI.gran; const sel = selectedPeriod(); const curK = periodKey(TODAY, g);
  const keys = lastKeys(g, g === "year" ? 5 : g === "month" ? 24 : 26).reverse();
  return `<div class="filters">
    <div class="seg">${[["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]].map(([v, l]) => `<button class="${g === v ? "on" : ""}" onclick="UI.gran='${v}';UI.period=null;rerender()">${l}</button>`).join("")}</div>
    <select onchange="UI.period=this.value;rerender()">${keys.map((k) => `<option value="${k}" ${k === sel ? "selected" : ""}>${h(periodLabel(k, g))}${k === curK ? " (so far)" : ""}</option>`).join("")}</select>
    <span class="muted small">compared with ${h(periodLabel(shiftPeriod(sel, g, -1), g))}${g !== "year" ? " and the same " + g + " last year" : ""}</span>${extra || ""}</div>`;
}
function yoyKey(k, g) { if (g === "month") return shiftPeriod(k, "month", -12); if (g === "week") return weekStart(addDays(k, -364)); return shiftPeriod(k, "year", -1); }

function tile(k, v, d, cls, onclick) { return `<div class="tile ${cls || ""} ${onclick ? "link" : ""}" ${onclick ? `onclick="${onclick}"` : ""}><div class="k">${k}</div><div class="v">${v}</div>${d ? `<div class="d">${d}</div>` : ""}</div>`; }
function metricTiles(rows, metrics, keys, title) {
  const g = UI.gran, sel = selectedPeriod();
  const grouped = groupBy(rows, g);
  const now = aggregate(grouped[sel] || [], metrics), prev = aggregate(grouped[shiftPeriod(sel, g, -1)] || [], metrics), yoy = aggregate(grouped[yoyKey(sel, g)] || [], metrics);
  const gid = "mt" + Object.keys(DREG).length; dgroup(gid, title || "");
  return `<div class="tiles">${metrics.filter((m) => !keys || keys.includes(m.k)).map((m) => dtile(gid, m.k, m.label, fmtVal(now[m.k], m.f, true), `${change(now[m.k], prev[m.k], m.low)} vs prev${g !== "year" && (grouped[yoyKey(sel, g)] || []).length ? ` · ${change(now[m.k], yoy[m.k], m.low)} YoY` : ""}`, "", () => metricBreakdown(rows, metrics, m.k))).join("")}</div>`;
}

// SVG bar chart (single series). points: [{label, value, cur}]
// opts: {W, H} size, labels: true to print each bar's value above it
function barChart(title, points, f, opts) {
  opts = opts || {};
  const W = opts.W || 900, H = opts.H || 240, L = 64, B = 30, T = opts.labels ? 24 : 12;
  const max = Math.max(0, ...points.map((p) => (isFinite(p.value) ? p.value : 0)));
  const nice = niceMax(max);
  const bw = (W - L - 10) / Math.max(points.length, 1);
  const y = (v) => T + (H - T - B) * (1 - (nice ? v / nice : 0));
  let grid = "";
  for (let i = 0; i <= 4; i++) { const v = (nice / 4) * i; grid += `<line class="grid" x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${h(fmtVal(v, f, true))}</text>`; }
  const bars = points.map((p, i) => {
    const v = isFinite(p.value) && p.value !== null ? p.value : 0;
    const x = L + i * bw + bw * 0.18, w = bw * 0.64, yy = y(v), hh = Math.max(0, H - B - yy);
    const r = Math.min(4, w / 2, hh);
    const path = hh > 0 ? `M${x},${H - B} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + w - r} Q${x + w},${yy} ${x + w},${yy + r} V${H - B} Z` : "";
    const showLabel = points.length <= 14 || i % Math.ceil(points.length / 12) === 0;
    return `<g data-tip="${h(p.label + "\n" + title + ": " + fmtVal(p.value, f) + (p.tip ? "\n" + p.tip : ""))}"><rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"/>${path ? `<path class="bar ${p.cur ? "cur" : ""}" d="${path}"/>` : ""}${showLabel ? `<text class="axis" x="${x + w / 2}" y="${H - 10}" text-anchor="middle">${h(p.short || p.label)}</text>` : ""}${opts.labels && hh > 0 && (p.cur || (points.length <= 16 && fmtVal(v, f, true).length * 6.3 <= bw - 2)) ? `<text class="val ${p.cur ? "cur" : ""}" x="${x + w / 2}" y="${yy - 6}" text-anchor="middle">${h(fmtVal(v, f, true))}</text>` : ""}</g>`;
  }).join("");
  return `<div class="chart${opts.labels ? " compact" : ""} ${opts.cls || ""}"><div class="ttl">${h(title)}</div>${opts.sub ? `<div class="csub">${opts.sub}</div>` : ""}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(title)}">${grid}<line x1="${L}" x2="${W - 6}" y1="${H - B}" y2="${H - B}" stroke="#cfd3e0"/>${bars}</svg></div>`;
}
function niceMax(v) { if (v <= 0) return 0; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function lineChart(title, points, opts) {
  opts = opts || {};
  const W = opts.W || 900, H = opts.H || 240, L = 48, B = 30, T = 18;
  const vals = points.map((p) => p.value).filter((v) => isFinite(v));
  const max = Math.max(opts.max || 100, ...vals, 1);
  const min = Math.min(opts.min !== undefined ? opts.min : 0, ...vals, 0);
  const span = Math.max(1, max - min);
  const x = (i) => L + (points.length <= 1 ? (W - L - 12) / 2 : i * ((W - L - 12) / (points.length - 1)));
  const y = (v) => T + (H - T - B) * (1 - ((isFinite(v) ? v : min) - min) / span);
  let grid = "";
  for (let i = 0; i <= 4; i++) { const v = min + (span / 4) * i; grid += `<line class="grid" x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${h(Math.round(v))}</text>`; }
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  const step = points.length <= 12 ? 1 : Math.ceil(points.length / 10);
  const dots = points.map((p, i) => `<g data-tip="${h((p.label || "") + "\n" + title + ": " + (isFinite(p.value) ? p.value.toFixed(1) : "–"))}"><circle class="pt" cx="${x(i)}" cy="${y(p.value)}" r="4"/>${i % step === 0 || i === points.length - 1 ? `<text class="axis" x="${x(i)}" y="${H - 10}" text-anchor="middle">${h(p.short || p.label || "")}</text>` : ""}</g>`).join("");
  return `<div class="chart ${opts.cls || ""}"><div class="ttl">${h(title)}</div>${opts.sub ? `<div class="csub">${opts.sub}</div>` : ""}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(title)}">${grid}<line x1="${L}" x2="${W - 6}" y1="${H - B}" y2="${H - B}" stroke="#cfd3e0"/>${points.length ? `<path class="line" d="${d}"/>` : ""}${dots}</svg></div>`;
}
function sparkline(points) {
  if (!points.length) return '<span class="muted">–</span>';
  return lineChart("", points, { W: 220, H: 64, cls: "spark" }).replace('<div class="ttl"></div>', "");
}
function shortLabel(k, g) { if (g === "week") { const p = k.split("-"); return +p[2] + "/" + +p[1]; } if (g === "month") return periodLabel(k, g).replace(/ (\d\d)(\d\d)$/, " '$2"); return k; }

// Trend block: chart + period table (newest first) + optional per-client comparison
function sortCc(k) {
  const cur = UI.ccSortShown || UI.ccSort || {};
  UI.ccSort = { k, dir: cur.k === k ? -cur.dir : k === "name" ? 1 : -1 }; // numbers start high → low, names start A → Z
  rerender();
}
function trendBlock(rows, metrics, metricKey, setter, opts) {
  opts = opts || {};
  const g = UI.gran, sel = selectedPeriod();
  const grouped = groupBy(rows, g);
  const keys = lastKeys(g, periodCount(g), periodKey(TODAY, g));
  const m = metrics.find((x) => x.k === metricKey) || metrics[0];
  const chart = barChart(m.label + " by " + g, keys.map((k) => ({ label: periodLabel(k, g), short: shortLabel(k, g), value: aggregate(grouped[k] || [], metrics)[m.k], cur: k === sel })), m.f);
  const tableKeys = keys.slice().reverse();
  const table = `<div class="tbl-wrap"><table class="t"><thead><tr><th>${g === "week" ? "Week" : g === "month" ? "Month" : "Year"}</th>${metrics.map((x) => `<th class="n">${h(x.label)}</th>`).join("")}</tr></thead><tbody>${tableKeys.map((k) => {
    const a = aggregate(grouped[k] || [], metrics), p = aggregate(grouped[shiftPeriod(k, g, -1)] || [], metrics);
    return `<tr ${k === sel ? 'style="background:var(--gold-soft)"' : ""}><td>${h(periodLabel(k, g))}${k === periodKey(TODAY, g) ? ' <span class="badge">so far</span>' : ""}</td>${metrics.map((x) => `<td class="n">${a._n ? fmtVal(a[x.k], x.f) : "–"}${a._n && p._n ? `<span class="chg">${change(a[x.k], p[x.k], x.low)}</span>` : ""}</td>`).join("")}</tr>`;
  }).join("")}</tbody></table></div>`;
  let byClient = "";
  if (opts.perClient) {
    const prevK = shiftPeriod(sel, g, -1);
    const ids = [...new Set(rows.map((r) => r.clientId))];
    const list = ids.map((id) => { const rs = rows.filter((r) => r.clientId === id); const gg = groupBy(rs, g); return { id, a: aggregate(gg[sel] || [], metrics), p: aggregate(gg[prevK] || [], metrics) }; }).filter((x) => x.a._n || x.p._n);
    // Click a heading to sort: first click high → low, next click low → high. Clients with no data this period stay last.
    const so = UI.ccSort && (UI.ccSort.k === "name" || metrics.some((mm) => mm.k === UI.ccSort.k)) ? UI.ccSort : { k: metrics[0].k, dir: -1 };
    list.sort((a, b) => {
      if (so.k === "name") return so.dir * String(clientName(a.id)).localeCompare(String(clientName(b.id)));
      if (!a.a._n !== !b.a._n) return a.a._n ? -1 : 1;
      const va = Number(a.a[so.k]), vb = Number(b.a[so.k]), na = !isFinite(va), nb = !isFinite(vb);
      if (na || nb) return na === nb ? 0 : na ? 1 : -1;
      return so.dir * (va - vb);
    });
    UI.ccSortShown = so;
    const sortTh = (k, label, cls) => `<th class="${cls}" style="cursor:pointer;user-select:none;white-space:nowrap" title="Sort" onclick="sortCc('${k}')">${h(label)}${so.k === k ? (so.dir < 0 ? " ▼" : " ▲") : ""}</th>`;
    const tot = aggregate(rows.filter((r) => inPeriod(r.date, sel, g)), metrics);
    byClient = `<div class="section"><h2>Clients compared · ${h(periodLabel(sel, g))}</h2><span class="muted small">change vs ${h(periodLabel(prevK, g))} · click a heading to sort</span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr>${sortTh("name", "Client", "")}${metrics.map((x) => sortTh(x.k, x.label, "n")).join("")}</tr></thead><tbody>${list.length ? list.map((x) => `<tr class="click" onclick="location.hash='#/client/${h(x.id)}'"><td><b>${h(clientName(x.id))}</b></td>${metrics.map((mm) => `<td class="n">${x.a._n ? fmtVal(x.a[mm.k], mm.f) : "–"}${x.p._n && x.a._n ? `<span class="chg">${change(x.a[mm.k], x.p[mm.k], mm.low)}</span>` : ""}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${metrics.length + 1}" class="empty">No data for this period.</td></tr>`}</tbody>
    ${list.length > 1 ? `<tfoot><tr><td>All clients</td>${metrics.map((mm) => `<td class="n">${fmtVal(tot[mm.k], mm.f)}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`;
  }
  const head = opts.noChart ? "" : `<div class="section"><h2>Trend</h2><select style="width:auto" onchange="${setter}=this.value;rerender()">${metrics.map((x) => `<option value="${x.k}" ${x.k === m.k ? "selected" : ""}>${h(x.label)}</option>`).join("")}</select></div>${chart}`;
  return `${head}${byClient}<details class="fold" ${opts.openTable ? "open" : ""}><summary>${g === "week" ? "Week" : g === "month" ? "Month" : "Year"} by ${g}: every period in a table <span class="muted">small figures show the change vs the period before · click to open</span></summary>${table}</details>`;
}

// ====================== shared bits ======================
const LC_BADGE = { "Our business": "navy", New: "gold", Active: "green", "Renewal due": "amber", "Term ended": "red", Churned: "", Cancelled: "red", Archived: "", Paused: "", "Starting soon": "gold" };
function lcBadge(c) { const l = lifecycle(c, TODAY, S); return `<span class="badge ${LC_BADGE[l] || ""}">${h(l)}</span>`; }
const CALL_STATUS = { held: ["Held", "green"], missed_us: ["Missed: our side", "red"], noshow_client: ["Client no-show", "amber"], rescheduled: ["Rescheduled", ""], scheduled: ["Scheduled", "gold"] };
function callBadge(s) { const x = CALL_STATUS[s] || [s, ""]; return `<span class="badge ${x[1]}">${h(x[0])}</span>`; }
function stageCell(c) {
  const ms = clientMilestones(DB, c.id); const m = currentMilestone(ms); const st = stuckInfo(DB, c, TODAY, S);
  if (!ms.length) return '<span class="muted">No milestones</span>';
  const done = ms.filter((x) => x.doneDate).length;
  const bar = `<div class="progress">${ms.map((x) => `<span class="${x.doneDate ? "d" : m && x.id === m.id ? (st ? "x" : "c") : ""}" data-tip="${h(x.stage)}"></span>`).join("")}</div>`;
  if (!m) return `<span class="badge green">All ${ms.length} steps done</span>${bar}`;
  return `${h(m.stage)} ${st ? `<span class="badge red" data-tip="Due ${fmtDate(m.dueDate)}">stuck ${st.days}d · ${m.owner === "client" ? "client" : "us"}</span>` : ""}<div class="muted small">Step ${done + 1} of ${ms.length}</div>${bar}`;
}
function needsSetupNotice() {
  if (isSheet()) return "";
  return `<div class="notice warn">Data is saved in <b>this browser only</b>. To share it with your team and switch on automatic reminders and Meta syncing, connect the Google Sheet in <a href="#/settings">Settings</a>.${DB.clients.length ? "" : ` Or <a href="javascript:loadDemo()">load sample data</a> to look around.`}</div>`;
}
function ladderBadge(p) {
  const lad = paymentLadder(p, TODAY);
  if (!lad || lad.key === "later") return "";
  return `<span class="badge ${lad.badge}">${h(lad.label)}</span>`;
}
function copyBtn(text) {
  return `<button class="sm" data-copy="${h(text)}" onclick="copyReminder(this.getAttribute('data-copy'))">Copy text</button>`;
}
function reminderButtons(item) {
  const text = reminderCopy(item.copyKind, item.ctx || {}, S);
  const phone = item.phone || "";
  const wa = waLink(phone, text);
  const payload = encodeURIComponent(JSON.stringify({
    clientId: item.clientId || "", text: (item.ctx && (item.ctx.text || item.title)) || item.title || text.slice(0, 140),
    dueDate: (item.ctx && item.ctx.dueDate) || TODAY, owner: item.owner || "", actionId: item.actionId || "",
    copyKind: item.copyKind || "", note: item.detail || "",
  }));
  return `<div class="actbtns"><button class="sm icon-only" title="Assign as a tracked reminder" aria-label="Assign reminder" onclick="event.stopPropagation();openAssignReminder(decodeURIComponent('${payload}'))">${ic("bell")}</button>${wa ? `<a class="btn sm wa icon-only" href="${h(wa)}" target="_blank" rel="noopener" title="Send on WhatsApp" aria-label="Send on WhatsApp" onclick="event.stopPropagation()">${ic("wa")}</a>` : ""}<button class="sm icon-only" data-copy="${h(text)}" onclick="event.stopPropagation();copyReminder(this.getAttribute('data-copy'))" title="Copy reminder text" aria-label="Copy reminder text">${ic("copy")}</button></div>`;
}
function openAssignReminder(raw) {
  let item = {};
  try { item = typeof raw === "string" ? JSON.parse(raw) : (raw || {}); } catch (e) { item = {}; }
  const defUser = findUser(S.users, item.owner) || actingUser();
  openForm("Assign Reminder", [
    { k: "assignedToId", label: "Assign to", type: "select", options: userOptions(), req: 1 },
    { k: "dueDate", label: "Due date", type: "date", req: 1 },
    { k: "clientId", label: "Client", type: "select", options: [["", "(no client)"]].concat(clientOptions()) },
    { k: "text", label: "Task", type: "textarea", rows: 3, req: 1 },
    { k: "note", label: "Note (optional)", type: "textarea", rows: 2 },
  ], { assignedToId: defUser.id, dueDate: isDate(item.dueDate) ? normDate(item.dueDate) : TODAY, clientId: item.clientId || "", text: item.text || "", note: item.note || "" }, async (v) => {
    const who = findUser(S.users, v.assignedToId);
    const existing = item.actionId ? DB.actions.find((a) => a.id === item.actionId) : null;
    const rec = assignAction(existing || { id: uid("a") }, {
      id: existing ? existing.id : uid("a"), text: v.text, clientId: v.clientId, dueDate: v.dueDate, note: v.note,
      assignedToId: v.assignedToId, assignedById: actingUser().id, assignedAt: stampNow(), ownerName: who ? (who.shortName || who.name) : "",
      today: TODAY, kind: "reminder",
    });
    await save("actions", rec);
    toast("Assigned to " + userLabel(S.users, v.assignedToId));
  }, { saveLabel: "Assign Reminder", intro: "Creates a tracked task on that person's Team plate, with your User ID as the assigner." });
}
function reminderPhone(r) {
  const internal = /^(stuck_team|payment_overdue|payment_pawan|payment_pause|payment_vip|daily_log)$/.test(r.type);
  if (!internal) { const c = clientById(r.clientId); return (c && c.phone) || ""; }
  if (r.type === "payment_pawan") return teamPhone(S, "Pawan");
  const to = String(r.to || "").split(",")[0].trim().toLowerCase();
  const member = (S.team || []).find((t) => t.email && t.email.toLowerCase() === to);
  return (member && member.phone) || "";
}
async function copyReminder(text) {
  try { await navigator.clipboard.writeText(text); toast("Reminder copied"); }
  catch (e) { prompt("Copy this reminder:", text); }
}
function logFollowUp(clientId, hint) {
  const c = clientById(clientId); if (!c) return;
  openForm("Log follow-up · " + c.name, [
    { k: "who", label: "Who followed up", type: "select", options: teamOptions() },
    { k: "note", label: "What happened", type: "textarea", rows: 3, req: 1, ph: hint || "Called the client, they will send the UTR today" },
  ], { who: (actingUser() || {}).name || c.manager || "" }, async (v) => {
    const line = `${TODAY} · ${v.who || "Team"}: ${v.note}`;
    await save("clients", Object.assign({}, c, { notes: (c.notes ? c.notes + "\n" : "") + line }));
    toast("Follow-up logged");
  }, { saveLabel: "Save follow-up" });
}
// Nobody was picked for this item: its step, its action and its client's account manager are all blank. Logic then names Suraj,
// so the reminder still has someone to go to, but the page says that no one is assigned.
function noOwnerYet(it) {
  if (it.ladder && it.ladder.crossed3) return false; // the Day +3 call is always Pawan's
  if ((clientById(it.clientId) || {}).manager) return false;
  if (it.actionId) return !(DB.actions.find((a) => a.id === it.actionId) || {}).owner;
  const step = it.milestoneId && DB.milestones.find((m) => m.id === it.milestoneId);
  return !(step && step.owner !== "client" && step.assignee);
}
function commandRow(it) {
  const c = clientById(it.clientId);
  const doneBtn = it.actionId ? `<button class="sm" onclick="toggleAction('${h(it.actionId)}',true)">Mark done</button>` : it.milestoneId ? `<button class="sm" onclick="tickMilestone('${h(it.milestoneId)}',true)">Mark step done</button>` : it.paymentId ? `<button class="sm" onclick="markPaid('${h(it.paymentId)}')">Add payment</button>` : "";
  return `<tr>
    <td><span class="badge ${it.sev === 3 ? "red" : it.sev === 2 ? "amber" : "gold"}">${it.kind === "stalled" ? "stalled" : it.kind === "payment" ? "payment" : it.kind === "action" ? "action" : "overdue"}</span></td>
    <td><a href="#/client/${h(it.clientId)}"><b>${h(c ? c.name : it.title)}</b></a><div class="small">${h(it.title)}</div><div class="muted small">${h(String(it.detail || "").replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmtDate(d)))}</div>${it.ladder ? `<div class="ladder"><span class="${it.ladder.crossed0 ? "on" : ""}">Day 0</span><span class="${it.ladder.crossed3 ? "on" : ""}">+3 Pawan</span><span class="${it.ladder.crossed5 ? "on" : ""}">+5 Pause</span><span class="${it.ladder.crossed7 ? "on" : ""}">+7 VIP</span></div>` : ""}</td>
    <td>${noOwnerYet(it) ? `<span class="muted">Not assigned yet</span><div class="muted small">${h(it.owner)} by default</div>` : h(it.owner || "–")}${it.delayBy ? `<div><span class="badge ${it.delayBy === "client" ? "gold" : "amber"}">${it.delayBy === "client" ? "Delayed by client" : "Delayed by team"}</span></div>` : ""}</td>
    <td>${it.bottleneck ? `<span class="badge navy">${h((BOTTLENECKS.find((b) => b.key === it.bottleneck) || {}).label || it.bottleneck)}</span>` : it.ladder ? ladderBadge({ dueDate: it.ctx.dueDate, amount: 1, paidAmount: 0 }) : "–"}</td>
    <td>${reminderButtons(it)}</td>
    <td class="actbtns">${doneBtn}<button class="sm" onclick="logFollowUp('${h(it.clientId)}')">Log follow-up</button></td>
  </tr>`;
}

// ====================== Dashboard (macro) ======================
function attentionItems() {
  const items = [];
  DB.clients.forEach((c) => {
    if (leftProgram(c)) return;
    const st = stuckInfo(DB, c, TODAY, S);
    if (st) items.push({ sev: 3, c, text: `Stuck at <b>${h(st.milestone.stage)}</b> for ${st.days} days (${st.milestone.owner === "client" ? "waiting on client" : "on us: " + h(st.milestone.assignee || "team")})` });
    const l = lifecycle(c, TODAY, S);
    if (l === "Renewal due") items.push({ sev: 2, c, text: `Plan ends ${fmtDate(c.endDate)} (${daysBetween(TODAY, c.endDate)} days): renewal or upgrade talk` });
    if (l === "Term ended" && daysBetween(c.endDate, TODAY) <= 30) items.push({ sev: 2, c, text: `Plan ended ${fmtDate(c.endDate)}: not renewed yet` });
    if (isLive(c, TODAY, S)) {
      const b = budgetInfo(DB, c.id, TODAY);
      if (b && (b.remaining <= 0 || (b.daysLeft !== null && b.daysLeft <= num(S.budgetDaysWarn)))) items.push({ sev: 3, c, text: `Meta budget: ${fmtMoney(Math.max(0, b.remaining))} left${b.daysLeft !== null ? `, about ${Math.floor(b.daysLeft)} days` : ""}` });
    }
    byClient(DB, "payments", c.id).forEach((p) => { if (paymentOutstanding(p) > 0 && p.dueDate && normDate(p.dueDate) < TODAY) items.push({ sev: 2, c, text: `Payment overdue: ${fmtMoney(paymentOutstanding(p))} (${h(p.description || p.kind)}) due ${fmtDate(p.dueDate)}` }); });
    const last = byClient(DB, "calls", c.id).filter((x) => x.status === "held").map((x) => normDate(x.date)).sort().pop();
    if (isLive(c, TODAY, S) && c.startDate && daysBetween(c.startDate, TODAY) > 14 && (!last || daysBetween(last, TODAY) > 10)) items.push({ sev: 1, c, text: last ? `No review call held for ${daysBetween(last, TODAY)} days` : "No review call held yet" });
  });
  DB.actions.forEach((a) => { if (!truthy(a.done) && a.dueDate && normDate(a.dueDate) < TODAY) { const c = clientById(a.clientId); if (c) items.push({ sev: 1, c, text: `Action item overdue: ${h(a.text)} (${h(a.owner || "")})` }); } });
  return items.sort((a, b) => b.sev - a.sev);
}
// Dashboard card: the newest deals clients closed, with this week's and this month's count.
function latestWins() {
  const deals = dealRows("");
  if (!deals.length) return "";
  const wk = weekStart(TODAY), mo = TODAY.slice(0, 7), closes = (f) => deals.filter((r) => num(r.sales) > 0 && f(r)).length;
  return `<div class="card" style="margin-top:14px"><h3>Latest client wins <span class="muted small">${closes((r) => r.date >= wk)} closes this week · ${closes((r) => r.date.slice(0, 7) === mo)} this month</span></h3>
  <ul class="alerts">${deals.slice(0, 6).map((r) => `<li><span class="badge ${DEAL_BADGE[dealType(r)] || ""}">${h(dealType(r))}</span><span>${fmtDate(r.date)} · <a href="#/client/${h(r.clientId)}" onclick="UI.clientTab='results'"><b>${h(clientName(r.clientId))}</b></a>${dealValue(r) ? " · " + fmtMoney(dealValue(r)) : ""}${dealNote(r) ? ` <span class="muted small">${h(dealNote(r))}</span>` : ""}</span></li>`).join("")}</ul>
  <p class="small muted" style="margin-bottom:0"><a href="#/results">All deals →</a></p></div>`;
}
function pageDashboard() {
  const live = liveClients();
  const lc = (n) => DB.clients.filter((c) => lifecycle(c, TODAY, S) === n).length;
  const stuck = DB.clients.filter((c) => !leftProgram(c) && stuckInfo(DB, c, TODAY, S));
  const lowBudget = live.filter((c) => { const b = budgetInfo(DB, c.id, TODAY); return b && (b.remaining <= 0 || (b.daysLeft !== null && b.daysLeft <= num(S.budgetDaysWarn))); });
  const overdue = clientPays().filter((p) => paymentOutstanding(p) > 0 && p.dueDate && normDate(p.dueDate) < TODAY);
  const cmd = commandItems(DB, TODAY, S);
  const stalled = DB.clients.filter((c) => launchInfo(DB, c, TODAY, S).stalled);
  const pay3 = clientPays().filter((p) => { const l = paymentLadder(p, TODAY); return l && l.crossed3; });
  const g = UI.gran, sel = selectedPeriod(), prevK = shiftPeriod(sel, g, -1);
  // our money
  const booked = (k) => sum(clientPays().filter((p) => inPeriod(p.dueDate, k, g)), "amount");
  const cash = (k) => receivedIn(k, g);
  const outstanding = sum(clientPays(), (p) => paymentOutstanding(p));
  // plans + stages
  const plans = (S.plans || []).map((p) => ({ name: p.name, n: live.filter((c) => c.plan === p.name).length, v: sum(live.filter((c) => c.plan === p.name), contractOf) }));
  const stageCounts = {}; const stuckBy = {};
  live.forEach((c) => { const m = currentMilestone(clientMilestones(DB, c.id)); const n = m ? m.stage : "All steps done"; stageCounts[n] = (stageCounts[n] || 0) + 1; if (stuckInfo(DB, c, TODAY, S)) stuckBy[n] = (stuckBy[n] || 0) + 1; });
  const stageOrder = (S.stages || []).map((s) => s.name).concat(Object.keys(stageCounts).filter((n) => !(S.stages || []).some((s) => s.name === n)));
  const maxStage = Math.max(1, ...Object.values(stageCounts));
  const delays = delayBreakdown(DB, DB.clients, TODAY);
  const calls = DB.calls.filter((c) => inPeriod(c.date, sel, g));
  const cc = (s) => calls.filter((c) => c.status === s).length;
  const happenedPct = calls.length ? Math.round((cc("held") / calls.filter((c) => c.status !== "scheduled").length || 0) * 100) : null;
  const att = attentionItems();
  const perf = effectivePerformance(DB, null);
  return `${needsSetupNotice()}${signupsNotice()}
  <div class="head"><div><h1>Agency overview</h1><p class="sub">All clients together. Click any client for their own view.</p></div><button class="primary" onclick="editClient()">+ Add client</button></div>
  <div class="dash-h">At a glance</div>
  ${(() => { dgroup("dash", "At a glance");
    const endCol = { label: "Plan ends", f: (c) => c.endDate ? fmtDate(c.endDate) + `<div class="small muted">${daysBetween(TODAY, c.endDate) >= 0 ? daysBetween(TODAY, c.endDate) + " days left" : -daysBetween(TODAY, c.endDate) + " days ago"}</div>` : '<span class="muted">–</span>' };
    const byLc = (n) => DB.clients.filter((c) => lifecycle(c, TODAY, S) === n);
    const payTable = (list) => ddClientTable(list.slice().sort((x, y) => String(normDate(x.dueDate)).localeCompare(String(normDate(y.dueDate)))).map((p) => Object.assign({ _href: "#/client/" + p.clientId }, p)), [
      { label: "Client", f: (p) => `<b>${h(clientName(p.clientId))}</b><div class="small muted">${h(p.description || p.kind || "")}</div>` },
      { label: "Due", f: (p) => `${fmtDate(p.dueDate)}<div class="small down">${daysBetween(normDate(p.dueDate), TODAY)} days late</div>` },
      { label: "Ladder", f: (p) => ladderBadge(p) },
      { label: "Outstanding", n: 1, f: (p) => `<b>${fmtMoney(paymentOutstanding(p))}</b>` },
    ], { empty: "No overdue payments." });
    const cmdTable = (items) => ddClientTable(items.map((it) => Object.assign({ _href: "#/client/" + it.clientId }, it)), [
      { label: "Client", f: (it) => `<b>${h(clientName(it.clientId))}</b><div class="small muted">${h(String(it.detail || it.title || "").replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmtDate(d)))}</div>` },
      { label: "Owner", f: (it) => h(it.owner || "–") },
      { label: "", f: (it) => reminderButtons(it) },
    ], { empty: "Nothing needs action." });
    return `<div class="tiles">
    ${dtile("dash", "live", "Live clients", live.length, `${DB.clients.length} in total`, "", () => ddClients(live, [endCol]), "location.hash='#/clients'")}
    ${dtile("dash", "new", "New (first " + S.newClientDays + " days)", lc("New"), "", "", () => ddClients(byLc("New"), [{ label: "Started", f: (c) => fmtDate(c.startDate) }]), "UI.filters.lc='New';location.hash='#/clients'")}
    ${dtile("dash", "renewal", "Renewal due (" + S.renewalDays + " days)", lc("Renewal due"), "", lc("Renewal due") ? "warnt" : "", () => ddClients(byLc("Renewal due"), [endCol]), "UI.filters.lc='Renewal due';location.hash='#/clients'")}
    ${dtile("dash", "ended", "Term ended", lc("Term ended"), "not renewed", lc("Term ended") ? "warnt" : "", () => ddClients(byLc("Term ended"), [endCol]), "UI.filters.lc='Term ended';location.hash='#/clients'")}
    ${dtile("dash", "stuck", "Stuck at a stage", stuck.length, "past due + " + S.stuckGraceDays + " days", stuck.length ? "alert" : "", () => ddClientTable(stuck.map((c) => ({ c, st: stuckInfo(DB, c, TODAY, S), _href: "#/client/" + c.id })).sort((x, y) => y.st.days - x.st.days), [
      { label: "Client", f: (x) => `<b>${h(x.c.name)}</b>` }, { label: "Stuck at", f: (x) => h(x.st.milestone.stage) },
      { label: "Waiting on", f: (x) => x.st.milestone.owner === "client" ? '<span class="badge amber">Client</span>' : `<span class="badge red">Us · ${h(x.st.milestone.assignee || "team")}</span>` },
      { label: "Days late", n: 1, f: (x) => `<b class="down">${x.st.days}</b>` }]), "location.hash='#/milestones'")}
    ${dtile("dash", "budget", "Meta budget running out", lowBudget.length, `≤ ${S.budgetDaysWarn} days left`, lowBudget.length ? "alert" : "", () => ddClientTable(lowBudget.map((c) => ({ c, b: budgetInfo(DB, c.id, TODAY), _href: "#/client/" + c.id })), [
      { label: "Client", f: (x) => `<b>${h(x.c.name)}</b>` }, { label: "Left", n: 1, f: (x) => fmtMoney(Math.max(0, x.b.remaining)) },
      { label: "Avg daily spend", n: 1, f: (x) => fmtMoney(x.b.avgDaily) }, { label: "Days left", n: 1, f: (x) => `<b class="down">${x.b.daysLeft === null ? "–" : Math.floor(x.b.daysLeft)}</b>` },
      { label: "", f: (x) => waBtn(x.c.phone, `Hi ${x.c.name.split(" ")[0]}, your Meta ad budget has about ${x.b.daysLeft === null ? "a few" : Math.floor(x.b.daysLeft)} days left. Please add funds so your ads keep running.`) }]), "location.hash='#/meta'")}
    ${dtile("dash", "overdue", "Overdue payments", overdue.length, fmtMoney(sum(overdue, (p) => paymentOutstanding(p)), true), overdue.length ? "alert" : "", () => payTable(overdue), "location.hash='#/payments'")}
    ${dtile("dash", "action", "Needs action today", cmd.length, stalled.length + " stalled past Day " + (S.launchDays || 14), cmd.length ? "alert" : "", () => cmdTable(cmd), "location.hash='#/today'")}
    ${dtile("dash", "stalled", "Stalled pre-launch", stalled.length, "past Day " + (S.launchDays || 14), stalled.length ? "alert" : "", () => ddClients(stalled, [{ label: "Day", n: 1, f: (c) => `<b class="down">${launchInfo(DB, c, TODAY, S).days}</b>` }]), "UI.filters.todayKind='stalled';UI.filters.todayPay='';location.hash='#/today'")}
    ${dtile("dash", "pawan", "Pawan call / pause", pay3.length, "payments past Day +3", pay3.length ? "alert" : "", () => payTable(pay3), "UI.filters.payLadder='pawan';location.hash='#/payments'")}
  </div>`; })()}
  <div class="dash-h">Needs your attention</div>
  <div class="cols2">
    <div class="card"><h3>Needs attention (${att.length})</h3>${att.length ? `<ul class="alerts">${att.slice(0, 40).map((a) => `<li><span class="badge ${a.sev === 3 ? "red" : a.sev === 2 ? "amber" : ""}">${a.sev === 3 ? "urgent" : a.sev === 2 ? "soon" : "check"}</span><span><a href="#/client/${h(a.c.id)}"><b>${h(a.c.name)}</b></a>: ${a.text}</span></li>`).join("")}</ul>` : '<p class="muted">Nothing needs attention right now.</p>'}</div>
    <div class="card"><h3>Where live clients are</h3>${stageOrder.filter((n) => stageCounts[n]).map((n) => `<div class="hbar"><span>${h(n)}${stuckBy[n] ? ` <span class="badge red">${stuckBy[n]} stuck</span>` : ""}</span><div class="track"><div class="fill ${stuckBy[n] ? "bad" : ""}" style="width:${(stageCounts[n] / maxStage) * 100}%"></div></div><b>${stageCounts[n]}</b></div>`).join("") || '<p class="muted">No live clients yet.</p>'}</div>
  </div>
  <div class="dash-h">Performance</div>
  ${periodControls()}
  <h3 style="margin:8px 0">Our revenue (HT Syndicate)</h3>
  <div class="tiles">
    ${dgroup("rev", "Our revenue") && ""}${dtile("rev", "due", "Fees due", fmtMoney(booked(sel), true), change(booked(sel), booked(prevK)) + " vs prev", "", () => revenueDetail("due"), "location.hash='#/payments'")}
    ${dtile("rev", "received", "Received", fmtMoney(cash(sel), true), change(cash(sel), cash(prevK)) + " vs prev", "", () => revenueDetail("received"), "location.hash='#/payments'")}
    ${dtile("rev", "outstanding", "Outstanding (all time)", fmtMoney(outstanding, true), `${overdue.length} overdue`, "", () => revenueDetail("outstanding"), "location.hash='#/payments'")}
    ${dtile("rev", "contract", "Live contract value", fmtMoney(sum(live, contractOf), true), `${live.length} live clients`, "", () => revenueDetail("contract"))}
  </div>
  <h3 style="margin:20px 0 8px">Client results, all clients</h3>
  ${metricTiles(perf, PERF_METRICS, ["adSpend", "leads", "cpl", "sales", "revenue", "cash", "roas"], "Client results")}
  ${latestWins()}
  <h3 style="margin:20px 0 8px">Meta ads, all clients</h3>
  ${metricTiles(DB.meta.filter((r) => !isInternal(clientById(r.clientId))), META_METRICS, ["spend", "leads", "cpl", "ctr", "cpm", "purchases", "roas"], "Meta ads")}
  <div class="dash-h">Delivery and calls</div>
  <div class="cols2">
    <div class="card"><h3>Review calls · ${h(periodLabel(sel, g))}</h3><div class="tiles">
      ${tile("Held", cc("held"))}${tile("Missed: our side", cc("missed_us"), "", cc("missed_us") ? "alert" : "")}${tile("Client no-show", cc("noshow_client"), "", cc("noshow_client") ? "warnt" : "")}${tile("Show rate", happenedPct === null ? "–" : happenedPct + "%")}</div>
      <p class="small muted" style="margin-bottom:0"><a href="#/calls">All review calls →</a> · ${DB.actions.filter((a) => !truthy(a.done)).length} open action items</p></div>
    <div class="card"><h3>Plans</h3><table class="t"><thead><tr><th>Plan</th><th class="n">Live clients</th><th class="n">Contract value</th></tr></thead><tbody>${plans.map((p) => `<tr><td>${h(p.name)}</td><td class="n">${p.n}</td><td class="n">${fmtMoney(p.v)}</td></tr>`).join("")}</tbody></table>
      <h3 style="margin-top:20px">Delays (all time)</h3>
      <div class="tiles"><div class="tile ${delays.us.days ? "alert" : ""}"><div class="k">Delayed by us</div><div class="v">${delays.us.days} days</div><div class="d">${delays.us.count} late steps</div></div><div class="tile"><div class="k">Delayed by clients</div><div class="v">${delays.client.days} days</div><div class="d">${delays.client.count} late steps</div></div></div></div>
  </div>`;
}

// ====================== Needs action today ======================
function pageToday() {
  const f = UI.filters;
  const kind = f.todayKind || "";
  const bn = f.todayBn || "";
  const pay = f.todayPay || "";
  const delay = f.todayDelay || "";
  const all = commandItems(DB, TODAY, S);
  // Owner filter: everyone active in the Users directory, matched by full or first name, so "Ritesh" also finds "Ritesh Maduriya".
  // Items nobody was picked for have their own choice, "none".
  const owners = (S.users || []).filter((u) => u.active !== false && u.active !== "false");
  const ownerKeys = new Map(all.map((it) => [it, noOwnerYet(it) ? "none" : (teamUserFor(it.owner, S.users) || {}).id || ""]));
  const nOwner = (key) => all.filter((it) => ownerKeys.get(it) === key).length;
  // A department login opens on its own rows ("apne items") when it has any; "Any owner" still shows everything they can see.
  if (f.todayOwner === undefined && !isAdmin() && ME && ME.id && nOwner(ME.id)) f.todayOwner = ME.id;
  const owner = f.todayOwner === "none" || owners.some((u) => u.id === f.todayOwner) ? f.todayOwner : "";
  let items = all;
  if (kind) items = items.filter((it) => it.kind === kind);
  if (owner) items = items.filter((it) => ownerKeys.get(it) === owner);
  if (delay) items = items.filter((it) => it.delayBy === delay);
  if (bn) items = items.filter((it) => it.bottleneck === bn);
  if (pay === "d0") items = items.filter((it) => it.ladder && it.ladder.crossed0);
  if (pay === "pawan") items = items.filter((it) => it.ladder && it.ladder.crossed3);
  if (pay === "pause") items = items.filter((it) => it.ladder && it.ladder.crossed5);
  if (pay === "vip") items = items.filter((it) => it.ladder && it.ladder.crossed7);
  const stalled = all.filter((it) => it.kind === "stalled");
  const pays = all.filter((it) => it.kind === "payment");
  const crossed = (n) => pays.filter((it) => it.ladder && it.ladder.days >= n).length;
  const nDelay = (side) => all.filter((it) => it.delayBy === side).length;
  const anyFilter = kind || owner || bn || pay || delay;
  return `${needsSetupNotice()}<div class="head"><div><h1>Needs action today</h1><p class="sub">Overdue steps, clients stalled past Day ${S.launchDays || 14} before launch, overdue action items, and payments on the reminder ladder. Assign a tracked reminder to a User ID, or open WhatsApp if you still need the chat.</p></div></div>
  <div class="tiles">
    ${tile("Needs action", all.length, "", all.length ? "alert" : "", "UI.filters.todayKind='';UI.filters.todayPay='';rerender()")}
    ${tile("Stalled past Day " + (S.launchDays || 14), stalled.length, "still pre-launch", stalled.length ? "alert" : "", "UI.filters.todayKind='stalled';UI.filters.todayPay='';rerender()")}
    ${tile("Payments past Day 0", crossed(0), "", crossed(0) ? "warnt" : "", "UI.filters.todayKind='payment';UI.filters.todayPay='d0';rerender()")}
    ${tile("Pawan call (Day +3)", crossed(3), "", crossed(3) ? "alert" : "", "UI.filters.todayKind='payment';UI.filters.todayPay='pawan';rerender()")}
    ${tile("Pause (Day +5)", crossed(5), "Delivery / Ads / 1:1", crossed(5) ? "alert" : "", "UI.filters.todayKind='payment';UI.filters.todayPay='pause';rerender()")}
    ${tile("VIP pause (Day +7)", crossed(7), "", crossed(7) ? "alert" : "", "UI.filters.todayKind='payment';UI.filters.todayPay='vip';rerender()")}
  </div>
  <div class="chips" style="margin-top:16px">
    ${[["", "All"], ["stalled", "Stalled"], ["stuck", "Overdue steps"], ["action", "Action items"], ["payment", "Payments"]].map(([v, l]) => `<button class="${kind === v && !pay ? "on" : ""}" onclick="UI.filters.todayKind='${v}';UI.filters.todayPay='';rerender()">${l}</button>`).join("")}
    ${pay ? `<button class="on" onclick="UI.filters.todayPay='';rerender()">${pay === "d0" ? "Past Day 0" : pay === "pawan" ? "Pawan call" : pay === "pause" ? "Pause" : "VIP pause"}</button>` : ""}
  </div>
  <div class="chips">
    ${[["", "Any delay"], ["team", "Delayed by team (" + nDelay("team") + ")"], ["client", "Delayed by client (" + nDelay("client") + ")"]].map(([v, l]) => `<button class="${delay === v ? "on" : ""}" onclick="UI.filters.todayDelay='${v}';rerender()">${l}</button>`).join("")}
  </div>
  <div class="chips">
    <button class="${!bn ? "on" : ""}" onclick="UI.filters.todayBn='';UI.filters.todayPay='';rerender()">Any bottleneck</button>
    ${BOTTLENECKS.map((b) => `<button class="${bn === b.key ? "on" : ""}" onclick="UI.filters.todayBn='${b.key}';UI.filters.todayPay='';rerender()">${h(b.label)}</button>`).join("")}
  </div>
  <div class="filters"><select onchange="UI.filters.todayOwner=this.value;rerender()"><option value="">Any owner</option>${owners.map((u) => [u.id, u.name]).concat([["none", "Not assigned yet"]]).map(([id, name]) => `<option value="${h(id)}" ${owner === id ? "selected" : ""}>${h(name)} (${nOwner(id)})</option>`).join("")}</select>
    ${anyFilter ? `<button class="sm" onclick="UI.filters.todayKind='';UI.filters.todayOwner='';UI.filters.todayBn='';UI.filters.todayPay='';UI.filters.todayDelay='';rerender()">Clear filters</button>` : ""}</div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th></th><th>What needs doing</th><th>Owner</th><th>Stage / ladder</th><th>Remind</th><th>Do</th></tr></thead><tbody>
    ${items.length ? items.map(commandRow).join("") : `<tr><td colspan="6" class="empty">Nothing needs action${anyFilter ? " for this filter" : " today"}.</td></tr>`}
  </tbody></table></div>`;
}

// ====================== Team / owner plates ======================
function metricTilesTeam(m, acts) {
  const pct = (v) => v === null || v === undefined ? "–" : Math.round(v * 100) + "%";
  const tatOf = (x) => x.avgTurnaroundHours === null ? "–" : (x.avgTurnaroundHours >= 48 ? x.avgTurnaroundDays.toFixed(1) + " days" : Math.round(x.avgTurnaroundHours) + " h");
  const users = (S.users || []).filter((u) => u.active !== false && u.active !== "false");
  // One table per metric: every person, sorted so the people who need a nudge come first.
  const people = (key, worstFirst) => () => {
    const rows = users.map((u) => ({ u, m: teamMetrics(acts || [], TODAY, u.id) })).filter((x) => x.m.assigned);
    const val = (x) => key === "tat" ? x.m.avgTurnaroundHours : key === "completionRate" || key === "onTimeRate" ? x.m[key] : x.m[key];
    rows.sort((a, b) => { const va = val(a), vb = val(b); if (va === null) return 1; if (vb === null) return -1; return worstFirst === "low" ? va - vb : vb - va; });
    const late = (acts || []).filter((a) => !truthy(a.done) && a.dueDate && normDate(a.dueDate) < TODAY && a.assignedToId);
    return ddClientTable(rows.map((x) => Object.assign({ _cls: x.m.overdue ? "defaulter" : "" }, x)), [
      { label: "Person", f: (x) => `<b>${h(x.u.name)}</b><div class="small muted">${h(x.u.role || "")}</div>` },
      { label: "Open", n: 1, f: (x) => x.m.open }, { label: "Overdue", n: 1, f: (x) => x.m.overdue ? `<b class="down">${x.m.overdue}</b>` : "0" },
      { label: "Done", n: 1, f: (x) => x.m.completed }, { label: "Completion", n: 1, f: (x) => pct(x.m.completionRate) }, { label: "On time", n: 1, f: (x) => pct(x.m.onTimeRate) },
      { label: "Turnaround", n: 1, f: (x) => tatOf(x.m) },
      { label: "", f: (x) => x.m.open ? waBtn(x.u.phone, nudgeText(x.u, acts)) : "" },
    ], { empty: "No tasks assigned to anyone yet." }) + (key === "overdue" || key === "open" ? `<h3 style="margin:22px 0 8px">${key === "overdue" ? "Overdue tasks" : "Open tasks"}</h3>` + actionRows((key === "overdue" ? late : (acts || []).filter((a) => !truthy(a.done) && a.assignedToId)).sort((a, b) => String(a.dueDate || "9").localeCompare(String(b.dueDate || "9"))), false, true) : "");
  };
  dgroup("team", "Team");
  return `<div class="tiles">
    ${dtile("team", "assigned", "Total assigned", m.assigned, "", "", people("assigned"))}${dtile("team", "open", "Open", m.open, "", m.open ? "warnt" : "", people("open"))}${dtile("team", "completed", "Completed", m.completed, "", "", people("completed"))}
    ${dtile("team", "completionRate", "Completion rate", pct(m.completionRate), "", "", people("completionRate", "low"))}${dtile("team", "onTimeRate", "On-time completion", pct(m.onTimeRate), "", "", people("onTimeRate", "low"))}
    ${dtile("team", "overdue", "Overdue", m.overdue, "", m.overdue ? "alert" : "", people("overdue"))}${dtile("team", "tat", "Avg turnaround", tatOf(m), "", "", people("tat"))}
  </div>
  <div class="chips" style="margin-top:12px">
    <span class="badge gold">Stage 1 · Due today ${m.stages.due_today || 0}</span>
    <span class="badge amber">Stage 2 · Overdue 1–2d ${m.stages.overdue_1_2 || 0}</span>
    <span class="badge amber">Stage 3 · Overdue 3–4d ${m.stages.overdue_3_4 || 0}</span>
    <span class="badge red">Stage 4 · Critical 5d+ ${m.stages.critical || 0}</span>
  </div>`;
}
// WhatsApp nudge to a team member with their open and overdue tasks.
function nudgeText(u, acts) {
  const mine = (acts || hydratedActions()).filter((a) => a.assignedToId === u.id && !truthy(a.done)).sort((a, b) => String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")));
  const late = mine.filter((a) => a.dueDate && normDate(a.dueDate) < TODAY);
  const lines = (late.length ? late : mine).slice(0, 6).map((a) => `• ${String(a.text || "").split("\n")[0].slice(0, 90)}${a.clientId ? " (" + clientName(a.clientId) + ")" : ""}${a.dueDate ? " · due " + fmtDate(a.dueDate) : ""}`);
  return `Hi ${u.shortName || String(u.name).split(" ")[0]}, quick reminder from ${(actingUser() || {}).shortName || "the team"}: you have ${mine.length} open task${mine.length === 1 ? "" : "s"}${late.length ? `, ${late.length} overdue` : ""}.\n${lines.join("\n")}\nPlease update them in the tracker once done. Thanks!`;
}
function actionRows(list, showDone, compact) {
  return `<div class="tbl-wrap"><table class="t ${compact ? "compact" : ""}"><thead><tr><th></th><th>Task</th><th>Assigned to</th><th>Due</th><th>Stage</th>${compact ? "" : "<th>Audit</th>"}<th></th></tr></thead><tbody>
    ${list.length ? list.map((a) => {
      const st = a._stage || pendingStage(a.dueDate, TODAY, a.done);
      const who = userLabel(S.users, a.assignedToId || a.owner);
      return `<tr><td>${showDone ? "" : `<input type="checkbox" onchange="toggleAction('${h(a.id)}',this.checked)">`}</td>
        <td><b>${h(a.text)}</b>${a.clientId ? `<div class="small"><a href="#/client/${h(a.clientId)}">${h(clientName(a.clientId))}</a></div>` : ""}${a.note ? `<div class="muted small">${h(a.note)}</div>` : ""}</td>
        <td>${h((findUser(S.users, a.assignedToId || a.owner) || {}).name || a.owner || "–")}</td>
        <td class="${st.stage >= 2 ? "down" : ""}">${fmtDate(a.dueDate) || "–"}</td>
        <td><span class="badge ${st.badge}">${h(st.label)}</span></td>
        ${compact ? "" : `<td class="audit">${h(actionAudit(a, S.users).replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, (x) => fmtStamp(x)))}</td>`}
        <td>${truthy(a.done) ? "" : reminderButtons({ clientId: a.clientId, owner: a.owner, actionId: a.id, title: a.text, copyKind: st.stage ? "action_overdue" : "action_open", phone: teamPhone(S, a.owner), ctx: { client: clientName(a.clientId), owner: a.owner, text: a.text, dueDate: normDate(a.dueDate) } })}</td></tr>`;
    }).join("") : `<tr><td colspan="7" class="empty">No tasks${showDone ? " completed yet" : " on this plate"}.</td></tr>`}
  </tbody></table></div>`;
}
function pageOwners() {
  const users = (S.users || []).filter((u) => u.active !== false && u.active !== "false");
  const pick = UI.filters.ownerPick || "";
  const all = hydratedActions();
  // Our deliverables = tasks on a team member. Client tasks = tasks owned by the client (their name, or no team owner).
  const internal = all.filter((a) => a.assignedToId), clientTasks = all.filter((a) => !a.assignedToId && a.clientId);
  const scoped = pick ? internal.filter((a) => a.assignedToId === pick) : internal;
  const metrics = teamMetrics(scoped, TODAY, pick || "");
  const byStage = (a, b) => (b._stage.stage - a._stage.stage) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9"));
  const open = scoped.filter((a) => !truthy(a.done)).sort(byStage);
  const done = scoped.filter((a) => truthy(a.done)).sort((a, b) => String(b.completedAt || "").localeCompare(String(a.completedAt || "")));
  const cOpen = clientTasks.filter((a) => !truthy(a.done)).sort(byStage);
  // Client steps that are due now (milestones owned by the client)
  const cSteps = DB.clients.filter((c) => !leftProgram(c)).map((c) => ({ c, m: currentMilestone(clientMilestones(DB, c.id)) })).filter((x) => x.m && x.m.owner === "client");
  const pickUser = findUser(S.users, pick);
  const tab = UI.filters.teamTab || "ours";
  return `${needsSetupNotice()}<div class="head"><div><h1>Team accountability</h1><p class="sub">Our deliverables and the client's tasks, side by side, so nothing slips on our end. Click a person to focus on them, or a number to see who is behind. Acting as <b>${h(userLabel(S.users, actingId()))}</b>.</p></div><button class="primary" onclick="openAssignReminder('{}')">${ic("plus")}Assign a task</button></div>
  <div class="owner-grid">${users.map((u) => {
    const m = teamMetrics(internal, TODAY, u.id);
    return `<div class="owner-card ${pick === u.id ? "on" : ""}" onclick="UI.filters.ownerPick='${pick === u.id ? "" : h(u.id)}';rerender()"><h3>${h(u.name)}</h3>
      <div class="small muted">${h(u.role || u.function || "")}</div>
      <div class="small muted" style="margin-top:6px">${m.open} open · <span class="${m.overdue ? "down" : ""}">${m.overdue} overdue</span> · ${m.completed} done</div>
      <div class="oc-actions">${waBtn(u.phone, nudgeText(u, internal), m.overdue ? "Nudge" : "WhatsApp")}<button class="sm icon-only" title="Assign a task to ${h(u.name)}" aria-label="Assign a task" onclick="event.stopPropagation();openAssignReminder(JSON.stringify({owner:'${h(u.id)}'}))">${ic("plus")}</button></div></div>`;
  }).join("")}</div>
  <div class="section"><h2>${pickUser ? h(pickUser.name) : "Team-wide"} metrics</h2>${pick ? `<button class="sm" onclick="UI.filters.ownerPick='';rerender()">Show everyone</button>` : '<span class="muted small">click a number to see each person</span>'}</div>
  ${metricTilesTeam(metrics, internal)}
  <div class="seg-tabs" style="margin-top:22px">
    <button class="${tab === "ours" ? "on" : ""}" onclick="UI.filters.teamTab='ours';rerender()">Our deliverables<span class="n">${open.length}</span></button>
    <button class="${tab === "client" ? "on" : ""}" onclick="UI.filters.teamTab='client';rerender()">Client tasks<span class="n">${cOpen.length + cSteps.length}</span></button>
    <button class="${tab === "done" ? "on" : ""}" onclick="UI.filters.teamTab='done';rerender()">Completed<span class="n">${done.length}</span></button>
  </div>
  ${tab === "ours" ? actionRows(open, false) : tab === "done" ? actionRows(done.slice(0, 60), true) : `
    <div class="section" style="margin-top:0"><h2>Client steps waiting on them</h2><span class="muted small">the current milestone is the client's</span></div>
    ${ddClientTable(cSteps.map((x) => Object.assign({ _href: "#/client/" + x.c.id, _cls: x.m.dueDate && normDate(x.m.dueDate) < TODAY ? "defaulter" : "" }, x)).sort((a, b) => String(a.m.dueDate || "9").localeCompare(String(b.m.dueDate || "9"))), [
      { label: "Client", f: (x) => `<b>${h(x.c.name)}</b>` }, { label: "Their step", f: (x) => h(x.m.stage) },
      { label: "Due", f: (x) => x.m.dueDate ? `<span class="${normDate(x.m.dueDate) < TODAY ? "down" : ""}">${fmtDate(x.m.dueDate)}</span>` : '<span class="muted">–</span>' },
      { label: "", f: (x) => waBtn(x.c.phone, `Hi ${x.c.name.split(" ")[0]}, a quick reminder about your next step: ${x.m.stage}. Let us know once it's done so we can move ahead.`) }], { empty: "No client is holding a step right now." })}
    <div class="section"><h2>Client action items</h2><span class="muted small">from review calls</span></div>${actionRows(cOpen, false)}`}`;
}

// ====================== Clients list ======================
function pageClients() {
  const f = UI.filters;
  const view = f.view || "active";
  let list = DB.clients.slice();
  if (!f.lc && view === "active") list = list.filter((c) => !leftProgram(c));
  if (!f.lc && view === "archived") list = list.filter((c) => leftProgram(c));
  if (f.q) list = list.filter((c) => (c.name + " " + c.business + " " + c.email + " " + c.phone + " " + (c.aliases || "")).toLowerCase().includes(f.q.toLowerCase()));
  if (f.plan) list = list.filter((c) => c.plan === f.plan);
  if (f.lc) list = list.filter((c) => lifecycle(c, TODAY, S) === f.lc);
  if (f.lead) list = list.filter((c) => accountLead(c).people.some((p) => namesMatch(p, f.lead)));
  const lcs = ["New", "Active", "Renewal due", "Term ended", "Starting soon", "Paused", "Archived", "Cancelled", "Churned"];
  const nArchived = DB.clients.filter((c) => leftProgram(c)).length;
  const info = new Map(list.map((c) => {
    const ms = clientMilestones(DB, c.id), done = ms.filter((m) => m.doneDate).length;
    const b = budgetInfo(DB, c.id, TODAY);
    const lastCall = byClient(DB, "calls", c.id).sort((a, b2) => (normDate(a.date) < normDate(b2.date) ? 1 : -1))[0];
    const paid = sum(byClient(DB, "payments", c.id), "paidAmount");
    return [c.id, { prog: ms.length ? done / ms.length : 0, b, lastCall, paid, left: c.endDate ? daysBetween(TODAY, c.endDate) : null }];
  }));
  const st = sortState("clients", "name", 1);
  list = sortRows(list, st, {
    name: (c) => String(c.name).toLowerCase(), plan: (c) => c.plan || "", status: (c) => lifecycle(c, TODAY, S), stage: (c) => info.get(c.id).prog,
    lead: (c) => accountLead(c).phase + accountLead(c).people.join(), ends: (c) => info.get(c.id).left, budget: (c) => { const b = info.get(c.id).b; return b && b.daysLeft !== null ? b.daysLeft : null; },
    call: (c) => { const x = info.get(c.id).lastCall; return x ? normDate(x.date) : null; }, paid: (c) => contractOf(c) ? info.get(c.id).paid / contractOf(c) : null,
  });
  list.sort((a, b) => isInternal(b) - isInternal(a)); // HT Syndicate's own entry stays on top
  const { rows, pager } = pageSlice("clients", list);
  const leads = [...new Set([].concat((S.activation || {}).pre || [], [(S.activation || {}).post || "Pawan"]))];
  const th = (k, l, cls, fd) => sortTh("clients", st, k, l, cls, fd);
  return `${needsSetupNotice()}<div class="head"><div><h1>Clients</h1><p class="sub">${DB.clients.length} clients · ${liveClients().length} live · ${nArchived} archived. Click a heading to sort, a row to open the client.</p></div><button class="primary" onclick="editClient()">${ic("plus")}Add client</button></div>
  <div class="filters"><div class="seg">${[["active", "Working with us", DB.clients.length - nArchived], ["archived", "Archived", nArchived], ["all", "All clients", DB.clients.length]].map(([v, l, n]) => `<button class="${!f.lc && view === v ? "on" : ""}" onclick="UI.filters.view='${v}';UI.filters.lc='';UI.pages&&(UI.pages.clients=0);rerender()">${l} <span class="muted small">${n}</span></button>`).join("")}</div>
    <input type="search" placeholder="Search name, business, email or phone" value="${h(f.q || "")}" oninput="UI.filters.q=this.value;UI.pages&&(UI.pages.clients=0);clearTimeout(window._qt);window._qt=setTimeout(()=>{rerender();const i=document.querySelector('.filters input');i.focus();i.setSelectionRange(i.value.length,i.value.length)},250)">
    <select onchange="UI.filters.plan=this.value;rerender()"><option value="">All plans</option>${planOptions().map(([v]) => `<option ${f.plan === v ? "selected" : ""}>${h(v)}</option>`).join("")}</select>
    <select onchange="UI.filters.lc=this.value;rerender()"><option value="">Any status</option>${lcs.map((v) => `<option ${f.lc === v ? "selected" : ""}>${v}</option>`).join("")}</select>
    <select onchange="UI.filters.lead=this.value;rerender()"><option value="">Anyone leading</option>${leads.map((n) => `<option ${f.lead === n ? "selected" : ""}>${h(n)}</option>`).join("")}</select>
    ${!f.lc && view === "archived" ? `<span class="muted small">Clients not working with us now: archived, churned or cancelled. Nothing here is deleted.</span>` : ""}
    ${f.q || f.plan || f.lc || f.lead ? `<button class="sm" onclick="UI.filters={view:UI.filters.view};rerender()">${ic("x")}Clear</button>` : ""}</div>
  <div class="tbl-wrap"><table class="t clients-t"><thead><tr>${th("name", "Client")}${th("status", "Plan · status")}${th("stage", "Stage", "", -1)}${th("lead", "Lead now")}${th("ends", "Plan ends")}${th("budget", "Meta budget", "n")}${th("call", "Last review", "", -1)}${th("paid", "Paid", "n", -1)}</tr></thead><tbody>
  ${rows.length ? rows.map((c) => {
    const x = info.get(c.id), b = x.b, left = x.left, lastCall = x.lastCall, cv = contractOf(c);
    return `<tr class="click" onclick="location.hash='#/client/${h(c.id)}'"><td><b>${h(c.name)}</b>${c.business ? `<div class="muted small">${h(c.business)}</div>` : ""}</td>
      <td><span class="badge navy">${h(c.plan || "–")}</span><div style="margin-top:4px">${lcBadge(c)}</div></td><td style="min-width:190px">${stageCell(c)}</td><td>${leadChips(c)}</td>
      <td>${c.endDate ? fmtDate(c.endDate) + `<div class="small ${left !== null && left <= S.renewalDays ? "down" : "muted"}">${left >= 0 ? left + " days left" : -left + " days ago"}</div>` : `<span class="muted small">${planOf(S, c.plan).startsAt === "first_lead" && !c.firstLeadDate ? "starts at first lead" : "–"}</span>`}</td>
      <td class="n">${b ? `${fmtMoney(b.remaining, true)}<div class="small ${b.daysLeft !== null && b.daysLeft <= S.budgetDaysWarn ? "down" : "muted"}">${b.daysLeft === null ? "no recent spend" : "~" + Math.floor(b.daysLeft) + " days"}</div>` : '<span class="muted">–</span>'}</td>
      <td>${lastCall ? fmtDate(lastCall.date) + `<div>${callBadge(lastCall.status)}</div>` : '<span class="muted small">none yet</span>'}</td>
      <td class="n">${cv ? `<b>${Math.round((x.paid / cv) * 100)}%</b><div class="small muted">${fmtMoney(x.paid, true)} / ${fmtMoney(cv, true)}</div>` : `<span class="muted small">${x.paid ? fmtMoney(x.paid, true) : "–"}</span>`}</td></tr>`;
  }).join("") : `<tr><td colspan="8" class="empty">${!f.lc && view === "archived" && !f.q && !f.plan && !f.lead ? "No archived clients yet." : "No clients match."} ${DB.clients.length ? "" : '<a href="javascript:editClient()">Add your first client</a> or <a href="javascript:loadDemo()">load sample data</a>.'}</td></tr>`}
  </tbody></table></div>${pager}`;
}

function editClient(id, prefill, after) {
  const c = id ? clientById(id) : null;
  if (isInternal(c)) return openForm("Edit " + c.name, [
    { k: "name", label: "Name", req: 1 }, { k: "business", label: "Description" },
    { k: "adAccountId", label: "Our Meta ad account ID", help: "e.g. act_1234567890. You can also pick it on Meta integration." },
    { k: "notes", label: "Notes", type: "textarea", rows: 3 },
  ], c, async (v) => { await save("clients", Object.assign({}, c, v, { adAccountId: v.adAccountId ? normAcct(v.adAccountId) : "" })); toast("Saved"); });
  const isNew = !c;
  const fields = [
    { k: "name", label: "Client name", req: 1 },
    { k: "business", label: "Business / brand" },
    { k: "email", label: "Email", type: "email", help: "Reminders and Call Analyser login go here" },
    { k: "phone", label: "WhatsApp number" },
    { k: "plan", label: "Plan", type: "select", options: planOptions(), req: 1 },
    { k: "manager", label: "Account manager", type: "select", options: teamOptions() },
    { k: "startDate", label: "Start date", type: "date", req: 1, def: TODAY },
    { k: "firstLeadDate", label: "First lead on their calendar", type: "date", help: "VIP's 90 days count from this date" },
    { k: "endDate", label: "Plan end date", type: "date", help: "Leave blank to work it out from the plan" },
    { k: "contractValue", label: "Contract value (" + cur() + ")", type: "number", help: isNew ? "Leave blank to use the plan price" : "" },
    { k: "adAccountId", label: "Meta ad account ID", help: "e.g. act_1234567890, for the daily Meta sync" },
    { k: "whatsappSince", label: "WhatsApp automation since", type: "date", help: `Setup ${fmtMoney(num(S.whatsappSetupFee))} is charged that day, then ${fmtMoney(num(S.whatsappMonthlyFee))} every month` },
    { k: "whatsappUntil", label: "WhatsApp automation stopped on", type: "date", help: "Monthly charges stop after this date" },
    { k: "aliases", label: "Other names / emails they join calls with", help: "Comma separated. Used to match call attendance." },
    { k: "status", label: "Account status", type: "select", options: [["active", "Active"], ["paused", "Paused"], ["churned", "Churned (left)"], ["cancelled", "Cancelled"], ["inactive", "Archived (not working with us now)"]], def: "active", help: "Paused, cancelled, churned or archived automatically revokes Call Analyser access." },
  ];
  if (isNew && canSave("payments")) fields.push({ k: "invoice", label: "Add the contract value as a payment due on the start date", type: "checkbox", def: true, full: 1 });
  fields.push({ k: "notes", label: "Notes", type: "textarea", rows: 3 });
  openForm(isNew ? "Add client" : "Edit " + c.name, fields, c || prefill || {}, async (v) => {
    const plan = planOf(S, v.plan);
    const rec = Object.assign({}, c || { id: uid("c"), createdAt: TODAY }, v);
    delete rec.invoice;
    if (!rec.endDate) rec.endDate = autoEnd(rec, S);
    if (rec.contractValue === "" && isNew) rec.contractValue = num(plan.price) || "";
    if (!rec.analyser_code) rec.analyser_code = newAnalyserCode(usedAnalyserCodes(DB.clients));
    if (!rec.analyser_access) rec.analyser_access = "auto";
    await save("clients", rec);
    addWhatsappCharges();
    if (isNew) {
      await saveRecs("milestones", buildMilestones(rec));
      if (v.invoice && num(rec.contractValue) > 0) await save("payments", { id: uid("p"), clientId: rec.id, kind: "new", description: rec.plan + " plan fee", amount: num(rec.contractValue), dueDate: rec.startDate, paidAmount: "", paidDate: "", method: "", notes: "" });
      if (after) await after(rec);
      setTimeout(() => (location.hash = "#/client/" + rec.id), 0);
    }
    toast("Saved");
  }, isNew ? {} : { danger: "Delete client", onDelete: () => deleteClient(c.id) });
}
function buildMilestones(c) { return buildMilestonesFor(c, S, (p) => uid(p)); }
async function deleteClient(id) {
  for (const t of ["milestones", "calls", "actions", "payments", "performance", "meta", "budgets"]) for (const r of byClient(DB, t, id)) await remove(t, r.id);
  for (const r of analyserLogs(DB, id)) await remove("call_analyser_logs", r.id);
  await remove("clients", id);
  location.hash = "#/clients";
}

// ====================== Client page (micro) ======================
const CLIENT_TABS = [["overview", "Overview"], ["practice", "Sales Practice"], ["milestones", "Milestones"], ["calls", "Review calls"], ["attendance", "Attendance"], ["results", "Results"], ["meta", "Meta ads"], ["budget", "Meta budget"], ["payments", "Payments"], ["reminders", "Reminders"]];
function pageClient(id) {
  const c = clientById(id);
  if (!c) return `<div class="error">Client not found.</div><p><a href="#/clients">← All clients</a></p>`;
  if (isInternal(c)) return `<p><a class="small" href="#/clients">← All clients</a></p>${pageHTS()}`;
  const tab = UI.clientTab;
  const body = { overview: clientOverview, practice: clientPracticeTab, milestones: clientMilestonesTab, calls: clientCalls, attendance: clientAttendance, results: clientResults, meta: clientMeta, budget: clientBudget, payments: clientPayments, reminders: clientReminders }[tab] || clientOverview;
  const others = DB.clients.filter((x) => x.id !== c.id).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return `<div class="row" style="justify-content:space-between;align-items:center;margin:0 0 8px"><a class="small" href="#/clients">← All clients</a>
    <input type="search" id="jumpClient" list="jumpClientList" placeholder="Search another client…" autocomplete="off" style="width:280px;max-width:100%" oninput="jumpToClient(this.value)" onkeydown="if(event.key==='Enter')jumpToClient(this.value,true)">
    <datalist id="jumpClientList">${others.map((x) => `<option value="${h(x.name)}">${h([x.business, x.plan].filter(Boolean).join(" · "))}</option>`).join("")}</datalist></div>
  <div class="head"><div><h1>${h(c.name)}</h1><p class="sub">${h(c.business || "")} <span class="badge navy">${h(c.plan || "")}</span> ${lcBadge(c)} · Lead now ${leadChips(c)} · ${fmtDate(c.startDate)} → ${fmtDate(c.endDate)}</p></div>
    <div class="row">${c.phone ? waBtn(c.phone, `Hi ${String(c.name).split(" ")[0]}, `, "WhatsApp") : ""}<button onclick="logFollowUp('${h(c.id)}')">${ic("log")}Log follow-up</button><a class="btn" href="#/mirror/${h(c.id)}">${ic("mirror")}Mirror report</a><button onclick="renewClient('${h(c.id)}')">${ic("refresh")}Renew / upgrade</button><button onclick="editClient('${h(c.id)}')">${ic("edit")}Edit</button>${leftProgram(c) ? `<button onclick="archiveClient('${h(c.id)}',false)">Restore to active</button>` : `<button onclick="archiveClient('${h(c.id)}',true)">Archive</button>`}</div></div>
  <div class="tabs">${CLIENT_TABS.map(([k, l]) => `<button class="${tab === k ? "active" : ""}" onclick="UI.clientTab='${k}';rerender()">${l}</button>`).join("")}</div>
  ${body(c)}`;
}
// Archive: the client stays with all their data (status "inactive", shown as Archived); Restore makes them active again.
async function archiveClient(id, on) {
  const c = clientById(id); if (!c) return;
  if (!confirm(on ? `Archive ${c.name}? They move to Clients → Archived. Nothing is deleted, and you can restore them any time.` : `Restore ${c.name} to active?`)) return;
  const note = TODAY + " · " + (on ? "Archived" : "Restored to active");
  await save("clients", Object.assign({}, c, { status: on ? "inactive" : "active", notes: [c.notes, note].filter(Boolean).join("\n") }));
  toast(on ? "Archived" : "Restored"); rerender();
}
// Search box on a client's page: picking a name (or Enter on a partial match) opens that client on the same tab.
function jumpToClient(q, loose) {
  const t = String(q || "").trim().toLowerCase(); if (!t) return;
  const exact = DB.clients.find((x) => String(x.name).toLowerCase() === t);
  const hit = exact || (loose ? DB.clients.find((x) => [x.name, x.business, x.aliases, x.email].join(" ").toLowerCase().includes(t)) : null);
  if (hit) location.hash = "#/client/" + hit.id;
}
function clientOverview(c) {
  const ms = clientMilestones(DB, c.id); const m = currentMilestone(ms); const st = stuckInfo(DB, c, TODAY, S);
  const pays = byClient(DB, "payments", c.id); const b = budgetInfo(DB, c.id, TODAY);
  const calls = byClient(DB, "calls", c.id).sort((a, b2) => (normDate(a.date) < normDate(b2.date) ? 1 : -1));
  const acts = byClient(DB, "actions", c.id).filter((a) => !truthy(a.done));
  const d = delayBreakdown(DB, [c], TODAY);
  const sinceStage = m ? (ms.indexOf(m) > 0 ? ms[ms.indexOf(m) - 1].doneDate : c.startDate) : null;
  const perf = effectivePerformance(DB, c.id);
  const att = attentionItems().filter((a) => a.c.id === c.id);
  const li = launchInfo(DB, c, TODAY, S);
  const cmd = commandItems(DB, TODAY, S, { includeEnded: true }).filter((it) => it.clientId === c.id);
  return `${li.stalled ? `<div class="notice warn"><b>Stalled past Day ${li.limit}.</b> Day ${li.days} since start, still pre-launch at <b>${h(li.current ? li.current.stage : "")}</b> (${h(li.bottleneck.label)}).</div>` : ""}${att.length ? `<div class="card" style="margin-bottom:16px;border-color:#f5c2bc"><h3>Needs attention</h3><ul class="alerts">${att.map((a) => `<li><span class="badge ${a.sev === 3 ? "red" : a.sev === 2 ? "amber" : ""}">${a.sev === 3 ? "urgent" : a.sev === 2 ? "soon" : "check"}</span><span>${a.text}</span></li>`).join("")}</ul></div>` : ""}${cmd.length ? `<div class="card" style="margin-bottom:16px"><h3>Remind / follow up</h3>${cmd.map((it) => `<div class="row" style="justify-content:space-between;margin:8px 0"><span class="small">${h(String(it.detail || "").replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmtDate(d)))}</span>${reminderButtons(it)}</div>`).join("")}<div class="row" style="margin-top:8px"><button class="sm" onclick="logFollowUp('${h(c.id)}')">Log follow-up</button></div></div>` : ""}
  <div class="tiles">
    ${tile("Current stage", m ? h(m.stage) : "All done", m ? `${sinceStage ? daysBetween(normDate(sinceStage), TODAY) + " days at this stage · " : ""}${m.dueDate ? "due " + fmtDate(m.dueDate) : "ongoing"}` : "", st ? "alert" : "", "UI.clientTab='milestones';rerender()")}
    ${tile("Plan ends", c.endDate ? fmtDate(c.endDate) : "–", c.endDate ? (daysBetween(TODAY, c.endDate) >= 0 ? daysBetween(TODAY, c.endDate) + " days left" : "ended") : "")}
    ${tile("Paid / contract", fmtMoney(sum(pays, "paidAmount"), true) + " / " + fmtMoney(contractOf(c), true), sum(pays, (p) => paymentOutstanding(p)) ? fmtMoney(sum(pays, (p) => paymentOutstanding(p))) + " outstanding" : "nothing outstanding", "", "UI.clientTab='payments';rerender()")}
    ${tile("Meta budget left", b ? fmtMoney(b.remaining, true) : "–", b ? (b.daysLeft === null ? "no recent spend" : "~" + Math.floor(b.daysLeft) + " days at current spend") : "no top-ups logged", b && b.daysLeft !== null && b.daysLeft <= S.budgetDaysWarn ? "alert" : "", "UI.clientTab='budget';rerender()")}
    ${tile("Last review call", calls[0] ? fmtDate(calls[0].date) : "none", calls[0] ? callBadge(calls[0].status) : "", "", "UI.clientTab='calls';rerender()")}
    ${tile("Open action items", acts.length, "", "", "UI.clientTab='calls';rerender()")}
    ${tile("Delays", `${d.us.days}d us · ${d.client.days}d client`, `${d.us.count + d.client.count} late steps`, d.us.days ? "warnt" : "")}
  </div>
  ${clientPracticeCard(c, true)}
  <div class="section"><h2>Results</h2></div>${periodControls()}
  ${metricTiles(perf, PERF_METRICS, ["adSpend", "leads", "cpl", "sales", "revenue", "cash", "roas"])}
  <h3 style="margin:20px 0 8px">Meta ads</h3>${metricTiles(byClient(DB, "meta", c.id), META_METRICS, ["spend", "leads", "cpl", "ctr", "cpm", "roas"])}
  ${c.notes ? `<div class="section"><h2>Notes</h2></div><div class="pre">${h(c.notes)}</div>` : ""}`;
}
function fmtHours(v) { return (Math.round(num(v) * 10) / 10).toFixed(1); }
function fmtScore(v) { return v === null || v === undefined || !isFinite(v) ? "–" : (Math.round(v * 10) / 10).toFixed(1); }
function fmtDelta(v) { if (v === null || v === undefined || !isFinite(v)) return "–"; const n = Math.round(v * 10) / 10; return (n > 0 ? "+" : "") + n.toFixed(1) + " pts"; }
function fmtPct(v) { return v === null || v === undefined || !isFinite(v) ? "–" : Math.round(v * 100) + "%"; }
function accessBadge(st) { return `<span class="badge ${st && st.allowed ? "green" : "red"}">${st && st.allowed ? "Active" : "Auto-Revoked"}</span>`; }
function analyserLoginHint(c) {
  return c.email
    ? `Client login for <a href="${CALL_ANALYSER_URL}" target="_blank" rel="noopener">Call Analyser</a>: their own email <b>${h(c.email)}</b> plus this unique code. Not the team password, and not a Grok account.`
    : `Add this client's email before sharing Call Analyser access. Login is their email plus this unique code.`;
}
async function copyAnalyserCode(id) {
  const c = clientById(id); if (!c || !c.analyser_code) return toast("No access code yet", true);
  try { await navigator.clipboard.writeText(c.analyser_code); toast("Copied " + c.analyser_code); }
  catch (e) { toast(c.analyser_code); }
}
async function regenAnalyserCode(id) {
  const c = clientById(id); if (!c) return;
  if (!confirm("Regenerate this client's Call Analyser code? The old code stops working immediately.")) return;
  const rec = Object.assign({}, c, { analyser_code: newAnalyserCode(usedAnalyserCodes(DB.clients)), analyser_access: c.analyser_access || "auto" });
  await save("clients", rec); toast("New access code: " + rec.analyser_code); rerender();
}
async function setAnalyserAccess(id, mode) {
  const c = clientById(id); if (!c) return;
  await save("clients", Object.assign({}, c, { analyser_access: mode }));
  toast(mode === "revoked" ? "Call Analyser access revoked" : "Call Analyser access set to automatic"); rerender();
}
function practiceLogTable(logs, showClient) {
  const rows = (logs || []).slice().sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))).slice(0, 20);
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>When</th>${showClient ? "<th>Client</th>" : ""}<th>Activity</th><th>Call</th><th class="n">Minutes</th><th class="n">C3 score</th><th class="n">Feedback applied</th><th>Blind spots</th></tr></thead><tbody>${rows.map((r) => `<tr>${showClient ? "" : ""}<td>${h(String(r.created_at || "").replace("T", " ").slice(0, 16))}</td>${showClient ? `<td><a href="#/client/${h(r.client_id || r.clientId)}" onclick="UI.clientTab='practice'"><b>${h(r.client_name || clientName(r.client_id || r.clientId))}</b></a></td>` : ""}<td>${h(String(r.activity_type || "").replace(/_/g, " "))}</td><td>${h(r.call_type || "–")}</td><td class="n">${r.duration_minutes === "" || r.duration_minutes === undefined ? "–" : h(r.duration_minutes)}</td><td class="n">${r.score === "" || r.score === undefined ? "–" : h(r.score)}</td><td class="n">${num(r.feedback_total) ? `${num(r.feedback_applied)} / ${num(r.feedback_total)}` : "–"}</td><td class="small">${h(r.blind_spots || "–")}</td></tr>`).join("") || `<tr><td colspan="${showClient ? 8 : 7}" class="empty">No Call Analyser sessions logged yet.</td></tr>`}</tbody></table></div>`;
}
function clientPracticeCard(c, compact) {
  const st = clientPracticeStats(DB, c, TODAY, S);
  const pts = st.scored.map((r) => ({ label: String(r.created_at || "").slice(0, 10), short: String(r.created_at || "").slice(5, 10), value: num(r.score) }));
  return `<div class="card practice-card" id="practice-${h(c.id)}">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div><h3 style="margin:0">Sales Practice & Call Analyser</h3><p class="muted small" style="margin:6px 0 0">${analyserLoginHint(c)}</p></div>
      ${accessBadge(st.access)}
    </div>
    <div class="practice-code">
      <div><div class="k">Unique access code</div><div class="code">${h(c.analyser_code || "—")}</div></div>
      <div class="row">
        <button class="sm" onclick="copyAnalyserCode('${h(c.id)}')">Copy</button>
        <button class="sm" onclick="regenAnalyserCode('${h(c.id)}')">Regenerate</button>
        ${String(c.analyser_access || "auto") === "revoked" ? `<button class="sm" onclick="setAnalyserAccess('${h(c.id)}','auto')">Restore auto access</button>` : `<button class="sm" onclick="setAnalyserAccess('${h(c.id)}','revoked')">Revoke now</button>`}
        <a class="btn sm" href="${CALL_ANALYSER_URL}" target="_blank" rel="noopener">Open Call Analyser</a>
      </div>
    </div>
    <p class="muted small">${st.access.allowed ? "Access is live while this client stays Active / Onboarding / In Progress." : String(c.analyser_access || "auto") === "revoked" ? h(st.access.reason) + ". Use Restore auto access to turn it back on." : h(st.access.reason) + ". Access flips back on automatically if the client is reactivated."}</p>
    <div class="tiles">${tile("Hours put in", fmtHours(st.hours))}${tile("Total reps", st.reps, st.mockCalls + " mock · " + st.audits + " audited")}${tile("Feedback applied", fmtPct(st.feedbackPct), st.feedbackTotal ? st.feedbackApplied + " of " + st.feedbackTotal : "")}${tile("Current C3 score", fmtScore(st.latestScore), "Improvement " + fmtDelta(st.improvement))}</div>
    <div style="margin-top:14px">${pts.length ? lineChart("C3 score over calls", pts, { W: compact ? 720 : 860, H: 220, sub: "Each mock call and audited call, oldest to newest" }) : '<p class="muted">No scored calls yet.</p>'}</div>
    ${compact ? `<p class="small" style="margin-top:10px"><a href="javascript:UI.clientTab='practice';rerender()">Open full practice log →</a></p>` : `<div class="section"><h2>Recent call / mock logs</h2></div>${practiceLogTable(st.logs, false)}`}
  </div>`;
}
function clientPracticeTab(c) { return clientPracticeCard(c, false); }
function groupPracticeBlock() {
  const g = groupPracticeStats(DB, TODAY, S);
  const trend = g.trend.map((p) => ({ label: p.date, short: p.date.slice(5), value: p.score }));
  return `<div class="section"><h2>Call Analyser / Client Practice</h2><span class="muted small">Hours, reps, C3 scores and applied feedback from every client's unique login. Access revokes itself when a client is paused, cancelled or churned.</span></div>
  <div class="tiles cc-tiles">${tile("Total hours practiced", fmtHours(g.hours))}${tile("Total reps", g.reps, "Mock calls + audited calls")}${tile("Group average C3 score", fmtScore(g.avgScore))}${tile("Average score improvement", fmtDelta(g.avgImprovement))}${tile("Overall feedback applied", fmtPct(g.feedbackPct))}${tile("Access live / revoked", g.activeAccess + " / " + g.revokedAccess)}</div>
  <div style="margin-top:16px">${trend.length ? lineChart("Group improvement · average C3 score", trend, { W: 920, H: 250, cls: "hts-practice", sub: "Average certainty score across the group, by day" }) : '<div class="notice">No Call Analyser scores yet. Load sample data, or wait for clients to practise.</div>'}</div>
  <div class="section"><h2>Client practice leaderboard</h2></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th class="n">Hours put in</th><th class="n">Reps</th><th class="n">Latest score</th><th class="n">Improvement</th><th class="n">Feedback applied</th><th>Access</th></tr></thead><tbody>${g.clients.map((r) => `<tr class="click" onclick="UI.clientTab='practice';location.hash='#/client/${h(r.client.id)}'"><td><b>${h(r.client.name)}</b><div class="muted small">${h(r.client.email || "")}${r.client.analyser_code ? " · " + h(r.client.analyser_code) : ""}</div></td><td class="n">${fmtHours(r.hours)}</td><td class="n">${r.reps}</td><td class="n">${fmtScore(r.latestScore)}</td><td class="n">${fmtDelta(r.improvement)}</td><td class="n">${fmtPct(r.feedbackPct)}</td><td>${accessBadge(r.access)}</td></tr>`).join("") || '<tr><td colspan="7" class="empty">No clients yet.</td></tr>'}</tbody></table></div>
  <div class="section"><h2>Latest practice logs</h2></div>${practiceLogTable(DB.call_analyser_logs, true)}`;
}

function clientMilestonesTab(c) {
  const ms = clientMilestones(DB, c.id); const m = currentMilestone(ms);
  const d = delayBreakdown(DB, [c], TODAY);
  return `<div class="section"><h2>Delivery milestones</h2><span class="muted small">Delays: ${d.us.days} days by us, ${d.client.days} days by the client</span><button class="sm" onclick="addMilestone('${h(c.id)}')">+ Add step</button></div>
  <div class="card"><ul class="timeline">${ms.map((x, i) => {
    const s = milestoneStatus(x, TODAY, m);
    const dotCls = { done: "done", late: "late", active: "active", overdue: "overdue", upcoming: "" }[s.key];
    const badge = { done: "green", late: "amber", active: "gold", overdue: "red", upcoming: "" }[s.key];
    const who = x.delayBy || (s.key === "overdue" ? x.owner : "");
    return `<li><div class="dot ${dotCls}">${x.doneDate ? "✓" : i + 1}</div><div><b>${h(x.stage)}</b> <span class="badge ${badge}">${h(s.text)}</span>${who && (s.key === "late" || s.key === "overdue") ? ` <span class="small muted">delay by ${who === "client" ? "client" : "us"}</span>` : ""}
      <div class="small muted">${x.owner === "client" ? "Client's step" : "Our step"}${x.assignee ? " · " + h(x.assignee) : ""}${x.dueDate ? " · due " + fmtDate(x.dueDate) : " · ongoing"}${x.doneDate ? " · done " + fmtDate(x.doneDate) + (x.doneAt && String(x.doneAt).length > 10 ? " at " + h(String(x.doneAt).slice(11, 16)) : "") : ""}</div>${x.delayReason ? `<div class="small">Reason: ${h(x.delayReason)}</div>` : ""}${x.notes ? `<div class="small muted">${h(x.notes)}</div>` : ""}</div>
      <div class="row"><label class="chk" title="Tick when done: today's date and time are recorded"><input type="checkbox" ${x.doneDate ? "checked" : ""} onchange="tickMilestone('${h(x.id)}',this.checked)"> Done</label><button class="sm" onclick="editMilestone('${h(x.id)}')">Edit</button></div></li>`;
  }).join("") || '<li><span></span><span class="muted">No steps yet.</span></li>'}</ul></div>`;
}
function milestoneFields() {
  return [
    { k: "stage", label: "Step", req: 1, full: 1 },
    { k: "owner", label: "Whose step is it", type: "select", options: [["us", "Ours (team)"], ["client", "Client's"]] },
    { k: "assignee", label: "Person responsible", help: "A team member's name (gets the stuck reminder) or 'Client'" },
    { k: "dueDate", label: "Due date", type: "date" },
    { k: "doneDate", label: "Done on", type: "date" },
    { k: "delayBy", label: "If late, who caused the delay", type: "select", options: [["", "(not late / not set)"], ["us", "Us"], ["client", "Client"]] },
    { k: "delayReason", label: "Reason for delay" },
    { k: "notes", label: "Notes", type: "textarea", rows: 2 },
  ];
}
function editMilestone(id) {
  const x = DB.milestones.find((r) => r.id === id);
  openForm("Edit step", milestoneFields().concat([{ k: "shift", label: "Move the due dates of later steps by the same number of days if I change this due date", type: "checkbox", full: 1 }]), x, async (v) => {
    const shift = v.shift; delete v.shift;
    const diff = x.dueDate && v.dueDate ? daysBetween(normDate(x.dueDate), v.dueDate) : 0;
    const recs = [Object.assign({}, x, v)];
    if (shift && diff) clientMilestones(DB, x.clientId).filter((o) => num(o.order) > num(x.order) && !o.doneDate && o.dueDate).forEach((o) => recs.push(Object.assign({}, o, { dueDate: addDays(normDate(o.dueDate), diff) })));
    await saveRecs("milestones", recs); toast("Saved");
  }, { danger: "Delete step", onDelete: () => remove("milestones", id) });
}
function addMilestone(cid) {
  const ms = clientMilestones(DB, cid);
  openForm("Add step", milestoneFields(), { owner: "us", dueDate: TODAY }, async (v) => {
    await save("milestones", Object.assign({ id: uid("m"), clientId: cid, order: ms.length ? num(ms[ms.length - 1].order) + 1 : 1 }, v));
  });
}
function nowStamp() { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace("T", " "); }
async function tickMilestone(id, on) {
  const x = DB.milestones.find((r) => r.id === id); if (!x) return;
  const rec = on ? tickedMilestone(x, TODAY, nowStamp()) : Object.assign({}, x, { doneDate: "", doneAt: "", delayBy: "" });
  await save("milestones", rec);
  toast(on ? `${x.stage}: done ${fmtDate(TODAY)} at ${nowStamp().slice(11)}` + (rec.delayBy ? ` (${daysBetween(normDate(x.dueDate), TODAY)} days late, delay by ${rec.delayBy === "client" ? "client" : "us"}: change it under Edit)` : "") : `${x.stage}: not done`);
  rerender();
}
function completeMilestone(id) {
  const x = DB.milestones.find((r) => r.id === id);
  const late = x.dueDate ? daysBetween(normDate(x.dueDate), TODAY) : 0;
  openForm("Mark done: " + x.stage, [
    { k: "doneDate", label: "Done on", type: "date", req: 1 },
    { k: "delayBy", label: "Who caused the delay", type: "select", options: [["", "(not late)"], ["us", "Us"], ["client", "Client"]], help: late > 0 ? `This step is ${late} days past its due date.` : "" },
    { k: "delayReason", label: "Reason for delay" },
    { k: "shift", label: "Re-plan the later steps from today (push their due dates by the delay)", type: "checkbox", full: 1, def: late > 0 },
  ], { doneDate: TODAY, delayBy: late > 0 ? x.owner : "", delayReason: x.delayReason }, async (v) => {
    const delay = x.dueDate ? daysBetween(normDate(x.dueDate), v.doneDate) : 0;
    if (delay > 0 && !v.delayBy) throw new Error("This step is late: please choose who caused the delay.");
    const recs = [Object.assign({}, x, { doneDate: v.doneDate, delayBy: delay > 0 ? v.delayBy : "", delayReason: v.delayReason })];
    if (v.shift && delay > 0) clientMilestones(DB, x.clientId).filter((o) => num(o.order) > num(x.order) && !o.doneDate && o.dueDate).forEach((o) => recs.push(Object.assign({}, o, { dueDate: addDays(normDate(o.dueDate), delay) })));
    await saveRecs("milestones", recs); toast("Step done");
  }, { saveLabel: "Mark done" });
}

function topicPills(text) {
  const bits = String(text || "").split(/[.;\n]/).map((s) => s.trim()).filter((s) => s.length > 2 && s.length < 42).slice(0, 3);
  return bits.length ? `<div class="topic-pills">${bits.map((b) => `<span>${h(b)}</span>`).join("")}</div>` : "";
}
function discussedCell(x) {
  const text = [x.discussed, x.notes].filter(Boolean).join(" · ");
  if (!text) return '<span class="muted">No notes yet</span>';
  return `<div class="notes-preview">${h(x.discussed || x.notes)}</div>${topicPills(x.discussed)}<button class="sm" style="margin-top:6px" onclick="openCallDrawer('${h(x.id)}')">Read full notes</button>`;
}
function openCallDrawer(id) {
  const x = DB.calls.find((c) => c.id === id); if (!x) return;
  const acts = DB.actions.filter((a) => a.callId === x.id);
  const bg = document.getElementById("drawer");
  bg.hidden = false;
  bg.innerHTML = `<div class="drawer"><button class="sm close" onclick="closeDrawer()">Close</button>
    <p class="muted small">${fmtDate(x.date)} · ${h(clientName(x.clientId))}</p>
    <h2>What was discussed</h2>
    ${callBadge(x.status)}
    <p class="small muted" style="margin-top:10px">Attendees: ${h(x.attendees || "–")}</p>
    <div class="pre" style="margin-top:12px">${h(x.discussed || "No discussion notes.")}</div>
    ${x.notes ? `<h3>Other notes</h3><div class="pre">${h(x.notes)}</div>` : ""}
    <h3>Action items</h3>
    ${acts.length ? acts.map((a) => `<div class="chk"><input type="checkbox" ${truthy(a.done) ? "checked" : ""} onchange="toggleAction('${h(a.id)}',this.checked)"><span>${h(a.text)} <span class="muted">· ${h(userLabel(S.users, a.assignedToId || a.owner))}</span></span></div>`).join("") : '<p class="muted">No action items on this call.</p>'}
    <div class="row" style="margin-top:18px"><button class="primary" onclick="closeDrawer();editCall('${h(x.clientId)}','${h(x.id)}')">Edit call</button></div></div>`;
  bg.onclick = (e) => { if (e.target === bg) closeDrawer(); };
}
function closeDrawer() { const bg = document.getElementById("drawer"); if (bg) { bg.hidden = true; bg.innerHTML = ""; } }
function callRows(calls, showClient) {
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th>${showClient ? "<th>Client</th>" : ""}<th>Status</th><th>Attendees</th><th>What was discussed</th><th>Action items</th><th></th></tr></thead><tbody>${calls.length ? calls.map((x) => {
    const acts = DB.actions.filter((a) => a.callId === x.id);
    return `<tr><td style="white-space:nowrap">${fmtDate(x.date)}</td>${showClient ? `<td><a href="#/client/${h(x.clientId)}" onclick="UI.clientTab='calls'"><b>${h(clientName(x.clientId))}</b></a></td>` : ""}<td>${callBadge(x.status)}</td><td class="small">${h(x.attendees)}</td><td>${discussedCell(x)}</td>
    <td class="small">${acts.map((a) => `<div class="chk"><input type="checkbox" ${truthy(a.done) ? "checked" : ""} onchange="toggleAction('${h(a.id)}',this.checked)"><span class="${truthy(a.done) ? "done-text" : ""}">${h(a.text)}${a.owner ? ` <span class="muted">· ${h(a.owner)}</span>` : ""}${a.dueDate ? ` <span class="${!truthy(a.done) && normDate(a.dueDate) < TODAY ? "down" : "muted"}">· ${fmtDate(a.dueDate)}</span>` : ""}</span></div>`).join("")}</td>
    <td><button class="sm" onclick="editCall('${h(x.clientId)}','${h(x.id)}')">Edit</button></td></tr>`;
  }).join("") : `<tr><td colspan="${showClient ? 7 : 6}" class="empty">No review calls logged yet.</td></tr>`}</tbody></table></div>`;
}
function clientCalls(c) {
  const calls = byClient(DB, "calls", c.id).sort((a, b) => (normDate(a.date) < normDate(b.date) ? 1 : -1));
  const cnt = (s) => calls.filter((x) => x.status === s).length;
  const open = byClient(DB, "actions", c.id).filter((a) => !truthy(a.done));
  return `<div class="tiles">${tile("Calls held", cnt("held"))}${tile("Missed: our side", cnt("missed_us"), "", cnt("missed_us") ? "alert" : "")}${tile("Client no-show", cnt("noshow_client"), "", cnt("noshow_client") ? "warnt" : "")}${tile("Open action items", open.length)}</div>
  <div class="section"><h2>Weekly review calls</h2><button class="primary sm" onclick="editCall('${h(c.id)}')">+ Log review call</button></div>${callRows(calls, false)}`;
}
async function toggleAction(id, done) {
  const a = DB.actions.find((x) => x.id === id); if (!a) return;
  const rec = done ? completeAction(hydrateAction(a, TODAY, S.users), actingUser().id, stampNow(), TODAY) : reopenAction(a, TODAY);
  await save("actions", rec); rerender();
}
function editCall(cid, id) {
  const x = id ? DB.calls.find((r) => r.id === id) : null;
  const date = x ? normDate(x.date) : TODAY;
  const wk = weekStart(addDays(date, -7));
  const perf = DB.performance.find((p) => p.id === "perf_" + cid + "_" + wk) || {};
  const acts = x ? DB.actions.filter((a) => a.callId === x.id) : [];
  const fields = [
    { k: "clientId", label: "Client", type: "select", options: clientOptions(), req: 1 },
    { k: "date", label: "Call date", type: "date", req: 1 },
    { k: "status", label: "What happened", type: "select", options: Object.keys(CALL_STATUS).map((k) => [k, CALL_STATUS[k][0]]), help: "Missed: our side = we cancelled or didn't show. Client no-show = client didn't turn up." },
    { k: "attendees", label: "Attendees" },
    { k: "discussed", label: "What was discussed", type: "textarea", rows: 4 },
    { k: "heading1", type: "heading", label: "Numbers reviewed on the call", help: "Saved as the client's results for the week starting " + fmtDate(wk) + " (the week before the call). Leave blank if not discussed." },
    { k: "adSpend", label: "Ad spend (" + cur() + ")", type: "number", help: "Blank = use Meta data" }, { k: "leads", label: "Leads", type: "number" },
    { k: "sales", label: "Sales (count)", type: "number" }, { k: "revenue", label: "Revenue (" + cur() + ")", type: "number" },
    { k: "cash", label: "Cash collected (" + cur() + ")", type: "number" },
    { k: "actionsText", label: "Action items", type: "textarea", rows: 4, ph: "One per line:  task | owner | due date (yyyy-mm-dd)\nSend new ad scripts | Suraj | 2026-12-12", help: "One per line. Owner and due date are optional." },
    { k: "notes", label: "Other notes", type: "textarea", rows: 2 },
  ];
  const vals = Object.assign({ clientId: cid, status: "held" }, x || {}, { adSpend: perf.adSpend, leads: perf.leads, sales: perf.sales, revenue: perf.revenue, cash: perf.cash, actionsText: acts.map((a) => [a.text, a.owner, normDate(a.dueDate)].filter(Boolean).join(" | ")).join("\n") });
  vals.date = date;
  openForm(x ? "Edit review call" : "Log review call", fields, vals, async (v) => {
    const call = Object.assign({}, x || { id: uid("call") }, { clientId: v.clientId, date: v.date, status: v.status, attendees: v.attendees, discussed: v.discussed, notes: v.notes });
    await save("calls", call);
    const w = weekStart(addDays(v.date, -7));
    if (["adSpend", "leads", "sales", "revenue", "cash"].some((k) => v[k] !== "")) {
      const pid = "perf_" + v.clientId + "_" + w; const old = DB.performance.find((p) => p.id === pid) || {};
      await save("performance", Object.assign({}, old, { id: pid, clientId: v.clientId, weekStart: w, adSpend: v.adSpend, leads: v.leads, sales: v.sales, revenue: v.revenue, cash: v.cash, source: "review call" }));
    }
    const lines = v.actionsText.split("\n").map((l) => l.trim()).filter(Boolean);
    const keep = [];
    const recs = lines.map((l, i) => { const [text, owner, due] = l.split("|").map((s) => (s || "").trim()); const old = acts[i]; const u = findUser(S.users, owner); const rec = Object.assign({}, old || { id: uid("a"), done: false }, { clientId: v.clientId, callId: call.id, text, owner: owner || "", dueDate: isDate(due) ? due : "", assignedToId: (old && old.assignedToId) || (u ? u.id : ""), assignedById: (old && old.assignedById) || actingUser().id, assignedAt: (old && old.assignedAt) || stampNow(), kind: "action" }); keep.push(rec.id); return rec; });
    for (const a of acts) if (!keep.includes(a.id)) await remove("actions", a.id);
    if (recs.length) await saveRecs("actions", recs);
    toast("Review call saved");
  }, x ? { danger: "Delete call", onDelete: async () => { for (const a of acts) await remove("actions", a.id); await remove("calls", x.id); } } : {});
}

function clientResults(c) {
  const rows = effectivePerformance(DB, c.id), weeks = rows.filter((r) => !r.deal), deals = dealRows(c.id);
  return `${periodControls()}${metricTiles(rows, PERF_METRICS)}
  <div class="section"><h2>Deals closed</h2><button class="primary sm" onclick="editDeal('${h(c.id)}')">+ Add deal</button></div>
  ${deals.length ? dealSummary(deals) : ""}${dealTable(deals, false)}
  <div class="section"><h2>Weekly numbers</h2><button class="sm" onclick="editPerf('${h(c.id)}')">+ Add week</button></div>
  <p class="muted small" style="margin-top:-6px">Revenue, sales and cash collected are the client's own business results. They're also filled in from review calls. Ad spend comes from Meta when left blank. In a week with deals logged above, the deals are that week's sales.</p>
  ${trendBlock(rows, PERF_METRICS, UI.perfMetric, "UI.perfMetric")}
  <div class="section"><h2>All weeks</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Week of</th><th class="n">Ad spend</th><th class="n">Leads</th><th class="n">Sales</th><th class="n">Revenue</th><th class="n">Cash</th><th>Source</th><th></th></tr></thead><tbody>${weeks.sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => { const raw = DB.performance.find((p) => p.id === r.id) || r; return `<tr><td>${fmtDate(r.date)}</td><td class="n">${fmtMoney(num(r.adSpend))}</td><td class="n">${fmtVal(num(r.leads))}</td>${r.salesFromDeals ? `<td class="n muted" colspan="3" title="Counted from the deals above">from deals${num(raw.sales) || num(raw.revenue) ? ` <span class="small">(call said ${fmtVal(num(raw.sales))} · ${fmtMoney(num(raw.revenue), true)})</span>` : ""}</td>` : `<td class="n">${fmtVal(num(r.sales))}</td><td class="n">${fmtMoney(num(r.revenue))}</td><td class="n">${fmtMoney(num(r.cash))}</td>`}<td class="small muted">${h(r.source || "")}</td><td><button class="sm" onclick="editPerf('${h(c.id)}','${h(r.id)}')">Edit</button></td></tr>`; }).join("") || '<tr><td colspan="8" class="empty">No weekly numbers yet.</td></tr>'}</tbody></table></div>`;
}
function editPerf(cid, id) {
  const x = id ? DB.performance.find((r) => r.id === id) : null;
  openForm(x ? "Edit week" : "Add weekly numbers", [
    { k: "weekStart", label: "Any date in the week", type: "date", req: 1, help: "Weeks run Monday to Sunday" },
    { k: "adSpend", label: "Ad spend (" + cur() + ")", type: "number", help: "Blank = use Meta data" }, { k: "leads", label: "Leads", type: "number" },
    { k: "sales", label: "Sales (count)", type: "number" }, { k: "revenue", label: "Revenue (" + cur() + ")", type: "number" },
    { k: "cash", label: "Cash collected (" + cur() + ")", type: "number" }, { k: "notes", label: "Notes", type: "textarea", rows: 2 },
  ], x || { weekStart: weekStart(addDays(TODAY, -7)) }, async (v) => {
    const w = weekStart(v.weekStart);
    const nid = "perf_" + cid + "_" + w;
    if (x && x.id !== nid) await remove("performance", x.id);
    await save("performance", Object.assign({}, x || {}, v, { id: nid, clientId: cid, weekStart: w, source: (x && x.source) || "manual" }));
  }, x ? { danger: "Delete week", onDelete: () => remove("performance", x.id) } : {});
}

function clientMeta(c) {
  const rows = byClient(DB, "meta", c.id);
  const last = rows.map((r) => normDate(r.date)).sort().pop();
  return `<div class="notice">${c.adAccountId ? `Ad account <b>${h(c.adAccountId)}</b>. ${isSheet() ? (META_TOKEN ? "Synced from Meta every morning." : "Add a META_TOKEN in the Apps Script to sync it every morning.") : "Connect the Google Sheet to sync it automatically."}` : `No Meta ad account linked yet. <a href="#/meta-connect">Link it in Meta integration</a>.`} ${last ? "Latest data: " + fmtDate(last) + "." : ""} You can also add numbers by hand or import an Ads Manager CSV.</div>
  ${periodControls(`<span class="spacer"></span><button class="sm" onclick="editMeta('${h(c.id)}')">+ Add day</button><button class="sm" onclick="importMetaCsv('${h(c.id)}')">Import CSV</button>${isSheet() && META_TOKEN ? `<button class="sm" onclick="syncMetaNow()">Sync now</button>` : ""}`)}
  ${metricTiles(rows, META_METRICS)}
  ${trendBlock(rows, META_METRICS, UI.metaMetric, "UI.metaMetric")}`;
}
function editMeta(cid) {
  openForm("Add Meta numbers", [
    { k: "clientId", label: "Client", type: "select", options: clientOptions(), req: 1 },
    { k: "date", label: "Date", type: "date", req: 1, help: "One row per day. Entering a whole week on one date also works." },
    { k: "spend", label: "Amount spent (" + cur() + ")", type: "number", req: 1 }, { k: "impressions", label: "Impressions", type: "number" },
    { k: "reach", label: "Reach", type: "number" }, { k: "clicks", label: "Link clicks", type: "number" },
    { k: "leads", label: "Leads", type: "number" }, { k: "purchases", label: "Purchases", type: "number" },
    { k: "purchaseValue", label: "Purchase value (" + cur() + ")", type: "number" },
  ], { clientId: cid, date: addDays(TODAY, -1) }, async (v) => { await save("meta", Object.assign({ id: "meta_" + v.clientId + "_" + v.date }, v)); toast("Saved"); });
}
function parseCsv(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(f); f = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; } else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function importMetaCsv(cid) {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".csv,text/csv";
  inp.onchange = async () => {
    const rows = parseCsv(await inp.files[0].text()); if (rows.length < 2) return toast("That file has no rows", true);
    const H = rows[0].map((x) => x.trim().toLowerCase());
    const col = (...res) => { for (const re of res) { const i = H.findIndex((x) => re.test(x)); if (i >= 0) return i; } return -1; };
    const ci = { date: col(/^day$/, /^date$/, /reporting starts/), spend: col(/amount spent/, /^spend/), impressions: col(/^impressions/), reach: col(/^reach/), clicks: col(/link clicks/, /^clicks/), leads: col(/^leads/, /results/), purchases: col(/^purchases$/, /^website purchases$/), purchaseValue: col(/purchases conversion value/, /purchase.*value/) };
    if (ci.date < 0 || ci.spend < 0) return toast("Couldn't find the Day and Amount spent columns. In Ads Manager, break down by Day and export as CSV.", true);
    const agg = {};
    rows.slice(1).forEach((r) => {
      let d = (r[ci.date] || "").trim(); if (!isDate(d)) { const t = new Date(d); if (isNaN(t)) return; d = new Date(t.getTime() - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
      const a = (agg[d] = agg[d] || { id: "meta_" + cid + "_" + d, clientId: cid, date: d, spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, purchases: 0, purchaseValue: 0 });
      ["spend", "impressions", "reach", "clicks", "leads", "purchases", "purchaseValue"].forEach((k) => { if (ci[k] >= 0) a[k] += num(String(r[ci[k]] || "").replace(/[^0-9.\-]/g, "")); });
    });
    const recs = Object.values(agg); if (!recs.length) return toast("No dated rows found", true);
    await saveRecs("meta", recs); toast(`Imported ${recs.length} days`); rerender();
  };
  inp.click();
}
async function syncMetaNow() { toast("Pulling the last 30 days from Meta…", false, true); try { const r = await api({ action: "syncMeta", days: 30 }); await loadAll(); rerender(); toast(r.result.error || `Synced ${r.result.rows} days${r.result.errors && r.result.errors.length ? ". Errors: " + r.result.errors.join("; ") : ""}`, !!(r.result.error || (r.result.errors || []).length)); } catch (e) { toast(e.message, true); } }

function clientBudget(c) {
  const b = budgetInfo(DB, c.id, TODAY);
  const tops = byClient(DB, "budgets", c.id).sort((a, x) => (normDate(a.date) < normDate(x.date) ? 1 : -1));
  if (b && b.source === "meta") return `<div class="tiles">${tile("Funds left in the ad account", fmtMoney(b.remaining), "read from Meta on " + fmtDate(c.metaFundsAt), b.daysLeft !== null && b.daysLeft <= S.budgetDaysWarn ? "alert" : "")}${tile("Days left", b.daysLeft === null ? "–" : "~" + Math.floor(b.daysLeft), "at last 7 days' spend")}${tile("Avg daily spend", fmtMoney(b.avgDaily), "last 7 days")}</div><p class="muted small">Read automatically from the Meta ad account (prepaid balance or spend limit) by the daily Meta sync. When it covers ${S.budgetDaysWarn} days or less, the client gets a reminder.</p>`;
  return `<p class="muted">Log each amount the client adds to (or allocates for) their Meta ad account. Remaining budget = all top-ups minus Meta spend since the first top-up. When it drops to ${S.budgetDaysWarn} days of spend or less, the client gets an automatic reminder.</p>
  <div class="tiles">${b ? tile("Remaining", fmtMoney(b.remaining), "", b.daysLeft !== null && b.daysLeft <= S.budgetDaysWarn ? "alert" : "") + tile("Days left", b.daysLeft === null ? "–" : "~" + Math.floor(b.daysLeft), "at last 7 days' spend") + tile("Avg daily spend", fmtMoney(b.avgDaily), "last 7 days") + tile("Total added", fmtMoney(b.total), "since " + fmtDate(b.from)) + tile("Spent since", fmtMoney(b.spent), b.lastData ? "Meta data up to " + fmtDate(b.lastData) : "no Meta data yet") : tile("Remaining", "–", "no top-ups logged")}</div>
  <div class="section"><h2>Top-ups</h2><button class="primary sm" onclick="editBudget('${h(c.id)}')">+ Add top-up</button></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th class="n">Amount</th><th>Note</th><th></th></tr></thead><tbody>${tops.map((t) => `<tr><td>${fmtDate(t.date)}</td><td class="n">${fmtMoney(num(t.amount))}</td><td>${h(t.note)}</td><td><button class="sm" onclick="editBudget('${h(c.id)}','${h(t.id)}')">Edit</button></td></tr>`).join("") || '<tr><td colspan="4" class="empty">No top-ups yet.</td></tr>'}</tbody></table></div>`;
}
function editBudget(cid, id) {
  const x = id ? DB.budgets.find((r) => r.id === id) : null;
  openForm(x ? "Edit top-up" : "Add Meta budget top-up", [{ k: "clientId", label: "Client", type: "select", options: clientOptions(), req: 1 }, { k: "date", label: "Date added", type: "date", req: 1 }, { k: "amount", label: "Amount (" + cur() + ")", type: "number", req: 1 }, { k: "note", label: "Note" }], x || { clientId: cid, date: TODAY },
    async (v) => { await save("budgets", Object.assign({}, x || { id: uid("b") }, v)); toast("Saved"); }, x ? { danger: "Delete", onDelete: () => remove("budgets", x.id) } : {});
}

const FEE_KINDS = ["new", "renewal", "upgrade", "instalment"];
// What the client signed up for. When the contract value was left blank, it is the total of their program fees.
function contractOf(c) { return num(c.contractValue) || sum(byClient(DB, "payments", c.id).filter((p) => FEE_KINDS.includes(p.kind)), "amount"); }
// Program of a charge: the client's plan for fee rows, otherwise what the charge is for.
function paymentProgram(p) {
  const c = clientById(p.clientId) || {};
  return FEE_KINDS.includes(p.kind) && c.plan ? c.plan : p.description || p.kind || "";
}
function fmtSlots(p) {
  const s = paymentSlots(p);
  return s.length > 1 || (s.length === 1 && s[0].date) ? s.map((x, i) => `${s.length > 1 ? "Slot " + (i + 1) + ": " : ""}${fmtMoney(x.amount)}${x.date ? " · " + fmtDate(x.date) : ""}`).join("<br>") : "";
}
function paymentRows(pays, showClient) {
  return `<div class="tbl-wrap"><table class="t"><thead><tr>${showClient ? "<th>Client</th>" : ""}<th>Program</th><th class="n">Ticket size</th><th class="n">Paid</th><th class="n">Remaining amount</th><th>Due on</th><th>Status</th><th></th></tr></thead><tbody>${pays.length ? pays.map((p) => {
    const s = paymentState(p, TODAY), left = paymentOutstanding(p), prog = paymentProgram(p), lad = paymentLadder(p, TODAY), c = clientById(p.clientId);
    const remind = left > 0 && lad && lad.key !== "later" ? reminderButtons({ copyKind: payReminderKind(lad), phone: c && c.phone, ctx: { client: c ? c.name : "", amount: left, description: p.description || p.kind, dueDate: fmtDate(p.dueDate), days: Math.max(0, lad.days) } }) : "";
    return `<tr>${showClient ? `<td><a href="#/client/${h(p.clientId)}" onclick="UI.clientTab='payments'"><b>${h(clientName(p.clientId))}</b></a></td>` : ""}<td>${h(prog)}${p.description && !String(p.description).startsWith(prog) ? `<div class="small muted">${h(p.description)}</div>` : ""}</td><td class="n">${fmtMoney(num(p.amount))}</td><td class="n">${fmtMoney(num(p.paidAmount))}${fmtSlots(p) ? `<div class="small muted">${fmtSlots(p)}</div>` : ""}</td><td class="n">${left > 0 ? `<b>${fmtMoney(left)}</b>` : fmtMoney(0)}</td><td>${left > 0 ? fmtDate(p.dueDate) : '<span class="muted">–</span>'}${lad && lad.key !== "later" ? `<div class="small muted">${lad.days > 0 ? lad.days + "d overdue" : lad.days === 0 ? "due today" : "due in " + (-lad.days) + "d"}</div>` : ""}</td>
    <td><span class="badge ${s === "Paid" ? "green" : /Overdue|overdue/.test(s) ? "red" : "amber"}">${s}</span>${lad && lad.key !== "later" ? `<div style="margin-top:4px">${ladderBadge(p)}</div>` : ""}</td><td style="white-space:nowrap">${s !== "Paid" ? `<button class="sm" onclick="markPaid('${h(p.id)}')">Add payment</button> ` : ""}<button class="sm" onclick="editPayment('${h(p.clientId)}','${h(p.id)}')">Edit</button>${remind ? `<div style="margin-top:6px">${remind}</div>` : ""}</td></tr>`;
  }).join("") : `<tr><td colspan="${showClient ? 8 : 7}" class="empty">No payments yet.</td></tr>`}</tbody></table></div>`;
}
function clientPayments(c) {
  const pays = byClient(DB, "payments", c.id).sort((a, b) => (normDate(a.dueDate) < normDate(b.dueDate) ? 1 : -1));
  return `<div class="tiles">${tile("Contract value", fmtMoney(contractOf(c)))}${tile("Total fee", fmtMoney(sum(pays, "amount")))}${tile("Received", fmtMoney(sum(pays, "paidAmount")))}${tile("Still due", fmtMoney(sum(pays, (p) => paymentOutstanding(p))), "", sum(pays, (p) => paymentOutstanding(p)) ? "warnt" : "")}</div>
  <div class="section"><h2>Payments to ${h(S.agencyName)}</h2><button class="primary sm" onclick="editPayment('${h(c.id)}')">+ Add payment</button></div>${paymentRows(pays, false)}`;
}
const SLOT_ROWS = 4;
function editPayment(cid, id) {
  const x = id ? DB.payments.find((r) => r.id === id) : null;
  const slots = x ? paymentSlots(x) : [];
  const n = Math.max(SLOT_ROWS, slots.length + 1);
  const vals = Object.assign({}, x || { clientId: cid, kind: "new", dueDate: TODAY });
  slots.forEach((sl, i) => { vals["slot" + i + "a"] = sl.amount; vals["slot" + i + "d"] = sl.date; });
  const slotFields = [];
  for (let i = 0; i < n; i++) slotFields.push({ k: "slot" + i + "a", label: "Slot " + (i + 1) + " amount (" + cur() + ")", type: "number" }, { k: "slot" + i + "d", label: "Slot " + (i + 1) + " paid on", type: "date" });
  openForm(x ? "Edit payment" : "Add payment", [
    { k: "clientId", label: "Client", type: "select", options: clientOptions(), req: 1 },
    { k: "kind", label: "Type", type: "select", options: [["new", "Program fee"], ["instalment", "Instalment"], ["renewal", "Renewal"], ["upgrade", "Upgrade"], ["whatsapp", "WhatsApp automation"], ["other", "Other"]] },
    { k: "description", label: "Description", full: 1 },
    { k: "amount", label: "Ticket size (" + cur() + ")", type: "number", req: 1, help: "The full amount for this program or charge." }, { k: "dueDate", label: "Due on", type: "date", help: "When the remaining amount is due." },
    { k: "_slots", type: "heading", label: "Payments received", help: "One slot per part payment. Paid = the total of the slots." },
    ...slotFields,
    { k: "method", label: "Method", ph: "UPI, Cashfree, bank transfer…" }, { k: "notes", label: "Notes" },
  ], vals, async (v) => {
    const old = x ? paymentSlots(x) : [], sl = [];
    for (let i = 0; i < n; i++) { if (num(v["slot" + i + "a"]) > 0) sl.push({ amount: num(v["slot" + i + "a"]), date: v["slot" + i + "d"], method: (old[i] && num(old[i].amount) === num(v["slot" + i + "a"]) && old[i].method) || v.method || "" }); delete v["slot" + i + "a"]; delete v["slot" + i + "d"]; }
    const rec = withSlots(Object.assign({}, x || { id: uid("p") }, v), sl);
    await save("payments", rec); toast("Saved");
  }, x ? { danger: "Delete payment", onDelete: () => remove("payments", x.id) } : {});
}
function markPaid(id) {
  const p = DB.payments.find((r) => r.id === id);
  openForm("Add a payment received", [{ k: "amount", label: "Amount received now (" + cur() + ")", type: "number", req: 1, help: "Added as a new slot. Already paid: " + fmtMoney(num(p.paidAmount)) + " of " + fmtMoney(num(p.amount)) + "." }, { k: "date", label: "Received on", type: "date", req: 1 }, { k: "method", label: "Method" }], { amount: paymentOutstanding(p), date: TODAY, method: "" },
    async (v) => { const rec = withSlots(p, paymentSlots(p).concat([{ amount: num(v.amount), date: v.date, method: v.method }])); if (v.method) rec.method = v.method; await save("payments", rec); toast("Payment recorded"); });
}

function clientReminders(c) {
  const pending = computeReminders(DB, TODAY, S).filter((r) => r.clientId === c.id);
  const log = byClient(DB, "reminders", c.id).sort((a, b) => (String(a.sentAt) < String(b.sentAt) ? 1 : -1));
  return `<div class="section"><h2>Due to go out today</h2></div>${reminderList(pending, false)}<div class="section"><h2>Sent</h2></div>${reminderLog(log, false)}`;
}
function renewClient(id) {
  const c = clientById(id);
  const newStart = c.endDate && normDate(c.endDate) >= TODAY ? addDays(normDate(c.endDate), 1) : TODAY;
  openForm("Renew or upgrade " + c.name, [
    { k: "plan", label: "Plan", type: "select", options: planOptions() },
    { k: "from", label: "New term starts", type: "date", req: 1 },
    { k: "endDate", label: "New plan end date", type: "date", help: "Blank = use the plan's term" },
    { k: "amount", label: "Fee for the new term (" + cur() + ")", type: "number", help: "Blank = plan price. Added as a payment due on the start date." },
  ], { plan: c.plan, from: newStart }, async (v) => {
    const plan = planOf(S, v.plan);
    const end = v.endDate || termEnd(v.from, plan.termDays);
    const amount = v.amount === "" ? num(plan.price) : num(v.amount);
    const kind = v.plan !== c.plan ? "upgrade" : "renewal";
    await save("clients", Object.assign({}, c, { plan: v.plan, endDate: end, status: "active", contractValue: contractOf(c) + amount, notes: (c.notes ? c.notes + "\n" : "") + `${TODAY}: ${kind} to ${v.plan}, ${fmtDate(v.from)} to ${fmtDate(end)}` }));
    if (amount > 0 && !canSave("payments")) return toast(`Renewed until ${fmtDate(end)}. Ask Accounts to add the ${fmtMoney(amount)} fee: your login can't add payments.`);
    if (amount > 0) await save("payments", { id: uid("p"), clientId: c.id, kind, description: `${v.plan} ${kind}`, amount, dueDate: v.from, paidAmount: "", paidDate: "", method: "", notes: "" });
    toast("Renewed until " + fmtDate(end));
  }, { saveLabel: "Renew" });
}

// ====================== Milestones (macro) ======================
function pageMilestones() {
  const live = liveClients().sort((a, b) => { const sa = stuckInfo(DB, a, TODAY, S), sb = stuckInfo(DB, b, TODAY, S); return (sb ? sb.days : -1) - (sa ? sa.days : -1); });
  const d = delayBreakdown(DB, DB.clients, TODAY);
  const stuck = live.filter((c) => stuckInfo(DB, c, TODAY, S));
  const perStage = (S.stages || []).map((s) => {
    const ms = DB.milestones.filter((m) => m.stage === s.name && m.doneDate);
    const late = ms.filter((m) => delayDays(m, TODAY) > 0);
    return { name: s.name, done: ms.length, late: late.length, avgLate: late.length ? sum(late, (m) => delayDays(m, TODAY)) / late.length : 0, us: late.filter((m) => (m.delayBy || m.owner) !== "client").length, client: late.filter((m) => (m.delayBy || m.owner) === "client").length };
  });
  const stalled = live.filter((c) => launchInfo(DB, c, TODAY, S).stalled);
  const bnF = UI.filters.msBn || "";
  const shown = bnF ? live.filter((c) => { const li = launchInfo(DB, c, TODAY, S); return li.preLaunch && li.bottleneck.key === bnF; }) : live;
  return `<div class="head"><div><h1>Milestone tracker</h1><p class="sub">Which stage every live client is at, who is holding it up, and how long. Clients stuck longest are at the top. Launch target is Day ${S.launchDays || 14}.</p></div></div>
  <div class="tiles">${tile("Live clients", live.length)}${tile("Stuck now", stuck.length, "waiting on us: " + stuck.filter((c) => stuckInfo(DB, c, TODAY, S).milestone.owner !== "client").length + " · client: " + stuck.filter((c) => stuckInfo(DB, c, TODAY, S).milestone.owner === "client").length, stuck.length ? "alert" : "")}${tile("Stalled past Day " + (S.launchDays || 14), stalled.length, "still pre-launch", stalled.length ? "alert" : "", "location.hash='#/today'")}${tile("Delay days by us", d.us.days, d.us.count + " late steps", d.us.days ? "warnt" : "")}${tile("Delay days by clients", d.client.days, d.client.count + " late steps")}</div>
  <div class="chips">${[["", "All live"], ...BOTTLENECKS.map((b) => [b.key, b.label])].map(([v, l]) => `<button class="${bnF === v ? "on" : ""}" onclick="UI.filters.msBn='${v}';rerender()">${l}</button>`).join("")}</div>
  <div class="section"><h2>Live clients</h2></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th>Current stage</th><th>Bottleneck</th><th>Waiting on</th><th>Due</th><th class="n">Day</th><th class="n">Delay so far (us / client)</th><th>Remind</th></tr></thead><tbody>${shown.map((c) => {
    const m = currentMilestone(clientMilestones(DB, c.id)); const dd = delayBreakdown(DB, [c], TODAY); const li = launchInfo(DB, c, TODAY, S);
    return `<tr class="click" onclick="UI.clientTab='milestones';location.hash='#/client/${h(c.id)}'"><td><b>${h(c.name)}</b><div class="small muted">${h(c.plan)}</div></td><td style="min-width:240px">${stageCell(c)}</td><td>${li.launched ? '<span class="badge green">Launched</span>' : `<span class="badge ${li.stalled ? "red" : "navy"}">${h(li.bottleneck.label)}</span>${li.stalled ? ' <span class="badge red">stalled</span>' : ""}`}</td><td>${m ? (m.owner === "client" ? '<span class="badge amber">Client</span>' : `<span class="badge">${h(m.assignee || "Team")}</span>`) : "–"}</td><td>${m ? fmtDate(m.dueDate) : "–"}</td><td class="n">${li.days === null ? "–" : li.days}</td><td class="n">${dd.us.days}d / ${dd.client.days}d</td><td onclick="event.stopPropagation()">${m && !m.doneDate ? reminderButtons({ clientId: c.id, owner: m.assignee || c.manager, title: "Finish " + m.stage + " for " + c.name, copyKind: m.owner === "client" ? "stuck_client" : "stuck_team", phone: m.owner === "client" ? c.phone : teamPhone(S, m.assignee || c.manager), ctx: { client: c.name, owner: m.assignee || c.manager, stage: m.stage, days: delayDays(m, TODAY), dueDate: m.dueDate } }) : ""}</td></tr>`;
  }).join("") || '<tr><td colspan="8" class="empty">No live clients.</td></tr>'}</tbody></table></div>
  <div class="section"><h2>Tick off steps</h2><span class="muted small">tick a box when a step is done: the date and time are recorded</span></div>
  <div class="tbl-wrap"><table class="t tickgrid"><thead><tr><th>Client</th>${(S.stages || []).map((st) => `<th class="c" style="min-width:76px;font-size:11px;line-height:1.25">${h(st.name)}</th>`).join("")}</tr></thead><tbody>${live.map((c) => { const ms = clientMilestones(DB, c.id); return `<tr><td><a href="#/client/${h(c.id)}" onclick="UI.clientTab='milestones'"><b>${h(c.name)}</b></a></td>${(S.stages || []).map((st) => { const x = ms.find((m) => m.stage === st.name); if (!x) return '<td class="c muted">–</td>'; const late = !x.doneDate && x.dueDate && normDate(x.dueDate) < TODAY; return `<td class="c" title="${h(x.doneDate ? "Done " + (x.doneAt || x.doneDate) : x.dueDate ? "Due " + fmtDate(x.dueDate) : "Ongoing")}"><input type="checkbox" ${x.doneDate ? "checked" : ""} onchange="tickMilestone('${h(x.id)}',this.checked)">${x.doneDate ? `<div class="small muted">${h(fmtDate(x.doneDate).replace(/ \d{4}$/, ""))}</div>` : late ? '<div class="small down">late</div>' : ""}</td>`; }).join("")}</tr>`; }).join("") || `<tr><td colspan="${(S.stages || []).length + 1}" class="empty">No live clients.</td></tr>`}</tbody></table></div>
  <details class="fold"><summary>Which steps run late <span class="muted">finished steps, all clients · click to open</span></summary>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Step</th><th class="n">Finished</th><th class="n">Late</th><th class="n">Avg days late</th><th class="n">Late by us</th><th class="n">Late by client</th></tr></thead><tbody>${perStage.map((s) => `<tr><td>${h(s.name)}</td><td class="n">${s.done}</td><td class="n">${s.late}</td><td class="n">${s.avgLate ? s.avgLate.toFixed(1) : "–"}</td><td class="n">${s.us}</td><td class="n">${s.client}</td></tr>`).join("")}</tbody></table></div></details>`;
}


// ====================== Meta live connection (straight from Meta, in the browser) ======================
// A Meta access token is kept in this browser only. The Meta Command Centre reads every ad account it can see
// and pulls daily numbers for each client's linked ad account. No Google Sheet needed for this.
const META_API = "https://graph.facebook.com/v26.0";
let META_ACCOUNTS = JSON.parse(localStorage.getItem("dt_meta_accounts") || "[]");
const metaToken = () => localStorage.getItem("dt_meta_token") || "";
const metaLastPull = () => localStorage.getItem("dt_meta_pulled") || "";
// Meta counts reach per day, and adding up daily reach counts the same person once per day. So the pull also asks Meta
// for each Monday-to-Sunday week's reach, kept in this browser as { "<clientId>|<monday>": reach }, for weekly reach and frequency.
let META_WREACH = (() => { try { return JSON.parse(localStorage.getItem("dt_meta_wreach") || "{}"); } catch (e) { return {}; } })();
async function graph(path, params) {
  const u = new URL(META_API + path);
  Object.entries(Object.assign({ access_token: metaToken() }, params || {})).forEach(([k, v]) => u.searchParams.set(k, v));
  let out = [], url = u.toString();
  while (url) {
    const j = await (await fetch(url)).json();
    if (j.error) throw new Error(j.error.message);
    if (!Array.isArray(j.data)) return j;
    out = out.concat(j.data); url = j.paging && j.paging.next ? j.paging.next : null;
  }
  return out;
}
const LEAD_T = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_web_lead"];
const PUR_T = ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase", "onsite_web_purchase"];
function act(list, types) { for (const t of types) { const x = (list || []).find((a) => a.action_type === t); if (x) return num(x.value); } return 0; }
async function metaPull(opts) {
  opts = opts || {};
  if (!metaToken()) { if (!opts.quiet) toast("Connect Meta first: Settings → Meta", true); return; }
  if (metaPull.busy) return; metaPull.busy = true;
  if (!opts.quiet) toast("Pulling from Meta…", false, true);
  try {
    META_ACCOUNTS = (await graph("/me/adaccounts", { fields: "id,name,account_status,currency,amount_spent,spend_cap,business{name}", limit: 200 })).map((a) => ({ id: a.id, name: a.name, status: a.account_status, spent: num(a.amount_spent), cap: num(a.spend_cap), biz: a.business ? a.business.name : "" }));
    localStorage.setItem("dt_meta_accounts", JSON.stringify(META_ACCOUNTS));
    const linked = DB.clients.filter((c) => c.adAccountId && !leftProgram(c));
    const rows = [], clientUpd = [], errors = [];
    const until = addDays(TODAY, -1);
    await Promise.all(linked.map(async (c, i) => {
      await new Promise((r) => setTimeout(r, i * 150));
      const acct = "act_" + String(c.adAccountId).replace(/^act_/, "");
      const have = byClient(DB, "meta", c.id).map((r) => normDate(r.date)).sort().pop();
      const since = have && !opts.full ? addDays(have, -3) : addDays(TODAY, -(opts.days || 180));
      try {
        const data = await graph("/" + acct + "/insights", { level: "account", time_increment: 1, fields: "spend,impressions,reach,clicks,actions,action_values", time_range: JSON.stringify({ since, until }), limit: 500 });
        data.forEach((d) => rows.push({ id: "meta_" + c.id + "_" + d.date_start, clientId: c.id, date: d.date_start, spend: num(d.spend), impressions: num(d.impressions), reach: num(d.reach), clicks: num(d.clicks), leads: act(d.actions, LEAD_T), purchases: act(d.actions, PUR_T), purchaseValue: act(d.action_values, PUR_T) }));
        try { // true weekly reach, from the Monday of the first week pulled
          const wSince = weekStart(since);
          if (wSince <= until) (await graph("/" + acct + "/insights", { level: "account", time_increment: 7, fields: "reach", time_range: JSON.stringify({ since: wSince, until }), limit: 500 }))
            .forEach((d) => { if (weekStart(d.date_start) === d.date_start) META_WREACH[c.id + "|" + d.date_start] = num(d.reach); });
        } catch (e) { /* weekly reach is a nice-to-have; daily numbers above are what matter */ }
        const a = META_ACCOUNTS.find((x) => x.id === acct);
        if (a && a.cap > 0) clientUpd.push(Object.assign({}, c, { metaFundsLeft: Math.max(0, (a.cap - a.spent) / 100), metaFundsAt: TODAY }));
      } catch (e) { errors.push(c.name + ": " + e.message); }
    }));
    const errMap = {}; errors.forEach((e) => { const c = linked.find((x) => e.startsWith(x.name + ": ")); if (c) errMap[c.id] = e.slice(c.name.length + 2); });
    localStorage.setItem("dt_meta_errors", JSON.stringify(errMap));
    if (rows.length) await saveRecs("meta", rows);
    if (clientUpd.length) await saveRecs("clients", clientUpd);
    localStorage.setItem("dt_meta_wreach", JSON.stringify(META_WREACH));
    localStorage.setItem("dt_meta_pulled", new Date().toISOString());
    const noAcc = Object.values(errMap).filter(metaNoAccess).length, other = errors.length - noAcc;
    if (!opts.quiet || other) toast(`Meta: ${rows.length} days updated for ${linked.length - errors.length} clients.${noAcc ? ` ${noAcc} ad account${noAcc > 1 ? "s" : ""} without access are left out (see Meta integration).` : ""}${other ? ` ${other} other problem${other > 1 ? "s" : ""}, details on Meta integration.` : ""}`, !!other);
  } catch (e) { toast("Meta: " + e.message, true); }
  finally { metaPull.busy = false; if (["meta", "meta-connect", "client", "hts"].includes(route().name)) (opts.quiet ? softRerender() : rerender()); }
}
// pull automatically when the tracker opens, at most every 3 hours
function metaAutoPull() { if (needsLogin() || !canSave("meta") || !canSave("clients")) return; if (metaToken() && (!metaLastPull() || Date.now() - Date.parse(metaLastPull()) > 3 * 3600e3)) metaPull({ quiet: true }); }
async function linkAccount(cid, acct) {
  const c = clientById(cid); if (!c) return;
  const v = acct ? normAcct(String(acct).replace(/[^0-9a-z_]/gi, "")) : "";
  if (acct && !/^act_\d+$/.test(v)) { toast("That isn't an ad account ID. It's the number after act_ in Ads Manager.", true); return rerender(); }
  const other = v && DB.clients.find((x) => x.id !== cid && !leftProgram(x) && normAcct(x.adAccountId) === v);
  if (other && !confirm(`${other.name} is already linked to this ad account. Link ${c.name} to it as well?`)) return rerender();
  await save("clients", Object.assign({}, c, { adAccountId: v }));
  toast(v ? `${c.name} linked to ${metaAcctName(v)}` : `${c.name} unlinked`);
  if (v && metaToken()) await metaPull({ quiet: true });
  rerender();
}
const metaAcctName = (id) => { const a = META_ACCOUNTS.find((x) => x.id === id); return a ? a.name : id; };

// ---- Meta pack: weekly numbers pulled for us through the Meta MCP, loaded from a file (no token needed) ----
// Rows get ids "mcpw_<client>_<monday>". Once live daily rows exist for a week, the logic layer hides the weekly row (dedupeMeta).
function importMetaPack() {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json";
  inp.onchange = async () => {
    let pack; try { pack = JSON.parse(await inp.files[0].text()); } catch (e) { return toast("That isn't a Meta pack file", true); }
    if (!pack || pack.kind !== "dt-meta-pack" || !Array.isArray(pack.accounts)) return toast("That isn't a Meta pack file", true);
    const known = {}; META_ACCOUNTS.forEach((a) => (known[a.id] = a));
    pack.accounts.forEach((a) => { if (!known[a.id]) META_ACCOUNTS.push({ id: a.id, name: a.name, biz: a.biz || "", status: 1, spent: 0, cap: 0 }); });
    localStorage.setItem("dt_meta_accounts", JSON.stringify(META_ACCOUNTS));
    const cl = DB.clients.filter((c) => !leftProgram(c));
    const recent = addDays(TODAY, -45);
    const taken = {}, packSugs = {};
    const sugByClient = suggestAccounts(cl, pack.accounts, metaTaken()); Object.keys(sugByClient).forEach((cid) => (packSugs[sugByClient[cid].id] = cid));
    const fields = pack.accounts.map((a) => {
      const spend = a.weeks.reduce((t, w) => t + num(w[1]), 0);
      const linked = cl.find((c) => c.adAccountId && "act_" + String(c.adAccountId).replace(/^act_/, "") === a.id);
      let def = linked ? linked.id : "";
      if (!def && packSugs[a.id]) def = packSugs[a.id];
      if (def) taken[def] = true;
      if (!def && a.weeks.some((w) => w[0] >= recent && num(w[1]) > 0)) def = "__new";
      return { k: a.id, label: a.name + (a.biz && a.biz !== a.name ? " · " + a.biz : ""), type: "select", def, help: `${fmtMoney(spend)} spent in ${a.weeks.length} weeks with ads`, options: [["", "Skip"], ["__new", "Add as a new client"]].concat(cl.map((c) => [c.id, c.name])) };
    });
    openForm("Load Meta numbers", fields, {}, async (out) => {
      const newClients = [], upd = [], rows = [];
      for (const a of pack.accounts) {
        const choice = out[a.id]; if (!choice) continue;
        let c;
        if (choice === "__new" && (c = newClients.find((x) => x.name === (a.biz || a.name)))) { /* same business, second ad account: same client */ }
        else if (choice === "__new") { c = { id: uid("c"), name: a.biz || a.name, business: a.name, email: "", phone: "", plan: "", manager: "", startDate: "", firstLeadDate: "", endDate: "", contractValue: 0, adAccountId: a.id, status: "active", notes: "Added from the Meta pack. Fill in plan and start date.", createdAt: TODAY }; newClients.push(c); }
        else { c = clientById(choice); if (!c.adAccountId) upd.push(Object.assign({}, c, { adAccountId: a.id })); }
        a.weeks.forEach((w) => rows.push({ id: "mcpw_" + c.id + "_" + w[0], clientId: c.id, date: w[0], spend: num(w[1]), impressions: num(w[2]), reach: num(w[3]), clicks: num(w[4]), leads: num(w[5]), purchases: num(w[6]), purchaseValue: num(w[7]) }));
      }
      if (newClients.length) await saveRecs("clients", newClients);
      if (upd.length) await saveRecs("clients", upd);
      if (rows.length) await saveRecs("meta", rows);
      toast(`Loaded ${rows.length} weeks of Meta numbers${newClients.length ? ", added " + newClients.length + " clients" : ""}${upd.length ? ", linked " + upd.length + " ad accounts" : ""}`);
      location.hash = "#/meta"; rerender();
    }, { saveLabel: "Load numbers", intro: `Pulled from Meta on ${h(fmtDate(pack.generatedAt))} (${h(fmtDate(pack.since))} to ${h(fmtDate(pack.until))}, one row per week). Pick the client for each ad account. Once Meta is connected with a token, live daily numbers replace these weeks on their own.` });
  };
  inp.click();
}
async function saveMetaToken() {
  const t = document.getElementById("m_token").value.trim();
  if (!t) return disconnectMeta();
  const before = metaToken();
  localStorage.setItem("dt_meta_token", t);
  try { const me = await graph("/me", { fields: "name" }); toast("Connected to Meta as " + me.name); await metaPull({ full: true }); location.hash = "#/meta-connect"; rerender(); }
  catch (e) { if (before) localStorage.setItem("dt_meta_token", before); else localStorage.removeItem("dt_meta_token"); toast("Meta didn't accept that token: " + e.message, true); }
}
function disconnectMeta() {
  if (metaToken() && !confirm("Disconnect Meta in this browser? Numbers already pulled stay in the tracker.")) return;
  localStorage.removeItem("dt_meta_token"); toast("Meta disconnected"); rerender();
}
const pulledAt = () => { const t = metaLastPull(); return t ? new Date(t).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "never"; };

// ====================== Meta integration (connect + link ad accounts) ======================
const normAcct = (id) => (id ? "act_" + String(id).trim().replace(/^act_/, "") : "");
function metaLastByClient() { const out = {}; DB.meta.forEach((r) => { const d = normDate(r.date); if (!out[r.clientId] || d > out[r.clientId]) out[r.clientId] = d; }); return out; }
function acctCell(c, taken) {
  taken = taken || {};
  const cur = normAcct(c.adAccountId);
  if (!META_ACCOUNTS.length) return `<input type="text" style="width:220px" placeholder="act_1234567890" value="${h(cur)}" onchange="linkAccount('${h(c.id)}',normAcct(this.value))">`;
  const known = META_ACCOUNTS.some((a) => a.id === cur);
  return `<select style="width:auto;max-width:380px" onchange="linkAccount('${h(c.id)}',this.value)"><option value="">(not linked)</option>${cur && !known ? `<option value="${h(cur)}" selected>${h(cur)} (not visible to this token)</option>` : ""}${META_ACCOUNTS.slice().sort((a, b) => a.name.localeCompare(b.name)).map((a) => `<option value="${h(a.id)}" ${cur === a.id ? "selected" : ""}>${h(a.name)}${a.biz ? " · " + h(a.biz) : ""}${taken[a.id] && cur !== a.id ? " (linked to " + h(taken[a.id].join(", ")) + ")" : ""}</option>`).join("")}</select>`;
}
const metaErrors = () => { try { return JSON.parse(localStorage.getItem("dt_meta_errors") || "{}"); } catch (e) { return {}; } };
const META_ACCT_STATUS = { 2: "Disabled", 3: "Payment due", 7: "Under review", 8: "Pending settlement", 9: "Grace period", 100: "Closing", 101: "Closed" };
// Ad account IDs already linked to a (non-churned) client: { act_…: [client names] }
function metaTaken() { const t = {}; DB.clients.forEach((c) => { const a = normAcct(c.adAccountId); if (a && !leftProgram(c)) (t[a] = t[a] || []).push(c.name); }); return t; }
async function linkAllSuggested() {
  const cl = DB.clients.filter((c) => !leftProgram(c)), sugs = suggestAccounts(cl, META_ACCOUNTS, metaTaken());
  const upd = cl.filter((c) => sugs[c.id]).sort((a, b) => a.name.localeCompare(b.name)).map((c) => Object.assign({}, c, { adAccountId: sugs[c.id].id }));
  if (!upd.length) return toast("No name matches to link");
  if (!confirm(`Link ${upd.length} clients to their suggested ad accounts?\n\n${upd.map((c) => c.name + " → " + metaAcctName(c.adAccountId)).join("\n")}`)) return;
  await saveRecs("clients", upd); toast(`Linked ${upd.length} clients`);
  if (metaToken()) await metaPull({ quiet: true });
  rerender();
}
function manualAcct(cid) { const c = clientById(cid); if (!c) return; const v = prompt(`Ad account ID for ${c.name} (from Ads Manager, e.g. act_1234567890):`, c.adAccountId || ""); if (v !== null) linkAccount(cid, v.trim()); }
function filterLinkRows(q) { q = normName(q); document.querySelectorAll("#linkrows tr[data-n]").forEach((tr) => (tr.style.display = !q || tr.dataset.n.includes(q) ? "" : "none")); }
// One status per client: not linked, Meta error, account the token can't see, account problem at Meta, no data, stale, live.
function linkState(c, last, errs) {
  const acct = normAcct(c.adAccountId), a = acct && META_ACCOUNTS.find((x) => x.id === acct);
  if (!acct) return { k: "unlinked", b: '<span class="badge amber">Not linked</span>' };
  if (errs[c.id] && metaNoAccess(errs[c.id])) return { k: "care", b: '<span class="badge red">No access</span>', note: "Your Meta login can't read this ad account. Its owner has to give your login access in Meta Business Settings. Left out of the Command Centre until then." };
  if (errs[c.id]) return { k: "care", b: '<span class="badge red">Meta error</span>', note: errs[c.id] };
  if (metaToken() && META_ACCOUNTS.length && !a) return { k: "care", b: '<span class="badge red">Not visible</span>', note: "This token can't see the ad account. Give the system user access to it in Business Settings." };
  if (a && META_ACCT_STATUS[a.status]) return { k: "care", b: `<span class="badge red">${h(META_ACCT_STATUS[a.status])}</span>`, note: "Meta shows this ad account as " + META_ACCT_STATUS[a.status].toLowerCase() + "." };
  if (!last[c.id]) return { k: "care", b: '<span class="badge red">No data yet</span>', note: metaToken() ? "Click Pull now to load its numbers." : "" };
  if (daysBetween(last[c.id], TODAY) > 3) return { k: "care", b: '<span class="badge red">No new data</span>', note: "Nothing since " + fmtDate(last[c.id]) + ". The ads may be off." };
  return { k: "live", b: '<span class="badge green">Live</span>' };
}
function pageMetaConnect() {
  const cl = DB.clients.filter((c) => !leftProgram(c)).sort((a, b) => a.name.localeCompare(b.name));
  const last = metaLastByClient(), errs = metaErrors(), taken = metaTaken();
  const st = {}; cl.forEach((c) => (st[c.id] = linkState(c, last, errs)));
  const linked = cl.filter((c) => c.adAccountId), care = cl.filter((c) => st[c.id].k === "care"), live = cl.filter((c) => st[c.id].k === "live");
  const f = UI.filters.linkShow || "";
  const shown = cl.filter((c) => !f || (f === "unlinked" ? !c.adAccountId : f === "stale" ? st[c.id].k === "care" : f === "live" ? st[c.id].k === "live" : !!c.adAccountId));
  const sugs = suggestAccounts(cl, META_ACCOUNTS, taken);
  const freeAccts = META_ACCOUNTS.filter((a) => !taken[a.id]).sort((a, b) => a.name.localeCompare(b.name));
  const spend7 = (cid) => sum(byClient(DB, "meta", cid).filter((r) => normDate(r.date) >= addDays(TODAY, -7)), "spend");
  return `<div class="head"><div><h1>Meta integration</h1><p class="sub">Connect Meta once and link each client to their ad account. The Meta Command Centre reads its numbers from here.</p></div>
  <div class="row"><button class="primary" onclick="location.hash='#/meta'">Open Command Centre</button></div></div>
  <div class="tiles">
    ${tile("Meta connection", metaToken() ? "Connected" : isSheet() && META_TOKEN ? "Via the Sheet" : "Not connected", metaToken() ? "last pulled " + h(pulledAt()) : isSheet() && META_TOKEN ? "the Sheet syncs every morning" : "paste a token below", metaToken() || (isSheet() && META_TOKEN) ? "" : "alert")}
    ${tile("Clients linked", `${linked.length} / ${cl.length}`, cl.length - linked.length ? `${cl.length - linked.length} still to link` : "every client linked", cl.length - linked.length ? "warnt" : "", "UI.filters.linkShow='unlinked';rerender()")}
    ${tile("Ad accounts visible", META_ACCOUNTS.length, META_ACCOUNTS.length ? `${freeAccts.length} not linked to a client` : metaToken() ? "through this token" : "after you connect")}
    ${tile("Live", live.length, "linked, data in the last 3 days", "", "UI.filters.linkShow='live';rerender()")}
    ${tile("Need attention", care.length, "errors, no data, account issues", care.length ? "alert" : "", "UI.filters.linkShow='stale';rerender()")}
  </div>
  <div class="cols2" style="margin-top:20px">
    <div class="card"><h3>1. Connect Meta</h3>
      <p class="muted small" style="margin-top:0">Paste a Meta access token with <code>ads_read</code> from the Business Manager that has your clients' ad accounts. It's saved in this browser only and only ever sent to Meta. Steps are in the <a href="https://github.com/surajmr134/AI-Agents/tree/main/delivery-tracker#meta-command-centre-live-from-meta" target="_blank">README</a>.</p>
      <input type="${isAdmin() ? "text" : "password"}" id="m_token" value="${h(metaToken())}" placeholder="EAAG…" autocomplete="off" spellcheck="false"><p class="keys-state small" hidden></p>
      <div class="row" style="margin-top:12px"><button class="primary" onclick="saveMetaToken()">${metaToken() ? "Save and pull again" : "Save and pull data"}</button>${metaToken() ? `<button onclick="disconnectMeta()">Disconnect</button>` : ""}</div>
      ${metaToken() ? `<p class="muted small" style="margin-bottom:0">Refreshes on its own when the tracker opens and every 3 hours while it stays open. <button class="sm" onclick="metaPull()">Pull now</button> <button class="sm" onclick="metaPull({full:true,days:400})">Reload last 13 months</button></p>` : ""}</div>
    <div class="card"><h3>Other ways to bring numbers in</h3>
      <p class="small" style="margin-top:0"><b>Meta pack file.</b> Weekly numbers per ad account, no token needed. <button class="sm" onclick="importMetaPack()">Load Meta pack file</button></p>
      <p class="small"><b>Google Sheet daily sync.</b> ${isSheet() ? (META_TOKEN ? `On: the Sheet pulls every linked client each morning. <button class="sm" onclick="syncMetaNow()">Sync now</button>` : "Off. Add a META_TOKEN in the Apps Script's Script properties to switch it on.") : "Connect the Google Sheet in Settings to switch it on."}</p>
      <p class="small" style="margin-bottom:0"><b>By hand.</b> Use <b>Import CSV</b> (an Ads Manager daily export) or <b>+ Add day</b> on a client's row below.</p></div>
  </div>
  <div class="section"><h2>2. Link clients to ad accounts</h2>
    <div class="seg">${[["", "All", cl.length], ["unlinked", "Not linked", cl.length - linked.length], ["stale", "Need attention", care.length], ["live", "Live", live.length]].map(([v, l, n]) => `<button class="${f === v ? "on" : ""}" onclick="UI.filters.linkShow='${v}';rerender()">${l} (${n})</button>`).join("")}</div></div>
  <div class="filters"><input type="search" style="width:240px" placeholder="Search client or ad account" oninput="filterLinkRows(this.value)">${Object.keys(sugs).length ? `<button class="sm" onclick="linkAllSuggested()">Link ${Object.keys(sugs).length} name matches</button>` : ""}${!META_ACCOUNTS.length ? `<span class="muted small">Connect Meta above to pick ad accounts from a list. Until then you can type each ad account ID.</span>` : ""}</div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th>Status</th><th>Ad account</th><th>Data up to</th><th class="n">Spend, last 7 days</th><th></th></tr></thead><tbody id="linkrows">${shown.map((c) => {
    const s0 = st[c.id], sug = sugs[c.id], a = META_ACCOUNTS.find((x) => x.id === normAcct(c.adAccountId));
    const key = normName(c.name + " " + (c.business || "") + " " + (a ? a.name + " " + (a.biz || "") : "") + " " + normAcct(c.adAccountId));
    return `<tr data-n="${h(key)}"><td><a href="#/client/${h(c.id)}" onclick="UI.clientTab='meta'"><b>${h(c.name)}</b></a>${c.business ? `<div class="small muted">${h(c.business)}</div>` : ""}</td><td>${s0.b}${s0.note ? `<div class="small muted" style="max-width:260px">${h(s0.note)}</div>` : ""}</td>
    <td><div class="row" style="gap:6px;flex-wrap:nowrap">${acctCell(c, taken)}${META_ACCOUNTS.length ? `<button class="sm" title="Type an ad account ID" onclick="manualAcct('${h(c.id)}')">ID</button>` : ""}</div>${sug ? `<button class="sm" style="margin-top:6px" onclick="linkAccount('${h(c.id)}','${h(sug.id)}')">Use “${h(sug.name)}”</button>` : ""}</td>
    <td>${last[c.id] ? fmtDate(last[c.id]) : "–"}</td><td class="n">${c.adAccountId ? fmtMoney(spend7(c.id)) : "–"}</td>
    <td style="white-space:nowrap">${c.adAccountId ? `<a class="btn sm" href="#/meta" onclick="UI.filters.metaScope='${h(c.id)}'">Charts</a> ` : ""}<button class="sm" onclick="importMetaCsv('${h(c.id)}')">Import CSV</button> <button class="sm" onclick="editMeta('${h(c.id)}')">+ Add day</button></td></tr>`; }).join("") || '<tr><td colspan="6" class="empty">No clients here.</td></tr>'}</tbody></table></div>
  ${freeAccts.length ? `<details class="fold"><summary>Ad accounts not linked to any client (${freeAccts.length}) <span class="muted">click to open</span></summary>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Ad account</th><th>Business</th><th>Meta status</th><th>Link to</th></tr></thead><tbody>${freeAccts.map((a) => `<tr><td><b>${h(a.name)}</b><div class="small muted">${h(a.id)}</div></td><td>${h(a.biz || "")}</td><td>${META_ACCT_STATUS[a.status] ? `<span class="badge red">${h(META_ACCT_STATUS[a.status])}</span>` : '<span class="badge green">Active</span>'}</td><td><select style="width:auto" onchange="if(this.value)linkAccount(this.value,'${h(a.id)}')"><option value="">Pick a client…</option>${cl.filter((c) => !c.adAccountId).map((c) => `<option value="${h(c.id)}">${h(c.name)}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table></div></details>` : ""}`;
}

// ====================== Meta Command Centre ======================
function scopeSelect(key, only) {
  const v = UI.filters[key] || "";
  return `<select style="width:auto;font-weight:600" onchange="UI.filters['${key}']=this.value;rerender()"><option value="">All clients (macro)</option>${clientOptions().filter(([id]) => !only || only.has(id)).map(([id, n]) => `<option value="${h(id)}" ${v === id ? "selected" : ""}>${h(n)}</option>`).join("")}</select>`;
}
// Daily rows folded into one row per client per week (dated the Monday), with Meta's true weekly reach where we have it.
function metaWeekRows(rows) {
  const out = {};
  rows.forEach((r) => {
    if (!r.date) return;
    const w = weekStart(normDate(r.date)), k = r.clientId + "|" + w;
    const a = out[k] || (out[k] = { id: "w_" + k, clientId: r.clientId, date: w, spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, purchases: 0, purchaseValue: 0 });
    ["spend", "impressions", "reach", "clicks", "leads", "purchases", "purchaseValue"].forEach((f) => (a[f] += num(r[f])));
  });
  return Object.values(out).map((a) => { const wr = META_WREACH[a.clientId + "|" + a.date]; if (wr) a.reach = wr; return a; });
}
const CC_KEYS = ["spend", "leads", "impressions", "reach", "clicks", "ctr", "frequency", "cpl"];
const ccWeeks = () => UI.metaWeeks || 12;
// Charts under the leads chart, most useful first; an odd last one runs the full width.
const CC_GRID = ["spend", "cpl", "impressions", "reach", "clicks", "ctr", "frequency"];
// Leads get the big chart (with this week vs last week, the recent average and the best week); the rest sit in a grid underneath.
function ccCharts(rows) {
  const g = UI.gran, sel = selectedPeriod(), prevK = shiftPeriod(sel, g, -1), curK = periodKey(TODAY, g), grouped = groupBy(rows, g);
  const unit = g === "week" ? "week" : g === "month" ? "month" : "year";
  const keys = lastKeys(g, g === "week" ? ccWeeks() : periodCount(g), curK);
  const agg = {}; keys.concat([sel, prevK]).forEach((k) => (agg[k] = agg[k] || aggregate(grouped[k] || [], META_METRICS)));
  const mm = (k) => META_METRICS.find((x) => x.k === k);
  const pts = (k) => keys.map((p) => ({ label: periodLabel(p, g) + (p === curK ? " (so far)" : ""), short: shortLabel(p, g), value: agg[p]._n ? agg[p][k] : null, cur: p === sel, tip: agg[p]._n ? `Spend ${fmtVal(agg[p].spend, "money")} · Leads ${fmtVal(agg[p].leads, "int")} · CPL ${fmtVal(agg[p].cpl, "money")}` : "no data" }));
  const line = (k) => { const m = mm(k); return `${h(periodLabel(sel, g))}: <b>${agg[sel]._n ? fmtVal(agg[sel][k], m.f) : "–"}</b> · ${change(agg[sel][k], agg[prevK][k], m.low)} vs the ${unit} before (${agg[prevK]._n ? fmtVal(agg[prevK][k], m.f) : "–"})`; };
  const done = keys.filter((k) => k !== curK && agg[k]._n), recent = done.slice(-4);
  const avg = recent.length ? sum(recent, (k) => agg[k].leads) / recent.length : null;
  const best = done.reduce((b, k) => (!b || agg[k].leads > agg[b].leads ? k : b), null);
  const leadSub = `${line("leads")}${avg !== null ? ` · average <b>${fmtVal(avg, "int")}</b> a ${unit} over the last ${recent.length}` : ""}${best && agg[best].leads ? ` · best: ${h(periodLabel(best, g))} (${fmtVal(agg[best].leads, "int")})` : ""}`;
  if (!keys.some((k) => agg[k]._n)) return `<div class="notice">No Meta numbers for these ${unit}s yet. <a href="#/meta-connect">Open Meta integration</a> to link ad accounts and pull numbers.</div>`;
  return `${barChart("Leads per " + unit, pts("leads"), "int", { W: 1000, H: 260, labels: true, sub: leadSub, cls: "hero" })}
  <div class="cols2 cc-charts" style="margin-top:16px">${CC_GRID.map((key, i) => { const m = mm(key), wide = CC_GRID.length % 2 && i === CC_GRID.length - 1; return barChart(m.label + " per " + unit, pts(key), m.f, { W: wide ? 1000 : 540, H: 230, labels: true, sub: line(key), cls: wide ? "wide" : "" }); }).join("")}</div>`;
}
function ccStatus() {
  const linked = DB.clients.filter((c) => c.adAccountId && !leftProgram(c)).length;
  if (!metaToken() && !DB.meta.length) return `<div class="notice warn">Meta isn't connected yet. <a href="#/meta-connect">Set it up in Meta integration</a> to see every client's ad numbers here.</div>`;
  if (metaToken() && !linked) return `<div class="notice warn">No client is linked to an ad account yet. <a href="#/meta-connect">Link them in Meta integration</a>.</div>`;
  return `<div class="notice">${metaToken() ? `Live from Meta · last pulled ${h(pulledAt())} · refreshes every 3 hours while the tracker is open <button class="sm" onclick="metaPull()">Pull now</button>` : "Showing the Meta numbers saved in the tracker."} · <a href="#/meta-connect">Manage integration</a></div>`;
}
// Meta's "no permission" answers (#200 / ads_read / ads_management): the connected login can't read that ad account.
const metaNoAccess = (msg) => /#200|ads_read|ads_management|permission/i.test(String(msg || ""));
// Clients the Command Centre shows. With a Meta token: only linked clients whose ad account the token can see and read.
// Without one: every client that has Meta numbers saved (pack file, CSV, by hand).
function ccClientIds() {
  const errs = metaErrors(), ids = new Set();
  DB.clients.forEach((c) => {
    if (isInternal(c)) return;
    if (!metaToken()) { if (DB.meta.some((r) => r.clientId === c.id)) ids.add(c.id); return; }
    const acct = normAcct(c.adAccountId);
    if (!acct || leftProgram(c) || isInternal(c) || metaNoAccess(errs[c.id])) return;
    if (META_ACCOUNTS.length && !META_ACCOUNTS.some((a) => a.id === acct)) return;
    ids.add(c.id);
  });
  return ids;
}
// Client results next to the ads: Meta spend and leads with the sales, revenue (deal value) and cash the same clients
// logged in Client results, so cost per sale and ROAS read off one table. Ad spend and leads come only from Meta here,
// never from the weekly results rows, so nothing is counted twice.
const CC_RES_METRICS = [
  { k: "spend", label: "Ad spend", f: "money" },
  { k: "leads", label: "Leads", f: "int" },
  { k: "cpl", label: "CPL", f: "money", low: 1, calc: (a) => (a.leads ? a.spend / a.leads : null) },
  { k: "sales", label: "Sales", f: "int" },
  { k: "cps", label: "Cost / sale", f: "money", low: 1, calc: (a) => (a.sales ? a.spend / a.sales : null) },
  { k: "revenue", label: "Revenue", f: "money" },
  { k: "cash", label: "Cash collected", f: "money" },
  { k: "roas", label: "ROAS", f: "x", calc: (a) => (a.spend ? a.revenue / a.spend : null) },
  { k: "cashRoas", label: "Cash ROAS", f: "x", calc: (a) => (a.spend ? a.cash / a.spend : null) },
];
function ccResultRows(metaRows, shown, scope) {
  const ads = metaRows.map((r) => ({ clientId: r.clientId, date: normDate(r.date), spend: num(r.spend), leads: num(r.leads), sales: 0, revenue: 0, cash: 0 }));
  const res = effectivePerformance(DB, scope || null).filter((r) => scope || shown.has(r.clientId))
    .map((r) => ({ clientId: r.clientId, date: r.date, spend: 0, leads: 0, sales: num(r.sales), revenue: num(r.revenue), cash: num(r.cash) }));
  return ads.concat(res);
}
function ccResults(metaRows, shown, scope) {
  const rows = ccResultRows(metaRows, shown, scope), g = UI.gran;
  if (!rows.some((r) => r.sales || r.revenue || r.cash)) return `<div class="section"><h2>Client results from the ads</h2></div><p class="muted small">No sales logged yet for ${scope ? "this client" : "these clients"}. Add deals on <a href="#/results">Client results</a>.</p>`;
  return `<div class="section"><h2>Client results from the ads</h2><span class="muted small">Meta spend and leads with the sales, revenue and cash logged in <a href="#/results">Client results</a> · ROAS = revenue ÷ ad spend</span></div>
  ${metricTiles(rows, CC_RES_METRICS, null, "Client results from the ads")}
  ${trendBlock(rows, CC_RES_METRICS, UI.ccResMetric || "roas", "UI.ccResMetric", { perClient: !scope })}
  <p class="muted small" style="margin-top:8px">Revenue counts deals marked as a close; cash counts every amount received. ${g === "week" ? "A deal counts in the week it was closed." : ""}</p>`;
}
function pageMeta() {
  if (!UI.ccInit) { UI.ccInit = true; if (UI.gran !== "week") { UI.gran = "week"; UI.period = null; } } // the Command Centre opens on weekly
  const shown = ccClientIds();
  const scope = UI.filters.metaScope && shown.has(UI.filters.metaScope) ? UI.filters.metaScope : "";
  const daily = scope ? byClient(DB, "meta", scope) : DB.meta.filter((r) => shown.has(r.clientId));
  const errs = metaErrors(), noAcc = metaToken() ? DB.clients.filter((c) => c.adAccountId && !leftProgram(c) && metaNoAccess(errs[c.id])) : [];
  const rows = UI.gran === "week" ? metaWeekRows(daily) : daily;
  const last = daily.map((r) => normDate(r.date)).sort().pop();
  const ccMetrics = META_METRICS.filter((m) => CC_KEYS.includes(m.k));
  const budgets = liveClients().map((c) => ({ c, b: budgetInfo(DB, c.id, TODAY) })).filter((x) => x.b).sort((a, b) => (a.b.daysLeft === null ? 1e9 : a.b.daysLeft) - (b.b.daysLeft === null ? 1e9 : b.b.daysLeft));
  const g = UI.gran;
  return `${ccStatus()}<div class="head"><div><h1>Meta Command Centre</h1><p class="sub">Spend, reach, clicks and leads ${g === "week" ? "week by week" : g === "month" ? "month by month" : "year by year"}, for all clients or one. ${last ? "Latest data: " + fmtDate(last) + "." : ""}</p></div>
  <div class="row">${scopeSelect("metaScope", shown)}</div></div>
  ${noAcc.length ? `<p class="muted small" style="margin:-6px 0 14px">Showing ${shown.size} ad accounts your Meta login can read. ${noAcc.length} left out for no access (${noAcc.map((c) => h(c.name)).join(", ")}). <a href="#/meta-connect" onclick="UI.filters.linkShow='stale'">Details</a></p>` : ""}
  ${periodControls(g === "week" ? `<span class="spacer"></span><div class="seg">${[8, 12, 26].map((w) => `<button class="${ccWeeks() === w ? "on" : ""}" onclick="UI.metaWeeks=${w};rerender()">${w} weeks</button>`).join("")}</div>` : "")}${metricTiles(rows, META_METRICS, CC_KEYS, "Meta").replace('class="tiles"', 'class="tiles cc-tiles"')}
  <div class="section"><h2>${g === "week" ? "Weekly" : g === "month" ? "Monthly" : "Yearly"} trends</h2><span class="muted small">last ${g === "week" ? ccWeeks() : periodCount(g)} ${g}s · gold bar = ${h(periodLabel(selectedPeriod(), g))} · hover a bar for details</span></div>
  ${ccCharts(rows)}
  <p class="muted small" style="margin-top:8px">Frequency = impressions ÷ reach. ${g === "week" ? (Object.keys(META_WREACH).length ? "Weekly reach comes straight from Meta for each Monday-to-Sunday week." : "Weekly reach adds up daily reach until Meta is connected in this browser, so frequency may read low.") : "Monthly and yearly reach add up daily reach, so one person reached on several days counts more than once and frequency reads low. Use the weekly view for frequency."}</p>
  ${trendBlock(rows, ccMetrics, "spend", "UI.metaMetric", { perClient: !scope, noChart: true, openTable: true })}
  ${ccResults(rows, shown, scope)}
  <details class="fold"><summary>Purchases, CPC, CPM and ROAS <span class="muted">every Meta metric, with a chart you can switch · click to open</span></summary>
  <div style="margin-top:16px">${metricTiles(rows, META_METRICS, ["cpc", "cpm", "purchases", "cpp", "purchaseValue", "roas"])}</div>
  ${trendBlock(rows, META_METRICS, UI.metaMetric, "UI.metaMetric")}</details>
  ${!scope ? `<div class="section"><h2>Meta budgets</h2><span class="muted small">reminder goes to the client at ≤ ${S.budgetDaysWarn} days left</span></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th class="n">Remaining</th><th class="n">Avg daily spend</th><th class="n">Days left</th><th>Data up to</th><th></th></tr></thead><tbody>${budgets.map(({ c, b }) => `<tr><td><a href="#/client/${h(c.id)}" onclick="UI.clientTab='budget'"><b>${h(c.name)}</b></a></td><td class="n">${fmtMoney(b.remaining)}</td><td class="n">${fmtMoney(b.avgDaily)}</td><td class="n">${b.daysLeft === null ? "–" : `<span class="${b.daysLeft <= S.budgetDaysWarn ? "down" : ""}">${Math.floor(b.daysLeft)}</span>`}</td><td>${fmtDate(b.lastData)}</td><td><button class="sm" onclick="editBudget('${h(c.id)}')">+ Top-up</button></td></tr>`).join("") || '<tr><td colspan="6" class="empty">No budgets logged. Add top-ups on each client\'s Meta budget tab.</td></tr>'}</tbody></table></div>` : ""}`;
}

// ====================== HT Syndicate (our own business) ======================
// The agency's own entry in the client list has plan "Internal". It never counts as a live client;
// it holds HT Syndicate's own Meta ad account. Its page shows cash collected (Cashfree + manual payments) and our ads.
const isInternal = (c) => !!c && c.plan === "Internal";
const htsClient = () => DB.clients.find(isInternal);
function htsSlots() {
  const out = [];
  clientPays().forEach((p) => { const c = clientById(p.clientId); if (!c || isInternal(c)) return; paymentSlots(p).forEach((x) => { if (x.date) out.push({ date: x.date, amount: x.amount, method: x.method || p.method || "", client: c.name, cid: c.id, what: paymentProgram(p) }); }); });
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}
function htsCashBlock() {
  const slots = htsSlots();
  const inK = (k, g) => sum(slots.filter((x) => inPeriod(x.date, k, g)), "amount");
  const wk = periodKey(TODAY, "week"), mo = periodKey(TODAY, "month"), yr = periodKey(TODAY, "year");
  const lwk = shiftPeriod(wk, "week", -1), lmo = shiftPeriod(mo, "month", -1);
  const pays = clientPays().filter((p) => !isInternal(clientById(p.clientId)));
  const outstanding = sum(pays, (p) => paymentOutstanding(p));
  const overdue = pays.filter((p) => paymentOutstanding(p) > 0 && p.dueDate && normDate(p.dueDate) < TODAY);
  const minCf = num(S.cashfreeMinAmount === undefined || S.cashfreeMinAmount === "" ? 5000 : S.cashfreeMinAmount);
  // Same rule as the Payments page list, so both pages show the same number.
  const unmatched = DB.payments.filter((p) => cashfreeWaiting(p, minCf)).length;
  const weekKeys = lastKeys("week", 12, wk), monthKeys = lastKeys("month", 12, mo);
  const cfLine = isSheet() ? (CASHFREE ? `Cashfree is connected: the Google Sheet pulls every successful payment each hour and marks it against the client's fees.` : `Cashfree isn't connected yet. It needs CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET in Apps Script → Project settings → Script properties (never in this site).`) : `Connect the Google Sheet in Settings to pull Cashfree payments.`;
  return `<div class="section"><h2>Cash collected</h2><span class="muted small">all client payments: Cashfree and the ones added by hand</span></div>
  <div class="notice">${cfLine}${unmatched ? ` ${unmatched} Cashfree payment${unmatched > 1 ? "s" : ""} still need a client on the <a href="#/payments">Payments</a> page.` : ""} ${isSheet() ? `<button class="sm" onclick="syncCashfreeNow()">Pull from Cashfree now</button>` : ""}</div>
  <div class="tiles cc-tiles">
    ${tile("This week (so far)", fmtMoney(inK(wk, "week"), true), `last week ${fmtMoney(inK(lwk, "week"), true)}`)}
    ${tile("This month (so far)", fmtMoney(inK(mo, "month"), true), `${h(periodLabel(lmo, "month"))}: ${fmtMoney(inK(lmo, "month"), true)}`)}
    ${tile("This year", fmtMoney(inK(yr, "year"), true), `${slots.filter((x) => inPeriod(x.date, yr, "year")).length} payments`)}
    ${tile("Still to collect", fmtMoney(outstanding, true), overdue.length ? `${overdue.length} overdue · ${fmtMoney(sum(overdue, (p) => paymentOutstanding(p)), true)}` : "nothing overdue", overdue.length ? "alert" : "", "location.hash='#/payments'")}
  </div>
  <div class="cols2 cc-charts" style="margin-top:16px">
    ${barChart("Cash collected per week", weekKeys.map((k) => ({ label: periodLabel(k, "week") + (k === wk ? " (so far)" : ""), short: shortLabel(k, "week"), value: inK(k, "week"), cur: k === wk, tip: slots.filter((x) => inPeriod(x.date, k, "week")).length + " payments" })), "money", { W: 540, H: 230, labels: true })}
    ${barChart("Cash collected per month", monthKeys.map((k) => ({ label: periodLabel(k, "month") + (k === mo ? " (so far)" : ""), short: shortLabel(k, "month"), value: inK(k, "month"), cur: k === mo, tip: slots.filter((x) => inPeriod(x.date, k, "month")).length + " payments" })), "money", { W: 540, H: 230, labels: true })}
  </div>
  <details class="fold"><summary>Latest payments (${Math.min(15, slots.length)}) <span class="muted">click to open</span></summary>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Client</th><th>For</th><th>Method</th><th class="n">Amount</th></tr></thead><tbody>${slots.slice(0, 15).map((x) => `<tr><td>${fmtDate(x.date)}</td><td><a href="#/client/${h(x.cid)}" onclick="UI.clientTab='payments'"><b>${h(x.client)}</b></a></td><td>${h(x.what)}</td><td>${h(x.method)}</td><td class="n">${fmtMoney(x.amount)}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">No payments yet.</td></tr>'}</tbody></table></div></details>`;
}
function htsMetaBlock(c) {
  if (!c) return `<div class="section"><h2>Our Meta ads</h2></div><div class="notice warn">HT Syndicate isn't in the client list yet, so there's no ad account to read.</div>`;
  const acct = normAcct(c.adAccountId), err = metaErrors()[c.id];
  const daily = byClient(DB, "meta", c.id);
  const rows = UI.gran === "week" ? metaWeekRows(daily) : daily;
  const a = META_ACCOUNTS.find((x) => x.id === acct);
  const last = daily.map((r) => normDate(r.date)).sort().pop();
  const head = `<div class="section"><h2>Our Meta ads</h2><span class="muted small">${acct ? `ad account ${h(a ? a.name : acct)}${last ? ` · numbers up to ${fmtDate(last)}` : ""} · <a href="#/meta-connect">change</a>` : `<a href="#/meta-connect">link our ad account</a>`}</span></div>`;
  if (!acct) return head + `<div class="notice warn">No ad account linked to HT Syndicate. <a href="#/meta-connect">Link it on Meta integration</a>.</div>`;
  const pulled = metaToken() && metaLastPull();
  const noAccess = metaNoAccess(err) || (pulled && META_ACCOUNTS.length && !a);
  const note = noAccess
    ? `<div class="notice warn">The Meta login saved in this browser can't read this ad account, so it won't update by itself. Someone who manages it in Meta Business Settings has to add your login with at least "View performance" access, then press Pull now.${daily.length ? " The numbers below were loaded separately." : ""}</div>`
    : err ? `<div class="notice warn">Meta gave an error for this ad account: ${h(err)}</div>` : "";
  if (!daily.length) return head + note + (noAccess ? "" : `<div class="notice">No numbers yet for this ad account. ${metaToken() ? `<button class="sm" onclick="metaPull()">Pull now</button>` : `<a href="#/meta-connect">Connect Meta</a> to pull them.`}</div>`);
  return head + note + periodControls() + metricTiles(rows, META_METRICS, CC_KEYS).replace('class="tiles"', 'class="tiles cc-tiles"') + `<div style="margin-top:16px">${ccCharts(rows)}</div>`;
}
// HTS company numbers come only from the live systems (Suraj, 27 Dec: the HTS Sales Tracker sheet is no longer kept):
// marketing from Meta Ads Manager (the HT Syndicate entry's ad account), sales from GHL, cash from Cashfree.
// A deal marked Closed - Won in GHL with no Cashfree payment from that contact was paid into the bank account.
function cfDay(r) {
  const t = String((r && r.time) || "").replace(/"/g, "").trim(); if (!t) return "";
  const d = new Date(t); if (isNaN(d.getTime())) return normDate(t.slice(0, 10));
  return new Date(d.getTime() + 330 * 60e3).toISOString().slice(0, 10);
}
function cfMin() { return S.cashfreeMinAmount !== undefined && S.cashfreeMinAmount !== "" ? num(S.cashfreeMinAmount) : 5000; }
// Successful Cashfree payments: the API rows the script writes (cfapi_), plus any payment the tracker pulled into client
// payments before that table existed (same Cashfree payment id is counted once).
function cfPayments() {
  const api = (DB.hts_cashfree || []).filter((r) => /^cfapi_/.test(r.id) && String(r.status || "").toUpperCase() === "SUCCESS")
    .map((r) => ({ id: String(r.id).slice(6), date: cfDay(r), amount: cashfreeNet(r), phone: phone10(r.phone), email: "", mode: r.mode || "" }));
  const seen = {}; api.forEach((x) => (seen[x.id] = 1));
  const fromPays = [];
  (DB.payments || []).forEach((p) => {
    const m = String(p.notes || "").match(/payment (\d+)/g) || [];
    if (/^p_cf_/.test(String(p.id)) && p.kind !== "ignored" && !seen[String(p.id).slice(5)]) {
      const bits = String(p.description || "").split(" · ");
      fromPays.push({ id: String(p.id).slice(5), date: normDate(p.paidDate), amount: num(p.paidAmount || p.amount), phone: phone10(bits.find((b) => phone10(b)) || ""), email: (bits.find((b) => /@/.test(b)) || "").trim().toLowerCase(), cid: p.clientId });
    }
    paymentSlots(p).forEach((sl) => { if (/cashfree/i.test(sl.method || "") && !/^p_cf_/.test(String(p.id))) { const tag = (String(p.notes || "").match(/payment (\d+)/) || [])[1]; if (tag && seen[tag]) return; fromPays.push({ id: "slot_" + p.id + "_" + sl.date, date: normDate(sl.date), amount: num(sl.amount), cid: p.clientId }); } });
  });
  return api.concat(fromPays).filter((x) => x.date);
}
function htsWins() {
  const val = {}, contact = {};
  (DB.hts_bookings || []).forEach((b) => { if (/^ghlb_/.test(b.id)) { const k = String(b.id).slice(5); val[k] = num(b.leadValue); contact[k] = b; } });
  const pays = cfPayments().filter((x) => x.amount >= 1000), match = clientMatcher(DB);
  return (DB.hts_sales || []).filter((r) => /^ghls_/.test(r.id) && yesish(r.closed)).map((r) => {
    const k = String(r.id).slice(5), b = contact[k] || {};
    const ph = phone10(r.contact || b.phone), em = String(r.email || b.email || "").trim().toLowerCase();
    const cid = match(r.name, em);
    const cf = pays.filter((x) => (ph && x.phone === ph) || (em && x.email === em) || (cid && x.cid === cid));
    return { id: k, date: normDate(r.date), name: r.name, value: val[k] || 0, cashfree: sum(cf, "amount"), bank: !cf.length, closer: r.closer };
  });
}
function htsDaily() {
  const days = {};
  const day = (d) => days[d] || (days[d] = { id: "live_" + d, date: d, adSpend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, autoCalls: 0, callsBooked: 0, tsTaken: 0, ssBooked: 0, ssTaken: 0, offered: 0, triageNoShows: 0, salesNoShows: 0, cancelled: 0, closes: 0, revenue: 0, newCash: 0, recurring: 0, bankDeals: 0, clients: "" });
  const c = htsClient();
  (c ? byClient(DB, "meta", c.id) : []).forEach((m) => { const d = normDate(m.date); if (!isDate(d)) return; const r = day(d); r.adSpend += num(m.spend); r.impressions += num(m.impressions); r.reach += num(m.reach); r.clicks += num(m.clicks); r.leads += num(m.leads); });
  (DB.hts_bookings || []).filter((b) => /^ghlb_/.test(b.id)).forEach((b) => { const d = normDate(b.createdOn); if (isDate(d) && /appointment|hot lead|dnp|dnr|busy|no show|wrong number|setter call|qualified|nurture|closed/i.test(b.stage)) { day(d).callsBooked++; day(d).autoCalls++; } });
  (DB.hts_sales || []).filter((r) => /^ghls_/.test(r.id)).forEach((x) => { const d = normDate(x.date); if (!isDate(d)) return; const r = day(d);
    if (yesish(x.tShowed)) r.tsTaken++; else if (/^no$/i.test(x.tShowed)) r.triageNoShows++;
    if (yesish(x.sBooked)) r.ssBooked++; if (yesish(x.sShowed)) { r.ssTaken++; r.offered++; } else if (/^no$/i.test(x.sShowed)) r.salesNoShows++; });
  const min = cfMin();
  cfPayments().filter((x) => x.amount >= min).forEach((x) => { day(x.date).newCash += x.amount; });
  htsWins().forEach((w) => { if (!isDate(w.date)) return; const r = day(w.date); r.closes++; r.revenue += w.value; if (w.bank) r.bankDeals++; r.clients += (r.clients ? " | " : "") + w.name + (w.bank ? " (bank)" : ""); });
  return Object.values(days).filter((r) => r.date <= TODAY && !dailyRowBlank(r)).sort((a, b) => (a.date < b.date ? -1 : 1));
}
function htsLiveNote() {
  const wins = htsWins().filter((w) => w.bank && inPeriod(w.date, htsPeriodKey(), UI.htsGran || "month"));
  return `<div class="notice">Live from the source systems only: marketing from Meta Ads Manager, sales from GHL, cash from Cashfree (payments of ${fmtMoney(cfMin())} or more count as new cash).${wins.length ? ` <b>${wins.length} deal${wins.length > 1 ? "s" : ""}</b> marked Won in GHL this period have no Cashfree payment, so they were paid to the bank account: ${wins.map((w) => h(w.name) + " (" + fmtMoney(w.value, true) + ")").join(", ")}. Log those amounts on the client's Payments tab to count them as cash.` : ""}</div>`;
}
function htsBookings() { return preferGhlRows(DB.hts_bookings, "ghlb_"); }
function htsLeads() { return preferGhlRows(DB.hts_leads, "ghll_"); }
function htsSalesRows() { return preferGhlRows(DB.hts_sales, "ghls_"); }
function noteText(r) { return String((r && (r.last_note || r.notes || r.salesNotes || r.remarks || r.comment)) || "").trim(); }
function notesCell(kind, id, text) {
  if (!text) return '<span class="muted">No notes yet</span>';
  return `<div class="notes-preview">${h(text)}</div><button class="sm" style="margin-top:6px" onclick="openHtsNoteDrawer('${h(kind)}','${h(id)}')">Read full notes</button>`;
}
function openHtsNoteDrawer(kind, id) {
  const rows = kind === "sale" ? htsSalesRows() : kind === "lead" ? htsLeads() : htsBookings();
  const x = rows.find((r) => r.id === id); if (!x) return;
  const title = x.name || x.contact || x.opportunity || "Notes";
  const meta = [x.stage || x.outcome, x.assigned || x.closer, x.updatedOn || x.date || x.submittedAt].filter(Boolean).join(" · ");
  const full = [x.notes, x.salesNotes, x.loopingNotes, x.remarks, x.last_note, x.comment].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join("\n\n");
  const bg = document.getElementById("drawer");
  bg.hidden = false;
  bg.innerHTML = `<div class="drawer"><button class="sm close" onclick="closeDrawer()">Close</button>
    <p class="muted small">${h(meta)}</p>
    <h2>${h(title)}</h2>
    <div class="pre" style="margin-top:12px">${h(full || "No notes yet.")}</div></div>`;
  bg.onclick = (e) => { if (e.target === bg) closeDrawer(); };
}
function fmtSyncAt(s) { return s ? h(s) : "never"; }
function sourceChip(ok, label, detail) {
  return `<div class="src-chip ${ok ? "ok" : "off"}"><b>${h(label)}</b><span>${detail}</span></div>`;
}
function htsSourceBar() {
  const sheetOn = isSheet();
  const ghlOk = sheetOn && GHL;
  return `<div class="src-bar">
    <div class="src-head"><div><b>Data Sources & Auto-Sync Status</b><div class="muted small">Sales from GHL, cash from Cashfree, marketing from Meta Ads Manager. Synced automatically every hour.</div>${((LAST_SYNC.errors || {}).errors || []).length ? `<div class="small down" style="margin-top:4px">Last automatic run (${h(fmtSyncAt(LAST_SYNC.errors.at))}) reported: ${LAST_SYNC.errors.errors.map(h).join(" · ")}</div>` : ""}</div>
      <div class="row"><button class="primary sm" onclick="syncAllNow()">Sync All Now</button><a class="btn sm" href="#/settings" onclick="UI.filters.stab='connect'">Settings</a></div></div>
    <div class="src-grid">
      ${sourceChip(ghlOk, "GHL (Sales, Setting & Closing + Notes)", ghlOk ? `Connected · last sync ${fmtSyncAt(LAST_SYNC.ghl)}` : sheetOn ? "Add GHL_API_TOKEN in Settings" : "Connect the Google Sheet")}
      ${(() => { const c = htsClient(), last = c ? byClient(DB, "meta", c.id).map((r) => normDate(r.date)).sort().pop() : ""; const ok = !!(c && c.adAccountId); return sourceChip(ok && !!last, "Meta Ads Manager" + (c && c.adAccountId ? " (" + c.adAccountId + ")" : ""), ok ? (last ? `Spend and leads up to ${fmtDate(last)} · <a href="#/meta">Meta Command Centre</a>` : `No numbers yet · <a href="#/meta">pull on Meta Command Centre</a>`) : `<a href="#/meta-connect">Link HT Syndicate's ad account</a>`); })()}
      ${sourceChip(sheetOn && CASHFREE && !LAST_SYNC.cashfreeError, "Cashfree", sheetOn && CASHFREE ? `${LAST_SYNC.cashfreeError ? "Last pull failed" : "Connected"} · last sync ${fmtSyncAt(LAST_SYNC.cashfree)}` : sheetOn ? "Add Cashfree keys in Script properties" : "Connect the Google Sheet")}
    </div>
  </div>`;
}
function outdatedScriptBanner() {
  if (!SCRIPT_OUTDATED) return "";
  return `<div class="notice warn script-banner"><b>The connected Apps Script is outdated.</b> The live HTS page needs the new Code.gs before GHL, Meta and date parsing work.
    <ol><li>Open the Delivery Tracker Sheet → Extensions → Apps Script. Delete the old code and paste the new <code>delivery-tracker/apps-script/Code.gs</code>.</li>
    <li>Deploy → Manage deployments → pencil → Version: <b>New version</b> → Deploy. The web app URL stays the same.</li>
    <li>Run <b>setup</b> once (it keeps your data and passcode) so the hourly GHL, Meta and Cashfree jobs are scheduled.</li></ol></div>`;
}
function htsPeriodKey() {
  const g = UI.htsGran || "month";
  const curK = g === "day" ? TODAY : periodKey(TODAY, g);
  if (UI.htsPeriod && (g === "day" ? isDate(UI.htsPeriod) : periodKey(periodRange(UI.htsPeriod, g)[0], g) === UI.htsPeriod) && UI.htsPeriod <= curK) return UI.htsPeriod;
  return g === "day" ? (htsDaily().map((r) => r.date).sort().pop() || TODAY) : curK;
}
function htsPeriodControls() {
  const g = UI.htsGran || "month", sel = htsPeriodKey();
  const keys = g === "day" ? [...new Set(htsDaily().map((r) => r.date))].sort().reverse() : lastKeys(g, g === "month" ? 12 : 16).reverse();
  return `<div class="filters">
    <div class="seg">${[["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"]].map(([v, l]) => `<button class="${g === v ? "on" : ""}" onclick="UI.htsGran='${v}';UI.htsPeriod=null;rerender()">${l}</button>`).join("")}</div>
    <select onchange="UI.htsPeriod=this.value;rerender()">${keys.map((k) => `<option value="${k}" ${k === sel ? "selected" : ""}>${g === "day" ? fmtDate(k) : h(periodLabel(k, g))}</option>`).join("")}</select>
  </div>`;
}
function ownerLine(ids) { return ids.map((id) => userLabel(S.users, id)).join(" · "); }
function funnelBlock(f) {
  const steps = [
    ["Ad spend", f.adSpend, "money"], ["Impressions", f.impressions, "int"], ["Clicks", f.clicks, "int"], ["Leads", f.leads, "int"],
    ["GHL opt-ins", htsLeads().filter((r) => /^ghll_/.test(r.id) && inPeriod(normDate(r.submittedAt), htsPeriodKey(), UI.htsGran || "month")).length, "int"], ["Auto T calls", f.autoCalls, "int"], ["Total calls booked", f.callsBooked, "int"],
    ["TS taken", f.tsTaken, "int"], ["SS booked", f.ssBooked, "int"], ["SS taken", f.ssTaken, "int"], ["Offered", f.offered, "int"],
    ["Closes", f.closes, "int"], ["Revenue booked", f.revenue, "money"], ["New cash", f.newCash, "money"], ["Recurring cash", f.recurring, "money"],
  ];
  const countMax = Math.max(1, ...steps.filter((s) => s[2] !== "money").map((s) => num(s[1])));
  const barW = (v, fmt) => {
    if (fmt === "money") return Math.min(100, (num(v) / Math.max(f.revenue, f.adSpend, 1)) * 100);
    return Math.min(100, (Math.log10(num(v) + 1) / Math.log10(countMax + 1)) * 100);
  };
  return `<div class="card"><h3>Funnel · ${h(UI.htsGran === "day" ? fmtDate(htsPeriodKey()) : periodLabel(htsPeriodKey(), UI.htsGran))}</h3>
    <div class="funnel">${steps.map(([lab, v, fmt]) => `<div class="step"><span>${lab}</span><div class="bar"><i style="width:${barW(v, fmt)}%"></i></div><b>${fmt === "money" ? fmtMoney(v, true) : fmtVal(v, "int")}</b></div>`).join("")}</div>
    <div class="tiles" style="margin-top:14px">${tile("ROAS", f.roas === null ? "–" : f.roas.toFixed(2) + "x")}${tile("Cash ROAS", f.cashRoas === null ? "–" : f.cashRoas.toFixed(2) + "x")}${tile("CPL", f.cpl === null ? "–" : fmtMoney(f.cpl))}${tile("CPA", f.cpa === null ? "–" : fmtMoney(f.cpa))}</div></div>`;
}
function pageHTS() {
  const view = UI.htsView || "exec";
  const g = UI.htsGran || "month", sel = htsPeriodKey();
  const rows = dailyInPeriod(htsDaily(), sel, g);
  const f = funnelFromDaily(rows);
  const sales = htsSalesRows().filter((r) => inPeriod(sheetSerialToDate(r.date) || r.date, sel, g) || g === "month" && String(r.date).slice(0, 7) === sel);
  const leads = htsLeads();
  const ls = leadStats(leads);
  const cf = cashfreeStats((DB.hts_cashfree || []).filter((r) => /^cfapi_/.test(r.id)).filter((r) => { const d = cfDay(r); return d && inPeriod(d, sel, g); }));
  const sla = teamMetrics(hydratedActions(), TODAY, "");
  const live = liveClients();
  const stalled = live.filter((c) => launchInfo(DB, c, TODAY, S).stalled);
  const held = DB.calls.filter((c) => c.status === "held").length;
  const views = [["exec", "Executive"], ["marketing", "Marketing & Ads"], ["setting", "Setting & Triage"], ["sales", "Sales & Closing"], ["finance", "Finance & Collections"], ["delivery", "Delivery & Coaching"], ["practice", "Call Analyser"], ["ops", "Ops & Tech"]];
  const c = htsClient();
  const empty = false;
  let body = "";
  if (view === "exec") {
    body = `${htsPeriodControls()}
    <div class="tiles cc-tiles">${tile("Ad spend", fmtMoney(f.adSpend, true))}${tile("Leads", fmtVal(f.leads, "int"), f.cpl ? "CPL " + fmtMoney(f.cpl) : "")}${tile("Closes", f.closes, f.closeRate === null ? "" : Math.round(f.closeRate * 100) + "% close rate")}${tile("Revenue booked", fmtMoney(f.revenue, true))}${tile("New cash", fmtMoney(f.newCash, true))}${tile("Recurring", fmtMoney(f.recurring, true))}${tile("ROAS", f.roas === null ? "–" : f.roas.toFixed(2) + "x")}${tile("Cash ROAS", f.cashRoas === null ? "–" : f.cashRoas.toFixed(2) + "x")}</div>
    <div style="margin-top:16px">${funnelBlock(f)}</div>
    <div class="section"><h2>Functions</h2><span class="muted small">exact numbers and the owner accountable</span></div>
    <div class="fn-grid">${HTS_FUNCTIONS.map((fn) => `<div class="fn-card" onclick="UI.htsView='${fn.key}';rerender()"><h3>${h(fn.label)}</h3><div class="who">${h(ownerLine(fn.owners))}</div><div class="small muted">Open function view →</div></div>`).join("")}</div>`;
  } else if (view === "marketing") {
    body = `${htsPeriodControls()}<p class="sub">Owner: ${h(ownerLine(["USR-003"]))}</p>
    <div class="tiles">${tile("Ad spend", fmtMoney(f.adSpend, true))}${tile("Impressions", fmtVal(f.impressions, "int"))}${tile("Reach", fmtVal(f.reach, "int"))}${tile("Clicks", fmtVal(f.clicks, "int"))}${tile("CPC", f.cpc === null ? "–" : fmtMoney(f.cpc))}${tile("Leads", f.leads)}${tile("CPL", f.cpl === null ? "–" : fmtMoney(f.cpl))}${tile("LP conversion", f.lpConv === null ? "–" : (f.lpConv * 100).toFixed(1) + "%")}${tile("Auto T calls", f.autoCalls)}${tile("Cost / auto call", f.costPerAuto === null ? "–" : fmtMoney(f.costPerAuto))}</div>
    ${htsMetaBlock(c)}`;
  } else if (view === "setting") {
    body = `${htsPeriodControls()}<p class="sub">Owner: ${h(ownerLine(["USR-007"]))}</p>
    <div class="tiles">${tile("Calls booked", f.callsBooked)}${tile("Cost / call", f.costPerCall === null ? "–" : fmtMoney(f.costPerCall))}${tile("Contacted", ls.contactedPct === null ? "–" : Math.round(ls.contactedPct * 100) + "%", ls.contacted + " of " + ls.leads)}${tile("Fit / unfit", ls.fit + " / " + ls.unfit)}${tile("TS taken", f.tsTaken)}${tile("Triage no-shows", f.triageNoShows)}${tile("Triage show rate", f.triageShow === null ? "–" : Math.round(f.triageShow * 100) + "%")}${tile("SS booked", f.ssBooked)}</div>
    <div class="section"><h2>Pipeline stages</h2></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Stage</th><th class="n">Opportunities</th></tr></thead><tbody>${bookingStages(htsBookings()).map((x) => `<tr><td>${h(x.name)}</td><td class="n">${x.n}</td></tr>`).join("") || '<tr><td colspan="2" class="empty">No booking rows yet.</td></tr>'}</tbody></table></div>
    <div class="section"><h2>Setter notes</h2><span class="muted small">2-line preview · open the drawer for the full GHL note</span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Lead</th><th>Stage</th><th>Assigned</th><th>Notes</th></tr></thead><tbody>${htsBookings().slice(0, 40).map((x) => `<tr><td><b>${h(x.contact || x.opportunity)}</b><div class="muted small">${h(x.updatedOn || x.createdOn || "")}</div></td><td>${h(x.stage)}</td><td>${h(x.assigned || "–")}</td><td>${notesCell("booking", x.id, noteText(x))}</td></tr>`).join("") || '<tr><td colspan="4" class="empty">No setter rows yet.</td></tr>'}</tbody></table></div>`;
  } else if (view === "sales") {
    const br = closerBreakdown(sales.length ? sales : htsSalesRows());
    const saleRows = (sales.length ? sales : htsSalesRows()).slice(0, 40);
    body = `${htsPeriodControls()}<p class="sub">Owners: ${h(ownerLine(["USR-001", "USR-005", "USR-006"]))}</p>
    <div class="tiles">${tile("SS booked", f.ssBooked)}${tile("SS taken", f.ssTaken)}${tile("Sales show rate", f.salesShow === null ? "–" : Math.round(f.salesShow * 100) + "%")}${tile("Offered", f.offered)}${tile("Sales no-shows", f.salesNoShows)}${tile("Cancelled", f.cancelled)}${tile("Closes", f.closes)}${tile("Close rate", f.closeRate === null ? "–" : Math.round(f.closeRate * 100) + "%")}${tile("CPA", f.cpa === null ? "–" : fmtMoney(f.cpa))}${tile("Revenue booked", fmtMoney(f.revenue, true))}</div>
    <div class="section"><h2>Per closer</h2></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Closer</th><th class="n">Calls</th><th class="n">Showed</th><th class="n">Closes</th><th class="n">Close rate</th></tr></thead><tbody>${br.map((x) => `<tr><td>${h(x.closer)}</td><td class="n">${x.calls}</td><td class="n">${x.showed}</td><td class="n">${x.closes}</td><td class="n">${x.closeRate === null ? "–" : Math.round(x.closeRate * 100) + "%"}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">No sales-call rows yet.</td></tr>'}</tbody></table></div>
    <div class="section"><h2>Closer notes</h2><span class="muted small">2-line preview · open the drawer for the full GHL note</span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Prospect</th><th>Closer</th><th>Outcome</th><th>Notes</th></tr></thead><tbody>${saleRows.map((x) => `<tr><td><b>${h(x.name)}</b><div class="muted small">${h(sheetSerialToDate(x.date) || x.date || "")}</div></td><td>${h(x.closer || "–")}</td><td>${h(x.outcome || (yesish(x.closed) ? "Closed" : "Open"))}</td><td>${notesCell("sale", x.id, noteText(x))}</td></tr>`).join("") || '<tr><td colspan="4" class="empty">No closer rows yet.</td></tr>'}</tbody></table></div>`;
  } else if (view === "finance") {
    body = `${htsPeriodControls()}<p class="sub">Owner: ${h(ownerLine(["USR-008"]))}</p>
    <div class="tiles">${tile("Revenue booked", fmtMoney(f.revenue, true))}${tile("New cash", fmtMoney(f.newCash, true))}${tile("Recurring cash", fmtMoney(f.recurring, true))}${tile("Collection %", f.collectionRate === null ? "–" : Math.round(f.collectionRate * 100) + "%")}${tile("ROAS", f.roas === null ? "–" : f.roas.toFixed(2) + "x")}${tile("Cash ROAS", f.cashRoas === null ? "–" : f.cashRoas.toFixed(2) + "x")}${tile("Cashfree success", cf.success, fmtMoney(cf.successAmt, true))}${tile("Failed / refunded", (cf.failed + cf.refunded), cf.failed + " failed · " + cf.refunded + " refunded")}</div>
    ${htsCashBlock()}`;
  } else if (view === "delivery") {
    body = `<p class="sub">Owner: ${h(ownerLine(["USR-002"]))}</p>
    <div class="tiles">${tile("Active clients", live.length)}${tile("Pre-launch >14 days", stalled.length, "", stalled.length ? "alert" : "")}${tile("Review calls held", held)}${tile("Open actions", sla.open)}</div>
    <div class="section"><h2>Bottlenecks</h2></div>
    <div class="tiles">${BOTTLENECKS.map((b) => tile(b.label, live.filter((c) => { const li = launchInfo(DB, c, TODAY, S); return li.preLaunch && li.bottleneck.key === b.key; }).length)).join("")}</div>
    ${groupPracticeBlock()}`;
  } else if (view === "practice") {
    body = `<p class="sub">Owner: ${h(ownerLine(["USR-002"]))} · Client practice on the <a href="${CALL_ANALYSER_URL}" target="_blank" rel="noopener">Sales Call Analyser</a></p>
    ${groupPracticeBlock()}`;
  } else {
    body = `<p class="sub">Owner: ${h(ownerLine(["USR-004"]))}</p>
    ${metricTilesTeam(sla)}

    <div class="notice" style="margin-top:12px"><b>Call Analyser access.</b> Each client signs in with their own email and unique access code from their Sales Practice card. The Call Analyser checks <code>checkClientAccess</code> on this Sheet's web app (no team password). When a client is paused, cancelled or churned, the next check returns <code>allowed: false</code> and access drops with no extra work. Practice rows land in <code>call_analyser_logs</code> through <code>logCallAnalyser</code>.</div>`;
  }
  return `<div class="head"><div><h1>HTSyndicate</h1><p class="sub">Company executive view across ads, setting, sales, cash, delivery and team SLA. Amounts in ₹.</p></div><div class="row"><button class="primary" onclick="syncAllNow()">Sync All Now</button>${c ? `<button onclick="editClient('${h(c.id)}')">Edit HT Syndicate entry</button>` : ""}${empty ? `<button class="primary" onclick="loadSalesSample()">Load sales sample</button>` : ""}<a class="btn" href="#/settings" onclick="UI.filters.stab='connect'">Settings</a></div></div>${htsLiveNote()}
  ${outdatedScriptBanner()}
  ${htsSourceBar()}
  ${empty ? `<div class="notice warn">No HTS Sales Tracker rows yet. Load sample data, or connect the Sheet and pull Pawan's tracker.</div>` : ""}
  <div class="chips">${views.map(([v, l]) => `<button class="${view === v ? "on" : ""}" onclick="UI.htsView='${v}';rerender()">${l}</button>`).join("")}</div>
  ${body}`;
}
async function loadSalesSample() {
  const pack = sampleSalesTracker();
  for (const t of Object.keys(pack)) await saveRecs(t, pack[t]);
  toast("HTS Sales Tracker sample loaded"); rerender();
}
async function syncSalesNow() {
  toast("Pulling HTS Sales Tracker…", false, true);
  try { const r = await api({ action: "syncSales" }); await loadAll(); rerender(); toast(r.result.error || `Synced ${r.result.rows || 0} sales-tracker rows`, !!r.result.error); }
  catch (e) { if (/unknown action/i.test(e.message)) SCRIPT_OUTDATED = true; toast(/unknown action/i.test(e.message) ? "Paste the new Code.gs and deploy a new version, then run setup." : e.message, true); rerender(); }
}
async function syncAllNow() {
  if (!isSheet()) return toast("Connect the Google Sheet first, then Sync All Now can pull GHL, Meta and Cashfree.", true);
  toast("Syncing GHL, Meta Ads and Cashfree…", false, true);
  try {
    const r = await api({ action: "syncAllSources" });
    await loadAll(); rerender();
    const x = r.result || {};
    const bits = [];
    if (x.ghl) bits.push(x.ghl.error ? "GHL: " + x.ghl.error : `GHL ${x.ghl.opportunities || 0} opportunities`);
    if (x.meta) bits.push(x.meta.error ? "Meta: " + x.meta.error : `Meta ${x.meta.rows || 0} days`);
    if (x.cashfree && !x.cashfree.error) bits.push(x.cashfree.skipped ? "Cashfree is up to date" : `Cashfree ${x.cashfree.payments || 0} payments`);
    toast((x.errors && x.errors.length ? x.errors.join(" · ") : bits.join(" · ")) || "Sync finished", !!(x.errors && x.errors.length));
  } catch (e) {
    if (/unknown action/i.test(e.message)) { SCRIPT_OUTDATED = true; rerender(); return toast("The Sheet is still running the old script. Paste the new Code.gs, deploy a New version, then run setup.", true); }
    toast(e.message, true);
  }
}

// ====================== Results (client business performance) ======================
function pageResults() {
  const scope = UI.filters.perfScope || "";
  const rows = effectivePerformance(DB, scope || null);
  const g = UI.gran, sel = selectedPeriod();
  const deals = dealRows(scope), inSel = deals.filter((r) => inPeriod(r.date, sel, g));
  const showAll = !!UI.dealsAll, list = showAll ? deals : inSel;
  return `<div class="head"><div><h1>Client results</h1><p class="sub">Every deal our clients closed, plus ad spend, leads, sales, revenue and cash collected from weekly numbers and review calls. Ad spend falls back to Meta data.</p></div><div class="row">${scopeSelect("perfScope")}<button class="primary sm" onclick="editDeal('${h(scope)}')">+ Add deal</button>${scope ? `<button class="sm" onclick="editPerf('${h(scope)}')">+ Add week</button>` : ""}</div></div>
  ${periodControls()}${metricTiles(rows, PERF_METRICS)}
  <div class="section"><h2>Day by day · last 30 days</h2><span class="muted small">deals closed per day${scope ? "" : ", all clients"}</span></div>
  ${dailyWins(deals)}
  <div class="section"><h2>Deals closed · ${showAll ? "all time" : h(periodLabel(sel, g))}</h2><div class="seg"><button class="${showAll ? "" : "on"}" onclick="UI.dealsAll=false;rerender()">This period</button><button class="${showAll ? "on" : ""}" onclick="UI.dealsAll=true;rerender()">All time</button></div></div>
  ${dealSummary(list)}${dealTable(list, !scope)}
  ${scope ? "" : dealLeaderboard(deals)}
  ${trendBlock(rows, PERF_METRICS, UI.perfMetric, "UI.perfMetric", { perClient: !scope })}`;
}

// ====================== Deals (client wins) ======================
// One row per closed deal in the performance table (id "deal_…"): weekStart = the deal date, sales 1 if it counts as a
// close, revenue = deal value, cash = amount received, notes = "Type · note". See effectivePerformance in logic.js.
function dealRows(scope) {
  return (DB.performance || []).filter((r) => isDealRow(r) && (!scope || r.clientId === scope)).map((r) => Object.assign({}, r, { date: normDate(r.weekStart) }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(a.id).localeCompare(String(b.id))));
}
// Deal value counts only posts counted as a close, so a part payment or a repeat post doesn't add the same deal twice.
const dealValue = (r) => (num(r.sales) > 0 ? num(r.revenue) : 0);
const DEAL_BADGE = { "New close": "green", Renewal: "gold", Upsell: "gold", "Part payment": "navy", Unclear: "amber" };
function dealTypeBadge(r) { const t = dealType(r); return `<span class="badge ${DEAL_BADGE[t] || ""}">${h(t)}</span>`; }
function dealSummary(list) {
  const closes = list.filter((r) => num(r.sales) > 0), clients = new Set(closes.map((r) => r.clientId));
  return `<div class="tiles">${tile("Deals closed", closes.length, `${list.length - closes.length} other posts (part payments, unclear)`)}${tile("Clients with a close", clients.size)}${tile("Deal value posted", fmtMoney(sum(list, dealValue), true), `${closes.filter((r) => num(r.revenue)).length} of ${closes.length} closes gave an amount`)}${tile("Amount received posted", fmtMoney(sum(list, (r) => num(r.cash)), true), `${list.filter((r) => num(r.cash)).length} posts gave an amount`)}</div>`;
}
function dealTable(list, showClient) {
  const st = sortState("deals", "date", -1);
  const rows = sortRows(list, st, { date: (r) => r.date, client: (r) => String(clientName(r.clientId)).toLowerCase(), type: (r) => dealType(r), value: (r) => num(r.revenue) || null, cash: (r) => num(r.cash) || null });
  const { rows: page, pager } = pageSlice("deals", rows);
  const th = (k, l, cls, fd) => sortTh("deals", st, k, l, cls, fd);
  return `<div class="tbl-wrap"><table class="t deals-t"><thead><tr>${th("date", "Date", "", -1)}${showClient ? th("client", "Client") : ""}${th("type", "Type")}<th>Counted</th>${th("value", "Deal value", "n", -1)}${th("cash", "Received", "n", -1)}<th>Note</th><th></th></tr></thead><tbody>${page.length ? page.map((r) => `<tr><td style="white-space:nowrap">${fmtDate(r.date)}</td>${showClient ? `<td><a href="#/client/${h(r.clientId)}" onclick="UI.clientTab='results'"><b>${h(clientName(r.clientId))}</b></a>${leftProgram(clientById(r.clientId) || {}) ? ' <span class="badge">Archived</span>' : ""}</td>` : ""}<td>${dealTypeBadge(r)}</td><td>${num(r.sales) > 0 ? '<span class="up">Close</span>' : '<span class="muted">–</span>'}</td><td class="n">${num(r.revenue) ? `<span class="${num(r.sales) > 0 ? "" : "muted"}" ${num(r.sales) > 0 ? "" : 'title="Not counted in the totals: not a counted close"'}>${fmtMoney(num(r.revenue))}</span>` : '<span class="muted">–</span>'}</td><td class="n">${num(r.cash) ? fmtMoney(num(r.cash)) : '<span class="muted">–</span>'}</td><td class="small" style="min-width:200px">${h(dealNote(r))}</td><td><button class="sm" onclick="editDeal('${h(r.clientId)}','${h(r.id)}')">Edit</button></td></tr>`).join("") : `<tr><td colspan="${showClient ? 8 : 7}" class="empty">No deals in this period.</td></tr>`}</tbody></table></div>${pager}`;
}
// Closes and deal value per day for the last 30 days (today included).
function dailyWins(deals) {
  const days = []; for (let i = 29; i >= 0; i--) days.push(addDays(TODAY, -i));
  const by = {}; deals.forEach((r) => { (by[r.date] = by[r.date] || []).push(r); });
  const pts = (f, val) => days.map((d) => { const rs = by[d] || []; const p = d.split("-"); return { label: fmtDate(d), short: +p[2] + "/" + +p[1], value: val(rs), cur: d === TODAY, tip: rs.length ? rs.map((r) => clientName(r.clientId) + (num(r.revenue) ? " " + fmtMoney(num(r.revenue), true) : "")).join(", ") : "" }; });
  const n30 = days.reduce((a, d) => a + (by[d] || []).filter((r) => num(r.sales) > 0).length, 0);
  if (!deals.some((r) => r.date >= days[0])) return `<p class="muted small">No deals in the last 30 days.</p>`;
  return `<div class="cols2">${barChart("Deals closed per day", pts("int", (rs) => rs.filter((r) => num(r.sales) > 0).length), "int", { labels: true, sub: `${n30} closes in 30 days` })}${barChart("Deal value posted per day", pts("money", (rs) => sum(rs, dealValue)), "money", { labels: true })}</div>`;
}
function dealLeaderboard(deals) {
  const by = {}; deals.forEach((r) => (by[r.clientId] = by[r.clientId] || []).push(r));
  const list = Object.keys(by).map((id) => { const rs = by[id]; return { id, closes: rs.filter((r) => num(r.sales) > 0).length, value: sum(rs, dealValue), cash: sum(rs, (r) => num(r.cash)), first: rs[rs.length - 1].date, last: rs[0].date }; }).sort((a, b) => b.closes - a.closes || b.value - a.value);
  if (!list.length) return "";
  return `<details class="fold"><summary>Every client, all time <span class="muted">${list.length} clients · closes, amounts posted, first and last deal · click to open</span></summary>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th class="n">Closes</th><th class="n">Deal value posted</th><th class="n">Received posted</th><th>First deal</th><th>Last deal</th></tr></thead><tbody>${list.map((x) => `<tr class="click" onclick="UI.clientTab='results';location.hash='#/client/${h(x.id)}'"><td><b>${h(clientName(x.id))}</b>${leftProgram(clientById(x.id) || {}) ? ' <span class="badge">Archived</span>' : ""}</td><td class="n"><b>${x.closes}</b></td><td class="n">${x.value ? fmtMoney(x.value) : "–"}</td><td class="n">${x.cash ? fmtMoney(x.cash) : "–"}</td><td>${fmtDate(x.first)}</td><td>${fmtDate(x.last)}</td></tr>`).join("")}</tbody>
  <tfoot><tr><td>All clients</td><td class="n">${sum(list, "closes")}</td><td class="n">${fmtMoney(sum(list, "value"))}</td><td class="n">${fmtMoney(sum(list, "cash"))}</td><td></td><td></td></tr></tfoot></table></div></details>`;
}
function editDeal(cid, id) {
  const x = id ? DB.performance.find((r) => r.id === id) : null;
  const fields = [
    { k: "date", label: "Date the deal was closed or posted", type: "date", req: 1 },
    { k: "type", label: "Type", type: "select", options: DEAL_TYPES },
    { k: "counted", label: "Count it as a closed deal", type: "checkbox", help: "Untick for part payments of a deal already counted, summaries or unclear posts" },
    { k: "revenue", label: "Deal value (" + cur() + ")", type: "number", help: "Blank if the client didn't say" },
    { k: "cash", label: "Amount received (" + cur() + ")", type: "number", help: "Blank if the client didn't say" },
    { k: "note", label: "Note", type: "textarea", rows: 2 },
  ];
  if (!cid) fields.unshift({ k: "clientId", label: "Client", type: "select", options: clientOptions(), req: 1 });
  const vals = x ? { date: normDate(x.weekStart), type: dealType(x), counted: num(x.sales) > 0, revenue: x.revenue, cash: x.cash, note: dealNote(x) } : { date: TODAY, type: "New close", counted: true };
  openForm(x ? "Edit deal" : "Add a closed deal", fields, vals, async (v) => {
    const client = cid || v.clientId;
    if (!client) throw new Error("Pick a client");
    await save("performance", Object.assign({}, x || {}, {
      id: x ? x.id : uid("deal_" + client), clientId: client, weekStart: normDate(v.date), adSpend: 0, leads: "", sales: v.counted ? 1 : 0,
      revenue: v.revenue, cash: v.cash, source: (x && x.source) || "manual deal", notes: v.type + (v.note ? " · " + v.note : ""),
    }));
  }, x ? { danger: "Delete deal", onDelete: () => remove("performance", x.id) } : {});
}

// ====================== Review calls (macro) ======================
function pageCalls() {
  const g = UI.gran, sel = selectedPeriod();
  const scope = UI.filters.callScope || "";
  const all = DB.calls.filter((c) => !scope || c.clientId === scope);
  const inSel = all.filter((c) => inPeriod(c.date, sel, g)).sort((a, b) => (normDate(a.date) < normDate(b.date) ? 1 : -1));
  const cnt = (arr, s) => arr.filter((x) => x.status === s).length;
  const perClient = liveClients().filter((c) => !scope || c.id === scope).map((c) => {
    const cs = all.filter((x) => x.clientId === c.id);
    const weeks = lastKeys("week", 8, shiftPeriod(weekStart(TODAY), "week", -1)).filter((w) => !c.startDate || w >= weekStart(c.startDate));
    const gaps = weeks.filter((w) => !cs.some((x) => weekStart(normDate(x.date)) === w)).length;
    const last = cs.filter((x) => x.status === "held").map((x) => normDate(x.date)).sort().pop();
    return { c, held: cnt(cs, "held"), us: cnt(cs, "missed_us"), cl: cnt(cs, "noshow_client"), gaps, weeks: weeks.length, last };
  });
  const open = DB.actions.filter((a) => !truthy(a.done) && (!scope || a.clientId === scope)).sort((a, b) => String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")));
  const done = inSel.filter((x) => x.status !== "scheduled");
  return `<div class="head"><div><h1>Weekly review calls</h1><p class="sub">Every review call, what was discussed, action items, and why a call didn't happen.</p></div><div class="row">${scopeSelect("callScope")}<button class="primary" onclick="editCall('${h(scope || (DB.clients[0] || {}).id || "")}')">+ Log review call</button></div></div>
  ${periodControls()}
  <div class="tiles">${tile("Calls logged", inSel.length)}${tile("Held", cnt(inSel, "held"))}${tile("Missed: our side", cnt(inSel, "missed_us"), "we cancelled / didn't show", cnt(inSel, "missed_us") ? "alert" : "")}${tile("Client no-show", cnt(inSel, "noshow_client"), "", cnt(inSel, "noshow_client") ? "warnt" : "")}${tile("Rescheduled", cnt(inSel, "rescheduled"))}${tile("Show rate", done.length ? Math.round((cnt(inSel, "held") / done.length) * 100) + "%" : "–")}${tile("Open action items", open.length)}</div>
  <div class="section"><h2>Calls · ${h(periodLabel(sel, g))}</h2></div>${callRows(inSel, true)}
  <div class="section"><h2>Open action items</h2></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th></th><th>Action</th><th>Client</th><th>Owner</th><th>Due</th></tr></thead><tbody>${open.map((a) => `<tr><td><input type="checkbox" onchange="toggleAction('${h(a.id)}',this.checked)"></td><td>${h(a.text)}</td><td><a href="#/client/${h(a.clientId)}">${h(clientName(a.clientId))}</a></td><td>${h(a.owner)}</td><td class="${a.dueDate && normDate(a.dueDate) < TODAY ? "down" : ""}">${fmtDate(a.dueDate) || "–"}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">No open action items.</td></tr>'}</tbody></table></div>
  <details class="fold"><summary>Per client, all time <span class="muted">"weeks without a call" looks at the last 8 full weeks · click to open</span></summary>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th class="n">Held</th><th class="n">Missed: our side</th><th class="n">Client no-show</th><th class="n">Weeks without a call logged</th><th>Last held call</th></tr></thead><tbody>${perClient.map((x) => `<tr class="click" onclick="UI.clientTab='calls';location.hash='#/client/${h(x.c.id)}'"><td><b>${h(x.c.name)}</b></td><td class="n">${x.held}</td><td class="n ${x.us ? "down" : ""}">${x.us}</td><td class="n">${x.cl}</td><td class="n ${x.gaps ? "down" : ""}">${x.gaps} of ${x.weeks}</td><td>${x.last ? fmtDate(x.last) : "–"}</td></tr>`).join("") || '<tr><td colspan="6" class="empty">No live clients.</td></tr>'}</tbody></table></div></details>`;
}

// ====================== Attendance ======================
const groupTypes = () => (S.sessionTypes || []).filter((t) => !truthyStr(t.oneToOne));
function typeLabel(k) { const t = (S.sessionTypes || []).find((x) => x.key === k); return t ? t.label : k; }
function pctCell(st) { if (!st.expected) return '<span class="muted">–</span>'; const p = Math.round(st.pct * 100); return `<b class="${p < 50 ? "down" : p >= 80 ? "up" : ""}">${p}%</b> <span class="muted small">${st.attended}/${st.expected}</span>`; }
function pageAttendance() {
  const g = UI.gran, sel = selectedPeriod(); const [from, to] = periodRange(sel, g);
  const types = groupTypes();
  const live = DB.clients.filter((c) => !leftProgram(c));
  const rows = live.map((c) => { const o = { c }; types.forEach((t) => (o[t.key] = attendanceStats(DB, c, t.key, from, to))); const calls = byClient(DB, "calls", c.id).filter((x) => normDate(x.date) >= from && normDate(x.date) <= to); o.rev = { held: calls.filter((x) => x.status === "held").length, ns: calls.filter((x) => x.status === "noshow_client").length, us: calls.filter((x) => x.status === "missed_us").length }; return o; })
    .filter((o) => types.some((t) => o[t.key].expected) || o.rev.held + o.rev.ns + o.rev.us)
    .sort((a, b) => num(a[types[0] && types[0].key] && a[types[0].key].pct) - num(b[types[0] && types[0].key] && b[types[0].key].pct));
  const ses = DB.sessions.filter((x) => normDate(x.date) >= from && normDate(x.date) <= to).sort((a, b) => (normDate(a.date) < normDate(b.date) ? 1 : -1));
  const teamNames = (S.team || []).map((t) => normName(t.name));
  return `<div class="head"><div><h1>Attendance</h1><p class="sub">Who turns up to the live calls, mock call rooms and weekly 1:1s. ${isSheet() ? (ZOOM ? "Pulled from Zoom every 3 hours: every meeting on the account is checked and sorted by the rules in Settings → Attendance. 1:1s show up as held review calls." : "Add the Zoom keys to the Apps Script to pull this automatically.") : "Connect the Google Sheet to pull this from Zoom automatically."}</p></div><div class="row"><button onclick="syncZoomNow()">${ic("refresh")}Pull from Zoom</button><button class="primary" onclick="editSession('', mockTypeKey())">${ic("check")}Log mock room</button><button onclick="editSession()">${ic("plus")}Other session</button></div></div>
  ${zoomHealth()}${matchPanel()}${periodControls()}
  <div class="tiles">${types.map((t) => { const s2 = ses.filter((x) => x.type === t.key); const exp = sum(rows, (o) => o[t.key].expected), att = sum(rows, (o) => o[t.key].attended); return tile(h(t.label) + ": sessions", s2.length, exp ? `${Math.round((att / exp) * 100)}% average attendance` : "no sessions"); }).join("")}${tile("Weekly 1:1s held", sum(rows, (o) => o.rev.held), `${sum(rows, (o) => o.rev.ns)} client no-shows · ${sum(rows, (o) => o.rev.us)} missed by us`)}</div>
  <div class="section"><h2>By client · ${h(periodLabel(sel, g))}</h2><span class="muted small">lowest attendance first</span></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th>${types.map((t) => `<th class="n">${h(t.label)}</th><th class="n">Missed</th>`).join("")}<th class="n">1:1s held</th><th class="n">1:1 no-shows</th><th></th></tr></thead><tbody>${rows.map((o) => `<tr class="click" onclick="UI.clientTab='attendance';location.hash='#/client/${h(o.c.id)}'"><td><b>${h(o.c.name)}</b><div class="small muted">${h(o.c.plan)}</div></td>${types.map((t) => `<td class="n">${pctCell(o[t.key])}</td><td class="n ${o[t.key].missed ? "down" : ""}">${o[t.key].expected ? o[t.key].missed : "–"}</td>`).join("")}<td class="n">${o.rev.held}</td><td class="n ${o.rev.ns ? "down" : ""}">${o.rev.ns}</td><td><a class="btn sm" href="#/mirror/${h(o.c.id)}" onclick="event.stopPropagation()">Mirror</a></td></tr>`).join("") || `<tr><td colspan="${types.length * 2 + 4}" class="empty">No sessions in this period.</td></tr>`}</tbody></table></div>
  <details class="fold"><summary>Every session · ${h(periodLabel(sel, g))} <span class="muted">${ses.length} sessions · who joined, minutes, fix names · click to open</span></summary>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Session</th><th class="n">Clients present</th><th class="n">Expected</th><th>Who joined (names as shown in Zoom)</th><th></th></tr></thead><tbody>${ses.map((x) => { const present = DB.attendance.filter((a) => a.sessionId === x.id).length; const exp = groupTypes().some((t) => t.key === x.type) ? DB.clients.filter((c) => expectedAt(c, normDate(x.date))).length : present; const ppl = sessionPeople(x); return `<tr><td style="white-space:nowrap">${fmtDate(x.date)}</td><td>${h(typeLabel(x.type))}<div class="small muted">${h(x.title || x.source || "")}</div></td><td class="n">${present}</td><td class="n">${exp}</td><td class="small">${ppl.length ? `<details ${ppl.length <= 6 ? "open" : ""}><summary>${ppl.length} people · ${ppl.filter((r) => r.cid).length} clients</summary><table class="t" style="margin-top:6px"><tbody>${ppl.map((r) => `<tr><td>${h(r.name)}</td><td class="n muted">${r.min !== "" ? h(r.min) + " min" : ""}</td><td>${r.cid ? `<span class="badge green">${h(clientName(r.cid))}</span> <a href="javascript:void 0" class="small muted" title="Not this client? Undo the match" onclick="unmatchName('${h(r.cid)}','${h(String(r.name).replace(/'/g, ""))}')">wrong?</a>` : r.team ? `<span class="muted">${r.bot ? "notetaker" : "team"}</span>` : r.ignored ? '<span class="muted">not a client</span>' : '<span class="badge amber">not matched yet</span>'}</td></tr>`).join("")}</tbody></table></details>` : '<span class="muted">Pull from Zoom again to see the names</span>'}</td><td><button class="sm" onclick="editSession('${h(x.id)}')">Edit</button></td></tr>`; }).join("") || '<tr><td colspan="6" class="empty">No sessions in this period.</td></tr>'}</tbody></table></div></details>`;
}
// Everyone who joined a session, with minutes, matched to clients using today's names and aliases.
function sessionPeople(x) {
  const match = clientMatcher(DB), isTeam = teamMatcher(S, []);
  let list = []; try { list = JSON.parse(x.people || "[]"); } catch (e) { list = []; }
  if (!list.length) list = DB.attendance.filter((a) => a.sessionId === x.id).map((a) => [a.joinedAs || clientName(a.clientId), a.minutes, a.clientId]).concat(String(x.unmatched || "").split(",").map((u) => u.trim()).filter(Boolean).map((u) => [u, "", ""]));
  const att = {}; DB.attendance.filter((a) => a.sessionId === x.id).forEach((a) => (att[normName(a.joinedAs)] = a.clientId));
  const ign = (S.ignoreNames || []).map(normName);
  return list.map(([name, min, cid]) => {
    const ignored = ign.includes(normName(name)), team = cid === "team" || (!ignored && isTeam(name, ""));
    return { name, min: min === undefined ? "" : min, cid: team || ignored ? "" : cid || att[normName(name)] || match(name, "") || "", team, bot: BOT_RE.test(String(name || "")), ignored };
  });
}
// Assign a Zoom name to a client (or mark it "not a client"): saved as the client's other name, and every past
// session where that name was unmatched now counts as attended, so nobody has to pull again.
async function addAlias(cid, name) {
  if (!cid || !name) return;
  if (cid === "__ignore") { S.ignoreNames = (S.ignoreNames || []).concat([name]); await saveSettings(false); toast(`"${name}" hidden: not a client`); return rerender(); }
  const c = clientById(cid); if (!c) return;
  const list = String(c.aliases || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!list.includes(name)) list.push(name);
  await save("clients", Object.assign({}, c, { aliases: list.join(", ") }));
  const ses = [], att = [];
  DB.sessions.forEach((x) => {
    const un = String(x.unmatched || "").split(",").map((u) => u.trim()).filter(Boolean);
    if (!un.includes(name)) return;
    ses.push(Object.assign({}, x, { unmatched: un.filter((u) => u !== name).join(", ") }));
    if (!DB.attendance.some((a) => a.sessionId === x.id && a.clientId === c.id)) att.push({ id: "att_" + x.id + "_" + c.id, sessionId: x.id, clientId: c.id, date: normDate(x.date), type: x.type, minutes: "", joinedAs: name });
  });
  if (ses.length) await saveRecs("sessions", ses);
  if (att.length) await saveRecs("attendance", att);
  toast(`"${name}" is ${c.name}: ${att.length} past session${att.length === 1 ? "" : "s"} marked attended`); rerender();
}
// Undo a wrong match: the name stops being that client's other name, its attendance (and any 1:1 call logged
// from it) is removed, and it goes back to "not matched yet" so it can be matched properly or hidden.
async function unmatchName(cid, name) {
  const c = clientById(cid); if (!c || !name) return;
  if (!confirm(`"${name}" is not ${c.name}?\n\nThis removes the match and the sessions/1:1 calls counted for ${c.name} under this name.`)) return;
  const n = normName(name);
  const list = String(c.aliases || "").split(",").map((x) => x.trim()).filter((x) => x && normName(x) !== n);
  if (list.join(", ") !== String(c.aliases || "")) await save("clients", Object.assign({}, c, { aliases: list.join(", ") }));
  const wrong = DB.attendance.filter((a) => a.clientId === cid && normName(a.joinedAs || "") === n);
  const sids = new Set(wrong.map((a) => a.sessionId));
  const ses = [];
  DB.sessions.forEach((x) => {
    let ppl = []; try { ppl = JSON.parse(x.people || "[]"); } catch (e) { ppl = []; }
    let hit = sids.has(x.id);
    ppl.forEach((r) => { if (normName(r[0]) === n && r[2] === cid) { r[2] = ""; hit = true; } });
    if (!hit) return;
    const un = String(x.unmatched || "").split(",").map((u) => u.trim()).filter(Boolean);
    if (!un.some((u) => normName(u) === n)) un.push(name);
    ses.push(Object.assign({}, x, { people: ppl.length ? JSON.stringify(ppl) : x.people || "", unmatched: un.join(", ") }));
    sids.add(x.id);
  });
  for (const a of wrong) await remove("attendance", a.id);
  for (const k of DB.calls.filter((x) => x.clientId === cid && /^zcall_/.test(x.id) && sids.has(x.id.slice(6)))) await remove("calls", k.id);
  const oneToOne = new Set((S.sessionTypes || []).filter((t) => truthyStr(t.oneToOne)).map((t) => t.key));
  const keep = [];
  for (const x of ses) {
    if (oneToOne.has(x.type) && !DB.attendance.some((a) => a.sessionId === x.id)) await remove("sessions", x.id);
    else keep.push(x);
  }
  if (keep.length) await saveRecs("sessions", keep);
  toast(`"${name}" unmatched from ${c.name}: ${wrong.length} session${wrong.length === 1 ? "" : "s"} removed`); rerender();
}
function unmatchedNames() {
  const isTeam = teamMatcher(S, []);
  const count = {};
  DB.sessions.forEach((x) => String(x.unmatched || "").split(",").map((u) => u.trim()).filter((u) => u && !isTeam(u, "")).forEach((u) => (count[u] = (count[u] || 0) + 1)));
  return Object.entries(count).sort((a, b) => b[1] - a[1]);
}
function matchPanel() {
  const names = unmatchedNames(); if (!names.length) return "";
  const opts = clientOptions().map(([id, n]) => `<option value="${h(id)}">${h(n)}</option>`).join("");
  return `<div class="panel" style="margin:18px 0"><h2 style="margin-top:0">Match Zoom names to clients (${names.length})</h2><p class="help">People joined Zoom under these names. Pick the client once: their past sessions count straight away and future pulls match them on their own. Pick "Not a client" for team members and guests.</p>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Name in Zoom</th><th class="n">Sessions</th><th>Who is it?</th></tr></thead><tbody>${names.map(([n, k]) => `<tr><td><b>${h(n)}</b></td><td class="n">${k}</td><td><select style="width:auto;max-width:360px" onchange="addAlias(this.value,'${h(n.replace(/'/g, ""))}')"><option value="">Choose…</option><option value="__ignore">Not a client</option>${opts}</select></td></tr>`).join("")}</tbody></table></div></div>`;
}
function clientAttendance(c) {
  const types = groupTypes();
  const g = UI.gran, sel = selectedPeriod(); const [from, to] = periodRange(sel, g);
  const all = types.map((t) => ({ t, st: attendanceStats(DB, c, t.key, null, null), per: attendanceStats(DB, c, t.key, from, to) }));
  const calls = byClient(DB, "calls", c.id);
  const list = DB.sessions.filter((x) => expectedAt(c, normDate(x.date))).sort((a, b) => (normDate(a.date) < normDate(b.date) ? 1 : -1)).slice(0, 60);
  return `<div class="tiles">${all.map(({ t, st }) => tile(h(t.label) + " (all time)", st.expected ? Math.round(st.pct * 100) + "%" : "–", `attended ${st.attended} · missed ${st.missed}${st.lastSeen ? " · last " + fmtDate(st.lastSeen) : ""}`, st.expected && st.pct < 0.5 ? "alert" : "")).join("")}${tile("Weekly 1:1s", calls.filter((x) => x.status === "held").length + " held", `${calls.filter((x) => x.status === "noshow_client").length} no-shows by client · ${calls.filter((x) => x.status === "missed_us").length} missed by us`)}</div>
  <div class="section"><h2>Sessions</h2><a class="btn sm" href="#/mirror/${h(c.id)}">Open mirror report</a></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Session</th><th>Attended</th><th class="n">Minutes</th></tr></thead><tbody>${list.map((x) => { const a = DB.attendance.find((r) => r.sessionId === x.id && r.clientId === c.id); return `<tr><td>${fmtDate(x.date)}</td><td>${h(typeLabel(x.type))}</td><td>${a ? `<span class="badge green">✓ Attended</span>${a.joinedAs ? ` <span class="small muted">as “${h(a.joinedAs)}”</span>` : ""}` : '<span class="badge red">✗ Missed</span>'}</td><td class="n">${a && a.minutes ? h(a.minutes) : "–"}</td></tr>`; }).join("") || '<tr><td colspan="4" class="empty">No sessions logged since this client started.</td></tr>'}</tbody></table></div>`;
}
function editSession(id, type) {
  const x = id ? DB.sessions.find((r) => r.id === id) : null;
  const date = x ? normDate(x.date) : TODAY;
  const present = x ? DB.attendance.filter((a) => a.sessionId === x.id).map((a) => a.clientId) : [];
  const expected = DB.clients.filter((c) => !leftProgram(c)).sort((a, b) => a.name.localeCompare(b.name));
  const fields = [
    { k: "type", label: "Session", type: "select", options: (S.sessionTypes || []).map((t) => [t.key, t.label]), req: 1 },
    { k: "date", label: "Date", type: "date", req: 1 },
    { k: "h", type: "heading", label: "Who attended", help: "Tick the clients who joined. Everyone else live on that date counts as missed." },
  ].concat(expected.map((c) => ({ k: "c_" + c.id, label: c.name, type: "checkbox", def: present.includes(c.id) })));
  openForm(x ? "Edit session" : type ? "Log " + typeLabel(type) : "Log a session", fields, x || { date, type: type || "" }, async (v) => {
    const sid = x ? x.id : uid("ses");
    await save("sessions", Object.assign({}, x || { source: "manual" }, { id: sid, type: v.type, date: v.date, title: typeLabel(v.type) }));
    for (const c of expected) {
      const aid = "att_" + sid + "_" + c.id; const was = DB.attendance.find((a) => a.id === aid || (a.sessionId === sid && a.clientId === c.id));
      if (v["c_" + c.id] && !was) await save("attendance", { id: aid, sessionId: sid, clientId: c.id, date: v.date, type: v.type, minutes: "", joinedAs: "" });
      if (!v["c_" + c.id] && was) await remove("attendance", was.id);
    }
    toast("Session saved");
  }, x ? { danger: "Delete session", onDelete: async () => { for (const a of DB.attendance.filter((a) => a.sessionId === x.id)) await remove("attendance", a.id); await remove("sessions", x.id); } } : {});
}
// Which session type is the daily mock call room (it runs on Discord, so it is ticked here by hand).
function mockTypeKey() {
  const t = (S.sessionTypes || []).find((x) => /mock/i.test(x.key + " " + x.label));
  return t ? t.key : "";
}
// Shows whether Zoom attendance is actually flowing: last run, its result, and whether the 3-hourly job exists.
function zoomHealth() {
  if (!isSheet() || !ZOOM) return "";
  const z = ZOOM_STATUS || {}, lastSes = DB.sessions.filter((x) => x.source === "zoom").map((x) => normDate(x.date)).sort().pop() || "";
  const noJob = Array.isArray(TRIGGERS) && !TRIGGERS.includes("syncZoom");
  const ageH = z.at ? (Date.now() - new Date(String(z.at).replace(" ", "T")).getTime()) / 36e5 : Infinity;
  const stale = !z.at ? SCRIPT_VERSION >= 5 : ageH > 7;
  const bad = noJob || stale || !!z.error;
  const why = noJob ? "The 3-hourly Zoom job is not installed in the Apps Script, so nothing is being pulled." : z.error ? "The last run reported: " + h(z.error) : stale ? (z.at ? `The last run was ${Math.round(ageH)} hours ago; it should run every 3 hours.` : "No automatic run has been recorded yet.") : "";
  return `<div class="notice ${bad ? "warn" : ""}" style="margin:12px 0;display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:260px"><b>${bad ? "Zoom attendance needs attention" : "Zoom attendance is syncing"}</b><div class="small">${z.at ? `Last run ${h(fmtSyncAt(z.at))}: ${num(z.meetings)} meetings checked, ${num(z.sessions)} sessions, ${num(z.attendance)} attendances, ${num(z.calls)} 1:1s.` : SCRIPT_VERSION < 5 ? "Update the Apps Script to the latest version to see sync health here." : ""} Latest Zoom session captured: <b>${lastSes ? fmtDate(lastSes) : "none"}</b>. ${why}</div><div class="small muted">Live calls (Wed &amp; Fri) are caught from the Zoom account automatically, instant meetings included. The mock call room runs on Discord, which Zoom can't see: tick it with <b>Log mock room</b>.</div></div>${bad ? `<button class="primary" onclick="repairTriggers()">${ic("refresh")}Repair automatic syncs</button>` : ""}</div>`;
}
async function repairTriggers() {
  if (!isSheet()) return;
  toast("Re-installing the automatic jobs…");
  try { const r = await api({ action: "repairTriggers" }); if (!r.triggers) return toast("The Sheet is running an older script. Paste the latest Code.gs and deploy a new version first.", true); toast("Automatic jobs installed. Pulling Zoom now…"); await syncZoomNow(); } catch (e) { toast(e.message, true); }
}
async function syncZoomNow() {
  if (!isSheet()) return toast("Zoom attendance is pulled by the Google Sheet's script. Connect the Sheet first: Settings → Connection to the Google Sheet.", true);
  toast("Pulling attendance from Zoom… (can take a minute)", false, true); try { const r = await api({ action: "syncZoom" }); await loadAll(); rerender(); if (r.result.meetings === undefined && !r.result.error) return toast("The Sheet is still running the old script. In Apps Script: Deploy → Manage deployments → pencil → Version: New version → Deploy. Then try again.", true);
    toast(r.result.error || `Checked ${r.result.meetings} Zoom meetings: ${r.result.sessions} sessions, ${r.result.attendance} attendances, ${r.result.calls} 1:1s logged${r.result.fixed ? `, ${r.result.fixed} wrong matches of the team/host removed` : ""}${(r.result.errors || []).length ? ". Errors: " + r.result.errors.join("; ") : ""}`, !!(r.result.error || (r.result.errors || []).length)); } catch (e) { toast(e.message, true); } }

// "Mirror" report: the client's own engagement, for when they question results. Printable.
function pageMirror(id) {
  const c = clientById(id);
  if (!c) return '<div class="error">Client not found.</div>';
  const types = groupTypes();
  const calls = byClient(DB, "calls", c.id);
  const ms = clientMilestones(DB, c.id);
  const clientLate = ms.filter((m) => delayDays(m, TODAY) > 0 && (m.delayBy || m.owner) === "client");
  const usLate = ms.filter((m) => delayDays(m, TODAY) > 0 && (m.delayBy || m.owner) !== "client");
  const acts = byClient(DB, "actions", c.id).filter((a) => /client/i.test(a.owner || "") || normName(a.owner) === normName(c.name));
  const actsDone = acts.filter((a) => truthy(a.done)).length;
  const perf = effectivePerformance(DB, c.id); const tot = aggregate(perf, PERF_METRICS);
  const meta = aggregate(byClient(DB, "meta", c.id), META_METRICS);
  return `<p class="small no-print" style="margin:0 0 8px"><a href="#/client/${h(c.id)}">← ${h(c.name)}</a> · <a href="javascript:print()">Print / save as PDF</a></p>
  <h1>${h(c.name)}: engagement report</h1><p class="sub">${h(c.plan)} · ${fmtDate(c.startDate)} to ${fmtDate(TODAY)} · prepared by ${h(S.agencyName)}</p>
  <div class="tiles">${types.map((t) => { const st = attendanceStats(DB, c, t.key, null, null); return tile(h(t.label), st.expected ? Math.round(st.pct * 100) + "%" : "–", `attended ${st.attended} of ${st.expected} · missed ${st.missed}`, st.expected && st.pct < 0.5 ? "alert" : ""); }).join("")}
  ${tile("Weekly 1:1 reviews", calls.filter((x) => x.status === "held").length + " held", `${calls.filter((x) => x.status === "noshow_client").length} you didn't attend`, calls.filter((x) => x.status === "noshow_client").length ? "warnt" : "")}
  ${tile("Your action items", acts.length ? Math.round((actsDone / acts.length) * 100) + "% done" : "–", `${actsDone} of ${acts.length} completed`)}
  ${tile("Your steps delivered late", clientLate.length, sum(clientLate, (m) => delayDays(m, TODAY)) + " days of delay")}
  ${tile("Our steps delivered late", usLate.length, sum(usLate, (m) => delayDays(m, TODAY)) + " days of delay")}</div>
  <div class="section"><h2>Results so far</h2></div>
  <div class="tiles">${tile("Ad spend", fmtMoney(tot.adSpend, true))}${tile("Leads", fmtVal(tot.leads))}${tile("CPL", fmtVal(tot.cpl, "money"))}${tile("Sales", fmtVal(tot.sales))}${tile("Revenue", fmtMoney(tot.revenue, true))}${tile("Cash collected", fmtMoney(tot.cash, true))}${tile("Meta CTR", fmtVal(meta.ctr, "pct"))}</div>
  ${clientLate.length ? `<div class="section"><h2>Steps that waited on you</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Step</th><th>Due</th><th>Done</th><th class="n">Days late</th><th>Reason</th></tr></thead><tbody>${clientLate.map((m) => `<tr><td>${h(m.stage)}</td><td>${fmtDate(m.dueDate)}</td><td>${m.doneDate ? fmtDate(m.doneDate) : "still open"}</td><td class="n">${delayDays(m, TODAY)}</td><td>${h(m.delayReason)}</td></tr>`).join("")}</tbody></table></div>` : ""}
  ${acts.length ? `<div class="section"><h2>Your action items from review calls</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Action</th><th>Due</th><th>Status</th></tr></thead><tbody>${acts.sort((a, b) => String(b.dueDate).localeCompare(String(a.dueDate))).map((a) => `<tr><td>${h(a.text)}</td><td>${fmtDate(a.dueDate)}</td><td>${truthy(a.done) ? '<span class="badge green">Done</span>' : '<span class="badge red">Not done</span>'}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
}

// ====================== Payments (macro) ======================
// ---------- Cashfree ----------
async function syncCashfreeNow() {
  if (!isSheet()) return toast("Cashfree payments are pulled by the Google Sheet's script. Connect the Sheet first.", true);
  toast("Pulling payments from Cashfree…", false, true);
  try {
    const r = await api({ action: "syncCashfree" }).catch((e) => { throw /Unknown action/.test(e.message) ? new Error("The Sheet is still running the old script. In Apps Script: Deploy → Manage deployments → pencil → Version: New version → Deploy. Then try again.") : e; });
    await loadAll(); rerender();
    const x = r.result; toast(x.error || `Cashfree: ${x.payments} payments checked, ${x.matched} matched to clients, ${x.unmatched} need a client${x.refunded ? `, ${x.refunded} refund(s) taken off` : ""}` + (x.rows !== undefined && !x.payments ? ` · Cashfree returned ${x.rows} rows since ${x.from} (${Object.entries(x.kinds || {}).map(([k, n]) => k + " ×" + n).join(", ") || "none"}; checked ${(x.sources || []).join(" + ")})${x.lastError ? " · last error: " + x.lastError : ""}${x.sample ? " · fields: " + x.sample : ""}` : "") + (x.cleared ? ` · cleared ${x.cleared} payments under ${fmtMoney(x.min)}` : ""), !!x.error);
  } catch (e) { toast(e.message, true); }
}
// Shown until a pull works again.
function cashfreeProblem() {
  const e = isSheet() && CASHFREE && LAST_SYNC.cashfreeError; if (!e) return "";
  return `<div class="notice warn"><b>The last Cashfree pull failed</b> (${h(fmtSyncAt(e.at))}), so new payments may be missing. Last pull that worked: ${fmtSyncAt(LAST_SYNC.cashfree)}. It is tried again every hour, or press Pull from Cashfree.<div class="small muted">${h(e.error)}</div></div>`;
}
// Refunds Cashfree reported on client fees. No reminder goes to the client until someone decides here.
function refundsPanel() {
  const list = clientPays().filter(refundToCheck); if (!list.length) return "";
  return `<div class="panel" style="margin:0 0 18px"><h2 style="margin-top:0">Refunds to check (${list.length})</h2><p class="help">Cashfree refunded these payments. Does the client still owe the money? Payment reminders wait until you choose.</p>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th>What happened</th><th class="n">Paid now</th><th class="n">Still due</th><th></th></tr></thead><tbody>${list.map((p) => `<tr><td><b>${h(clientName(p.clientId))}</b></td><td>${(String(p.notes).match(/₹[\d.]+ refund(?:ed)? on [^;[]*|Cashfree reversed[^;[]*/g) || []).map((x) => h(x.replace(/\s*\((?:refund|reversed) [^)]*\)/, ""))).join("<br>")}</td><td class="n">${fmtMoney(num(p.paidAmount))}</td><td class="n">${fmtMoney(paymentOutstanding(p))}</td>
  <td class="actbtns"><button class="sm" onclick="settleRefund('${h(p.id)}',true)">Still owed</button><button class="sm" onclick="settleRefund('${h(p.id)}',false)">Nothing more owed</button><button class="sm" onclick="editPayment('${h(p.clientId)}','${h(p.id)}')">Edit</button></td></tr>`).join("")}</tbody></table></div></div>`;
}
async function settleRefund(id, owed) {
  const p = DB.payments.find((x) => x.id === id); if (!p) return;
  if (!owed && paymentOutstanding(p) > 0 && !confirm(`Lower this fee to ${fmtMoney(num(p.paidAmount))}, so ${clientName(p.clientId)} owes nothing more on it?`)) return;
  await save("payments", Object.assign({}, p, { notes: refundChecked(p.notes) }, owed ? {} : { amount: Math.min(num(p.amount), num(p.paidAmount)) }));
  toast(owed ? "Kept as still owed" : "Nothing more owed"); rerender();
}
function cashfreePanel() {
  const minCf = num(S.cashfreeMinAmount === undefined || S.cashfreeMinAmount === "" ? 5000 : S.cashfreeMinAmount);
  const un = DB.payments.filter((p) => cashfreeWaiting(p, minCf));
  const note = isSheet() ? (CASHFREE ? "Cashfree is connected: every successful payment is pulled in each hour and marked against the client's unpaid charges (matched by email, phone, then exact name)." : "Connect Cashfree: add CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET in Apps Script → Project settings → Script properties (see the README).") : "";
  if (!un.length) return note ? `<p class="small muted" style="margin:6px 0 14px">${note}</p>` : "";
  return `<p class="small muted" style="margin:6px 0 10px">${note}</p><div class="panel" style="margin:0 0 18px"><h2 style="margin-top:0">Cashfree payments to match (${un.length})</h2><p class="help">These came in through Cashfree but the email/phone isn't on any client. Pick the client: the money is marked against their unpaid charges, and next time their email/phone is saved so it matches on its own. Payments under ${fmtMoney(minCf)} are skipped (change it in Settings); pick "Ignore" for anything else that isn't a client fee.</p>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Paid by</th><th class="n">Amount</th><th>Client</th></tr></thead><tbody>${un.map((p) => `<tr><td>${fmtDate(p.paidDate)}</td><td>${h(p.description.replace(/^Cashfree payment from /, ""))}${cashfreeSuggestion(p) ? `<div class="small muted">Similar name: ${h(cashfreeSuggestion(p))}. Check before you pick.</div>` : ""}</td><td class="n">${fmtMoney(num(p.amount))}</td><td><select style="width:auto;max-width:320px" onfocus="fillClients(this)" onpointerdown="fillClients(this)" onchange="assignCashfree('${h(p.id)}',this.value)"><option value="">Choose…</option><option value="__new">+ New client (fills in their details)</option><option value="__ignore">Ignore (not a client payment)</option></select></td></tr>`).join("")}</tbody></table></div></div>`;
}
// The client list goes into a box when someone opens it: hundreds of boxes with every client made this page freeze.
function fillClients(sel) {
  if (sel.dataset.full) return; sel.dataset.full = "1";
  sel.insertAdjacentHTML("beforeend", clientOptions().map(([id, n]) => `<option value="${h(id)}">${h(n)}</option>`).join(""));
}
async function assignCashfree(pid, cid) {
  if (cid === "__new") {
    const p = DB.payments.find((x) => x.id === pid); if (!p) return;
    const who = p.description.replace(/^Cashfree payment from /, "").split(" · ").map((x) => x.trim());
    const g = (DB.hts_bookings || []).find((b) => /^ghlb_/.test(b.id) && ((who[1] && String(b.email).toLowerCase() === who.find((x) => /@/.test(x)).toLowerCase()) || phone10(b.phone) === phone10(who.find((x) => /\d{10}/.test(x.replace(/\D/g, ""))) || "")));
    const plan = (S.plans || []).find((pl) => Math.abs(num(pl.price) * 1.18 - num(p.amount)) < 10 || Math.abs(num(pl.price) - num(p.amount)) < 10);
    return editClient("", { name: who[0], email: who.find((x) => /@/.test(x)) || "", phone: who.find((x) => /\d{10}/.test(x.replace(/\D/g, ""))) || "", startDate: normDate(p.paidDate), plan: plan ? plan.name : "", contractValue: g && num(g.leadValue) ? num(g.leadValue) : "", status: "active" }, async (rec) => { await assignCashfree(pid, rec.id); });
  }
  if (cid === "__ignore") { const p = DB.payments.find((x) => x.id === pid); if (!p) return; await save("payments", Object.assign({}, p, { kind: "ignored" })); toast("Ignored: it won't be listed or counted."); return rerender(); }
  const p = DB.payments.find((x) => x.id === pid), c = clientById(cid); if (!p || !c) return;
  const who = p.description.replace(/^Cashfree payment from /, "").split(" · ");
  const email = who.find((x) => /@/.test(x)) || "", phone = who.find((x) => /\d{10}/.test(x.replace(/\D/g, ""))) || "";
  const t = { id: pid.replace(/^p_cf_/, ""), amount: num(p.amount), date: normDate(p.paidDate), name: who[0], email, phone, orderId: ((p.notes || "").match(/order ([^)]+)\)/) || [])[1] || "", mode: "", clientId: cid, refundNote: refundNoteOf(p, pid.replace(/^p_cf_/, "")) };
  // Save the fee first and delete the waiting row only if that worked, so the payment can't disappear.
  const r = cashfreeApply(Object.assign({}, DB, { payments: DB.payments.filter((x) => x.id !== pid) }), [t], S);
  if (r.payments.length) await saveRecs("payments", r.payments, { atomic: true });
  if (r.payments.length && !r.payments.some((x) => x.id === pid)) await remove("payments", pid, { ifSaved: true });
  const upd = {}; if (email && !c.email) upd.email = email; if (phone && !c.phone) upd.phone = phone;
  if (Object.keys(upd).length) await save("clients", Object.assign({}, c, upd));
  toast(`${fmtMoney(t.amount)} marked as paid by ${c.name}`); rerender();
}
// Money received in a period: each part payment (slot) counts on its own date.
function receivedIn(k, g, pays) { let t = 0; (pays || clientPays()).forEach((p) => paymentSlots(p).forEach((x) => { if (inPeriod(x.date, k, g)) t += num(x.amount); })); return t; }
// Payments that belong to a client (unmatched / ignored Cashfree rows don't count in totals).
function clientPays() { return DB.payments.filter((p) => p.clientId); }
// New clients from the onboarding form start with their full fee and no due date. Once they've paid part of it
// (or nothing yet), the team sets when the rest is due here, so it moves into the due / overdue lists.
function needsDueDate(list) {
  if (!list.length) return "";
  return `<div class="card" style="margin:12px 0;border-color:var(--amber,#d97706)"><h3 style="margin-top:0">Set a due date (${list.length})</h3><p class="small muted" style="margin:0 0 8px">New clients with an amount still to pay and no due date yet. Pick when the rest is due.</p>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th>Program</th><th class="n">Ticket size</th><th class="n">Paid</th><th class="n">Remaining amount</th><th>Due on</th><th></th></tr></thead><tbody>${list.map((p) => `<tr><td><a href="#/client/${h(p.clientId)}" onclick="UI.clientTab='payments'"><b>${h(clientName(p.clientId))}</b></a></td><td>${h(paymentProgram(p))}</td><td class="n">${fmtMoney(num(p.amount))}</td><td class="n">${fmtMoney(num(p.paidAmount))}${fmtSlots(p) ? `<div class="small muted">${fmtSlots(p)}</div>` : ""}</td><td class="n"><b>${fmtMoney(paymentOutstanding(p))}</b></td><td><input type="date" id="due_${h(p.id)}"></td><td><button class="sm primary" onclick="setPaymentDue('${h(p.id)}')">Save</button></td></tr>`).join("")}</tbody></table></div></div>`;
}
async function setPaymentDue(pid) {
  const p = DB.payments.find((x) => x.id === pid), el = document.getElementById("due_" + pid), d = el && el.value;
  if (!p) return;
  if (!isDate(d)) return toast("Pick a date first", true);
  await save("payments", Object.assign({}, p, { dueDate: d }));
  toast(`${clientName(p.clientId)}: ${fmtMoney(paymentOutstanding(p))} due ${fmtDate(d)}`); rerender();
}
function pagePayments() {
  const g = UI.gran, sel = selectedPeriod(), prevK = shiftPeriod(sel, g, -1);
  const f = UI.filters.payShow === "all" ? "all" : "open";
  // Program filter: limits the tiles, the chart and the list to clients on one plan.
  const prog = (S.plans || []).some((pl) => pl.name === UI.filters.payPlan) ? UI.filters.payPlan : "";
  const pays = clientPays().filter((p) => !prog || (clientById(p.clientId) || {}).plan === prog);
  const billed = (k) => sum(pays.filter((p) => inPeriod(p.dueDate, k, g)), "amount");
  const cash = (k) => receivedIn(k, g, pays);
  const keys = lastKeys(g, periodCount(g), periodKey(TODAY, g));
  let list = pays.slice();
  if (f === "open") list = list.filter((p) => paymentOutstanding(p) > 0);
  list.sort((a, b) => (normDate(a.dueDate) < normDate(b.dueDate) ? (f === "open" ? -1 : 1) : f === "open" ? 1 : -1));
  const overdue = pays.filter((p) => paymentOutstanding(p) > 0 && p.dueDate && normDate(p.dueDate) < TODAY);
  const noDue = pays.filter((p) => paymentOutstanding(p) > 0 && !p.dueDate);
  const ladder = UI.filters.payLadder || "";
  if (ladder === "soon") list = list.filter((p) => { const l = paymentLadder(p, TODAY); return l && l.key === "soon"; });
  else if (ladder === "due") list = list.filter((p) => { const l = paymentLadder(p, TODAY); return l && l.days === 0; });
  else if (ladder === "plus2") list = list.filter((p) => { const l = paymentLadder(p, TODAY); return l && l.days >= 2 && l.days < 3; });
  else if (ladder === "d0") list = list.filter((p) => { const l = paymentLadder(p, TODAY); return l && l.crossed0; });
  else if (ladder === "pawan") list = list.filter((p) => { const l = paymentLadder(p, TODAY); return l && l.crossed3; });
  else if (ladder === "pause") list = list.filter((p) => { const l = paymentLadder(p, TODAY); return l && l.crossed5; });
  else if (ladder === "vip") list = list.filter((p) => { const l = paymentLadder(p, TODAY); return l && l.crossed7; });
  const nLad = (fn) => pays.filter((p) => { const l = paymentLadder(p, TODAY); return l && fn(l); }).length;
  const byPlan = (S.plans || []).map((pl) => { const ids = DB.clients.filter((c) => c.plan === pl.name).map((c) => c.id); const ps = DB.payments.filter((p) => ids.includes(p.clientId) && FEE_KINDS.includes(p.kind)); return { name: pl.name, n: ids.length, total: sum(ps, "amount"), cash: sum(ps, "paidAmount"), left: sum(ps, (p) => paymentOutstanding(p)) }; });
  return `<div class="head"><div><h1>Payments</h1><p class="sub">What clients owe ${h(S.agencyName)} and what has actually been collected. Late payments follow the Day -3 / 0 / +2 / +3 / +5 / +7 ladder.</p></div><div class="row"><button onclick="syncCashfreeNow()">${ic("refresh")}Pull from Cashfree</button><button class="primary" onclick="editPayment('${h((DB.clients[0] || {}).id || "")}')">${ic("plus")}Add payment</button></div></div>
  ${cashfreeProblem()}${refundsPanel()}${cashfreePanel()}${needsDueDate(noDue)}<div class="row" style="margin:10px 0"><label class="q" style="margin:0">Program</label><select onchange="UI.filters.payPlan=this.value;rerender()"><option value="">All programs</option>${planOptions().map(([v]) => `<option ${prog === v ? "selected" : ""}>${h(v)}</option>`).join("")}</select></div>${periodControls()}
  <div class="tiles">${dgroup("pay", "Payments") && ""}${dtile("pay", "due", "Fees due", fmtMoney(billed(sel), true), "ticket sizes due in " + periodLabel(sel, g), "", () => revenueDetail("due", pays))}${dtile("pay", "received", "Received", fmtMoney(cash(sel), true), change(cash(sel), cash(prevK)) + " vs prev", "", () => revenueDetail("received", pays))}${dtile("pay", "outstanding", "Still due", fmtMoney(sum(pays, (p) => paymentOutstanding(p)), true), (prog || "all programs") + ", all time", "", () => revenueDetail("outstanding", pays))}${dtile("pay", "overdue", "Overdue", fmtMoney(sum(overdue, (p) => paymentOutstanding(p)), true), overdue.length + " payments", overdue.length ? "alert" : "", () => revenueDetail("overdue", pays))}${tile("Day +3 Pawan call", nLad((l) => l.crossed3), "", nLad((l) => l.crossed3) ? "alert" : "", "UI.filters.payLadder='pawan';rerender()")}${tile("Day +5 pause", nLad((l) => l.crossed5), "Delivery / Ads / 1:1", nLad((l) => l.crossed5) ? "alert" : "", "UI.filters.payLadder='pause';rerender()")}${tile("Day +7 VIP pause", nLad((l) => l.crossed7), "", nLad((l) => l.crossed7) ? "alert" : "", "UI.filters.payLadder='vip';rerender()")}</div>
  <div class="chips" style="margin-top:14px">${[["", "All outstanding"], ["soon", "Day -3 reminder"], ["due", "Day 0 due today"], ["d0", "Crossed Day 0"], ["plus2", "Day +2 reminder"], ["pawan", "Day +3 Pawan call"], ["pause", "Day +5 Pause"], ["vip", "Day +7 VIP pause"]].map(([v, l]) => `<button class="${ladder === v ? "on" : ""}" onclick="UI.filters.payLadder='${v}';rerender()">${l}</button>`).join("")}</div>
  <div style="margin-top:16px">${barChart("Received by " + g, keys.map((k) => ({ label: periodLabel(k, g), short: shortLabel(k, g), value: cash(k), cur: k === sel })), "money")}</div>
  <div class="section"><h2>By program (all time, program fees only)</h2></div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Program</th><th class="n">Clients</th><th class="n">Total fee</th><th class="n">Received</th><th class="n">Still due</th></tr></thead><tbody>${byPlan.map((p) => `<tr><td>${h(p.name)}</td><td class="n">${p.n}</td><td class="n">${fmtMoney(p.total)}</td><td class="n">${fmtMoney(p.cash)}</td><td class="n">${fmtMoney(p.left)}</td></tr>`).join("")}</tbody></table></div>
  <div class="section"><h2>Payments${prog ? " · " + h(prog) : ""}</h2><div class="seg">${[["open", "Outstanding"], ["all", "All"]].map(([v, l]) => `<button class="${f === v ? "on" : ""}" onclick="UI.filters.payShow='${v}';rerender()">${l}</button>`).join("")}</div></div>
  ${paymentRows(list, true)}`;
}

// ====================== Reminders ======================
const REM_LABEL = { stuck_client: "Stuck: waiting on client", stuck_team: "Stuck: our step", renewal_due: "Renewal due", term_ended: "Term ended", budget_low: "Meta budget low", payment_overdue: "Payment overdue", payment_reminder: "Payment reminder", payment_plus2: "Payment reminder Day +2", payment_pawan: "Pawan call", payment_pause: "Delivery / Ads / 1:1 Pause", payment_vip: "VIP Group Pause", daily_log: "Daily update to account managers" };
function reminderList(list, showClient) {
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>Type</th>${showClient ? "<th>Client</th>" : ""}<th>Why</th><th>To</th><th>Email</th><th>Remind</th></tr></thead><tbody>${list.length ? list.map((r) => {
    const copy = r.body || r.subject;
    const phone = reminderPhone(r);
    const wa = waLink(phone, copy);
    return `<tr><td><span class="badge ${r.type.startsWith("stuck") || r.type === "budget_low" || String(r.type).startsWith("payment") ? "red" : "amber"}">${REM_LABEL[r.type] || r.type}</span></td>${showClient ? `<td><a href="#/client/${h(r.clientId)}">${h(clientName(r.clientId))}</a></td>` : ""}<td class="small">${h(r.reason)}</td><td class="small">${r.to ? h(r.to) : '<span class="down">no email set</span>'}${r.cc ? `<div class="muted">cc ${h(r.cc)}</div>` : ""}</td><td class="small"><details><summary>${h(r.subject)}</summary><div class="pre">${h(r.body)}</div></details></td><td>${reminderButtons({ clientId: r.clientId, title: r.subject, copyKind: "action_open", phone, ctx: { client: clientName(r.clientId), text: r.subject, dueDate: TODAY } })}</td></tr>`;
  }).join("") : `<tr><td colspan="${showClient ? 6 : 5}" class="empty">Nothing due today.</td></tr>`}</tbody></table></div>`;
}
function reminderLog(log, showClient) {
  return `<div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Type</th>${showClient ? "<th>Client</th>" : ""}<th>To</th><th>Subject</th><th>Status</th></tr></thead><tbody>${log.length ? log.slice(0, 200).map((r) => `<tr><td>${fmtDate(r.sentAt)}</td><td>${REM_LABEL[r.type] || h(r.type)}</td>${showClient ? `<td>${h(clientName(r.clientId))}</td>` : ""}<td class="small">${h(r.to)}</td><td class="small">${h(r.subject)}</td><td><span class="badge ${r.status === "sent" ? "green" : "red"}">${h(r.status)}</span></td></tr>`).join("") : `<tr><td colspan="${showClient ? 6 : 5}" class="empty">No reminders sent yet.</td></tr>`}</tbody></table></div>`;
}
function pageReminders() {
  const pending = computeReminders(DB, TODAY, S);
  const log = DB.reminders.slice().sort((a, b) => (String(a.sentAt) < String(b.sentAt) ? 1 : -1));
  const me = actingUser(), all = hydratedActions(), internal = all.filter((a) => a.assignedToId && !truthy(a.done));
  const byStage = (a, b) => (b._stage.stage - a._stage.stage) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9"));
  const mine = internal.filter((a) => a.assignedToId === me.id).sort(byStage);
  const items = commandItems(DB, TODAY, S);
  const clientItems = items.filter((it) => it.kind !== "action" || !findUser(S.users, it.owner));
  const users = (S.users || []).filter((u) => u.active !== false && u.active !== "false");
  const tab = UI.filters.remTab || "mine";
  const tabs = [["mine", "My reminders", mine.length], ["team", "Team", internal.length], ["clients", "Client reminders", clientItems.length], ["auto", "Automatic emails", pending.length]];
  let body = "";
  if (tab === "mine") body = `<p class="sub" style="margin:0 0 12px">Everything assigned to <b>${h(me.name)}</b> that is still open. Tick it off when done. Switch who you are at the bottom of the menu.</p>${actionRows(mine, false)}`;
  if (tab === "team") body = `<div class="owner-grid" style="margin-bottom:16px">${users.map((u) => { const m = teamMetrics(internal, TODAY, u.id); return m.open ? `<div class="owner-card"><h3>${h(u.name)}</h3><div class="small muted">${m.open} open · <span class="${m.overdue ? "down" : ""}">${m.overdue} overdue</span></div><div class="oc-actions">${waBtn(u.phone, nudgeText(u, internal), m.overdue ? "Nudge" : "WhatsApp")}</div></div>` : ""; }).join("") || '<p class="muted">Nobody has open tasks.</p>'}</div>${actionRows(internal.slice().sort(byStage), false)}`;
  if (tab === "clients") body = `<p class="sub" style="margin:0 0 12px">Client-side reminders due today: steps waiting on them, payments on the ladder, budgets running out. Send on WhatsApp, copy the text, or turn it into a tracked task.</p>` + (clientItems.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Client</th><th>What</th><th>Owner</th><th></th></tr></thead><tbody>${clientItems.slice(0, 80).map((it) => `<tr><td><a href="#/client/${h(it.clientId)}"><b>${h(clientName(it.clientId))}</b></a></td><td class="small">${h(String(it.detail || it.title || "").replace(/\d{4}-\d{2}-\d{2}/g, (d) => fmtDate(d)))}</td><td>${h(it.owner || "–")}</td><td>${reminderButtons(it)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">No client reminders today.</p>');
  if (tab === "auto") body = `<p class="sub" style="margin:0 0 12px">${isSheet() ? "The Google Sheet emails these every morning at about 9 AM." : "These go out once the Google Sheet is connected (Settings)."} Stuck steps repeat every ${S.repeatDays} days; renewal ${S.renewalDays} days before the end; Meta budget at ≤ ${S.budgetDaysWarn} days; payment ladder Day -3 / 0 / +2, Pawan call at +3, pauses at +5 and +7. Edit the wording in Settings.</p>
    <div class="section" style="margin-top:0"><h2>Due today (${pending.length})</h2>${isSheet() ? `<button class="sm primary" onclick="sendRemindersNow()">${ic("send")}Send today's now</button>` : ""}</div>${reminderList(pending, true)}
    <div class="section"><h2>Sent log</h2></div>${reminderLog(log, true)}`;
  return `<div class="head"><div><h1>Reminders</h1><p class="sub">One place for every reminder: yours, the team's and the clients'.</p></div><button class="primary" onclick="openAssignReminder('{}')">${ic("plus")}New reminder</button></div>
  <div class="seg-tabs">${tabs.map(([k, l, n]) => `<button class="${tab === k ? "on" : ""}" onclick="UI.filters.remTab='${k}';rerender()">${l}<span class="n">${n}</span></button>`).join("")}</div>
  ${body}`;
}
async function sendRemindersNow() { if (!confirm("Send all of today's due reminder emails now?")) return; toast("Sending…"); try { const r = await api({ action: "sendReminders" }); await loadAll(); rerender(); toast(`Sent ${r.result.sent}, skipped ${r.result.skipped}`); } catch (e) { toast(e.message, true); } }

// ====================== Settings ======================
function rowsEditor(id, cols, rows) {
  return `<div class="tbl-wrap"><table class="t edit-rows" id="${id}"><thead><tr>${cols.map((c) => `<th ${c.hide ? "hidden" : ""}>${h(c.label)}</th>`).join("")}<th></th></tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td ${c.hide ? "hidden" : ""}>${c.options ? `<select data-k="${c.k}">${c.options.map(([v, l]) => `<option value="${v}" ${String(r[c.k]) === v ? "selected" : ""}>${l}</option>`).join("")}</select>` : `<input type="${c.type || "text"}" data-k="${c.k}" value="${h(r[c.k])}" style="${c.w ? "width:" + c.w : ""}">`}</td>`).join("")}<td><button class="sm" onclick="this.closest('tr').remove()" title="Remove">✕</button></td></tr>`).join("")}</tbody></table></div>
  <button class="sm" style="margin-top:8px" onclick="addEditorRow('${id}')">+ Add row</button>`;
}
function addEditorRow(id) { const tb = document.querySelector("#" + id + " tbody"); const last = tb.lastElementChild; if (!last) return; const c = last.cloneNode(true); c.querySelectorAll("input").forEach((i) => (i.value = "")); tb.appendChild(c); }
function readEditor(id, cols) { return [...document.querySelectorAll("#" + id + " tbody tr")].map((tr) => { const o = {}; cols.forEach((c) => { const el = tr.querySelector(`[data-k="${c.k}"]`); o[c.k] = c.type === "number" ? num(el.value) : el.value.trim(); }); return o; }).filter((o) => o[cols[0].k]); }
const PLAN_COLS = [{ k: "name", label: "Plan" }, { k: "price", label: "Price (₹)", type: "number" }, { k: "termDays", label: "Term (days)", type: "number", w: "100px" }, { k: "startsAt", label: "Term starts", options: [["start", "On the start date"], ["first_lead", "At the first lead"]] }];
const STAGE_COLS = [{ k: "name", label: "Step" }, { k: "days", label: "Days to finish", type: "number", w: "110px" }, { k: "owner", label: "Whose step", options: [["us", "Ours"], ["client", "Client's"]] }];
const SESSION_COLS = [{ k: "label", label: "Session" }, { k: "key", label: "Short code", w: "80px" }, { k: "days", label: "Days (e.g. Wed,Fri or daily)", w: "130px" }, { k: "time", label: "Start time", w: "80px" }, { k: "topic", label: "Topic contains", w: "110px" }, { k: "minClients", label: "Min clients", type: "number", w: "80px" }, { k: "oneToOne", label: "1:1 (one client)", options: [["", "No"], ["yes", "Yes"]], w: "90px" }, { k: "zoomMeetingId", label: "Fixed Zoom meeting ID (optional)" }];
const TEAM_COLS = [{ k: "name", label: "Name" }, { k: "email", label: "Email", type: "email" }, { k: "phone", label: "WhatsApp" }];
const USER_COLS = [{ k: "id", label: "User ID", w: "90px", hide: true }, { k: "name", label: "Name" }, { k: "role", label: "Role" }, { k: "function", label: "Function" }, { k: "email", label: "Email", type: "email" }, { k: "phone", label: "WhatsApp" }, { k: "active", label: "Active", options: [["true", "Active"], ["false", "Inactive"]], w: "100px" }];
// Settings tabs switch without re-drawing the page, so anything typed in another tab is kept until "Save settings".
function setStab(k) {
  UI.filters.stab = k;
  document.querySelectorAll(".stab").forEach((x) => (x.hidden = x.dataset.tab !== k));
  document.querySelectorAll(".stabs button").forEach((b) => b.classList.toggle("active", b.dataset.stab === k));
}
function pageSettings() {
  const tk = UI.filters.tpl || "stuck_client";
  const t = S.templates[tk] || { subject: "", body: "" };
  const stab = UI.filters.stab || "access";
  return `<h1>Settings</h1><p class="sub">Saved for the whole team once the Google Sheet is connected.</p>
  <div class="stabs"><button data-stab="access" class="${stab === "access" ? "active" : ""}" onclick="setStab('access')">Team & access</button><button data-stab="connect" class="${stab === "connect" ? "active" : ""}" onclick="setStab('connect')">Meta & form</button><button data-stab="general" class="${stab === "general" ? "active" : ""}" onclick="setStab('general')">General</button><button data-stab="plans" class="${stab === "plans" ? "active" : ""}" onclick="setStab('plans')">Plans & steps</button><button data-stab="team" class="${stab === "team" ? "active" : ""}" onclick="setStab('team')">Team</button><button data-stab="attendance" class="${stab === "attendance" ? "active" : ""}" onclick="setStab('attendance')">Zoom</button><button data-stab="emails" class="${stab === "emails" ? "active" : ""}" onclick="setStab('emails')">Emails</button><button data-stab="data" class="${stab === "data" ? "active" : ""}" onclick="setStab('data')">Backup</button></div>
  <section class="stab" data-tab="access" ${stab === "access" ? "" : "hidden"}>
  ${isSheet() ? `<div class="panel"><h2 style="margin-top:0">Team access</h2>
    <p class="muted small">Your team opens the tracker with the <b>team link</b> and signs up or logs in. The <b>team password</b> opens everything, so keep it to admins. Everyone sees the same live data from the Google Sheet.</p>
    <div class="row"><button class="primary" onclick="copyTeamLink()">Copy team link</button><button onclick="logout()">Log out on this browser</button></div>
    <div class="kv" style="margin-top:14px"><label><b>New team password</b><div class="help">at least 10 characters. Everyone who logged in with the old one has to log in again.</div></label><input type="password" id="tp_new" autocomplete="new-password">
    <label><b>Type it again</b></label><input type="password" id="tp_new2" autocomplete="new-password"></div>
    <div class="row" style="margin-top:10px"><button onclick="changeTeamPassword()">Change team password</button></div>
    ${WEAK_PASSCODE ? `<p class="small down">The team password is short and opens everything. Please change it to at least 10 characters.</p>` : ""}
    <h3 style="margin-top:22px">Keys for the team</h3>
    <p class="muted small">Share this browser's keys once and everyone who logs in with the team password gets them automatically. No one else has to set anything up in Settings. They are removed from a browser when it logs out; when someone leaves the team, also replace the keys themselves.<br>This browser has: ${keysLine(myKeys())}<br>Shared with the team now: ${Object.keys(TEAM_KEYS || {}).some((x) => TEAM_KEYS[x]) ? keysLine(TEAM_KEYS) : "nothing"}</p>
    <div class="row"><button class="primary" onclick="shareKeys()">Share this browser's keys with the team</button>${Object.keys(TEAM_KEYS || {}).some((x) => TEAM_KEYS[x]) ? `<button onclick="shareKeys(true)">Stop sharing</button>` : ""}</div>
    ${teamLoginsPanel()}</div>` : ""}
  <div class="panel" style="margin-top:18px"><h2 style="margin-top:0">Connection to the Google Sheet</h2>
    <p class="muted small">Status: ${isSheet() ? '<b class="ok">Connected</b>' : "<b>Not connected</b>, data is in this browser only"}. Set-up steps are in the <a href="https://github.com/surajmr134/AI-Agents/tree/main/delivery-tracker#readme" target="_blank">README</a>: create a Sheet, paste the Apps Script, run setup, deploy as a web app.</p>
    <div class="kv"><label><b>Web app URL</b></label><input type="url" id="c_url" value="${h(CONN.url || "")}" placeholder="https://script.google.com/macros/s/…/exec">
    <label><b>Team password</b></label><input type="password" id="c_key" autocomplete="off" placeholder="${CONN.key ? "connected · type a password only to change it" : "shown when you run setup"}"></div>
    <div class="row" style="margin-top:14px"><button class="primary" onclick="connectSheet()">Save and connect</button>${isSheet() ? `<button onclick="disconnectSheet()">Disconnect</button>` : ""}${!isSheet() && DB.clients.length ? `<span class="muted small">After connecting, use "Copy this browser's data to the Sheet" below to move what you've entered.</span>` : ""}</div></div>
  </section>
  <section class="stab" data-tab="connect" ${stab === "connect" ? "" : "hidden"}>
  <div class="panel"><h2 style="margin-top:0">Meta (live ad data)</h2>
    <p class="muted small">Status: ${metaToken() ? '<b class="ok">Connected</b> in this browser' : "<b>Not connected</b>"}. The Meta token and each client's ad account are set up on the Meta integration page.</p>
    <div class="row" style="margin-top:14px"><button class="primary" onclick="location.hash='#/meta-connect'">Open Meta integration</button></div></div>
  <div class="panel" style="margin-top:18px"><h2 style="margin-top:0">HTS data sources</h2>
    <p class="muted small">Tokens stay in Apps Script Script properties, never in this repo or the Sheet. Saved tokens are shown in their boxes, to admins only. An empty box keeps the saved token. GHL location <b>SRJJM Creations PVT LTD</b> and pipeline <b>HTS | ₹199 Strategy Call Booking Funnel</b> are the defaults. Meta HTS sync is locked to <b>act_852524426835843</b>.</p>
    <p class="keys-state small" hidden></p>
    <div class="kv">
      <label><b>GHL API token</b><div class="help"><span id="k_ghl_help">${isSheet() ? (GHL ? "Saved." : SHEET_FRESH ? "Not saved yet." : "") : "Connect the Google Sheet first."}</span> Private Integration token with opportunities.readonly.</div></label><input type="text" id="k_ghlToken" placeholder="${GHL ? "saved · paste a new token to replace" : SHEET_FRESH || !isSheet() ? "paste GHL token" : ""}" autocomplete="off" spellcheck="false">
      <label><b>GHL Location ID</b></label><input type="text" id="k_ghlLocationId" value="${h(SOURCE_META.ghlLocationId || S.ghlLocationId || DEFAULT_SETTINGS.ghlLocationId)}">
      <label><b>GHL Pipeline ID</b></label><input type="text" id="k_ghlPipelineId" value="${h(SOURCE_META.ghlPipelineId || S.ghlPipelineId || DEFAULT_SETTINGS.ghlPipelineId)}">
      <label><b>Meta token (Sheet sync)</b><div class="help"><span id="k_meta_help">${META_TOKEN ? "Saved." : ""}</span> Needed for hourly HTS ads sync.</div></label><input type="text" id="k_metaToken" placeholder="${META_TOKEN ? "saved · paste a new token to replace" : SHEET_FRESH || !isSheet() ? "paste Meta system-user token" : ""}" autocomplete="off" spellcheck="false">
      <label><b>HTS Sales Tracker Sheet ID</b></label><input type="text" id="k_salesSheetId" value="${h(S.salesSheetId || DEFAULT_SETTINGS.salesSheetId)}">
    </div>
    <div class="row" style="margin-top:14px">${isSheet() ? `<button class="primary" onclick="saveSourceKeys()">Save source keys</button><button onclick="syncAllNow()">Sync All Now</button>` : `<span class="muted small">Connect the Google Sheet to save these keys on the script.</span>`}</div></div>
  <div class="panel" style="margin-top:18px"><h2 style="margin-top:0">Onboarding form → new clients</h2>
    ${isSheet() ? `<p class="muted small"><b class="ok">Connected through our own script.</b> It checks the onboarding form every 15 minutes and adds each new response as a client, with the Onboarding form step ticked at the time they submitted. There is no link or key to fill in.</p>
    <div class="row" style="margin-top:14px"><button class="primary" id="form_check_btn" onclick="syncFormServer()" ${FORM_CHECK.since ? "disabled" : ""}>Check the form now</button></div>` : `<p class="muted small">This page also checks the form while it is open, using the same link as the Foundation Builder's Google Form sync. ${formSync().url ? `<b class="ok">Connected</b>. Last checked: ${h(localStorage.getItem("dt_form_checked") ? new Date(localStorage.getItem("dt_form_checked")).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "never")}.` : "<b>Not connected in this browser.</b>"}</p>
    <div class="kv"><label><b>Form sync web app URL</b></label><input type="url" id="f_url" value="${h(formSync().url)}" placeholder="https://script.google.com/macros/s/…/exec">
    <label><b>Sync key</b></label><input type="password" id="f_key" value="${h(formSync().key)}"></div>
    <div class="row" style="margin-top:14px"><button class="primary" onclick="saveFormSync()">Save and check now</button></div>`}
    <div id="form_check" role="status">${formCheckHtml()}</div></div>
  </section>
  <section class="stab" data-tab="general" ${stab === "general" ? "" : "hidden"}>
  <div class="panel"><h2 style="margin-top:0">General</h2><div class="kv">
    <label><b>Agency name</b></label><input type="text" id="s_agencyName" value="${h(S.agencyName)}">
    <label><b>Your email</b><div class="help">cc'd on client reminders, gets internal alerts</div></label><input type="email" id="s_ownerEmail" value="${h(S.ownerEmail)}">
    <label><b>Renewal reminder</b><div class="help">days before plan end</div></label><input type="number" id="s_renewalDays" value="${h(S.renewalDays)}">
    <label><b>Stuck after</b><div class="help">days past a step's due date</div></label><input type="number" id="s_stuckGraceDays" value="${h(S.stuckGraceDays)}">
    <label><b>Budget warning</b><div class="help">days of Meta spend left</div></label><input type="number" id="s_budgetDaysWarn" value="${h(S.budgetDaysWarn)}">
    <label><b>Repeat reminders every</b><div class="help">days, for stuck / budget / payments</div></label><input type="number" id="s_repeatDays" value="${h(S.repeatDays)}">
    <label><b>"New" client for</b><div class="help">days after start</div></label><input type="number" id="s_newClientDays" value="${h(S.newClientDays)}">
    <label><b>Launch target</b><div class="help">days after start; still pre-launch after this is stalled</div></label><input type="number" id="s_launchDays" value="${h(S.launchDays || 14)}">
    <label><b>WhatsApp setup fee</b><div class="help">charged once when a client's WhatsApp automation starts</div></label><input type="number" id="s_whatsappSetupFee" value="${h(S.whatsappSetupFee)}">
    <label><b>WhatsApp monthly fee</b><div class="help">charged every month after setup</div></label><input type="number" id="s_whatsappMonthlyFee" value="${h(S.whatsappMonthlyFee)}">
    <label><b>Cashfree minimum</b><div class="help">payments below this (lead / workshop purchases, tests) are skipped, not listed or counted</div></label><input type="number" id="s_cashfreeMinAmount" value="${h(S.cashfreeMinAmount)}">
    <label><b>Cashfree minimum for clients</b><div class="help">a known client's payment counts from this amount (a token or booking amount); smaller ones, like ₹97 call fees, are skipped</div></label><input type="number" id="s_cashfreeClientMinAmount" value="${h(S.cashfreeClientMinAmount)}">
    <label><b>Tracker link</b><div class="help">put in the daily email to account managers</div></label><input type="url" id="s_trackerUrl" value="${h(S.trackerUrl || "")}">
    <label><b>HTS Sales Tracker Sheet ID</b><div class="help">Pawan's sales workbook. The Apps Script pulls Data / Sales / Leads / Call Booking / Cashfree / Opt-in tabs.</div></label><input type="text" id="s_salesSheetId" value="${h(S.salesSheetId || "")}">
  </div>
  <div class="row" style="margin-top:20px"><button class="primary" onclick="saveSettingsForm()">Save settings</button></div></div>
  </section>
  <section class="stab" data-tab="plans" ${stab === "plans" ? "" : "hidden"}>
  <div class="panel"><h2 style="margin-top:0">Plans</h2>${rowsEditor("ed_plans", PLAN_COLS, S.plans)}
  <h2>Delivery steps</h2><p class="help">The same for every client. Due dates add up from the start date; 0 days = ongoing, no deadline. Existing clients keep their own steps (edit them on the client's Milestones tab).</p>${rowsEditor("ed_stages", STAGE_COLS, S.stages)}
  <div class="row" style="margin-top:20px"><button class="primary" onclick="saveSettingsForm()">Save settings</button></div></div>
  </section>
  <section class="stab" data-tab="team" ${stab === "team" ? "" : "hidden"}>
  <div class="panel"><h2 style="margin-top:0">Users directory</h2><p class="help">Add a row for each team member (the ID fills itself in). Role, function and active status are used on Team and HTSyndicate.</p>${rowsEditor("ed_users", USER_COLS, (S.users || []).map((u) => Object.assign({}, u, { active: u.active === false || u.active === "false" ? "false" : "true" })))}
  <h2>Team emails and WhatsApp</h2><p class="help">Account managers still get the daily 9 AM email. Names stay backward-compatible with older Sheet rows.</p>${rowsEditor("ed_team", TEAM_COLS, S.team)}
  <div class="row" style="margin-top:20px"><button class="primary" onclick="saveSettingsForm()">Save settings</button></div></div>
  </section>
  <section class="stab" data-tab="attendance" ${stab === "attendance" ? "" : "hidden"}>
  <div class="panel"><h2 style="margin-top:0">Zoom attendance: how meetings are sorted</h2><p class="help">Every past meeting on your Zoom account is checked every 3 hours (Zoom keys in the Apps Script). A meeting counts as a session when it has the fixed meeting ID, or its topic contains the word, or it starts on one of the days within 90 minutes of the start time with at least "Min clients" clients in it. A meeting with exactly one client counts as that client's 1:1 review call and is logged as held. Meetings that match nothing (sales calls) are ignored.</p>${rowsEditor("ed_sessions", SESSION_COLS, S.sessionTypes || [])}
  <div class="row" style="margin-top:20px"><button class="primary" onclick="saveSettingsForm()">Save settings</button></div></div>
  </section>
  <section class="stab" data-tab="emails" ${stab === "emails" ? "" : "hidden"}>
  <div class="panel"><h2 style="margin-top:0">Reminder emails</h2>
    <p class="help">Placeholders: {{client}} {{plan}} {{stage}} {{days}} {{dueDate}} {{endDate}} {{remaining}} {{daysLeft}} {{amount}} {{manager}} {{assignee}} {{agency}}</p>
    <select style="width:auto" onchange="UI.filters.tpl=this.value;rerender()">${Object.keys(REM_LABEL).map((k) => `<option value="${k}" ${k === tk ? "selected" : ""}>${REM_LABEL[k]}</option>`).join("")}</select>
    <label class="q">Subject</label><input type="text" id="t_subject" value="${h(t.subject)}"><label class="q">Body</label><textarea id="t_body" rows="9">${h(t.body)}</textarea>
    <div class="row" style="margin-top:12px"><button class="primary" onclick="saveTemplate('${tk}')">Save this email</button><button onclick="resetTemplate('${tk}')">Reset to default</button></div></div>
  </section>
  <section class="stab" data-tab="data" ${stab === "data" ? "" : "hidden"}>
  <div class="panel"><h2 style="margin-top:0">Data</h2><div class="row">
    <button onclick="exportJson()">Download a backup (JSON)</button><button onclick="importJson()">Restore from backup</button>
    ${isSheet() && hasLocalDb() ? `<button onclick="pushLocalToSheet()">Copy this browser's data to the Sheet</button>` : ""}
    <button onclick="loadDemo()">Load sample data</button>${!isSheet() ? `<button class="danger" onclick="if(confirm('Delete all data in this browser?')){delLocal('dt_db');DB=emptyDb();normalise();render()}">Clear this browser's data</button>` : ""}</div></div>
  </section>`;
}
function pageLogin() {
  if (UI.adminLogin) return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Admin login</h1><p class="muted">Enter the team password to open everything in the tracker.</p>
  <form onsubmit="event.preventDefault();teamLogin()"><label class="q" for="team_pw">Team password</label><input type="password" id="team_pw" autocomplete="current-password">
  <button class="primary wide" type="submit">Open the tracker</button></form>
  <p id="login_err" class="down auth-err"></p><p class="auth-foot"><a href="javascript:void 0" onclick="UI.adminLogin=false;render()">Back to my login</a></p></div></div>`;
  if (UI.forgot) return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Reset your password</h1><p class="muted">Enter the email or user name you log in with. We'll email you a link to choose a new password.</p>
  <form onsubmit="event.preventDefault();requestReset()"><label class="q" for="login_user">Email or user name</label><input type="text" id="login_user" autocomplete="username" value="${h(UI.lastUser || "")}">
  <button class="primary wide" type="submit">Email me a reset link</button></form>
  <p id="login_err" class="auth-err"></p><p class="auth-foot"><a href="javascript:void 0" onclick="UI.forgot=false;render()">Back to log in</a></p></div></div>`;
  if (UI.signupDone) return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Request sent</h1><p class="muted">${h(UI.signupDone)}</p>
  <button class="primary wide" onclick="UI.signupDone='';render()">Back to log in</button></div></div>`;
  if (UI.googleNew) return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>One last thing</h1><p class="muted">Pick your department${byWord() ? " and type the special word. You only do this once" : ". An admin checks it before you can get in"}.</p>
  <form onsubmit="event.preventDefault();googleDept()"><label class="q" for="su_dept">Your department</label><select id="su_dept">${deptChoices()}</select>${byWord() ? wordBox() : ""}
  <button class="primary wide" type="submit">Sign up with Google</button></form>
  <p id="login_err" class="down auth-err"></p><p class="auth-foot">Signing up as ${h(UI.googleNew.email)} · <a href="javascript:void 0" onclick="UI.googleNew=null;render()">Back to log in</a></p></div></div>`;
  if (UI.verify) return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Check your email</h1><p class="muted">We sent a 6-digit code to <b>${h(UI.verify.email)}</b>. If you can't see it, look in Spam.</p>
  <form onsubmit="event.preventDefault();verifySignup()"><label class="q" for="su_code">Code from the email</label><input type="text" id="su_code" inputmode="numeric" autocomplete="one-time-code" maxlength="10">
  <button class="primary wide" type="submit">Finish and open the tracker</button></form>
  <p id="login_err" class="down auth-err"></p><p class="auth-foot">Wrong email or no code? <a href="javascript:void 0" onclick="UI.verify=null;UI.signup=true;render()">Sign up again</a></p></div></div>`;
  if (UI.signup) return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Create your login</h1><p class="muted">${byWord() ? "We email you a code to check your address, then you're in." : "No invite email needed. An admin approves you before you can get in."}</p>
  <div id="g_btn" class="g-btn"></div><div id="g_or" class="auth-or" hidden><span>or</span></div>
  <form id="signup_form" data-mode="${joinMode()}" method="post" action="#" onsubmit="event.preventDefault();signUp()">
  <label class="q" for="su_full">Your full name</label><input type="text" id="su_full" autocomplete="name" maxlength="50">
  <label class="q" for="su_dept">Your department</label><select id="su_dept">${deptChoices()}</select>
  ${byWord() ? `<label class="q" for="su_mail">Your email</label><input type="email" id="su_mail" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="120">` : `<label class="q" for="su_name">Pick a user name</label><input type="text" id="su_name" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="30">`}
  <label class="q" for="su_pw">Password <span class="muted">(at least 8 characters)</span></label><input type="password" id="su_pw" name="new-password" autocomplete="new-password">
  <label class="q" for="su_pw2">Type it again</label><input type="password" id="su_pw2" autocomplete="new-password">
  ${byWord() ? wordBox() : ""}
  <button class="primary wide" type="submit">Sign up</button></form>
  <p id="login_err" class="down auth-err"></p><p class="auth-foot">Already have a login? <a href="javascript:void 0" onclick="UI.signup=false;render()">Log in</a></p></div></div>`;
  return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Welcome back</h1><p class="muted">Log in to see your team's work.</p>
  <div id="g_btn" class="g-btn"></div><div id="g_or" class="auth-or" hidden><span>or</span></div>
  <form id="login_form" method="post" action="#" onsubmit="event.preventDefault();personalLogin()">
  <label class="q" for="login_user">Email or user name</label><input type="text" id="login_user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" value="${h(UI.lastUser || "")}">
  <div class="q-row"><label class="q" for="team_pw">Password</label><a href="javascript:void 0" class="small" onclick="UI.lastUser=(document.getElementById('login_user')||{}).value||'';UI.forgot=true;render()">Forgot password?</a></div>
  <input type="password" id="team_pw" name="password" autocomplete="current-password">
  <button class="primary wide" type="submit">Log in</button></form>
  <p id="login_err" class="down auth-err"></p>
  <p class="auth-foot"><span id="new_here">${newHere()}</span> · <a href="javascript:void 0" onclick="UI.adminLogin=true;render()">Admin login</a></p></div></div>`;
}
function deptChoices() { return `<option value="">Pick one…</option>${DEPARTMENTS.filter((d) => d.key !== "admin").map((d) => `<option value="${d.key}">${h(d.label)}</option>`).join("")}${joinMode() !== "approve" ? "" : `<option value="other">Something else</option>`}`; }
// The sign-up link shows once the Apps Script behind the page has it (script version 9).
// How signing up works: "word" (the special word, then in at once) or "approve" (an admin approves; also every older script).
function joinMode() { return (LOGIN_CFG && LOGIN_CFG.signupMode) || "approve"; }
function byWord() { return joinMode() === "word"; }
function wordBox() { return `<label class="q" for="su_word">Special word <span class="muted">(ask your team; Tech has its own)</span></label><input type="text" id="su_word" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40">`; }
function newHere() { return LOGIN_CFG && LOGIN_CFG.signup ? `New to the team? <a href="javascript:void 0" onclick="UI.signup=true;render()"><b>Sign up</b></a>` : "New to the team? Ask an admin to send you an invite email."; }
// Focus the first empty box and, when an admin has set it up, show the Google button.
let LOGIN_CFG = null;
async function afterLoginRender() {
  setTimeout(() => { const u = document.getElementById("login_user") || document.getElementById("su_full") || document.getElementById("su_code"), p = document.getElementById("team_pw"); const f = u && !u.value ? u : p || u; if (f) f.focus(); });
  if (UI.adminLogin || UI.forgot || UI.signupDone || UI.googleNew || UI.verify || !CONN.url) return;
  // What this script answered last time shows at once; a fresh answer replaces it when it arrives.
  if (LOGIN_CFG === null) {
    try { const c = JSON.parse(localStorage.getItem("dt_login_cfg") || "null"); if (c && c.url === CONN.url) { LOGIN_CFG = c.cfg; showLoginCfg(); } } catch (e) {}
    try { const r = await fetch(CONN.url + "?action=loginConfig"); LOGIN_CFG = await r.json(); if (LOGIN_CFG.ok) localStorage.setItem("dt_login_cfg", JSON.stringify({ url: CONN.url, cfg: LOGIN_CFG })); } catch (e) { LOGIN_CFG = LOGIN_CFG || {}; }
    // an old script (no sign-up, or no answer at all): go to the team's current one
    if (TEAM_URL && CONN.url !== TEAM_URL && !LOGIN_CFG.signup && needsLogin()) { LOGIN_CFG = null; return openTeamLogin(); }
  }
  showLoginCfg();
}
function showLoginCfg() {
  const nh = document.getElementById("new_here"); if (nh) nh.innerHTML = newHere();
  const sf = document.getElementById("signup_form"); if (sf && sf.dataset.mode !== joinMode()) return render(); // drawn from last time's answer
  if (LOGIN_CFG && LOGIN_CFG.googleClientId) showGoogleButton(LOGIN_CFG.googleClientId);
}
function showGoogleButton(clientId) {
  const draw = () => {
    const el = document.getElementById("g_btn"); const g = window.google; if (!el || !g || !g.accounts) return;
    g.accounts.id.initialize({ client_id: clientId, callback: (r) => googleLogin(r.credential), ux_mode: "popup" });
    g.accounts.id.renderButton(el, { theme: "outline", size: "large", text: UI.signup ? "signup_with" : "continue_with", width: Math.min(360, el.clientWidth || 360) });
    const or = document.getElementById("g_or"); if (or) or.hidden = false;
  };
  if (window.google && window.google.accounts) return draw();
  if (!document.getElementById("gsi_js")) { const sc = document.createElement("script"); sc.id = "gsi_js"; sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = draw; document.head.appendChild(sc); }
}
function loginErr(msg, ok) { const el = document.getElementById("login_err"); if (el) { el.textContent = msg; el.className = "auth-err " + (ok ? "up" : "down"); } }
async function postPublic(body) {
  const r = await fetch(CONN.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
  return r.json();
}
async function finishLogin(j, cred) {
  FRESH_LOGIN = true; CONN.key = j.token; localStorage.setItem("dt_conn", JSON.stringify(CONN)); setMe(j.me); SETUP = null; UI.forgot = false;
  // Ask the browser to save the login (Chrome, Edge); Safari and Firefox offer it from the form itself.
  if (cred && window.PasswordCredential && navigator.credentials) { try { await navigator.credentials.store(new PasswordCredential({ id: cred.id, password: cred.password, name: (j.me && j.me.name) || cred.id })); } catch (e) {} }
  loginErr("Opening the tracker…", true); delCache(); await loadAll(j.load); location.hash = "#/" + homeRoute(myDept()); render(); toast("Welcome, " + String((j.me && j.me.name) || "").split(" ")[0]);
}
function oldScriptMsg(err) { return /wrong passcode|unknown action|not allowed/i.test(err || "") ? "Personal logins aren't switched on yet: the Apps Script needs the new version deployed. Ask an admin." : err; }
async function personalLogin() {
  const user = ((document.getElementById("login_user") || {}).value || "").trim(), password = (document.getElementById("team_pw") || {}).value || "";
  if (!user || !password) return loginErr("Enter your email or user name and your password.");
  if (personalLogin.busy) return; personalLogin.busy = true;
  loginErr("Logging in…", true);
  try { await personalLoginNow(user, password); } finally { personalLogin.busy = false; }
}
async function personalLoginNow(user, password) {
  let j; try { j = await postPublic({ action: "login", user, password, load: true }); } catch (e) { return loginErr("Couldn't reach the tracker (" + e.message + "). Check your internet and try again."); }
  if (!j.ok) return loginErr(oldScriptMsg(j.error) || "Login failed");
  await finishLogin(j, { id: user, password });
}
async function googleDept() {
  const dept = (document.getElementById("su_dept") || {}).value; if (!dept) return loginErr("Pick your department.");
  const word = ((document.getElementById("su_word") || {}).value || "").trim(); if (byWord() && !word) return loginErr("Type the special word.");
  await googleLogin(UI.googleNew.credential, dept, word);
}
async function googleLogin(credential, dept, word) {
  loginErr("Signing you in…", true);
  let j; try { j = await postPublic({ action: "googleLogin", credential, dept, word, load: true }); } catch (e) { return loginErr("Couldn't reach the tracker (" + e.message + ")."); }
  if (j.needDept) { UI.googleNew = { credential, email: j.email }; return render(); }
  if (!j.ok) return loginErr(oldScriptMsg(j.error) || "Google sign-in didn't work");
  if (j.pending) return signupSent(j);
  UI.signup = false; UI.googleNew = null; await finishLogin(j, null);
}
function signupSent(j) { UI.signup = false; UI.googleNew = null; UI.signupDone = j.message || "An admin has to approve you before you can log in."; render(); }
async function signUp() {
  const v = (id) => ((document.getElementById(id) || {}).value || "");
  const name = v("su_full").trim(), username = v("su_name").trim().toLowerCase(), email = v("su_mail").trim().toLowerCase(), password = v("su_pw"), dept = v("su_dept"), word = v("su_word").trim(), withWord = byWord();
  if (name.length < 2) return loginErr("Enter your full name.");
  if (!dept) return loginErr("Pick your department.");
  if (withWord && !/^\S+@\S+\.\S+$/.test(email)) return loginErr("Enter your email address.");
  if (!withWord && !/^[a-z0-9._-]{3,30}$/.test(username)) return loginErr("User name: 3 to 30 letters, numbers, dots, dashes or underscores.");
  if (password.length < 8) return loginErr("Use at least 8 characters for the password.");
  if (password !== v("su_pw2")) return loginErr("The two passwords don't match.");
  if (withWord && !word) return loginErr("Type the special word.");
  if (signUp.busy) return; signUp.busy = true; loginErr("Sending…", true);
  let j; try { j = await postPublic(withWord ? { action: "signUp", name, email, password, dept, word } : { action: "signUp", name, username, password, dept }); } catch (e) { return loginErr("Couldn't reach the tracker (" + e.message + "). Check your internet and try again."); } finally { signUp.busy = false; }
  if (!j.ok) return loginErr(oldScriptMsg(j.error) || "Couldn't sign you up");
  UI.lastUser = email || username; if (!j.verify) return signupSent(j);
  UI.signup = false; UI.verify = { token: j.verify, email: j.email, password }; render(); // the password stays in memory, for the browser to save
}
async function verifySignup() {
  const code = ((document.getElementById("su_code") || {}).value || "").replace(/\D/g, ""), was = UI.verify; if (code.length !== 6) return loginErr("Type the 6 digits from the email.");
  if (verifySignup.busy) return; verifySignup.busy = true; loginErr("Checking…", true);
  let j; try { j = await postPublic({ action: "verifySignup", verify: was.token, code, load: true }); } catch (e) { return loginErr("Couldn't reach the tracker (" + e.message + "). Check your internet and try again."); } finally { verifySignup.busy = false; }
  if (!j.ok) { if (j.again) { UI.verify = null; UI.signup = true; render(); } return loginErr(j.error || "That didn't work"); }
  UI.verify = null; await finishLogin(j, { id: was.email, password: was.password });
}
async function requestReset() {
  const user = ((document.getElementById("login_user") || {}).value || "").trim(); if (!user) return loginErr("Enter your email or user name.");
  let j; try { j = await postPublic({ action: "requestReset", user }); } catch (e) { return loginErr("Couldn't reach the tracker (" + e.message + ")."); }
  if (!j.ok) return loginErr(oldScriptMsg(j.error) || "Couldn't send the link");
  loginErr(j.message || "Check your email for the link.", true);
}
// Invite / reset link: choose a user name and password. The email box is the one the browser saves the password under.
function pageSetup() {
  if (!SETUP.info) {
    if (!SETUP.loading) { SETUP.loading = true; postPublic({ action: "inviteInfo", token: SETUP.token }).then((j) => { SETUP.info = j.ok ? j : { error: oldScriptMsg(j.error) || "This link doesn't work." }; render(); }).catch((e) => { SETUP.info = { error: "Couldn't reach the tracker (" + e.message + ")." }; render(); }); }
    return `<div class="auth"><div class="auth-card"><p class="muted">Opening your invite…</p></div></div>`;
  }
  const i = SETUP.info;
  if (i.error) return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Link not valid</h1><p class="muted">${h(i.error)}</p><button class="primary wide" onclick="SETUP=null;render()">Go to log in</button></div></div>`;
  const reset = i.kind === "reset";
  return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div>
  <h1>${reset ? "Choose a new password" : "Hi " + h(String(i.name || "").split(" ")[0]) + ", set up your login"}</h1>
  <p class="muted">${reset ? "Pick a new password for your account." : "Pick a user name and password. Your browser will offer to save them so you don't have to type them again."}</p>
  <form method="post" action="#" onsubmit="event.preventDefault();acceptInvite()">
  <label class="q" for="su_email">Your email (user ID)</label><input type="email" id="su_email" name="username" autocomplete="username" value="${h(i.email)}" readonly>
  <label class="q" for="su_name">User name <span class="muted">(optional, a short name you can log in with)</span></label><input type="text" id="su_name" autocomplete="off" autocapitalize="none" spellcheck="false" value="${h(i.username || "")}" placeholder="e.g. ${h(String(i.name || "").split(" ")[0].toLowerCase())}">
  <label class="q" for="su_pw">Password <span class="muted">(at least 8 characters)</span></label><input type="password" id="su_pw" name="new-password" autocomplete="new-password">
  <label class="q" for="su_pw2">Type it again</label><input type="password" id="su_pw2" autocomplete="new-password">
  <button class="primary wide" type="submit">${reset ? "Save and log in" : "Create my login"}</button></form>
  <p id="login_err" class="down auth-err"></p></div></div>`;
}
async function acceptInvite() {
  const v = (id) => ((document.getElementById(id) || {}).value || "");
  const username = v("su_name").trim().toLowerCase(), password = v("su_pw");
  if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) return loginErr("User name: 3 to 30 letters, numbers, dots, dashes or underscores.");
  if (password.length < 8) return loginErr("Use at least 8 characters for the password.");
  if (password !== v("su_pw2")) return loginErr("The two passwords don't match.");
  let j; try { j = await postPublic({ action: "acceptInvite", token: SETUP.token, username, password, load: true }); } catch (e) { return loginErr("Couldn't reach the tracker (" + e.message + ")."); }
  if (!j.ok) return loginErr(j.error || "Couldn't save your login");
  if (!j.token) { SETUP = null; UI.lastUser = v("su_email"); render(); return setTimeout(() => loginErr(j.note || "Password saved.", true)); }
  await finishLogin(j, { id: v("su_email"), password });
}
async function changeMyPassword() {
  openForm("Change my password", [{ k: "old", label: "Current password", type: "password" }, { k: "pw", label: "New password (at least 8 characters)", type: "password" }, { k: "pw2", label: "New password again", type: "password" }], {}, async (v) => {
    if (String(v.pw || "").length < 8) throw new Error("Use at least 8 characters");
    if (v.pw !== v.pw2) throw new Error("The two new passwords don't match");
    await api({ action: "changeMyPassword", oldPassword: v.old, newPassword: v.pw }); toast("Password changed");
  });
}
let LOGINS = null, SIGNUPS = []; // SIGNUPS: people who signed up on the login page and wait for an admin
// The special word for sign-up. Only an admin's page can ask for it; it is kept in memory.
let TEAM_WORD = null, TECH_WORD = "";
async function loadTeamWord(change) {
  if (!isSheet() || !isAdmin() || SCRIPT_VERSION < 17) return false;
  if (TEAM_WORD === null || change) { const login = CONN.key; try { const j = await api(Object.assign({ action: "teamWord" }, change)); if (CONN.key !== login) return false; TEAM_WORD = j.word; TECH_WORD = j.tech || ""; } catch (e) { toast((change ? "Not saved: " : "Couldn't load the special word: ") + e.message, true); return false; } }
  const el = document.getElementById("word_box"); if (el && (change || !document.getElementById("team_word"))) el.innerHTML = teamWordBox();
  return true;
}
function teamMessage() {
  return `Hi team, please open our Delivery Tracker and sign up once:\n\n${teamLink()}\n\n1. Click Sign up.\n2. Use the Google button, or your email and a password.\n3. Choose your department${TEAM_WORD ? " and type our special word. Ask me if you don't know it" : ""}.\n\n${TEAM_WORD ? "If you use your email, you get a code by email to type in. After that you're in." : "I'll approve you, then you can log in."}`;
}
async function copyTeamMessage() { try { await navigator.clipboard.writeText(teamMessage()); toast("Message copied. The special word is not in it."); } catch (e) { prompt("Copy this message:", teamMessage()); } }
async function saveTeamWord() {
  const word = document.getElementById("team_word").value.trim(), tb = document.getElementById("tech_word"), tech = tb ? tb.value.trim() : "";
  if ((word && word.length < 5) || (tech && tech.length < 5)) return toast("Use at least 5 characters for the special word", true);
  if (!word && TEAM_WORD && !confirm("Remove the special word? Then you have to approve everyone who signs up.")) return;
  if (await loadTeamWord(tb ? { word, tech } : { word })) toast(word ? "Saved" : "Saved. Without a special word you approve new people");
}
function teamWordBox() {
  if (TEAM_WORD === null) return `<p class="muted small">Loading…</p>`;
  return `<label class="q" for="team_word"><b>Word for the team</b></label><div class="row"><input type="text" id="team_word" value="${h(TEAM_WORD)}" placeholder="No word yet" maxlength="40" autocomplete="off" style="flex:1;min-width:200px;max-width:320px"></div>
    ${SCRIPT_VERSION >= 18 ? `<label class="q" for="tech_word" style="margin-top:10px"><b>Word for Tech</b> <span class="muted">(a different one)</span></label><div class="row"><input type="text" id="tech_word" value="${h(TECH_WORD)}" placeholder="No word yet" maxlength="40" autocomplete="off" style="flex:1;min-width:200px;max-width:320px"></div>
    <p class="muted small">Tech sees and changes everything, including Settings and the saved keys. Only give this word to the tech team.${TECH_WORD ? "" : " Until you save one, nobody new can sign up as Tech."}</p>` : ""}
    <div class="row" style="margin-top:10px"><button class="primary" onclick="saveTeamWord()">Save</button><button onclick="copyTeamMessage()">Copy message for the team</button></div>
    ${TEAM_WORD ? "" : `<p class="small down">No special word is saved, so you still have to approve everyone who signs up.</p>`}`;
}
function teamWordPanel() { return SCRIPT_VERSION < 17 ? "" : `<h3 style="margin-top:22px">Special word for sign-up</h3><p class="muted small">New people type this word once when they sign up, and get in right away without approval. With a password they also type a code we email them. Nobody becomes an admin this way. Change the word when someone leaves the team.</p><div id="word_box">${teamWordBox()}</div>`; }
function signupsNotice() { return isSheet() && isAdmin() && SIGNUPS.length ? `<div class="notice warn"><b>${SIGNUPS.length} ${SIGNUPS.length === 1 ? "person is" : "people are"} waiting for access:</b> ${SIGNUPS.map((r) => h(r.name)).join(", ")}. <a href="#/settings">Approve or reject in Settings → Team & access</a></div>` : ""; }
function signupsPanel(users) {
  if (!SIGNUPS.length) return "";
  return `<h3 style="margin-top:22px">Waiting for approval (${SIGNUPS.length})</h3>
    <p class="muted small">These people signed up on the login page. They see nothing until you approve them. Only approve someone you know: anyone with the link can type any name.</p>
    <div class="tbl-wrap"><table class="t compact"><thead><tr><th>Person</th><th>Who is it?</th><th>Department</th><th></th></tr></thead><tbody>
    ${SIGNUPS.map((r) => `<tr><td><b>${h(r.name)}</b><div class="muted small">${r.email ? "Google: " + h(r.email) : "User name: " + h(r.username)} · ${h(fmtDate(String(r.at).slice(0, 10)))}</div></td>
      <td><select id="who_${h(r.id)}"><option value="">New person</option>${users.map((u) => `<option value="${h(u.id)}">${h(u.name)}</option>`).join("")}</select></td>
      <td><select id="dept_${h(r.id)}"><option value="">Pick one…</option>${DEPARTMENTS.map((d) => `<option value="${d.key}" ${r.dept === d.key ? "selected" : ""}>${h(d.label)}</option>`).join("")}</select>${r.dept ? `<div class="muted small">They picked this. Check it before you approve.</div>` : ""}</td>
      <td class="actbtns"><button class="sm primary" onclick="approveSignup('${h(r.id)}')">Approve</button><button class="sm" onclick="rejectSignup('${h(r.id)}')">Reject</button></td></tr>`).join("")}
    </tbody></table></div>`;
}
async function approveSignup(id) {
  const r = SIGNUPS.find((x) => x.id === id) || {}, userId = document.getElementById("who_" + id).value, dept = document.getElementById("dept_" + id).value;
  if (!dept) return toast("Pick a department first.", true);
  const who = userId ? userLabel(S.users, userId) : r.name;
  if (!confirm(`Give ${who} access as ${deptLabel(dept)}?` + (userId && r.email ? ` Their email on the team list becomes ${r.email}.` : ""))) return;
  try { await api({ action: "approveSignup", id, dept, userId }); } catch (e) { return toast(e.message, true); }
  await loadAll(); rerender(); toast(who + " can log in now");
}
async function rejectSignup(id) {
  const r = SIGNUPS.find((x) => x.id === id) || {};
  if (!confirm(`Reject ${r.name}'s sign-up? They don't get in, and can sign up again.`)) return;
  try { SIGNUPS = (await api({ action: "rejectSignup", id })).signups || []; } catch (e) { return toast(e.message, true); }
  rerender(); toast("Rejected");
}
// Admin: department per team member and their personal password (set here, kept hashed in the Apps Script only).
function teamLoginsPanel() {
  const users = (S.users || []).filter((u) => u.active !== false && u.active !== "false");
  const acc = accessMap(S);
  return `${teamWordPanel()}${signupsPanel(users)}<h3 style="margin-top:22px">Team logins</h3>
    <p class="muted small">Give each person a department, then press <b>Email invite</b>. They get an email with their user ID and a link to choose their own user name and password (the link works for 7 days). They see only their department's pages; admins${SCRIPT_VERSION >= 18 ? " and Tech" : ""} see everything. Passwords are stored hashed in the Apps Script, never in the Sheet or this page. ${LOGINS === null ? "<b>The Apps Script needs the new version deployed before logins work.</b>" : ""}</p>
    <div class="tbl-wrap"><table class="t compact"><thead><tr><th>Person</th><th>Department</th><th>Login</th><th></th></tr></thead><tbody>
    ${users.map((u) => { const has = (LOGINS || []).includes(u.id); return `<tr><td><b>${h(u.name)}</b><div class="muted small">${u.email ? h(u.email) : "No email yet: add it in Users directory above"}</div></td>
      <td><select onchange="setDept('${h(u.id)}',this.value)"><option value="">No access</option>${DEPARTMENTS.map((d) => `<option value="${d.key}" ${acc[u.id] === d.key ? "selected" : ""}>${h(d.label)}</option>`).join("")}</select></td>
      <td>${LOGINS === null ? "–" : has ? '<span class="badge green">Active</span>' : '<span class="badge gold">Not set up</span>'}</td>
      <td class="actbtns"><button class="sm primary" ${u.email ? "" : "disabled"} onclick="inviteUser('${h(u.id)}')">${has ? "Email reset link" : "Email invite"}</button><button class="sm" onclick="setUserPassword('${h(u.id)}')">Set password myself</button>${has ? `<button class="sm" onclick="removeUserLogin('${h(u.id)}')">Remove login</button>` : ""}</td></tr>`; }).join("")}
    </tbody></table></div>
    <h3 style="margin-top:22px">Sign in with Google</h3>
    <p class="muted small">Optional. Team members can then click "Continue with Google" and get in with the Google account of the email in the Users directory. Create an OAuth client ID (type: Web application) in Google Cloud Console with authorised JavaScript origin <code>https://surajmr134.github.io</code>, then paste the client ID here.</p>
    <div class="row"><input type="text" id="g_client" value="${h(S.googleClientId || "")}" placeholder="1234567890-abc.apps.googleusercontent.com" style="flex:1;min-width:260px"><button class="sm" onclick="saveGoogleClient()">Save</button></div>
    <p class="muted small" style="margin-top:14px">Pages per department: ${DEPARTMENTS.filter((d) => d.key !== "admin").map((d) => `<b>${h(d.label)}</b>: ${d.key === "tech" && SCRIPT_VERSION >= 18 ? "everything, with Settings" : DEPT_ROUTES[d.key].map((r) => r === "" ? "Dashboard" : r).join(", ")}`).join(" · ")}</p>`;
}
async function inviteUser(uid) {
  const u = findUser(S.users, uid) || {};
  if (!confirm("Email a login link to " + (u.name || "") + " at " + (u.email || "") + "? They choose their own user name and password from it.")) return;
  try { const r = await api({ action: "inviteUser", userId: uid }); toast("Link sent to " + (r.email || u.email)); }
  catch (e) { toast(oldScriptMsg(e.message) || e.message, true); }
}
async function saveGoogleClient() {
  const v = ((document.getElementById("g_client") || {}).value || "").trim();
  if (v && !/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(v)) return toast("That doesn't look like a Google client ID (it ends in .apps.googleusercontent.com).", true);
  toast("Saving…");
  // Say "on" only once the script itself, which the login page asks, answers with this client ID.
  for (let i = 0; ; i++) {
    S.googleClientId = v; await saveSettings(false); await settled();
    if (!isSheet()) break;
    if (SYNC.lastError || S.googleClientId !== v) return; // a message already says why
    let live = v; try { live = (await (await fetch(CONN.url + "?action=loginConfig")).json()).googleClientId || ""; } catch (e) { /* the save itself was accepted */ }
    if (live === v) break;
    if (i) return toast("The Google Sheet did not keep the client ID. Refresh the page and try again.", true);
    await loadAll(); // this browser's copy was wrong: once more from the latest
  }
  toast(v ? "Google sign-in is on" : "Google sign-in is off"); rerender();
}
async function setDept(uid, dept) {
  S.access = Object.assign({}, S.access || {}, { [uid]: dept || "none" });
  await saveSettings(false); toast(userLabel(S.users, uid) + ": " + deptLabel(dept)); rerender();
}
function setUserPassword(uid) {
  openForm("Password for " + userLabel(S.users, uid), [{ k: "pw", label: "New password (at least 8 characters)", type: "password" }, { k: "pw2", label: "Type it again", type: "password" }], {}, async (v) => {
    if (String(v.pw || "").length < 8) throw new Error("Use at least 8 characters");
    if (v.pw !== v.pw2) throw new Error("The two passwords don't match");
    const r = await api({ action: "setUserPassword", userId: uid, password: v.pw }); LOGINS = r.logins || LOGINS;
    toast("Password set. Share it with them in person or on a call, not in a group chat."); rerender();
  });
}
async function removeUserLogin(uid) {
  if (!confirm("Remove " + userLabel(S.users, uid) + "'s login? They are logged out everywhere and can't log in until you set a new password.")) return;
  const r = await api({ action: "removeUserLogin", userId: uid }); LOGINS = r.logins || LOGINS; toast("Login removed"); rerender();
}
function pageNoLink() {
  return `<div class="auth"><div class="auth-card"><div class="auth-brand">${h(S.agencyName || "HT Syndicate")} <span>Delivery Tracker</span></div><h1>Open your invite link</h1><p class="muted">To get in, open the invite email an admin sent you and press the link in it. No invite? Open the team link once (it ends in <code>#join=…</code>), then log in or sign up.</p>${TEAM_URL ? `<button class="primary wide" onclick="openTeamLogin()">Log in to the team tracker</button>` : ""}
  <p class="auth-foot"><a href="javascript:void 0" onclick="localStorage.setItem('dt_local_ok','1');render()">Use the tracker on this browser only</a> · <a href="#/settings">Settings</a></p></div></div>`;
}
// The team password is swapped for a login token, so this browser never keeps the password itself. An Apps Script older
// than version 11 has no tokens: there the password is used as before.
async function teamToken(url, password, onLoad) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "teamLogin", password, key: password, load: !!onLoad }) });
  const j = await r.json();
  if (j.ok) { if (onLoad) onLoad(j.load); return j.token; }
  if (/unknown action/i.test(j.error || "")) return password;
  throw new Error(j.error || "Request failed");
}
async function teamLogin() {
  const key = document.getElementById("team_pw").value.trim(); if (!key) return;
  if (teamLogin.busy) return; teamLogin.busy = true; loginErr("Opening the tracker…", true);
  let token, data; try { token = await teamToken(CONN.url, key, (d) => { data = d; }); }
  catch (e) { const msg = /too many/i.test(e.message) ? e.message : /wrong passcode/i.test(e.message) ? "That password isn't right. Check it with Suraj (it's case-sensitive)." : "Couldn't reach the tracker's Google Sheet (" + e.message + "). Ask Suraj to check the Apps Script is deployed with access set to “Anyone”."; loginErr(msg); return toast(msg, true); }
  finally { teamLogin.busy = false; }
  FRESH_LOGIN = true; CONN.key = token; localStorage.setItem("dt_conn", JSON.stringify(CONN)); setMe({ id: "", name: "", dept: "admin" }); UI.adminLogin = false;
  await loadAll(data); render(); addWhatsappCharges(); toast("Welcome in");
}
// ---------- shared team keys ----------
// Suraj shares his browser's keys once; every logged-in team browser then gets them on its own (stored only in the
// Apps Script's Script properties and in each browser, never in the public repo or the Sheet).
function myKeys() {
  let fb = {}; try { fb = JSON.parse(localStorage.getItem("fb.settings") || "{}"); } catch (e) { fb = {}; }
  const form = formSync();
  return { metaToken: metaToken(), formSyncUrl: form.url || "", formSyncKey: form.key || "", claudeKey: fb.apiKey || "" };
}
// Which of this browser's keys came from (or are the same as) the team's shared ones: those are removed at log out and come
// back at the next login. Keys someone typed in only here are theirs and stay.
function noteSharedKeys(k) {
  if (!k || typeof k !== "object") return;
  const mine = myKeys(), had = sharedKeys();
  const on = { meta: k.metaToken ? k.metaToken === mine.metaToken : had.meta, form: k.formSyncKey ? k.formSyncKey === mine.formSyncKey : had.form, claude: k.claudeKey ? k.claudeKey === mine.claudeKey : had.claude };
  localStorage.setItem("dt_shared_keys", JSON.stringify(on));
}
function sharedKeys() { try { return JSON.parse(localStorage.getItem("dt_shared_keys") || "{}"); } catch (e) { return {}; } }
function forgetSharedKeys() {
  const on = sharedKeys(); let fb = {}; try { fb = JSON.parse(localStorage.getItem("fb.settings") || "{}"); } catch (e) { fb = {}; }
  if (on.meta) localStorage.removeItem("dt_meta_token");
  if (on.form) { localStorage.removeItem("dt_form"); delete fb.formSyncUrl; delete fb.formSyncKey; }
  if (on.claude) delete fb.apiKey;
  if (on.form || on.claude) localStorage.setItem("fb.settings", JSON.stringify(fb));
  localStorage.removeItem("dt_shared_keys"); TEAM_KEYS = {};
}
function applyTeamKeys(k) {
  if (!k || typeof k !== "object") return;
  if (k.metaToken && k.metaToken !== metaToken()) localStorage.setItem("dt_meta_token", k.metaToken);
  if (k.formSyncUrl && k.formSyncKey) localStorage.setItem("dt_form", JSON.stringify({ url: k.formSyncUrl, key: k.formSyncKey }));
  let fb = {}; try { fb = JSON.parse(localStorage.getItem("fb.settings") || "{}"); } catch (e) { fb = {}; }
  const patch = {};
  if (k.claudeKey && fb.apiKey !== k.claudeKey) { patch.apiKey = k.claudeKey; patch.practice = false; }
  if (k.formSyncUrl && k.formSyncKey && (fb.formSyncUrl !== k.formSyncUrl || fb.formSyncKey !== k.formSyncKey)) { patch.formSyncUrl = k.formSyncUrl; patch.formSyncKey = k.formSyncKey; }
  if (Object.keys(patch).length) localStorage.setItem("fb.settings", JSON.stringify(Object.assign(fb, patch)));
  TEAM_KEYS = k; noteSharedKeys(k);
}
let TEAM_KEYS = {}, WEAK_PASSCODE = false;
async function shareKeys(off) {
  const k = off ? {} : myKeys();
  if (!off && !k.metaToken && !k.claudeKey && !k.formSyncUrl) return toast("This browser has no keys saved yet (Meta token, form sync or Claude API key).", true);
  if (!confirm(off ? "Stop sharing keys? Browsers that have them keep them until they log out." : "Share this browser's keys with everyone who has the team password?")) return;
  try { await api({ action: "setTeamKeys", keys: k }); } catch (e) { return toast(/unknown action/i.test(e.message) ? "The Sheet is running the old script. Paste the new Code.gs and deploy a new version first." : e.message, true); }
  TEAM_KEYS = k; if (off) localStorage.removeItem("dt_shared_keys"); else noteSharedKeys(k); // when sharing stops, the keys in this browser are its own again
  toast(off ? "Keys no longer shared" : "Keys shared: team browsers pick them up next time they open the tracker"); rerender();
}
function keysLine(k) { return [["Meta token", k.metaToken], ["Onboarding form sync", k.formSyncUrl], ["Claude API key (Build foundation)", k.claudeKey]].map(([n, v]) => `${v ? "✓" : "✗"} ${n}`).join(" · "); }
function teamLink() { return location.origin + location.pathname + (CONN.url === TEAM_URL ? "" : "#join=" + encodeURIComponent(CONN.url)); }
async function copyTeamLink() { try { await navigator.clipboard.writeText(teamLink()); toast("Team link copied"); } catch (e) { prompt("Copy this link:", teamLink()); } }
async function changeTeamPassword() {
  const a = document.getElementById("tp_new").value.trim(), b = document.getElementById("tp_new2").value.trim();
  if (a.length < 10) return toast("Use at least 10 characters", true);
  if (a !== b) return toast("The two passwords don't match", true);
  if (!confirm("Change the team password? Everyone else will be asked for the new one next time they open the tracker.")) return;
  let j; try { j = await api({ action: "setPasscode", passcode: a }); } catch (e) { return toast(/unknown action/i.test(e.message) ? "The Sheet is running the old script. Paste the new Code.gs and deploy a new version first." : e.message, true); }
  if (j.token) CONN.key = j.token; else if (!(ME && ME.id)) CONN.key = a;
  if (SAVED_KEYS) SAVED_KEYS.passcode = a;
  WEAK_PASSCODE = false; localStorage.setItem("dt_conn", JSON.stringify(CONN)); toast("Team password changed"); rerender();
}
function logout() {
  if (!confirm("Log out of the tracker on this browser?")) return;
  if (/^[0-9a-f]{64}$/.test(CONN.key)) apiNow({ action: "logout" }).catch(() => {});
  forgetSharedKeys(); CONN.key = ""; localStorage.setItem("dt_conn", JSON.stringify(CONN)); setMe(null); delCache(); DB = emptyDb(); normalise(); render();
}
async function connectSheet() {
  const url = document.getElementById("c_url").value.trim(), box = document.getElementById("c_key").value.trim();
  const typed = url === CONN.url && CONN.key && SAVED_KEYS && box === SAVED_KEYS.passcode ? "" : box; // the saved password, not a new one: keep this login
  let key = typed || (url === CONN.url ? CONN.key : "");
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return toast("That doesn't look like an Apps Script web app URL", true);
  try { if (typed) key = await teamToken(url, typed); GET_ONLY = false; LAST_LOAD = null; const j = await fetchAll(url, key); if (!j.ok) throw new Error(j.error); }
  catch (e) { return toast("Couldn't connect: " + e.message, true); }
  FRESH_LOGIN = true; CONN = { url, key }; localStorage.setItem("dt_conn", JSON.stringify(CONN)); localStorage.setItem("dt_own_url", url);
  await loadAll(); render(); toast("Connected to the Google Sheet");
}
function disconnectSheet() { if (!confirm("Disconnect? The page will go back to data saved in this browser.")) return; forgetSharedKeys(); CONN = {}; localStorage.removeItem("dt_conn"); localStorage.setItem("dt_disconnected", "1"); loadAll().then(render); }
async function pushLocalToSheet() {
  const local = (await readLocal("dt_db")) || {};
  if (!confirm("Copy everything saved in this browser into the Google Sheet? Records with the same id are overwritten.")) return;
  toast("Copying…");
  for (const t of TABLE_NAMES) if ((local[t] || []).length) { DB[t] = DB[t].filter((r) => !local[t].some((x) => x.id === r.id)); await saveRecs(t, local[t]); }
  await synced(); await delLocal("dt_db"); await loadAll(); render(); toast("Copied to the Sheet");
}
async function saveSourceKeys() {
  if (!isSheet()) return toast("Connect the Google Sheet first.", true);
  const keys = {
    ghlToken: (document.getElementById("k_ghlToken") || {}).value || "",
    ghlLocationId: (document.getElementById("k_ghlLocationId") || {}).value || "",
    ghlPipelineId: (document.getElementById("k_ghlPipelineId") || {}).value || "",
    metaToken: (document.getElementById("k_metaToken") || {}).value || "",
    salesSheetId: (document.getElementById("k_salesSheetId") || {}).value || "",
  };
  try { // the tokens first: a refused or slow settings save reloads the page and would empty the boxes before they are sent
    const r = await api({ action: "setSourceKeys", keys });
    GHL = !!(r.result && r.result.ghl); META_TOKEN = !!(r.result && r.result.meta) || META_TOKEN;
    if (SAVED_KEYS) ["ghlToken", "metaToken"].forEach((k) => { if (keys[k].trim()) SAVED_KEYS[k] = keys[k].trim(); });
    S.ghlLocationId = keys.ghlLocationId.trim(); S.ghlPipelineId = keys.ghlPipelineId.trim(); S.salesSheetId = keys.salesSheetId.trim();
    await saveSettings(false); await settled();
    toast("Source keys saved on the Sheet script"); rerender();
  } catch (e) {
    if (/unknown action/i.test(e.message)) { SCRIPT_OUTDATED = true; return toast("Paste the new Code.gs, deploy a New version, then run setup.", true); }
    toast(e.message, true);
  }
}
async function saveSettingsForm() {
  ["agencyName", "ownerEmail", "trackerUrl", "salesSheetId"].forEach((k) => { const el = document.getElementById("s_" + k); if (el) S[k] = el.value.trim(); });
  ["renewalDays", "stuckGraceDays", "budgetDaysWarn", "repeatDays", "newClientDays", "launchDays", "whatsappSetupFee", "whatsappMonthlyFee", "cashfreeMinAmount", "cashfreeClientMinAmount"].forEach((k) => (S[k] = num(document.getElementById("s_" + k).value)));
  S.plans = readEditor("ed_plans", PLAN_COLS); S.stages = readEditor("ed_stages", STAGE_COLS); S.team = readEditor("ed_team", TEAM_COLS); S.sessionTypes = readEditor("ed_sessions", SESSION_COLS).map((t) => Object.assign(t, { key: t.key || normName(t.label).replace(/\s+/g, "_").slice(0, 12) }));
  const edited = [...document.querySelectorAll("#ed_users tbody tr")].map((tr) => { const o = {}; USER_COLS.forEach((c) => { const el = tr.querySelector(`[data-k="${c.k}"]`); o[c.k] = el ? el.value.trim() : ""; }); return o; }).filter((o) => o.name);
  const kept = [];
  edited.forEach((u) => {
    const id = /^USR-\d+$/i.test(u.id) ? u.id.toUpperCase() : nextUserId(kept.concat(S.users || []));
    kept.push({ id, name: u.name, shortName: firstName(u.name), role: u.role, function: u.function, email: u.email, phone: u.phone, active: u.active !== "false", createdAt: ((S.users || []).find((x) => x.id === id) || {}).createdAt || TODAY });
  });
  S.users = kept.length ? kept : ensureUsers(S.users, S.team);
  S.team = syncTeamFromUsers(S.team, S.users);
  await saveSettings();
  await saveRecs("users", S.users.map((u) => Object.assign({}, u, { active: u.active ? "true" : "false" })));
  toast("Settings saved"); rerender();
}
async function saveTemplate(k) { S.templates[k] = { subject: document.getElementById("t_subject").value, body: document.getElementById("t_body").value }; await saveSettings(false); toast("Email saved"); }
async function resetTemplate(k) { S.templates[k] = JSON.parse(JSON.stringify(DEFAULT_SETTINGS.templates[k])); await saveSettings(false); rerender(); }
function exportJson() { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB, null, 1)], { type: "application/json" })); a.download = "delivery-tracker-backup-" + TODAY + ".json"; a.click(); }
function importJson() {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json";
  inp.onchange = async () => {
    const d = JSON.parse(await inp.files[0].text());
    // A file with "replaceClients": true is a full client list: clients not in it are removed, with their milestones,
    // payments, calls and other records. Download a backup first if you may want them back.
    const keep = d.replaceClients ? new Set((d.clients || []).map((c) => c.id)) : null;
    const gone = keep ? DB.clients.filter((c) => !keep.has(c.id)) : [];
    const msg = keep ? `Replace the client list with the ${keep.size} clients in this file?\n\n${gone.length} clients will be removed with all their records:\n${gone.map((c) => c.name).join(", ")}` : "Restore this backup? Records with the same id are replaced.";
    if (!confirm(msg)) return;
    for (const t of TABLE_NAMES) if ((d[t] || []).length) await saveRecs(t, d[t]);
    if (keep) {
      DB.clients = DB.clients.filter((c) => keep.has(c.id));
      for (const t of TABLE_NAMES) if (t !== "clients" && t !== "settings") DB[t] = DB[t].filter((r) => !r.clientId || keep.has(r.clientId));
      persistLocal();
      if (isSheet()) { queueSheet({ action: "replaceClients", keep: [...keep] }); SYNC.reload = true; }
    }
    normalise(); render(); toast(keep ? `Client list replaced: ${keep.size} clients, ${gone.length} removed` : "Restored");
  };
  inp.click();
}

// ====================== onboarding form → clients (in the browser) ======================
// Uses the Foundation Builder's form-sync web app (same link and key), so new responses become clients here too.
function formSync() {
  const own = JSON.parse(localStorage.getItem("dt_form") || "{}");
  if (own.url) return own;
  try { const fb = JSON.parse(localStorage.getItem("fb.settings") || "{}"); return { url: fb.formSyncUrl || "", key: fb.formSyncKey || "" }; } catch (e) { return { url: "", key: "" }; }
}
async function pullForm(quiet) {
  if (needsLogin()) return;
  if (!["clients", "milestones", "payments"].every(canSave)) { if (!quiet) toast("The Sheet adds new form responses by itself every 15 minutes."); return; } // this login can't save all of a new client
  const f = formSync(); if (!f.url || !f.key || pullForm.busy) return;
  pullForm.busy = true;
  try {
    const r = await fetch(f.url, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ key: f.key }), redirect: "follow" });
    const data = JSON.parse(await r.text()); if (!data.ok) throw new Error(data.error || "refused");
    const done = JSON.parse(localStorage.getItem("dt_form_done") || "{}");
    const res = (data.responses || []).map((x) => { const d = new Date(x.submittedAt); return Object.assign({}, x, { localAt: isNaN(d) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace("T", " ") }); });
    const out = formIntake(DB, res, S, done, (p, k) => p + "_f" + String(k).replace(/[^A-Za-z0-9_]/g, "").slice(-24));
    if (out.clients.length) await saveRecs("clients", out.clients);
    if (out.milestones.length) await saveRecs("milestones", out.milestones);
    if (out.payments && out.payments.length) await saveRecs("payments", out.payments);
    out.ids.forEach((id) => (done[id] = 1)); localStorage.setItem("dt_form_done", JSON.stringify(done));
    localStorage.setItem("dt_form_checked", new Date().toISOString());
    if (out.ids.length) { toast(`Onboarding form: ${out.ids.length} new response${out.ids.length > 1 ? "s" : ""} added to the tracker`); softRerender(); }
    else if (!quiet) toast("Onboarding form checked: nothing new");
  } catch (e) { if (!quiet) toast("Onboarding form: " + e.message, true); }
  finally { pullForm.busy = false; }
}
async function saveFormSync() {
  const url = document.getElementById("f_url").value.trim(), key = document.getElementById("f_key").value.trim();
  if (url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return toast("That doesn't look like an Apps Script web app URL", true);
  localStorage.setItem("dt_form", JSON.stringify({ url, key })); await pullForm(false); rerender();
}
// "Check the form now": it can take a few minutes, so the panel shows that it is running and keeps the answer.
const FORM_CHECK = { since: 0, text: "", bad: false };
function formCheckHtml() {
  const c = FORM_CHECK, secs = Math.round((Date.now() - c.since) / 1000);
  if (c.since) return `<div class="notice" style="margin:14px 0 0"><b>Checking the onboarding form…</b> ${secs} seconds so far. This can take a few minutes. Keep this page open.</div>`;
  return c.text ? `<div class="notice ${c.bad ? "warn" : ""}" style="margin:14px 0 0">${h(c.text)}</div>` : "";
}
function showFormCheck() {
  const box = document.getElementById("form_check"), btn = document.getElementById("form_check_btn");
  if (box) box.innerHTML = formCheckHtml();
  if (btn) btn.disabled = !!FORM_CHECK.since;
}
async function syncFormServer() {
  if (FORM_CHECK.since) return;
  Object.assign(FORM_CHECK, { since: Date.now(), text: "", bad: false }); showFormCheck();
  const tick = setInterval(showFormCheck, 1000), at = () => " (" + new Date().toLocaleTimeString("en-IN", { timeStyle: "short" }) + ")";
  let text, bad = false;
  try {
    const x = (await api({ action: "syncForm" })).result || {}, n = num(x.clients), lost = x.unmatched || [];
    if (x.error) { bad = true; text = "The Sheet couldn't check the form: " + x.error; }
    else {
      text = `Done. The form has ${num(x.responses)} response${num(x.responses) === 1 ? "" : "s"}. ` + (n ? `${n} client${n === 1 ? " was" : "s were"} added or updated.` : "Nothing new to add.");
      if (lost.length) text += ` No Part 1 found for: ${lost.map((u) => `${u.name || u.email} (Part ${u.part})`).join(", ")}.`;
      await loadAll();
    }
  } catch (e) {
    bad = true;
    text = /Unknown action/.test(e.message) ? "The Sheet is still running the old script. In Apps Script: Deploy → Manage deployments → pencil → Version: New version → Deploy. Then try again."
      : e instanceof TypeError || e instanceof SyntaxError ? "No answer came back from the Sheet's script. It may still have finished: refresh the page in a few minutes and look at All clients." : "The check didn't work: " + e.message;
  } finally { clearInterval(tick); }
  Object.assign(FORM_CHECK, { since: 0, text: text + at(), bad });
  softRerender(); showFormCheck(); toast(text, bad);
}

// ====================== Build foundation (the Foundation Builder, inside the tracker) ======================
const FOUNDATION_URL = "__FOUNDATION_URL__";
function pageFoundation() {
  return `<div class="fb-head"><h1>Build foundation</h1><a href="${FOUNDATION_URL}" target="_blank">Open in its own tab</a></div>
  <iframe data-fb class="fb-frame" src="${FOUNDATION_URL}" title="Foundation Builder"></iframe>`;
}

// ====================== sample data ======================
async function loadDemo() {
  if (DB.clients.length && !confirm("Add sample clients next to your existing data? (They are named 'Sample: …' so you can delete them later.)")) return;
  const have = {};
  S.team = ensureTeam(S.team);
  S.team.forEach((t) => { if (t.name) have[t.name.toLowerCase()] = 1; });
  (DEFAULT_SETTINGS.team || []).forEach((d) => { if (d.name && !have[d.name.toLowerCase()]) S.team.push({ name: d.name, email: "", phone: "" }); });
  S.users = ensureUsers(S.users, S.team);
  await saveSettings();
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const people = [["Anjali Mehta", "Mindful Money Coaching", 0, 380], ["Rohit Sharma", "FitAfter40", 1, 200], ["Kavya Iyer", "Career Leap Academy", 2, 75], ["Vikram Rao", "Trade Smart Academy", 0, 25], ["Neha Kapoor", "Glow Within Wellness", 1, 6], ["Arjun Nair", "Founder Sales Lab", 2, 100]];
  const recs = { clients: [], milestones: [], calls: [], actions: [], payments: [], performance: [], meta: [], budgets: [] };
  const mgrs = ["Suraj", "Ritesh", "Joevita", "Pawan", "Shivani", "Anjali"];
  people.forEach(([name, biz, pi, ago], idx) => {
    const plan = S.plans.filter((p) => num(p.price))[pi % 2] || S.plans[0];
    const start = addDays(TODAY, -ago);
    const firstLead = plan.startsAt === "first_lead" && ago > 30 ? addDays(start, 30) : "";
    let end = termEnd(plan.startsAt === "first_lead" ? firstLead || start : start, plan.termDays);
    if (plan.startsAt === "first_lead" && !firstLead) end = "";
    if (idx === 0) end = addDays(TODAY, 9); // renewal due
    if (idx === 1) end = addDays(TODAY, -4); // term ended
    const c = { id: uid("c"), name: "Sample: " + name, business: biz, email: name.split(" ")[0].toLowerCase() + "@example.com", phone: "98765" + String(10000 + idx).slice(-5), plan: plan.name, manager: mgrs[idx % mgrs.length], startDate: start, firstLeadDate: firstLead, endDate: end, contractValue: num(plan.price), adAccountId: "", status: "active", notes: "", createdAt: start };
    recs.clients.push(c);
    const ms = buildMilestones(c);
    const reached = idx === 3 ? 2 : idx === 4 ? 1 : idx === 2 ? 5 : ms.length - 1;
    let shift = 0;
    ms.forEach((m, i) => {
      if (m.dueDate) m.dueDate = addDays(m.dueDate, shift);
      if (i < reached) { const late = rnd() < 0.35 ? 1 + Math.floor(rnd() * 5) : 0; m.doneDate = addDays(m.dueDate, late - (late ? 0 : Math.floor(rnd() * 2))); if (late) { m.delayBy = m.owner === "client" || rnd() < 0.3 ? "client" : "us"; m.delayReason = m.delayBy === "client" ? "Waiting for client inputs" : "Team bandwidth"; shift += late; } }
    });
    recs.milestones.push(...ms);
    // payments: plan fee in 2 instalments
    const fee = num(plan.price);
    recs.payments.push({ id: uid("p"), clientId: c.id, kind: "new", description: plan.name + " fee, part 1", amount: fee / 2, dueDate: start, paidAmount: fee / 2, paidDate: addDays(start, 1), method: "UPI", notes: "" });
    const due2 = addDays(start, 30); const paid2 = idx !== 4 && idx !== 2;
    recs.payments.push({ id: uid("p"), clientId: c.id, kind: "instalment", description: plan.name + " fee, part 2", amount: fee / 2, dueDate: due2, paidAmount: paid2 && due2 <= TODAY ? fee / 2 : "", paidDate: paid2 && due2 <= TODAY ? addDays(due2, 2) : "", method: paid2 ? "Bank transfer" : "", notes: "" });
    // meta daily data from "ads live" (approx 30 days after start)
    const live = idx === 3 || idx === 4 ? null : addDays(start, 28);
    if (live && live <= TODAY) {
      const base = [3500, 2500, 1800, 0, 0, 5000][idx]; let total = 0;
      for (let d = live; d < TODAY; d = addDays(d, 1)) {
        const age = daysBetween(live, d); const growth = 1 + Math.min(age, 120) / 160; const sp = Math.round(base * growth * (0.75 + rnd() * 0.5));
        const imp = Math.round(sp * (3.5 + rnd() * 2)); const clk = Math.round(imp * (0.009 + rnd() * 0.008)); const leads = Math.round(clk * (0.08 + rnd() * 0.07) * (1 + age / 300)); const pur = Math.round(leads * (0.04 + rnd() * 0.05));
        recs.meta.push({ id: "meta_" + c.id + "_" + d, clientId: c.id, date: d, spend: sp, impressions: imp, reach: Math.round(imp * 0.7), clicks: clk, leads, purchases: pur, purchaseValue: pur * [4999, 7999, 2999, 0, 0, 14999][idx] });
        total += sp;
      }
      // budget top-ups: total spend + some left (client 5 is running low)
      const left = idx === 5 ? base * 2 : base * (10 + Math.floor(rnd() * 10));
      recs.budgets.push({ id: uid("b"), clientId: c.id, date: live, amount: Math.round((total + left) * 0.6), note: "Initial budget" });
      recs.budgets.push({ id: uid("b"), clientId: c.id, date: addDays(live, Math.floor(daysBetween(live, TODAY) / 2)), amount: Math.round(total * 0.4 + left * 0.4), note: "Top-up" });
      // weekly review calls + client results
      for (let w = weekStart(addDays(live, 7)); w < weekStart(TODAY); w = addDays(w, 7)) {
        const callDate = addDays(w, 7 + 1); if (callDate > TODAY) break;
        const r = rnd(); const status = r < 0.8 ? "held" : r < 0.9 ? "noshow_client" : "missed_us";
        const wkMeta = recs.meta.filter((m) => m.clientId === c.id && weekStart(m.date) === w);
        const leads = sum(wkMeta, "leads"), sales = sum(wkMeta, "purchases") + Math.round(rnd() * 2);
        const revenue = sales * [4999, 7999, 2999, 0, 0, 14999][idx] * (1.1 + rnd() * 0.4);
        const call = { id: uid("call"), clientId: c.id, date: callDate, status, attendees: status === "held" ? name.split(" ")[0] + ", " + c.manager : "", discussed: status === "held" ? ["CPL is down on the new hook, but two leads were unqualified. We reviewed the form answers, agreed to tighten the budget filter, and booked a creative review for Friday.", "Lead quality from the form improved after the VSL tweak. Sales-call show-up is still the gap: three booked, one no-show. Next step is a reminder sequence the day before.", "Sales call show-up rate and closer notes. Offer is landing with coaches who already run ads. We will send two new thumbnails and a follow-up script.", "New creative angles for the cold audience. Team Backed Growth is winning on CTR. Client will record one extra hook this week.", "Offer tweak for the webinar: add a 14-day launch guarantee in the close. Cash collection on the second instalment is the finance follow-up."][Math.floor(rnd() * 5)] : "", notes: status === "missed_us" ? "Manager was unavailable" : status === "noshow_client" ? "Client didn't join, rescheduling" : status === "held" ? "Recording saved in the client folder." : "" };
        recs.calls.push(call);
        recs.performance.push({ id: "perf_" + c.id + "_" + w, clientId: c.id, weekStart: w, adSpend: "", leads, sales, revenue: Math.round(revenue), cash: Math.round(revenue * (0.55 + rnd() * 0.35)), source: status === "held" ? "review call" : "manual", notes: "" });
        if (status === "held") {
          const owner = rnd() < 0.5 ? c.manager : "Joevita";
          const u = findUser(S.users, owner) || findUser(S.users, "USR-004");
          const due = addDays(callDate, 5); const done = due < TODAY ? rnd() < 0.8 : false;
          recs.actions.push({ id: uid("a"), clientId: c.id, callId: call.id, text: ["Launch 2 new hooks", "Client to share sales call recordings", "Fix form drop-off", "Test new VSL thumbnail"][Math.floor(rnd() * 4)], owner: u ? u.shortName : owner, dueDate: due, done, assignedToId: u ? u.id : "", assignedById: "USR-001", assignedAt: callDate + "T10:00:00.000Z", completedById: done ? (u ? u.id : "") : "", completedAt: done ? due + "T16:15:00.000Z" : "", pendingStage: done ? "done" : pendingStage(due, TODAY, false).key, kind: "action", note: "" });
        }
      }
    }
  });
  // Extra sample clients that sit on the 14-day launch clock and the payment ladder, so Needs action has something to show.
  const stallPlan = S.plans.filter((p) => num(p.price))[0] || S.plans[0];
  [["Meera Joshi", "Studio Meera", 22, 2, "Joevita", -3], ["Kabir Shah", "Shah Fitness", 26, 5, "Ritesh", 0], ["Riya Sen", "Sen Studio", 19, 4, "Ritesh", 2], ["Diya Patel", "Patel Legal", 30, 7, "Joevita", 3], ["Aman Gupta", "Gupta Classes", 18, 8, "Ritesh", 5], ["Isha Reddy", "Reddy Skin", 35, 4, "Ritesh", 8]].forEach(([name, biz, ago, reached, mgr, payDays], i) => {
    const start = addDays(TODAY, -ago);
    const c = { id: uid("c"), name: "Sample: " + name, business: biz, email: name.split(" ")[0].toLowerCase() + "@example.com", phone: "98111" + String(20000 + i).slice(-5), plan: stallPlan.name, manager: mgr, startDate: start, firstLeadDate: "", endDate: termEnd(start, stallPlan.termDays), contractValue: num(stallPlan.price), adAccountId: "", status: "active", notes: "", createdAt: start };
    recs.clients.push(c);
    const ms = buildMilestones(c);
    ms.forEach((m, idx) => { if (idx < reached) { m.doneDate = m.dueDate || start; m.doneAt = m.doneDate; } if (!m.assignee || m.assignee === c.manager) m.assignee = m.owner === "client" ? "Client" : mgr; });
    recs.milestones.push(...ms);
    recs.payments.push({ id: uid("p"), clientId: c.id, kind: "instalment", description: stallPlan.name + " fee, part 2", amount: Math.round(num(stallPlan.price) / 2), dueDate: addDays(TODAY, -payDays), paidAmount: "", paidDate: "", method: "", notes: "" });
    const mu = findUser(S.users, mgr);
    recs.actions.push({ id: uid("a"), clientId: c.id, callId: "", text: "Chase " + (ms[reached] ? ms[reached].stage : "launch") + " today", owner: mgr, dueDate: addDays(TODAY, i === 0 ? 0 : i === 1 ? -1 : i === 2 ? -3 : i === 3 ? -5 : -2), done: false, assignedToId: mu ? mu.id : "", assignedById: "USR-001", assignedAt: addDays(TODAY, -6) + "T09:30:00.000Z", completedById: "", completedAt: "", pendingStage: "", kind: "reminder", note: "Assigned from Needs action" });
  });
  recs.clients.filter((c) => /Vikram|Neha/.test(c.name)).forEach((c) => {
    recs.milestones.filter((m) => m.clientId === c.id).forEach((m) => { if (m.owner !== "client") m.assignee = c.manager; });
  });
  // group sessions for the last 10 weeks: live calls Wed + Fri, mock rooms Mon-Sat
  recs.sessions = []; recs.attendance = [];
  const keen = recs.clients.map(() => 0.35 + rnd() * 0.6);
  for (let d = addDays(TODAY, -70); d < TODAY; d = addDays(d, 1)) {
    const dow = (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7;
    const types = [];
    if (dow === 2 || dow === 4) types.push("live");
    if (dow < 6) types.push("mock");
    types.forEach((t) => {
      const sid = uid("ses"); recs.sessions.push({ id: sid, type: t, date: d, title: typeLabel(t), source: "sample", meetingId: "", participants: "", unmatched: "" });
      recs.clients.forEach((c, i) => { if (expectedAt(c, d) && rnd() < keen[i] * (t === "mock" ? 0.6 : 1)) recs.attendance.push({ id: "att_" + sid + "_" + c.id, sessionId: sid, clientId: c.id, date: d, type: t, minutes: 30 + Math.floor(rnd() * 60), joinedAs: "" }); });
    });
  }
  recs.actions.push(completeAction({ id: uid("a"), clientId: recs.clients[0].id, callId: "", text: "Send December cash reconciliation", owner: "Riddhi", dueDate: addDays(TODAY, -1), assignedToId: "USR-008", assignedById: "USR-001", assignedAt: addDays(TODAY, -3) + "T11:00:00.000Z", kind: "reminder", note: "" }, "USR-008", TODAY + "T14:15:00.000Z", TODAY));
  recs.clients.forEach((c) => { const next = ensureClientAnalyser(c, usedAnalyserCodes(recs.clients)); Object.assign(c, next.client); });
  const vikram = recs.clients.find((c) => /Vikram/.test(c.name)); if (vikram) vikram.status = "paused";
  const neha = recs.clients.find((c) => /Neha/.test(c.name)); if (neha) neha.status = "cancelled";
  recs.call_analyser_logs = sampleCallAnalyserLogs(recs.clients, TODAY);
  recs.users = (S.users || DEFAULT_USERS).map((u) => Object.assign({}, u, { active: "true" }));
  const sales = sampleSalesTracker();
  Object.keys(sales).forEach((t) => { recs[t] = sales[t]; });
  for (const t of Object.keys(recs)) await saveRecs(t, recs[t]);
  normalise(); location.hash = "#/hts"; render(); toast("Sample data loaded");
}

// ====================== start ======================
// ====================== UX layer (2026-12): icons, menu groups, drill-down drawer, sorting, paging ======================
const ICON_PATHS = {
  bell: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/>',
  send: '<path d="m4 12 16-8-6 16-2.5-6.5L4 12Z"/>',
  ext: '<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  log: '<path d="M7 4h10a2 2 0 0 1 2 2v14l-3-2-3 2-3-2-3 2V6a2 2 0 0 1 2-2Z"/><path d="M9 9h6M9 13h4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  money: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9v.01M18 15v.01"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  upload: '<path d="M12 20V9"/><path d="m7 14 5-5 5 5"/><path d="M5 4h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  zoom: '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/>',
  mirror: '<path d="M12 3v18"/><path d="M4 7h5v10H4zM15 7h5v10h-5z"/>',
};
const WA_PATH = '<path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.8h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.31-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.16-3.49-8.41"/>';
function ic(name) { return name === "wa" ? `<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true">${WA_PATH}</svg>` : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`; }
function waBtn(phone, text, label) {
  const link = waLink(phone, text);
  if (!link) return `<button class="sm wa ${label ? "" : "icon-only"}" title="Add a WhatsApp number in Settings → Users first" onclick="event.stopPropagation();toast('No WhatsApp number saved for this person yet. Add it in Settings → Users.',true)">${ic("wa")}${label ? h(label) : ""}</button>`;
  return `<a class="btn sm wa ${label ? "" : "icon-only"}" href="${h(link)}" target="_blank" rel="noopener" title="Send on WhatsApp" aria-label="Send on WhatsApp" onclick="event.stopPropagation()">${ic("wa")}${label ? h(label) : ""}</a>`;
}

// ---------- menu groups: one click to fold a section; the section of the open page always stays open ----------
function navClosed() { try { return JSON.parse(localStorage.getItem("dt_navc") || "[]"); } catch (e) { return []; } }
function toggleNavGroup(g) {
  const set = new Set(navClosed()); set.has(g) ? set.delete(g) : set.add(g);
  try { localStorage.setItem("dt_navc", JSON.stringify([...set])); } catch (e) {}
  applyNavGroups();
}
// Each department sees only its own pages in the menu; Settings is for admins.
function applyNavAccess() {
  const dept = myDept();
  document.querySelectorAll("#nav a[href^='#/']").forEach((a) => { const n = a.getAttribute("href").replace(/^#\/?/, ""); a.style.display = n === "settings" ? (isAdmin() ? "" : "none") : canSeeRoute(dept, n) ? "" : "none"; });
  document.querySelectorAll("#nav .navgrp").forEach((g) => { g.style.display = [...g.querySelectorAll("a")].some((a) => a.style.display !== "none") ? "" : "none"; });
}
function applyNavGroups() {
  const closed = new Set(navClosed());
  document.querySelectorAll("#nav .navgrp").forEach((el) => {
    const g = el.getAttribute("data-g"), hasOn = !!el.querySelector("a.on");
    const shut = closed.has(g) && !hasOn;
    el.classList.toggle("closed", shut);
    const b = el.querySelector(".navh"); if (b) b.setAttribute("aria-expanded", shut ? "false" : "true");
  });
}

// ---------- drill-down drawer ----------
// Pages register tile groups while they render: dtile(group, key, label, value, detail, cls, build, link).
// Clicking a tile opens a side panel with that metric's breakdown; the strip at the top switches metric without closing.
let DREG = {};
function dgroup(g, title) { if (!DREG[g]) DREG[g] = { title: title || "", items: [] }; else if (title) DREG[g].title = title; return DREG[g]; }
function dtile(g, key, label, value, d, cls, build, link) {
  const grp = dgroup(g); grp.items = grp.items.filter((x) => x.key !== key);
  grp.items.push({ key, label, value, build, link });
  return tile(label, value, d, cls, `openDetail('${g}','${key}')`);
}
const DD = { g: "", key: "", open: false };
function openDetail(g, key) {
  const grp = DREG[g]; if (!grp) return;
  DD.g = g; DD.key = key || (grp.items[0] || {}).key;
  let bg = document.getElementById("ddbg"), dd = document.getElementById("dd");
  if (!dd) {
    bg = document.createElement("div"); bg.id = "ddbg"; bg.className = "dd-bg"; bg.onclick = closeDetail; document.body.appendChild(bg);
    dd = document.createElement("aside"); dd.id = "dd"; dd.className = "dd"; dd.setAttribute("role", "dialog"); dd.setAttribute("aria-modal", "true"); document.body.appendChild(dd);
  }
  drawDetail();
  if (!DD.open) { DD.open = true; requestAnimationFrame(() => { bg.classList.add("on"); dd.classList.add("on"); }); document.body.style.overflow = "hidden"; }
}
function drawDetail() {
  const grp = DREG[DD.g], dd = document.getElementById("dd"); if (!grp || !dd) return;
  const it = grp.items.find((x) => x.key === DD.key) || grp.items[0]; if (!it) return;
  let body = "";
  try { CLIENT_IDX = new Map(); ID_IDX = null; body = it.build ? it.build() : ""; } catch (e) { console.error(e); body = `<div class="error">${h(e.message)}</div>`; } finally { CLIENT_IDX = ID_IDX = null; }
  dd.innerHTML = `<div class="dd-head"><div class="dd-top"><button class="sm" onclick="closeDetail()">${ic("back")}Back</button><h2>${h(grp.title ? grp.title + " · " : "")}${h(it.label)}</h2>${it.link ? `<button class="sm" onclick="closeDetail();${h(it.link)}">Open page${ic("ext").replace('class="ic"', 'class="ic" style="margin:0 0 0 6px"')}</button>` : ""}<button class="sm icon-only" onclick="closeDetail()" aria-label="Close">${ic("x")}</button></div>
    ${grp.items.length > 1 ? `<div class="dd-sw">${grp.items.map((x) => `<button class="${x.key === it.key ? "on" : ""}" onclick="DD.key='${x.key}';drawDetail()">${h(x.label)}<b>${x.value}</b></button>`).join("")}</div>` : ""}</div>
    <div class="dd-body"><div class="dd-c">${body || '<p class="muted">Nothing to break down here.</p>'}</div></div>`;
  const on = dd.querySelector(".dd-sw .on"); if (on) on.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function closeDetail() {
  const bg = document.getElementById("ddbg"), dd = document.getElementById("dd"); if (!dd) return;
  DD.open = false; bg.classList.remove("on"); dd.classList.remove("on"); document.body.style.overflow = "";
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && DD.open && !document.querySelector(".modal-bg")) closeDetail(); });
// Re-draw an open panel after the data changes (Sheet refresh, a tick in the panel).
function refreshDetail() { if (DD.open && DREG[DD.g]) drawDetail(); }

// Breakdown helpers used by the panels
function ddClientTable(rows, cols, opts) {
  opts = opts || {};
  if (!rows.length) return `<p class="muted">${opts.empty || "No clients here."}</p>`;
  return `<div class="tbl-wrap"><table class="t"><thead><tr>${cols.map((c) => `<th class="${c.n ? "n" : ""}">${h(c.label)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr class="${r._cls || ""} ${r._href ? "click" : ""}" ${r._href ? `onclick="closeDetail();location.hash='${h(r._href)}'"` : ""}>${cols.map((c) => `<td class="${c.n ? "n" : ""}">${c.f(r)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function ddClients(list, extra) {
  return ddClientTable(list.map((c) => Object.assign({ _href: "#/client/" + c.id }, c)), [
    { label: "Client", f: (c) => `<b>${h(c.name)}</b><div class="small muted">${h(c.business || "")}</div>` },
    { label: "Plan", f: (c) => `<span class="badge navy">${h(c.plan || "–")}</span> ${lcBadge(c)}` },
    { label: "Stage", f: (c) => stageCell(c) },
    { label: "Lead now", f: (c) => leadChips(c) },
  ].concat(extra || []));
}
// Per-client breakdown of one metric for the selected period, with a bar and the change vs the period before.
function metricBreakdown(rows, metrics, key) {
  const m = metrics.find((x) => x.k === key) || metrics[0];
  const g = UI.gran, sel = selectedPeriod(), prevK = shiftPeriod(sel, g, -1);
  const ids = [...new Set(rows.map((r) => r.clientId))];
  const list = ids.map((id) => { const gg = groupBy(rows.filter((r) => r.clientId === id), g); return { id, a: aggregate(gg[sel] || [], metrics), p: aggregate(gg[prevK] || [], metrics) }; })
    .filter((x) => x.a._n).sort((a, b) => (m.low ? 1 : -1) * (num(a.a[m.k]) - num(b.a[m.k])));
  const tot = aggregate(rows.filter((r) => inPeriod(r.date, sel, g)), metrics);
  const max = Math.max(1e-9, ...list.map((x) => Math.abs(num(x.a[m.k]))));
  const keys = lastKeys(g, periodCount(g), periodKey(TODAY, g)), grouped = groupBy(rows, g);
  const chart = barChart(m.label + " by " + g, keys.map((k) => ({ label: periodLabel(k, g), short: shortLabel(k, g), value: aggregate(grouped[k] || [], metrics)[m.k], cur: k === sel })), m.f);
  return `<div class="dd-big">${fmtVal(tot[m.k], m.f)}</div><p class="dd-note">${h(periodLabel(sel, g))} · all clients · ${list.length} with data · ${m.low ? "best (lowest) first" : "highest first"}</p>${chart}
    <h3 style="margin:20px 0 8px">By client</h3>${ddClientTable(list.map((x) => Object.assign({ _href: "#/client/" + x.id }, x)), [
      { label: "Client", f: (x) => `<b>${h(clientName(x.id))}</b>` },
      { label: m.label, n: 1, f: (x) => `<div class="bar-cell"><span>${fmtVal(x.a[m.k], m.f)}</span><span class="bt"><i style="width:${Math.round((Math.abs(num(x.a[m.k])) / max) * 100)}%"></i></span></div>` },
      { label: "vs " + periodLabel(prevK, g), n: 1, f: (x) => x.p._n ? change(x.a[m.k], x.p[m.k], m.low) : '<span class="muted">–</span>' },
    ], { empty: "No client has data for this period." })}`;
}

// ---------- sortable tables + paging ----------
function sortState(id, defKey, defDir) { UI.sorts = UI.sorts || {}; return UI.sorts[id] || { k: defKey, dir: defDir || 1 }; }
function setSort(id, k, firstDir) { const cur = (UI.sorts || {})[id] || {}; UI.sorts = UI.sorts || {}; UI.sorts[id] = { k, dir: cur.k === k ? -cur.dir : (firstDir || 1) }; UI.pages = UI.pages || {}; UI.pages[id] = 0; rerender(); }
function sortTh(id, st, k, label, cls, firstDir) { return `<th class="sortable ${cls || ""} ${st.k === k ? "on" : ""}" onclick="setSort('${id}','${k}',${firstDir || 1})">${h(label)}<span class="ar">${st.k === k ? (st.dir < 0 ? "▼" : "▲") : "↕"}</span></th>`; }
function sortRows(list, st, getters) {
  const g = getters[st.k]; if (!g) return list;
  return list.slice().sort((a, b) => {
    const va = g(a), vb = g(b);
    const ea = va === null || va === undefined || va === "", eb = vb === null || vb === undefined || vb === "";
    if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1; // blanks last either way
    return st.dir * (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true }));
  });
}
function pageSlice(id, list) {
  UI.pages = UI.pages || {}; UI.pageSize = UI.pageSize || {};
  const size = UI.pageSize[id] || 25, n = list.length, pages = size === "all" ? 1 : Math.max(1, Math.ceil(n / size));
  const p = Math.min(UI.pages[id] || 0, pages - 1);
  const rows = size === "all" ? list : list.slice(p * size, p * size + size);
  const from = n ? (size === "all" ? 1 : p * size + 1) : 0, to = size === "all" ? n : Math.min(n, p * size + size);
  const pager = `<div class="pager"><span>Showing ${from}–${to} of ${n}</span><span class="pg"><label class="small">Rows per page <select onchange="UI.pageSize['${id}']=this.value==='all'?'all':+this.value;UI.pages['${id}']=0;rerender()">${[10, 25, 50, 100, "all"].map((v) => `<option value="${v}" ${String(size) === String(v) ? "selected" : ""}>${v === "all" ? "All" : v}</option>`).join("")}</select></label>
    <button class="sm icon-only" ${p <= 0 ? "disabled" : ""} onclick="UI.pages['${id}']=${p - 1};rerender()" aria-label="Previous page">${ic("back")}</button><span>${p + 1} / ${pages}</span><button class="sm icon-only" ${p >= pages - 1 ? "disabled" : ""} onclick="UI.pages['${id}']=${p + 1};rerender()" aria-label="Next page"><span style="display:inline-block;transform:rotate(180deg)">${ic("back")}</span></button></span></div>`;
  return { rows, pager };
}

// ---------- who leads the account now ----------
// Before "Ads live" is done the first activation is shared (Ritesh, Joevita, Pawan); after it, Pawan runs the account.
// Named clientAdsLive (not adsLiveDone) so it doesn't replace logic.js's adsLiveDone(milestones), which the launch clock uses.
function clientAdsLive(c) {
  const ms = clientMilestones(DB, c.id);
  const live = ms.find((m) => /ads?\s*live/i.test(m.stage || ""));
  return !!(live && live.doneDate);
}
function accountLead(c) {
  const A = S.activation || DEFAULT_SETTINGS.activation || {};
  if (isInternal(c)) return { phase: "internal", people: [] };
  if (clientAdsLive(c)) return { phase: "post", people: [A.post || "Pawan"] };
  return { phase: "pre", people: A.pre && A.pre.length ? A.pre : ["Ritesh", "Joevita", "Pawan"] };
}
function leadChips(c) {
  const l = accountLead(c); if (!l.people.length) return '<span class="muted">–</span>';
  return `<span class="lead-chip" title="${l.phase === "post" ? "Ads are live: the head business coach runs the account" : "First activation (Ads live): shared"}">${l.people.map((p, i) => `<span class="${l.phase === "post" || i === l.people.length - 1 ? "main" : ""}">${h(p)}</span>`).join("")}</span>`;
}

// Money breakdowns behind the revenue tiles (dashboard and payments page).
function revenueDetail(kind, pays) {
  const g = UI.gran, sel = selectedPeriod(), PAYS = pays || clientPays();
  const cl = (id) => `<b>${h(clientName(id))}</b>`;
  if (kind === "due" || kind === "received") {
    const rows = [];
    PAYS.forEach((p) => {
      if (kind === "due" && inPeriod(p.dueDate, sel, g)) rows.push({ id: p.clientId, d: p.dueDate, amt: num(p.amount), what: p.description || p.kind, st: paymentState(p, TODAY) });
      if (kind === "received") paymentSlots(p).forEach((x) => { if (inPeriod(x.date, sel, g)) rows.push({ id: p.clientId, d: x.date, amt: num(x.amount), what: (p.description || p.kind) + (x.method ? " · " + x.method : "") }); });
    });
    rows.sort((a, b) => b.amt - a.amt);
    return `<div class="dd-big">${fmtMoney(sum(rows, "amt"))}</div><p class="dd-note">${h(periodLabel(sel, g))} · ${rows.length} ${kind === "due" ? "fees due" : "payments received"}</p>` + ddClientTable(rows.map((r) => Object.assign({ _href: "#/client/" + r.id }, r)), [
      { label: "Client", f: (r) => cl(r.id) + `<div class="small muted">${h(r.what || "")}</div>` }, { label: "Date", f: (r) => fmtDate(r.d) },
    ].concat(kind === "due" ? [{ label: "Status", f: (r) => `<span class="badge ${r.st === "Paid" ? "green" : /verdue/.test(r.st) ? "red" : "amber"}">${h(r.st)}</span>` }] : []).concat([{ label: "Amount", n: 1, f: (r) => `<b>${fmtMoney(r.amt)}</b>` }]), { empty: "Nothing in this period." });
  }
  if (kind === "overdue") {
    const rows = PAYS.filter((p) => paymentOutstanding(p) > 0 && p.dueDate && normDate(p.dueDate) < TODAY).sort((a, b) => String(normDate(a.dueDate)).localeCompare(String(normDate(b.dueDate))));
    return `<div class="dd-big">${fmtMoney(sum(rows, (p) => paymentOutstanding(p)))}</div><p class="dd-note">${rows.length} overdue payments, oldest first</p>` + ddClientTable(rows.map((p) => Object.assign({ _href: "#/client/" + p.clientId, _cls: "defaulter" }, p)), [
      { label: "Client", f: (p) => cl(p.clientId) + `<div class="small muted">${h(p.description || p.kind || "")}</div>` },
      { label: "Due", f: (p) => `${fmtDate(p.dueDate)}<div class="small down">${daysBetween(normDate(p.dueDate), TODAY)} days late</div>` },
      { label: "Ladder", f: (p) => ladderBadge(p) }, { label: "Outstanding", n: 1, f: (p) => `<b>${fmtMoney(paymentOutstanding(p))}</b>` },
      { label: "", f: (p) => { const c = clientById(p.clientId); return c ? waBtn(c.phone, `Hi ${c.name.split(" ")[0]}, a gentle reminder that ${fmtMoney(paymentOutstanding(p))} was due on ${fmtDate(p.dueDate)}. Please share the payment today.`) : ""; } }], { empty: "No overdue payments." });
  }
  if (kind === "outstanding") {
    const by = {}; PAYS.forEach((p) => { const o = paymentOutstanding(p); if (o > 0) { const x = by[p.clientId] || (by[p.clientId] = { id: p.clientId, amt: 0, late: 0, n: 0 }); x.amt += o; x.n++; if (p.dueDate && normDate(p.dueDate) < TODAY) x.late += o; } });
    const rows = Object.values(by).sort((a, b) => b.late - a.late || b.amt - a.amt);
    return `<div class="dd-big">${fmtMoney(sum(rows, "amt"))}</div><p class="dd-note">${rows.length} clients owe money · ${fmtMoney(sum(rows, "late"))} of it is overdue</p>` + ddClientTable(rows.map((r) => Object.assign({ _href: "#/client/" + r.id, _cls: r.late ? "defaulter" : "" }, r)), [
      { label: "Client", f: (r) => cl(r.id) }, { label: "Charges", n: 1, f: (r) => r.n }, { label: "Overdue", n: 1, f: (r) => r.late ? `<b class="down">${fmtMoney(r.late)}</b>` : '<span class="muted">–</span>' },
      { label: "Outstanding", n: 1, f: (r) => `<b>${fmtMoney(r.amt)}</b>` }, { label: "", f: (r) => { const c = clientById(r.id); return c ? waBtn(c.phone, `Hi ${c.name.split(" ")[0]}, a gentle reminder that ${fmtMoney(r.amt)} is pending with ${S.agencyName}. Please share the payment today.`) : ""; } }]);
  }
  const live = liveClients().slice().sort((a, b) => contractOf(b) - contractOf(a));
  return `<div class="dd-big">${fmtMoney(sum(live, contractOf))}</div><p class="dd-note">${live.length} live clients</p>` + ddClients(live, [{ label: "Contract", n: 1, f: (c) => contractOf(c) ? `<b>${fmtMoney(contractOf(c))}</b>` : '<span class="muted">not set</span>' }]);
}
async function liveRefresh() {
  if (!isSheet() || needsLogin() || document.visibilityState !== "visible" || SYNC.q.length || SYNC.busy || document.querySelector(".modal-bg")) return;
  liveRefresh.at = Date.now();
  try { if ((await loadAll()) === false) return; softRerender(); refreshDetail(); } catch (e) { /* stay on the copy we have */ }
}
async function fixUsersOnce() {
  if (!normalise.fixUsers || !canSave("users") || (isSheet() && !SHEET_FRESH)) return;
  normalise.fixUsers = false;
  const u = (S.users || []).find((x) => x.id === "USR-005");
  if (u) await saveRecs("users", [Object.assign({}, u, { active: u.active === false || u.active === "false" ? "false" : "true" })]);
}
async function addWhatsappCharges() { if (!canSave("payments")) return; const wa = whatsappCharges(DB, S, TODAY); if (wa.length) { await saveRecs("payments", wa); rerender(); } }
(async function start() {
  // Open instantly from the copy in this browser, then refresh from the Google Sheet in the background.
  const cached = isSheet() && CONN.key ? await readCache() : null;
  if (cached && cached.clients) {
    DB = Object.assign(emptyDb(), cached); setBase(DB); normalise(); render();
    const el = document.getElementById("conn"); if (el) { el.textContent = "● Updating…"; el.className = "saving"; }
    await loadAll(); if (needsLogin()) render(); else softRerender(); syncBadge();
  } else { await loadAll(); render(); }
  if (!needsLogin()) { persistAnalyserCodes(); addWhatsappCharges(); fixUsersOnce(); } metaAutoPull();
  // Everyone sees the same data: refresh from the Sheet every 2 minutes (and when the tab comes back), without interrupting typing.
  setInterval(liveRefresh, 120e3);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - (liveRefresh.at || 0) > 60e3) liveRefresh(); }); setInterval(metaAutoPull, 15 * 60e3); pullForm(true); setInterval(() => pullForm(true), 5 * 60e3);
})();
