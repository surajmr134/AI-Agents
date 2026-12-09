/**
 * Foundation Builder: Google Form sync
 *
 * Lets Foundation Builder read your onboarding form's responses directly, so new clients appear
 * in the tool automatically (no CSV downloads). Responses stay in your Google account; the tool
 * fetches them with a secret sync key that only you have.
 *
 * One-time setup (about 3 minutes):
 *  1. Go to https://script.google.com → New project. Delete the sample code and paste this whole file.
 *  2. If FORM_ID below is not your form, replace it: it is the long id in your form's edit link
 *     (docs.google.com/forms/d/THIS_PART/edit).
 *  3. Choose the function "setup" in the toolbar and click Run. Approve the permissions.
 *     The execution log shows your sync key.
 *  4. Click Deploy → New deployment → gear icon → Web app.
 *     Execute as: Me.  Who has access: Anyone.  Click Deploy and copy the Web app URL.
 *     ("Anyone" only lets someone reach the link; without the sync key it returns nothing.)
 *  5. In Foundation Builder → Settings → Google Form sync, paste the Web app URL and the sync key, then Save.
 *
 * To stop sharing at any time: Deploy → Manage deployments → Archive. To change the key, run "newKey"
 * and paste the new key into the tool.
 */
var FORM_ID = "1aHr-2uq5Kg5PwIAkzPhSMADptyX8_NYzAoDDSftogl4";

function setup() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty("SYNC_KEY");
  if (!key) { key = makeKey_(); props.setProperty("SYNC_KEY", key); }
  var form = FormApp.openById(FORM_ID);
  Logger.log("Form: " + form.getTitle() + " (" + form.getResponses().length + " responses so far)");
  Logger.log("Your sync key (paste it into Foundation Builder → Settings → Google Form sync): " + key);
  Logger.log("Next: Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone → Deploy. Copy the Web app URL into the tool too.");
}

function newKey() {
  var key = makeKey_();
  PropertiesService.getScriptProperties().setProperty("SYNC_KEY", key);
  Logger.log("New sync key (the old one stops working now): " + key);
}

function makeKey_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
}

// The tool sends the key in the request body (POST), so it never appears in a URL.
function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { body = {}; }
  return respond_(body.key);
}

function doGet(e) {
  return respond_(e && e.parameter && e.parameter.key);
}

function respond_(key) {
  var expected = PropertiesService.getScriptProperties().getProperty("SYNC_KEY");
  if (!expected) return json_({ ok: false, error: "Run the setup function in the script first." });
  if (!key || key !== expected) return json_({ ok: false, error: "Wrong sync key." });
  var form = FormApp.openById(FORM_ID);
  var responses = form.getResponses().map(function (r) {
    return {
      id: r.getId(),
      submittedAt: r.getTimestamp().toISOString(),
      email: r.getRespondentEmail() || "",
      answers: r.getItemResponses().map(function (ir) {
        return { question: ir.getItem().getTitle(), answer: answerText_(ir.getResponse()) };
      }).filter(function (a) { return a.answer !== ""; })
    };
  });
  return json_({ ok: true, form: form.getTitle(), count: responses.length, responses: responses });
}

function answerText_(v) {
  if (v === null || v === undefined) return "";
  if (Object.prototype.toString.call(v) === "[object Array]") {
    return v.map(function (x) { return Object.prototype.toString.call(x) === "[object Array]" ? x.join(" / ") : String(x); })
      .filter(function (x) { return x !== ""; }).join(", ");
  }
  return String(v).trim();
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
