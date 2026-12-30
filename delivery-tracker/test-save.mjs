// Runs the built Apps Script (apps-script/Code.gs) against a small stand-in for Google Sheets: saves that must not overwrite each other.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeServer } from "./test-server.mjs";

const { api, get, rows, call, setReply, props, lock } = makeServer();
const KEY = "secret-pass";
const bulk = (table, records, was, more) => api(Object.assign({ key: KEY, action: "bulk", table, records, was }, more));
const row = (t, id) => rows(t).find((r) => r.id === id);

// a new record, then two people changing different fields of it: both changes stay
assert.equal(bulk("clients", [{ id: "c1", name: "Rahul", email: "r@example.com", phone: "9000000001", status: "active", notes: "" }], [null]).n, 1);
assert.equal(bulk("clients", [{ id: "c1", name: "Rahul", manager: "Pawan" }], [{ manager: "" }]).n, 1);
assert.equal(bulk("clients", [{ id: "c1", name: "Rahul", notes: "called" }], [{ notes: "" }]).n, 1);
assert.equal(row("clients", "c1").manager, "Pawan");
assert.equal(row("clients", "c1").notes, "called");

// the same field changed from an old copy: refused, the first change stays
let r = bulk("clients", [{ id: "c1", notes: "other" }], [{ notes: "" }]);
assert.deepEqual([r.ok, r.n, r.conflicts], [true, 0, ["c1"]]);
assert.equal(row("clients", "c1").notes, "called");
// a repeat of a save that already arrived is not a conflict
assert.deepEqual(bulk("clients", [{ id: "c1", notes: "called" }], [{ notes: "" }]).conflicts, []);
// a deleted record does not come back
assert.deepEqual(bulk("clients", [{ id: "nope", notes: "x" }], [{ notes: "" }]).gone, ["nope"]);
assert.equal(row("clients", "nope"), undefined);

// one batch: a new record changed again before it was sent; atomic batches write all or nothing
bulk("actions", [{ id: "a1", clientId: "c1", text: "Call", done: false }, { id: "a1", clientId: "c1", text: "Call", done: true }], [null, { done: "false" }]);
assert.equal(rows("actions").length, 1); assert.equal(String(row("actions", "a1").done), "true");
bulk("payments", [{ id: "p1", clientId: "c1", kind: "new", amount: 100000, dueDate: "2026-12-01", paidAmount: "", notes: "" }], [null]);
r = bulk("payments", [{ id: "p2", clientId: "c1", amount: 5 }, { id: "p1", paidAmount: 10 }], [null, { paidAmount: "999" }], { atomic: true });
assert.deepEqual([r.n, r.conflicts], [0, ["p1"]]); assert.equal(row("payments", "p2"), undefined);

// an automatic WhatsApp charge sent again from an old browser copy doesn't reset the paid one
bulk("payments", [{ id: "p_wa_c1_2026-12", clientId: "c1", amount: 2000, paidAmount: 2000, notes: "Added automatically; paid" }], [null]);
bulk("payments", [{ id: "p_wa_c1_2026-12", clientId: "c1", amount: 2000, paidAmount: "", notes: "Added automatically" }], [null]);
assert.equal(Number(row("payments", "p_wa_c1_2026-12").paidAmount), 2000);

// pages that don't send "was" yet keep working
assert.equal(api({ key: KEY, action: "bulk", table: "budgets", records: [{ id: "b1", clientId: "c1", amount: 5 }, { id: "b1", clientId: "c1", amount: 6 }] }).n, 2);
assert.equal(rows("budgets").length, 1);

// Cashfree job: a similar name waits for a person; a payment the team marks while Cashfree is being asked is kept
props.CASHFREE_CLIENT_ID = "x"; props.CASHFREE_CLIENT_SECRET = "y";
let asked = 0;
setReply(() => {
  assert.equal(lock.held, false, "no lock while waiting for Cashfree");
  if (asked++) return { data: [] };
  const slots = JSON.stringify([{ amount: 30000, date: "2026-12-20", method: "UPI" }]);
  bulk("payments", [{ id: "p1", slots, paidAmount: 30000 }], [{ slots: "", paidAmount: "" }]);
  const pay = (id, amount, name, email) => ({ event_type: "PAYMENT", event_status: "SUCCESS", cf_payment_id: id, payment_amount: amount, payment_time: "2026-12-21T10:00:00Z", customer_name: name, customer_email: email, order_id: "o" + id });
  return { data: [pay("501", 20000, "Rahul", "r@example.com"), pay("502", 50000, "Rahul Sharma", "else@example.com"), pay("503", 1500, "Rahul Verma", "v@example.com"), pay("504", 1500, "Nobody Known", "n@example.com")] };
});
r = call("syncCashfree", true);
assert.deepEqual([r.matched, r.unmatched], [1, 2]);
assert.equal(Number(row("payments", "p1").paidAmount), 50000);
assert.equal(row("payments", "p_cf_502").clientId, "");
assert.match(row("payments", "p_cf_502").notes, /Possible client: Rahul \(please check\)/);
r = call("syncCashfree", true); // the next run keeps the waiting rows, small ones included
assert.ok(row("payments", "p_cf_502") && row("payments", "p_cf_503")); assert.equal(row("payments", "p_cf_504"), undefined);
assert.equal(lock.held, false);
assert.equal(get(KEY).data.clients.length, 1);
// settings refused because the page's copy was old: only this person's changes go on top of the latest
const src = readFileSync(new URL("./src/app.js", import.meta.url), "utf8");
const mergeChanges = new Function(src.match(/\nfunction mergeChanges[\s\S]*?\n}\n/)[0] + "return mergeChanges;")();
const from = { a: 1, b: 1, access: { x: "tech" }, list: [1], users: [1] }, latest = { a: 1, b: 2, access: { x: "tech", y: "sales" }, list: [1], users: [3] };
let m = mergeChanges(from, { a: 5, b: 1, access: { x: "tech", z: "admin" }, list: [1, 2], users: [2] }, latest);
assert.deepEqual([m.changed, m.lost, latest], [true, [], { a: 5, b: 2, access: { x: "tech", y: "sales", z: "admin" }, list: [1, 2], users: [3] }]);
m = mergeChanges(from, { ...from, b: 7 }, latest); // both changed b: the Sheet's stays
assert.deepEqual([m.changed, m.lost, latest.b], [false, ["b"], 2]);

console.log("save tests passed");
