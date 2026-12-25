import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const L = require("./src/logic.js");

const today = "2026-12-25";
const S = L.mergeSettings(null);

function client(over) {
  return Object.assign({ id: "c1", name: "Meera Joshi", phone: "9876543210", plan: "HTSyndicate VIP", manager: "Jovita", startDate: "2026-12-01", status: "active", createdAt: "2026-12-01" }, over);
}
function ms(cid, order, stage, owner, due, done) {
  return { id: "m" + order, clientId: cid, order, stage, owner, assignee: owner === "client" ? "Client" : "Jovita", dueDate: due, doneDate: done || "" };
}

// Payment ladder
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 100, dueDate: "2026-12-20" }, today), null);
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "" }, today), null);
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-30" }, today).key, "later");
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-28" }, today).key, "soon");
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-25" }, today).key, "due");
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-23" }, today).key, "plus2");
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-22" }, today).key, "pawan");
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-20" }, today).key, "pause");
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-18" }, today).key, "vip");
assert.equal(L.paymentLadder({ amount: 100, paidAmount: 0, dueDate: "2026-12-18" }, today).crossed7, true);

// Bottlenecks and 14-day stall
assert.equal(L.bottleneckOf("Foundation approval").key, "foundation");
assert.equal(L.bottleneckOf("Ad shoot (client records)").key, "shoot");
assert.equal(L.bottleneckOf("Landing page & VSL").key, "shoot");
assert.equal(L.bottleneckOf("Funnel build & tech setup").key, "tech");
assert.equal(L.bottleneckOf("Ads live").key, "ads");

const dbStall = {
  clients: [client()],
  milestones: [
    ms("c1", 1, "Onboarding form", "client", "2026-12-04", "2026-12-04"),
    ms("c1", 2, "Kickoff call", "us", "2026-12-06", "2026-12-06"),
    ms("c1", 3, "Foundation (niche, offer, avatar)", "us", "2026-12-13", ""),
    ms("c1", 4, "Ads live", "us", "2026-12-20", ""),
  ],
  payments: [], actions: [], reminders: [],
};
const li = L.launchInfo(dbStall, dbStall.clients[0], today, S);
assert.equal(li.stalled, true);
assert.equal(li.bottleneck.key, "foundation");
assert.equal(li.days, 24);

const dbLaunch = {
  clients: [client({ startDate: "2026-12-20" })],
  milestones: [ms("c1", 1, "Ads live", "us", "2026-12-22", "2026-12-22"), ms("c1", 2, "Optimisation (ongoing)", "us", "", "")],
  payments: [], actions: [], reminders: [],
};
assert.equal(L.launchInfo(dbLaunch, dbLaunch.clients[0], today, S).launched, true);
assert.equal(L.launchInfo(dbLaunch, dbLaunch.clients[0], today, S).stalled, false);

// Reminders: Indian English, rupees, never "free call"
const copies = [
  L.reminderCopy("pay_soon", { client: "Meera Joshi", amount: 74999, description: "VIP fee", dueDate: "28 Dec 2026" }, S),
  L.reminderCopy("pay_pawan", { client: "Meera Joshi", amount: 74999, dueDate: "22 Dec 2026", days: 3 }, S),
  L.reminderCopy("pay_pause", { client: "Meera Joshi", amount: 74999, days: 5 }, S),
  L.reminderCopy("pay_vip", { client: "Meera Joshi", amount: 74999, days: 8 }, S),
  L.reminderCopy("stalled_client", { client: "Meera Joshi", days: 22, stage: "Ad shoot" }, S),
];
copies.forEach((t) => { assert.doesNotMatch(t, /free call/i); });
copies.slice(0, 4).forEach((t) => { assert.match(t, /₹/); });
assert.match(copies[1], /Pawan will call/);
assert.match(copies[2], /paused/);
assert.match(copies[3], /VIP group/);

assert.equal(L.waDigits("9876543210"), "919876543210");
assert.match(L.waLink("9876543210", "Hi"), /^https:\/\/wa\.me\/919876543210\?text=/);
assert.equal(L.waLink("", "Hi"), "");

