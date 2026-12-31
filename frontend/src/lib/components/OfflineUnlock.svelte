<script lang="ts">
	import { auth } from '$lib/stores/auth.svelte';
	import Gate from './Gate.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';

	let password = $state('');
	let error = $state('');
	let submitting = $state(false);
	let cooldownMs = $state(auth.unlockLockoutMs);

	// Tick the cooldown down so the form re-enables itself without a reload.
	$effect(() => {
		if (cooldownMs <= 0) return;
		const t = setInterval(() => {
			cooldownMs = Math.max(0, cooldownMs - 1000);
		}, 1000);
		return () => clearInterval(t);
	});

	function cooldownLabel(ms: number): string {
		const total = Math.ceil(ms / 1000);
		const m = Math.floor(total / 60);
		const s = total % 60;
		return m > 0 ? `${m}m ${s}s` : `${s}s`;
	}

	async function handleSubmit(e: Event) {
		e.preventDefault();
		if (submitting || cooldownMs > 0) return;
		error = '';
		submitting = true;
		try {
			const ok = await auth.unlock(password);
			if (!ok) {
				cooldownMs = auth.unlockLockoutMs;
				error =
					cooldownMs > 0
						? `Too many attempts. Try again in ${cooldownLabel(cooldownMs)}.`
						: 'Incorrect password.';
			}
			password = '';
		} catch {
			// Never leave the form silent: an unlock that throws instead of
			// returning false would otherwise look like a dead button, and
			// the only other control here erases the device's copy.
			error = 'Unlock failed on this device. Reconnect and log in again to restore access.';
			password = '';
		} finally {
			submitting = false;
		}
	}

	async function handleLogout() {
		try {
			await auth.logout();
		} catch {
			// Offline, so the server call fails — the local wipe still ran.
		}
		location.assign('/login');
	}
</script>

<svelte:head>
	<title>Locked — Crapnote</title>
</svelte:head>

<Gate>
	{#snippet intro()}
		<p>Offline. Enter your password to open the notes saved on this device.</p>
	{/snippet}

	<form onsubmit={handleSubmit}>
		{#if error}
			<p role="alert" class="ui-message ui-message-error">{error}</p>
		{/if}

		<div class="ui-field">
			<!-- Deliberately not the username: before the password is
			     verified the person at the keyboard has not been shown to
			     be the account holder, and naming them would hand the next
			     person half a credential they did not have before. -->
			<label for="unlock-password" class="ui-label">Password for this account</label>
			<PasswordInput
				id="unlock-password"
				autocomplete="current-password"
				bind:value={password}
				disabled={submitting || cooldownMs > 0}
				required
			/>
		</div>

		<button type="submit" class="ui-btn ui-btn-primary" disabled={submitting || cooldownMs > 0}>
			{#if cooldownMs > 0}
				Locked for {cooldownLabel(cooldownMs)}
			{:else}
				{submitting ? 'Unlocking…' : 'Unlock'}
			{/if}
		</button>
	</form>

	<button type="button" class="erase" onclick={handleLogout}>
		Not you? Log out and erase this device's copy
	</button>
</Gate>

<style>
	.erase {
		display: block;
		margin: 1.25rem auto 0;
		border: none;
		background: none;
		font-family: var(--sans);
		font-size: 0.8125rem;
		color: var(--text-3);
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
	}
	.erase:hover { color: var(--text); }
</style>
