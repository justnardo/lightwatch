/**
 * Server error monitoring. Sentry activates only when PUBLIC_SENTRY_DSN is set,
 * so it's completely inert in demo/local runs and lights up the moment a DSN is
 * added in production. sentryHandle() and handleErrorWithSentry() are safe
 * no-ops when Sentry isn't initialized.
 */
import { sequence } from '@sveltejs/kit/hooks';
import * as Sentry from '@sentry/sveltekit';
import { dev } from '$app/environment';
import { env as privateEnv } from '$env/dynamic/private';
import { env } from '$env/dynamic/public';
import type { Handle } from '@sveltejs/kit';
import { resolveEnvironment } from '$lib/sentryEnvironment';
import { getSessionId } from '$lib/server/session';

if (env.PUBLIC_SENTRY_DSN) {
	Sentry.init({
		dsn: env.PUBLIC_SENTRY_DSN,
		// Server-side, so the unprefixed system variable is readable directly —
		// only the client needs the PUBLIC_ copy.
		environment: resolveEnvironment(privateEnv.VERCEL_ENV, dev),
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

/**
 * The og:image a page renders now depends on who asked for it (see
 * src/lib/shareCard.ts), which makes the HTML no longer a single cacheable
 * response. Without this, one edge cache entry populated by Facebook's crawler
 * would be replayed to WhatsApp's, quietly undoing the whole thing — and it
 * would only show up as a badly cropped preview, long after the fact.
 *
 * HTML only. /api responses are deliberately CDN-cached on their own terms and
 * don't vary by client.
 */
const varyOnUserAgent: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	if (!event.url.pathname.startsWith('/api') && response.headers.get('content-type')?.includes('text/html')) {
		response.headers.append('Vary', 'User-Agent');
	}
	return response;
};

export const handle = sequence(Sentry.sentryHandle(), session, varyOnUserAgent);
export const handleError = Sentry.handleErrorWithSentry();
