import express, { type Request, type Response, type NextFunction } from "express";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { ROOT } from "./paths.js";
import { loadQuestionnaire, csvToResponses, type Answer } from "./intake.js";
import { listProjects, getProject, saveProject, createProject, emptyStep } from "./store.js";
import { STEPS, stepById, type StepId } from "./pipeline.js";
import { startJob, stopJob, getJob, missingPrereqs, recoverInterrupted, type JobEvent } from "./jobs.js";
import { projectToMarkdown, markdownToDocx } from "./export.js";
import { MODEL } from "./llm.js";

const app = express();
app.use(express.json({ limit: "10mb" }));

// ---- Password protection (set APP_PASSWORD in production) ----
const PASSWORD = process.env.APP_PASSWORD;
if (!PASSWORD) console.warn("⚠️  APP_PASSWORD is not set: the app is open to anyone who can reach it. Set it before deploying.");
app.use((req: Request, res: Response, next: NextFunction) => {
  if (!PASSWORD || req.path === "/healthz") return next();
  const [scheme, encoded] = (req.headers.authorization ?? "").split(" ");
  const pass = scheme === "Basic" && encoded ? Buffer.from(encoded, "base64").toString().split(":").slice(1).join(":") : "";
  const a = Buffer.from(pass), b = Buffer.from(PASSWORD);
  if (a.length === b.length && timingSafeEqual(a, b)) return next();
  res.set("WWW-Authenticate", 'Basic realm="Foundation Builder"').status(401).send("Password required");
});

app.get("/healthz", (_req, res) => { res.send("ok"); });
app.use(express.static(join(ROOT, "public")));
app.get("/vendor/marked.js", (_req, res) => {
  res.type("application/javascript").sendFile(join(ROOT, "node_modules", "marked", "lib", "marked.esm.js"));
});

const fail = (res: Response, code: number, msg: string) => { res.status(code).json({ error: msg }); };
const param = (req: Request, k: string) => String(req.params[k]);

// ---- Meta ----
app.get("/api/meta", (_req, res) => {
  res.json({ model: MODEL, mock: process.env.MOCK_LLM === "1", steps: STEPS.map(({ id, title, maxSearches }) => ({ id, title, research: maxSearches > 0 })) });
});
app.get("/api/questionnaire", (_req, res) => { res.json(loadQuestionnaire()); });

// ---- Intake import ----
app.post("/api/import-csv", (req, res) => {
  try { res.json(csvToResponses(String(req.body?.csv ?? ""))); }
  catch (e) { fail(res, 400, (e as Error).message); }
});

// ---- Projects ----
app.get("/api/projects", (_req, res) => { res.json(listProjects()); });

app.post("/api/projects", (req, res) => {
  const { name, answers, extraNotes } = req.body ?? {};
  if (!name?.trim()) return fail(res, 400, "Client name is required.");
  res.json(createProject(name.trim(), cleanAnswers(answers), String(extraNotes ?? "")));
});

app.get("/api/projects/:id", (req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Not found");
  recoverInterrupted(p);
  const job = getJob(p.id);
  res.json({ ...p, running: job ? { step: job.step, queue: job.queue } : null });
});

app.patch("/api/projects/:id", (req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Not found");
  const { name, answers, extraNotes } = req.body ?? {};
  if (typeof name === "string" && name.trim()) p.name = name.trim();
  if (Array.isArray(answers)) p.answers = cleanAnswers(answers);
  if (typeof extraNotes === "string") p.extraNotes = extraNotes;
  res.json(saveProject(p));
});

/** Manual edits: output text, owner decisions/notes, approval, or restoring an older version. */
app.patch("/api/projects/:id/steps/:step", (req, res) => {
  const p = getProject(param(req, "id"));
  const step = stepById(param(req, "step"));
  if (!p || !step) return fail(res, 404, "Not found");
  const st = (p.steps[step.id] ??= emptyStep());
  const { output, notes, approved, restore } = req.body ?? {};
  if (typeof restore === "number" && st.history[restore]) {
    const old = st.history[restore];
    st.history.push({ output: st.output, at: st.updatedAt ?? new Date().toISOString() });
    st.output = old.output;
  }
  if (typeof output === "string" && output !== st.output) {
    if (st.output) st.history.push({ output: st.output, at: st.updatedAt ?? new Date().toISOString(), feedback: "(manual edit)" });
    st.output = output;
    if (st.status === "idle" && output.trim()) st.status = "done";
  }
  st.history = st.history.slice(-10);
  if (typeof notes === "string") st.notes = notes;
  if (typeof approved === "boolean") st.approved = approved;
  st.updatedAt = new Date().toISOString();
  saveProject(p);
  res.json(st);
});

// ---- Generation ----
app.post("/api/projects/:id/run", (req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Not found");
  const { step, feedback, all } = req.body ?? {};
  const def = stepById(String(step));
  if (!def) return fail(res, 400, "Unknown step");
  const idx = STEPS.indexOf(def);
  const missing = missingPrereqs(p, def.id);
  if (missing.length) return fail(res, 400, `Generate the earlier steps first: ${missing.join(", ")}.`);
  const queue: StepId[] = all ? STEPS.slice(idx).filter((s, i) => i === 0 || !p.steps[s.id]?.output?.trim()).map((s) => s.id) : [def.id];
  try { startJob(p.id, queue, feedback); res.json({ ok: true, queue }); }
  catch (e) { fail(res, 409, (e as Error).message); }
});

app.post("/api/projects/:id/stop", (req, res) => { stopJob(param(req, "id")); res.json({ ok: true }); });

/** Server-Sent Events: replays the running step's partial output, then streams live. */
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

// ---- Export ----
const safeName = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "foundation";

app.get("/api/projects/:id/export.:fmt", async (req, res) => {
  const p = getProject(param(req, "id"));
  if (!p) return fail(res, 404, "Not found");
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
});

// ---- Framework editor (edits the prompt files on disk) ----
const FRAMEWORKS = join(ROOT, "frameworks");
const fwFile = (name: string) => {
  if (!/^[\w-]+\.md$/.test(name)) throw new Error("Bad file name");
  return join(FRAMEWORKS, name);
};
app.get("/api/frameworks", (_req, res) => {
  res.json(readdirSync(FRAMEWORKS).filter((f) => f.endsWith(".md")).sort());
});
app.get("/api/frameworks/:name", (req, res) => {
  try { res.type("text/plain").send(readFileSync(fwFile(param(req, "name")), "utf8")); }
  catch { fail(res, 404, "Not found"); }
});
app.put("/api/frameworks/:name", express.text({ limit: "2mb" }), (req, res) => {
  if (process.env.ALLOW_FRAMEWORK_EDITS === "0") return fail(res, 403, "Framework editing is disabled on this server.");
  try { writeFileSync(fwFile(param(req, "name")), String(req.body)); res.json({ ok: true }); }
  catch (e) { fail(res, 400, (e as Error).message); }
});

function cleanAnswers(raw: unknown): Answer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && typeof a.question === "string" && typeof a.answer === "string" && a.answer.trim())
    .map((a) => ({ question: a.question, answer: a.answer, ...(a.section ? { section: String(a.section) } : {}) }));
}

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => console.log(`Foundation Builder running on http://localhost:${PORT} (model: ${MODEL}${process.env.MOCK_LLM === "1" ? ", MOCK mode" : ""})`));
