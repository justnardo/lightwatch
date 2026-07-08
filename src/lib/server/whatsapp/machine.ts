/**
 * WhatsApp reporting state machine — menu-driven on purpose.
 *
 * Per the architecture's agent-safety rules this flow is a structured state
 * machine, not an LLM: cost is predictable, abuse is cheap to absorb, and
 * the only thing a hostile user can do is file a report that gets moderated.
 * Conversation state lives in the provider (whatsapp_sessions), so the flow
 * is transport-agnostic — the webhook route just passes phone + text in and
 * sends the reply back out.
 *
 * Flow: idle → island → area → issue → still_out → note → done
 */

import { ISLANDS, ISSUE_TYPES, VERIFY_THRESHOLD } from '$lib/constants';
import type { DataProvider } from '$lib/server/data/provider';
import { redactContactInfo } from '$lib/server/validate';
import type { IssueType, WhatsAppSession } from '$lib/types';

export interface WaReply {
	text: string;
}

const ISSUE_MENU_ORDER: IssueType[] = [
	'power_outage',
	'flickering_power',
	'low_voltage',
	'broken_streetlight',
	'appliance_damage',
	'grid_issue'
];

const GREETING =
	'👋 Welcome to LightWatch242 — community outage reporting for The Bahamas.\n' +
	'(We are not BPL. For emergencies call BPL 302-1800 or 919.)\n\n';

function islandMenu(): string {
	const top = ISLANDS.slice(0, 6)
		.map((island, i) => `${i + 1}. ${island}`)
		.join('\n');
	return `Which island are you on?\n${top}\n\nReply with a number, or type your island's name.`;
}

function issueMenu(): string {
	const lines = ISSUE_MENU_ORDER.map(
		(t, i) => `${i + 1}. ${ISSUE_TYPES[t].icon} ${ISSUE_TYPES[t].label}`
	).join('\n');
	return `What issue are you reporting?\n${lines}\n\nReply with a number.`;
}

function matchIsland(text: string): string | null {
	const trimmed = text.trim();
	const num = Number.parseInt(trimmed, 10);
	if (Number.isInteger(num) && num >= 1 && num <= 6) return ISLANDS[num - 1];
	const lower = trimmed.toLowerCase();
	return ISLANDS.find((i) => i.toLowerCase() === lower) ?? null;
}

function matchIssue(text: string): IssueType | null {
	const num = Number.parseInt(text.trim(), 10);
	if (Number.isInteger(num) && num >= 1 && num <= ISSUE_MENU_ORDER.length) {
		return ISSUE_MENU_ORDER[num - 1];
	}
	const lower = text.trim().toLowerCase();
	const byLabel = ISSUE_MENU_ORDER.find((t) => ISSUE_TYPES[t].label.toLowerCase() === lower);
	return byLabel ?? null;
}

function isSkip(text: string): boolean {
	return /^(skip|no|none|nothing)$/i.test(text.trim());
}

async function fileReport(
	provider: DataProvider,
	phone: string,
	draft: Record<string, unknown>
): Promise<string> {
	const issueType = draft.issueType as IssueType;
	const restored = draft.stillOut === false;
	const noteParts: string[] = [];
	if (restored) noteParts.push('[Power restored]');
	if (typeof draft.note === 'string' && draft.note.length > 0) noteParts.push(draft.note);

	const { event } = await provider.createReport({
		sessionId: `wa:${phone}`,
		source: 'whatsapp',
		issueType,
		island: draft.island as string,
		area: draft.area as string,
		description: noteParts.length > 0 ? redactContactInfo(noteParts.join(' ')) : null
	});
	await provider.clearWhatsAppSession(phone);

	let outro: string;
	if (event && event.status === 'active') {
		outro = `🔶 Your area *${event.area}* is a VERIFIED outage cluster (${event.uniqueReporterCount} reporters) and is pulsing on the live map.`;
	} else if (event && event.uniqueReporterCount > 1) {
		const remaining = VERIFY_THRESHOLD - event.uniqueReporterCount;
		outro = `${event.uniqueReporterCount} people have reported this so far — ${remaining} more ${remaining === 1 ? 'report' : 'reports'} nearby will mark it verified.`;
	} else {
		outro =
			'If more people report nearby, your area may show as a verified outage cluster.';
	}

	const damageNote =
		issueType === 'appliance_damage'
			? '\n\n📄 Keep the damaged appliance, receipts, and any repair estimates — do not discard anything before inspection. A guided claim helper is coming soon.'
			: '';

	return `✅ Thanks! Your report has been added to LightWatch242.\n${outro}${damageNote}`;
}

