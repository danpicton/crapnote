<script lang="ts">
	import { Eye, EyeOff } from 'lucide-svelte';

	type Autocomplete =
		| 'current-password'
		| 'new-password'
		| 'off'
		| 'on';

	interface Props {
		id: string;
		name?: string;
		value: string;
		autocomplete?: Autocomplete;
		placeholder?: string;
		required?: boolean;
		disabled?: boolean;
		invalid?: boolean;
		onchange?: (value: string) => void;
		oninput?: (value: string) => void;
	}

	let {
		id,
		name,
		value = $bindable(''),
		autocomplete,
		placeholder,
		required = false,
		disabled = false,
		invalid = false,
		onchange,
		oninput,
	}: Props = $props();

	let visible = $state(false);

	function handleInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		value = target.value;
		oninput?.(target.value);
		onchange?.(target.value);
	}
</script>

<div class={['pw-wrap', { 'pw-wrap-invalid': invalid }]}>
	<input
		{id}
		{name}
		type={visible ? 'text' : 'password'}
		value={value}
		autocomplete={autocomplete ?? 'current-password'}
		{placeholder}
		{required}
		{disabled}
		oninput={handleInput}
	/>
	<button
		type="button"
		class="toggle"
		onclick={() => (visible = !visible)}
		aria-label={visible ? 'Hide password' : 'Show password'}
		title={visible ? 'Hide password' : 'Show password'}
		tabindex="-1"
	>
		{#if visible}
			<EyeOff size={16} />
		{:else}
			<Eye size={16} />
		{/if}
	</button>
</div>

<style>
	.pw-wrap {
		position: relative;
		display: flex;
		align-items: stretch;
	}

	.pw-wrap input {
		flex: 1;
		min-width: 0;
		padding: 0.4rem 2.25rem 0.4rem 0.625rem;
		border: 1px solid var(--border-md);
		border-radius: 0;
		font-size: 0.875rem;
		font-family: var(--sans);
		background: var(--bg);
		color: var(--text);
	}

	.pw-wrap input:focus {
		outline: none;
		border-color: var(--accent);
	}

	/* Invalid state — applied by the parent when a required field fails
	   submission validation. Cleared by the parent on the next input. */
	.pw-wrap-invalid input {
		border-color: var(--danger) !important;
		border-width: 2px !important;
		background: var(--danger-bg) !important;
	}

	.toggle {
		position: absolute;
		right: 0.25rem;
		top: 50%;
		transform: translateY(-50%);
		display: flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		padding: 0;
		border: none;
		border-radius: 0.25rem;
		background: transparent;
		color: var(--text-3);
		cursor: pointer;
	}

	.toggle:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.toggle:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
</style>
