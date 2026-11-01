/**
 * Report attribution must never cost a report.
 *
 * The acq_* columns arrive with migration 0018. If the app is deployed before
 * that migration is applied — easy to do mid-outage — PostgREST rejects the
 * insert for naming an unknown column. A report about a live outage matters
 * more than knowing how its sender found us, so createReport retries without
 * the attribution instead of failing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewReportInput } from '$lib/types';
import { SupabaseProvider } from './supabase';

const rpc = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock('@supabase/supabase-js', () => ({
	createClient: () => ({ rpc, from })
}));

const ROW = {
	id: 'r1',
	session_id: 's1',
	source: 'web',
	issue_type: 'power_outage',
	issue_family: 'power_loss',
	outage_event_id: null,
	island: 'New Providence',
	area: 'Cable Beach',
	latitude: 25.07,
	longitude: -77.4,
	location_source: 'area',
	description: null,
	status: 'reported',
	photo_urls: [],
	created_at: '2026-11-01T16:00:00Z',
	updated_at: '2026-11-01T16:00:00Z',
	expires_at: '2026-11-01T22:00:00Z',
	is_flagged: false,
	is_hidden: false
};

const input: NewReportInput = {
	sessionId: 's1',
	source: 'web',
	issueType: 'power_outage',
	island: 'New Providence',
	area: 'Cable Beach',
	attribution: { channel: 'search', detail: 'google.com' }
};

/** from('reports').insert(row).select('*').single() → each queued result in turn. */
function mockInserts(results: Array<{ data: unknown; error: unknown }>) {
	const inserted: Array<Record<string, unknown>> = [];
	from.mockImplementation(() => ({
		insert: (row: Record<string, unknown>) => {
			inserted.push({ ...row });
			const result = results.shift()!;
			return { select: () => ({ single: async () => result }) };
		}
	}));
	return inserted;
}

let provider: SupabaseProvider;

beforeEach(() => {
	rpc.mockReset();
	from.mockReset();
	rpc.mockResolvedValue({ data: null, error: null }); // link_report_to_cluster: no event
	provider = new SupabaseProvider('https://project.supabase.co', 'service-role-key');
});

describe('SupabaseProvider.createReport attribution', () => {
	it('stores the channel and source label with the report', async () => {
		const inserted = mockInserts([{ data: ROW, error: null }]);
		await provider.createReport(input);
		expect(inserted).toHaveLength(1);
		expect(inserted[0]).toMatchObject({ acq_channel: 'search', acq_detail: 'google.com' });
	});

	it('still files the report when migration 0018 is not applied yet', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const inserted = mockInserts([
			{
				data: null,
				error: {
					code: 'PGRST204',
					message: "Could not find the 'acq_channel' column of 'reports' in the schema cache"
				}
			},
			{ data: ROW, error: null }
		]);
		const { report } = await provider.createReport(input);
		expect(report.id).toBe('r1');
		expect(inserted).toHaveLength(2);
		expect(inserted[1]).not.toHaveProperty('acq_channel');
		expect(inserted[1]).not.toHaveProperty('acq_detail');
		warn.mockRestore();
	});

	it('does not swallow unrelated insert errors', async () => {
		mockInserts([{ data: null, error: { code: '23514', message: 'violates check constraint' } }]);
		await expect(provider.createReport(input)).rejects.toThrow(/createReport/);
	});

	it('credits WhatsApp bot reports without the client saying so', async () => {
		const inserted = mockInserts([{ data: ROW, error: null }]);
		await provider.createReport({ ...input, source: 'whatsapp', attribution: undefined });
		expect(inserted[0]).toMatchObject({ acq_channel: 'whatsapp', acq_detail: 'bot' });
	});
});
