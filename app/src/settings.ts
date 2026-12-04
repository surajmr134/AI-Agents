import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { DATA_DIR } from "./paths.js";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type Research = "light" | "full" | "off";

export interface AppSettings {
  model: string;
  effort: Effort;
  research: Research;
  /** Key pasted by an admin in Settings. ANTHROPIC_API_KEY (environment) wins if both are set. */
  apiKey?: string;
  /** Secret part of the client form link (/f/<token>). Changing it disables old links. */
  formToken: string;
  formEnabled: boolean;
}

export const MODELS = [
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 (recommended: good and cheaper)" },
  { id: "claude-opus-5-5", label: "Opus 5.5 (deepest, about 2× the cost)" },
  { id: "claude-fable-5-2", label: "Fable 5.2 (most powerful, highest cost)" },
];
export const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

mkdirSync(DATA_DIR, { recursive: true });
const FILE = join(DATA_DIR, "settings.json");
const newToken = () => randomBytes(12).toString("base64url");

const DEFAULTS = (): AppSettings => ({
  model: process.env.CLAUDE_MODEL || "claude-sonnet-5-5",
  effort: (process.env.CLAUDE_EFFORT as Effort) || "medium",
  research: "light",
  formToken: newToken(),
  formEnabled: true,
});

let cache: AppSettings | null = null;

export function getSettings(): AppSettings {
  if (cache) return cache;
  let saved: Partial<AppSettings> = {};
  if (existsSync(FILE)) {
    try { saved = JSON.parse(readFileSync(FILE, "utf8")); } catch { /* corrupt file: fall back to defaults */ }
  }
  cache = { ...DEFAULTS(), ...saved };
  if (!existsSync(FILE)) write(cache);
  return cache;
}

function write(s: AppSettings) {
  const tmp = FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  renameSync(tmp, FILE);
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const s = { ...getSettings(), ...patch };
  if (!MODELS.some((m) => m.id === s.model) && !/^claude-[\w.-]+$/.test(s.model)) throw new Error("Unknown model");
  if (!EFFORTS.includes(s.effort)) throw new Error("Unknown thinking depth");
  if (!["light", "full", "off"].includes(s.research)) throw new Error("Unknown research level");
  write(s);
  cache = s;
  return s;
}

export const regenerateFormToken = () => updateSettings({ formToken: newToken() });

/** The key used for Claude calls: the environment variable first, then the one saved in Settings. */
export const apiKey = () => process.env.ANTHROPIC_API_KEY || getSettings().apiKey || "";

/** Settings as shown in the browser. The API key itself never leaves the server. */
export function publicSettings(isAdmin: boolean) {
  const s = getSettings();
  const key = apiKey();
  return {
    model: s.model,
    effort: s.effort,
    research: s.research,
    models: MODELS,
    apiKey: key ? { connected: true, source: process.env.ANTHROPIC_API_KEY ? "server" : "settings", hint: `…${key.slice(-4)}` } : { connected: false },
    mock: process.env.MOCK_LLM === "1",
    ...(isAdmin ? { formToken: s.formToken, formEnabled: s.formEnabled } : {}),
  };
}
