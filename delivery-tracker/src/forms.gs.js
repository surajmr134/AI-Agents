// ===================================================================================
// Onboarding questionnaire: split the single Google Form into 4 linked forms
// ===================================================================================
// Run "buildOnboardingForms" once from the toolbar. It copies the current form 4 times, keeps the right sections in each,
// updates the wording, links the parts to each other and to one Google Sheet, then sends a long test response to each form
// through its public link, checks it arrived in the form and the Sheet, and deletes it. The current form is not changed.
// It is safe to run again: finished steps are skipped. If Google's time limit gets close it carries on by itself a minute later.
// Progress and the 4 links are in the execution log and in the "Form setup log" tab of the responses Sheet.
var OB_PARTS = [
  { from: 1, to: 4, time: "about 15 minutes" },
  { from: 5, to: 6, time: "about 15-20 minutes" },
  { from: 7, to: 9, time: "about 10-15 minutes" },
  { from: 10, to: 12, time: "about 5-10 minutes" },
];
var OB_TEST_EMAIL = "form-test@example.com";
var OB_DRIVE_HELP = "Put everything in one Google Doc or Drive folder, set access to 'Anyone with the link can view', and paste the link here.";
var OB_LINK_QUESTIONS = [
  { part: 2, find: /^paste real messages/i, title: "Real messages from prospects or clients: DMs, WhatsApp chats, comments, reviews, call notes, emails (remove names if you want). Share a Google Drive or Google Doc link." },
  { part: 3, find: /^paste or link your testimonials/i, title: "Your testimonials and case studies: share a Google Drive or Google Doc link. Include names, before/after numbers and timeframes where you have them." },
];
function obTitle(p) { return "Foundation Questionnaire - Part " + p + " of 4"; }

function obIntro(text, p) {
  var time = "This is Part " + p + " of 4 and takes " + OB_PARTS[p - 1].time + ".";
  var detail = "Please answer in detail. For very long material (chats, testimonials, documents), share a Google Drive link.";
  var d = String(text || "").replace(/\s*There is no length limit on any answer: write as much as you like\.?/gi, "");
  d = /It takes about 45\s*[-–]\s*60 minutes\.?/i.test(d) ? d.replace(/It takes about 45\s*[-–]\s*60 minutes\.?/i, time) : d + " " + time;
  d = d.trim() + " " + detail;
  return d + "\n\nPlease use the same email address in all 4 parts, so we can match your answers.";
}
function obConfirmation(p, nextUrl) {
  if (p === 4) return "Thank you! All 4 parts of the Foundation Questionnaire are now complete. There is nothing more to fill in. Our team will review your answers and get in touch.";
  return "Thank you! Part " + p + " of 4 is submitted.\n\nNext step: please fill in Part " + (p + 1) + " of 4 here:\n" + nextUrl + "\n\nUse the same email address as in this part.";
}
// The section number each item belongs to (0 = before the first numbered heading).
function obSections(items) {
  var now = 0;
  return items.map(function (it) {
    var t = it.getType();
    if (t === FormApp.ItemType.PAGE_BREAK || t === FormApp.ItemType.SECTION_HEADER) { var m = String(it.getTitle()).match(/^\s*(\d+)\s*\./); if (m) now = +m[1]; }
    return now;
  });
}

