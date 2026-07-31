<script lang="ts">
	import Seo from '$lib/components/Seo.svelte';

	let name = $state('');
	let phone = $state('');
	let email = $state('');
	let topic = $state('general');
	let message = $state('');
	let sending = $state(false);
	let sent = $state(false);
	let error = $state('');

	const topics = [
		{ value: 'general', label: 'General question' },
		{ value: 'report_problem', label: 'Problem with a report' },
		{ value: 'partnership', label: 'Partnership / sponsorship' },
		{ value: 'media', label: 'Media inquiry' },
		{ value: 'other', label: 'Something else' }
	];

	async function submit(): Promise<void> {
		error = '';
		sending = true;
		try {
			const res = await fetch('/api/contact', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name, phone, email, topic, message })
			});
			const body = await res.json();
			if (!body.ok) {
				error = body.error ?? 'Something went wrong. Please try again.';
			} else {
				sent = true;
			}
		} catch {
			error = 'Could not reach the server. Please check your connection.';
		} finally {
			sending = false;
		}
	}
</script>

<Seo
	title="Contact us — LightWatch242"
	description="Questions, feedback, or press enquiries about LightWatch242 community outage reporting for The Bahamas? Get in touch."
/>

<div class="mx-auto max-w-xl px-4 py-8">
	<h1 class="text-2xl font-extrabold text-navy-800">Contact us</h1>
	<p class="mt-1 text-sm text-slate-500">
		Questions, corrections, partnership ideas — we read everything.
	</p>

	<div class="mt-4 rounded-xl bg-gold-50 p-3.5 text-xs leading-relaxed text-gold-700 ring-1 ring-gold-200">
		⚠️ <strong>This is not an outage line.</strong> To report a power or streetlight issue, use the
		<a href="/report" class="font-bold underline">report form</a> — it goes straight to the live map.
		For electrical emergencies call BPL (302-1800) or 919.
	</div>

	{#if sent}
		<div class="mt-6 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-100">
			<div class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-3xl">
				📨
			</div>
			<h2 class="mt-3 text-lg font-extrabold text-navy-800">Message received</h2>
			<p class="mt-1 text-sm text-slate-500">
				Thanks, {name.split(' ')[0]}! The First Glance Bahamas team will get back to you at
				{email} or {phone}.
			</p>
			<a href="/" class="mt-4 inline-block rounded-xl bg-navy-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-navy-600">
				Back to the map
			</a>
		</div>
	{:else}
		<div class="mt-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="block">
					<span class="mb-1 block text-xs font-semibold text-slate-500">Your name *</span>
					<input
						type="text"
						bind:value={name}
						maxlength="100"
						required
						class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
					/>
				</label>
				<label class="block">
					<span class="mb-1 block text-xs font-semibold text-slate-500">Phone number *</span>
					<input
						type="tel"
						bind:value={phone}
						maxlength="30"
						placeholder="242-555-1234"
						required
						class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
					/>
				</label>
			</div>
			<label class="mt-3 block">
				<span class="mb-1 block text-xs font-semibold text-slate-500">Email *</span>
				<input
					type="email"
					bind:value={email}
					maxlength="150"
					required
					class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
				/>
			</label>
			<label class="mt-3 block">
				<span class="mb-1 block text-xs font-semibold text-slate-500">Topic</span>
				<select
					bind:value={topic}
					class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
				>
					{#each topics as t (t.value)}
						<option value={t.value}>{t.label}</option>
					{/each}
				</select>
			</label>
			<label class="mt-3 block">
				<span class="mb-1 block text-xs font-semibold text-slate-500">Message *</span>
				<textarea
					bind:value={message}
					rows="5"
					maxlength="2000"
					placeholder="How can we help?"
					class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
				></textarea>
			</label>

			{#if error}
				<p class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200">
					{error}
				</p>
			{/if}

			<button
				class="mt-4 w-full rounded-xl bg-gold-400 px-4 py-3 text-sm font-extrabold text-navy-900 hover:bg-gold-300 disabled:opacity-60"
				onclick={submit}
				disabled={sending}
			>
				{sending ? 'Sending…' : 'Send message'}
			</button>
		</div>

		<p class="mt-4 text-center text-xs text-slate-400">
			LightWatch242 is built and operated by <strong>First Glance Bahamas</strong>.
		</p>
	{/if}
</div>
