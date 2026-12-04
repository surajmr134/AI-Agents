import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, DATA_DIR } from "./paths.js";
import { getSettings } from "./settings.js";
import { intakeToMarkdown } from "./intake.js";
import type { Project } from "./store.js";

export type StepId =
  | "diagnosis" | "niche" | "positioning" | "avatar" | "offer"
  | "ads" | "landing" | "vsl1" | "vsl2";

export interface StepDef {
  id: StepId;
  title: string;
  /** One line shown under the title in the app. */
  desc: string;
  /** Framework prompt file in /frameworks. Edit these to change how the tool thinks. */
  file: string;
  /** Whether Claude may use web search in this step, and how many searches at most. */
  maxSearches: number;
  /** What to do in this step, appended after the context. */
  task: string;
}

export const STEPS: StepDef[] = [
  {
    id: "diagnosis", title: "Client diagnosis", desc: "Checks how clear the client really is about niche, positioning and offer, and lists questions for the onboarding call.", file: "01-diagnosis.md", maxSearches: 0,
    task: "Diagnose this client following the framework. Be blunt: the owner needs the truth, not a compliment.",
  },
  {
    id: "niche", title: "Micro-niche", desc: "Finds the best micro-niche: categories, specific problems, 6-point scoring, then one clear pick.", file: "02-micro-niche.md", maxSearches: 20,
    task: "Run the full micro-niche process for this client: categories → subcategories (specific issues) → 6-point scoring with inverse competition → top 3 → one recommendation. Research the market before scoring severity, awareness, competition and paying capacity.",
  },
  {
    id: "positioning", title: "Positioning", desc: "Builds the “me only” positioning with the 7-petal wheel.", file: "03-positioning.md", maxSearches: 15,
    task: "Build the 7-petal 'me only' positioning for the chosen micro-niche. Research competitors and the outcomes/timeframes they promise before writing petal 4. Aim for all six petals combined.",
  },
  {
    id: "avatar", title: "Customer avatar", desc: "Maps the customer’s mind with PQFRR: 10 problems, 11 pm thoughts, questions, failed solutions, roadblocks and results.", file: "04-avatar.md", maxSearches: 25,
    task: "Do deep voice-of-customer research for this avatar first (Reddit, Quora, YouTube comments, reviews, forums; India-specific where possible), then build the PQFRR avatar with 10 distinct angles and 11 pm thoughts.",
  },
  {
    id: "offer", title: "Offer", desc: "Builds the no-brainer offer with the value equation: price, guarantee, bonuses and name.", file: "05-offer.md", maxSearches: 12,
    task: "Research competitor offers and prices in this niche, then build the no-brainer offer with the value equation, worked at a deep level.",
  },
  {
    id: "ads", title: "Ad scripts", desc: "Writes ad scripts, each with a different creative angle, plus extra hooks.", file: "06-ad-scripts.md", maxSearches: 8,
    task: "Write the ad scripts. Every script uses a different creative angle; hooks come from the avatar's 11 pm thoughts and questions; the offer, guarantee and mechanism must match the earlier steps exactly.",
  },
  {
    id: "landing", title: "Landing page", desc: "Writes the call-booking landing page copy.", file: "07-landing-page.md", maxSearches: 0,
    task: "Write the full call-booking landing page copy in the exact output template from the framework.",
  },
  {
    id: "vsl1", title: "VSL 1 script", desc: "Writes the front-end VSL: bold claim, pain, future, benefits, process and call to action.", file: "08-vsl1.md", maxSearches: 0,
    task: "Write the front-end VSL 1 script following the section framework. Make it bold and specific, and keep the promise consistent with the landing page headline.",
  },
  {
    id: "vsl2", title: "VSL 2 script", desc: "Writes the 20–30 minute post-booking VSL with slides and pricing.", file: "09-vsl2.md", maxSearches: 0,
    task: "Write the full 20-30 minute post-booking VSL 2 script with slide directions, including the full offer and the investment.",
  },
];

export const stepById = (id: string) => STEPS.find((s) => s.id === id);

