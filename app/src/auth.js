import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

const SESSION_DAYS = 14;
export const COOKIE = 'bntv_sid';

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [algo, saltHex, hashHex] = String(stored).split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

// Talabaga beriladigan parol: o'qish oson, chalkash harflarsiz (0/O, 1/l).
export function generatePassword(length = 8) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function createSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), userId, expires);
  return { token, expires };
}

export function destroySession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function userFromToken(db, token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.role, u.login, u.full_name, u.group_id, g.name AS group_name, g.lang AS group_lang
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN groups g ON g.id = u.group_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1
  `).get(sha256(token), new Date().toISOString());
  return row ?? null;
}

export function setSessionCookie(c, token, expires, secure) {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure,
    path: '/',
    expires: new Date(expires),
  });
}

export function clearSessionCookie(c) {
  deleteCookie(c, COOKIE, { path: '/' });
}

// Middleware: foydalanuvchini aniqlaydi, kerak bo'lsa rolni tekshiradi.
export function requireUser(db, role) {
  return async (c, next) => {
    const user = userFromToken(db, getCookie(c, COOKIE));
    if (!user) return c.json({ error: 'Tizimga kiring' }, 401);
    if (role && user.role !== role) return c.json({ error: 'Ruxsat yoʻq' }, 403);
    c.set('user', user);
    await next();
  };
}
