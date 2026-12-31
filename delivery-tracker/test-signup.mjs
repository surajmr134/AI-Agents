// Runs the built Apps Script against the stand-in: sign-ups from the login page wait for an admin, by password and by Google.
import assert from "node:assert/strict";
import { makeServer } from "./test-server.mjs";

const { api, get, rows, props, setReply } = makeServer();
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
assert.deepEqual([mine.me.dept, mine.me.full, mine.signups, Array.isArray(mine.logins)], ["tech", true, [], true], "Tech sees everything");
// every other department: only its own data, and no admin actions
signUp("Mona Das", "mona"); admin({ action: "approveSignup", id: get(KEY).signups[0].id, dept: "sales" });
const mona = api({ action: "login", user: "mona", password: "longenough" }), hers = get(mona.token);
assert.deepEqual([hers.me.dept, hers.me.full, hers.signups, hers.logins], ["sales", false, null, null]);
assert.equal(api({ key: mona.token, action: "approveSignup", id: "x", dept: "admin" }).error, "Not allowed");
assert.equal(api({ key: mona.token, action: "bulk", table: "settings", records: [{ id: "main", json: "{}" }] }).ok, false, "no way to give herself Tech");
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
  const sv = makeServer("secret-pass-long"), K = "secret-pass-long";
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
assert.equal(api({ key: api({ action: "login", user: "asha", password: "longenough" }).token, action: "getSavedKeys" }).keys.ghlToken, "ghl-1", "Tech manages the keys too");
r = api({ action: "login", user: "mona", password: "longenough" });
assert.equal(api({ key: r.token, action: "getSavedKeys" }).error, "Not allowed for your login");
assert.equal(api({ action: "getSavedKeys" }).ok, false);
assert.ok(!/ghl-1|meta-2/.test(JSON.stringify([get(KEY), get(r.token)])));
console.log("saved key tests passed");

