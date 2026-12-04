import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Repo root (works from both src/ under tsx and dist/ after build). */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : join(ROOT, "data");
