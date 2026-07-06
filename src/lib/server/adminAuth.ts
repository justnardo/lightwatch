/**
 * Demo-grade admin auth: passcode → signed httpOnly cookie.
 *
 * ADMIN_PASSCODE defaults to 'lightwatch-demo' so the demo works out of the
 * box. In live/Supabase mode this remains a stop-gap — the production path
 * is Supabase Auth + the admin_users table (see migrations), planned for the
 * go-live checklist in the README.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';
import type { Cookies } from '@sveltejs/kit';

const COOKIE = 'lw_admin';
const EIGHT_HOURS = 60 * 60 * 8;

function passcode(): string {
	return env.ADMIN_PASSCODE || 'lightwatch-demo';
}

function secret(): string {
	return env.ADMIN_COOKIE_SECRET || `lw-secret:${passcode()}`;
}

function sign(value: string): string {
	return createHmac('sha256', secret()).update(value).digest('hex');
}

export function checkPasscode(input: string): boolean {
	const expected = Buffer.from(passcode());
	const got = Buffer.from(input);
	return expected.length === got.length && timingSafeEqual(expected, got);
}

export function grantAdmin(cookies: Cookies): void {
	const payload = `admin:${Date.now()}`;
	cookies.set(COOKIE, `${payload}.${sign(payload)}`, {
		path: '/',
		httpOnly: true,
		sameSite: 'strict',
		maxAge: EIGHT_HOURS
	});
}

export function isAdmin(cookies: Cookies): boolean {
	const raw = cookies.get(COOKIE);
	if (!raw) return false;
	const dot = raw.lastIndexOf('.');
	if (dot < 0) return false;
	const payload = raw.slice(0, dot);
	const mac = raw.slice(dot + 1);
	const expected = sign(payload);
	const a = Buffer.from(mac);
	const b = Buffer.from(expected);
	return a.length === b.length && timingSafeEqual(a, b);
}

export function revokeAdmin(cookies: Cookies): void {
	cookies.delete(COOKIE, { path: '/' });
}
