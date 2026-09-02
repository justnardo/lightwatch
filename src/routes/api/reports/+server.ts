import { json } from '@sveltejs/kit';
import { CLUSTER_WINDOW_HOURS, familyOf, MAX_REPORTS_PER_HOUR } from '$lib/constants';
import { drainAlerts } from '$lib/server/alerts';
import { getProvider } from '$lib/server/data/provider';
import { readOr, tryRun } from '$lib/server/resilient';
import { getSessionId } from '$lib/server/session';
import { validateReportInput } from '$lib/server/validate';
import { sendWhatsAppText } from '$lib/server/whatsapp/send';
import type { RequestHandler } from './$types';

/** Deliver any area alerts produced by the work this request just did. */
async function deliverAlerts(provider: Awaited<ReturnType<typeof getProvider>>): Promise<void> {
	try {
		await drainAlerts(provider, sendWhatsAppText);
	} catch (error) {
		console.error('[alerts] drain failed:', error);
	}
}

/** Public map/dashboard data: rounded reports + clusters + area rollups. */
export const GET: RequestHandler = async ({ setHeaders }) => {
	const provider = await getProvider();
	// Best-effort — never let maintenance failing cost the poll its data.
	await tryRun('runMaintenance', () => provider.runMaintenance());
	// The maintenance pass can quiet/expire clusters — notify followers.
	await deliverAlerts(provider);
	const [reports, events, areaStats, notices] = await Promise.all([
		readOr('listPublicReports', [], () => provider.listPublicReports()),
		readOr('listOutageEvents', [], () => provider.listOutageEvents()),
		readOr('getAreaStats', [], () => provider.getAreaStats()),
		readOr('listActiveNotices', [], () => provider.listActiveNotices())
	]);

	// A degraded read means empty arrays, which on a map reads as "no outages".
	// Never serve that as if it were real: fail the request so the polling
	// client keeps the last good data on screen and flags it as not live, and
	// never let a CDN cache the failure.
	//
	// areaStats counts here too. It is its own read and can fail alone, and
	// the dashboard poll assigns whatever this returns straight over its
	// state: an empty list served with live:true renders "No reports yet" on
	// areas that have plenty — then the edge cache holds that answer for the
	// next 20 seconds and serves it to everyone.
	if (!reports.ok || !events.ok || !areaStats.ok) {
		setHeaders({ 'cache-control': 'no-store' });
		return json(
			{ ok: false, live: false, error: 'Live outage data is temporarily unavailable.' },
			{ status: 503 }
		);
	}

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
	return json({
		ok: true,
		live: true,
		mode: provider.mode,
		reports: reports.value,
		events: events.value,
		areaStats: areaStats.value,
		notices: notices.value
	});
};

// Secondary rate limit keyed on client IP: the session cookie can be cleared
// at will, so it can't be the only throttle. Generous ceiling because
// Bahamian mobile carriers NAT many users behind shared IPs. Per-instance
// in-memory (bounded) — a partial but real barrier; moderation is the
// backstop.
const MAX_REPORTS_PER_HOUR_PER_IP = 30;
const ipLog = new Map<string, number[]>();

function recentIpHits(ip: string): number[] {
	const windowStart = Date.now() - 3600_000;
	return (ipLog.get(ip) ?? []).filter((t) => t >= windowStart);
}

/** Read-only check — never charges the quota, so a rejected request is free. */
function ipRateLimited(ip: string | null): boolean {
	if (ip === null) return false;
	return recentIpHits(ip).length >= MAX_REPORTS_PER_HOUR_PER_IP;
}

/**
 * Charge one report against an IP. Called only after a submission validates,
 * so malformed requests can't burn a shared carrier-NAT allowance and lock
 * out every other subscriber behind that address.
 */
function recordIpHit(ip: string | null): void {
	if (ip === null) return;
	const hits = recentIpHits(ip);
	hits.push(Date.now());
	ipLog.set(ip, hits);
	if (ipLog.size > 10_000) {
		// Bound memory: drop the stalest entries wholesale.
		for (const key of [...ipLog.keys()].slice(0, 5_000)) ipLog.delete(key);
	}
}

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	const provider = await getProvider();
	const sessionId = getSessionId(cookies);

	// null = the adapter can't tell us the address. Everyone would otherwise
	// share one "unknown" bucket, so 30 reports would lock out the whole
	// instance; skip the IP limit entirely and rely on the session limit.
	let ip: string | null = null;
	try {
		ip = getClientAddress() || null;
	} catch {
		ip = null;
	}
	const recent = await provider.countRecentReports(sessionId, Date.now() - 3600_000);
	if (recent >= MAX_REPORTS_PER_HOUR || ipRateLimited(ip)) {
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
	// Passed validation, so it counts against the IP allowance from here on.
	recordIpHit(ip);

	// One voice per person per outage: a bare confirm (no note, no photo) from
	// a session that already reported this area inside the cluster window adds
	// nothing — absorb it instead of writing a duplicate row. Reports that
	// carry new information (a description — including "[Power restored]" —
	// or a photo) always go through.
	const input = result.input;
	const isBareConfirm = !input.description && (input.photoUrls?.length ?? 0) === 0;
	if (isBareConfirm) {
		const since = new Date(Date.now() - CLUSTER_WINDOW_HOURS * 3600_000).toISOString();
		const family = familyOf(input.issueType);
		const reportedAt = await provider.recentAreaReportAt(
			sessionId,
			input.island,
			input.area,
			family,
			since
		);
		if (reportedAt !== null) {
			const areaLower = input.area.toLowerCase();
			const candidates = (await provider.listOutageEvents()).filter(
				(e) =>
					e.island === input.island &&
					e.area.toLowerCase() === areaLower &&
					(e.status === 'active' || e.status === 'monitoring' || e.status === 'possibly_restored')
			);
			const event =
				candidates.find((e) => e.status === 'active') ??
				candidates.find((e) => e.status === 'monitoring') ??
				candidates[0] ??
				null;
			return json({
				ok: true,
				alreadyCounted: true,
				// When they filed it, so the form can say "you reported this at
				// 8:13pm" rather than leaving them wondering whether the submission
				// worked. Silence here reads as a lost report.
				alreadyReportedAt: reportedAt,
				report: null,
				event,
				clustered: event !== null && event.status === 'active'
			});
		}
	}

	const { report, event } = await provider.createReport(input);
	// This report may have just verified a cluster — notify followers.
	await deliverAlerts(provider);
	return json({
		ok: true,
		report,
		event,
		clustered: event !== null && event.status === 'active'
	});
};
