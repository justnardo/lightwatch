import { describe, expect, it } from 'vitest';
import { DemoProvider } from './data/demo';
import { alertKindFor, alertText, drainAlerts } from './alerts';
import { pushPayload } from './push';
import type { AreaAlert, EventStatus } from '$lib/types';

describe('alertKindFor', () => {
	it('fires verified whenever an event becomes active', () => {
		expect(alertKindFor('monitoring', 'active')).toBe('verified');
		expect(alertKindFor('possibly_restored', 'active')).toBe('verified');
	});

	it('fires possibly_restored/resolved only for events that were verified', () => {
		expect(alertKindFor('active', 'possibly_restored')).toBe('possibly_restored');
		expect(alertKindFor('monitoring', 'possibly_restored')).toBeNull();
		expect(alertKindFor('active', 'resolved')).toBe('resolved');
		expect(alertKindFor('possibly_restored', 'resolved')).toBe('resolved');
		expect(alertKindFor('monitoring', 'resolved')).toBeNull();
	});

	it('is silent for no-ops, new events, and expiry', () => {
		const statuses: EventStatus[] = ['active', 'monitoring', 'possibly_restored', 'resolved'];
		for (const s of statuses) expect(alertKindFor(s, s)).toBeNull();
		expect(alertKindFor(undefined, 'monitoring')).toBeNull();
		expect(alertKindFor('monitoring', 'expired')).toBeNull();
		expect(alertKindFor('possibly_restored', 'expired')).toBeNull();
	});
});

function makeAlert(kind: AreaAlert['kind']): AreaAlert {
	return {
		id: 'a1',
		eventId: 'e1',
		phone: '12425550000',
		island: 'New Providence',
		area: 'Winton',
		kind,
		issueType: 'power_outage',
		note: kind === 'moderator_update' ? 'Crews on site.' : null,
		createdAt: new Date().toISOString(),
		sentAt: null
	};
}

describe('alertText', () => {
	it('names the area and always offers STOP', () => {
		for (const kind of ['verified', 'possibly_restored', 'resolved'] as const) {
			const text = alertText(makeAlert(kind));
			expect(text).toContain('Winton');
			expect(text).toContain('STOP');
		}
	});

	it('possibly_restored asks the 1/2 confirmation question', () => {
		const text = alertText(makeAlert('possibly_restored'));
		expect(text).toContain('1. Yes');
		expect(text).toContain('2. No');
	});

	it('moderator_update relays the note text', () => {
		const text = alertText(makeAlert('moderator_update'));
		expect(text).toContain('Crews on site.');
		expect(text).toContain('Winton');
		expect(text).toContain('STOP');
	});
});

describe('pushPayload', () => {
	it('links every notification to the area page with utm tagging', () => {
		for (const kind of ['verified', 'possibly_restored', 'resolved', 'moderator_update'] as const) {
			const payload = pushPayload(makeAlert(kind));
			expect(payload.url).toContain('/outage/new-providence/winton');
			expect(payload.url).toContain('utm_source=push');
			expect(payload.tag).toBe('lw-e1');
			expect(payload.title.length).toBeGreaterThan(0);
		}
	});

	it('moderator_update carries the note as the body', () => {
		expect(pushPayload(makeAlert('moderator_update')).body).toBe('Crews on site.');
	});
});

describe('drainAlerts', () => {
	const winton = {
		source: 'web' as const,
		issueType: 'power_outage' as const,
		island: 'New Providence',
		area: 'Winton'
	};

	async function verifiedWintonCluster(provider: DemoProvider): Promise<string> {
		await provider.createReport({ ...winton, sessionId: 'a' });
		await provider.createReport({ ...winton, sessionId: 'b' });
		await provider.createReport({ ...winton, sessionId: 'c' });
		const events = await provider.listOutageEvents();
		return events.find((e) => e.area === 'Winton')!.id;
	}

	it('sends each queued alert exactly once', async () => {
		const provider = new DemoProvider();
		await provider.followArea('12425550010', 'New Providence', 'Winton');
		await verifiedWintonCluster(provider);

		const sent: Array<{ phone: string; text: string }> = [];
		const send = async (phone: string, text: string) => void sent.push({ phone, text });

		expect(await drainAlerts(provider, send)).toBe(1);
		expect(sent[0].phone).toBe('12425550010');
		expect(sent[0].text).toContain('VERIFIED');
		expect(await drainAlerts(provider, send)).toBe(0);
	});

	it('routes push: followers to the push sender and never to WhatsApp', async () => {
		const provider = new DemoProvider();
		await provider.followArea('12425550020', 'New Providence', 'Winton');
		await provider.followArea('push:abc123', 'New Providence', 'Winton');
		await verifiedWintonCluster(provider);

		const waSent: string[] = [];
		const pushSent: AreaAlert[] = [];
		const sent = await drainAlerts(
			provider,
			async (phone) => void waSent.push(phone),
			async (_p, alert) => void pushSent.push(alert)
		);

		expect(sent).toBe(2);
		expect(waSent).toEqual(['12425550020']);
		expect(pushSent).toHaveLength(1);
		expect(pushSent[0].phone).toBe('push:abc123');
		expect(pushSent[0].kind).toBe('verified');
	});

	it('never arms a WhatsApp confirm_restore session for a push device', async () => {
		const provider = new DemoProvider();
		await provider.followArea('push:def456', 'New Providence', 'Winton');
		const eventId = await verifiedWintonCluster(provider);
		await drainAlerts(provider, async () => {}, async () => {}); // consume 'verified'

		const events = await provider.listOutageEvents();
		events.find((e) => e.id === eventId)!.lastReportedAt = new Date(
			Date.now() - 4 * 3600_000
		).toISOString();
		await provider.runMaintenance();

		const pushSent: AreaAlert[] = [];
		await drainAlerts(provider, async () => {}, async (_p, alert) => void pushSent.push(alert));
		expect(pushSent[0]?.kind).toBe('possibly_restored');
		expect(await provider.getWhatsAppSession('push:def456')).toBeNull();
	});

	it('arms a confirm_restore session for possibly_restored, without clobbering a live conversation', async () => {
		const provider = new DemoProvider();
		await provider.followArea('12425550011', 'New Providence', 'Winton');
		await provider.followArea('12425550012', 'New Providence', 'Winton');
		const eventId = await verifiedWintonCluster(provider);
		await drainAlerts(provider, async () => {}); // consume 'verified'

		// 011 is mid-report; 012 is idle.
		await provider.saveWhatsAppSession({
			phoneNumber: '12425550011',
			currentStep: 'area',
			draftReport: { island: 'Andros' },
			lastMessageAt: new Date().toISOString()
		});

		const events = await provider.listOutageEvents();
		events.find((e) => e.id === eventId)!.lastReportedAt = new Date(
			Date.now() - 4 * 3600_000
		).toISOString();
		await provider.runMaintenance();
		await drainAlerts(provider, async () => {});

		const busy = await provider.getWhatsAppSession('12425550011');
		expect(busy?.currentStep).toBe('area'); // untouched
		const idle = await provider.getWhatsAppSession('12425550012');
		expect(idle?.currentStep).toBe('confirm_restore');
		expect(idle?.draftReport.area).toBe('Winton');
		expect(idle?.draftReport.issueType).toBe('power_outage');
	});
});
