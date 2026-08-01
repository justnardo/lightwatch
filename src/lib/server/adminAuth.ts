/**
 * Admin auth: passcode → signed httpOnly cookie, with brute-force protection.
 *
 * ADMIN_PASSCODE defaults to 'lightwatch-demo' so the demo works out of the box.
 * In LIVE mode (Supabase configured) that default is rejected outright — you
 * MUST set a real ADMIN_PASSCODE before the admin panel will open. Proper
 * Supabase Auth + the admin_users table is the longer-term path once there is
 * more than one moderator (see docs/LAUNCH.md).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import type { Cookies } from '@sveltejs/kit';

const COOKIE = 'lw_admin';
const EIGHT_HOURS = 60 * 60 * 8;

// Brute-force protection (per-instance; acceptable for a passcode admin — a
// shared store is the documented upgrade for multi-instance scale).
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const attempts = new Map<string, { count: number; windowStart: number; lockedUntil: number }>();

export type LoginOutcome = 'ok' | 'bad_passcode' | 'locked' | 'not_configured';

function passcode(): string {
	return env.ADMIN_PASSCODE || 'lightwatch-demo';
}

function secret(): string {
	return env.ADMIN_COOKIE_SECRET || `lw-secret:${passcode()}`;
}

/** Live mode = Supabase configured (mirrors the data-provider selector). */
function liveMode(): boolean {
	return Boolean(publicEnv.PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function isDefaultPasscode(): boolean {
	return passcode() === 'lightwatch-demo';
}

function sign(value: string): string {
	return createHmac('sha256', secret()).update(value).digest('hex');
}

function checkPasscode(input: string): boolean {
	const expected = Buffer.from(passcode());
	const got = Buffer.from(input);
	return expected.length === got.length && timingSafeEqual(expected, got);
}

/**
 * Attempt a login from a client IP. Enforces lockout after repeated failures
 * and refuses the insecure default passcode once the app is live.
 */
export function attemptLogin(ip: string, input: string): LoginOutcome {
	const now = Date.now();
	const rec = attempts.get(ip);

	if (rec && rec.lockedUntil > now) return 'locked';

	// Forcing function: a live deployment must set its own passcode.
	if (liveMode() && isDefaultPasscode()) return 'not_configured';

	if (checkPasscode(input)) {
		attempts.delete(ip);
		return 'ok';
	}

	// Record the failure and lock out if the threshold is crossed.
	if (!rec || now - rec.windowStart > WINDOW_MS) {
		attempts.set(ip, { count: 1, windowStart: now, lockedUntil: 0 });
		return 'bad_passcode';
	}
	rec.count += 1;
	if (rec.count >= MAX_ATTEMPTS) {
		rec.lockedUntil = now + LOCKOUT_MS;
		return 'locked';
	}
	return 'bad_passcode';
}

export function grantAdmin(cookies: Cookies): void {
	const payload = `admin:${Date.now()}`;
	cookies.set(COOKIE, `${payload}.${sign(payload)}`, {
		path: '/',
		httpOnly: true,
		sameSite: 'strict',
		secure: liveMode(),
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
	if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
	// The browser expires the cookie via maxAge, but a captured cookie value
	// must not stay valid forever — enforce the same window server-side.
	const issuedAt = Number(payload.slice('admin:'.length));
	return Number.isFinite(issuedAt) && Date.now() - issuedAt < EIGHT_HOURS * 1000;
}

export function revokeAdmin(cookies: Cookies): void {
	cookies.delete(COOKIE, { path: '/' });
}