export async function handleInbound(
	provider: DataProvider,
	phone: string,
	text: string
): Promise<WaReply> {
	const trimmed = text.trim().slice(0, 500);

	if (/^(cancel|stop|restart|reset)$/i.test(trimmed)) {
		await provider.clearWhatsAppSession(phone);
		return {
			text: 'Cancelled. Message us anytime to file a new report. 👍'
		};
	}

	let session = await provider.getWhatsAppSession(phone);
	if (!session) {
		session = {
			phoneNumber: phone,
			currentStep: 'island',
			draftReport: {},
			lastMessageAt: new Date().toISOString()
		};
		await provider.saveWhatsAppSession(session);
		return { text: GREETING + islandMenu() };
	}

	session.lastMessageAt = new Date().toISOString();

	const advance = async (step: string, patch: Record<string, unknown> = {}): Promise<void> => {
		session!.currentStep = step;
		session!.draftReport = { ...session!.draftReport, ...patch };
		await provider.saveWhatsAppSession(session!);
	};

	switch (session.currentStep) {
		case 'island': {
			const island = matchIsland(trimmed);
			if (!island) {
				await advance('island');
				return {
					text: `Sorry, I didn't catch that. ${islandMenu()}`
				};
			}
			await advance('area', { island });
			return {
				text: 'What area are you reporting from? (e.g. Pinewood Gardens, Carmichael, Fox Hill)'
			};
		}

		case 'area': {
			if (trimmed.length === 0 || trimmed.length > 80) {
				await advance('area');
				return { text: 'Please type the area or neighbourhood name (up to 80 characters).' };
			}
			await advance('issue', { area: trimmed });
			return { text: issueMenu() };
		}

		case 'issue': {
			const issueType = matchIssue(trimmed);
			if (!issueType) {
				await advance('issue');
				return { text: `Please reply with a number from the list.\n\n${issueMenu()}` };
			}
			if (issueType === 'broken_streetlight' || issueType === 'appliance_damage') {
				await advance('note', { issueType });
				return {
					text:
						issueType === 'appliance_damage'
							? 'Sorry that happened. What was damaged, and when? You can also send a photo or note — or reply "skip". (Reports are public — no house numbers or phone numbers please.)'
							: 'Got it. Want to add a photo or note (e.g. which corner or pole)? Reply "skip" to finish. (Reports are public — no house numbers or phone numbers please.)'
				};
			}
			await advance('still_out', { issueType });
			return {
				text: 'Is the power still off?\n1. Yes, still off\n2. Restored now\n3. Not sure'
			};
		}

		case 'still_out': {
			const n = Number.parseInt(trimmed, 10);
			if (![1, 2, 3].includes(n)) {
				await advance('still_out');
				return {
					text: 'Please choose one of:\n1. Yes, still off\n2. Restored now\n3. Not sure'
				};
			}
			await advance('note', { stillOut: n !== 2 });
			return {
				text: 'Almost done. Add a photo or note if you like — or reply "skip". (Reports are public — no house numbers or phone numbers please.)'
			};
		}

		case 'note': {
			const note = isSkip(trimmed) ? '' : trimmed;
			const confirmation = await fileReport(provider, phone, {
				...session.draftReport,
				note
			});
			return { text: confirmation };
		}

		default: {
			await provider.clearWhatsAppSession(phone);
			return { text: GREETING + islandMenu() };
		}
	}
}
