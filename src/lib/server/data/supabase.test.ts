/**
 * SupabaseProvider reads that must be complete, not merely successful.
 *
 * getAreaStats() used to pull raw `reports` with `.limit(2000)` and aggregate
 * in Node. Reports are never hard-deleted — expiry only changes status — so
 * once the archive outgrew that cap the rows PostgREST returned were an
 * arbitrary subset: every count came back low without any error to notice,
 * and the busiest-areas ordering that /dashboard and /outage rank by could
 * name the wrong areas altogether. The read is grouped in Postgres now
 * (0017), so these tests pin the shape of that contract — the SQL itself
 * needs a database and is out of reach here.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseProvider } from './supabase';

const rpc = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock('@supabase/supabase-js', () => ({
	createClient: () => ({ rpc, from })
}));

function statRow(over: Record<string, unknown> = {}) {
	return {
		island: 'New Providence',
		area: 'Pinewood Gardens',
		totalReports: 9,
		activeReports: 4,
		resolvedReports: 3,
		applianceDamageReports: 2,
		lastReportedAt: '2026-08-31T18:04:00+00:00',
		...over
	};
}

let provider: SupabaseProvider;

beforeEach(() => {
	rpc.mockReset();
	from.mockReset();
	from.mockImplementation(() => {
		throw new Error('table read: getAreaStats must not read raw rows');
	});
	provider = new SupabaseProvider('https://project.supabase.co', 'service-role-key');
});

describe('SupabaseProvider.getAreaStats', () => {
	it('groups in the database instead of capping a raw read', async () => {
		rpc.mockResolvedValue({ data: [statRow()], error: null });
		await provider.getAreaStats();

		expect(rpc).toHaveBeenCalledWith('area_report_stats');
		// The old path went through .from('reports').limit(2000); `from` throws
		// here, so any relapse fails loudly rather than quietly under-counting.
		expect(from).not.toHaveBeenCalled();
		// Nothing narrows the RPC either: a .range()/.limit() on a set-returning
		// call would put a fresh silent ceiling where the old one was. The
		// function returns one jsonb value precisely so it cannot be truncated.
		expect(rpc).toHaveBeenCalledTimes(1);
		expect(rpc.mock.calls[0]).toHaveLength(1);
	});

	it('returns every area, past any number of reports', async () => {
		// 400 areas, ~5000 reports between them — well beyond the old 2000-row
		// cap, which could only ever have described some of them.
		const rows = Array.from({ length: 400 }, (_, i) =>
			statRow({ area: `Area ${i}`, totalReports: 5 + (i % 20) })
		);
		rpc.mockResolvedValue({ data: rows, error: null });

		const stats = await provider.getAreaStats();

		expect(stats).toHaveLength(400);
		expect(stats.reduce((n, s) => n + s.totalReports, 0)).toBeGreaterThan(2000);
	});

	it('keeps the busiest-first order the dashboard slices off', async () => {
		// /dashboard renders areaStats.slice(0, 8), so position is meaning.
		rpc.mockResolvedValue({
			data: [
				statRow({ area: 'Busiest', totalReports: 30 }),
				statRow({ area: 'Middling', totalReports: 12 }),
				statRow({ area: 'Quietest', totalReports: 1 })
			],
			error: null
		});

		const stats = await provider.getAreaStats();
		expect(stats.map((s) => s.area)).toEqual(['Busiest', 'Middling', 'Quietest']);
	});

	it('maps the grouped row onto AreaStat', async () => {
		rpc.mockResolvedValue({ data: [statRow()], error: null });
		const [stat] = await provider.getAreaStats();

		expect(stat).toEqual({
			island: 'New Providence',
			area: 'Pinewood Gardens',
			totalReports: 9,
			activeReports: 4,
			resolvedReports: 3,
			applianceDamageReports: 2,
			lastReportedAt: '2026-08-31T18:04:00+00:00'
		});
	});

	it('reads counts a driver hands back as bigint strings', async () => {
		rpc.mockResolvedValue({
			data: [statRow({ totalReports: '9', activeReports: '4' })],
			error: null
		});
		const [stat] = await provider.getAreaStats();

		expect(stat.totalReports).toBe(9);
		expect(stat.activeReports).toBe(4);
	});

	it('throws so the caller can degrade rather than serve zeros', async () => {
		// An area with real outages rendered as "0 reports" is worse than a
		// flagged not-live page; readOr turns this into the latter.
		rpc.mockResolvedValue({ data: null, error: { message: '<!DOCTYPE html>' } });
		await expect(provider.getAreaStats()).rejects.toThrow('getAreaStats: <!DOCTYPE html>');
	});
});

describe('SupabaseProvider.listReportedAreas', () => {
	it('stays on its own existence query, separate from the stats read', async () => {
		// The sitemap's pruning decision must not ride on the stats rollup:
		// keeping them apart is what stopped a capped read reaching it (0016).
		rpc.mockResolvedValue({
			data: [{ island: 'Abaco', area: "Hooper's Bay" }],
			error: null
		});

		const areas = await provider.listReportedAreas();

		expect(rpc).toHaveBeenCalledWith('reported_areas');
		expect(areas).toEqual([{ island: 'Abaco', area: "Hooper's Bay" }]);
	});
});
