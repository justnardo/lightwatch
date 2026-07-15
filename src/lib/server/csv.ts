/**
 * Minimal CSV writer for admin exports.
 *
 * - RFC 4180 quoting (fields with comma, quote, or newline get quoted;
 *   quotes double).
 * - Spreadsheet formula-injection guard: values starting with = + - @ or a
 *   tab/CR are prefixed with a single quote so Excel/Sheets render them as
 *   text instead of executing them. Report descriptions are community input,
 *   so this is not hypothetical.
 */

export function csvField(value: unknown): string {
	if (value === null || value === undefined) return '';
	// Numbers can't carry a formula and must stay machine-readable — a
	// negative longitude like -77.297 would otherwise get the quote prefix.
	if (typeof value === 'number') return String(value);
	let s = String(value);
	if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	if (/[",\n\r]/.test(s)) s = `"${s.replaceAll('"', '""')}"`;
	return s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
	const lines = [header.map(csvField).join(',')];
	for (const row of rows) lines.push(row.map(csvField).join(','));
	return lines.join('\r\n') + '\r\n';
}
