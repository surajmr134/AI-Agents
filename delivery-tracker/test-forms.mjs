// Runs buildOnboardingForms (src/forms.gs.js) against a small stand-in for Google Forms, Sheets and the public form page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { makeServer } from "./test-server.mjs";
const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");

const LIMIT = 30000, TYPES = { TEXT: 0, PARAGRAPH_TEXT: 1, MULTIPLE_CHOICE: 2, CHECKBOX: 4, SCALE: 5, SECTION_HEADER: 6, PAGE_BREAK: 8 };
const forms = new Map(), books = new Map(), store = {}, triggers = [], logs = [];
let seq = 1, clock = 0;
class Item {
  constructor(form, type, o = {}) { Object.assign(this, { form, type, id: seq++, title: "", help: "", required: false, options: [] }, o); }
  getType() { return this.type; } getTitle() { return this.title; } getHelpText() { return this.help; } getIndex() { return this.form.items.indexOf(this); }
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

// ---------- small questions in the current form (splitBigQuestions in the built Code.gs) ----------
{
  for (const k of Object.keys(store)) delete store[k];
  store.FORM_ID = src.id; logs.length = 0; triggers.length = 0;
  Item.prototype.getId = function () { return this.id; }; 
  Form.prototype.getResponses = function () { return this.responses.map((r) => ({ getId: () => r.id, getTimestamp: () => new Date(1798600000000), getItemResponses: () => Object.entries(r.byItem || {}).filter(([id]) => this.items.some((i) => i.id === +id))
    .map(([id, v]) => ({ getResponse: () => v, getItem: () => this.items.find((i) => i.id === +id) })) })); };
  const tabs = {}, trashed = [], range = { setFontWeight: () => range, setBackground: () => range, setFontColor: () => range, setNumberFormat: () => range };
  const full = vm.createContext({ ...env, DriveApp: { getFileById: (id) => ({ setTrashed: () => trashed.push(id) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => store[k] ?? null, setProperty: (k, v) => { store[k] = String(v); }, deleteProperty: (k) => { delete store[k]; } }) } });
  vm.runInContext(read("./apps-script/Code.gs"), full);
  full.fbSheet = (n) => (tabs[n] ||= { rows: [["h"]], getLastRow() { return this.rows.length; }, getRange(r, c, k) { return { setValues: (v) => this.rows.push(...v), getValues: () => this.rows.slice(r - 1, r - 1 + k) }; } });

  // The live form still has the wording it was created with.
  for (const q of JSON.parse(read("../foundation-builder/intake/questionnaire.json")).sections.flatMap((x) => x.questions)) if (q.oldTitles) src.items.find((i) => i.title.slice(0, 12) === q.oldTitles[0].slice(0, 12)).title = q.oldTitles[0];
  const old = src.items.filter((i) => TYPES[i.type] < 6), oldIds = src.items.map((i) => i.id);
  src.responses = [1, 2].map((n) => ({ id: "old" + n, byItem: Object.fromEntries(old.map((i) => [i.id, i.type === "CHECKBOX" ? ["a", "b"] : "answer " + n + " " + "x".repeat(900)])) }));
  const extra = new Form("extra"); store.SMALL_FORM_STATE = JSON.stringify({ id: extra.id }); store.SMALL_FORM_ID = extra.id;

  // A question that was renamed by hand: stop before changing anything.
  const some = src.items.find((i) => /^What exactly do you sell/.test(i.title)), was = some.title, snap = () => JSON.stringify(src.items.map((i) => [i.title, i.help, i.required]));
  some.title = "Renamed"; let s0 = snap(); assert.throws(() => full.splitBigQuestions(), /Nothing was changed.*no question/); assert.equal(snap(), s0); some.title = was;
  const own = src.addTextItem().setTitle("Added by hand"); assert.throws(() => full.splitBigQuestions(), /Nothing was changed.*Added by hand/); src.items.splice(src.items.indexOf(own), 1);

  // Cut off three ways: by the time limit, and by Google in the middle of adding a question. Each next run carries on.
  const add = Form.prototype.add; let n = 0;
  Form.prototype.add = function (t) { n++; const i = add.call(this, t); if (n === 20) clock += 300e3; if (n === 35) throw new Error("Exceeded maximum execution time"); return i; };
  full.splitBigQuestions(); assert.match(logs.at(-1), /click Run once more/);
  assert.throws(() => full.splitBigQuestions(), /maximum execution/); assert.equal(src.items.at(-1).title, "");
  full.splitBigQuestions(); Form.prototype.add = add;
  assert.ok(logs.some((l) => /all 2 earlier responses still have every answer/.test(l)), logs.join("\n")); assert.match(logs.at(-1), /^DONE/);

  const questionnaire = JSON.parse(read("../foundation-builder/intake/questionnaire.json")), wording = JSON.parse(read("../foundation-builder/intake/small-questions.json")), small = wording.questions;
  const expected = questionnaire.sections.flatMap((x, si) => [x.title, ...x.questions.flatMap((q, qi) => { const w = small[q.id], no = `${si + 1}.${qi + 1}`; return w.parts ? [`${no} ${w.topic}`, ...w.parts.map((y, i) => `${no}${"abcdefghi"[i]}. ${y[0]}`)] : [`${no} ${w.title}`]; })]);
  assert.deepEqual(src.items.map((i) => i.title), expected, "every question, in the right order");
  // The tracker still finds the name, email, phone and business in a response.
  const resp = { answers: src.items.filter((i) => TYPES[i.type] < 6).map((i) => ({ question: i.title, answer: i.title })) };
  assert.deepEqual([/full name|your name|^name$/i, /e-?mail/i, /whatsapp|phone|mobile/i, /brand|business name/i].map((x) => full.formAnswer(resp, x)), ["1.1 Your full name", "1.2 Email address", "1.3 WhatsApp number (with country code)", "1.4 Your brand or business name (if any)"]);
  assert.ok(oldIds.every((id) => src.items.some((i) => i.id === id)), "no question was deleted");
  assert.deepEqual(trashed, [extra.id]); assert.ok(!store.SMALL_FORM_ID);
  assert.doesNotMatch(src.desc, /no length limit/); assert.match(src.desc, /24,000 characters/);
  s0 = snap(); full.splitBigQuestions(); assert.equal(snap(), s0, "running it again changes nothing");
  // A form left by an earlier version (other wording, with or without numbers and topics) ends up the same.
  const count = src.items.length, bare = (t) => t.replace(/^\d+\.\d+[a-z]?\.? /, ""), all = Object.values(small).flatMap((w) => w.parts || [[w.title, "", "", w.earlier]]);
  const back = (i, first) => { const q = all.find((y) => bare(i.title) === y[0]), e = q && [].concat(q[3] || []); if (e?.length) i.title = first ? e[0] : i.title.replace(q[0], () => e.at(-1)); };
  src.items = src.items.filter((i) => i.type !== "SECTION_HEADER" || i.title === "1. The basics"); src.items.forEach((i) => back(i, true));
  full.splitBigQuestions(); assert.equal(snap(), s0); assert.equal(src.items.length, count);
  src.items.forEach((i) => { back(i, false); const w = Object.values(small).find((y) => y.earlierTopic && bare(i.title) === y.topic); if (w) i.title = i.title.replace(w.topic, w.earlierTopic[0]); });
  assert.notEqual(snap(), s0); full.splitBigQuestions(); assert.equal(snap(), s0); assert.equal(src.items.length, count);
  assert.ok(src.items.filter((i) => /^\d+\. /.test(i.title)).every((i, n) => i.help === Object.values(wording.sections)[n]));
  assert.equal(tabs.form_backup.rows.filter((r) => r[1] === 0).length, 2);

  // The Foundation Builder reads old and new responses under the original questions.
  const app = read("../foundation-builder/single-file/app.js"), fb = vm.createContext({ QUESTIONNAIRE: JSON.parse(read("../foundation-builder/index.html").match(/id="data-questionnaire">(.*?)<\/script>/s)[1]) });
  const cut = (a, b) => app.slice(app.indexOf(a), app.indexOf(b, app.indexOf(a)));
  vm.runInContext(app.match(/^const norm = .*$/m)[0] + "\n" + cut("const noNumber", "const withSections") + "\nvar join = joinSmall;", fb);
  const ask = (byItem) => fb.join(src.items.filter((i) => byItem(i)).map((i) => ({ question: i.title, answer: byItem(i) })));
  const originals = questionnaire.sections.flatMap((s) => s.questions.map((q) => q.title));
  const o = ask((i) => src.responses[0].byItem[i.id]), nw = ask((i) => TYPES[i.type] < 6 && "new");
  assert.deepEqual([...o].map((a) => a.question), originals); assert.ok([...o].every((a) => !/\n/.test(a.answer)), "an old answer stays as it was");
  assert.deepEqual([...nw].map((a) => a.question), originals); assert.equal([...nw].find((a) => a.question === was).answer.split("\n\n").length, 4);
  console.log(`small question tests passed (${src.items.filter((i) => TYPES[i.type] < 6).length} questions)`);
}

// ---------- a response to the onboarding form reaches the Foundation Builder and the tracker ----------
{
  const s = makeServer(), answers = { "1.1 Your full name": "New Client", "1.2 Email address": "new@client.com" };
  s.props.FORM_ID = "main";
  s.forms.main = { getId: () => "main", getItems: () => [], getResponses: () => [{ getId: () => "r1", getTimestamp: () => new Date("2027-01-01T11:19:00Z"), getRespondentEmail: () => "",
    getItemResponses: () => Object.entries(answers).map(([q, a]) => ({ getResponse: () => a, getItem: () => ({ getTitle: () => q }) })) }] };
  const r = s.api({ key: "secret-pass", action: "formResponses" });
  assert.ok(r.ok, r.error); assert.equal(r.mainForm, true);
  assert.deepEqual(r.responses.map((x) => [x.id, x.answers[0].answer]), [["r1", "New Client"]]);
  const t = s.api({ key: "secret-pass", action: "syncForm" });
  assert.equal(t.result.clients, 1, JSON.stringify(t)); assert.equal(s.api({ key: "secret-pass", action: "syncForm" }).result.clients, 0, "added once");
  console.log("new response tests passed");
}
