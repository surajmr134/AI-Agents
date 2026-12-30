// Runs buildOnboardingForms (src/forms.gs.js) against a small stand-in for Google Forms, Sheets and the public form page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");

const LIMIT = 30000, TYPES = { TEXT: 0, PARAGRAPH_TEXT: 1, MULTIPLE_CHOICE: 2, CHECKBOX: 4, SCALE: 5, SECTION_HEADER: 6, PAGE_BREAK: 8 };
const forms = new Map(), books = new Map(), store = {}, triggers = [], logs = [];
let seq = 1, clock = 0;
class Item {
  constructor(form, type, o = {}) { Object.assign(this, { form, type, id: seq++, title: "", help: "", required: false, options: [] }, o); }
  getType() { return this.type; } getTitle() { return this.title; } getIndex() { return this.form.items.indexOf(this); }
  setTitle(t) { this.title = t; return this; } setHelpText(t) { this.help = t; return this; } setRequired(r) { this.required = r; return this; }
  setValidation() { this.validated = true; return this; } setChoiceValues(v) { this.options = v; return this; } showOtherOption(v) { this.other = v; return this; }
  setBounds(a, b) { this.options = Array.from({ length: b - a + 1 }, (_, i) => String(a + i)); return this; } setLabels() { return this; }
}
class Form {
  constructor(title) { this.id = "form" + seq++; this.title = title; this.items = []; this.responses = []; this.dest = null; forms.set(this.id, this); }
  add(type) { const i = new Item(this, type); this.items.push(i); return i; }
  addTextItem() { return this.add("TEXT"); } addParagraphTextItem() { return this.add("PARAGRAPH_TEXT"); } addMultipleChoiceItem() { return this.add("MULTIPLE_CHOICE"); }
  addCheckboxItem() { return this.add("CHECKBOX"); } addScaleItem() { return this.add("SCALE"); } addSectionHeaderItem() { return this.add("SECTION_HEADER"); } addPageBreakItem() { return this.add("PAGE_BREAK"); }
  getId() { return this.id; } getItems() { return [...this.items]; } deleteItem(i) { clock += 1000; this.items.splice(this.items.indexOf(i), 1); }
  moveItem(a, b) { this.items.splice(b, 0, ...this.items.splice(a, 1)); }
  setTitle(t) { this.title = t; return this; } setDescription(d) { this.desc = d; return this; } getDescription() { return this.desc; } setConfirmationMessage(m) { this.conf = m; return this; }
  setCollectEmail() { return this; } setAllowResponseEdits() { return this; } setProgressBar() { return this; } setPublished(v) { this.published = v; } setAcceptingResponses() {}
  getPublishedUrl() { return `https://docs.google.com/forms/d/e/${this.id}/viewform`; } getEditUrl() { return ""; }
  getDestinationId() { if (!this.dest) throw new Error("no destination"); return this.dest; }
  setDestination(_, id) { this.dest = id; books.get(id).sheets.push(new Sheet("Form Responses " + seq++, this.id)); }
  getResponses() { return this.responses.map((r) => ({ getId: () => r.id, getTimestamp: () => new Date(1798600000000), getRespondentEmail: () => "", getItemResponses: () => r.answers.map((a, i) => ({ getResponse: () => a, getItem: () => ({ getTitle: () => r.titles[i] }) })) })); }
  deleteResponse(id) { this.responses = this.responses.filter((r) => r.id !== id); }
}
class Sheet {
  constructor(name, formId) { this.name = name; this.formId = formId; this.rows = [["Timestamp"]]; }
  getName() { return this.name; } setName(n) { this.name = n; } getFormUrl() { return this.formId ? `https://docs.google.com/forms/d/${this.formId}/viewform` : null; }
  getLastRow() { return this.rows.length; } getLastColumn() { return Math.max(...this.rows.map((r) => r.length)); } deleteRow(n) { this.rows.splice(n - 1, 1); }
  getRange(r, c, n) { return { getValues: () => this.rows.slice(r - 1, r - 1 + n), setValues: (v) => this.rows.push(...v) }; }
}
class Book { constructor(id) { this.id = id; this.sheets = []; books.set(id, this); } getSheets() { return this.sheets; } getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; } getNumSheets() { return this.sheets.length; } insertSheet(n) { const s = new Sheet(n); s.rows = []; this.sheets.push(s); return s; } }
const reply = (body, code = 200) => ({ getContentText: () => body, getResponseCode: () => code });
const env = {
  JSON, Math, String, encodeURIComponent, Error, Date: class extends Date { static now() { return clock; } },
  Logger: { log: (m) => logs.push(String(m)) }, Utilities: { sleep: () => {} }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  props: () => ({ getProperty: (k) => store[k] ?? null, setProperty: (k, v) => { store[k] = v; } }),
  ScriptApp: { getOAuthToken: () => "t", getProjectTriggers: () => [...triggers], deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
    newTrigger: (f) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push({ getHandlerFunction: () => f, fresh: true }) }), after: () => ({ create: () => triggers.push({ getHandlerFunction: () => f }) }) }) }) },
  FormApp: { ItemType: Object.fromEntries(Object.keys(TYPES).map((k) => [k, k])), DestinationType: { SPREADSHEET: 1 }, create: (t) => new Form(t),
    openById: (id) => { if (!forms.has(id)) throw new Error("no form " + id); return forms.get(id); }, createTextValidation: () => ({ requireTextIsEmail: () => ({ build: () => 1 }) }) },
  DriveApp: { getFileById: (id) => ({ makeCopy: () => { const s = forms.get(id), f = new Form(s.title); f.desc = s.desc; f.items = s.items.map((i) => new Item(f, i.type, { title: i.title, help: i.help, required: i.required, options: i.options })); return f; } }) },
  SpreadsheetApp: { flush() {}, openById: (id) => books.get(id) },
  UrlFetchApp: { fetch: (url, o = {}) => {
    if (/googleapis/.test(url)) return reply("{}");
    const f = forms.get(url.match(/\/e\/([^/]+)/)[1]);
    if (o.method !== "post") {
      if (!f.published) return reply("<html>Sign in</html>");
      const items = f.items.map((i) => [i.id, i.title, i.help, TYPES[i.type], TYPES[i.type] >= 6 ? null : [[i.id + 9000, i.options.map((x) => [x]), i.required ? 1 : 0]]]);
      return reply(`<script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify([null, [f.desc, items]])};</script><input type="hidden" name="fbzx" value="-123">`);
    }
    if (o.payload.length > LIMIT) return reply("Your response is too large. Try shortening some answers.");
    const sent = Object.fromEntries(new URLSearchParams(o.payload)), answers = [], titles = [];
    for (const i of f.items) if (TYPES[i.type] < 6) { const v = sent["entry." + (i.id + 9000)]; if (i.required && !v) return reply("required: " + i.title); if (v) { answers.push(v); titles.push(i.title); } }
    assert.equal(sent.pageHistory.split(",").length, 1 + f.items.filter((i) => i.type === "PAGE_BREAK").length);
    f.responses.push({ id: "r" + seq++, answers, titles });
    if (f.dest) books.get(f.dest).sheets.find((s) => s.formId === f.id).rows.push(["now", ...answers]);
    return reply("ok");
  } },
};
vm.createContext(env);
vm.runInContext('var DEFAULT_FORM_ID = "x";' + read("./src/forms.gs.js") + read("../foundation-builder/intake/create-google-form.gs"), env);
// The live form: same questions, with the wording it was created with.
env.createFoundationForm();
const src = [...forms.values()][0]; store.FORM_ID = src.id;
src.desc = "Intro. It takes about 45-60 minutes. If you are signed in to Google, your progress is saved as you go. There is no length limit on any answer: write as much as you like.";
src.items.find((i) => /^Real messages/.test(i.title)).title = "Paste real messages: DMs, WhatsApp chats, comments";
src.items.find((i) => /^Your testimonials/.test(i.title)).title = "Paste or link your testimonials and case studies (Google Drive links are fine).";
new Book("sheet1"); src.setDestination(1, "sheet1");
const before = JSON.stringify(src.items.map((i) => i.title)), questions = src.items.filter((i) => TYPES[i.type] < 6).length;
const client = { id: "real", answers: ["someone@real.com"] };

