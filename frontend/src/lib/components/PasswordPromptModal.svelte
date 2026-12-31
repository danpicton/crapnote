<script lang="ts">
	import PasswordInput from './PasswordInput.svelte';

	interface Props {
		open: boolean;
		title: string;
		submittingLabel?: string;
		submitLabel?: string;
		submitting?: boolean;
		externalError?: string;
		onsubmit: (password: string) => void;
		oncancel: () => void;
	}

	let {
		open,
		title,
		submitLabel = 'Save',
		submittingLabel = 'Saving…',
		submitting = false,
		externalError = '',
		onsubmit,
		oncancel,
	}: Props = $props();

	let pw = $state('');
	let confirm = $state('');
	let error = $state('');

	// Reset fields whenever the modal reopens.
	$effect(() => {
		if (open) {
			pw = '';
			confirm = '';
			error = '';
		}
	});

	function handleKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			oncancel();
		}
	}

	function handleSubmit(e: Event) {
		e.preventDefault();
		error = '';
		if (pw.length < 12) {
			error = 'Password must be at least 12 characters.';
			return;
		}
		if (pw !== confirm) {
			error = 'Passwords do not match.';
			return;
		}
		onsubmit(pw);
	}
</script>

<svelte:window onkeydown={open ? handleKey : undefined} />

{#if open}
	<div class="ui-scrim" role="presentation" onclick={oncancel}></div>
	<div class="ui-dialog pm-modal" role="dialog" aria-modal="true" aria-labelledby="pm-title">
		<h2 id="pm-title" class="ui-heading">{title}</h2>

		<form class="pm-form" onsubmit={handleSubmit}>
			{#if error || externalError}
				<p role="alert" class="ui-message ui-message-error">{error || externalError}</p>
			{/if}

			<div class="ui-field">
				<label for="pm-new-password" class="ui-label">New password</label>
				<PasswordInput
					id="pm-new-password"
					autocomplete="new-password"
					bind:value={pw}
					disabled={submitting}
					required
				/>
			</div>

			<div class="ui-field">
				<label for="pm-confirm-password" class="ui-label">Confirm password</label>
				<PasswordInput
					id="pm-confirm-password"
					autocomplete="new-password"
					bind:value={confirm}
					disabled={submitting}
					required
				/>
			</div>

			<div class="pm-actions">
				<button type="button" class="ui-btn" onclick={oncancel} disabled={submitting}>
					Cancel
				</button>
				<button type="submit" class="ui-btn ui-btn-primary" disabled={submitting}>
					{submitting ? submittingLabel : submitLabel}
				</button>
			</div>
		</form>
	</div>
{/if}

<style>
	.pm-modal { width: 26rem; }
	.pm-form { display: flex; flex-direction: column; gap: 0.875rem; margin-top: 1rem; }
	.pm-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.25rem; }
</style>
