import { describe, expect, it } from 'vitest';
import { validateReportInput } from './validate';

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
});