let runs = 0;
do { triggers.length = 0; const at = clock; env.buildOnboardingForms(); runs++; clock = at + 300e3; if (runs === 1 && forms.size > 4) [...forms.values()][1].responses.push(client); } while (triggers.length && runs < 9);
assert.ok(store.FORM_PARTS, logs.join("\n"));
const parts = store.FORM_PARTS.split(",").map((id) => forms.get(id));
assert.equal(parts.length, 4);
assert.equal(JSON.stringify(src.items.map((i) => i.title)), before, "the current form is untouched");
assert.equal(src.responses.length, 0);
assert.equal(parts.reduce((n, f) => n + f.items.filter((i) => TYPES[i.type] < 6).length, 0), questions + 6, "every question kept, plus name and email in 3 forms");
const heads = (f) => f.items.filter((i) => /^\d+\./.test(i.title)).map((i) => parseInt(i.title));
assert.deepEqual(parts.map(heads), [[1, 2, 3, 4], [5, 6], [7, 8, 9], [10, 11, 12]]);
parts.forEach((f, i) => {
  assert.equal(f.title, `Foundation Questionnaire - Part ${i + 1} of 4`);
  if (i) assert.deepEqual(f.items.slice(0, 2).map((x) => [x.title, x.required]), [["Your full name", true], ["Email address", true]]);
  if (i < 3) assert.ok(f.conf.includes(parts[i + 1].getPublishedUrl())); else assert.match(f.conf, /All 4 parts .* complete/);
  assert.doesNotMatch(f.desc, /no length limit|45-60/i); assert.match(f.desc, /Please answer in detail\. For very long material/); assert.match(f.desc, /minutes\. If you are signed in/);
  assert.equal(f.dest, "sheet1"); assert.equal(books.get("sheet1").getSheetByName("Part " + (i + 1)).rows.length, 1, "test row deleted");
});
assert.deepEqual(parts.map((f) => f.responses.length), [1, 0, 0, 0], "test entries deleted, the real one kept");
for (const f of [parts[1], parts[2]]) assert.equal(f.items.filter((i) => /Google Drive or Google Doc link/.test(i.title) && /Anyone with the link can view/.test(i.help)).length, 1);
assert.ok(logs.some((l) => /oversized.*refused/.test(l)));
assert.ok(books.get("sheet1").getSheetByName("Form setup log"));
console.log(`form split tests passed (${runs} run${runs > 1 ? "s" : ""})`);

