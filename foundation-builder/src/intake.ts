import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./paths.js";

export interface Question {
  id: string;
  title: string;
  /** Wording used by earlier versions of the form, so older responses still find their section. */
  oldTitles?: string[];
  help?: string;
  type: "short" | "paragraph" | "email" | "choice" | "checkbox" | "dropdown" | "scale";
  required: boolean;
  options?: string[];
  other?: boolean;
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
}
export interface Section { id: string; title: string; description: string; questions: Question[]; internal?: boolean }
export interface Questionnaire { title: string; description: string; sections: Section[] }

/** One answered question. Stored as question text + answer so any form version still works. */
export interface Answer { question: string; answer: string; section?: string }

export function loadQuestionnaire(): Questionnaire {
  return JSON.parse(readFileSync(join(ROOT, "intake", "questionnaire.json"), "utf8"));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Minimal RFC 4180 CSV parser (handles quotes, escaped quotes, newlines in cells). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/**
 * Turns a Google Forms / Sheets CSV export into answer lists, one per response row.
 * Headers are matched to the questionnaire to attach section names; unknown columns are kept as-is.
 */
export function csvToResponses(text: string): { label: string; answers: Answer[] }[] {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  if (rows.length < 2) throw new Error("The CSV needs a header row and at least one response row.");
  const [header, ...data] = rows;
  const q = loadQuestionnaire();
  const sectionOf = new Map<string, string>();
  for (const s of q.sections) for (const item of s.questions) for (const t of [item.title, ...(item.oldTitles ?? [])]) sectionOf.set(norm(t), s.title);
  const nameCol = header.findIndex((h) => /full name|^name$/i.test(h.trim()));
  return data.map((r, i) => ({
    label: (nameCol >= 0 && r[nameCol]) || `Response ${i + 1}`,
    answers: header
      .map((h, c) => ({ question: h.trim(), answer: (r[c] ?? "").trim(), section: sectionOf.get(norm(h)) }))
      .filter((a) => a.question && a.answer && !/^timestamp$/i.test(a.question)),
  }));
}

/** Renders the intake for the model, grouped by questionnaire section where known. */
export function intakeToMarkdown(answers: Answer[], extraNotes: string): string {
  // Internal sections (the agency's own intel, e.g. "Working with us") are never sent to the model.
  const internal = loadQuestionnaire().sections.filter((s) => s.internal);
  const internalTitles = new Set(internal.flatMap((s) => s.questions.map((q) => norm(q.title))));
  const groups = new Map<string, Answer[]>();
  for (const a of answers.filter((x) => !internalTitles.has(norm(x.question)) && !internal.some((s) => s.title === x.section))) {
    const key = a.section || "Other answers";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(a);
  }
  let md = "";
  for (const [section, items] of groups) {
    md += `### ${section}\n\n`;
    for (const a of items) md += `**Q: ${a.question}**\n${a.answer}\n\n`;
  }
  if (extraNotes.trim()) md += `### Additional notes from the agency (call notes, transcripts, DMs, etc.)\n\n${extraNotes.trim()}\n`;
  return md || "(No intake provided.)";
}
