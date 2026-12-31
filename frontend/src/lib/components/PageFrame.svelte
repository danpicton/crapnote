<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { ChevronLeft } from 'lucide-svelte';
	import MobileTabBar from './MobileTabBar.svelte';

	/**
	 * What every screen but the notes list has in common: its title where the
	 * list has the wordmark, a way back, Escape to take it, and the phone tabs.
	 */
	interface Props {
		title: string;
		tab: 'archive' | 'trash' | 'settings';
		back?: { href: '/' | '/settings'; label: string };
		/** Beside the title. */
		actions?: Snippet;
		children: Snippet;
	}

	let { title, tab, back = { href: '/', label: 'Back to notes' }, actions, children }: Props = $props();

	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented) return;
		const target = e.target instanceof Element ? e.target : null;
		if (!target?.closest('input, textarea, select, [contenteditable]')) void goto(back.href);
	}
</script>

<svelte:window {onkeydown} />

<div class="page">
	<header class="head">
		<a href={back.href} class={['ui-icon-btn', 'back', { 'on-rail': back.href === '/' }]} aria-label={back.label} title={back.label}>
			<ChevronLeft size={20} aria-hidden="true" />
		</a>
		<h1 class="ui-title">{title}<span class="ui-dot" aria-hidden="true"></span></h1>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</header>
	<div class="body">{@render children()}</div>
	<MobileTabBar activeTab={tab} />
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		background: var(--bg);
		font-family: var(--sans);
	}
	.head {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		flex-shrink: 0;
		min-height: 4rem;
		padding: 0.75rem 1.25rem 0.75rem 1.125rem;
		border-bottom: 1px solid var(--border);
		background: var(--bg-alt);
	}
	.actions { display: flex; gap: 0.5rem; margin-left: auto; }
	.back { margin-left: -0.5rem; }
	/* The rail already goes to the notes; phones have no rail. */
	@media (min-width: 641px) {
		.on-rail { display: none; }
	}
	.body { flex: 1; min-height: 0; display: flex; flex-direction: column; }

	@media (max-width: 640px) {
		.head { padding: calc(env(safe-area-inset-top, 0px) + 10px) 16px 10px; }
		.back { margin-left: -10px; }
	}
</style>
