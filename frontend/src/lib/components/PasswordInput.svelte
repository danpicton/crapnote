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
		class="ui-input"
		type={visible ? 'text' : 'password'}
		value={value}
		autocomplete={autocomplete ?? 'current-password'}
		{placeholder}
		{required}
		{disabled}
		aria-invalid={invalid || undefined}
		oninput={handleInput}
	/>
	<button
		type="button"
		class="ui-icon-btn toggle"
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
	.pw-wrap { position: relative; }
	.pw-wrap input { padding-right: 2.5rem; }

	.toggle {
		position: absolute;
		right: 0.125rem;
		top: 50%;
		transform: translateY(-50%);
	}
	@media (max-width: 640px) {
		.pw-wrap input { padding-right: 3rem; }
	}
</style>
