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
// One onboarding Google Form with small questions
// ===================================================================================
// Run "buildSmallQuestionForm" once from the toolbar; run it again if it says so. The current form is not changed.
var SMALL_FORM = [
  /*__SMALL_FORM__*/
];
var SF_TITLE = "Client Onboarding: Foundation Questionnaire (short questions)";
var SF_SIZES = [10000, 20000, 30000, 45000, 60000, 90000, 130000, 200000];

function buildSmallQuestionForm() {
  var started = Date.now(), say = function (m) { Logger.log(m); };
  var st = JSON.parse(props().getProperty("SMALL_FORM_STATE") || "{}"), save = function () { props().setProperty("SMALL_FORM_STATE", JSON.stringify(st)); };
  var late = function () { return Date.now() - started > 270e3; }, again = "NOT FINISHED YET. Please click Run once more; it carries on where it stopped.";
  if (!st.id) { st.id = FormApp.create(SF_TITLE).getId(); save(); }
  var form = FormApp.openById(st.id);
  if (!st.built) {
    var plan = sfPlan(), have = form.getItems();
    // The last item of a run that was cut off may be half finished: make it again.
    if (have.length) { form.deleteItem(have[have.length - 1]); have.length--; }
    for (var i = have.length; i < plan.length; i++) { if (late()) { say(i + " of " + plan.length + " items are in the form. " + again); return; } sfAdd(form, plan[i]); }
    if (form.getItems().length !== plan.length) throw new Error("The form has " + form.getItems().length + " items instead of " + plan.length + ".");
    form.setCollectEmail(false).setAllowResponseEdits(true).setProgressBar(true).setDescription(sfIntro(0))
      .setConfirmationMessage("Thank you! We have all your answers. Our team will read them and get in touch.");
    obPublish(form, say);
    st.built = true; save();
  }
  if (!st.measured) {
    for (var n = st.next || 0; n < SF_SIZES.length; n++) {
      if (late()) { say(again); return; }
      var ok = sfTry(form, SF_SIZES[n]);
      if (!ok) break;
      st.most = SF_SIZES[n]; st.next = n + 1; save();
    }
    sfCleanTests(form);
    if (!st.most) throw new Error("The new form did not accept a test response, so the tracker is not using it. Send this message to Claude.");
    form.setDescription(sfIntro(st.most));
    st.measured = true; st.refused = SF_SIZES[n] || 0; save();
  }
  props().setProperty("SMALL_FORM_ID", st.id);
  // The timer that reads the forms: make it again from here, so that it runs the code that knows this form.
  var timers = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === "syncForm"; });
  if (timers.length) { ScriptApp.newTrigger("syncForm").timeBased().everyMinutes(15).create(); timers.forEach(function (t) { ScriptApp.deleteTrigger(t); }); }
  say("DONE. The test responses were deleted and the tracker now reads the new form too.");
  say("LONGEST RESPONSE THAT WENT THROUGH: " + st.most + " characters in all answers together." + (st.refused ? " Refused: " + st.refused + "." : ""));
  say("LINK FOR CLIENTS: " + form.getPublishedUrl());
  say("Edit the form: " + form.getEditUrl());
}
function sfIntro(most) {
  return "This form helps us build your foundation: your micro-niche, positioning, offer, ads and videos. The questions are short. It takes about 45-60 minutes. Write the way you speak; there are no wrong answers. If you are signed in to Google, your progress is saved as you go."
    + (most ? "\n\nAll your answers together can be about " + String(Math.floor(most * 0.8 / 1000)) + ",000 characters long." : "") + " For very long material (chats, testimonials, documents), share a Google Drive link.";
}
function sfPlan() {
  var out = [];
  SMALL_FORM.forEach(function (p, i) { out.push({ type: i ? "page" : "header", title: p.title, help: p.help }); p.questions.forEach(function (q) { out.push(q); }); });
  return out;
}
function sfAdd(form, q) {
  if (q.type === "header" || q.type === "page") { (q.type === "page" ? form.addPageBreakItem() : form.addSectionHeaderItem()).setTitle(q.title).setHelpText(q.help || ""); return; }
  var it = q.type === "paragraph" ? form.addParagraphTextItem() : q.type === "choice" ? form.addMultipleChoiceItem() : q.type === "checkbox" ? form.addCheckboxItem() : q.type === "scale" ? form.addScaleItem() : form.addTextItem();
  it.setTitle(q.title).setRequired(!!q.required);
  if (q.help) it.setHelpText(q.help);
  if (q.type === "email") it.setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  if (q.options) { it.setChoiceValues(q.options); if (q.other) it.showOtherOption(true); }
  if (q.type === "scale") it.setBounds(q.min, q.max).setLabels(q.minLabel, q.maxLabel);
}
// Sends one test response with about this many characters through the public link. true = Google recorded it in full.
function sfTry(form, total) {
  var url = form.getPublishedUrl(), pub = obPublicForm(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText());
  var size = Math.ceil(total / pub.fields.filter(function (f) { return f.type === 1; }).length);
  UrlFetchApp.fetch(url.replace(/\/viewform.*$/, "/formResponse"), { method: "post", contentType: "application/x-www-form-urlencoded", payload: obTestBody(pub, size), muteHttpExceptions: true });
  for (var i = 0; i < 6; i++) {
    Utilities.sleep(2500);
    var got = obTestResponses(form.getId());
    if (!got.length) continue;
    var sum = got[0].getItemResponses().reduce(function (n, ir) { return n + String(ir.getResponse()).length; }, 0);
    sfCleanTests(form);
    return sum >= total;
  }
  return false;
}
function sfCleanTests(form) { obTestResponses(form.getId()).forEach(function (r) { form.deleteResponse(r.getId()); }); }

// The new form's responses, with the small answers joined back under the original questions, so the rest of the tracker and
// the Foundation Builder read them like any other response.
function smallFormResponses(tz) {
  var id = props().getProperty("SMALL_FORM_ID"); if (!id) return [];
  return formResponsesOf(openForm_(id, "the onboarding form with short questions"), tz).filter(function (r) {
    return !r.answers.some(function (a) { return a.answer === OB_TEST_EMAIL; });
  }).map(function (r) { r.answers = joinSmallAnswers(r.answers); return r; });
}
function joinSmallAnswers(answers) {
  var of = {}, out = [], at = {};
  SMALL_FORM.forEach(function (p) { p.questions.forEach(function (q) { if (q.of) of[q.title] = q.of; }); });
  answers.forEach(function (a) {
    var big = of[a.question];
    if (!big) { out.push(a); return; }
    if (!at[big]) { at[big] = { question: big, answer: "" }; out.push(at[big]); }
    at[big].answer += (at[big].answer ? "\n\n" : "") + a.question + "\n" + a.answer;
  });
  return out;
}
