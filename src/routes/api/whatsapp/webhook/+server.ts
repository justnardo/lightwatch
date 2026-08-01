/**
 * WhatsApp Cloud API webhook.
 *
 * GET  — Meta's verification handshake (hub.challenge echo).
 * POST — inbound messages → state machine → reply via Graph API.
 *
 * Transport-agnostic by design: all conversation logic lives in
 * $lib/server/whatsapp/machine.ts. To go live, set WHATSAPP_VERIFY_TOKEN,
 * WHATSAPP_TOKEN, and WHATSAPP_PHONE_NUMBER_ID, then point your Meta app's
 * webhook at /api/whatsapp/webhook. Without a token, replies are logged to
 * the server console so the flow is fully testable in demo mode.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { json, text } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { MAX_WA_MESSAGES_PER_HOUR } from '$lib/constants';
import { drainAlerts } from '$lib/server/alerts';
import { getProvider } from '$lib/server/data/provider';
import { handleInbound } from '$lib/server/whatsapp/machine';
import { sendWhatsAppText } from '$lib/server/whatsapp/send';
import type { RequestHandler } from './$types';

/** Sliding-window message counter per phone (in-memory; per-instance). */
const messageLog = new Map<string, number[]>();

function isRateLimited(phone: string): boolean {
	const now = Date.now();
	const windowStart = now - 3600_000;
	const timestamps = (messageLog.get(phone) ?? []).filter((t) => t >= windowStart);
	timestamps.push(now);
	messageLog.set(phone, timestamps);
	return timestamps.length > MAX_WA_MESSAGES_PER_HOUR;
}

export const GET: RequestHandler = async ({ url }) => {
	const mode = url.searchParams.get('hub.mode');
	const token = url.searchParams.get('hub.verify_token');
	const challenge = url.searchParams.get('hub.challenge');
	if (mode === 'subscribe' && token && token === env.WHATSAPP_VERIFY_TOKEN) {
		return text(challenge ?? '');
	}
	return json({ ok: false, error: 'Verification failed.' }, { status: 403 });
};

interface CloudApiMessage {
	from?: string;
	type?: string;
	text?: { body?: string };
}

function extractMessages(payload: unknown): CloudApiMessage[] {
	const out: CloudApiMessage[] = [];
	const entries = (payload as { entry?: unknown[] })?.entry ?? [];
	for (const entry of entries) {
		const changes = (entry as { changes?: unknown[] })?.changes ?? [];
		for (const change of changes) {
			const messages =
				(change as { value?: { messages?: CloudApiMessage[] } })?.value?.messages ?? [];
			out.push(...messages);
		}
	}
	return out;
}

/**
 * Meta signs every webhook delivery: X-Hub-Signature-256 is an HMAC-SHA256 of
 * the raw body keyed with the app secret. Without this check anyone who knows
 * the URL can forge inbound messages — spoofing reporters, minting fake
 * "verified" clusters, and unsubscribing real followers. Fails closed: no
 * WHATSAPP_APP_SECRET configured means no POST is accepted at all.
 */
function verifySignature(rawBody: string, header: string | null): boolean {
	const secret = env.WHATSAPP_APP_SECRET;
	if (!secret || !header?.startsWith('sha256=')) return false;
	const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
	const got = Buffer.from(header.slice('sha256='.length));
	const want = Buffer.from(expected);
	return got.length === want.length && timingSafeEqual(got, want);
}

export const POST: RequestHandler = async ({ request, url }) => {
	let payload: unknown;
	try {
		const rawBody = await request.text();
		if (!verifySignature(rawBody, request.headers.get('x-hub-signature-256'))) {
			return json({ ok: false, error: 'Invalid signature.' }, { status: 401 });
		}
		payload = JSON.parse(rawBody);
	} catch {
		return json({ ok: false }, { status: 400 });
	}

	const provider = await getProvider();

	for (const message of extractMessages(payload)) {
		const phone = message.from;
		if (!phone) continue;
		// Only text messages drive the menu flow for now; media arrives in Phase 2.
		const body = message.type === 'text' ? (message.text?.body ?? '') : '';
		if (!body) continue;
		if (isRateLimited(phone)) continue;

		try {
			const reply = await handleInbound(provider, phone, body, url.origin);
			await sendWhatsAppText(phone, reply.text);
		} catch (error) {
			console.error('[whatsapp] handler error:', error);
		}
	}

	// A reply can verify a cluster — deliver any alerts it produced right away.
	try {
		await drainAlerts(provider, sendWhatsAppText);
	} catch (error) {
		console.error('[alerts] drain failed:', error);
	}

	// Always 200 so Meta doesn't retry-storm the endpoint.
	return json({ ok: true });
};
