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
	const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
	const email = typeof body.email === 'string' ? body.email.trim().slice(0, 150) : '';
	const topic = typeof body.topic === 'string' && TOPICS.includes(body.topic) ? body.topic : 'general';
	const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';

	if (name.length === 0) {
		return json({ ok: false, error: 'Please tell us your name.' }, { status: 400 });
	}
	// Accept local and international formats: digits with optional +, spaces, dashes, parens.
	const phoneDigits = phone.replace(/\D/g, '');
	if (phoneDigits.length < 7 || phoneDigits.length > 15 || !/^[+()\-\s\d.]+$/.test(phone)) {
		return json(
			{ ok: false, error: 'Please enter a valid phone number (e.g. 242-555-1234).' },
			{ status: 400 }
		);
	}
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		return json(
			{ ok: false, error: 'Please enter a valid email address.' },
			{ status: 400 }
		);
	}
	if (message.length < 10) {
		return json(
			{ ok: false, error: 'Please write a message (at least 10 characters).' },
			{ status: 400 }
		);
	}

	const provider = await getProvider();
	await provider.saveContactMessage({ name, phone, email, topic, message });

	recent.push(now);
	submissionLog.set(sessionId, recent);
	return json({ ok: true });
};
