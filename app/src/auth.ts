import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { DATA_DIR } from "./paths.js";

export type Role = "admin" | "member";
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  salt: string;
  hash: string;
  createdAt: string;
}
export type PublicUser = Pick<User, "id" | "name" | "email" | "role" | "createdAt">;
export const publicUser = (u: User): PublicUser => ({ id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt });

mkdirSync(DATA_DIR, { recursive: true });
const USERS = join(DATA_DIR, "users.json");
const SECRET_FILE = join(DATA_DIR, "session-secret");
const COOKIE = "hts_session";
const SESSION_DAYS = 30;

const SECRET = (() => {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (existsSync(SECRET_FILE)) return readFileSync(SECRET_FILE, "utf8").trim();
  const s = randomBytes(32).toString("hex");
  writeFileSync(SECRET_FILE, s, { mode: 0o600 });
  return s;
})();

export function listUsers(): User[] {
  if (!existsSync(USERS)) return [];
  return JSON.parse(readFileSync(USERS, "utf8")) as User[];
}
function saveUsers(users: User[]) {
  const tmp = USERS + ".tmp";
  writeFileSync(tmp, JSON.stringify(users, null, 2), { mode: 0o600 });
  renameSync(tmp, USERS);
}
const normEmail = (e: string) => e.trim().toLowerCase();
const hashPassword = (password: string, salt: string) => scryptSync(password, salt, 64).toString("hex");

function validate(name: string, email: string, password?: string) {
  if (!name?.trim()) throw new Error("Enter a name.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email?.trim() ?? "")) throw new Error("Enter a valid email address.");
  if (password !== undefined && password.length < 8) throw new Error("The password needs at least 8 characters.");
}

export function createUser(name: string, email: string, password: string, role: Role): User {
  validate(name, email, password);
  const users = listUsers();
  if (users.some((u) => u.email === normEmail(email))) throw new Error("Someone with this email is already on the team.");
  const salt = randomBytes(16).toString("hex");
  const user: User = { id: randomUUID(), name: name.trim(), email: normEmail(email), role, salt, hash: hashPassword(password, salt), createdAt: new Date().toISOString() };
  saveUsers([...users, user]);
  return user;
}

export function updateUser(id: string, patch: { name?: string; role?: Role; password?: string }): User {
  const users = listUsers();
  const u = users.find((x) => x.id === id);
  if (!u) throw new Error("Team member not found.");
  if (patch.name !== undefined) { if (!patch.name.trim()) throw new Error("Enter a name."); u.name = patch.name.trim(); }
  if (patch.role !== undefined) {
    if (!["admin", "member"].includes(patch.role)) throw new Error("Unknown role.");
    if (u.role === "admin" && patch.role !== "admin" && users.filter((x) => x.role === "admin").length === 1) throw new Error("The team needs at least one admin.");
    u.role = patch.role;
  }
  if (patch.password !== undefined) {
    if (patch.password.length < 8) throw new Error("The password needs at least 8 characters.");
    u.salt = randomBytes(16).toString("hex");
    u.hash = hashPassword(patch.password, u.salt);
  }
  saveUsers(users);
  return u;
}

export function deleteUser(id: string) {
  const users = listUsers();
  const u = users.find((x) => x.id === id);
  if (!u) throw new Error("Team member not found.");
  if (u.role === "admin" && users.filter((x) => x.role === "admin").length === 1) throw new Error("The team needs at least one admin.");
  saveUsers(users.filter((x) => x.id !== id));
}

export function checkLogin(email: string, password: string): User | null {
  const u = listUsers().find((x) => x.email === normEmail(email ?? ""));
  if (!u) { hashPassword(password ?? "", "timing-pad"); return null; }
  const a = Buffer.from(hashPassword(password ?? "", u.salt), "hex"), b = Buffer.from(u.hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b) ? u : null;
}

/** First admin from the environment, so a fresh server can be set up without the setup screen. */
export function bootstrapAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD && !listUsers().length) {
    createUser(ADMIN_NAME || "Admin", ADMIN_EMAIL, ADMIN_PASSWORD, "admin");
    console.log(`Created admin account for ${ADMIN_EMAIL}`);
  }
}

// ---- Sessions: signed cookie "userId.expiry.signature". Changing a password signs everyone out of that account.
const sign = (u: User, exp: number) => createHmac("sha256", SECRET).update(`${u.id}.${exp}.${u.hash.slice(0, 16)}`).digest("base64url");

export function setSession(res: Response, u: User, secure: boolean) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  res.cookie(COOKIE, `${u.id}.${exp}.${sign(u, exp)}`, { httpOnly: true, sameSite: "lax", secure, maxAge: SESSION_DAYS * 864e5, path: "/" });
}
export const clearSession = (res: Response) => res.clearCookie(COOKIE, { path: "/" });

function readCookie(req: Request): string {
  const raw = req.headers.cookie ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return decodeURIComponent(v.join("="));
  }
  return "";
}

export function currentUser(req: Request): User | null {
  const [id, expStr, sig] = readCookie(req).split(".");
  const exp = Number(expStr);
  if (!id || !sig || !exp || exp < Date.now()) return null;
  const u = listUsers().find((x) => x.id === id);
  if (!u) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(u, exp));
  return a.length === b.length && timingSafeEqual(a, b) ? u : null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: User } }
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const u = currentUser(req);
  if (!u) { res.status(401).json({ error: "Please sign in." }); return; }
  req.user = u;
  next();
}
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== "admin") { res.status(403).json({ error: "Only admins can do this." }); return; }
  next();
}

/** Very small in-memory rate limiter (per IP + action). */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length <= max;
}
