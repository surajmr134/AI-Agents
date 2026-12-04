import express, { type Request, type Response, type NextFunction } from "express";
import { join } from "node:path";
import { ROOT, DATA_DIR } from "./paths.js";
import { loadQuestionnaire, csvToResponses, type Answer } from "./intake.js";
import { listProjects, getProject, saveProject, createProject, deleteProject, emptyStep } from "./store.js";
import { STEPS, stepById, listFrameworks, readFramework, defaultFramework, saveFramework, resetFramework, stepSearches, type StepId } from "./pipeline.js";
import { startJob, stopJob, getJob, missingPrereqs, recoverInterrupted, type JobEvent } from "./jobs.js";
import { projectToMarkdown, markdownToDocx } from "./export.js";
import { testKey, friendlyError } from "./llm.js";
import { getSettings, updateSettings, publicSettings, regenerateFormToken, apiKey, type AppSettings } from "./settings.js";
import {
  listUsers, createUser, updateUser, deleteUser, checkLogin, bootstrapAdmin, publicUser,
  setSession, clearSession, currentUser, requireUser, requireAdmin, rateLimit, type Role,
} from "./auth.js";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "10mb" }));
app.use((_req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY" });
  next();
});
bootstrapAdmin();

const fail = (res: Response, code: number, msg: string) => { res.status(code).json({ error: msg }); };
const param = (req: Request, k: string) => String(req.params[k]);
const ip = (req: Request) => req.ip ?? "unknown";
const wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response) => {
  try { const r = fn(req, res); if (r instanceof Promise) r.catch((e) => fail(res, 400, friendlyError(e))); }
  catch (e) { fail(res, 400, (e as Error).message); }
};

app.get("/healthz", (_req, res) => { res.send("ok"); });

// ---- Static files ----
app.use(express.static(join(ROOT, "public"), { index: false }));
app.get("/vendor/marked.js", (_req, res) => {
  res.type("application/javascript").sendFile(join(ROOT, "node_modules", "marked", "lib", "marked.umd.js"));
});

// ---- Sign-in ----
app.get("/api/session", (req, res) => {
  const u = currentUser(req);
  res.json({ user: u ? publicUser(u) : null, needsSetup: listUsers().length === 0 });
});
app.post("/api/setup", wrap((req, res) => {
  if (listUsers().length) return fail(res, 403, "The app is already set up. Sign in instead.");
  const { name, email, password } = req.body ?? {};
  const u = createUser(String(name ?? ""), String(email ?? ""), String(password ?? ""), "admin");
  setSession(res, u, req.secure);
  res.json({ user: publicUser(u) });
}));
app.post("/api/login", wrap((req, res) => {
  if (!rateLimit(`login:${ip(req)}`, 10, 10 * 60e3)) return fail(res, 429, "Too many attempts. Wait 10 minutes and try again.");
  const u = checkLogin(String(req.body?.email ?? ""), String(req.body?.password ?? ""));
  if (!u) return fail(res, 401, "Wrong email or password.");
  setSession(res, u, req.secure);
  res.json({ user: publicUser(u) });
}));
app.post("/api/logout", (_req, res) => { clearSession(res); res.json({ ok: true }); });

// ---- Client form link (public, no sign-in) ----
const formOpen = (token: string) => { const s = getSettings(); return s.formEnabled && token === s.formToken; };
app.get("/f/:token", (req, res) => {
  if (!formOpen(param(req, "token"))) return res.status(404).sendFile(join(ROOT, "public", "form-closed.html"));
  res.sendFile(join(ROOT, "public", "form.html"));
});
app.get("/api/public/:token/questionnaire", (req, res) => {
  if (!formOpen(param(req, "token"))) return fail(res, 404, "This form link is not active.");
  res.json(loadQuestionnaire());
});
app.post("/api/public/:token/submit", wrap((req, res) => {
  if (!formOpen(param(req, "token"))) return fail(res, 404, "This form link is not active.");
  if (!rateLimit(`form:${ip(req)}`, 5, 60 * 60e3)) return fail(res, 429, "Too many submissions from this connection. Try again later.");
  const answers = cleanAnswers(req.body?.answers);
  const name = String(req.body?.name ?? "").trim() || answers.find((a) => /full name/i.test(a.question))?.answer || "";
  if (!name) return fail(res, 400, "Please enter your full name.");
  if (answers.length < 3) return fail(res, 400, "Please answer the questions before submitting.");
  createProject(name.slice(0, 120), answers, "", { createdBy: "Client form", source: "form", unread: true });
  res.json({ ok: true });
}));

// Everything below needs a signed-in team member.
app.use("/api", requireUser);

