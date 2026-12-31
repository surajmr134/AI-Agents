// Deals (one closed deal per row in the performance table) and archived clients.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const L = require_("./src/logic.js");
function require_(p) { return createRequire(import.meta.url)(p); }

const db = {
  performance: [
    { id: "perf_a_2026-12-07", clientId: "a", weekStart: "2026-12-07", adSpend: "1000", leads: "10", sales: "2", revenue: "200000", cash: "104000", source: "review call" },
    { id: "perf_a_2026-11-30", clientId: "a", weekStart: "2026-11-30", adSpend: "", leads: "5", sales: "1", revenue: "50000", cash: "", source: "review call" },
    { id: "deal_a_1", clientId: "a", weekStart: "2026-12-09", adSpend: "0", leads: "", sales: "1", revenue: "150000", cash: "75000", source: "VIP 2 group", notes: "New close · 1.5L" },
    { id: "deal_a_2", clientId: "a", weekStart: "2026-12-10", adSpend: "0", leads: "", sales: "0", revenue: "150000", cash: "25000", source: "VIP 2 group", notes: "Part payment · second instalment" },
  ],
  meta: [{ id: "m1", clientId: "a", date: "2026-12-02", spend: "700" }, { id: "m2", clientId: "a", date: "2026-12-09", spend: "900" }],
};
const rows = L.effectivePerformance(db, "a");
const tot = (k) => rows.reduce((s, r) => s + (parseFloat(r[k]) || 0), 0);
// The week of 7 Dec has deals, so the review call's 2 sales / 2L / 1.04L are not counted again; its spend and leads stay.
assert.equal(tot("sales"), 1 + 1, "1 deal close + the 30 Nov weekly sale");
assert.equal(tot("revenue"), 150000 + 50000, "the part payment's repeated deal value is not counted again");
assert.equal(tot("cash"), 75000 + 25000);
assert.equal(tot("adSpend"), 1000 + 700, "deal rows add no ad spend; blank weekly spend falls back to Meta");
assert.equal(tot("leads"), 15);
const w = rows.find((r) => r.id === "perf_a_2026-12-07");
assert.equal(w.salesFromDeals, true);
assert.equal(db.performance[0].sales, "2", "stored row is not changed");
assert.equal(rows.find((r) => r.id === "deal_a_1").date, "2026-12-09", "a deal keeps its own day");
assert.equal(L.dealType(db.performance[3]), "Part payment");
assert.equal(L.dealNote(db.performance[3]), "second instalment");
assert.equal(L.dealType({ notes: "no type here" }), "New close");
assert.equal(L.dealNote({ notes: "no type here" }), "no type here");
assert.equal(L.isDealRow(db.performance[0]), false);

// Archived = status "inactive": left the program, not live, shown as Archived, no Call Analyser access.
const S = L.DEFAULT_SETTINGS;
const arch = { id: "x", name: "X", status: "inactive", startDate: "2026-07-10", plan: "HTSyndicate VIP" };
assert.equal(L.leftProgram(arch), true);
assert.equal(L.lifecycle(arch, "2026-12-31", S), "Archived");
assert.equal(L.analyserAccessState(arch, "2026-12-31", S).allowed, false);
assert.equal(L.lifecycle({ status: "churned" }, "2026-12-31", S), "Churned");
assert.equal(L.lifecycle({ status: "cancelled" }, "2026-12-31", S), "Cancelled");
console.log("deals + archive: all passed");
