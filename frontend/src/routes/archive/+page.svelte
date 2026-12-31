<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { ArchiveRestore, Trash2, ChevronLeft, Archive as ArchiveIcon, Search, X } from 'lucide-svelte';
	import { api, OfflineError, type Note } from '$lib/api';
	import { canArchiveOrDelete, isLockRejection, LOCKED_ACTION_MESSAGE } from '$lib/noteActions';
	import { notePreviewSegments } from '$lib/notePreview';
	import MobileTabBar from '$lib/components/MobileTabBar.svelte';

	let notes = $state<Note[]>([]);
	let loading = $state(true);
	let offline = $state(false);
	let failed = $state(false);
	let expandedId = $state<number | null>(null);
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

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			const target = e.target instanceof Element ? e.target : null;
			if (!target?.closest('input, textarea, [contenteditable]')) {
				void goto('/');
			}
		}
	}

	async function unarchive(id: number) {
		await api.notes.unarchive(id);
		invalidateListRequest();
		notes = notes.filter((n) => n.id !== id);
	}

	async function deleteNote(id: number) {
		if (!confirm('Permanently delete this note?')) return;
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
		if (expandedId === id) expandedId = null;
	}

	function toggleExpand(id: number) {
		expandedId = expandedId === id ? null : id;
	}

	function onNoteClick(id: number) {
		if ((swipeX[id] ?? 0) !== 0) { resetSwipe(id); return; }
		if (window.matchMedia('(max-width: 640px)').matches) {
			goto(`/archive/${id}`);
		} else {
			toggleExpand(id);
		}
	}

	// Swipe state (left-swipe only: reveals Restore + Delete)
	let swipeX = $state<Record<number, number>>({});
	let swipeActive = $state<number | null>(null);
	let swipeBaseX = 0;
	let swipeStartX = 0;
	let swipeStartY = 0;
	let swipeAxisLocked = false;

	function onSwipeStart(e: TouchEvent, id: number) {
		swipeStartX = e.touches[0].clientX;
		swipeStartY = e.touches[0].clientY;
		swipeBaseX = swipeX[id] ?? 0;
		swipeActive = id;
		swipeAxisLocked = false;
	}

	function onSwipeMove(e: TouchEvent, id: number) {
		if (swipeActive !== id) return;
		const rawDx = e.touches[0].clientX - swipeStartX;
		const rawDy = e.touches[0].clientY - swipeStartY;
		if (!swipeAxisLocked) {
			if (Math.abs(rawDx) < 5 && Math.abs(rawDy) < 5) return;
			if (Math.abs(rawDy) > Math.abs(rawDx)) { swipeActive = null; return; }
			swipeAxisLocked = true;
		}
		e.preventDefault();
		const newX = Math.min(0, Math.max(-180, swipeBaseX + rawDx));
		swipeX = { ...swipeX, [id]: newX };
	}

	function onSwipeEnd(id: number) {
		if (swipeActive !== id) return;
		swipeActive = null;
		const x = swipeX[id] ?? 0;
		swipeX = { ...swipeX, [id]: x <= -60 ? -144 : 0 };
	}

	function resetSwipe(id: number) {
		swipeX = { ...swipeX, [id]: 0 };
	}

</script>