// ---- Team ----
app.get("/api/users", (_req, res) => { res.json(listUsers().map(publicUser)); });
app.post("/api/users", requireAdmin, wrap((req, res) => {
  const { name, email, password, role } = req.body ?? {};
  res.json(publicUser(createUser(String(name ?? ""), String(email ?? ""), String(password ?? ""), role === "admin" ? "admin" : "member")));
}));
app.patch("/api/users/:id", requireAdmin, wrap((req, res) => {
  const { name, role, password } = req.body ?? {};
  res.json(publicUser(updateUser(param(req, "id"), { name, role: role as Role | undefined, password })));
}));
app.delete("/api/users/:id", requireAdmin, wrap((req, res) => {
  if (param(req, "id") === req.user!.id) return fail(res, 400, "You can't remove yourself.");
  deleteUser(param(req, "id")); res.json({ ok: true });
}));
app.post("/api/me/password", wrap((req, res) => {
  const { current, password } = req.body ?? {};
  if (!checkLogin(req.user!.email, String(current ?? ""))) return fail(res, 400, "Your current password is wrong.");
  const u = updateUser(req.user!.id, { password: String(password ?? "") });
  setSession(res, u, req.secure);
  res.json({ ok: true });
}));

// ---- Settings ----
app.get("/api/settings", (req, res) => { res.json(publicSettings(req.user!.role === "admin")); });
app.patch("/api/settings", requireAdmin, wrap((req, res) => {
  const { model, effort, research, apiKey: key, formEnabled } = req.body ?? {};
  const patch: Partial<AppSettings> = {};
  if (typeof model === "string") patch.model = model;
  if (typeof effort === "string") patch.effort = effort as AppSettings["effort"];
  if (typeof research === "string") patch.research = research as AppSettings["research"];
  if (typeof formEnabled === "boolean") patch.formEnabled = formEnabled;
  if (typeof key === "string") patch.apiKey = key.trim() || undefined;
  updateSettings(patch);
  res.json(publicSettings(true));
}));
app.post("/api/settings/test-key", requireAdmin, async (req, res) => {
  const key = String(req.body?.apiKey ?? "").trim() || apiKey();
  if (!key) return fail(res, 400, "Paste a key first.");
  if (process.env.MOCK_LLM === "1" && !req.body?.apiKey) return res.json({ ok: true });
  try { await testKey(key, getSettings().model); res.json({ ok: true }); }
  catch (e) { fail(res, 400, friendlyError(e)); }
});
app.post("/api/settings/form-link", requireAdmin, (_req, res) => { regenerateFormToken(); res.json(publicSettings(true)); });

// ---- Foundation Builder ----
app.get("/api/meta", (_req, res) => {
  res.json({ steps: STEPS.map((s) => ({ id: s.id, title: s.title, desc: s.desc, searches: stepSearches(s) })) });
});
app.get("/api/questionnaire", (_req, res) => { res.json(loadQuestionnaire()); });
app.post("/api/import-csv", wrap((req, res) => { res.json(csvToResponses(String(req.body?.csv ?? ""))); }));

app.get("/api/projects", (_req, res) => { res.json(listProjects()); });
app.post("/api/projects", wrap((req, res) => {
  const { name, answers, extraNotes } = req.body ?? {};
  if (!String(name ?? "").trim()) return fail(res, 400, "Client name is required.");
  res.json(createProject(String(name).trim(), cleanAnswers(answers), String(extraNotes ?? ""), { createdBy: req.user!.name, source: "team" }));
}));
app.get("/api/projects/:id", wrap((req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Client not found.");
  recoverInterrupted(p);
  if (p.unread) { p.unread = false; saveProject(p); }
  const job = getJob(p.id);
  res.json({ ...p, running: job ? { step: job.step, queue: job.queue } : null });
}));
app.patch("/api/projects/:id", wrap((req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Client not found.");
  const { name, answers, extraNotes } = req.body ?? {};
  if (typeof name === "string" && name.trim()) p.name = name.trim();
  if (Array.isArray(answers)) p.answers = cleanAnswers(answers);
  if (typeof extraNotes === "string") p.extraNotes = extraNotes;
  res.json(saveProject(p));
}));
app.delete("/api/projects/:id", wrap((req, res) => {
  if (getJob(param(req, "id"))) return fail(res, 409, "Stop the running part first.");
  deleteProject(param(req, "id")); res.json({ ok: true });
}));

/** Manual edits: output text, decisions, approval, or restoring an older version. */
app.patch("/api/projects/:id/steps/:step", wrap((req, res) => {
  const p = getProject(param(req, "id"));
  const step = stepById(param(req, "step"));
  if (!p || !step) return fail(res, 404, "Not found");
  const st = (p.steps[step.id] ??= emptyStep());
  const { output, notes, approved, restore } = req.body ?? {};
  const now = new Date().toISOString();
  if (typeof restore === "number" && st.history[restore]) {
    const old = st.history[restore];
    st.history.push({ output: st.output, at: st.updatedAt ?? now, feedback: "(replaced by a restore)" });
    st.output = old.output;
    st.by = req.user!.name;
  }
  if (typeof output === "string" && output !== st.output) {
    if (st.output) st.history.push({ output: st.output, at: st.updatedAt ?? now, feedback: "(before a manual edit)" });
    st.output = output;
    st.by = req.user!.name;
    if (output.trim()) st.status = "done";
  }
  st.history = st.history.slice(-10);
  if (typeof notes === "string") st.notes = notes;
  if (typeof approved === "boolean") st.approved = approved;
  st.updatedAt = now;
  saveProject(p);
  res.json(st);
}));

