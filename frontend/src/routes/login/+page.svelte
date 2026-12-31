<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { ApiError, OfflineError } from '$lib/api';
	import { auth } from '$lib/stores/auth.svelte';
	import { readSessionUser } from '$lib/localData';
	import { hasUnlockPasscode } from '$lib/offlineUnlock';
	import { hasStashedShare } from '$lib/share';
	import Gate from '$lib/components/Gate.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';

	let username = $state('');
	let password = $state('');
	let error = $state('');
	let submitting = $state(false);
	let notice = $state('');

	/**
	 * Explain the dead end before it is walked into.
	 *
	 * Someone can land here with a pocketful of cached notes they cannot
	 * reach: offline with nothing to log in against, or — the pre-upgrade
	 * window — a browser that remembers who was last signed in but holds no
	 * unlock material, because the session was restored from a cookie and the
	 * app never saw a password to record. Both look like a blank login form
	 * with no explanation, and the second is not obviously recoverable unless
	 * we say how.
	 */
	onMount(() => {
		const remembered = readSessionUser();
		const canUnlockOffline = remembered !== null && hasUnlockPasscode(remembered.id);
		if (remembered && !canUnlockOffline) {
			notice =
				'This device has notes saved offline but cannot open them yet. Log in once here to unlock them the next time you are offline.';
		} else if (typeof navigator !== 'undefined' && !navigator.onLine) {
			notice = "You're offline. Reconnect to log in.";
		}
	});

	/**
	 * Word the 403 for the kind of lock that produced it.
	 *
	 * The server only answers 403 once the password has checked out, so both
	 * variants are safe to name here — an attacker guessing at usernames never
	 * sees either (issue #62). What differs is the advice: an admin lock is
	 * indefinite and really does need a human, while a failed-attempt cool-down
	 * clears itself in minutes, and sending that user off to find an
	 * administrator wastes everyone's time.
	 *
	 * The cool-down wording deliberately blames neither field. It is keyed on
	 * the submitted username, so five goes at a username that does not exist
	 * lands here too — the reader may have fumbled either half, or be an
	 * attacker who is owed no detail at all.
	 *
	 * The reason travels as a machine-readable `code` in the JSON body, which
	 * ApiError carries verbatim as its message. Anything unparseable or
	 * unrecognised falls back to the locked wording — the conservative half,
	 * since it never tells someone to sit and wait for a lock that will not
	 * lift.
	 */
	function lockedMessage(err: ApiError): string {
		let code = '';
		try {
			code = (JSON.parse(err.message) as { code?: string }).code ?? '';
		} catch {
			// Non-JSON body (a proxy's own 403 page, say) — fall through.
		}
		return code === 'login_cooldown'
			? 'Too many failed login attempts. Check your username and password, then try again in a few minutes.'
			: 'This account has been locked. Contact an administrator.';
	}

	async function handleSubmit(e: Event) {
		e.preventDefault();
		error = '';
		submitting = true;
		try {
			await auth.login(username, password);
			// A share that arrived while signed out is waiting to be filed —
			// finish it rather than dropping the user on the notes list.
			goto(hasStashedShare() ? '/share?restore=1' : '/');
		} catch (err) {
			if (err instanceof OfflineError) {
				// OfflineError extends ApiError, so this check must come first
				// or an offline attempt reads as "invalid credentials".
				//
				// The standing notice above already explains what logging in
				// once online buys, so keep this to the immediate fact.
				error = "You're offline. Reconnect to log in.";
			} else if (err instanceof ApiError) {
				if (err.status === 403) {
					error = lockedMessage(err);
				} else {
					error = 'Invalid username or password.';
				}
			} else {
				error = 'An unexpected error occurred.';
			}
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>Log in — Crapnote</title>
</svelte:head>

<Gate>
	{#snippet intro()}
		<p>Whatever you'd scribble on a napkin — better kept.</p>
	{/snippet}

	<form onsubmit={handleSubmit}>
		{#if error}
			<p role="alert" class="ui-message ui-message-error">{error}</p>
		{:else if notice}
			<p class="ui-message">{notice}</p>
		{/if}

		<div class="ui-field">
			<label for="username" class="ui-label">Username</label>
			<input
				id="username"
				name="username"
				class="ui-input"
				type="text"
				autocomplete="username"
				bind:value={username}
				disabled={submitting}
				required
			/>
		</div>

		<div class="ui-field">
			<label for="password" class="ui-label">Password</label>
			<PasswordInput
				id="password"
				name="password"
				autocomplete="current-password"
				bind:value={password}
				disabled={submitting}
				required
			/>
		</div>

		<button type="submit" class="ui-btn ui-btn-primary" disabled={submitting}>
			{submitting ? 'Logging in…' : 'Log in'}
		</button>
	</form>
</Gate>
