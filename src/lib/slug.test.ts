import { describe, expect, it } from 'vitest';
import { areaPath, islandFromSlug, slugify } from './slug';

describe('slugify', () => {
	it('lowercases and hyphenates', () => {
		expect(slugify('Pinewood Gardens')).toBe('pinewood-gardens');
		expect(slugify('New Providence')).toBe('new-providence');
	});

	it('collapses punctuation and trims edge hyphens', () => {
		expect(slugify("Governor's Harbour")).toBe('governor-s-harbour');
		expect(slugify('  Fox Hill / Nassau East  ')).toBe('fox-hill-nassau-east');
	});

	it('strips diacritics', () => {
		expect(slugify('Calle Ñuñez')).toBe('calle-nunez');
	});

	it('is stable for already-slugged input', () => {
		expect(slugify(slugify('Baillou Hill Road'))).toBe(slugify('Baillou Hill Road'));
	});
});

describe('islandFromSlug', () => {
	it('resolves known islands', () => {
		expect(islandFromSlug('new-providence')).toBe('New Providence');
		expect(islandFromSlug('grand-bahama')).toBe('Grand Bahama');
	});

	it('returns null for unknown islands', () => {
		expect(islandFromSlug('atlantis')).toBeNull();
		expect(islandFromSlug('')).toBeNull();
	});
});

describe('areaPath', () => {
	it('builds the outage page path', () => {
		expect(areaPath('New Providence', 'Pinewood Gardens')).toBe(
			'/outage/new-providence/pinewood-gardens'
		);
	});
});
