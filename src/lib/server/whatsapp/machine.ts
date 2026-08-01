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
 * Flow: idle → island → area → issue → still_out → note → offer_follow → done
 *
 * Two extra steps exist outside the reporting flow:
 *   offer_follow    — after filing, "Reply YES for updates" (area alerts)
 *   confirm_restore — armed when a possibly_restored alert is sent; the
 *                     1/2 reply feeds back into the data (2 = still out
 *                     files a fresh report and revives the cluster)
 * STOP unsubscribes from all area alerts; cancel/restart only reset the flow.
 */

import {
	areasForIsland,
	ISLANDS,
	islandsWithArea,
	ISSUE_TYPES,
	knownArea,
	RESTORED_PREFIX,
	VERIFY_THRESHOLD
} from '$lib/constants';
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

/**
 * Areas are matched against the chosen island's curated list, so a Nassau
 * neighbourhood can never be filed under Grand Bahama over WhatsApp either.
 * Short island lists are offered as a numbered menu; New Providence has far
 * too many areas for one message, so there we prompt and match on the name.
 */
const AREA_MENU_MAX = 12;

function areaMenu(island: string): string {
	const areas = areasForIsland(island);
	if (areas.length === 0) return `What area of ${island} are you reporting from?`;
	if (areas.length <= AREA_MENU_MAX) {
		const lines = areas.map((a, i) => `${i + 1}. ${a}`).join('\n');
		return `Which area of ${island}?\n${lines}\n\nReply with a number, or type the name.`;
	}
	return `What area of ${island} are you reporting from? (e.g. ${areas.slice(0, 3).join(', ')})\n\nType the area name and I'll match it.`;
}

/** Resolve a reply to a canonical area on this island, or null. */
function matchArea(island: string, text: string): string | null {
	const areas = areasForIsland(island);
	const trimmed = text.trim();
	if (areas.length === 0) return null;
	if (areas.length <= AREA_MENU_MAX) {
		const num = Number.parseInt(trimmed, 10);
		if (Number.isInteger(num) && num >= 1 && num <= areas.length) return areas[num - 1];
	}
	const exact = knownArea(island, trimmed);
	if (exact) return exact;
	// Forgive partial names ("pinewood" → "Pinewood Gardens") only when the
	// match is unambiguous, so we never silently file the wrong area.
	const lower = trimmed.toLowerCase();
	if (lower.length < 3) return null;
	const partial = areas.filter((a) => a.toLowerCase().includes(lower));
	return partial.length === 1 ? partial[0] : null;
}

function isSkip(text: string): boolean {
	return /^(skip|no|none|nothing)$/i.test(text.trim());
}

async function fileReport(
	provider: DataProvider,
	phone: string,
	draft: Record<string, unknown>,
	siteUrl?: string
): Promise<string> {
	const issueType = draft.issueType as IssueType;
	const island = draft.island as string;
	const area = draft.area as string;
	const restored = draft.stillOut === false;
	const noteParts: string[] = [];
	if (restored) noteParts.push(RESTORED_PREFIX);
	if (typeof draft.note === 'string' && draft.note.length > 0) noteParts.push(draft.note);

	const { event } = await provider.createReport({
		sessionId: `wa:${phone}`,
		source: 'whatsapp',
		issueType,
		island,
		area,
		description: noteParts.length > 0 ? redactContactInfo(noteParts.join(' ')) : null
	});

	// Offer area alerts once — repeat reporters who already follow skip it.
	let followOffer = '';
	if (await provider.isFollowing(phone, island, area)) {
		await provider.clearWhatsAppSession(phone);
	} else {
		await provider.saveWhatsAppSession({
			phoneNumber: phone,
			currentStep: 'offer_follow',
			draftReport: { island, area },
			lastMessageAt: new Date().toISOString()
		});
		followOffer = `\n\n🔔 Want updates for *${area}*? Reply YES and I'll message you when the outage is verified and when power looks restored. Reply STOP anytime to opt out.`;
	}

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

	// Every confirmation carries a link back to the live map so reporters can
	// see their area — and forward the message with a working link in it.
	const mapLink = siteUrl ? `\n\n🗺️ See the live map: ${siteUrl}/?utm_source=whatsapp_bot` : '';

	return `✅ Thanks! Your report has been added to LightWatch242.\n${outro}${damageNote}${mapLink}${followOffer}`;
}

export async function handleInbound(
	provider: DataProvider,
	phone: string,
	text: string,
	siteUrl?: string
): Promise<WaReply> {
	const trimmed = text.trim().slice(0, 500);

	if (/^(stop|unsubscribe)$/i.test(trimmed)) {
		await provider.unfollowAll(phone);
		await provider.clearWhatsAppSession(phone);
		return {
			text: "You've been unsubscribed from all area updates and won't hear from us unless you message first. Reply anytime to file a new report. 👍"
		};
	}

	if (/^(cancel|restart|reset)$/i.test(trimmed)) {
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
			return { text: areaMenu(island) };
		}

		case 'area': {
			const island = (session.draftReport?.island as string) ?? '';
			const area = matchArea(island, trimmed);
			if (!area) {
				await advance('area');
				const elsewhere = islandsWithArea(trimmed).filter((i) => i !== island);
				if (elsewhere.length > 0) {
					return {
						text: `${trimmed.trim()} is in ${elsewhere.join(' / ')}, not ${island}. Reply *restart* to change island, or tell me an area on ${island}.\n\n${areaMenu(island)}`
					};
				}
				return { text: `I don't have that area for ${island}.\n\n${areaMenu(island)}` };
			}
			await advance('issue', { area });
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
			const confirmation = await fileReport(
				provider,
				phone,
				{
					...session.draftReport,
					note
				},
				siteUrl
			);
			return { text: confirmation };
		}

		case 'offer_follow': {
			const island = session.draftReport.island as string;
			const area = session.draftReport.area as string;
			if (/^(yes|y|follow|ok)$/i.test(trimmed)) {
				await provider.followArea(phone, island, area);
				await provider.clearWhatsAppSession(phone);
				return {
					text: `🔔 You're following *${area}*, ${island}. I'll message you when the outage is verified and when power looks restored. Reply STOP anytime to opt out.`
				};
			}
			if (isSkip(trimmed)) {
				await provider.clearWhatsAppSession(phone);
				return { text: 'No problem 👍 Message us anytime to file a new report.' };
			}
			// Anything else: treat it as the start of a fresh conversation.
			session.currentStep = 'island';
			session.draftReport = {};
			await provider.saveWhatsAppSession(session);
			return { text: GREETING + islandMenu() };
		}

		case 'confirm_restore': {
			const island = session.draftReport.island as string;
			const area = session.draftReport.area as string;
			if (trimmed === '1') {
				await provider.clearWhatsAppSession(phone);
				return {
					text: `Great news! ⚡ Thanks for confirming — if reports for *${area}* stay quiet, the outage will be marked restored shortly.`
				};
			}
			if (trimmed === '2') {
				// Still out: file a fresh report so the cluster stays alive and
				// the map reflects reality.
				const confirmation = await fileReport(
					provider,
					phone,
					{
						island,
						area,
						issueType: session.draftReport.issueType ?? 'power_outage',
						stillOut: true,
						note: ''
					},
					siteUrl
				);
				return { text: confirmation };
			}
			session.currentStep = 'island';
			session.draftReport = {};
			await provider.saveWhatsAppSession(session);
			return { text: GREETING + islandMenu() };
		}

		default: {
			await provider.clearWhatsAppSession(phone);
			return { text: GREETING + islandMenu() };
		}
	}
}
