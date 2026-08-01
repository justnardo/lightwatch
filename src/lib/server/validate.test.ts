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

	it('carries a valid idempotency key through, lowercased', () => {
		const result = validateReportInput(
			{ ...good, clientReportId: '3F2A1B4C-5D6E-4F70-8A9B-0C1D2E3F4A5B' },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.input.clientReportId).toBe('3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b');
		}
	});

	it('leaves the idempotency key null when the client sends none', () => {
		const result = validateReportInput(good, 's', 'web');
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.clientReportId).toBeNull();
	});

	it('rejects a malformed idempotency key rather than storing it', () => {
		const result = validateReportInput({ ...good, clientReportId: 'not-a-uuid' }, 's', 'web');
		expect(result.ok).toBe(false);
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

	it('accepts an unlisted area, because the curated list is not exhaustive', () => {
		// The list can't name every settlement in The Bahamas. Forcing someone
		// whose neighbourhood is missing to pick a listed one files their outage
		// where they don't live — worse for the map than an unfamiliar name.
		const result = validateReportInput(
			{ ...good, island: 'New Providence', area: 'Carmichael', latitude: null, longitude: null },
			's',
			'web'
		);
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.area).toBe('Carmichael');
	});

	it('normalises an unlisted area so casing does not split it into two areas', () => {
		for (const typed of ['carmichael road', 'CARMICHAEL ROAD', '  carmichael   road ']) {
			const result = validateReportInput({ ...good, area: typed }, 's', 'web');
			expect(result.ok).toBe(true);
			if (result.ok) expect(result.input.area).toBe('Carmichael Road');
		}
	});

	it('leaves deliberate mixed-case spelling of an unlisted area alone', () => {
		const result = validateReportInput({ ...good, area: 'McKinney Drive' }, 's', 'web');
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.input.area).toBe('McKinney Drive');
	});

	it('rejects an area with too few letters to be a place name', () => {
		for (const junk of ['...', '12', '-']) {
			const result = validateReportInput({ ...good, area: junk }, 's', 'web');
			expect(result.ok).toBe(false);
		}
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