function buildOnboardingForms() {
  var cache = CacheService.getScriptCache();
  if (cache.get("OB_RUN")) { Logger.log("Already running. Wait a few minutes, then look at the \"Form setup log\" tab in the responses Sheet."); return; }
  cache.put("OB_RUN", "1", 390);
  var started = Date.now(), log = [];
  var st = JSON.parse(props().getProperty("OB_STATE") || "{}"); st.parts = st.parts || [{}, {}, {}, {}];
  var save = function () { props().setProperty("OB_STATE", JSON.stringify(st)); };
  var say = function (m) { log.push([new Date(), m]); Logger.log(m); };
  var check = function () { if (Date.now() - started > 210e3) throw new Error("OB_PAUSE"); };
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "buildOnboardingForms") ScriptApp.deleteTrigger(t); });
  try {
    obBuild(st, save, say, check);
  } catch (e) {
    if (e.message === "OB_PAUSE") {
      ScriptApp.newTrigger("buildOnboardingForms").timeBased().after(60e3).create();
      say("Not finished yet. It carries on by itself in about a minute; you can close this page. The 4 links will appear in the \"Form setup log\" tab of the responses Sheet.");
    } else say("STOPPED: " + e.message);
  } finally {
    try { obWriteLog(st, log); } catch (e) { Logger.log("Could not write the log tab: " + e.message); }
    cache.remove("OB_RUN");
  }
}
function obWriteLog(st, log) {
  if (!st.sheetId || !log.length) return;
  var book = SpreadsheetApp.openById(st.sheetId), sh = book.getSheetByName("Form setup log") || book.insertSheet("Form setup log", book.getNumSheets());
  sh.getRange(sh.getLastRow() + 1, 1, log.length, 2).setValues(log);
}

function obBuild(st, save, say, check) {
  var srcId = props().getProperty("FORM_ID") || DEFAULT_FORM_ID, src = FormApp.openById(srcId);
  var srcItems = src.getItems(), srcSec = obSections(srcItems);
  for (var n = 1; n <= 12; n++) if (srcSec.indexOf(n) < 0) throw new Error("Section " + n + " was not found in the current form, so nothing was built.");
  if (!st.sheetId) {
    try { st.sheetId = src.getDestinationId(); } catch (e) { /* the form has no Sheet yet */ }
    if (!st.sheetId) st.sheetId = SpreadsheetApp.create("Foundation Questionnaire (Responses)").getId();
    save();
  }
  var p, forms = [];
  for (p = 1; p <= 4; p++) {
    if (!st.parts[p - 1].id) { check(); st.parts[p - 1].id = DriveApp.getFileById(srcId).makeCopy(obTitle(p)).getId(); save(); say("Created " + obTitle(p)); }
    forms.push(FormApp.openById(st.parts[p - 1].id));
  }
  for (p = 1; p <= 4; p++) if (!st.parts[p - 1].built) {
    check(); obTrim(forms[p - 1], p, check);
    var want = srcSec.filter(function (s) { return s >= OB_PARTS[p - 1].from && s <= OB_PARTS[p - 1].to; }).length + (p > 1 ? 2 : 0);
    var left = forms[p - 1].getItems(), leftSec = obSections(left);
    var have = left.filter(function (it, i) { return leftSec[i] > 0 || (p > 1 && /^(your full name|email address)$/i.test(it.getTitle())); }).length;
    if (have !== want) throw new Error(obTitle(p) + " has " + have + " items instead of " + want + ".");
    obWording(forms[p - 1], p, src.getDescription(), p < 4 ? forms[p].getPublishedUrl() : "");
    obPublish(forms[p - 1], say);
    st.parts[p - 1].built = true; save(); say(obTitle(p) + ": sections " + OB_PARTS[p - 1].from + "-" + OB_PARTS[p - 1].to + " ready");
  }
  for (p = 1; p <= 4; p++) if (!st.parts[p - 1].linked) {
    check(); obLink(forms[p - 1], st.sheetId, "Part " + p); st.parts[p - 1].linked = true; save(); say(obTitle(p) + ": linked to the responses Sheet, tab \"Part " + p + "\"");
  }
  var bad = 0;
  for (p = 1; p <= 4; p++) if (!st.parts[p - 1].tested) {
    check();
    try { say(obTitle(p) + ": " + obTest(st.parts[p - 1].id, st.sheetId, 1000)); st.parts[p - 1].tested = true; save(); }
    catch (e) { bad++; say(obTitle(p) + ": TEST FAILED. " + e.message); }
  }
  if (bad) { say(bad + " form(s) failed the test, so the tracker is not using the new forms yet. Fix the point above and run buildOnboardingForms again."); return; }
  if (!st.control) {
    // Proves the test can see the error: an oversized response must be refused.
    check();
    try { obTest(st.parts[1].id, st.sheetId, 3000); st.control = "accepted"; } catch (e) { st.control = /not recorded/.test(e.message) ? "refused" : "unclear: " + e.message; }
    save(); say("Cross-check with an oversized response (3,000 characters in every long answer of Part 2): " + st.control);
  }
  props().setProperty("FORM_PARTS", st.parts.map(function (x) { return x.id; }).join(","));
  say("DONE. All 4 forms are tested and the tracker now reads them. Links for clients:");
  forms.forEach(function (f, i) { say("Part " + (i + 1) + ": " + f.getPublishedUrl()); });
}

