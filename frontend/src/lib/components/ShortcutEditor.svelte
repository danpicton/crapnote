<script lang="ts">
	import { RotateCcw } from 'lucide-svelte';
	import { shortcuts, formatCombo, type ShortcutId } from '$lib/stores/shortcuts.svelte';

	let recordingId = $state<ShortcutId | null>(null);
	// Force re-reading shortcuts.list on each render by tracking a tick.
	let tick = $state(0);

	const rows = $derived.by(() => {
		void tick;
		return shortcuts.list;
	});

	const MODIFIER_ONLY = new Set(['Control', 'Shift', 'Alt', 'Meta', 'Command', 'OS']);

	function onKeydown(e: KeyboardEvent) {
		if (recordingId == null) return;
		// Ignore pure modifier presses — wait for the actual key.
		if (MODIFIER_ONLY.has(e.key)) return;
		if (e.key === 'Escape') {
			// Cancel recording without saving.
			recordingId = null;
			e.preventDefault();
			return;
		}
		e.preventDefault();
		e.stopPropagation();

		const combo = formatCombo({
			key: e.key.length === 1 ? e.key.toLowerCase() : e.key,
			ctrl: e.ctrlKey || e.metaKey,
			shift: e.shiftKey,
			alt: e.altKey,
		});
		shortcuts.setBinding(recordingId, combo);
		recordingId = null;
		tick += 1;
	}

	function startRecording(id: ShortcutId) {
		recordingId = id;
	}

	function resetOne(id: ShortcutId) {
		shortcuts.resetBinding(id);
		tick += 1;
	}

	function resetAll() {
		shortcuts.resetAll();
		tick += 1;
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="shortcut-editor">
	<div class="row row-header ui-label">
		<span class="col-desc">Action</span>
		<span class="col-combo">Shortcut</span>
		<span class="col-actions"></span>
	</div>
	<ul class="rows">
		{#each rows as row (row.id)}
			<li class="row" data-testid="shortcut-row-{row.id}">
				<span class="col-desc">{row.description}</span>
				<span class="col-combo">
					{#if recordingId === row.id}
						<em class="recording">Press a combo… (Esc to cancel)</em>
					{:else}
						<kbd class="ui-kbd">{shortcuts.displayCombo(row.combo)}</kbd>
					{/if}
				</span>
				<span class="col-actions">
					<button
						type="button"
						class="ui-btn"
						data-role="record"
						onclick={() => startRecording(row.id)}
						disabled={recordingId != null && recordingId !== row.id}
					>
						{recordingId === row.id ? 'Recording…' : 'Record'}
					</button>
					<button
						type="button"
						data-role="reset"
						class="ui-icon-btn"
						onclick={() => resetOne(row.id)}
						title="Reset to default"
						aria-label="Reset {row.description} to default"
					>
						<RotateCcw size={15} aria-hidden="true" />
					</button>
				</span>
			</li>
		{/each}
	</ul>
	<button type="button" class="ui-btn reset-all" onclick={resetAll}>Reset all to defaults</button>
</div>

<style>
	.rows { list-style: none; padding: 0; margin: 0; }
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 10rem 8.5rem;
		gap: 0.75rem;
		align-items: center;
		padding: 0.375rem 0;
		border-bottom: 1px solid var(--border);
	}
	.rows .row { font-family: var(--sans); font-size: 0.875rem; color: var(--text-2); }
	.recording { font-size: 0.8125rem; color: var(--accent-tx); }
	.col-actions { display: flex; justify-content: flex-end; gap: 0.25rem; align-items: center; }
	.col-actions .ui-btn { min-height: 1.875rem; padding: 0.25rem 0.625rem; font-size: 0.75rem; }
	.reset-all { margin-top: 1rem; }
</style>
