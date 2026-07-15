import { describe, expect, it } from 'vitest';
import { csvField, toCsv } from './csv';

describe('csvField', () => {
	it('passes plain values through', () => {
		expect(csvField('Pinewood Gardens')).toBe('Pinewood Gardens');
		expect(csvField(25.011)).toBe('25.011');
		expect(csvField(null)).toBe('');
		expect(csvField(undefined)).toBe('');
	});

	it('quotes fields containing commas, quotes, or newlines', () => {
		expect(csvField('dark, whole street')).toBe('"dark, whole street"');
		expect(csvField('the "big" pole')).toBe('"the ""big"" pole"');
		expect(csvField('line1\nline2')).toBe('"line1\nline2"');
	});

	it('neutralizes spreadsheet formula injection', () => {
		expect(csvField('=HYPERLINK("http://evil")')).toBe(`"'=HYPERLINK(""http://evil"")"`);
		expect(csvField('+1-242')).toBe("'+1-242");
		expect(csvField('-cmd')).toBe("'-cmd");
		expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
	});

	it('leaves negative numbers machine-readable (Bahamas longitudes)', () => {
		expect(csvField(-77.297)).toBe('-77.297');
		expect(csvField(25.011)).toBe('25.011');
	});
});

describe('toCsv', () => {
	it('builds CRLF-joined rows with a header', () => {
		const csv = toCsv(['a', 'b'], [['1', 'x,y'], ['2', null]]);
		expect(csv).toBe('a,b\r\n1,"x,y"\r\n2,\r\n');
	});
});
