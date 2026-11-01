import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	attributionForReport,
	captureLanding,
	classifyLanding,
	currentAttribution,
	parseAttribution
} from './attribution';

const SITE = 'https://lightwatch242.com';
const at = (path: string) => new URL(path, SITE);

describe('classifyLanding', () => {
	it('recognises search engines, including the Android Google app', () => {
		expect(classifyLanding(at('/outage/new-providence/cable-beach'), 'https://www.google.com/')).toEqual(
			{ channel: 'search', detail: 'google.com' }
		);
		expect(classifyLanding(at('/'), 'https://www.google.com.bs/')?.channel).toBe('search');
		expect(classifyLanding(at('/'), 'https://www.bing.com/search?q=x')?.channel).toBe('search');
		expect(
			classifyLanding(at('/'), 'android-app://com.google.android.googlequicksearchbox/')?.channel
		).toBe('search');
	});

	it('recognises social and WhatsApp referrers', () => {
		expect(classifyLanding(at('/'), 'https://l.facebook.com/')?.channel).toBe('social');
		expect(classifyLanding(at('/'), 'https://t.co/abc')?.channel).toBe('social');
		expect(classifyLanding(at('/'), 'https://web.whatsapp.com/')?.channel).toBe('whatsapp');
	});

	it('lets UTM tags from our own share links and push alerts win over the referrer', () => {
		expect(classifyLanding(at('/?utm_source=whatsapp&utm_medium=share'), '')).toEqual({
			channel: 'whatsapp',
			detail: 'whatsapp'
		});
		expect(classifyLanding(at('/?utm_source=whatsapp_bot'), '')?.channel).toBe('whatsapp');
		expect(classifyLanding(at('/x?utm_source=push&utm_medium=notification'), '')?.channel).toBe(
			'push'
		);
		expect(classifyLanding(at('/?utm_source=facebook&utm_medium=share'), '')?.channel).toBe(
			'social'
		);
		expect(classifyLanding(at('/?utm_source=tribune'), 'https://www.google.com/')).toEqual({
			channel: 'referral',
			detail: 'tribune'
		});
	});

	it('treats other sites as referrals, keeping only the hostname', () => {
		expect(classifyLanding(at('/'), 'https://www.tribune242.com/news/some-story?id=1')).toEqual({
			channel: 'referral',
			detail: 'tribune242.com'
		});
	});

	it('returns null for direct visits and internal navigation', () => {
		expect(classifyLanding(at('/'), '')).toBeNull();
		expect(classifyLanding(at('/report'), 'https://lightwatch242.com/dashboard')).toBeNull();
		expect(classifyLanding(at('/report'), 'https://www.lightwatch242.com/')).toBeNull();
		expect(classifyLanding(at('/'), 'not a url')).toBeNull();
	});

	it('drops unsafe UTM values instead of storing them', () => {
		expect(classifyLanding(at('/?utm_source=%3Cscript%3E'), '')).toBeNull();
	});
});

describe('remembered attribution', () => {
	const store = new Map<string, string>();
	beforeEach(() => {
		store.clear();
		vi.stubGlobal('window', {
			localStorage: {
				getItem: (k: string) => store.get(k) ?? null,
				setItem: (k: string, v: string) => void store.set(k, v)
			}
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	it('is direct when nothing was ever captured', () => {
		expect(currentAttribution()).toEqual({ channel: 'direct', detail: null });
	});

	it('keeps the last non-direct touch through later direct visits', () => {
		captureLanding(at('/'), 'https://www.google.com/', 1_000);
		captureLanding(at('/'), '', 2_000); // typed the URL later
		expect(currentAttribution(3_000)).toEqual({ channel: 'search', detail: 'google.com' });
	});

	it('expires after 30 days', () => {
		captureLanding(at('/'), 'https://www.google.com/', 0);
		expect(currentAttribution(31 * 86_400_000).channel).toBe('direct');
	});

	it('survives blocked storage', () => {
		vi.stubGlobal('window', {
			get localStorage(): Storage {
				throw new DOMException('blocked', 'SecurityError');
			}
		});
		expect(() => captureLanding(at('/'), 'https://www.google.com/')).not.toThrow();
		expect(currentAttribution()).toEqual({ channel: 'direct', detail: null });
	});
});

describe('server-side parsing', () => {
	it('accepts well-formed attribution', () => {
		expect(parseAttribution({ channel: 'search', detail: 'google.com' })).toEqual({
			channel: 'search',
			detail: 'google.com'
		});
	});

	it('turns anything malformed into null rather than failing the report', () => {
		expect(parseAttribution(undefined)).toBeNull();
		expect(parseAttribution('search')).toBeNull();
		expect(parseAttribution({ channel: 'billboard' })).toBeNull();
		expect(parseAttribution({ channel: 'search', detail: 'x'.repeat(200) })).toEqual({
			channel: 'search',
			detail: 'x'.repeat(64)
		});
		expect(parseAttribution({ channel: 'search', detail: 'has spaces' })).toEqual({
			channel: 'search',
			detail: null
		});
	});

	it('credits WhatsApp bot reports to WhatsApp when nothing else is known', () => {
		expect(attributionForReport({ source: 'whatsapp' })).toEqual({
			channel: 'whatsapp',
			detail: 'bot'
		});
		expect(attributionForReport({ source: 'web' })).toBeNull();
		expect(
			attributionForReport({ source: 'web', attribution: { channel: 'push', detail: 'push' } })
		).toEqual({ channel: 'push', detail: 'push' });
	});
});
