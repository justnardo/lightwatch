/**
 * Server error monitoring. Sentry activates only when PUBLIC_SENTRY_DSN is set,
 * so it's completely inert in demo/local runs and lights up the moment a DSN is
 * added in production. sentryHandle() and handleErrorWithSentry() are safe
 * no-ops when Sentry isn't initialized.
 */
import { sequence } from '@sveltejs/kit/hooks';
import * as Sentry from '@sentry/sveltekit';
import { env } from '$env/dynamic/public';

if (env.PUBLIC_SENTRY_DSN) {
	Sentry.init({
		dsn: env.PUBLIC_SENTRY_DSN,
		tracesSampleRate: 0.1
	});
}

export const handle = sequence(Sentry.sentryHandle());
export const handleError = Sentry.handleErrorWithSentry();
