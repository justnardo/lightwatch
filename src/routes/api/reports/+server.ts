import { json } from '@sveltejs/kit';
import { CLUSTER_WINDOW_HOURS, familyOf, MAX_REPORTS_PER_HOUR } from '$lib/constants';
import { drainAlerts } from '$lib/server/alerts';
import { getProvider } from '$lib/server/data/provider';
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
	await provider.runMaintenance();
	// The maintenance pass can quiet/expire clusters — notify followers.
	await deliverAlerts(provider);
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

// Secondary rate limit keyed on client IP: the session cookie can be cleared
// at will, so it can't be the only throttle. Generous ceiling because
// Bahamian mobile carriers NAT many users behind shared IPs. Per-instance
// in-memory (bounded) — a partial but real barrier; moderation is the
// backstop.
const MAX_REPORTS_PER_HOUR_PER_IP = 30;
const ipLog = new Map<string, number[]>();

function ipRateLimited(ip: string): boolean {
	const now = Date.now();
	const windowStart = now - 3600_000;
	const timestamps = (ipLog.get(ip) ?? []).filter((t) => t >= windowStart);
	timestamps.push(now);
	ipLog.set(ip, timestamps);
	if (ipLog.size > 10_000) {
		// Bound memory: drop the stalest entries wholesale.
		for (const key of [...ipLog.keys()].slice(0, 5_000)) ipLog.delete(key);
	}
	return timestamps.length > MAX_REPORTS_PER_HOUR_PER_IP;
}

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	const provider = await getProvider();
	const sessionId = getSessionId(cookies);

	let ip = 'unknown';
	try {
		ip = getClientAddress();
	} catch {
		// adapter couldn't determine an address — fall through to session limit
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
		if (await provider.hasRecentAreaReport(sessionId, input.island, input.area, family, since)) {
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