// Command list and owner plate
const dbCmd = {
  clients: [client()],
  milestones: dbStall.milestones,
  payments: [{ id: "p1", clientId: "c1", amount: 74999, paidAmount: 0, dueDate: "2026-12-18", description: "VIP fee", kind: "instalment" }],
  actions: [{ id: "a1", clientId: "c1", text: "Chase foundation", owner: "Jovita", dueDate: "2026-12-20", done: false }],
  reminders: [],
};
const items = L.commandItems(dbCmd, today, S);
assert.ok(items.some((x) => x.kind === "stalled"));
assert.ok(items.some((x) => x.kind === "payment" && x.ladder.key === "vip"));
assert.ok(items.some((x) => x.kind === "action"));
assert.equal(L.commandItems({ clients: [], milestones: [], payments: [], actions: [] }, today, S).length, 0);
const plate = L.ownerPlate(dbCmd, today, S, "Jovita");
assert.ok(plate.stalled.length >= 1);
assert.ok(plate.overdueActs.length >= 1);

// Saved team is kept; a removed roster name is not put back
const merged = L.mergeSettings({ team: [{ name: "Priya", email: "p@x.com" }] });
assert.ok(merged.team.some((t) => t.name === "Priya"));
assert.equal(merged.team.some((t) => t.name === "Pawan"), false);
assert.ok(L.mergeSettings(null).team.some((t) => t.name === "Pawan"));

// Paused clients are not stalled
const paused = L.launchInfo({ clients: [client({ status: "paused" })], milestones: dbStall.milestones }, client({ status: "paused" }), today, S);
assert.equal(paused.stalled, false);

// Only the current ladder rung is emailed. A payment already on Day +3 does not also get Day 0 / Day +2.
const late = L.computeReminders({
  clients: [client({ email: "meera@example.com" })],
  milestones: dbLaunch.milestones,
  payments: [{ id: "p2", clientId: "c1", amount: 1000, paidAmount: 0, dueDate: "2026-12-22", description: "fee" }],
  reminders: [], actions: [], calls: [], meta: [], budgets: [],
}, today, Object.assign({}, S, { ownerEmail: "suraj@example.com" }));
assert.equal(late.some((r) => r.type === "payment_reminder"), false);
assert.equal(late.some((r) => r.type === "payment_plus2"), false);
assert.ok(late.some((r) => r.type === "payment_pawan"));
const plus2 = L.computeReminders({
  clients: [client({ email: "meera@example.com" })],
  milestones: dbLaunch.milestones,
  payments: [{ id: "p2b", clientId: "c1", amount: 1000, paidAmount: 0, dueDate: "2026-12-23", description: "fee" }],
  reminders: [], actions: [], calls: [], meta: [], budgets: [],
}, today, Object.assign({}, S, { ownerEmail: "suraj@example.com" }));
assert.ok(plus2.some((r) => r.type === "payment_plus2"));
assert.match(plus2.find((r) => r.type === "payment_plus2").body, /still pending/);

// VIP pause is sent once, including when first seen after day 7
const vipDb = {
  clients: [client({ email: "meera@example.com" })],
  milestones: dbLaunch.milestones,
  payments: [{ id: "p3", clientId: "c1", amount: 1000, paidAmount: 0, dueDate: "2026-12-16", description: "fee" }],
  reminders: [], actions: [], calls: [], meta: [], budgets: [],
};
const vip1 = L.computeReminders(vipDb, today, Object.assign({}, S, { ownerEmail: "suraj@example.com" }));
assert.ok(vip1.some((r) => r.type === "payment_vip"));
assert.equal(vip1.filter((r) => String(r.type).startsWith("payment")).length, 1);
vipDb.reminders = [{ type: "payment_vip", clientId: "c1", refId: "p3:vip", status: "sent", sentAt: today }];
const vip2 = L.computeReminders(vipDb, "2026-12-27", Object.assign({}, S, { ownerEmail: "suraj@example.com" }));
assert.equal(vip2.some((r) => r.type === "payment_vip"), false);

// Daily reminder jobs pick up ladder days
const rem = L.computeReminders({
  clients: [client({ email: "meera@example.com" })],
  milestones: dbLaunch.milestones,
  payments: [{ id: "p1", clientId: "c1", amount: 1000, paidAmount: 0, dueDate: "2026-12-28", description: "fee" }],
  reminders: [], actions: [], calls: [], meta: [], budgets: [],
}, today, Object.assign({}, S, { ownerEmail: "suraj@example.com" }));
assert.ok(rem.some((r) => r.type === "payment_reminder"));