function obTrim(form, p, check) {
  var r = OB_PARTS[p - 1], items = form.getItems(), sec = obSections(items);
  for (var i = items.length - 1; i >= 0; i--) if (sec[i] > r.to || (sec[i] > 0 && sec[i] < r.from)) { if (i % 10 === 0) check(); form.deleteItem(items[i]); }
  if (p === 1) return;
  // Name and email first, on their own opening page, before the first section.
  var first = form.getItems().slice(0, 2).map(function (it) { return it.getTitle(); });
  if (first.indexOf("Your full name") < 0) form.moveItem(form.addTextItem().setTitle("Your full name").setRequired(true).getIndex(), 0);
  if (first.indexOf("Email address") < 0) form.moveItem(form.addTextItem().setTitle("Email address").setRequired(true).setValidation(FormApp.createTextValidation().requireTextIsEmail().build()).getIndex(), 1);
}
function obWording(form, p, intro, nextUrl) {
  form.setTitle(obTitle(p)).setDescription(obIntro(intro, p)).setConfirmationMessage(obConfirmation(p, nextUrl));
  var items = form.getItems();
  items.forEach(function (it) {
    if (it.getType() === FormApp.ItemType.TEXT && /^email address$/i.test(it.getTitle())) it.setHelpText(p === 1 ? "Please use this same email address in all 4 parts." : "Use the same email address as in Part 1, so we can match your answers.");
  });
  OB_LINK_QUESTIONS.filter(function (q) { return q.part === p; }).forEach(function (q) {
    var hit = items.filter(function (it) { return q.find.test(it.getTitle()) || it.getTitle() === q.title; })[0];
    if (!hit) throw new Error("Could not find the question starting \"" + String(q.find).slice(2, -2) + "\" in Part " + p + ".");
    hit.setTitle(q.title).setHelpText(OB_DRIVE_HELP);
  });
}
// A copied form can start unpublished and limited to the organisation: open it to anyone with the link.
function obPublish(form, say) {
  try { form.setPublished(true); } catch (e) { Logger.log("setPublished: " + e.message); }
  form.setAcceptingResponses(true);
  try {
    var r = UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/" + form.getId() + "/permissions?supportsAllDrives=true", { method: "post", contentType: "application/json", muteHttpExceptions: true,
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, payload: JSON.stringify({ type: "anyone", view: "published", role: "reader" }) });
    if (r.getResponseCode() >= 300) Logger.log("Responder access: " + r.getContentText().slice(0, 200)); // the public test below shows whether it matters
  } catch (e) { Logger.log("Responder access: " + e.message); }
}
function obTab(book, formId) { return book.getSheets().filter(function (s) { var u = s.getFormUrl(); return u && u.indexOf(formId) >= 0; })[0] || null; }
function obLink(form, sheetId, name) {
  var cur = ""; try { cur = form.getDestinationId(); } catch (e) { /* not linked yet */ }
  if (cur !== sheetId) form.setDestination(FormApp.DestinationType.SPREADSHEET, sheetId);
  for (var i = 0; i < 8; i++) {
    SpreadsheetApp.flush();
    var book = SpreadsheetApp.openById(sheetId), sh = obTab(book, form.getId());
    if (sh) { if (sh.getName() !== name && !book.getSheetByName(name)) sh.setName(name); return; }
    Utilities.sleep(2000);
  }
  throw new Error("The Sheet tab for " + name + " did not appear.");
}

