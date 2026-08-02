/**
 * Which share card a given link-preview crawler should be handed.
 *
 * There is no single image that survives every platform, because the crawlers
 * crop to different shapes and each throws away whatever falls outside its own:
 *
 *   Facebook / X / LinkedIn — crop to 1.91:1. A square card loses its top and
 *     bottom bands, which is where the logo and the "not an official BPL
 *     service" line live.
 *   WhatsApp — its compact preview (the one WhatsApp Desktop and Web use)
 *     centre-crops to 1:1. On the 1200x630 card that keeps only x=285..915 and
 *     discards 47% of the width — logo, URL button and disclaimer included,
 *     leaving a preview reading "t outages. / impact.".
 *
 * So the shape is chosen per crawler. This works because the crawler fetches
 * the *page*, and the page is server-rendered: by the time og:image is written
 * we already know who is asking, and both cards stay ordinary static files on
 * the CDN — no image endpoint, no redirect for a crawler to decline to follow.
 *
 * Anything that isn't WhatsApp — every other crawler, and every real browser —
 * gets the wide card. Guessing wrong costs a suboptimal crop, never a broken
 * preview, so the default is the one that suits the most consumers.
 *
 * Whatever this returns, og:image:width/height must describe the image that is
 * actually served: crawlers use those to lay the preview out before the bytes
 * arrive, and a card that disagrees with its own dimensions can be dropped.
 */
export interface ShareCard {
	/** Root-relative path of a file in static/. */
	url: string;
	width: number;
	height: number;
	alt: string;
}

const ALT = 'LightWatch242 — community-powered power outage reporting across The Bahamas';

/** 1.91:1. Fills the Facebook/X crop; the default for everyone but WhatsApp. */
export const WIDE_CARD: ShareCard = {
	url: '/share-card.jpg',
	width: 1200,
	height: 630,
	alt: ALT
};

/**
 * 1:1. Fills WhatsApp's compact square crop, and still reads correctly in its
 * large preview, so it is right for both of WhatsApp's layouts.
 */
export const SQUARE_CARD: ShareCard = {
	url: '/share-square.jpg',
	width: 1080,
	height: 1080,
	alt: ALT
};

/**
 * WhatsApp's link crawler identifies itself as e.g. `WhatsApp/2.23.20.0 A`.
 * Matched loosely and case-insensitively because the version and platform
 * suffix move around; the substring itself has been stable for years.
 *
 * Note that Meta also crawls some WhatsApp links with `facebookexternalhit`,
 * which is indistinguishable from a real Facebook fetch and therefore gets the
 * wide card. That is the safe way round: a wide card in a square slot is
 * cropped, whereas mislabelling Facebook's fetch as WhatsApp would crop the
 * card every Facebook viewer sees.
 */
export function shareCardFor(userAgent: string | null | undefined): ShareCard {
	return userAgent && /whatsapp/i.test(userAgent) ? SQUARE_CARD : WIDE_CARD;
}