app.post("/api/projects/:id/run", wrap((req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Client not found.");
  if (!apiKey() && process.env.MOCK_LLM !== "1") return fail(res, 400, "No Claude API key yet. An admin can add it in Settings.");
  const { step, feedback, all } = req.body ?? {};
  const def = stepById(String(step));
  if (!def) return fail(res, 400, "Unknown part.");
  const missing = missingPrereqs(p, def.id);
  if (missing.length) return fail(res, 400, `Build the earlier parts first: ${missing.join(", ")}.`);
  const idx = STEPS.indexOf(def);
  const queue: StepId[] = all ? STEPS.slice(idx).filter((s, i) => i === 0 || !p.steps[s.id]?.output?.trim()).map((s) => s.id) : [def.id];
  try { startJob(p.id, queue, typeof feedback === "string" ? feedback : undefined, req.user!.name); res.json({ ok: true, queue }); }
  catch (e) { fail(res, 409, (e as Error).message); }
}));
app.post("/api/projects/:id/stop", (req, res) => { stopJob(param(req, "id")); res.json({ ok: true }); });

/** Server-Sent Events: replays the running part's progress, then streams live. */
app.get("/api/projects/:id/events", (req, res) => {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  const send = (e: JobEvent) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`);
  const job = getJob(param(req, "id"));
  if (!job) { send({ type: "status", data: "idle" }); return res.end(); }
  send({ type: "step", data: job.step });
  send({ type: "status", data: job.status });
  if (job.thinking) send({ type: "thinking", data: job.thinking });
  if (job.text) send({ type: "text", data: job.text });
  const listener = (e: JobEvent) => { send(e); if (e.type === "status" && e.data === "idle") res.end(); };
  job.emitter.on("event", listener);
  const ping = setInterval(() => res.write(": ping\n\n"), 20000);
  req.on("close", () => { clearInterval(ping); job.emitter.off("event", listener); });
});

const safeName = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "foundation";
app.get("/api/projects/:id/export.:fmt", wrap(async (req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Client not found.");
  const only = typeof req.query.steps === "string" ? req.query.steps.split(",") : undefined;
  const md = projectToMarkdown(p, only);
  const base = `${safeName(p.name)}-foundation${only?.length === 1 ? "-" + only[0] : ""}`;
  if (param(req, "fmt") === "md") {
    res.set("Content-Disposition", `attachment; filename="${base}.md"`).type("text/markdown").send(md);
  } else if (param(req, "fmt") === "docx") {
    const buf = await markdownToDocx(md);
    res.set("Content-Disposition", `attachment; filename="${base}.docx"`)
      .type("application/vnd.openxmlformats-officedocument.wordprocessingml.document").send(buf);
  } else fail(res, 400, "Use .md or .docx");
}));

// ---- Frameworks (defaults ship with the app; edits are saved on the server) ----
app.get("/api/frameworks", (_req, res) => { res.json(listFrameworks()); });
app.get("/api/frameworks/:name", wrap((req, res) => {
  res.json({ text: readFramework(param(req, "name")), original: defaultFramework(param(req, "name")) });
}));
app.put("/api/frameworks/:name", requireAdmin, wrap((req, res) => {
  saveFramework(param(req, "name"), String(req.body?.text ?? "")); res.json({ ok: true });
}));
app.delete("/api/frameworks/:name", requireAdmin, wrap((req, res) => { resetFramework(param(req, "name")); res.json({ ok: true }); }));

app.use("/api", (_req, res) => fail(res, 404, "Not found"));

// ---- The app itself (single page) ----
app.get(/^\/(?!api\/).*/, (_req, res) => { res.sendFile(join(ROOT, "public", "index.html")); });

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  fail(res, 500, "Something went wrong on the server.");
});

function cleanAnswers(raw: unknown): Answer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && typeof a.question === "string" && typeof a.answer === "string" && a.answer.trim())
    .slice(0, 300)
    .map((a) => ({ question: String(a.question).slice(0, 500), answer: String(a.answer).slice(0, 20000), ...(a.section ? { section: String(a.section).slice(0, 200) } : {}) }));
}

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log(`HT Syndicate app running on http://localhost:${PORT} (data: ${DATA_DIR}${process.env.MOCK_LLM === "1" ? ", PRACTICE mode" : ""})`);
  if (!listUsers().length) console.log("No accounts yet: open the app in a browser to create the first admin account.");
});
