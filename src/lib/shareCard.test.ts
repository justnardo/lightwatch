import { describe, expect, it } from 'vitest';
import { shareCardFor, SQUARE_CARD, WIDE_CARD } from './shareCard';

// Real User-Agent strings, so a change in matching that would break a live
// crawler fails here rather than in someone's WhatsApp thread.
const WHATSAPP = [
	'WhatsApp/2.23.20.0 A',
	'WhatsApp/2.19.81 A',
	'WhatsApp/2.21.20.19 i',
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 WhatsApp/2.2402.7'
];

const NOT_WHATSAPP = [
	'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
	'Twitterbot/1.0',
	'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
	'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
	'TelegramBot (like TwitterBot)',
	'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
	'Googlebot/2.1 (+http://www.google.com/bot.html)'
];

describe('shareCardFor', () => {
	it('gives WhatsApp the square card, which survives its 1:1 compact crop', () => {
		for (const ua of WHATSAPP) {
			expect(shareCardFor(ua), ua).toBe(SQUARE_CARD);
		}
	});

	it('gives every other crawler and real browsers the wide card', () => {
		for (const ua of NOT_WHATSAPP) {
			expect(shareCardFor(ua), ua).toBe(WIDE_CARD);
		}
	});

	it('falls back to the wide card when there is no User-Agent at all', () => {
		expect(shareCardFor(null)).toBe(WIDE_CARD);
		expect(shareCardFor(undefined)).toBe(WIDE_CARD);
		expect(shareCardFor('')).toBe(WIDE_CARD);
	});

	it('matches case-insensitively, since the casing is not contractual', () => {
		expect(shareCardFor('whatsapp/2.0')).toBe(SQUARE_CARD);
		expect(shareCardFor('WHATSAPP/2.0')).toBe(SQUARE_CARD);
	});

	it('declares dimensions that match the real files', () => {
		// og:image:width/height must describe the bytes actually served, or a
		// crawler can lay out the wrong box and drop the image.
		expect([WIDE_CARD.width, WIDE_CARD.height]).toEqual([1200, 630]);
		expect([SQUARE_CARD.width, SQUARE_CARD.height]).toEqual([1080, 1080]);
		expect(SQUARE_CARD.width / SQUARE_CARD.height).toBe(1);
	});
});