// User IDs, attribution, Assign Reminder, Team SLA
const users = L.mergeSettings(null).users;
assert.equal(users[0].id, "USR-001");
assert.equal(users[0].name, "Suraj More");
assert.equal(L.findUser(users, "Suraj").id, "USR-001");
assert.equal(L.findUser(users, "Pawan").id, "USR-002");
assert.equal(L.nextUserId(users), "USR-009");
assert.equal(L.pendingStage("2026-12-25", today, false).key, "due_today");
assert.equal(L.pendingStage("2026-12-24", today, false).stage, 2);
assert.equal(L.pendingStage("2026-12-22", today, false).stage, 3);
assert.equal(L.pendingStage("2026-12-20", today, false).key, "critical");
assert.equal(L.pendingStage("2026-12-28", today, false).key, "on_track");

const assigned = L.assignAction({ id: "a_new" }, { text: "Call Meera", clientId: "c1", dueDate: "2026-12-25", assignedToId: "USR-002", assignedById: "USR-001", assignedAt: "2026-12-24T09:00:00.000Z", ownerName: "Pawan", today, kind: "reminder" });
assert.equal(assigned.assignedToId, "USR-002");
assert.equal(assigned.assignedById, "USR-001");
assert.equal(assigned.pendingStage, "due_today");
const finished = L.completeAction(assigned, "USR-004", "2026-12-25T14:15:00.000Z", today);
assert.equal(finished.done, true);
assert.equal(finished.completedById, "USR-004");
assert.match(L.actionAudit(finished, users), /USR-002 Pawan/);
assert.match(L.actionAudit(finished, users), /USR-004 Jovita/);

const sla = L.teamMetrics([
  assigned,
  finished,
  L.assignAction({ id: "a_late" }, { text: "Late", dueDate: "2026-12-20", assignedToId: "USR-002", assignedById: "USR-001", assignedAt: "2026-12-18T09:00:00.000Z", today }),
], today, "USR-002");
assert.equal(sla.assigned, 3);
assert.equal(sla.completed, 1);
assert.equal(sla.open, 2);
assert.ok(sla.stages.critical >= 1);
assert.ok(sla.avgTurnaroundHours > 0);

const pack = L.sampleSalesTracker();
const dec = L.funnelFromDaily(pack.hts_daily);
assert.equal(Math.round(dec.adSpend), 89607);
assert.equal(dec.leads, 69);
assert.equal(dec.closes, 10);
assert.equal(Math.round(dec.revenue), 1948986);
assert.ok(dec.roas > 20);
assert.ok(L.closerBreakdown(pack.hts_sales).length >= 3);
assert.equal(L.leadStats(pack.hts_leads).leads, 69);
assert.ok(L.cashfreeStats(pack.hts_cashfree).success >= 1);
assert.equal(L.sheetSerialToDate(46357), "2026-12-01");

// Bugbot follow-ups: legacy completions, IST day, negative lead flags, refunds, removed users
const legacyDone = { id: "old", assignedToId: "USR-002", dueDate: "2026-12-20", done: true };
assert.equal(L.teamMetrics([legacyDone], today, "USR-002").onTimeRate, 1);
assert.equal(L.agencyDay("2026-12-24T20:00:00.000Z"), "2026-12-25");
assert.equal(L.positiveFlag("Not contacted"), false);
assert.equal(L.positiveFlag("Not booked"), false);
assert.equal(L.leadStats([{ contacted: "Not contacted", fit: "Not fit", callBooked: "Not booked" }]).contacted, 0);
assert.equal(L.leadStats([{ contacted: "Not contacted", fit: "Not fit", callBooked: "Not booked" }]).fit, 0);
assert.equal(L.cashfreeStats([{ status: "SUCCESS", refunded: "true", txnAmount: 97, captured: 1 }]).success, 0);
assert.equal(L.cashfreeStats([{ status: "SUCCESS", refunded: "true", txnAmount: 97, captured: 1 }]).refunded, 1);
const keptUsers = L.ensureUsers([{ id: "USR-001", name: "Suraj More", shortName: "Suraj", active: true }], [{ name: "Pawan" }]);
assert.equal(keptUsers.some((u) => u.name === "Pawan"), false);
assert.ok(String(pack.hts_daily[0].id).startsWith("sample_"));

console.log("logic tests passed");