// ---- the special word: an emailed code (or Google) and the word, then in at once, never as an admin ----
{
  const K = "secret-pass-long", WORD = "Test Word-1", sv = makeServer(K), adm = (b) => sv.api({ key: K, ...b });
  const up = (name, email, dept = "sales", word = WORD) => sv.api({ action: "signUp", name, email, password: "longenough", dept, word });
  const code = () => sv.mails.at(-1).body.match(/code is (\d{6})/)[1], finish = (j, c = code()) => sv.api({ action: "verifySignup", verify: j.verify, code: c, load: true });
  const calm = () => Object.keys(sv.cache).filter((k) => /^vmail_/.test(k)).forEach((k) => delete sv.cache[k]);
  const cfg = () => JSON.parse(sv.call("doGet", { parameter: { action: "loginConfig" } }).t);
  assert.equal(cfg().signupMode, "approve");
  assert.equal(sv.api({ action: "signUp", name: "Early Bird", username: "early", password: "longenough", dept: "sales" }).pending, true, "no word yet: an admin approves");
  assert.equal(sv.api({ action: "teamWord", word: "strangers" }).ok, false); assert.match(adm({ action: "teamWord", word: "abc" }).error, /5 to 40/);
  assert.equal(adm({ action: "teamWord", word: WORD }).word, WORD); assert.equal(adm({ action: "teamWord" }).word, WORD);
  assert.equal(cfg().signupMode, "word"); assert.ok(!JSON.stringify([cfg(), adm({ action: "load" })]).includes(WORD), "the word is only in its own answer");
  assert.match(sv.api({ action: "login", user: "early", password: "longenough" }).error, /special word/);

  // nothing is sent or saved without the right word
  assert.match(up("Asha Rao", "asha@example.com", "marketing", "").error, /special word/); assert.match(up("Asha Rao", "asha@example.com", "marketing", "wrong").error, /isn't right/);
  assert.match(up("Asha Rao", "not-an-email").error, /email/); assert.match(up("Asha Rao", "asha@example.com", "admin").error, /department/);
  assert.match(sv.api({ action: "signUp", name: "Old Page", username: "old", password: "longenough", dept: "sales" }).error, /Refresh/);
  assert.equal(sv.mails.length, 0);

  // right word, then the code from the email
  let j = up("Asha Rao", "Asha@Example.com", "marketing", "  test word1 "); assert.ok(j.ok && j.verify && !j.token);
  assert.equal(sv.mails[0].to, "asha@example.com"); assert.ok(!/test.?word/i.test(JSON.stringify(sv.mails)), "the email never has the word"); assert.ok(!JSON.stringify(j).includes(code()));
  assert.ok(!sv.rows("users").some((u) => u.name === "Asha Rao"), "not on the team before the code");
  assert.equal(sv.api({ action: "login", user: "asha@example.com", password: "longenough" }).ok, false);
  assert.match(finish(j, code() === "111111" ? "222222" : "111111").error, /isn't right/);
  const first = code(), r2 = finish(j, first); assert.deepEqual([r2.me.dept, r2.load.me.dept, r2.load.logins], ["marketing", "marketing", null]);
  assert.equal(finish(j, first).ok, false, "a code works once");
  assert.equal(sv.api({ action: "login", user: "asha@example.com", password: "longenough" }).me.name, "Asha Rao", "saved for the next time");
  assert.equal(sv.api({ key: r2.token, action: "teamWord" }).ok, false, "only admins see the word");
  assert.match(up("Asha Rao", "asha@example.com").error, /already have a login/);
  j = up("Guess Er", "guess@example.com"); const real = code(); for (let i = 0; i < 5; i++) finish(j, real === "000000" ? "000001" : "000000"); assert.equal(finish(j, real).ok, false, "5 wrong codes end it");

  // Tech sees everything, so the team's word is not enough for it
  calm(); const TECH = "Other Word-2", mails = sv.mails.length;
  assert.match(up("Tina Tech", "tina@example.com", "tech").error, /Nobody can sign up as Tech yet/);
  assert.match(adm({ action: "teamWord", tech: "test-word 1" }).error, /different word/); assert.deepEqual([adm({ action: "teamWord", tech: TECH }).tech, adm({ action: "teamWord" }).word], [TECH, WORD]);
  assert.ok(!JSON.stringify([cfg(), adm({ action: "load" })]).includes(TECH));
  assert.match(up("Tina Tech", "tina@example.com", "tech").error, /its own special word/); assert.match(up("Tina Tech", "tina@example.com", "sales", TECH).error, /isn't right/);
  assert.match(up("Joevita Jo", "jo@example.com", "tech").error, /its own special word/); assert.equal(sv.mails.length, mails);
  assert.match(finish(up("Joevita Jo", "jo@example.com", "sales")).error, /is in Tech/, "the team's word can't take over a Tech place on the list");
  j = finish(up("Tina Tech", "tina@example.com", "tech", TECH)); assert.deepEqual([j.me.dept, j.me.full, Array.isArray(j.load.logins)], ["tech", true, true]);
  j = finish(up("Joevita Jo", "jo@example.com", "tech", TECH)); assert.deepEqual([j.me.name, j.me.full], ["Joevita", true]);
  assert.equal(sv.api({ key: r2.token, action: "teamWord" }).ok, false);

  // names and emails already on the team list
  calm();
  assert.match(finish(up("Suraj More", "someone@example.com")).error, /is an admin/);
  j = finish(up("Ritesh Kumar", "ritesh@example.com")); assert.deepEqual([j.me.name, j.me.dept], ["Ritesh", "marketing"], "keeps the place on the team list");
  j = finish(up("Ritesh Verma", "verma@example.com")); assert.deepEqual([j.me.name, j.me.dept], ["Ritesh Verma", "sales"], "same first name, another person");
  const pawan = sv.rows("users").find((u) => u.name === "Pawan"); adm({ action: "upsert", table: "users", record: { ...pawan, email: "p@example.com" } });
  j = finish(up("P. Kumar", "p@example.com", "sales")); assert.deepEqual([j.me.id, j.me.dept], [pawan.id, "accounts"], "the email on the list decides who it is");
  const vv = sv.rows("users").find((u) => u.name === "Ritesh Verma"); adm({ action: "upsert", table: "users", record: { ...vv, active: "false" } });
  calm(); assert.match(finish(up("Ritesh Verma", "verma@example.com")).error, /switched off/);

  // Google: no emailed code
  const St = JSON.parse(sv.rows("settings")[0].json); St.googleClientId = "1-a.apps.googleusercontent.com"; adm({ action: "upsert", table: "settings", record: { id: "main", json: JSON.stringify(St) } });
  sv.setReply(() => ({ aud: St.googleClientId, email: "neha@gmail.com", email_verified: "true", exp: Date.now() / 1000 + 600, name: "Neha Jain" }));
  const goo = (dept, word) => sv.api({ action: "googleLogin", credential: "t", dept, word }), sent = sv.mails.length;
  assert.equal(goo().needDept, true); assert.match(goo("accounts", "nope").error, /isn't right/); assert.match(goo("tech", WORD).error, /its own special word/); assert.match(goo("accounts").error, /special word/);
  assert.equal(goo("accounts", WORD).me.dept, "accounts"); assert.equal(goo().me.name, "Neha Jain", "next time straight in"); assert.equal(sv.mails.length, sent);

  // guessing closes sign-up, also for the right word, until an admin saves the word again; logging in still works
  for (let i = 0; i < 20; i++) up("Guess", "g" + i + "@example.com", "sales", "guess" + i);
  assert.match(up("Late One", "late@example.com").error, /Too many wrong/); assert.equal(sv.mails.length, sent);
  assert.equal(sv.api({ action: "login", user: "asha@example.com", password: "longenough" }).ok, true);
  adm({ action: "teamWord", word: "another one" }); assert.match(up("Late One", "late@example.com").error, /isn't right/); assert.ok(up("Late One", "late@example.com", "sales", "Another One").verify);
  // emails are limited, and accounts stop before the logins no longer fit
  calm(); const before = sv.mails.length; for (let i = 0; i < 40; i++) up("Mail Person", "m" + i + "@example.com", "sales", "another one"); assert.equal(sv.mails.length - before, 25);
  let n = 0; for (let i = 0; i < 60; i++) { calm(); const v = up("Flood P" + i, "flood.person.with.a.long.address" + i + "@example.com", "sales", "another one"); if (v.verify && finish(v).ok) n++; }
  assert.ok(n < 45 && Buffer.byteLength(sv.props.USER_LOGINS) < 9000 && Buffer.byteLength(sv.props.SESSIONS) < 9000);
  adm({ action: "teamWord", word: "" }); assert.equal(cfg().signupMode, "approve");
  console.log("special word tests passed");
}
