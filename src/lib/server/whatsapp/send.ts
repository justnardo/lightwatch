/**
 * Outbound WhatsApp text via the Cloud API. Shared by the webhook route
 * (conversation replies) and the area-alert drain (proactive updates).
 * Without credentials configured, messages are logged to the server console
 * so the whole flow stays testable in demo mode.
 */

import { env } from '$env/dynamic/private';

export async function sendWhatsAppText(phone: string, body: string): Promise<void> {
	const token = env.WHATSAPP_TOKEN;
	const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID;
	if (!token || !phoneNumberId) {
		console.log(`[whatsapp demo] → ${phone}:\n${body}\n`);
		return;
	}
	const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
		method: 'POST',
		headers: {
			authorization: `Bearer ${token}`,
			'content-type': 'application/json'
		},
		body: JSON.stringify({
			messaging_product: 'whatsapp',
			to: phone,
			type: 'text',
			text: { body }
		})
	});
	if (!res.ok) {
		console.error(`[whatsapp] send failed (${res.status}): ${await res.text()}`);
	}
}
