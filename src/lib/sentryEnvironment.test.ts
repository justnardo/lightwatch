import { describe, expect, it } from 'vitest';
import { resolveEnvironment } from './sentryEnvironment';

describe('resolveEnvironment', () => {
	it('separates preview deployments from the live site', () => {
		expect(resolveEnvironment('production', false)).toBe('production');
		expect(resolveEnvironment('preview', false)).toBe('preview');
		expect(resolveEnvironment('development', true)).toBe('development');
	});

	it('labels a local dev server as development', () => {
		expect(resolveEnvironment(undefined, true)).toBe('development');
	});

	it('falls back to the old default when Vercel does not supply the variable', () => {
		// Not a regression: this is exactly what the SDK assumed before.
		expect(resolveEnvironment(undefined, false)).toBe('production');
		expect(resolveEnvironment('', false)).toBe('production');
	});
});
