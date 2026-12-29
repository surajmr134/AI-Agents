// Runs the built Apps Script against the stand-in: team password protection, failed Cashfree pulls and refunds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeServer } from "./test-server.mjs";

const { api, get, rows, call, setReply, props, cache } = makeServer();
const KEY = "secret-pass", admin = (b) => api(Object.assign({ key: KEY }, b));

// ---------- team password ----------
let team = api({ action: "teamLogin", password: KEY });
assert.match(team.token, /^[0-9a-f]{64}$/);
assert.equal(api({ action: "load", key: team.token }).me.dept, "admin");
assert.equal(api({ action: "teamLogin", password: team.token }).token, team.token);
assert.equal(api({ action: "load", key: "" }).error, "Wrong passcode");
// the same wrong password again counts once, ten different ones lock it, and logged-in people keep working
for (let i = 0; i < 30; i++) assert.equal(api({ action: "load", key: "old-password" }).error, "Wrong passcode");
assert.equal(get(KEY).ok, true);
for (let i = 0; i < 9; i++) assert.equal((i % 2 ? get("guess" + i) : api({ action: "teamLogin", password: "guess" + i })).error, "Wrong passcode");
assert.match(api({ action: "teamLogin", password: KEY }).error, /Too many/);
assert.match(get(KEY).error, /Too many/);
assert.equal(api({ action: "load", key: team.token }).ok, true);
for (const k in cache) delete cache[k];
// a longer password is required; changing it ends the other team logins but not the changer's
const other = api({ action: "teamLogin", password: KEY }).token;
assert.match(api({ key: team.token, action: "setPasscode", passcode: "short-one" }).error, /10 characters/);
const changed = api({ key: team.token, action: "setPasscode", passcode: "a-longer-password" });
assert.equal(api({ action: "load", key: changed.token }).ok, true);
assert.equal(api({ action: "load", key: other }).error, "Wrong passcode");
assert.equal(get(KEY).ok, false);
api({ key: changed.token, action: "setPasscode", passcode: "secret-pass" });
assert.equal(get(KEY).weakPasscode, false);
// many logins never overfill the 9 KB Script property
for (let i = 0; i < 70; i++) team = api({ action: "teamLogin", password: KEY });
assert.ok(props.SESSIONS.length < 9000); assert.equal(api({ action: "load", key: team.token }).ok, true);

// ---------- Cashfree ----------
props.CASHFREE_CLIENT_ID = "x"; props.CASHFREE_CLIENT_SECRET = "y";
const put = (table, records) => admin({ action: "bulk", table, records, was: records.map(() => null) });
const row = (id) => rows("payments").find((r) => r.id === id);
put("clients", [{ id: "c1", name: "Asha Rao", email: "asha@example.com", status: "active" }]);
put("payments", [{ id: "p1", clientId: "c1", kind: "new", amount: 50000, dueDate: "2026-12-10" }]);

setReply(() => ({ __code: 500, message: "server down" }));
let r = admin({ action: "syncCashfree" }).result;
assert.match(r.error, /server down/); assert.equal(props.CF_LAST, undefined);
assert.match(get(KEY).data ? get(KEY).lastSync.cashfreeError.error : "", /server down/);
assert.match(call("syncAllSources").errors.join(), /server down/); assert.equal(get(KEY).lastSync.cashfree, "");
setReply((u) => (/settlement/.test(u) ? { data: [] } : { __code: 500, message: "server down" }));
assert.match(call("syncCashfree", true).error, /server down/, "an empty second report doesn't hide the error of the first");

const today = new Date().toISOString();
const pay = (id, amount, email, name) => ({ event_details: { event_type: "PAYMENT", event_status: "SUCCESS", event_time: today, event_amount: amount }, payment_details: { cf_payment_id: id }, order_details: { order_id: "o" + id }, customer_details: { customer_name: name || "Asha Rao", customer_email: email } });
const refund = (id, payId, amount, more = {}) => ({ event_details: Object.assign({ event_id: "e" + id, event_type: "REFUND", event_status: "SUCCESS", event_time: today, event_amount: amount }, more), payment_details: { cf_payment_id: payId, payment_status: "SUCCESS" }, order_details: { order_id: "o501" }, refund_details: { refund_id: id } });
const pull = (...list) => { let sent = false; setReply(() => { const data = sent ? [] : list; sent = true; return { data }; }); return call("syncCashfree", true); };

