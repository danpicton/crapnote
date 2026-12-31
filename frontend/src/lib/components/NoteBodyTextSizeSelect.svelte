<script lang="ts">
	import {
		noteBodyTextSize,
		type NoteBodyTextSizeId,
	} from '$lib/stores/noteBodyTextSize.svelte';
</script>

<label class="text-size-control">
	<span>Text size</span>
	<select
		class="ui-input"
		aria-label="Text size"
		value={noteBodyTextSize.current}
		onchange={(event) => noteBodyTextSize.set((event.currentTarget as HTMLSelectElement).value as NoteBodyTextSizeId)}
	>
		{#each noteBodyTextSize.sizes as size}
			<option value={size.id}>{size.label}</option>
		{/each}
	</select>
</label>

<style>
	.text-size-control {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0 0.375rem;
		font-family: var(--sans);
		font-size: 0.75rem;
		color: var(--text-3);
		white-space: nowrap;
	}

	select {
		width: auto;
		min-height: 1.875rem;
		padding-block: 0.125rem;
		font-size: 0.8125rem;
		cursor: pointer;
	}

</style>
