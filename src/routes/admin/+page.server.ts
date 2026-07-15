import { fail } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { attemptLogin, grantAdmin, isAdmin, revokeAdmin } from '$lib/server/adminAuth';
import { drainAlerts } from '$lib/server/alerts';
import { getProvider } from '$lib/server/data/provider';
import { sendWhatsAppText } from '$lib/server/whatsapp/send';
import type { EventStatus, ReportStatus } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies }) => {
	if (!isAdmin(cookies)) {
		const isDemo = !(publicEnv.PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
		return { authed: false as const, isDemo };
	}
	const provider = await getProvider();
	await provider.runMaintenance();
	const [reports, events, messages, notices, followers, alerts, history, analytics] =
		await Promise.all([
			provider.listAdminReports(),
			provider.listOutageEvents(),
			provider.listContactMessages(),
			provider.listAllNotices(),
			provider.listFollowers(),
			provider.listRecentAlerts(100),
			provider.getHistoryStats(30),
			provider.getAdminAnalytics(30)
		]);
	return {
		authed: true as const,
		reports,
		events,
		messages,
		notices,
		followers,
		alerts,
		history,
		analytics,
		mode: provider.mode
	};
};

const REPORT_STATUSES: ReportStatus[] = ['reported', 'possibly_restored', 'resolved', 'expired'];
const EVENT_STATUSES: EventStatus[] = [
	'active',
	'monitoring',
	'possibly_restored',
	'resolved',
	'expired'
];

function requireId(data: FormData): string | null {
	const id = data.get('id');
	return typeof id === 'string' && id.length > 0 ? id : null;
}

export const actions: Actions = {
	login: async ({ request, cookies, getClientAddress }) => {
		const data = await request.formData();
		const passcode = data.get('passcode');
		const ip = getClientAddress();
		const outcome = attemptLogin(ip, typeof passcode === 'string' ? passcode : '');
		if (outcome === 'locked') {
			return fail(429, {
				message: 'Too many attempts. Please wait 15 minutes and try again.'
			});
		}
		if (outcome === 'not_configured') {
			return fail(403, {
				message: 'Admin passcode is not configured for production. Set ADMIN_PASSCODE.'
			});
		}
		if (outcome !== 'ok') {
			return fail(401, { message: 'Incorrect passcode.' });
		}
		grantAdmin(cookies);
		return { success: true };
	},

	logout: async ({ cookies }) => {
		revokeAdmin(cookies);
		return { success: true };
	},

	reportStatus: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		const status = data.get('status') as ReportStatus;
		if (!id || !REPORT_STATUSES.includes(status)) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		await provider.setReportStatus(id, status);
		return { success: true };
	},

	hide: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		if (!id) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		await provider.setReportHidden(id, data.get('hidden') === 'true');
		return { success: true };
	},

	flag: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Bad request.' });
		const data = await request.formData();
		const id = requireId(data);
		if (!id) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		await provider.setReportFlagged(id, data.get('flagged') === 'true');
		return { success: true };
	},

	noticeCreate: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const text = typeof data.get('text') === 'string' ? (data.get('text') as string).trim() : '';
		let linkUrl =
			typeof data.get('linkUrl') === 'string' ? (data.get('linkUrl') as string).trim() : '';
		if (text.length < 10 || text.length > 300) {
			return fail(400, { message: 'Notice text must be 10–300 characters.' });
		}
		if (linkUrl && !/^https?:\/\//i.test(linkUrl)) linkUrl = `https://${linkUrl}`;
		const provider = await getProvider();
		await provider.createNotice({ text, linkUrl: linkUrl || null });
		return { success: true };
	},

	noticeActive: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		if (!id) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		await provider.setNoticeActive(id, data.get('active') === 'true');
		return { success: true };
	},

	messageRead: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		if (!id) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		await provider.setContactMessageRead(id, data.get('read') === 'true');
		return { success: true };
	},

	eventStatus: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		const status = data.get('status') as EventStatus;
		if (!id || !EVENT_STATUSES.includes(status)) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		await provider.setEventStatus(id, status);
		return { success: true };
	},

	unfollow: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		if (!id) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		await provider.unfollowArea(id);
		return { success: true };
	},

	alertsDrain: async ({ cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const provider = await getProvider();
		const alertsSent = await drainAlerts(provider, sendWhatsAppText);
		return { success: true, alertsSent };
	},

	eventHold: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		if (!id) return fail(400, { message: 'Bad request.' });
		const provider = await getProvider();
		if (data.get('release') === 'true') {
			await provider.releaseHold(id);
		} else {
			// Time-boxed hold (default 24h) — auto-releases so a forgotten hold
			// can't strand a cluster on the map. Clamp to [1h, 168h] so a crafted
			// request can't defeat the time-box; longer outages are covered by
			// renewing.
			const raw = Number(data.get('hours'));
			const hours = Number.isFinite(raw) ? Math.min(168, Math.max(1, raw)) : 24;
			await provider.holdEvent(id, hours);
		}
		return { success: true };
	},

	eventNote: async ({ request, cookies }) => {
		if (!isAdmin(cookies)) return fail(403, { message: 'Not authorized.' });
		const data = await request.formData();
		const id = requireId(data);
		if (!id) return fail(400, { message: 'Bad request.' });
		const note = typeof data.get('note') === 'string' ? (data.get('note') as string) : '';
		if (note.length > 300) return fail(400, { message: 'Note must be under 300 characters.' });
		const notify = data.get('notify') === 'true';
		const provider = await getProvider();
		await provider.setModeratorNote(id, note, notify);
		if (notify && note.trim().length > 0) {
			await drainAlerts(provider, sendWhatsAppText);
		}
		return { success: true };
	}
};
