// The live Sheet has team lists named "Payments" and "Settings". Google ignores capitals in tab names, so the tracker's
// payments and settings tables live in those tabs, right of the team's own columns.
import assert from "node:assert/strict";
import { makeServer } from "./test-server.mjs";

const PAY = ["id", "clientId", "kind", "description", "amount", "dueDate", "paidAmount", "paidDate", "method", "notes", "slots"];
const srv = makeServer();
srv.sheet("payments", [
  ["Client", "Name in L-2 Sheet", "Notes", ...PAY],
  ["asha", "Asha Rao", "team note", ...PAY.map(() => "")],
  ["TOTAL", "", "0", ...PAY.map(() => "")],
  ["", "", "", "p_1", "c1", "other", "first copy", 500, "2026-12-01", 0, "", "", "", ""],
  ["", "", "", "p_2", "c2", "other", "", 700, "2026-12-01", 0, "", "", "", ""],
  ["", "", "", "p_1", "c1", "other", "last copy", 500, "2026-12-01", 0, "", "", "", ""],
]);
srv.sheet("settings", [
  ["Lists", "id", "json"], ["Task Owners", "Type", ""], ["Ritesh", "Team", ""], ["Rule", "", ""],
  ["", "main", JSON.stringify({ googleClientId: "abc.apps.googleusercontent.com" })],
]);

// Read: the tracker's own records, each once, and none of the team's rows.
const pays = srv.call("readTable", "payments");
assert.deepEqual([...pays].map((p) => p.id).sort(), ["p_1", "p_2"]);
assert.equal(pays.find((p) => p.id === "p_1").description, "last copy");
assert.deepEqual([...srv.call("readTable", "settings")].map((r) => r.id), ["main"]);
assert.equal(srv.call("settingsFrom", { settings: srv.call("readTable", "settings") }).googleClientId, "abc.apps.googleusercontent.com");

// Timed jobs write the record they read instead of adding a copy every hour.
const n = srv.rows("payments").length;
srv.call("upsertMany", "payments", [{ ...pays.find((p) => p.id === "p_2"), paidAmount: 700 }]);
srv.call("upsertMany", "payments", [{ ...pays.find((p) => p.id === "p_1"), paidAmount: 500 }]);
assert.equal(srv.rows("payments").length, n);
assert.equal(srv.rows("payments")[4].paidAmount, 500); // the copy that is read
assert.equal(srv.call("readTable", "payments").find((p) => p.id === "p_1").paidAmount, 500);

// Saving from the page works on the same row.
const main = srv.call("readTable", "settings")[0];
const r = srv.api({ key: "secret-pass", action: "bulk", table: "settings", records: [{ id: "main", json: "{}" }], was: [{ json: main.json }] });
assert.equal(r.ok, true); assert.deepEqual(r.conflicts, []);
assert.equal(srv.rows("settings").filter((x) => x.id === "main").length, 1);

// Deleting only ever takes the tracker's own rows.
srv.call("deleteRow", "payments", ""); srv.call("deleteRow", "payments", "asha");
srv.call("deleteRowsWhere", "payments", (p) => p.id === "p_2");
assert.deepEqual(srv.rows("payments").map((x) => [x.Client, x.id]), [["asha", ""], ["TOTAL", ""], ["", "p_2"]]);
console.log("ok sheet tabs");

// Setup adds the tracker's columns to the right of the team's list. It never moves the team's headings (one is blank here),
// writes over their row 1 (a formula there brings in the L-2 sheet) or turns their columns into plain text.
const own = makeServer();
const team = ["Client", "Found in L-2?", "", '=IMPORTRANGE("l2","L-2 Sheet!A1:K300")', "Name"];
own.sheet("payments", [team, ["asha", "Yes", "", "", "Asha Rao"]]);
own.call("setup");
assert.deepEqual(own.values("payments")[0], [...team, ...PAY]);
assert.deepEqual(own.formats("payments"), [[6, PAY.length, "@"]]);
own.call("setup"); // again: nothing moves
assert.deepEqual(own.values("payments")[0], [...team, ...PAY]);
assert.deepEqual(own.formats("clients")[0][0], 1); // a tab of our own is plain text from its first column
console.log("ok setup keeps the team's lists");
