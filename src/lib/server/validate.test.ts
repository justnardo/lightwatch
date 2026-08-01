import { describe, expect, it } from 'vitest';
import { redactContactInfo, validateReportInput } from './validate';

const good = {
	issueType: 'power_outage',
	island: 'New Providence',
	area: 'Pinewood Gardens',
	latitude: 25.011,
	longitude: -77.325,
	description: 'Street dark'
};

describe('validateReportInput', () => {
	it('accepts a valid report', () => {
		const result = validateReportInput(good, 'sess', 'web');
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.input.issueType).toBe('power_outage');
			expect(result.input.sessionId).toBe('sess');
			expect(result.input.source).toBe('web');
		}
	});

	it('rejects unknown issue types', () => {
		const result = validateReportInput({ ...good, issueType: 'ufo_sighting' }, 's', 'web');
		expect(result.ok).toBe(false);
	});

	it('rejects unknown islands', () => {
		const result = validateReportInput({ ...good, island: 'Atlantis' }, 's', 'web');
		expect(result.ok).toBe(false);
	});

	it('rejects empty and oversized areas', () => {
		expect(validateReportInput({ ...good, area: '  ' }, 's', 'web').ok).toBe(false);
		expect(validateReportInput({ ...good, area: 'x'.repeat(81) }, 's', 'web').ok).toBe(false);
	});

	it('rejects coordinates outside The Bahamas', () => {
		const miami = validateReportInput({ ...good, latitude: 25.76, longitude: -80.19 }, 's', 'web');
		expect(miami.ok).toBe(false);
	});

	it('allows a report with no coordinates', () => {
		const noCoords = validateReportInput(
			{ issueType: 'broken_streetlight', island: 'Abaco', area: 'Marsh Harbour' },
			's',
			'whatsapp'
		);
		expect(noCoords.ok).toBe(true);
		if (noCoords.ok) expect(noCoords.input.latitude).toBeNull();
	});

	it('rejects oversized descriptions and non-image photos', () => {
		expect(
			validateReportInput({ ...good, description: 'x'.repeat(501) }, 's', 'web').ok
		).toBe(false);
		const result = validateReportInput(
			{ ...good, photoUrls: ['javascript:alert(1)', 'data:image/png;base64,abc'] },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.photoUrls).toEqual(['data:image/png;base64,abc']);
	});

	it('redacts phone numbers from descriptions (they are public)', () => {
		const result = validateReportInput(
			{ ...good, description: 'Whole street dark, call me at (242) 555-1234' },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.input.description).toBe('Whole street dark, call me at [number removed]');
		}
	});
});

describe('redactContactInfo', () => {
	it('redacts phone-number-like sequences', () => {
		expect(redactContactInfo('call (242) 555-1234 anytime')).toBe('call [number removed] anytime');
		expect(redactContactInfo('reach me on 5551234')).toBe('reach me on [number removed]');
		expect(redactContactInfo('+1 242 555 1234')).toBe('[number removed]');
		expect(redactContactInfo('BPL line 302-1800 not answering')).toBe(
			'BPL line [number removed] not answering'
		);
	});

	it('leaves times, dates, counts and street numbers alone', () => {
		expect(redactContactInfo('out for 24 hours since 3 pm')).toBe('out for 24 hours since 3 pm');
		expect(redactContactInfo('transformer #4 blew around 10:30')).toBe(
			'transformer #4 blew around 10:30'
		);
		expect(redactContactInfo('3 poles down on 2 streets')).toBe('3 poles down on 2 streets');
		expect(redactContactInfo('since 07/07 around 9')).toBe('since 07/07 around 9');
	});

	it('never joins numbers across lines into a false positive', () => {
		// 8 digits total, but split across a newline — must stay untouched.
		const multiline = 'pole 1234 down\n5678 area affected';
		expect(redactContactInfo(multiline)).toBe(multiline);
	});
});

describe('island / area consistency', () => {
	it('rejects an area that belongs to another island, naming the right one', () => {
		const result = validateReportInput(
			{ ...good, island: 'Grand Bahama', area: 'Cable Beach', latitude: null, longitude: null },
			's',
			'web'
		);
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('New Providence');
			expect(result.error).toContain('not Grand Bahama');
		}
	});

	it('rejects a place that is on no island (the Grand Hyatt case)', () => {
		const result = validateReportInput(
			{ ...good, island: 'Grand Bahama', area: 'Grand Hyatt', latitude: null, longitude: null },
			's',
			'web'
		);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.error).toContain('Grand Bahama');
	});

	it('canonicalises the stored spelling so one area is not two', () => {
		const result = validateReportInput(
			{ ...good, area: '  pinewood gardens ' },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.area).toBe('Pinewood Gardens');
	});

	it('accepts a Family Island area on its own island', () => {
		const result = validateReportInput(
			{ issueType: 'power_outage', island: 'Grand Bahama', area: 'Freeport' },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.area).toBe('Freeport');
	});
});

describe('GPS must match the stated island', () => {
	it('drops a Nassau fix on a Grand Bahama report rather than pinning it in Nassau', () => {
		const result = validateReportInput(
			{ issueType: 'power_outage', island: 'Grand Bahama', area: 'Freeport', latitude: 25.0781, longitude: -77.3386 },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.input.latitude).toBeNull();
			expect(result.input.longitude).toBeNull();
		}
	});

	it('drops a Grand Bahama fix on a Nassau report (the reverse case)', () => {
		const result = validateReportInput(
			{ ...good, latitude: 26.5333, longitude: -78.6959 },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.latitude).toBeNull();
	});

	it('keeps a fix that really is on the stated island', () => {
		const result = validateReportInput(good, 's', 'web');
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.latitude).toBeCloseTo(25.011);
	});
});
