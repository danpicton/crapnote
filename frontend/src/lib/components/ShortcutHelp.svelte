<script lang="ts">
	import { X } from 'lucide-svelte';
	import { shortcuts } from '$lib/stores/shortcuts.svelte';

	interface Props {
		open: boolean;
		onclose: () => void;
	}

	let { open = false, onclose }: Props = $props();

	function handleKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onclose();
		}
	}
</script>

<svelte:window onkeydown={open ? handleKey : undefined} />

{#if open}
	<div
		class="ui-scrim"
		role="presentation"
		onclick={onclose}
	></div>
	<div class="ui-dialog sc-modal" role="dialog" aria-modal="true" aria-labelledby="sc-title">
		<header class="sc-head">
			<h2 id="sc-title" class="ui-heading">Keyboard shortcuts</h2>
			<button class="ui-icon-btn" onclick={onclose} aria-label="Close"><X size={18} aria-hidden="true" /></button>
		</header>
		<ul class="sc-list">
			{#each shortcuts.list as s (s.id)}
				<li>
					<span>{s.description}</span>
					<kbd class="ui-kbd">{shortcuts.displayCombo(s.combo)}</kbd>
				</li>
			{/each}
		</ul>
		<footer>
			<p class="ui-hint">Customise shortcuts in Settings → Keyboard shortcuts.</p>
		</footer>
	</div>
{/if}

<style>
	.sc-modal { width: 32rem; }
	.sc-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.375rem; }
	.sc-list { list-style: none; padding: 0; margin: 0 0 0.875rem; }
	.sc-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--border);
		font-size: 0.875rem;
		color: var(--text-2);
	}
</style>
