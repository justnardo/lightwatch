import { json } from '@sveltejs/kit';
import { MAX_REPORTS_PER_HOUR } from '$lib/constants';
import { getProvider } from '$lib/server/data/provider';
import { getSessionId } from '$lib/server/session';
import { validateReportInput } from '$lib/server/validate';
import type { RequestHandler } from './$types';

/** Public map/dashboard data: rounded reports + clusters + area rollups. */
export const GET: RequestHandler = async ({ setHeaders }) => {
	const provider = await getProvider();
	await provider.runMaintenance();
	const [reports, events, areaStats, notices] = await Promise.all([
		provider.listPublicReports(),
		provider.listOutageEvents(),
		provider.getAreaStats(),
		provider.listActiveNotices()
	]);
	// This payload is identical for every visitor (public, rounded, no PII), so
	// let the CDN/edge cache it. During a mass event — thousands of viewers each
	// polling every 30s — this collapses the load into ~one origin query per
	// window instead of one heavy aggregate query per viewer. s-maxage targets
	// shared caches only (the browser keeps its own 30s poll); stale-while-
	// revalidate lets the edge serve a slightly-stale copy while it refreshes.
	// No effect locally/in-demo (no CDN), so the demo stays instant.
	setHeaders({
		'cache-control': 'public, s-maxage=20, stale-while-revalidate=40'
	});
	return json({ ok: true, mode: provider.mode, reports, events, areaStats, notices });
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	const provider = await getProvider();
	const sessionId = getSessionId(cookies);

	const recent = await provider.countRecentReports(sessionId, Date.now() - 3600_000);
	if (recent >= MAX_REPORTS_PER_HOUR) {
		return json(
			{
				ok: false,
				error: `You can submit up to ${MAX_REPORTS_PER_HOUR} reports per hour. Please try again later.`
			},
			{ status: 429 }
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
	}

	const result = validateReportInput(body, sessionId, 'web');
	if (!result.ok) {
		return json({ ok: false, error: result.error }, { status: 400 });
	}

	const { report, event } = await provider.createReport(result.input);
	return json({
		ok: true,
		report,
		event,
		clustered: event !== null && event.status === 'active'
	});
};
