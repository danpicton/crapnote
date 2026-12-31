<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ChevronLeft, ArchiveRestore, Trash2 } from 'lucide-svelte';
	import { api, type Note } from '$lib/api';
	import { canArchiveOrDelete, isLockRejection, LOCKED_ACTION_MESSAGE } from '$lib/noteActions';
	import Editor from '$lib/components/Editor.svelte';

	const noteId = $derived(Number(page.params.id));
	let note = $state<Note | null>(null);
	let loading = $state(true);
	let actionError = $state<string | null>(null);

	onMount(async () => {
		try {
			const archived = await api.notes.listArchived();
			note = archived.find((n) => n.id === noteId) ?? null;
			if (!note) { goto('/archive'); return; }
		} catch {
			goto('/archive');
			return;
		}
		loading = false;
	});

	async function restore() {
		if (!note) return;
		await api.notes.unarchive(noteId);
		goto('/archive');
	}

	async function moveToTrash() {
		try {
			await api.notes.delete(noteId);
		} catch (err) {
			if (!isLockRejection(err)) throw err;
			actionError = LOCKED_ACTION_MESSAGE;
			note = note ? { ...note, locked: true } : note;
			return;
		}
		goto('/archive');
	}
</script>

<svelte:head>
	<title>{note?.title || 'Archived note'} — Crapnote</title>
</svelte:head>

<div class="note-view">
	<div class="bar">
		<a href="/archive" class="ui-icon-btn back" aria-label="Back to archive" title="Back to archive">
			<ChevronLeft size={22} aria-hidden="true" />
		</a>
		{#if note}
			<button class="ui-btn" onclick={restore}>
				<ArchiveRestore size={16} aria-hidden="true" />Restore
			</button>
			{#if canArchiveOrDelete(note)}
				<button class="ui-btn ui-btn-danger" onclick={moveToTrash}>
					<Trash2 size={16} aria-hidden="true" />Move to Trash
				</button>
			{/if}
		{/if}
	</div>

	{#if actionError}<div class="ui-message ui-message-error ui-banner" role="alert">{actionError}</div>{/if}
	{#if loading}
		<div class="ui-empty"><p>Loading…</p></div>
	{:else if note}
		<h1>{note.title || 'Untitled'}</h1>
		<Editor value={note.body ?? ''} readonly />
	{/if}
</div>

<style>
	.note-view {
		height: 100dvh;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		font-family: var(--sans);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-shrink: 0;
		padding: calc(env(safe-area-inset-top, 0px) + 6px) 12px 6px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-toolbar);
	}
	.back { margin-right: auto; }
	.bar .ui-btn { padding-inline: 0.75rem; font-size: 0.8125rem; }
	h1 {
		margin: 0;
		padding: 1.125rem 1.375rem 0.625rem;
		border-bottom: 1px solid var(--border);
		font-family: var(--serif);
		font-size: var(--title-size-mobile);
		font-weight: var(--prose-heading-weight);
		letter-spacing: var(--prose-heading-track);
		line-height: 1.2;
		color: var(--text);
		overflow-wrap: anywhere;
	}
	.note-view :global(.editor-container) { padding: 0.75rem 1.375rem; }
</style>
