// A small stand-in for Google Apps Script, so tests can run the built apps-script/Code.gs in Node.
import { readFileSync } from "node:fs";
import { randomUUID, createHmac } from "node:crypto";
import vm from "node:vm";

class Sheet {
  constructor(name) { this.name = name; this.d = []; this.writes = 0; this.formats = []; }
  getName() { return this.name; }
  getLastRow() { return this.d.length; }
  getMaxRows() { return Math.max(1000, this.d.length); }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.d.length), Math.max(1, this.getLastColumn())); }
  getLastColumn() { return Math.max(0, ...this.d.map((r) => r.length)); }
  setFrozenRows() {}
  deleteRow(n) { this.deleteRows(n, 1); }
  deleteRows(n, k) { this.d.splice(n - 1, k); }
  getRange(r, c, nr = 1, nc = 1) {
    const me2 = this, d = this.d, me = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (d[r - 1 + i] || [])[c - 1 + j] ?? "")),
      setValues(v) {
        me2.writes++; if (r < 1 || v.length !== nr || v.some((x) => x.length !== nc)) throw new Error("Bad range");
        v.forEach((x, i) => { while (d.length < r + i) d.push([]); x.forEach((y, j) => { d[r - 1 + i][c - 1 + j] = y; }); });
        return me;
      },
      setValue: (v) => me.setValues([[v]]),
    };
    for (const k of ["setFontWeight", "setBackground", "setFontColor"]) me[k] = () => me;
    me.setNumberFormat = (f) => { me2.formats.push([c, nc, f]); return me; };
    return me;
  }
}

export function makeServer(passcode = "secret-pass") {
  const sheets = new Map(), props = { PASSCODE: passcode, SHEET_ID: "s" }, cache = {}, lock = { held: false }, forms = {};
  let reply = () => ({});
  const mails = [];
  const book = { getId: () => "s", getSheetByName: (n) => sheets.get(n) || null, insertSheet: (n) => { const s = new Sheet(n); sheets.set(n, s); return s; }, getSheets: () => [...sheets.values()] };
  const p = { getProperty: (k) => props[k] ?? null, getProperties: () => ({ ...props }), setProperty: (k, v) => { props[k] = String(v); } };
  const out = (t) => ({ t, setMimeType() { return this; } });
  const env = {
    console, Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => p },
    SpreadsheetApp: { getUi: () => { throw new Error("no ui"); }, openById: () => book, getActive: () => book, flush() {} },
    ContentService: { createTextOutput: out, MimeType: { JSON: "json" } },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() { if (lock.held) throw new Error("Lock timeout"); lock.held = true; }, releaseLock() { lock.held = false; } }) },
    Session: { getScriptTimeZone: () => "Asia/Kolkata" },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => { const t = new Proxy({}, { get: () => () => t }); return t; } },
    FormApp: { ItemType: {}, openById: (id) => { if (!forms[id]) throw new Error("no form " + id); return forms[id]; } },
    MailApp: { sendEmail(m) { mails.push(m); }, getRemainingDailyQuota: () => 100 },
    UrlFetchApp: { fetch: (url, o) => { const j = reply(url, o); return { getResponseCode: () => (j && j.__code) || 200, getContentText: () => JSON.stringify(j) }; } },
    Utilities: {
      getUuid: () => randomUUID(), base64Encode: (b) => Buffer.from(b).toString("base64"),
      computeHmacSha256Signature: (v, k) => [...createHmac("sha256", Buffer.from(k)).update(Buffer.from(v)).digest()], newBlob: (s) => ({ getBytes: () => [...Buffer.from(s)] }),
      formatDate: (d, tz, f) => { const x = new Date(d.getTime() + (tz === "UTC" ? 0 : 330 * 60e3)).toISOString(); return f === "yyyy-MM-dd" ? x.slice(0, 10) : f === "yyyy-MM-dd HH:mm" ? x.slice(0, 16).replace("T", " ") : x.slice(0, 19) + "Z"; },
    },
  };
  vm.createContext(env);
  vm.runInContext(readFileSync(new URL("./apps-script/Code.gs", import.meta.url), "utf8"), env);
  return {
    props, lock, cache, mails, forms,
    setReply: (f) => { reply = f; },
    call: (f, ...a) => env[f](...a),
    raw: (f, ...a) => env[f](...a),
    api: (b) => JSON.parse(env.doPost({ postData: { contents: JSON.stringify(b) } }).t),
    get: (key) => JSON.parse(env.doGet({ parameter: { key } }).t),
    sheet: (t, values) => { book.insertSheet(t).d = values.map((r) => r.slice()); },
    values: (t) => sheets.get(t).d, formats: (t) => sheets.get(t).formats,
    writes: (t) => (sheets.get(t) || { writes: 0 }).writes,
    rows: (t) => { const s = sheets.get(t); if (!s) return []; return s.d.slice(1).map((r) => Object.fromEntries(s.d[0].map((k, i) => [k, r[i] ?? ""]))); },
  };
}
