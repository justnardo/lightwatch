import type { Cookies } from '@sveltejs/kit';

const COOKIE = 'lw_session';
const ONE_YEAR = 60 * 60 * 24 * 365;

/** Anonymous per-browser session id — powers rate limiting and unique-reporter counting. */
export function getSessionId(cookies: Cookies): string {
	let id = cookies.get(COOKIE);
	if (!id) {
		id = crypto.randomUUID();
		cookies.set(COOKIE, id, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			maxAge: ONE_YEAR
		});
	}
	return id;
}
