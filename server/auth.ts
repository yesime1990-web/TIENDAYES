import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { ALL_ADMIN_PERMISSIONS, type AdminPermission, type AdminRole } from './types.ts';

export interface SessionRecord {
  token: string;
  userId: string;
  username?: string;
  email: string;
  name: string;
  role: 'customer' | 'admin';
  adminRole?: AdminRole;
  permissions?: AdminPermission[];
  createdAt: number;
  expiresAt: number;
}

type StoredSession = Omit<SessionRecord, 'token'>;

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const SESSIONS_FILE = path.resolve(process.cwd(), 'data', 'sessions.json');
const sessions = new Map<string, StoredSession>();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function loadSessionsFromDisk(): void {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return;
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, StoredSession>;
    const now = Date.now();
    for (const [key, val] of Object.entries(parsed || {})) {
      if (val && typeof val.expiresAt === 'number' && val.expiresAt > now) {
        sessions.set(key, val);
      }
    }
  } catch {
    // ignore corrupt/unreadable session cache
  }
}

function saveSessionsToDisk(): void {
  try {
    const dir = path.dirname(SESSIONS_FILE);
    fs.mkdirSync(dir, { recursive: true });
    const now = Date.now();
    const out: Record<string, StoredSession> = {};
    for (const [key, val] of sessions.entries()) {
      if (val.expiresAt > now) out[key] = val;
      else sessions.delete(key);
    }
    const tmp = `${SESSIONS_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out), 'utf-8');
    fs.renameSync(tmp, SESSIONS_FILE);
  } catch {
    // non-fatal; in-memory session still works
  }
}

loadSessionsFromDisk();

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function safeCompareString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createSession(user: {
  userId: string;
  username?: string;
  email: string;
  name: string;
  role: 'customer' | 'admin';
  adminRole?: AdminRole;
  permissions?: AdminPermission[];
}): SessionRecord {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const stored: StoredSession = {
    userId: user.userId,
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
    adminRole: user.adminRole,
    permissions:
      user.role === 'admin'
        ? user.adminRole === 'owner'
          ? [...ALL_ADMIN_PERMISSIONS]
          : user.permissions || []
        : undefined,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(hashToken(token), stored);
  saveSessionsToDisk();
  return { token, ...stored };
}

export function getSessionFromRequest(req: Request): SessionRecord | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([A-Za-z0-9\-_]+)$/);
  if (!match) return null;
  const token = match[1];
  const key = hashToken(token);
  const stored = sessions.get(key);
  if (!stored) return null;
  if (Date.now() > stored.expiresAt) {
    sessions.delete(key);
    saveSessionsToDisk();
    return null;
  }
  return { token, ...stored };
}

export function revokeSession(req: Request): void {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return;
  const match = header.match(/^Bearer\s+([A-Za-z0-9\-_]+)$/);
  if (!match) return;
  sessions.delete(hashToken(match[1]));
  saveSessionsToDisk();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const session = getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Debes iniciar sesión para continuar.', code: 'SESSION_EXPIRED' });
    return;
  }
  (req as Request & { session?: SessionRecord }).session = session;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const session = getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({
      error: 'Tu sesión de administrador expiró. Inicia sesión nuevamente para guardar cambios.',
      code: 'SESSION_EXPIRED',
    });
    return;
  }
  if (session.role !== 'admin') {
    res.status(403).json({ error: 'Acceso restringido al administrador de YES.' });
    return;
  }
  (req as Request & { session?: SessionRecord }).session = session;
  next();
}

export function requirePermission(permission: AdminPermission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const session = getSessionFromRequest(req);
    if (!session) {
      res.status(401).json({
        error: 'Tu sesión de administrador expiró. Inicia sesión nuevamente para guardar cambios.',
        code: 'SESSION_EXPIRED',
      });
      return;
    }
    if (session.role !== 'admin') {
      res.status(403).json({ error: 'Acceso restringido al administrador de YES.' });
      return;
    }
    const allowed =
      session.adminRole === 'owner' ||
      (Array.isArray(session.permissions) && session.permissions.includes(permission));
    if (!allowed) {
      res.status(403).json({ error: `Tu rol no tiene permiso para gestionar el módulo "${permission}".` });
      return;
    }
    (req as Request & { session?: SessionRecord }).session = session;
    next();
  };
}

export function isOwnerAdmin(req: Request): boolean {
  const session =
    (req as Request & { session?: SessionRecord }).session ||
    getSessionFromRequest(req);
  return Boolean(session && session.role === 'admin' && session.adminRole === 'owner');
}

export function isFieldChanged(
  nextVal: unknown,
  currentVal: string | undefined,
  options?: { uppercase?: boolean }
): boolean {
  if (typeof nextVal !== 'string') return false;
  const norm = (s: string) => (options?.uppercase ? s.trim().toUpperCase() : s.trim());
  const nextNorm = norm(nextVal);
  const currNorm = norm(currentVal || '');
  return nextNorm !== currNorm;
}

export function rejectIfNonOwnerModifiesIdentity(
  req: Request,
  res: Response,
  changed: boolean
): boolean {
  if (changed && !isOwnerAdmin(req)) {
    res.status(403).json({
      error: 'Solo el rol de administrador principal puede editar el nombre y la descripción.',
      code: 'ADMIN_ROLE_REQUIRED',
    });
    return true;
  }
  return false;
}

export function getAdminEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

export function getAdminEnvUsername(): string {
  return (process.env.ADMIN_USERNAME || '').trim();
}
