import { afterEach, describe, expect, it, vi } from 'vitest';
import { readItem, readJson, writeItem, writeJson } from './safeStorage';

/**
 * Safari with site data blocked throws SecurityError on every storage
 * touch — including the property access itself. These tests stand in the
 * three shapes that failure takes.
 */
function stubStorage(impl: Partial<Storage> | 'throws-on-access'): void {
	if (impl === 'throws-on-access') {
		vi.stubGlobal('window', {
			get localStorage(): Storage {
				throw new DOMException('The operation is insecure.', 'SecurityError');
			},
			get sessionStorage(): Storage {
				throw new DOMException('The operation is insecure.', 'SecurityError');
			}
		});
		return;
	}
	vi.stubGlobal('window', { localStorage: impl, sessionStorage: impl });
}

function workingStore(): Storage {
	const map = new Map<string, string>();
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v)
	} as unknown as Storage;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('safeStorage', () => {
	it('reads and writes when storage works', () => {
		stubStorage(workingStore());
		expect(writeItem('k', 'v')).toBe(true);
		expect(readItem('k')).toBe('v');
		expect(writeJson('j', { a: 1 })).toBe(true);
		expect(readJson('j', {})).toEqual({ a: 1 });
	});

	it('survives storage that throws on property access', () => {
		stubStorage('throws-on-access');
		expect(readItem('k')).toBeNull();
		expect(writeItem('k', 'v')).toBe(false);
		expect(readJson('j', { fallback: true })).toEqual({ fallback: true });
		expect(writeJson('j', { a: 1 })).toBe(false);
	});

	it('survives getItem/setItem that throw', () => {
		const boom = () => {
			throw new DOMException('The operation is insecure.', 'SecurityError');
		};
		stubStorage({ getItem: boom, setItem: boom } as unknown as Storage);
		expect(readItem('k')).toBeNull();
		expect(writeItem('k', 'v')).toBe(false);
		expect(readJson('j', 'fallback')).toBe('fallback');
	});

	it('reports a failed write when the quota is exceeded', () => {
		stubStorage({
			getItem: () => null,
			setItem: () => {
				throw new DOMException('exceeded the quota', 'QuotaExceededError');
			}
		} as unknown as Storage);
		expect(writeItem('k', 'v')).toBe(false);
	});

	it('falls back when the stored JSON is corrupt', () => {
		const store = workingStore();
		store.setItem('j', '{not json');
		stubStorage(store);
		expect(readJson('j', { ok: true })).toEqual({ ok: true });
	});

	it('keeps local and session storage separate', () => {
		const local = workingStore();
		const session = workingStore();
		vi.stubGlobal('window', { localStorage: local, sessionStorage: session });
		writeItem('k', 'local-value');
		writeItem('k', 'session-value', 'session');
		expect(readItem('k')).toBe('local-value');
		expect(readItem('k', 'session')).toBe('session-value');
	});
});
