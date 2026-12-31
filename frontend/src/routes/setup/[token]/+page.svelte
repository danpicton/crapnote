<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api, ApiError } from '$lib/api';
	import Gate from '$lib/components/Gate.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';

	let username = $state('');
	let expiresAt = $state('');
	let loading = $state(true);
	let error = $state('');

	let newPassword = $state('');
	let newPasswordConfirm = $state('');
	let submitting = $state(false);

	const token = $derived(page.params.token ?? '');

	onMount(async () => {
		try {
			const result = await api.setup.get(token);
			username = result.username;
			expiresAt = result.expires_at;
		} catch (err) {
			error =
				err instanceof ApiError && err.status === 404
					? 'This setup link is invalid or has expired. Ask your administrator for a new one.'
					: 'Could not load the setup link. Please try again in a moment.';
		} finally {
			loading = false;
		}
	});

	async function handleSubmit(e: Event) {
		e.preventDefault();
		error = '';
		if (newPassword.length < 12) {
			error = 'Password must be at least 12 characters.';
			return;
		}
		if (newPassword !== newPasswordConfirm) {
			error = 'Passwords do not match.';
			return;
		}
		submitting = true;
		try {
			await api.setup.complete(token, newPassword);
			goto('/login');
		} catch (err) {
			if (err instanceof ApiError && err.status === 404) {
				error = 'This setup link is invalid or has expired.';
			} else if (err instanceof ApiError && err.status === 400) {
				error = 'Password not accepted. Use at least 12 characters.';
			} else {
				error = 'Could not set your password. Please try again.';
			}
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>Set your password — Crapnote</title>
</svelte:head>

<Gate>
	{#snippet intro()}
		{#if loading}
			<p>Loading…</p>
		{:else if username}
			<p>
				You're setting up <strong>{username}</strong>. Choose a password at least 12 characters long.
			</p>
			{#if expiresAt}
				<p>
					Link expires {new Date(expiresAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.
				</p>
			{/if}
		{:else}
			<p role="alert" class="ui-message ui-message-error">{error || 'Setup link invalid.'}</p>
		{/if}
	{/snippet}

	{#if !loading && username}
		<form onsubmit={handleSubmit}>
			{#if error}
				<p role="alert" class="ui-message ui-message-error">{error}</p>
			{/if}

			<div class="ui-field">
				<label for="new-password" class="ui-label">New password</label>
				<PasswordInput
					id="new-password"
					autocomplete="new-password"
					bind:value={newPassword}
					disabled={submitting}
					required
				/>
			</div>
			<div class="ui-field">
				<label for="new-password-confirm" class="ui-label">Confirm new password</label>
				<PasswordInput
					id="new-password-confirm"
					autocomplete="new-password"
					bind:value={newPasswordConfirm}
					disabled={submitting}
					required
				/>
			</div>
			<button type="submit" class="ui-btn ui-btn-primary" disabled={submitting}>
				{submitting ? 'Setting password…' : 'Set password'}
			</button>
		</form>
	{/if}
</Gate>

<style>
	strong { color: var(--text); }
</style>