// ---- Frameworks: the defaults ship in /frameworks; edits made in the app are saved in DATA_DIR/frameworks.
const FW_DEFAULT = join(ROOT, "frameworks");
const FW_EDITS = join(DATA_DIR, "frameworks");
mkdirSync(FW_EDITS, { recursive: true });
const fwName = (name: string) => {
  if (!/^[\w-]+\.md$/.test(name) || !existsSync(join(FW_DEFAULT, name))) throw new Error("Unknown framework");
  return name;
};
export const listFrameworks = () => readdirSync(FW_DEFAULT).filter((f) => f.endsWith(".md")).sort()
  .map((f) => ({ name: f, edited: existsSync(join(FW_EDITS, f)), step: STEPS.find((s) => s.file === f)?.title ?? (f === "00-core.md" ? "Core rules (every part)" : f) }));
export const defaultFramework = (name: string) => readFileSync(join(FW_DEFAULT, fwName(name)), "utf8");
export function readFramework(name: string): string {
  const edited = join(FW_EDITS, fwName(name));
  return existsSync(edited) ? readFileSync(edited, "utf8") : defaultFramework(name);
}
export function saveFramework(name: string, text: string) {
  if (text === defaultFramework(name)) return resetFramework(name);
  writeFileSync(join(FW_EDITS, fwName(name)), text);
}
export const resetFramework = (name: string) => rmSync(join(FW_EDITS, fwName(name)), { force: true });

/** Web searches a step may use with the current settings ("light" = niche and avatar only). */
const LIGHT: Partial<Record<StepId, number>> = { niche: 10, avatar: 12 };
export function stepSearches(step: StepDef): number {
  const r = getSettings().research;
  if (r === "full") return step.maxSearches;
  if (r === "off") return 0;
  return Math.min(step.maxSearches, LIGHT[step.id] ?? 0);
}

export interface BuiltPrompt {
  system: string;
  /** Stable context (intake + earlier steps): cached between regenerations. */
  context: string;
  /** What to do now (task + feedback). */
  instruction: string;
}

export function buildPrompt(project: Project, step: StepDef, feedback?: string): BuiltPrompt {
  const system = `${readFramework("00-core.md")}\n\n---\n\n${readFramework(step.file)}`;
  const idx = STEPS.findIndex((s) => s.id === step.id);

  let context = `# Client: ${project.name}\n\n## Onboarding answers\n\n${intakeToMarkdown(project.answers, project.extraNotes)}\n`;
  const earlier = STEPS.slice(0, idx);
  if (earlier.length) {
    context += `\n---\n\n# Foundation so far (earlier steps)\n\nWhere the owner has written decisions or corrections for a step, they override that step's recommendations.\n`;
    for (const s of earlier) {
      const st = project.steps[s.id];
      context += `\n\n<step name="${s.title}">\n`;
      if (st?.notes?.trim()) context += `<owner_decisions>\n${st.notes.trim()}\n</owner_decisions>\n`;
      context += st?.output?.trim() ? `<output>\n${st.output.trim()}\n</output>\n` : `<output>(not generated)</output>\n`;
      context += `</step>`;
    }
  }

  let instruction = `# Your task now: ${step.title}\n\n${step.task}\n`;
  const own = project.steps[step.id];
  if (own?.notes?.trim()) {
    instruction += `\n## The owner's notes for this step (follow them)\n${own.notes.trim()}\n`;
  }
  if (feedback?.trim() && own?.output?.trim()) {
    instruction += `\n## Revision request\nYou already wrote a version of this step (below). The owner wants it revised. Produce the complete revised deliverable (not a diff), keeping what was good and fixing what the feedback asks for.\n\n<previous_version>\n${own.output.trim()}\n</previous_version>\n\n<owner_feedback>\n${feedback.trim()}\n</owner_feedback>\n`;
  } else if (feedback?.trim()) {
    instruction += `\n## Extra direction from the owner\n${feedback.trim()}\n`;
  }
  instruction += `\nOutput only the finished Markdown deliverable, starting with its top-level heading.`;
  return { system, context, instruction };
}