// Reads the public form page the way a client's browser does: [{entry, type, title, options}] plus the page count.
function obPublicForm(html) {
  var m = html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*([\s\S]*?);\s*<\/script>/);
  if (!m) throw new Error("The public link does not open without signing in. In the form: Publish > Responders > Manage > \"Anyone with the link\", then run this again.");
  var data = JSON.parse(m[1]), fields = [], pages = 1;
  (data[1][1] || []).forEach(function (it) {
    if (it[3] === 8) { pages++; return; }
    (it[4] || []).forEach(function (f) { fields.push({ entry: f[0], type: it[3], title: String(it[1] || ""), options: (f[1] || []).map(function (o) { return o[0]; }).filter(String) }); });
  });
  var bz = html.match(/name="fbzx"\s+value="([^"]+)"/);
  return { fields: fields, pages: pages, fbzx: bz ? bz[1] : "" };
}
function obTestBody(pub, size) {
  var text = ""; while (text.length < size) text += "Test answer, please ignore. "; text = text.slice(0, size - 1) + ".";
  var pairs = pub.fields.map(function (f) {
    var v = f.type === 1 ? text : f.type === 0 ? (/e-?mail/i.test(f.title) ? OB_TEST_EMAIL : "Test") : f.options[0];
    return ["entry." + f.entry, v];
  });
  var hist = []; for (var i = 0; i < pub.pages; i++) hist.push(i);
  pairs.push(["fvv", "1"], ["pageHistory", hist.join(",")], ["fbzx", pub.fbzx], ["submissionTimestamp", "-1"]);
  return pairs.map(function (x) { return encodeURIComponent(x[0]) + "=" + encodeURIComponent(x[1]); }).join("&");
}
function obTestResponses(formId) {
  return FormApp.openById(formId).getResponses().filter(function (r) {
    return r.getItemResponses().some(function (ir) { return ir.getResponse() === OB_TEST_EMAIL; });
  });
}
function obTestRows(sheetId, formId) {
  var sh = obTab(SpreadsheetApp.openById(sheetId), formId); if (!sh || sh.getLastRow() < 2) return { sheet: sh, rows: [] };
  var rows = []; sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues().forEach(function (r, i) { if (r.indexOf(OB_TEST_EMAIL) >= 0) rows.push(i + 2); });
  return { sheet: sh, rows: rows };
}
// Removes only the test entries (found by the test email), never a client's.
function obCleanTests(formId, sheetId) {
  var form = FormApp.openById(formId);
  obTestResponses(formId).forEach(function (r) { form.deleteResponse(r.getId()); });
  var t = obTestRows(sheetId, formId);
  t.rows.reverse().forEach(function (n) { t.sheet.deleteRow(n); });
  SpreadsheetApp.flush();
  if (obTestResponses(formId).length || obTestRows(sheetId, formId).rows.length) throw new Error("The test entry could not be deleted; delete it by hand (email " + OB_TEST_EMAIL + ").");
}
function obTest(formId, sheetId, size) {
  var url = FormApp.openById(formId).getPublishedUrl();
  var page = UrlFetchApp.fetch(url, { muteHttpExceptions: true }), pub = obPublicForm(page.getContentText());
  var long = pub.fields.filter(function (f) { return f.type === 1; }).length;
  var res = UrlFetchApp.fetch(url.replace(/\/viewform.*$/, "/formResponse"), { method: "post", contentType: "application/x-www-form-urlencoded", payload: obTestBody(pub, size), muteHttpExceptions: true });
  var got = [], i;
  for (i = 0; i < 8 && !got.length; i++) { Utilities.sleep(2500); got = obTestResponses(formId); }
  if (!got.length) throw new Error("The response was not recorded" + (/too large/i.test(res.getContentText()) ? ": Google says it is too large." : " (HTTP " + res.getResponseCode() + ")."));
  var problem = "";
  var full = got[0].getItemResponses().filter(function (ir) { return String(ir.getResponse()).length === size; }).length;
  if (full !== long) problem = "Only " + full + " of " + long + " long answers were saved in full.";
  var rows = []; for (i = 0; i < 10 && !rows.length; i++) { rows = obTestRows(sheetId, formId).rows; if (!rows.length) Utilities.sleep(2500); }
  if (!rows.length) problem += " The response did not reach the Sheet.";
  obCleanTests(formId, sheetId);
  if (problem) throw new Error(problem.trim());
  return "test passed. " + long + " long answers of " + size + " characters went through with no error, reached the Sheet, and the test entry was deleted.";
}