<svelte:head>
	<title>Archive — Crapnote</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="archive-page">
	{#if actionError}
		<div class="action-error" role="alert">{actionError}</div>
	{/if}
	<!-- Desktop wordmark -->
	<a href="/" class="wordmark">Crapnote<span class="wordmark-dot" aria-hidden="true"></span></a>

	<!-- Mobile header (shaded, matches note list style) -->
	<div class="mob-header">
		<div class="mob-header-row">
			<a href="/" class="mob-back-btn" aria-label="Back to notes"><ChevronLeft size={22} /></a>
			<span class="mob-wordmark">Archive<span class="mob-wordmark-dot" aria-hidden="true">.</span></span>
		</div>
	</div>

	<div class="archive-inner">
		<!-- Desktop header -->
		<header class="page-header">
			<a href="/" class="back-btn" title="Back to notes" aria-label="Back to notes">
				<ChevronLeft size={20} />
			</a>
			<h1 class="page-title">Archive<span class="accent-dot" aria-hidden="true">.</span></h1>
		</header>

		<div class="search-box">
			<Search size={16} aria-hidden="true" />
			<input
				type="search"
				aria-label="Search archive"
				placeholder="Search archived notes"
				bind:value={search}
				oninput={() => void loadNotes()}
			/>
			{#if search}
				<button aria-label="Clear search" onclick={() => { search = ''; void loadNotes(); }}>
					<X size={14} aria-hidden="true" />
				</button>
			{/if}
		</div>

		{#if loading}
			<p class="status">Loading…</p>
		{:else if offline}
			<p class="status">Archived notes aren't available offline. Reconnect to view them.</p>
		{:else if failed}
			<p class="status">Couldn't load archived notes. Please try again.</p>
		{:else if notes.length === 0 && search}
			<p class="status">No archived notes match “{search}”.</p>
		{:else if notes.length === 0}
			<div class="mob-empty-state">
				<div class="mob-empty-icon"><ArchiveIcon size={28} aria-hidden="true" /></div>
				<p class="mob-empty-title">Nothing archived</p>
				<p class="mob-empty-sub">Swipe a note left and tap Archive to tuck it away here.</p>
			</div>
			<p class="status desk-only">Archive is empty.</p>
		{:else}
			<ul class="note-list" role="list">
				{#each notes as note (note.id)}
					{const preview = $derived(notePreviewSegments(note.body))}
					<li class="note-item">
						<div
							class="swipe-row"
							role="presentation"
							style="transform: translateX({swipeX[note.id] ?? 0}px); transition: {swipeActive === note.id ? 'none' : 'transform 250ms cubic-bezier(.2,.8,.2,1)'}"
							ontouchstart={(e) => onSwipeStart(e, note.id)}
							ontouchmove={(e) => onSwipeMove(e, note.id)}
							ontouchend={() => onSwipeEnd(note.id)}
						>
							<div class="note-row-body" role="listitem">
								<div
									class="note-btn"
									role="button"
									tabindex="0"
									onclick={() => onNoteClick(note.id)}
									onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onNoteClick(note.id)}
								>
									<div class="note-row-top">
										<span class="note-title">{note.title || 'Untitled'}</span>
									</div>
									{#if preview.length}
										<span class="note-preview">{#each preview as seg}{#if seg.link}<span class={['preview-link', { 'preview-bold': seg.bold }]}>{seg.text}</span>{:else if seg.bold}<span class="preview-bold">{seg.text}</span>{:else}{seg.text}{/if}{/each}</span>
									{/if}
									<span class="note-date">
										{new Date(note.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {new Date(note.updated_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
									</span>
								</div>
								<!-- Desktop action buttons -->
								<div class="note-hover-actions">
									<button class="act-btn" onclick={() => unarchive(note.id)} title="Restore from archive" aria-label="Restore from archive">
										<ArchiveRestore size={14} />
									</button>
									{#if canArchiveOrDelete(note)}
										<button class="act-btn danger" onclick={() => deleteNote(note.id)} title="Delete permanently" aria-label="Delete permanently">
											<Trash2 size={14} />
										</button>
									{/if}
								</div>
							</div>

							<!-- Inline swipe action buttons (mobile only) -->
							<div class="mob-swipe-actions">
								<button
									class="mob-swipe-btn mob-swipe-restore"
									onclick={(e) => { e.stopPropagation(); resetSwipe(note.id); void unarchive(note.id); }}
									aria-label="Restore note"
								>
									<ArchiveRestore size={20} aria-hidden="true" />
									<span>Restore</span>
								</button>
								{#if canArchiveOrDelete(note)}
									<button
										class="mob-swipe-btn mob-swipe-delete"
										onclick={(e) => { e.stopPropagation(); resetSwipe(note.id); void deleteNote(note.id); }}
										aria-label="Delete note"
									>
										<Trash2 size={20} aria-hidden="true" />
										<span>Delete</span>
									</button>
								{/if}
							</div>
						</div>

						<!-- Desktop expanded body -->
						{#if expandedId === note.id}
							<div class="note-body">
								<pre class="body-text">{note.body || '(empty)'}</pre>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	<MobileTabBar activeTab="archive" />
</div>

<style>
	/* ── Base ── */
	.action-error { padding: 0.75rem 1rem; background: #fee2e2; color: #991b1b; }
	.archive-page {
		height: 100dvh;
		overflow-y: auto;
		background: var(--bg);
		font-family: var(--sans);
	}

	/* ── Desktop wordmark ── */
	.wordmark {
		position: fixed;
		top: 1.25rem; left: 1.25rem;
		z-index: 10;
		font-family: var(--serif);
		font-weight: 800;
		font-size: 1.5rem;
		letter-spacing: -0.04em;
		line-height: 1;
		color: var(--text);
		text-decoration: none;
		display: inline-flex;
		align-items: baseline;
	}
	.wordmark:hover { opacity: 0.8; }
	.wordmark-dot {
		display: inline-block;
		width: 7px; height: 7px;
		border-radius: 50%;
		background: var(--accent);
		margin-left: 3px; margin-bottom: 1px;
	}

	/* ── Desktop inner ── */
	.archive-inner {
		max-width: 1040px;
		margin: 0 auto;
		padding: 0 3rem;
	}

	/* ── Desktop page header ── */
	.page-header {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		/* 3.5rem top clears the fixed .wordmark (top: 1.25rem, ~1.5rem tall)
		   so the page title doesn't overlap it on narrow desktop widths. */
		padding: 3.5rem 0 1.5rem;
		border-bottom: 1px solid var(--border);
	}
	.back-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.25rem;
		color: var(--text-3);
		text-decoration: none;
	}
	.back-btn:hover { color: var(--text); }
	.page-title {
		font-family: var(--serif);
		font-weight: 700;
		font-size: 2.125rem;
		letter-spacing: -0.04em;
		line-height: 1;
		color: var(--text);
		margin: 0;
	}
	.accent-dot { color: var(--accent); }

	.status { color: var(--text-4); padding: 2rem 0; font-size: 0.875rem; }

	.search-box {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 1rem 0;
		padding: 0.625rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 0.375rem;
		color: var(--text-4);
	}
	.search-box:focus-within { border-color: var(--accent); }
	.search-box input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: var(--text); font: inherit; }
	.search-box button { display: flex; border: 0; background: none; color: var(--text-3); cursor: pointer; }

	/* ── Note list (shared desktop/mobile) ── */
	.note-list { list-style: none; margin: 0; padding: 0; }

	.note-item { border-bottom: 1px solid var(--border); }
	.note-item:first-child { border-top: 1px solid var(--border); }

	/* Desktop note button */
	.note-btn {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
		padding: 0.75rem 0;
		background: none;
		border: none;
		cursor: pointer;
		text-align: left;
		width: 100%;
		font-family: var(--sans);
	}
	.note-btn:hover .note-title { color: var(--accent); }

	.note-row-top { display: contents; }

	.note-title {
		font-family: var(--serif);
		font-weight: 600;
		font-size: 1rem;
		color: var(--text);
		flex-shrink: 0;
	}
	.note-date {
		font-size: 0.6875rem;
		color: var(--text-4);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	/* Desktop hover actions */
	.note-row-body { display: flex; align-items: center; gap: 0.5rem; }
	.note-hover-actions { display: flex; gap: 1px; flex-shrink: 0; margin-left: auto; }
	.act-btn {
		display: flex;
		align-items: center;
		padding: 0.3rem 0.35rem;
		background: none;
		border: 1px solid transparent;
		border-radius: 2px;
		cursor: pointer;
		color: var(--text-3);
		opacity: 0;
	}
	.note-row-body:hover .act-btn { opacity: 1; }
	.act-btn:hover { background: var(--bg-hover); color: var(--text-2); }
	.act-btn.danger:hover { background: var(--danger-bg); color: var(--danger); }

	/* Desktop expanded body */
	.note-body {
		border-top: 1px solid var(--border);
		background: var(--bg-alt);
		padding: 0.75rem 0 1rem;
	}
	.body-text {
		margin: 0;
		font-family: var(--mono);
		font-size: 0.8125rem;
		color: var(--text-3);
		white-space: pre-wrap;
		word-break: break-word;
		line-height: 1.5;
	}

	/* Hide preview and mobile elements on desktop */
	.note-preview { display: none; }
	.mob-header, .mob-empty-state, .mob-swipe-actions { display: none; }
	.swipe-row { display: contents; }

	/* ── Mobile ── */
	@media (max-width: 640px) {
		.archive-page {
			display: flex;
			flex-direction: column;
			overflow: hidden;
		}

		/* Hide desktop-only elements */
		.wordmark, .page-header, .desk-only { display: none !important; }

		/* Mobile shaded header — matches note list mob-header */
		.mob-header {
			display: flex;
			flex-direction: column;
			padding: calc(env(safe-area-inset-top, 0px) + 14px) 20px 12px;
			background: var(--bg-alt);
			flex-shrink: 0;
		}
		.mob-header-row {
			display: flex;
			align-items: center;
			height: 36px;
		}
		.mob-back-btn {
			display: flex;
			align-items: center;
			justify-content: center;
			width: 36px;
			height: 36px;
			color: var(--text-3);
			text-decoration: none;
			flex-shrink: 0;
			margin-left: -8px;
			margin-right: 2px;
		}
		.mob-back-btn:hover { color: var(--text); }
		.mob-wordmark {
			font-family: var(--serif);
			font-size: 26px;
			font-weight: 700;
			line-height: 1;
			color: var(--text);
		}
		.mob-wordmark-dot { color: var(--accent); }

		/* Scrollable inner */
		.archive-inner { padding: 0; flex: 1; overflow-y: auto; min-height: 0; }
		.search-box { margin: 12px 20px; }
		.status { padding-left: 20px; padding-right: 20px; }

		/* Empty state */
		.mob-empty-state {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			padding: 4rem 2rem;
			text-align: center;
			gap: 0.5rem;
		}
		.mob-empty-icon {
			width: 64px; height: 64px;
			border-radius: 50%;
			background: var(--bg-alt);
			display: flex;
			align-items: center;
			justify-content: center;
			color: var(--text-3);
			margin-bottom: 0.75rem;
		}
		.mob-empty-title { font-family: var(--serif); font-size: 1.125rem; font-weight: 700; color: var(--text); margin: 0; }
		.mob-empty-sub { font-size: 0.875rem; color: var(--text-3); margin: 0; max-width: 240px; }

		/* Note items — swipeable */
		.note-item { overflow: hidden; }

		/* Inline flex row: note content + action buttons side by side */
		.swipe-row {
			display: flex;
			align-items: stretch;
			will-change: transform;
		}

		/* Row body fills full item width; buttons sit to the right, clipped by overflow: hidden */
		.note-row-body {
			flex: 0 0 100vw;
			min-width: 0;
			background: var(--bg);
		}

		.mob-swipe-actions {
			display: flex;
			flex-shrink: 0;
		}

		.mob-swipe-btn {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			width: 72px;
			gap: 4px;
			border: none;
			cursor: pointer;
			color: #FBF7F0;
			font-family: var(--sans);
			font-size: 11px;
			font-weight: 600;
			letter-spacing: 0.3px;
		}
		.mob-swipe-restore { background: var(--gesture-archive); }
		.mob-swipe-delete  { background: var(--gesture-delete); }

		/* Note button — exactly matches note list */
		.note-btn {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			padding: 16px 20px 12px;
			gap: 0;
		}
		.note-btn:hover .note-title { color: var(--text); }

		.note-row-top { display: flex; width: 100%; }

		.note-title {
			font-weight: 700;
			font-size: 18px;
			letter-spacing: -0.1px;
			line-height: 1.25;
			color: var(--text);
			flex: 1;
		}

		.note-preview {
			display: block;
			position: relative;
			max-height: 2.8em;
			overflow: hidden;
			font-family: var(--sans);
			font-size: 14px;
			color: var(--text-3);
			line-height: 1.4;
			margin: 4px 0 6px;
			white-space: pre-line;
			overflow-wrap: anywhere;
			width: 100%;
		}
		.note-preview::after {
			content: '';
			position: absolute;
			top: 1.4em; bottom: 0; left: 0; right: 0;
			background: linear-gradient(to bottom, transparent, var(--bg));
			pointer-events: none;
		}
		.preview-link {
			text-decoration: underline;
			text-decoration-thickness: 1px;
			text-underline-offset: 2px;
			/* Preview links are indicators only — the row opens the note. */
			pointer-events: none;
		}
		/* Headings keep the preview's size and only gain weight. */
		.preview-bold { font-weight: 700; }

		.note-date { font-size: 12px; letter-spacing: 0.1px; color: var(--text-4); }

		.note-hover-actions { display: none; }
		.note-body { display: none; }
	}

	@media (min-width: 641px) {
		.mob-header, .mob-empty-state, .mob-swipe-actions { display: none !important; }
	}
</style>
