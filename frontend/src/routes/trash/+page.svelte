<script lang="ts">
	import { onMount } from 'svelte';
	import { RotateCcw, Trash2 } from 'lucide-svelte';
	import NoteLibrary, { type LibraryAction } from '$lib/components/NoteLibrary.svelte';
	import PageFrame from '$lib/components/PageFrame.svelte';
	import { daysLeft, shortDate } from '$lib/format';
	import { api, OfflineError, type TrashEntry } from '$lib/api';

	// Mirrors trash.PurgeDays on the server; only used for the empty-state copy.
	const PURGE_DAYS = 7;

	let entries = $state<TrashEntry[]>([]);
	let loading = $state(true);
	let offline = $state(false);
	let failed = $state(false);
	let search = $state('');
	let trashHasEntries = $state(false);
	let requestController: AbortController | null = null;

	function invalidateListRequest() {
		requestController?.abort();
		requestController = null;
	}

	async function loadEntries() {
		invalidateListRequest();
		const controller = new AbortController();
		requestController = controller;
		try {
			const loaded = await api.trash.list(search ? { search } : {}, controller.signal);
			if (controller.signal.aborted) return;
			entries = loaded;
			if (!search) trashHasEntries = entries.length > 0;
			offline = false;
			failed = false;
		} catch (err) {
			if (controller.signal.aborted) return;
			// Trash isn't cached offline — say so instead of spinning on
			// "Loading…" forever. A genuine server failure gets its own
			// message, not a misleading "you're offline".
			if (err instanceof OfflineError) offline = true;
			else failed = true;
		} finally {
			if (requestController === controller) {
				requestController = null;
				loading = false;
			}
		}
	}

	onMount(() => {
		void loadEntries();
		return invalidateListRequest;
	});

	async function restore(noteId: number) {
		await api.trash.restore(noteId);
		invalidateListRequest();
		entries = entries.filter((e) => e.note_id !== noteId);
		if (!search) trashHasEntries = entries.length > 0;
	}

	async function deleteOne(noteId: number) {
		const title = entries.find((e) => e.note_id === noteId)?.title || 'Untitled';
		if (!confirm(`Delete “${title}” for good? This cannot be undone.`)) return;
		await api.trash.deleteOne(noteId);
		invalidateListRequest();
		entries = entries.filter((e) => e.note_id !== noteId);
		if (!search) trashHasEntries = entries.length > 0;
	}

	async function empty() {
		if (!confirm('Delete every note in the trash for good? This cannot be undone.')) return;
		await api.trash.empty();
		invalidateListRequest();
		entries = [];
		trashHasEntries = false;
	}

	const DAY = 86_400_000;

	const noteActions: LibraryAction[] = [
		{ label: 'Restore', title: 'Restore note', icon: RotateCcw, run: restore },
		{ label: 'Delete for good', title: 'Delete permanently', icon: Trash2, danger: true, run: deleteOne },
	];
</script>

<svelte:head>
	<title>Trash — Crapnote</title>
</svelte:head>

<PageFrame title="Trash" tab="trash">
	{#snippet actions()}
		<button class="ui-btn ui-btn-danger" onclick={empty} disabled={!trashHasEntries}>Empty trash</button>
	{/snippet}
	<NoteLibrary
		name="trash"
		notes={entries.map((e) => ({
			id: e.note_id,
			title: e.title,
			body: e.body ?? '',
			meta: `Deleted ${shortDate(e.deleted_at)} · ${daysLeft(e.permanent_delete_at)}`,
			urgent: new Date(e.permanent_delete_at).getTime() - Date.now() < DAY,
		}))}
		status={loading ? 'loading' : offline ? 'offline' : failed ? 'failed' : 'ready'}
		bind:search
		searchPlaceholder="Search deleted notes"
		onsearch={() => void loadEntries()}
		actions={noteActions}
		empty={{
			icon: Trash2,
			title: 'Trash is empty',
			text: `Deleted notes wait here for ${PURGE_DAYS} days before they go for good.`,
		}}
		messages={{
			offline: "Trash isn't available offline. Reconnect to view it.",
			failed: "Couldn't load the trash. Please try again.",
			noMatch: (term) => `No deleted notes match “${term}”.`,
		}}
	/>
</PageFrame>
