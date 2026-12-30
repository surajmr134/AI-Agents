// The onboarding page's answers: any length goes in whole, becomes a client once, and reaches the Foundation Builder.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeServer } from "./test-server.mjs";
const html = readFileSync(new URL("../onboarding/index.html", import.meta.url), "utf8");
const sections = JSON.parse(html.match(/id="questions">(.*?)<\/script>/s)[1]);
const questionnaire = JSON.parse(readFileSync(new URL("../foundation-builder/intake/questionnaire.json", import.meta.url), "utf8"));
const known = new Set(questionnaire.sections.flatMap((s) => s.questions).flatMap((q) => [q.title, ...(q.oldTitles || [])]));
const qs = sections.flatMap((s) => s.questions);
const originals = [...new Set(qs.map((q) => q.of || q.title))];
assert.equal(originals.length, questionnaire.sections.flatMap((s) => s.questions).length, "no question is lost");
assert.ok(originals.every((t) => known.has(t)), "every answer is saved under a question the Foundation Builder knows");
assert.equal(new Set(qs.map((q) => q.id)).size, qs.length);

const K = "secret-pass", sv = makeServer(K), id = "a".repeat(32);
// 15,000 characters in every long answer: about 800,000 in all, with emoji, Hindi, line breaks and a formula-like start.
const long = ("=SUM(1) 😀 मेरी कहानी \"quotes\"\n" + "x😀".repeat(8000)).slice(0, 15001);
const answers = questionnaire.sections.flatMap((s) => s.questions).map((q) => ({ question: q.title, answer: q.type === "paragraph" ? long : /full name/i.test(q.title) ? "Test Client" : q.type === "email" ? "Test@Example.com" : "5" }));
const chars = answers.reduce((n, a) => n + a.answer.length, 0);
const send = (x = {}) => sv.api({ action: "submitOnboarding", id, answers, ...x });
assert.ok(chars > 700000);
assert.deepEqual(send(), { ok: true, characters: chars });
assert.deepEqual(send(), { ok: true, characters: chars }, "a retry is accepted");
assert.equal(sv.rows("web_form").length, 1, "but doesn't make a second response");
assert.ok(sv.rows("web_form_chunks").every((r) => r.data.startsWith("|") && r.data.length <= 45001 && r.data.isWellFormed()));
let got = sv.api({ key: K, action: "formResponses" });
assert.deepEqual([got.count, got.responses[0].answers], [1, answers], "the Foundation Builder gets every character");
// edited after a lost reply: the last version wins
const edited = answers.map((a, i) => (i === 4 ? { ...a, answer: "changed" } : a));
assert.equal(send({ answers: edited }).ok, true);
got = sv.api({ key: K, action: "formResponses" }); assert.deepEqual([got.count, got.responses[0].answers], [1, edited]);

// the tracker's own check adds the client once, even while the Google Form can't be opened
assert.equal(sv.call("syncForm").clients, 1); assert.equal(sv.call("syncForm").clients, 0);
const c = sv.rows("clients"); assert.deepEqual([c.length, c[0].name, c[0].email], [1, "Test Client", "test@example.com"]);

assert.match(send({ id: "x" }).error, /reload/); assert.match(send({ answers: [] }).error, /full name/);
assert.match(send({ answers: [{ question: "Your full name", answer: "A" }, { question: "Email address", answer: "no" }] }).error, /email/);
assert.match(send({ answers: [{ question: "Your full name", answer: "y".repeat(2.1e6) }] }).error, /2 million/);
assert.ok(!sv.api({ action: "formResponses" }).ok, "answers can't be read without a login");
let e; for (let i = 0; i < 45; i++) e = send({ id: "b".repeat(20), answers: [] }).error; assert.match(e, /last hour/);
assert.equal(sv.lock.held, false);
console.log(`onboarding tests passed (${chars} characters in one form)`);
