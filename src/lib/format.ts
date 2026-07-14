/** Small client-safe formatting helpers. */

export function timeAgo(iso: string | null): string {
	if (!iso) return '—';
	const ms = Date.now() - new Date(iso).getTime();
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
	const days = Math.floor(hours / 24);
	return days === 1 ? '1 day ago' : `${days} days ago`;
}

/** Future-facing counterpart of timeAgo, e.g. "in 23h". */
export function timeUntil(iso: string | null): string {
	if (!iso) return '—';
	const target = new Date(iso).getTime();
	if (Number.isNaN(target)) return '—';
	const ms = target - Date.now();
	if (ms <= 0) return 'now';
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 60) return `in ${Math.max(1, minutes)} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return hours === 1 ? 'in 1 hour' : `in ${hours}h`;
	const days = Math.floor(hours / 24);
	return days === 1 ? 'in 1 day' : `in ${days} days`;
}