// ===================================================================================
// Professional questions with small sub-questions, in the current onboarding form
// ===================================================================================
// Run "splitBigQuestions" once from the toolbar; run it again if it says so. It changes the current form itself: same link,
// nothing deleted. Questions are renamed (their earlier answers stay with them), a big question becomes its first sub-question,
// and topic headings and the other sub-questions are added in between.
var FORM_PLAN = [
  /*__FORM_PLAN__*/
];
function splitBigQuestions() {
  var started = Date.now(), form = FormApp.openById(props().getProperty("FORM_ID") || DEFAULT_FORM_ID), items = form.getItems(), T = FormApp.ItemType;
  var st = JSON.parse(props().getProperty("SPLIT_STATE") || "{}"), title = function (it) { return String(it.getTitle()).trim(); };
  // A run that was cut off can leave one new item without a name at the end.
  if (st.started) while (items.length && !title(items[items.length - 1]) && [T.TEXT, T.PARAGRAPH_TEXT, T.SECTION_HEADER].indexOf(items[items.length - 1].getType()) >= 0) form.deleteItem(items.pop());
  var now = items.map(function (it) { return { item: it, name: title(it) }; }), used = {};
  // Which item of the form each line of the plan is (-1: still to be added).
  var at = FORM_PLAN.map(function (p) {
    var names = p[1];
    for (var i = 0; i < names.length; i++) for (var n = 0; n < now.length; n++) if (!used[n] && now[n].name === names[i].trim()) { used[n] = 1; return now[n]; }
    return null;
  });
  var missing = FORM_PLAN.filter(function (p, i) { return !at[i] && (p[0] === "page" || (p[0] === "q" && !p[5])); }), unknown = now.filter(function (x, n) { return !used[n]; });
  if (missing.length || unknown.length) throw new Error("Nothing was changed. " + (missing.length ? "The form has no question \"" + missing[0][1][0] + "\"." : "The form has a question that this code doesn't know: \"" + unknown[0].name + "\".") + " Send this message to Claude.");
  if (!st.started) { splitBackup(form); st.started = new Date().toISOString(); props().setProperty("SPLIT_STATE", JSON.stringify(st)); Logger.log("The answers so far are copied to the Sheet tab \"form_backup\"."); }

  for (var i = 0; i < FORM_PLAN.length; i++) {
    if (Date.now() - started > 270e3) { Logger.log(i + " of " + FORM_PLAN.length + " lines are done. NOT FINISHED YET. Please click Run once more; it carries on where it stopped."); return; }
    var p = FORM_PLAN[i], x = at[i], want = p[1][0];
    if (!x) {
      var it = p[0] === "topic" ? form.addSectionHeaderItem() : p[4] ? form.addTextItem() : form.addParagraphTextItem();
      it.setTitle(want); if (p[0] === "q") { it.setRequired(p[3]); if (p[2]) it.setHelpText(p[2]); }
      x = { item: null, name: want }; now.push(x);
    }
    var from = now.indexOf(x);
    if (from !== i) { form.moveItem(from, i); now.splice(i, 0, now.splice(from, 1)[0]); }
    if (p[0] === "page" && x.item.getHelpText() !== p[2]) x.item.setHelpText(p[2]);
    // The title comes last, so that a run that is cut off here does this question again.
    if (x.name !== want) { if (p[2] !== null) x.item.setHelpText(p[2]); x.item.setTitle(want); x.name = want; }
  }
  form.setDescription(splitIntro(form.getDescription()));
  if (form.getItems().map(title).join("\n") !== now.map(function (y) { return y.name; }).join("\n")) throw new Error("The questions are not in the expected order. Send this message to Claude.");
  Logger.log(splitCheckBackup(form));
  splitDropExtraForm();
  Logger.log("DONE. The form now has the new questions. The link for clients is the same: " + form.getPublishedUrl());
}
function splitIntro(text) {
  var d = String(text || "").replace(/\s*There is no length limit on any answer: write as much as you like\.?/gi, "").trim();
  if (/All your answers together/.test(d)) return d;
  return d + "\n\nAll your answers together can be about 24,000 characters long. For very long material (chats, testimonials, documents), share a Google Drive link.";
}
function splitAnswers(r) { var out = {}; r.getItemResponses().forEach(function (ir) { out[ir.getItem().getId()] = { question: ir.getItem().getTitle(), answer: ir.getResponse() }; }); return out; }
function splitBackup(form) {
  var sh = fbSheet("form_backup", ["id", "part", "data"]), rows = [];
  form.getResponses().forEach(function (r) {
    var text = JSON.stringify({ submittedAt: r.getTimestamp().toISOString(), answers: splitAnswers(r) });
    for (var i = 0, n = 0; i < text.length; i += FB_CHUNK, n++) rows.push([r.getId(), n, "|" + text.slice(i, i + FB_CHUNK)]);
  });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 3).setValues(rows);
  SpreadsheetApp.flush();
}
// Every answer in the backup must still be in the form.
function splitCheckBackup(form) {
  var sh = fbSheet("form_backup", ["id", "part", "data"]), text = {}, now = {}, lost = 0;
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) { (text[r[0]] = text[r[0]] || [])[Number(r[1])] = String(r[2]).slice(1); });
  form.getResponses().forEach(function (r) { now[r.getId()] = splitAnswers(r); });
  var ids = Object.keys(text);
  ids.forEach(function (id) {
    var was = JSON.parse(text[id].join("")).answers;
    if (!now[id] || Object.keys(was).some(function (k) { return !now[id][k] || JSON.stringify(now[id][k].answer) !== JSON.stringify(was[k].answer); })) lost++;
  });
  return lost ? "CHECK: " + lost + " of " + ids.length + " earlier responses look different now (a client may have edited theirs). Their answers are safe in the Sheet tab \"form_backup\". Send this to Claude."
    : "Checked: all " + ids.length + " earlier responses still have every answer.";
}
// The separate form that an earlier version made is not needed: move it to the bin, unless somebody answered it.
function splitDropExtraForm() {
  var st = JSON.parse(props().getProperty("SMALL_FORM_STATE") || "{}"); if (!st.id) return;
  try {
    if (FormApp.openById(st.id).getResponses().length) { Logger.log("The separate form \"(short questions)\" has responses, so it was kept."); return; }
    DriveApp.getFileById(st.id).setTrashed(true);
    ["SMALL_FORM_STATE", "SMALL_FORM_ID"].forEach(function (k) { props().deleteProperty(k); });
    Logger.log("The separate form \"(short questions)\" from yesterday was moved to the bin.");
  } catch (e) { Logger.log("The separate form could not be moved to the bin: " + e.message); }
}
