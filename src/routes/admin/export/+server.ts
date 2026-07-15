import { error } from '@sveltejs/kit';
import { roundCoord } from '$lib/constants';
import { isAdmin } from '$lib/server/adminAuth';
import { toCsv } from '$lib/server/csv';
import { getProvider } from '$lib/server/data/provider';
import type { RequestHandler } from './$types';

const PERIODS = [7, 30, 90] as const;

/**
 * Admin CSV export of the period's reports.
 *
 * PII-safe by design: no session ids, no phone numbers, and coordinates are
 * rounded to ~110 m (same as the public map) so a forwarded spreadsheet can't
 * pin anyone's home. Descriptions are already phone-number-redacted at the
 * write gate.
 */
export const GET: RequestHandler = async ({ url, cookies }) => {
	if (!isAdmin(cookies)) throw error(403, 'Not authorized.');

	const requested = Number(url.searchParams.get('days'));
	const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;
	// Calendar-aligned UTC window, same as the analytics/history stats, so
	// the CSV row count matches the numbers on the dashboard and report.
	const todayStart = new Date().setUTCHours(0, 0, 0, 0);
	const since = new Date(todayStart - (days - 1) * 86_400_000).toISOString();

	const provider = await getProvider();
	const reports = await provider.listReportsSince(since);

	const csv = toCsv(
		[
			'created_at',
			'island',
			'area',
			'issue_type',
			'issue_family',
			'status',
			'source',
			'latitude_approx',
			'longitude_approx',
			'flagged',
			'hidden',
			'description'
		],
		reports.map((r) => [
			r.createdAt,
			r.island,
			r.area,
			r.issueType,
			r.issueFamily,
			r.status,
			r.source,
			r.latitude === null ? '' : roundCoord(r.latitude),
			r.longitude === null ? '' : roundCoord(r.longitude),
			r.isFlagged ? 'yes' : '',
			r.isHidden ? 'yes' : '',
			r.description ?? ''
		])
	);

	const stamp = new Date().toISOString().slice(0, 10);
	return new Response(csv, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="lightwatch-reports-${days}d-${stamp}.csv"`,
			'cache-control': 'no-store'
		}
	});
};
