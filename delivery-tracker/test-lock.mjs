// While a long sync holds the script's lock, saving a token or starting a sync must still work, and syncs must hold it briefly.
import assert from "node:assert/strict";
import { makeServer } from "./test-server.mjs";

const KEY = "secret-pass", srv = makeServer(KEY);
srv.api({ key: KEY, action: "setSourceKeys", keys: {} });
srv.lock.held = true; // another run is writing
assert.equal(srv.api({ key: KEY, action: "setSourceKeys", keys: { ghlToken: "ghl-1", metaToken: "meta-1" } }).ok, true);
const keys = srv.api({ key: KEY, action: "getSavedKeys" }).keys;
assert.deepEqual([keys.ghlToken, keys.metaToken], ["ghl-1", "meta-1"]);
assert.equal(srv.api({ key: KEY, action: "setTeamKeys", keys: { metaToken: "m" } }).ok, true);
assert.equal(srv.lock.held, true); // and the other run keeps its lock
assert.match(srv.api({ key: KEY, action: "bulk", table: "notes", records: [{ id: "n1" }] }).error, /Lock timeout/); // tables still take turns
assert.equal(srv.api({ key: "wrong", action: "getSavedKeys" }).ok, false);
srv.lock.held = false;

// A second sync with the same data writes nothing; changed neighbours go in one call.
const recs = Array.from({ length: 130 }, (_, i) => ({ id: "ghlb_" + i, contact: "Lead " + i, createdOn: "2026-12-01" }));
srv.call("replacePrefixed", "hts_bookings", "ghlb_", recs);
assert.equal(srv.rows("hts_bookings").length, 130);
let n = srv.writes("hts_bookings");
srv.call("replacePrefixed", "hts_bookings", "ghlb_", recs);
assert.equal(srv.writes("hts_bookings"), n);
recs.slice(10, 60).forEach((r) => { r.contact += " new"; }); recs[100].contact = "Other";
srv.call("replacePrefixed", "hts_bookings", "ghlb_", recs);
assert.equal(srv.writes("hts_bookings"), n + 2);
assert.deepEqual(srv.rows("hts_bookings").map((r) => r.contact), recs.map((r) => r.contact));
// A time added to a date is a change, and the last of two copies of a record counts.
assert.equal(srv.call("sameRow", ["2026-12-01"], ["2026-12-01T10:00:00"]), false);
assert.equal(srv.call("sameRow", ["2026-12-01", 5, true], ["2026-12-01", "5", "true"]), true);
srv.call("upsertMany", "hts_bookings", [{ ...recs[0], contact: "X" }, recs[0]]);
assert.equal(srv.rows("hts_bookings")[0].contact, recs[0].contact);
// Ad balances: only a changed number is written.
srv.call("upsertMany", "clients", [{ id: "c1", name: "A" }]);
srv.call("patchClients", [{ id: "c1", metaFundsLeft: 50, metaFundsAt: "2026-12-30" }]); n = srv.writes("clients");
srv.call("patchClients", [{ id: "c1", metaFundsLeft: 50, metaFundsAt: "2026-12-30" }]);
assert.equal(srv.writes("clients"), n); assert.equal(srv.rows("clients")[0].metaFundsLeft, 50);
console.log("ok lock");
