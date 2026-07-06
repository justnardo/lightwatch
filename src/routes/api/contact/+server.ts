import { json } from '@sveltejs/kit';
import { getProvider } from '$lib/server/data/provider';
import { getSessionId } from '$lib/server/session';
import type { RequestHandler } from './$types';

const TOPICS = ['general', 'report_problem', 'partnership', 'media', 'other'];
const MAX_PER_HOUR = 3;

/** Sliding-window contact counter per session (in-memory; per-instance). */
const submissionLog = new Map<string, number[]>();

export const POST: RequestHandler = async ({ request, cookies }) => {
	const sessionId = getSessionId(cookies);
	const now = Date.now();
	const recent = (submissionLog.get(sessionId) ?? []).filter((t) => t >= now - 3600_000);
	if (recent.length >= MAX_PER_HOUR) {
		return json(
			{ ok: false, error: 'Too many messages — please try again in an hour.' },
			{ status: 429 }
		);
	}

	let body: Record<string, unknown>;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid request.' }, { status: 400 });
	}

	const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
	const email = typeof body.email === 'string' ? body.email.trim().slice(0, 150) : '';
	const topic = typeof body.topic === 'string' && TOPICS.includes(body.topic) ? body.topic : 'general';
	const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';

	if (name.length === 0) {
		return json({ ok: false, error: 'Please tell us your name.' }, { status: 400 });
	}
	if (email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		return json({ ok: false, error: 'That email address doesn’t look right.' }, { status: 400 });
	}
	if (message.length < 10) {
		return json(
			{ ok: false, error: 'Please write a message (at least 10 characters).' },
			{ status: 400 }
		);
	}

	const provider = await getProvider();
	await provider.saveContactMessage({ name, email: email || null, topic, message });

	recent.push(now);
	submissionLog.set(sessionId, recent);
	return json({ ok: true });
};
