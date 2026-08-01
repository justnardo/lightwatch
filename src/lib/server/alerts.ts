/**
 * Area alerts — "follow my area" notifications over WhatsApp.
 *
 * Followers get at most three messages per outage event, driven by cluster
 * status transitions:
 *   verified          → the outage was confirmed by enough distinct reporters
 *   possibly_restored → reports went quiet; asks "is your power back?" and
 *                       the reply feeds straight back into the data
 *   resolved          → confirmed restored
 *
 * Transitions are detected by each provider (TS snapshot-compare in demo,
 * a Postgres trigger in Supabase) and land in an outbox; drainAlerts() sends
 * them. Delivery is at-most-once per (event, follower, kind) — the enqueue
 * side deduplicates — so status flapping never spams anyone.
 */

import type { AlertKind, AreaAlert, EventStatus } from '$lib/types';
import type { DataProvider } from './data/provider';
import { PUSH_PHONE_PREFIX, sendPushAlert } from './push';

/**
 * Which alert (if any) a status change triggers. Mirrors the
 * enqueue_area_alerts() trigger in supabase/migrations/0006_area_alerts.sql —
 * keep the two in sync.
 *
 * possibly_restored/resolved only fire for events that were verified: a
 * 1–2 reporter cluster fading away is noise nobody asked to hear about.
 */
export function alertKindFor(prev: EventStatus | undefined, next: EventStatus): AlertKind | null {
	if (prev === undefined || prev === next) return null;
	if (next === 'active') return 'verified';
	if (next === 'possibly_restored' && prev === 'active') return 'possibly_restored';
	if (next === 'resolved' && (prev === 'active' || prev === 'possibly_restored')) {
		return 'resolved';
	}
	return null;
}

const STOP_LINE = 'Reply STOP to stop area updates.';

export function alertText(alert: AreaAlert): string {
	switch (alert.kind) {
		case 'verified':
			return (
				`⚡ LightWatch242 update for *${alert.area}*, ${alert.island}: ` +
				`the outage is now a VERIFIED cluster — multiple neighbours have confirmed it.\n\n${STOP_LINE}`
			);
		case 'possibly_restored':
			return (
				`🔌 LightWatch242 update for *${alert.area}*, ${alert.island}: ` +
				`reports have gone quiet — power may be back on.\n\nIs your power back?\n` +
				`1. Yes, it's back\n2. No, still out\n\n${STOP_LINE}`
			);
		case 'resolved':
			return (
				`✅ LightWatch242 update for *${alert.area}*, ${alert.island}: ` +
				`the outage has been marked restored.\n\n${STOP_LINE}`
			);
		case 'moderator_update':
			return (
				`📣 Update on the *${alert.area}*, ${alert.island} outage from LightWatch242:\n` +
				`${alert.note ?? ''}\n\n${STOP_LINE}`
			);
	}
}

/**
 * Send every queued alert. Called after writes and maintenance passes —
 * cheap when the outbox is empty. A possibly_restored alert also arms a
 * confirm_restore WhatsApp session (unless the person is mid-conversation)
 * so their 1/2 reply is understood.
 */
export async function drainAlerts(
	provider: DataProvider,
	send: (phone: string, text: string) => Promise<void>,
	sendPush: (provider: DataProvider, alert: AreaAlert) => Promise<void> = sendPushAlert
): Promise<number> {
	const pending = await provider.takePendingAlerts(50);
	for (const alert of pending) {
		// `push:` followers are browsers, not WhatsApp numbers — route them to
		// web push, and skip the WhatsApp-only reply mechanics below.
		const isPushDevice = alert.phone.startsWith(PUSH_PHONE_PREFIX);
		try {
			if (isPushDevice) {
				await sendPush(provider, alert);
			} else {
				await send(alert.phone, alertText(alert));
			}
		} catch (err) {
			// Transient failure — put it back for the next drain rather than
			// silently dropping the notification. Requeue is attempt-bounded so
			// a permanently broken destination can't loop forever.
			console.error(`[alerts] send to ${alert.phone} failed, requeueing:`, err);
			try {
				await provider.requeueAlert(alert.id);
			} catch (requeueErr) {
				console.error(`[alerts] requeue of ${alert.id} failed:`, requeueErr);
			}
			continue;
		}
		if (!isPushDevice && alert.kind === 'possibly_restored') {
			const existing = await provider.getWhatsAppSession(alert.phone);
			if (!existing) {
				await provider.saveWhatsAppSession({
					phoneNumber: alert.phone,
					currentStep: 'confirm_restore',
					draftReport: {
						island: alert.island,
						area: alert.area,
						issueType: alert.issueType ?? 'power_outage'
					},
					lastMessageAt: new Date().toISOString()
				});
			}
		}
	}
	return pending.length;
}
