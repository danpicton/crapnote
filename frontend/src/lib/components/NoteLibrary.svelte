<script lang="ts" module>
	import type { Trash2 } from 'lucide-svelte';

	type Icon = typeof Trash2;

	export interface LibraryNote {
		id: number;
		title: string;
		body: string;
		/** The line under the title: when it was put here, how long it has. */
		meta: string;
		/** Draws attention to the line above. */
		urgent?: boolean;
	}

	export interface LibraryAction {
		/** On the open note's button. */
		label: string;
		/** On the icon in the list; says more, as it has no visible words. */
		title: string;
		icon: Icon;
		danger?: boolean;
		run: (id: number) => void | Promise<void>;
		/** Leaves the action off a note it cannot be done to. */
		allowed?: (id: number) => boolean;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { ChevronLeft, Search, X } from 'lucide-svelte';
	import { notePreviewSegments } from '$lib/notePreview';
	import Editor from './Editor.svelte';

	/**
	 * Notes that have been put away — the Archive and the Trash — as a list
	 * with the open note beside it, to read but not to edit.
	 */
	interface Props {
		notes: LibraryNote[];
		/** Names the list: "archive", "trash". */
		name: string;
		status: 'loading' | 'offline' | 'failed' | 'ready';
		search: string;
		searchPlaceholder: string;
		onsearch: () => void;
		actions: LibraryAction[];
		empty: { icon: Icon; title: string; text: string };
		messages: { offline: string; failed: string; noMatch: (search: string) => string };
		/** Phones: go to the note's own screen. Without it, it opens over the list. */
		openOnPhone?: (id: number) => void;
		/** Phones: reveal the row's actions with a swipe instead of showing them. */
		swipe?: boolean;
	}

	let {
		notes, name, status, search = $bindable(), searchPlaceholder, onsearch, actions, empty, messages,
		openOnPhone, swipe = false,
	}: Props = $props();

	const PHONE = '(max-width: 640px)';
	let phone = $state(window.matchMedia(PHONE).matches);
	onMount(() => {
		const query = window.matchMedia(PHONE);
		const update = () => { phone = query.matches; };
		query.addEventListener('change', update);
		return () => query.removeEventListener('change', update);
	});

	let openId = $state<number | null>(null);
	// Where the open note was, so that when it is restored or deleted its
	// neighbour takes its place instead of the list jumping to the top.
	let openIndex = $state(0);
	const open = $derived(
		notes.find((n) => n.id === openId) ??
			(phone ? null : (notes[Math.min(openIndex, notes.length - 1)] ?? null))
	);

	function openNote(id: number) {
		if (swipedId !== null) { closeSwipe(); return; }
		if (phone && openOnPhone) { openOnPhone(id); return; }
		openId = id;
		openIndex = notes.findIndex((n) => n.id === id);
	}

	const actionsFor = (id: number) => actions.filter((a) => a.allowed?.(id) ?? true);

	// ── Swipe left for the actions ──
	const ACTION_WIDTH = 72;
	let swipedId = $state<number | null>(null);
	let swipeX = $state(0);
	let swiping = $state(false);
	let startX = 0;
	let startY = 0;
	let baseX = 0;
	let horizontal = false;

	function closeSwipe() {
		swipedId = null;
		swipeX = 0;
	}

	function onSwipeStart(e: TouchEvent, id: number) {
		if (!swipe) return;
		startX = e.touches[0].clientX;
		startY = e.touches[0].clientY;
		baseX = swipedId === id ? swipeX : 0;
		horizontal = false;
		swiping = true;
	}

	function onSwipeMove(e: TouchEvent, id: number) {
		if (!swiping) return;
		const dx = e.touches[0].clientX - startX;
		const dy = e.touches[0].clientY - startY;
		if (!horizontal) {
			if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
			if (Math.abs(dy) > Math.abs(dx)) { swiping = false; return; }
			horizontal = true;
		}
		e.preventDefault();
		swipedId = id;
		swipeX = Math.min(0, Math.max(-actionsFor(id).length * ACTION_WIDTH - 36, baseX + dx));
	}

	function onSwipeEnd() {
		if (!swiping) return;
		swiping = false;
		if (swipedId !== null && swipeX <= -60) swipeX = -actionsFor(swipedId).length * ACTION_WIDTH;
		else closeSwipe();
	}
</script>

<div class={['library', { reading: phone && open }]}>
	<div class="list-pane">
		<div class="ui-search search">
			<Search size={14} aria-hidden="true" />
			<input
				type="search"
				aria-label="Search {name}"
				placeholder={searchPlaceholder}
				bind:value={search}
				oninput={onsearch}
			/>
			{#if search}
				<button aria-label="Clear search" onclick={() => { search = ''; onsearch(); }}>
					<X size={14} aria-hidden="true" />
				</button>
			{/if}
		</div>

		{#if status === 'loading'}
			<div class="ui-empty"><p>Loading…</p></div>
		{:else if status === 'offline' || status === 'failed'}
			<div class="ui-empty"><p>{messages[status]}</p></div>
		{:else if notes.length === 0 && search}
			<div class="ui-empty"><p>{messages.noMatch(search)}</p></div>
		{:else if notes.length === 0}
			<div class="ui-empty">
				<empty.icon size={28} aria-hidden="true" />
				<h2 class="ui-heading">{empty.title}</h2>
				<p>{empty.text}</p>
			</div>
		{:else}
			<ul class="rows">
				{#each notes as note (note.id)}
					{const preview = $derived(notePreviewSegments(note.body))}
					{const x = $derived(swipedId === note.id ? swipeX : 0)}
					<li class={['entry', { open: open?.id === note.id }]}>
						<div
							class="slide"
							role="presentation"
							style:transform={x ? `translateX(${x}px)` : undefined}
							style:transition={swiping ? 'none' : undefined}
							ontouchstart={(e) => onSwipeStart(e, note.id)}
							ontouchmove={(e) => onSwipeMove(e, note.id)}
							ontouchend={onSwipeEnd}
						>
							<button
								type="button"
								class="row"
								aria-current={open?.id === note.id ? 'true' : undefined}
								onclick={() => openNote(note.id)}
							>
								<span class="note-title">{note.title || 'Untitled'}</span>
								{#if preview.length}
									<span class="preview">{preview.map((segment) => segment.text).join('')}</span>
								{/if}
								<span class={['meta', { urgent: note.urgent }]}>{note.meta}</span>
							</button>
							<div class={['row-actions', { 'swipe-only': swipe }]}>
								{#each actionsFor(note.id) as action (action.label)}
									<button
										class={['ui-icon-btn', { 'ui-icon-btn-danger': action.danger }]}
										title={action.title}
										aria-label={action.title}
										onclick={() => void action.run(note.id)}
									>
										<action.icon size={15} aria-hidden="true" />
									</button>
								{/each}
							</div>
							{#if phone && swipe}
								<div class="swipe-actions">
									{#each actionsFor(note.id) as action (action.label)}
										<button
											class={['swipe-btn', { 'swipe-danger': action.danger }]}
											onclick={() => { closeSwipe(); void action.run(note.id); }}
										>
											<action.icon size={20} aria-hidden="true" />
											<span>{action.label}</span>
										</button>
									{/each}
								</div>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if open}
		<article class="reader">
			<div class="reader-bar">
				{#if phone}
					<button class="ui-icon-btn reader-back" aria-label="Back to {name}" onclick={() => (openId = null)}>
						<ChevronLeft size={20} aria-hidden="true" />
					</button>
				{/if}
				<span class={['reader-meta', { urgent: open.urgent }]}>{open.meta}</span>
				{#each actionsFor(open.id) as action (action.label)}
					<button
						class={['ui-btn', { 'ui-btn-danger': action.danger }]}
						onclick={() => void action.run(open.id)}
					>
						<action.icon size={15} aria-hidden="true" />{action.label}
					</button>
				{/each}
			</div>
			<h2 class="reader-title">{open.title || 'Untitled'}</h2>
			{#key open.id}
				<Editor value={open.body} readonly />
			{/key}
		</article>
	{:else if !phone}
		<div class="reader reader-blank"></div>
	{/if}
</div>

<style>
	.library { flex: 1; min-height: 0; display: flex; }

	.list-pane {
		box-sizing: border-box;
		width: 340px;
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		border-right: var(--edge) solid var(--border);
		background: var(--bg-alt);
	}
	.search { margin: 0.75rem 1rem; flex-shrink: 0; }

	.rows {
		flex: 1;
		min-height: 0;
		overflow: hidden auto;
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--border);
		scrollbar-width: thin;
		scrollbar-color: var(--border-md) transparent;
	}
	.entry {
		overflow: hidden;
		border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
	}
	.entry:hover { background: var(--bg-hover); }
	.entry.open { background: var(--bg-select); box-shadow: inset 3px 0 0 var(--accent); }

	.slide { position: relative; transition: transform 250ms cubic-bezier(.2,.8,.2,1); }
	.row {
		box-sizing: border-box;
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 0.625rem 1.125rem 0.5625rem;
		border: none;
		background: none;
		color: var(--text);
		font-family: var(--sans);
		text-align: left;
		cursor: pointer;
	}
	.row:focus-visible { outline-offset: -2px; }
	.row > span {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.note-title {
		font-family: var(--serif);
		font-size: var(--row-title);
		font-weight: var(--heading-weight);
		letter-spacing: var(--heading-track);
		line-height: 1.3;
	}
	.preview { margin-top: 0.0625rem; font-size: 0.8125rem; line-height: 1.45; color: var(--text-3); }
	.meta {
		margin-top: 0.1875rem;
		font-size: 0.71875rem;
		line-height: 1.5;
		font-variant-numeric: tabular-nums;
		color: var(--text-3);
	}
	.urgent { color: var(--danger); font-weight: 600; }

	.row-actions {
		position: absolute;
		right: 0.5rem;
		bottom: 0.1875rem;
		display: flex;
		opacity: 0;
		transition: opacity 0.1s;
	}
	.entry:hover .row-actions,
	.row-actions:focus-within { opacity: 1; }
	.row-actions .ui-icon-btn { width: 1.75rem; height: 1.75rem; }

	/* ── The open note ── */
	.reader { flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--bg); }
	.reader-bar {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.375rem 0.5rem;
		min-height: 3.25rem;
		padding: 0.375rem 1.25rem 0.375rem 2rem;
		border-bottom: 1px solid var(--border);
		background: var(--bg-toolbar);
		flex-shrink: 0;
	}
	.reader-meta { margin-right: auto; font-size: 0.8125rem; color: var(--text-3); white-space: nowrap; }
	.reader-meta.urgent { color: var(--danger); }
	.reader-title {
		margin: 0;
		padding: 1.25rem 2rem 0.625rem;
		border-bottom: 1px solid var(--border);
		font-family: var(--serif);
		font-size: var(--title-size);
		font-weight: var(--prose-heading-weight);
		letter-spacing: var(--prose-heading-track);
		line-height: 1.25;
		color: var(--text);
		overflow-wrap: anywhere;
	}

	@media (max-width: 640px) {
		.list-pane { width: 100%; border-right: none; background: var(--bg); }
		.search { margin: 0; border-width: 0 0 1px; border-radius: 0; padding-inline: 1.25rem; box-shadow: none; }
		.rows { border-top: none; }
		.reading .list-pane { display: none; }
		.entry.open { background: none; box-shadow: none; }

		.slide { display: flex; align-items: center; }
		.row { flex: 1; min-width: 0; padding: 0.875rem 1.25rem 0.75rem; }
		.preview { font-size: 0.875rem; }
		.meta { font-size: 0.78125rem; }
		.row-actions { position: static; opacity: 1; padding-right: 0.5rem; }
		.row-actions .ui-icon-btn { width: 2.75rem; height: 2.75rem; }
		.row-actions.swipe-only { display: none; }

		.swipe-actions { position: absolute; left: 100%; top: 0; bottom: 0; display: flex; }
		.swipe-btn {
			width: 72px;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 0.25rem;
			padding: 0 0.25rem;
			border: none;
			background: var(--gesture-archive);
			color: var(--gesture-tx);
			font-family: var(--sans);
			font-size: 0.6875rem;
			font-weight: 600;
			line-height: 1.15;
			cursor: pointer;
		}
		.swipe-danger { background: var(--gesture-delete); }

		/* Reading takes the whole screen, like a note does. */
		.reader { position: fixed; inset: 0; z-index: 50; }
		.reader-bar { padding: calc(env(safe-area-inset-top, 0px) + 6px) 12px 6px; }
		.reader-back { margin-right: auto; }
		.reader-meta { order: 1; flex-basis: 100%; margin: 0; padding: 0 0.625rem 0.25rem; }
		.reader-bar .ui-btn { padding-inline: 0.75rem; font-size: 0.8125rem; }
		.reader-title { padding: 1.125rem 1.375rem 0.625rem; font-size: var(--title-size-mobile); }
		.reader :global(.editor-container) { padding: 0.75rem 1.375rem; }
	}
</style>
