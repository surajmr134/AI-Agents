// Runs the built Apps Script against the stand-in: sign-ups from the login page wait for an admin, by password and by Google.
import assert from "node:assert/strict";
import { makeServer } from "./test-server.mjs";

const { api, get, rows, props, setReply } = makeServer();
props.SIGNUP_MODE = "approve"; // the first part: sign-ups wait for an admin
const KEY = "secret-pass", admin = (b) => api(Object.assign({ key: KEY }, b)), names = () => rows("users").map((u) => u.name);
const signUp = (name, username, password = "longenough") => api({ action: "signUp", name, username, password });

// bad input and names already used on the team are refused
assert.equal(signUp("A", "someone").ok, false);
assert.equal(signUp("Asha Rao", "a b").ok, false);
assert.equal(signUp("Asha Rao", "asha", "short").ok, false);
assert.match(signUp("Not Suraj", "suraj").error, /taken/);

// a sign-up gives no access: no token, no login, and the admin's list has no password hash
let r = signUp("=Asha <b>Rao", "Asha");
assert.deepEqual([r.ok, r.pending, r.token], [true, true, undefined]);
assert.match(signUp("Other", "asha").error, /taken/);
assert.match(api({ action: "login", user: "asha", password: "longenough" }).error, /waiting/);
assert.match(api({ action: "login", user: "asha", password: "wrong-one" }).error, /isn't right/);
let list = get(KEY).signups;
assert.deepEqual(Object.keys(list[0]).sort(), ["at", "dept", "email", "id", "name", "username"]);
assert.equal(list[0].name, "Asha b Rao");

// only an admin can approve, and only with a real department
assert.equal(api({ action: "approveSignup", id: list[0].id, dept: "admin" }).ok, false);
assert.match(admin({ action: "approveSignup", id: list[0].id, dept: "" }).error, /department/);
assert.equal(admin({ action: "approveSignup", id: list[0].id, dept: "tech" }).ok, true);
assert.ok(names().includes("Asha b Rao") && names().includes("Suraj More"), "the rest of the team stays on the list");
r = api({ action: "login", user: "asha", password: "longenough" });
assert.equal(r.me.dept, "tech");
const mine = get(r.token);
assert.deepEqual([mine.me.dept, mine.signups, mine.logins], ["tech", null, null]);
assert.equal(api({ key: r.token, action: "approveSignup", id: "x", dept: "admin" }).error, "Not allowed");
assert.equal(admin({ action: "approveSignup", id: list[0].id, dept: "tech" }).ok, false);

// approved as someone already on the list: no second person, and an existing login is never replaced
signUp("Joevita J", "joe.v");
r = admin({ action: "approveSignup", id: get(KEY).signups[0].id, dept: "admin", userId: "USR-004" });
assert.equal(r.name, "Joevita");
assert.equal(api({ action: "login", user: "joe.v", password: "longenough" }).me.id, "USR-004");
signUp("Joevita again", "joe.two");
list = get(KEY).signups;
assert.match(admin({ action: "approveSignup", id: list[0].id, dept: "admin", userId: "USR-004" }).error, /already has a login/);
assert.deepEqual(admin({ action: "rejectSignup", id: list[0].id }).signups, []);
assert.match(api({ action: "login", user: "joe.two", password: "longenough" }).error, /isn't right/);

// Google: an unknown account becomes one request; once approved it gets in; a token for another site is refused
const S = JSON.parse(rows("settings")[0].json); S.googleClientId = "1-a.apps.googleusercontent.com";
admin({ action: "upsert", table: "settings", record: { id: "main", json: JSON.stringify(S) } });
assert.equal(signUp("Dept Person", "dept.one").pending, true);
assert.equal(api({ action: "signUp", name: "Dept Two", username: "dept.two", password: "longenough", dept: "accounts" }).pending, true);
assert.equal(api({ action: "signUp", name: "Dept Three", username: "dept.three", password: "longenough", dept: "admin" }).pending, true);
assert.deepEqual(get(KEY).signups.map((x) => x.dept), ["", "accounts", ""], "admin can't be asked for");
get(KEY).signups.forEach((x) => admin({ action: "rejectSignup", id: x.id }));
let who = { aud: S.googleClientId, email: "New@gmail.com", email_verified: "true", exp: Date.now() / 1000 + 600, name: "New Person" };
setReply(() => who);
const google = (dept) => api({ action: "googleLogin", credential: "t", dept });
assert.deepEqual([google().needDept, get(KEY).signups.length], [true, 0], "a new Google account is asked for its department first");
assert.equal(google("sales").pending, true); assert.equal(get(KEY).signups[0].dept, "sales");
assert.equal(google().pending, true); assert.equal(google().pending, true);
list = get(KEY).signups;
assert.deepEqual(list.map((x) => x.email), ["new@gmail.com"]);
admin({ action: "approveSignup", id: list[0].id, dept: "sales" });
assert.equal(google().me.dept, "sales");
// someone an admin switched off can't ask again with the same Google account
const u = rows("users").find((x) => x.email === "new@gmail.com");
admin({ action: "upsert", table: "users", record: Object.assign({}, u, { active: "false" }) });
assert.match(google().error, /switched off/);
who = Object.assign({}, who, { aud: "other", email: "x@gmail.com" });
assert.equal(google().ok, false); assert.equal(get(KEY).signups.length, 0);

// a flood stops at 20 and fits in one Script property (9 KB)
for (let i = 0; i < 25; i++) signUp("ह".repeat(50), "flood-with-a-long-user-name" + i);
assert.equal(get(KEY).signups.length, 20);
assert.ok(Buffer.byteLength(props.SIGNUPS) < 9000, "SIGNUPS is " + Buffer.byteLength(props.SIGNUPS));
console.log("sign-up tests passed");
// a session from before LOGIN_EPOCH changed stops working; the account and the team password still do
r = api({ action: "login", user: "asha", password: "longenough" });
const old = JSON.parse(props.SESSIONS); old[r.token].e = "before"; props.SESSIONS = JSON.stringify(old);
assert.equal(get(r.token).ok, false);
assert.equal(api({ action: "login", user: "asha", password: "longenough" }).ok, true);
assert.equal(get(KEY).ok, true);
console.log("sign-out tests passed");

// ---- one answer for login and data (load: true), and a department login never reads tables it can't see ----
{
  const sv = makeServer("secret-pass-long"), K = "secret-pass-long"; sv.props.SIGNUP_MODE = "approve";
  sv.api({ key: K, action: "bulk", table: "clients", records: [{ id: "c1", name: "A" }] });
  sv.api({ key: K, action: "bulk", table: "hts_sales", records: [{ id: "s1", name: "B" }] });
  assert.equal(sv.api({ action: "teamLogin", password: K }).load, undefined, "older pages get the same answer as before");
  const t = sv.api({ action: "teamLogin", password: K, load: true });
  const plain = sv.api({ key: t.token, action: "load" });
  assert.deepEqual(t.load, plain, "same data as a separate load");
  assert.equal(sv.lock.held, false);
  assert.equal(sv.api({ action: "teamLogin", password: "wrong", load: true }).load, undefined);
  sv.api({ action: "signUp", name: "Sales One", username: "sales.one", password: "longenough", dept: "sales" });
  assert.equal(sv.api({ key: K, action: "approveSignup", id: sv.api({ key: K, action: "load" }).signups[0].id, dept: "sales" }).ok, true);
  const p = sv.api({ action: "login", user: "sales.one", password: "longenough", load: true });
  assert.deepEqual([p.load.me.dept, p.load.data.clients.length, p.load.data.hts_sales.length, p.load.logins, p.load.signups], ["sales", 0, 1, null, null]);
  console.log("login-with-data tests passed");
}

// saved keys: only an admin login gets them, and they are not part of what a login loads
admin({ action: "setSourceKeys", keys: { ghlToken: " ghl-1 ", metaToken: "meta-1" } });
assert.deepEqual(admin({ action: "getSavedKeys" }).keys, { ghlToken: "ghl-1", metaToken: "meta-1", passcode: KEY });
admin({ action: "setSourceKeys", keys: { ghlToken: "", metaToken: "meta-2" } });
assert.deepEqual(admin({ action: "getSavedKeys" }).keys, { ghlToken: "ghl-1", metaToken: "meta-2", passcode: KEY });
r = api({ action: "login", user: "asha", password: "longenough" });
assert.equal(api({ key: r.token, action: "getSavedKeys" }).error, "Not allowed for your login");
assert.equal(api({ action: "getSavedKeys" }).ok, false);
assert.ok(!/ghl-1|meta-2/.test(JSON.stringify([get(KEY), get(r.token)])));
console.log("saved key tests passed");

// ---- team code: in at once, never as an admin, and never into someone else's login ----
{
  const K = "secret-pass-long", sv = makeServer(K), adm = (b) => sv.api({ key: K, ...b });
  const up = (name, username, dept, code, more) => sv.api({ action: "signUp", name, username, password: "longenough", dept, code, ...more });
  const cfg = () => JSON.parse(sv.call("doGet", { parameter: { action: "loginConfig" } }).t);
  assert.equal(cfg().signupMode, "open"); assert.equal(adm({ action: "signupSettings", mode: "approve" }).mode, "approve");
  assert.equal(up("Early Bird", "early", "sales").pending, true);
  assert.equal(adm({ action: "signupSettings", mode: "nobody" }).ok, false);
  assert.equal(sv.api({ action: "signupSettings", mode: "open" }).ok, false);
  const code = adm({ action: "signupSettings", mode: "code" }).code;
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/); assert.equal(adm({ action: "signupSettings" }).code, code, "the same code until a new one is asked for");
  assert.equal(cfg().signupMode, "code"); assert.ok(!JSON.stringify([cfg(), adm({ action: "load" })]).includes(code));

  assert.match(up("Asha Rao", "asha", "tech").error, /Type the team code/);
  assert.match(up("Asha Rao", "asha", "tech", "AAAA-AAAA").error, /isn't right/);
  assert.match(up("Asha Rao", "asha", "admin", code).error, /department/, "admin can't be asked for");
  assert.match(up("Asha Rao", "asha", "other", code).error, /department/);
  assert.ok(!sv.rows("users").some((u) => u.name === "Asha Rao"));
  let j = up("Asha Rao", "asha", "tech", " " + code.toLowerCase().replace("-", " "), { load: true });
  assert.deepEqual([j.ok, j.me.dept, j.load.me.dept, j.load.logins], [true, "tech", "tech", null]);
  assert.equal(sv.api({ key: j.token, action: "signupSettings" }).ok, false, "only admins see the code");
  assert.equal(sv.api({ action: "login", user: "asha", password: "longenough" }).me.dept, "tech");
  assert.ok(sv.rows("users").some((u) => u.name === "Suraj More"));
  assert.equal(up("Early Bird", "early", "sales", code).ok, true, "someone who was waiting gets in with the code");
  assert.deepEqual(adm({ action: "load" }).signups, []);

  // names already on the team list
  assert.match(up("Suraj More", "suraj.m", "tech", code).error, /is an admin/);
  assert.match(up("Riddhi Shah", "riddhi.s", "tech", code).error, /is an admin/);
  j = up("Ritesh Kumar", "ritesh.k", "sales", code);
  assert.deepEqual([j.me.name, j.me.dept], ["Ritesh", "marketing"], "keeps the place on the team list");
  j = up("Ritesh Verma", "ritesh.v", "sales", code);
  assert.deepEqual([j.me.name, j.me.dept], ["Ritesh Verma", "sales"], "same first name, but that login is taken: a new person");
  assert.match(up("Asha Rao", "asha.two", "sales", code).error, /already on the team list/);

  // Google
  const St = JSON.parse(sv.rows("settings")[0].json); St.googleClientId = "1-a.apps.googleusercontent.com";
  adm({ action: "upsert", table: "settings", record: { id: "main", json: JSON.stringify(St) } });
  sv.setReply(() => ({ aud: St.googleClientId, email: "neha@gmail.com", email_verified: "true", exp: Date.now() / 1000 + 600, name: "Neha Jain" }));
  const goo = (dept, c) => sv.api({ action: "googleLogin", credential: "t", dept, code: c });
  assert.equal(goo().needDept, true);
  assert.match(goo("accounts", "nope").error, /isn't right/);
  assert.equal(goo("accounts", code).me.dept, "accounts");
  assert.equal(goo().me.name, "Neha Jain", "next time straight in, without the code");

  // a new code ends the old one; too many wrong codes close sign-up, also for the right code
  const next = adm({ action: "signupSettings", fresh: true }).code; assert.notEqual(next, code);
  assert.match(up("Late One", "late", "sales", code).error, /isn't right/);
  for (let i = 0; i < 40; i++) up("Guess", "guess" + i, "sales", "BBBB-BBB" + (i % 9));
  assert.match(up("Late One", "late", "sales", next).error, /Too many/);
  assert.equal(sv.api({ action: "login", user: "asha", password: "longenough" }).ok, true, "logging in still works");
  console.log("team code tests passed");
}

// ---- open (the default): sign up and you're in, still never as an admin ----
{
  const K = "secret-pass-long", sv = makeServer(K), up = (name, username, dept) => sv.api({ action: "signUp", name, username, password: "longenough", dept, load: true });
  sv.props.SIGNUP_MODE = "approve"; assert.equal(up("Waiting One", "waiting", "sales").pending, true); delete sv.props.SIGNUP_MODE;
  assert.equal(sv.api({ action: "login", user: "waiting", password: "wrong-one" }).ok, false);
  assert.equal(sv.api({ action: "login", user: "waiting", password: "longenough" }).me.dept, "sales", "someone who was waiting gets in at the next login");
  let j = up("Asha Rao", "asha", "tech"); assert.deepEqual([j.me.dept, j.load.me.dept, j.load.logins], ["tech", "tech", null]);
  assert.equal(sv.api({ action: "login", user: "asha", password: "longenough" }).ok, true, "saved for the next time");
  assert.match(up("Asha Rao", "asha", "tech").error, /taken/);
  assert.match(up("X Admin", "x.admin", "admin").error, /department/); assert.match(up("Suraj More", "suraj.m", "sales").error, /is an admin/);
  assert.equal(sv.api({ key: j.token, action: "signupSettings", mode: "open" }).ok, false);
  // set to No access: out, and the same login doesn't come back
  const St = JSON.parse(sv.rows("settings")[0].json); St.access[j.me.id] = "none"; sv.call("upsertMany", "settings", [{ id: "main", json: JSON.stringify(St) }]);
  assert.equal(sv.api({ key: j.token, action: "load" }).ok, false); assert.equal(sv.api({ action: "login", user: "asha", password: "longenough" }).ok, false);
  // a flood stops before it can break anyone's login
  let n = 0; for (let i = 0; i < 200; i++) { if (i % 25 === 0) delete sv.cache.signup_n; if (up("Flood Person" + i, "flood-with-a-long-user-name" + i, "sales").ok) n++; }
  assert.ok(n <= 45 && Buffer.byteLength(sv.props.USER_LOGINS) < 9000, n + " " + Buffer.byteLength(sv.props.USER_LOGINS)); assert.ok(Buffer.byteLength(sv.props.SESSIONS) < 9000);
  assert.equal(sv.api({ action: "login", user: "waiting", password: "longenough" }).ok, true);
  console.log("open sign-up tests passed");
}