// ---------- one form with small questions (buildSmallQuestionForm in the built Code.gs) ----------
{
  const questionnaire = JSON.parse(read("../foundation-builder/intake/questionnaire.json")), originals = questionnaire.sections.flatMap((s) => s.questions);
  for (const k of Object.keys(store)) delete store[k];
  store.FORM_ID = src.id; logs.length = 0; triggers.length = 0;
  triggers.push({ getHandlerFunction: () => "syncForm" }, { getHandlerFunction: () => "syncMeta" });
  const full = vm.createContext({ ...env, PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => store[k] ?? null, setProperty: (k, v) => { store[k] = String(v); } }) },
    Utilities: { sleep: () => {}, formatDate: () => "2026-12-30 18:00" } });
  vm.runInContext(read("./apps-script/Code.gs"), full);
  const oldForm = JSON.stringify(src.items.map((i) => i.title)), before = new Set(forms.keys());

  // Cut off by the time limit in the middle: nothing is in use yet, and the next run carries on in the same form.
  const add = Form.prototype.add; let n = 0;
  Form.prototype.add = function (t) { if (++n === 50) clock += 300e3; return add.call(this, t); };
  full.buildSmallQuestionForm(); assert.match(logs.at(-1), /click Run once more/); assert.ok(!store.SMALL_FORM_ID);
  full.buildSmallQuestionForm(); Form.prototype.add = add;
  const made = [...forms.keys()].filter((k) => !before.has(k)); assert.equal(made.length, 1, "only one form is made");
  const f = forms.get(made[0]); assert.equal(store.SMALL_FORM_ID, f.id, logs.join("\n"));
  assert.ok(logs.some((l) => /LONGEST RESPONSE THAT WENT THROUGH: 20000 .*Refused: 30000/.test(l)), logs.join("\n"));
  assert.match(f.desc, /about 16,000 characters/); assert.equal(f.responses.length, 0, "test responses are deleted"); assert.ok(f.published);
  assert.equal(JSON.stringify(src.items.map((i) => i.title)), oldForm, "the current form is untouched");
  assert.deepEqual(triggers.map((t) => [t.getHandlerFunction(), !!t.fresh]), [["syncMeta", false], ["syncForm", true]]);
  const items = f.items.filter((i) => TYPES[i.type] < 6), titles = items.map((i) => i.title);
  assert.equal(new Set(titles).size, titles.length); assert.ok(titles.length > 150);
  assert.ok(items.filter((i) => i.other).every((i) => !i.options.includes("Other")));

  // A client's response reads like one from the current form: every original question once, small answers joined.
  f.responses.push({ id: "real1", titles, answers: items.map((i) => (i.title === "Email address" ? "asha@example.org" : i.title === "Your full name" ? "Asha" : "answer")) });
  f.responses.push({ id: "test1", titles: ["Email address"], answers: ["form-test@example.com"] });
  src.responses.push({ id: "old1", titles: ["Your full name", "Email address"], answers: ["Old Client", "old@example.org"] });
  full.fbOpenFormLimits = () => {};
  const got = full.onboardingResponses("Asia/Kolkata").responses;
  assert.deepEqual([...got].map((x) => x.id), ["old1", "real1"], "old and new responses are read, a test response never");
  assert.deepEqual([...got[1].answers].map((a) => a.question).sort(), originals.map((q) => q.title).sort());
  assert.equal(got[1].answers.find((a) => /^What exactly do you sell/.test(a.question)).answer.split("\n\n").length, 4);
  const again = forms.size; full.buildSmallQuestionForm(); assert.equal(forms.size, again, "running it again makes nothing new"); assert.match(logs.at(-2), /LINK FOR CLIENTS/);
  console.log(`small question form tests passed (${titles.length} questions)`);
}
