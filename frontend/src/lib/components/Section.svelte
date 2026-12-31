<script lang="ts">
	import type { Snippet } from 'svelte';

	/** One titled block of a settings-style screen. */
	interface Props {
		id: string;
		title: string;
		hint?: Snippet;
		children: Snippet;
		/** Left off phones, for things a phone has no use for. */
		desktopOnly?: boolean;
	}

	let { id, title, hint, children, desktopOnly = false }: Props = $props();
</script>

<section {id} class={{ 'desktop-only': desktopOnly }}>
	<h2 class="ui-heading">{title}</h2>
	{#if hint}<p class="ui-hint">{@render hint()}</p>{/if}
	<div class="content">{@render children()}</div>
</section>

<style>
	section { padding: 1.75rem 0 2rem; }
	section + :global(section) { border-top: 1px solid var(--border); }
	.ui-hint { margin-top: 0.25rem; }
	.content { margin-top: 1.125rem; }

	@media (max-width: 640px) {
		section { padding: 1.375rem 0 1.625rem; }
		.desktop-only { display: none; }
	}
</style>