r = pull(pay("501", 60000, "asha@example.com"), pay("502", 97, "lead@example.com", "Lead"), pay("503", 9000, "who@example.com", "Someone New"));
assert.deepEqual([r.error, r.matched, r.unmatched], [undefined, 1, 1]);
assert.equal(get(KEY).lastSync.cashfreeError, null); assert.match(get(KEY).lastSync.cashfree, /^\d{4}-/);
assert.equal(row("p1").paidAmount, 50000); assert.equal(row("p_cf_501").amount, 10000);
// part of the dates failing keeps the old time too
const okAt = props.CF_LAST; let n = 0;
setReply(() => (n++ ? { __code: 500, message: "half" } : { data: [pay("501", 60000, "asha@example.com")] }));
assert.match(call("syncCashfree", true).error, /still added/); assert.equal(props.CF_LAST, okAt);

// a refund first takes the money that wasn't owed, then the fee; it is counted once and waits for a person
r = pull(refund("R1", "501", 25000), refund("R2", "501", 9999, { event_status: "PENDING" }), refund("R3", "502", 97));
assert.equal(row("p_cf_501").amount, 0); assert.equal(row("p1").paidAmount, 35000); assert.equal(row("p1").amount, 50000);
assert.match(row("p1").notes, /\[check refund\]/);
pull(pay("501", 60000, "asha@example.com"), refund("R1", "501", 25000));
assert.equal(row("p1").paidAmount, 35000);
const cf = (id) => rows("hts_cashfree").find((x) => x.id === "cfapi_" + id);
assert.deepEqual([cf("501").txnAmount, cf("501").refunded, cf("502").txnAmount, cf("502").refunded], [35000, "part", 0, "true"]);
const m = { exports: {} }; new Function("module", readFileSync(new URL("./src/logic.js", import.meta.url), "utf8"))(m); const L = m.exports;
assert.equal(L.cashfreeStats(rows("hts_cashfree")).successAmt, 35000 + 9000);
assert.equal(L.paymentLadder(row("p1"), "2027-01-05"), null, "no reminder until someone checks the refund");
assert.ok(L.paymentLadder(Object.assign({}, row("p1"), { notes: "" }), "2027-01-05"));
// a second refund by order id only, and a refund that came back
pull(refund("R4", "", 5000)); assert.equal(row("p1").paidAmount, 30000);
pull(refund("R4", "501", 5000, { event_type: "REFUND_REVERSAL" })); assert.equal(row("p1").paidAmount, 30000); assert.match(row("p1").notes, /reversed R4/);
// refunded and sent back in one pull: nothing changes
pull(refund("R5", "501", 1000), refund("R5", "501", 1000, { event_type: "REFUND_REVERSAL" })); assert.equal(row("p1").paidAmount, 30000);
// the paid amount was corrected by hand: only flagged
admin({ action: "bulk", table: "payments", records: [{ id: "p1", slots: "", paidAmount: 20000 }], was: [{ slots: String(row("p1").slots), paidAmount: "30000" }] });
pull(refund("R6", "501", 10000)); assert.equal(row("p1").paidAmount, 20000); assert.match(row("p1").notes, /NOT taken off/);
// a waiting payment: part refunded stays on the list, and keeps its refund when matched to a client later
pull(refund("R7", "503", 6000)); assert.equal(row("p_cf_503").amount, 3000);
pull(); assert.ok(row("p_cf_503"), "still listed below the minimum");
put("clients", [{ id: "c2", name: "New Person", email: "who@example.com", status: "active" }]);
put("payments", [{ id: "p2", clientId: "c2", kind: "new", amount: 20000, dueDate: "2026-12-10" }]);
pull(refund("R7", "503", 6000)); assert.equal(row("p2").paidAmount, 3000);
pull(pay("503", 9000, "who@example.com"), refund("R7", "503", 6000)); assert.equal(row("p2").paidAmount, 3000);
console.log("password, Cashfree and refund tests passed");
