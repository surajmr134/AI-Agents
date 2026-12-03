import { mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DATA_DIR } from "./paths.js";
import type { Answer } from "./intake.js";
import type { StepId } from "./pipeline.js";

export interface StepVersion { output: string; at: string; feedback?: string; model?: string }
export interface StepState {
  status: "idle" | "running" | "done" | "error";
  output: string;
  /** The owner's decisions / corrections for this step. Passed to every later step. */
  notes: string;
  approved: boolean;
  reasoning?: string;
  sources?: { title: string; url: string }[];
  error?: string;
  usage?: { input: number; output: number; searches: number };
  history: StepVersion[];
  updatedAt?: string;
}
export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  answers: Answer[];
  extraNotes: string;
  steps: Partial<Record<StepId, StepState>>;
}

const dir = join(DATA_DIR, "projects");
mkdirSync(dir, { recursive: true });
const file = (id: string) => {
  if (!/^[a-zA-Z0-9-]+$/.test(id)) throw new Error("Bad project id");
  return join(dir, `${id}.json`);
};

export function listProjects(): Pick<Project, "id" | "name" | "createdAt" | "updatedAt">[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const p = JSON.parse(readFileSync(join(dir, f), "utf8")) as Project;
      return { id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getProject(id: string): Project | null {
  const f = file(id);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Project) : null;
}

export function saveProject(p: Project): Project {
  p.updatedAt = new Date().toISOString();
  const tmp = file(p.id) + ".tmp";
  writeFileSync(tmp, JSON.stringify(p, null, 2));
  renameSync(tmp, file(p.id));
  return p;
}

export function createProject(name: string, answers: Answer[], extraNotes = ""): Project {
  const now = new Date().toISOString();
  return saveProject({ id: randomUUID(), name, createdAt: now, updatedAt: now, answers, extraNotes, steps: {} });
}

export function emptyStep(): StepState {
  return { status: "idle", output: "", notes: "", approved: false, history: [] };
}
