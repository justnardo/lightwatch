/**
 * Builders for outbound share links. Every shared message carries a link
 * back to the live map, tagged with UTM params so analytics can attribute
 * traffic to the channel it came from.
 */

export type ShareChannel = 'whatsapp' | 'facebook' | 'native';

/** Absolute URL to share, tagged with the channel it's being shared through. */
export function shareBackUrl(origin: string, channel: ShareChannel, path = '/'): string {
	return `${origin}${path}?utm_source=${channel}&utm_medium=share`;
}

/** wa.me deep link — WhatsApp fills the compose box with text + link. */
export function whatsappShareHref(text: string, url: string): string {
	return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
}

/**
 * Facebook's share dialog only takes the URL — the preview card (title,
 * description, map image) comes from the page's Open Graph tags.
 */
export function facebookShareHref(url: string): string {
	return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}
