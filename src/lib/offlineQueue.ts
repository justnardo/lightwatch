/**
 * Offline report queue — power outages are exactly when connectivity is worst
 * (dead routers, congested towers), so a report submitted with no signal is
 * saved in IndexedDB and auto-sent when the connection returns.
 *
 * Flush rules, oldest first:
 * - queued longer than REPORT_TTL_HOURS → dropped (it would appear on the map
 *   as a fresh report and mislead clustering)
 * - network error, 429 (rate limit) or 5xx (server trouble — likely during
 *   the very outage being reported) → kept, flush stops and retries later
 * - any other response → removed: 2xx means delivered, remaining 4xx means
 *   the server rejected it permanently and retrying would never succeed
 *
 * IndexedDB (not localStorage) because a queued report can carry ~2.8 MB of
 * base64 photo. Everything no-ops when IndexedDB is unavailable (SSR).
 */

import { REPORT_TTL_HOURS } from '$lib/constants';

const DB_NAME = 'lightwatch-offline';
const STORE = 'pendingReports';
export const MAX_QUEUE_AGE_MS = REPORT_TTL_HOURS * 3600_000;

export interface PendingReport {
	id: string;
	queuedAt: number;
	payload: Record<string, unknown>;
}

/** True when the report is too old to still be a truthful "fresh" report. */
export function isStale(queuedAt: number, now: number): boolean {
	return now - queuedAt > MAX_QUEUE_AGE_MS;
}

function hasIndexedDb(): boolean {
	return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, 1);
		req.onupgradeneeded = () => {
			if (!req.result.objectStoreNames.contains(STORE)) {
				req.result.createObjectStore(STORE, { keyPath: 'id' });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

function txDone(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
		tx.onabort = () => reject(tx.error);
	});
}

function getAll(db: IDBDatabase): Promise<PendingReport[]> {
	return new Promise((resolve, reject) => {
		const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
		req.onsuccess = () => resolve(req.result as PendingReport[]);
		req.onerror = () => reject(req.error);
	});
}

async function remove(db: IDBDatabase, id: string): Promise<void> {
	const tx = db.transaction(STORE, 'readwrite');
	tx.objectStore(STORE).delete(id);
	await txDone(tx);
}

/** Save a report payload to be sent when the connection returns. */
export async function queueReport(payload: Record<string, unknown>): Promise<void> {
	if (!hasIndexedDb()) return;
	const db = await openDb();
	try {
		const entry: PendingReport = {
			id: crypto.randomUUID(),
			queuedAt: Date.now(),
			payload
		};
		const tx = db.transaction(STORE, 'readwrite');
		tx.objectStore(STORE).put(entry);
		await txDone(tx);
	} finally {
		db.close();
	}
}

/** Number of reports waiting to be sent. */
export async function pendingReportCount(): Promise<number> {
	if (!hasIndexedDb()) return 0;
	try {
		const db = await openDb();
		try {
			return (await getAll(db)).length;
		} finally {
			db.close();
		}
	} catch (err) {
		console.error('Failed to read the offline report queue:', err);
		return 0;
	}
}

let flushing: Promise<{ sent: number; remaining: number }> | null = null;

/**
 * Try to deliver every queued report. Safe to call any time (page load,
 * 'online' event); concurrent calls share one pass.
 */
export function flushQueuedReports(): Promise<{ sent: number; remaining: number }> {
	if (!flushing) {
		flushing = doFlush().finally(() => (flushing = null));
	}
	return flushing;
}

async function doFlush(): Promise<{ sent: number; remaining: number }> {
	if (!hasIndexedDb()) return { sent: 0, remaining: 0 };
	try {
		return await flushWithDb();
	} catch (err) {
		// IndexedDB trouble (quota, private mode) must never crash the page —
		// flushing is opportunistic and will be retried on the next load.
		console.error('Failed to flush the offline report queue:', err);
		return { sent: 0, remaining: 0 };
	}
}

async function flushWithDb(): Promise<{ sent: number; remaining: number }> {
	const db = await openDb();
	try {
		const pending = (await getAll(db)).sort((a, b) => a.queuedAt - b.queuedAt);
		let sent = 0;
		let remaining = 0;

		for (const [i, entry] of pending.entries()) {
			if (isStale(entry.queuedAt, Date.now())) {
				await remove(db, entry.id);
				continue;
			}
			let response: Response;
			try {
				response = await fetch('/api/reports', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(entry.payload)
				});
			} catch {
				// Still offline — keep this and everything after it for next time.
				remaining = pending.length - i;
				break;
			}
			if (response.status === 429 || response.status >= 500) {
				// Rate-limited or the server itself is struggling (likely during
				// the very outage being reported): the report stays valid, retry later.
				remaining = pending.length - i;
				break;
			}
			await remove(db, entry.id);
			if (response.ok) sent += 1;
		}

		return { sent, remaining };
	} finally {
		db.close();
	}
}
