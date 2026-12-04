import { EventEmitter } from "node:events";
import { getProject, saveProject, emptyStep, type Project } from "./store.js";
import { STEPS, buildPrompt, stepById, stepSearches, type StepId } from "./pipeline.js";
import { runClaude } from "./llm.js";

/**
 * Generation runs in the background, independent of the browser tab.
 * The UI subscribes over Server-Sent Events and gets a replay of the partial output.
 */
export interface JobEvent { type: "status" | "text" | "thinking" | "done" | "error" | "step"; data: string }

interface Job {
  projectId: string;
  step: StepId;
  text: string;
  thinking: string;
  status: string;
  emitter: EventEmitter;
  abort: AbortController;
  queue: StepId[];
}

const jobs = new Map<string, Job>(); // key: projectId

export const getJob = (projectId: string) => jobs.get(projectId);

function updateStep(projectId: string, step: StepId, patch: (p: Project) => void) {
  const p = getProject(projectId);
  if (!p) return;
  p.steps[step] ??= emptyStep();
  patch(p);
  p.steps[step]!.updatedAt = new Date().toISOString();
  saveProject(p);
}

/** Clears "running" flags left behind if the server restarted mid-generation. */
export function recoverInterrupted(p: Project) {
  let changed = false;
  for (const s of Object.values(p.steps)) {
    if (s && s.status === "running" && !jobs.has(p.id)) {
      s.status = s.output ? "done" : "error";
      s.error = "Interrupted (server restarted). Run it again.";
      changed = true;
    }
  }
  if (changed) saveProject(p);
}

export function missingPrereqs(p: Project, step: StepId): string[] {
  const idx = STEPS.findIndex((s) => s.id === step);
  return STEPS.slice(0, idx).filter((s) => !p.steps[s.id]?.output?.trim()).map((s) => s.title);
}

/** Starts one step, or a queue of steps run one after another ("run all remaining"). */
export function startJob(projectId: string, steps: StepId[], feedback?: string, by?: string): Job {
  if (jobs.has(projectId)) throw new Error("A step is already running for this client. Wait for it or stop it.");
  const job: Job = {
    projectId, step: steps[0], text: "", thinking: "", status: "Starting…",
    emitter: new EventEmitter(), abort: new AbortController(), queue: [...steps],
  };
  job.emitter.setMaxListeners(50);
  jobs.set(projectId, job);

  const emit = (e: JobEvent) => job.emitter.emit("event", e);

  (async () => {
    let first = true;
    while (job.queue.length && !job.abort.signal.aborted) {
      const stepId = job.queue.shift()!;
      const def = stepById(stepId)!;
      job.step = stepId; job.text = ""; job.thinking = ""; job.status = "Starting…";
      emit({ type: "step", data: stepId });
      updateStep(projectId, stepId, (p) => { p.steps[stepId]!.status = "running"; p.steps[stepId]!.error = undefined; });

      try {
        const project = getProject(projectId)!;
        const prompt = buildPrompt(project, def, first ? feedback : undefined);
        const result = await runClaude(prompt, stepSearches(def), {
          signal: job.abort.signal,
          onStatus: (m) => { job.status = m; emit({ type: "status", data: m }); },
          onText: (d) => { job.text += d; emit({ type: "text", data: d }); },
          onThinking: (d) => { job.thinking += d; emit({ type: "thinking", data: d }); },
        });
        updateStep(projectId, stepId, (p) => {
          const st = p.steps[stepId]!;
          if (st.output) st.history.push({ output: st.output, at: st.updatedAt ?? new Date().toISOString() });
          st.output = result.text;
          st.reasoning = result.reasoning;
          st.sources = result.sources;
          st.usage = result.usage;
          st.model = result.model;
          st.by = by;
          st.status = "done";
          st.approved = false;
          st.history = st.history.slice(-10);
          // Record the feedback against the version it was given on.
          if (first && feedback && st.history.length) st.history[st.history.length - 1].feedback = feedback;
        });
        emit({ type: "done", data: stepId });
      } catch (err) {
        const msg = job.abort.signal.aborted ? "Stopped." : err instanceof Error ? err.message : String(err);
        updateStep(projectId, stepId, (p) => {
          const st = p.steps[stepId]!;
          st.status = st.output ? "done" : "error";
          st.error = msg;
        });
        emit({ type: "error", data: msg });
        break;
      }
      first = false;
    }
    jobs.delete(projectId);
    emit({ type: "status", data: "idle" });
  })();

  return job;
}

export function stopJob(projectId: string) {
  const job = jobs.get(projectId);
  if (job) { job.queue = []; job.abort.abort(); }
}
