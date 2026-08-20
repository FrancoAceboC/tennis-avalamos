import { createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';

const COOKIE_NAME = 'tennis_member';

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value) throw new Error('Missing SESSION_SECRET');
  return value;
}

function sign(value: string) {
  return createHmac('sha256', secret()).update(value).digest('hex');
}

export function createSessionToken(memberId: string) {
  return `${memberId}.${sign(memberId)}`;
}

export function parseSessionToken(token?: string | null) {
  if (!token) return null;
  const idx = token.lastIndexOf('.');
  if (idx < 0) return null;
  const memberId = token.slice(0, idx);
  const signature = token.slice(idx + 1);
  const expected = sign(memberId);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return memberId;
}

export async function getSessionMemberId() {
  const store = await cookies();
  return parseSessionToken(store.get(COOKIE_NAME)?.value);
}

export async function setSession(memberId: string) {
  const store = await cookies();
  store.set(COOKIE_NAME, createSessionToken(memberId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 90,
  });
}

export async function clearSession() {
  const store = await cookies();
  store.set(COOKIE_NAME, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
}
