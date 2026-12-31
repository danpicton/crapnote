<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { ArchiveRestore, Trash2, Archive as ArchiveIcon, X } from 'lucide-svelte';
	import { api, OfflineError, type Note } from '$lib/api';
	import { canArchiveOrDelete, isLockRejection, LOCKED_ACTION_MESSAGE } from '$lib/noteActions';
	import { shortDateTime } from '$lib/format';
	import NoteLibrary, { type LibraryAction } from '$lib/components/NoteLibrary.svelte';
	import PageFrame from '$lib/components/PageFrame.svelte';

	let notes = $state<Note[]>([]);
	let loading = $state(true);
	let offline = $state(false);
	let failed = $state(false);
	let search = $state('');
	let actionError = $state<string | null>(null);
	let requestController: AbortController | null = null;

	function invalidateListRequest() {
		requestController?.abort();
		requestController = null;
	}

	async function loadNotes() {
		invalidateListRequest();
		const controller = new AbortController();
		requestController = controller;
		try {
			const loaded = await api.notes.listArchived(search ? { search } : {}, controller.signal);
			if (controller.signal.aborted) return;
			notes = loaded;
			offline = false;
			failed = false;
		} catch (err) {
			if (controller.signal.aborted) return;
			// Archived notes aren't cached offline — say so instead of
			// spinning on "Loading…" forever. A genuine server failure gets
			// its own message, not a misleading "you're offline".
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
		void loadNotes();
		return invalidateListRequest;
	});

	async function unarchive(id: number) {
		await api.notes.unarchive(id);
		invalidateListRequest();
		notes = notes.filter((n) => n.id !== id);
	}

	async function moveToTrash(id: number) {
		try {
			await api.notes.delete(id);
		} catch (err) {
			if (!isLockRejection(err)) throw err;
			actionError = LOCKED_ACTION_MESSAGE;
			notes = notes.map((note) => note.id === id ? { ...note, locked: true } : note);
			return;
		}
		invalidateListRequest();
		notes = notes.filter((n) => n.id !== id);
	}

	const actions: LibraryAction[] = [
		{ label: 'Restore', title: 'Restore from archive', icon: ArchiveRestore, run: unarchive },
		{
			label: 'Move to Trash',
			title: 'Move to Trash',
			icon: Trash2,
			danger: true,
			run: moveToTrash,
			allowed: (id) => notes.some((n) => n.id === id && canArchiveOrDelete(n)),
		},
	];
</script>

<svelte:head>
	<title>Archive — Crapnote</title>
</svelte:head>

<PageFrame title="Archive" tab="archive">
	{#if actionError}
		<div class="ui-message ui-message-error ui-banner" role="alert">
			{actionError}
			<button onclick={() => (actionError = null)} aria-label="Dismiss"><X size={14} aria-hidden="true" /></button>
		</div>
	{/if}
	<NoteLibrary
		name="archive"
		notes={notes.map((n) => ({ id: n.id, title: n.title, body: n.body ?? '', meta: shortDateTime(n.updated_at) }))}
		status={loading ? 'loading' : offline ? 'offline' : failed ? 'failed' : 'ready'}
		bind:search
		searchPlaceholder="Search archived notes"
		onsearch={() => void loadNotes()}
		{actions}
		empty={{
			icon: ArchiveIcon,
			title: 'Archive is empty',
			text: 'Archive a note to keep it out of your list without losing it.',
		}}
		messages={{
			offline: "Archived notes aren't available offline. Reconnect to view them.",
			failed: "Couldn't load archived notes. Please try again.",
			noMatch: (term) => `No archived notes match “${term}”.`,
		}}
		openOnPhone={(id) => void goto(`/archive/${id}`)}
		swipe
	/>
</PageFrame>
