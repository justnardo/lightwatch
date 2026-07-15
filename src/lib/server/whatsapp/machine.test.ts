import { beforeEach, describe, expect, it } from 'vitest';
import { DemoProvider } from '../data/demo';
import { handleInbound } from './machine';

const PHONE = '12425551234';

async function walk(provider: DemoProvider, messages: string[]): Promise<string[]> {
	const replies: string[] = [];
	for (const message of messages) {
		const reply = await handleInbound(provider, PHONE, message);
		replies.push(reply.text);
	}
	return replies;
}

describe('WhatsApp state machine', () => {
	let provider: DemoProvider;

	beforeEach(() => {
		provider = new DemoProvider();
	});

	it('walks the full happy path and files a report', async () => {
		const replies = await walk(provider, [
			'Power out',
			'1', // island: New Providence
			'Pinewood Gardens',
			'1', // issue: power outage
			'1', // still out: yes
			'skip' // no note
		]);

		expect(replies[0]).toContain('island');
		expect(replies.at(-1)).toMatch(/added to LightWatch/i);

		const admin = await provider.listAdminReports();
		const waReport = admin.find((r) => r.sessionId === `wa:${PHONE}`);
		expect(waReport).toBeDefined();
		expect(waReport!.source).toBe('whatsapp');
		expect(waReport!.issueType).toBe('power_outage');
		expect(waReport!.island).toBe('New Providence');
		expect(waReport!.area).toBe('Pinewood Gardens');
	});

	it('redacts phone numbers from the note (descriptions are public)', async () => {
		await walk(provider, [
			'hi',
			'1',
			'Pinewood Gardens',
			'1',
			'1',
			'Whole street dark, call me at (242) 555-1234'
		]);
		const admin = await provider.listAdminReports();
		const waReport = admin.find((r) => r.sessionId === `wa:${PHONE}`);
		expect(waReport?.description).toBe('Whole street dark, call me at [number removed]');
	});

	it('accepts island names typed as text', async () => {
		await walk(provider, ['hello', 'Grand Bahama', 'Freeport', '5', 'skip']);
		const admin = await provider.listAdminReports();
		const waReport = admin.find((r) => r.sessionId === `wa:${PHONE}`);
		expect(waReport?.island).toBe('Grand Bahama');
		expect(waReport?.issueType).toBe('broken_streetlight');
	});

	it('offers area updates after filing, and YES subscribes', async () => {
		const replies = await walk(provider, ['hi', '1', 'Pinewood Gardens', '1', '1', 'skip']);
		expect(replies.at(-1)).toContain('Reply YES');

		const confirm = await handleInbound(provider, PHONE, 'yes');
		expect(confirm.text).toMatch(/following \*Pinewood Gardens\*/i);
		expect(await provider.isFollowing(PHONE, 'New Providence', 'Pinewood Gardens')).toBe(true);

		// A repeat report for the same area does not re-offer.
		const repeat = await walk(provider, ['hi', '1', 'Pinewood Gardens', '1', '1', 'skip']);
		expect(repeat.at(-1)).not.toContain('Reply YES');
	});

	it('declining the follow offer subscribes nothing', async () => {
		await walk(provider, ['hi', '1', 'Pinewood Gardens', '1', '1', 'skip']);
		const decline = await handleInbound(provider, PHONE, 'no');
		expect(decline.text).toMatch(/no problem/i);
		expect(await provider.isFollowing(PHONE, 'New Providence', 'Pinewood Gardens')).toBe(false);
	});

	it('STOP unsubscribes from all areas', async () => {
		await provider.followArea(PHONE, 'New Providence', 'Pinewood Gardens');
		await provider.followArea(PHONE, 'Exuma', 'George Town');
		const reply = await handleInbound(provider, PHONE, 'STOP');
		expect(reply.text).toMatch(/unsubscribed/i);
		expect(await provider.isFollowing(PHONE, 'New Providence', 'Pinewood Gardens')).toBe(false);
		expect(await provider.isFollowing(PHONE, 'Exuma', 'George Town')).toBe(false);
	});

	it('confirm_restore: "2" files a still-out report, "1" does not', async () => {
		const arm = async () =>
			provider.saveWhatsAppSession({
				phoneNumber: PHONE,
				currentStep: 'confirm_restore',
				draftReport: { island: 'New Providence', area: 'Winton', issueType: 'power_outage' },
				lastMessageAt: new Date().toISOString()
			});

		await arm();
		const stillOut = await handleInbound(provider, PHONE, '2');
		expect(stillOut.text).toMatch(/added to LightWatch/i);
		const admin = await provider.listAdminReports();
		const filed = admin.find((r) => r.sessionId === `wa:${PHONE}` && r.area === 'Winton');
		expect(filed).toBeDefined();
		expect(filed!.description).toBeNull(); // no '[Power restored]' marker

		const countBefore = (await provider.listAdminReports()).length;
		await arm();
		const back = await handleInbound(provider, PHONE, '1');
		expect(back.text).toMatch(/great news/i);
		expect((await provider.listAdminReports()).length).toBe(countBefore);
		expect(await provider.getWhatsAppSession(PHONE)).toBeNull();
	});

	it('re-prompts on invalid menu input without losing progress', async () => {
		const replies = await walk(provider, ['start', '1', 'Carmichael', '99']);
		expect(replies.at(-1)).toMatch(/reply with a number|choose one of/i);
		// Still mid-flow: a valid answer continues from the same step
		// ('2' now selects power_cycling, so the cycling-phrased question follows).
		const next = await handleInbound(provider, PHONE, '2');
		expect(next.text).toMatch(/still going off and on/i);
	});

	it('cancel resets the conversation', async () => {
		await walk(provider, ['start', '1', 'Carmichael']);
		const reply = await handleInbound(provider, PHONE, 'cancel');
		expect(reply.text).toMatch(/cancelled/i);
		const session = await provider.getWhatsAppSession(PHONE);
		expect(session).toBeNull();
	});

	it('notes appliance damage guidance and includes cluster hint after verification', async () => {
		// three unique reporters make Winton a verified cluster
		for (const who of ['a', 'b', 'c']) {
			await provider.createReport({
				sessionId: who,
				source: 'web',
				issueType: 'power_outage',
				island: 'New Providence',
				area: 'Winton'
			});
		}
		const replies = await walk(provider, [
			'hi',
			'1',
			'Winton',
			'1',
			'1',
			'skip'
		]);
		expect(replies.at(-1)).toMatch(/verified/i);
	});

	it('streetlight reports skip the "still off" question', async () => {
		const replies = await walk(provider, ['hi', '1', 'Fox Hill', '5']);
		expect(replies.at(-1)).toMatch(/photo or note|skip/i);
	});

	it('power cycling asks whether it is still happening, and "steady now" is noted', async () => {
		const replies = await walk(provider, [
			'hi',
			'1',
			'Carmichael',
			'2', // issue: power going on & off
			'2', // steady now
			'Went off and on four times, then held'
		]);
		expect(replies.at(-3)).toMatch(/still going off and on/i);
		expect(replies.at(-1)).toMatch(/added to LightWatch/i);

		const admin = await provider.listAdminReports();
		const waReport = admin.find((r) => r.sessionId === `wa:${PHONE}`);
		expect(waReport?.issueType).toBe('power_cycling');
		expect(waReport?.issueFamily).toBe('power_loss');
		expect(waReport?.description).toBe('[Power steady now] Went off and on four times, then held');
	});
});
