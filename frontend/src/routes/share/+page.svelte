<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '$lib/api';
	import { auth } from '$lib/stores/auth.svelte';
	import {
		buildSharedNote,
		hasShareContent,
		readSharePayload,
		stashShare,
		takeStashedShare,
		type SharePayload,
	} from '$lib/share';

	// Landing page for the manifest's share_target. The share sheet navigates
	// here with the shared fields in the query string; we turn them into a note
	// and hand the user straight to it.
	let status = $state<'working' | 'error'>('working');
	let message = $state('Saving shared content…');

	onMount(async () => {
		const params = page.url.searchParams;
		// `restore=1` means we bounced through the login page and the payload is
		// waiting in session storage rather than the URL.
		const payload: SharePayload =
			params.get('restore') === '1'
				? (takeStashedShare() ?? {})
				: readSharePayload(params);

		if (!hasShareContent(payload)) {
			await goto('/', { replace: true });
			return;
		}

		await auth.init();
		if (!auth.user) {
			// Hold the share so signing in doesn't discard what was shared.
			stashShare(payload);
			await goto('/login', { replace: true });
			return;
		}

		const { title, body } = buildSharedNote(payload);
		try {
			const note = await api.notes.create(title, body);
			await goto(`/notes/${note.id}`, { replace: true });
		} catch {
			// Keep the payload so the retry button has something to work with.
			stashShare(payload);
			status = 'error';
			message = "Couldn't save the shared content.";
		}
	});

	function retry() {
		status = 'working';
		message = 'Saving shared content…';
		void goto('/share?restore=1', { replace: true }).then(() => location.reload());
	}
</script>

<svelte:head><title>Saving share · Crapnote</title></svelte:head>

<div class="share-page">
	<p role="status">{message}</p>
	{#if status === 'error'}
		<div class="share-actions">
			<button class="ui-btn ui-btn-primary" onclick={retry}>Try again</button>
			<a class="ui-btn" href="/">Back to notes</a>
		</div>
	{/if}
</div>

<style>
	.share-page {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		height: 100dvh;
		padding: 2rem;
		text-align: center;
		background: var(--bg);
		color: var(--text-2);
		font-family: var(--sans);
	}
	.share-page p { margin: 0; }
	.share-actions { display: flex; gap: 0.625rem; }
</style>
