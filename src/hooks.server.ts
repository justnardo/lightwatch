/**
 * Server error monitoring. Sentry activates only when PUBLIC_SENTRY_DSN is set,
 * so it's completely inert in demo/local runs and lights up the moment a DSN is
 * added in production. sentryHandle() and handleErrorWithSentry() are safe
 * no-ops when Sentry isn't initialized.
 */
import { sequence } from '@sveltejs/kit/hooks';
import * as Sentry from '@sentry/sveltekit';
import { env } from '$env/dynamic/public';
import type { Handle } from '@sveltejs/kit';
import { getSessionId } from '$lib/server/session';

if (env.PUBLIC_SENTRY_DSN) {
	Sentry.init({
		dsn: env.PUBLIC_SENTRY_DSN,
		tracesSampleRate: 0.1
	});
}

/**
 * Establish the anonymous session while serving the page rather than on the
 * first write. A report POST is the worst possible moment to mint one: on a bad
 * connection the response carrying Set-Cookie is exactly what gets lost, so the
 * retry arrives with no cookie and is issued a second identity — which is how
 * one person reporting one outage was counted as two separate reporters.
 *
 * HTML navigations only. An /api response must never carry Set-Cookie: GET
 * /api/reports is deliberately CDN-cached (s-maxage), and a cached Set-Cookie
 * would hand one visitor's session to everybody behind that edge node.
 */
const session: Handle = async ({ event, resolve }) => {
	if (
		!event.url.pathname.startsWith('/api') &&
		event.request.headers.get('accept')?.includes('text/html')
	) {
		getSessionId(event.cookies);
	}
	return resolve(event);
};

export const handle = sequence(Sentry.sentryHandle(), session);
export const handleError = Sentry.handleErrorWithSentry();
