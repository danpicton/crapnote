<script lang="ts">
	import type { Snippet } from 'svelte';

	/** The screen in front of the notes: logging in, setting a password, unlocking offline. */
	let { intro, children }: { intro?: Snippet; children: Snippet } = $props();
</script>

<main class="gate">
	<div class="box">
		<a href="/" class="ui-title brand">Crapnote<span class="ui-dot" aria-hidden="true"></span></a>
		{#if intro}<div class="intro">{@render intro()}</div>{/if}
		{@render children()}
	</div>
</main>

<style>
	.gate {
		box-sizing: border-box;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 2rem 1.25rem;
		background: var(--bg);
	}
	.box {
		box-sizing: border-box;
		width: 100%;
		max-width: 26rem;
		padding: 2.25rem 2.25rem 2.5rem;
		border: var(--edge) solid var(--border);
		border-radius: var(--radius-lg);
		background-color: var(--bg-alt);
	}
	.brand { font-size: 2.75rem; }
	.intro {
		margin-top: 0.75rem;
		font-family: var(--sans);
		font-size: 0.9375rem;
		line-height: 1.5;
		color: var(--text-3);
	}
	.intro :global(p) { margin: 0; text-wrap: balance; }
	.intro :global(p + p) { margin-top: 0.375rem; }
	.box :global(form) { display: flex; flex-direction: column; gap: 1rem; margin-top: 1.75rem; }
	.box :global(form .ui-btn) { width: 100%; min-height: 2.75rem; margin-top: 0.5rem; font-size: 0.9375rem; }

	@media (max-width: 640px) {
		.gate { padding: 1.5rem; }
		.box { padding: 0; border: none; background: none; }
	}
</style>
