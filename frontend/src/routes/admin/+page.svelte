<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { ChevronRight, UserPlus, Trash2, Lock, LockOpen, KeyRound, Mail, Copy, Check, Webhook } from 'lucide-svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import PasswordPromptModal from '$lib/components/PasswordPromptModal.svelte';
	import PageFrame from '$lib/components/PageFrame.svelte';
	import Section from '$lib/components/Section.svelte';
	import { shortDate } from '$lib/format';
	import { api, ApiError, type InviteResult } from '$lib/api';

	interface AdminUser {
		id: number;
		username: string;
		is_admin: boolean;
		api_tokens_enabled: boolean;
		locked: boolean;
		locked_at?: string;
		pending_setup?: boolean;
		// Client addresses currently serving an automatic failed-login
		// cool-down against this username. Separate from `locked`, which is an
		// admin-initiated account lock: the automatic lockout is per
		// (address, username) and never touches the account.
		active_cooldowns?: number;
		created_at: string;
	}

	type CreateMode = 'password' | 'invite';

	let users = $state<AdminUser[]>([]);
	let loading = $state(true);
	let newUsername = $state('');
	let newPassword = $state('');
	let newPasswordConfirm = $state('');
	let newIsAdmin = $state(false);
	let createMode = $state<CreateMode>('password');
	let createError = $state('');

	let passwordModalUser = $state<AdminUser | null>(null);
	let passwordModalSubmitting = $state(false);
	let passwordModalError = $state('');

	let expandedUser = $state<number | null>(null);

	// Result of the most recent invite issuance, so the admin can copy the URL.
	let lastInvite = $state<InviteResult | null>(null);
	let copied = $state(false);

	// Nothing on this page renders until the guard below has confirmed an
	// admin session, so a non-admin never sees admin chrome mid-redirect.
	let authorized = $state(false);

	onMount(async () => {
		// This runs before the root layout's own onMount (children mount
		// first), so on a full page load auth.user is still null and
		// auth.loading still true here. Wait for the session check to settle
		// before deciding anything — reading auth.user now would bounce a
		// genuine admin on every reload or deep link.
		await auth.ready();
		if (!auth.user) {
			// Logged out: the root layout redirects to /login. Sending them
			// to / from here would race that and land them on the wrong page.
			return;
		}
		if (!auth.user.is_admin) {
			void goto('/');
			return;
		}
		authorized = true;
		await loadUsers();
	});

	async function loadUsers() {
		const res = await fetch('/api/admin/users', { credentials: 'include' });
		if (res.ok) {
			users = await res.json();
		}
		loading = false;
	}

	// Track which required fields failed validation. Cleared as the user
	// edits the field; toggled on again whenever a submit attempt fails.
	let invalidUsername = $state(false);
	let invalidPassword = $state(false);
	let invalidPasswordConfirm = $state(false);

	function clearInvalid(field: 'username' | 'password' | 'passwordConfirm') {
		if (field === 'username') invalidUsername = false;
		else if (field === 'password') invalidPassword = false;
		else invalidPasswordConfirm = false;
	}

	async function createUser(e: Event) {
		e.preventDefault();
		createError = '';
		invalidUsername = !newUsername.trim();
		invalidPassword = createMode === 'password' && !newPassword;
		invalidPasswordConfirm = createMode === 'password' && !newPasswordConfirm;
		if (invalidUsername || invalidPassword || invalidPasswordConfirm) return;

		if (createMode === 'password') {
			if (newPassword.length < 12) {
				createError = 'Password must be at least 12 characters.';
				return;
			}
			if (newPassword !== newPasswordConfirm) {
				createError = 'Passwords do not match.';
				return;
			}
			const res = await fetch('/api/admin/users', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				credentials: 'include',
				body: JSON.stringify({ username: newUsername, password: newPassword, is_admin: newIsAdmin }),
			});
			if (res.ok) {
				resetCreateForm();
				await loadUsers();
			} else {
				const text = await res.text();
				createError = text || 'Failed to create user.';
			}
			return;
		}

		// Invite mode — admin shares a setup link with the new user.
		try {
			const result = await api.admin.inviteUser(newUsername, newIsAdmin);
			lastInvite = result;
			copied = false;
			resetCreateForm();
			await loadUsers();
		} catch (err) {
			createError =
				err instanceof ApiError
					? err.message || 'Failed to create invite.'
					: 'Failed to create invite.';
		}
	}

	function resetCreateForm() {
		newUsername = '';
		newPassword = '';
		newPasswordConfirm = '';
		newIsAdmin = false;
	}

	async function copySetupURL() {
		if (!lastInvite) return;
		try {
			await navigator.clipboard.writeText(lastInvite.setup_url);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// Clipboard API unavailable — leave the URL visible for manual copy.
		}
	}

	async function resendInvite(user: AdminUser) {
		try {
			const result = await api.admin.regenerateInvite(user.id);
			lastInvite = result;
			copied = false;
			await loadUsers();
		} catch {
			alert('Failed to generate setup link.');
		}
	}

	async function deleteUser(id: number) {
		if (!confirm('Delete this user?')) return;
		await fetch(`/api/admin/users/${id}`, { method: 'DELETE', credentials: 'include' });
		users = users.filter((u) => u.id !== id);
	}

	async function toggleApiTokens(user: AdminUser, enabled: boolean) {
		const res = await fetch(`/api/admin/users/${user.id}/api-tokens`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			credentials: 'include',
			body: JSON.stringify({ enabled }),
		});
		if (res.ok) {
			const updated = (await res.json()) as AdminUser;
			users = users.map((u) => (u.id === updated.id ? updated : u));
		} else {
			alert('Failed to update API token permission.');
		}
	}

	// Wording for the cool-down pill's tooltip. The addresses themselves are
	// deliberately not exposed by the API — only how many are cooling down.
	function cooldownTitle(n: number) {
		return `${n} address${n === 1 ? '' : 'es'} currently serving an automatic failed-login cool-down. Clearing releases all of them and leaves any account lock in place; locking the account bars every address instead.`;
	}

	function lockLabel(user: AdminUser) {
		return user.locked ? `Unlock ${user.username}` : `Lock ${user.username}`;
	}

	// Clearing cool-downs is its own action, on its own endpoint: the two
	// controls point in opposite directions. Releasing a cool-down helps
	// whoever tripped it, and locking is the containment move an admin reaches
	// for on seeing a brute force, so neither may hide or imply the other.
	// /clear-cooldowns leaves the account row alone, where /unlock would drop
	// an admin lock as well — an admin relieving an innocent address behind a
	// shared NAT gateway must not silently release the account too.
	async function clearCooldowns(user: AdminUser) {
		const res = await fetch(`/api/admin/users/${user.id}/clear-cooldowns`, {
			method: 'POST',
			credentials: 'include',
		});
		if (res.ok) {
			const updated = (await res.json()) as AdminUser;
			users = users.map((u) => (u.id === updated.id ? updated : u));
		} else {
			alert('Failed to clear the cool-down.');
		}
	}

	async function toggleLock(user: AdminUser) {
		const action = user.locked ? 'unlock' : 'lock';
		const res = await fetch(`/api/admin/users/${user.id}/${action}`, {
			method: 'POST',
			credentials: 'include',
		});
		if (res.ok) {
			const updated = (await res.json()) as AdminUser;
			users = users.map((u) => (u.id === updated.id ? updated : u));
		} else {
			alert(`Failed to ${action} user.`);
		}
	}

	function openPasswordModal(user: AdminUser) {
		passwordModalUser = user;
		passwordModalError = '';
	}

	function closePasswordModal() {
		passwordModalUser = null;
		passwordModalSubmitting = false;
	}

	async function submitPasswordChange(password: string) {
		if (!passwordModalUser) return;
		passwordModalSubmitting = true;
		passwordModalError = '';
		try {
			const res = await fetch(`/api/admin/users/${passwordModalUser.id}/password`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				credentials: 'include',
				body: JSON.stringify({ password }),
			});
			if (!res.ok) {
				const text = await res.text();
				passwordModalError = text || 'Failed to set password.';
				return;
			}
			closePasswordModal();
			// Server also clears the lock on a password reset; refresh the list.
			await loadUsers();
		} finally {
			passwordModalSubmitting = false;
		}
	}
</script>

<svelte:head>
	<title>User Management — Crapnote</title>
</svelte:head>

{#if authorized}
<PageFrame title="User management" tab="settings" back={{ href: '/settings', label: 'Back to settings' }}>
	<div class="admin">
		<div class="sections">
			<Section id="create-user" title="Create user">
				{#snippet hint()}Add someone to this Crapnote instance.{/snippet}
				{#if createError}
					<p role="alert" class="ui-message ui-message-error">{createError}</p>
				{/if}

				<fieldset class="mode-toggle" aria-label="How to create this user">
					<label class="check">
						<input type="radio" name="create-mode" value="password" bind:group={createMode} />
						Set password now
					</label>
					<label class="check">
						<input type="radio" name="create-mode" value="invite" bind:group={createMode} />
						Send setup link
					</label>
				</fieldset>

				<form onsubmit={createUser} class="create-form" novalidate>
					<div class="fields-row">
						<input
							type="text"
							placeholder="Username"
							bind:value={newUsername}
							oninput={() => clearInvalid('username')}
							aria-label="Username"
							aria-invalid={invalidUsername || undefined}
							class={['ui-input', { 'field-invalid': invalidUsername }]}
						/>
						{#if createMode === 'password'}
							<PasswordInput
								id="new-user-password"
								placeholder="Password"
								autocomplete="new-password"
								bind:value={newPassword}
								invalid={invalidPassword}
								oninput={() => clearInvalid('password')}
							/>
							<PasswordInput
								id="new-user-password-confirm"
								placeholder="Confirm password"
								autocomplete="new-password"
								bind:value={newPasswordConfirm}
								invalid={invalidPasswordConfirm}
								oninput={() => clearInvalid('passwordConfirm')}
							/>
						{/if}
					</div>
					<label class="check">
						<input type="checkbox" bind:checked={newIsAdmin} />
						Make admin
					</label>
					<div>
						<button
							type="submit"
							class="ui-btn ui-btn-primary"
							title={createMode === 'invite' ? 'Send setup link' : 'Create user'}
							aria-label={createMode === 'invite' ? 'Send setup link' : 'Create user'}
						>
							{#if createMode === 'invite'}
								<Mail size={14} /> Send setup link
							{:else}
								<UserPlus size={14} /> Create user
							{/if}
						</button>
					</div>
				</form>

				{#if lastInvite}
					<div class="ui-message invite-result" role="status">
						<p>
							Setup link for <strong>{lastInvite.user.username}</strong> — share this with them.
							Expires {new Date(lastInvite.expires_at).toLocaleString()}.
						</p>
						<div class="invite-url">
							<code class="ui-code">{lastInvite.setup_url}</code>
							<button type="button" class="ui-btn" onclick={copySetupURL} aria-label="Copy setup link">
								{#if copied}
									<Check size={13} /> Copied
								{:else}
									<Copy size={13} /> Copy
								{/if}
							</button>
						</div>
						<button type="button" class="ui-btn" onclick={() => (lastInvite = null)}>
							Dismiss
						</button>
					</div>
				{/if}
			</Section>

			<Section id="users" title="Users">
				{#snippet hint()}Everyone with access to this instance.{/snippet}
				{#if loading}
					<p class="ui-hint">Loading…</p>
				{:else}
					<!-- Desktop table -->
					<table class="ui-table desk-table">
						<thead>
							<tr>
								<th>Username</th>
								<th>Role</th>
								<th>Status</th>
								<th>API tokens</th>
								<th>Created</th>
								<th></th>
							</tr>
						</thead>
						<tbody>
							{#each users as user (user.id)}
								<tr class={{ 'locked-row': user.locked }}>
									<td class="col-username">{user.username}</td>
									<td class="col-role">{user.is_admin ? 'Admin' : 'User'}</td>
									<td class="col-status">
										{#if user.active_cooldowns}
											<span
												class="ui-pill ui-pill-warn"
												title={cooldownTitle(user.active_cooldowns)}
											>Cooling down ({user.active_cooldowns})</span>
										{/if}
										{#if user.locked}
											<span class="ui-pill ui-pill-danger">Locked</span>
										{:else if user.pending_setup}
											<span class="ui-pill ui-pill-accent">Pending</span>
										{:else}
											<span class="ui-pill">Active</span>
										{/if}
									</td>
									<td class="col-api">
										{#if user.is_admin}
											<span>Always</span>
										{:else}
											<label class="check">
												<input
													type="checkbox"
													checked={user.api_tokens_enabled}
													onchange={(e) => toggleApiTokens(user, (e.currentTarget as HTMLInputElement).checked)}
												/>
												{user.api_tokens_enabled ? 'Enabled' : 'Disabled'}
											</label>
										{/if}
									</td>
									<td class="col-date">{shortDate(user.created_at)}</td>
									<td class="col-actions">
										<button
											class="ui-icon-btn"
											onclick={() => openPasswordModal(user)}
											title="Set password for {user.username}"
											aria-label="Set password for {user.username}"
										>
											<KeyRound size={14} />
										</button>
										<button
											class="ui-icon-btn"
											onclick={() => resendInvite(user)}
											title="Send {user.pending_setup ? 'a new' : 'a'} setup link to {user.username}"
											aria-label="Send setup link to {user.username}"
										>
											<Mail size={14} />
										</button>
										<!-- Clearing your own cool-down is allowed; locking or deleting
										     yourself is not. -->
										{#if user.active_cooldowns}
											<button
												class="ui-icon-btn"
												onclick={() => clearCooldowns(user)}
												title={`Clear cool-down for ${user.username}`}
												aria-label={`Clear cool-down for ${user.username}`}
											>
												<LockOpen size={14} />
											</button>
										{/if}
										{#if user.id !== auth.user?.id}
											<button
												class="ui-icon-btn"
												onclick={() => toggleLock(user)}
												title={lockLabel(user)}
												aria-label={lockLabel(user)}
											>
												{#if user.locked}
													<LockOpen size={14} />
												{:else}
													<Lock size={14} />
												{/if}
											</button>
											<button
												class="ui-icon-btn ui-icon-btn-danger"
												onclick={() => deleteUser(user.id)}
												title="Delete user"
												aria-label="Delete user"
											>
												<Trash2 size={14} />
											</button>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>

					<!-- Mobile user cards (redesigned to match wireframe) -->
					<ul class="mob-user-list">
						{#each users as user (user.id)}
							<li class={['mob-user-item', { 'mob-user-expanded': expandedUser === user.id }]}>
								<button
									class="mob-user-row"
									onclick={() => expandedUser = expandedUser === user.id ? null : user.id}
									aria-expanded={expandedUser === user.id}
								>
									<div class="mob-user-avatar" aria-hidden="true">{user.username.charAt(0).toUpperCase()}</div>
									<div class="mob-user-info">
										<div class="mob-user-name-row">
											<span class="mob-user-name">{user.username}</span>
											{#if user.active_cooldowns}
												<span
													class="ui-pill ui-pill-warn"
													title={cooldownTitle(user.active_cooldowns)}
												>Cooling down ({user.active_cooldowns})</span>
											{/if}
											{#if user.locked}
												<span class="ui-pill ui-pill-danger">Locked</span>
											{:else if user.pending_setup}
												<span class="ui-pill ui-pill-accent">Invited</span>
											{:else}
												<span class="ui-pill">Active</span>
											{/if}
										</div>
										<span class="mob-user-sub">
											{user.is_admin ? 'Admin' : 'User'}
											· {user.is_admin ? 'Always' : (user.api_tokens_enabled ? 'API on' : '—')}
											· {shortDate(user.created_at)}
										</span>
									</div>
									<ChevronRight size={16} class="mob-user-chevron" aria-hidden="true" />
								</button>
								{#if expandedUser === user.id}
									<div class="mob-user-actions">
										<button class="mob-user-action-btn" onclick={() => openPasswordModal(user)}>
											<KeyRound size={15} /> Set password
										</button>
										<button class="mob-user-action-btn" onclick={() => resendInvite(user)}>
											<Mail size={15} /> {user.pending_setup ? 'Resend invite' : 'Send setup link'}
										</button>
										{#if !user.is_admin}
											<button class="mob-user-action-btn" onclick={() => toggleApiTokens(user, !user.api_tokens_enabled)}>
												<Webhook size={15} /> {user.api_tokens_enabled ? 'Disable API' : 'Enable API'}
											</button>
										{/if}
										{#if user.active_cooldowns}
											<button class="mob-user-action-btn" onclick={() => clearCooldowns(user)} aria-label={`Clear cool-down for ${user.username}`}>
												<LockOpen size={15} /> Clear cool-down
											</button>
										{/if}
										{#if user.id !== auth.user?.id}
											<button class="mob-user-action-btn" onclick={() => toggleLock(user)} aria-label={lockLabel(user)}>
												{#if user.locked}<LockOpen size={15} /> Unlock{:else}<Lock size={15} /> Lock{/if}
											</button>
											<button class="mob-user-action-btn mob-user-action-danger" onclick={() => deleteUser(user.id)}>
												<Trash2 size={15} /> Delete
											</button>
										{/if}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</Section>
		</div>
	</div>
</PageFrame>

<PasswordPromptModal
	open={passwordModalUser != null}
	title={passwordModalUser ? `Set password for ${passwordModalUser.username}` : ''}
	submitting={passwordModalSubmitting}
	externalError={passwordModalError}
	onsubmit={submitPasswordChange}
	oncancel={closePasswordModal}
/>
{/if}

<style>
	.admin { flex: 1; min-height: 0; overflow-y: auto; padding: 0 1.25rem; }
	.sections { max-width: 62rem; }

	.mode-toggle { display: flex; gap: 1.25rem; margin: 0 0 1rem; padding: 0; border: none; }
	.check {
		display: inline-flex;
		align-items: center;
		gap: 0.4375rem;
		font-size: 0.8125rem;
		color: var(--text-2);
		cursor: pointer;
	}
	.check input { margin: 0; width: 1rem; height: 1rem; accent-color: var(--accent); cursor: pointer; }

	.create-form { display: flex; flex-direction: column; gap: 0.875rem; }
	.fields-row { display: grid; grid-template-columns: repeat(3, minmax(0, 15rem)); gap: 0.625rem; }
	.ui-message + .mode-toggle { margin-top: 1rem; }

	.invite-result { flex-direction: column; align-items: flex-start; margin-top: 1.25rem; border-color: var(--accent); background: var(--accent-lt); }
	.invite-result p { margin: 0; }
	.invite-url { display: flex; align-items: center; gap: 0.5rem; }
	.invite-url code { word-break: break-all; }

	.locked-row td { color: var(--text-3); }
	.col-username { font-weight: 600; color: var(--text); max-width: 12rem; overflow: hidden; text-overflow: ellipsis; }
	.col-actions { width: 1px; }
	.col-actions .ui-icon-btn { vertical-align: middle; }

	@media (min-width: 641px) {
		.mob-user-list { display: none; }
	}
	@media (max-width: 640px) {
		.desk-table { display: none; }
		.fields-row { grid-template-columns: 1fr; }
		.create-form .ui-btn { width: 100%; }
		.check { min-height: 2.75rem; font-size: 0.9375rem; }
		.check input { width: 1.25rem; height: 1.25rem; }
		.invite-url { flex-wrap: wrap; }

		.mob-user-list { list-style: none; margin: 0 -1.25rem; padding: 0; border-top: 1px solid var(--border); }
		.mob-user-item { border-bottom: 1px solid var(--border); }
		.mob-user-row {
			box-sizing: border-box;
			width: 100%;
			min-height: 4rem;
			display: flex;
			align-items: center;
			gap: 0.75rem;
			padding: 0.75rem 1.25rem;
			border: none;
			background: none;
			color: var(--text);
			font-family: var(--sans);
			text-align: left;
			cursor: pointer;
		}
		.mob-user-avatar {
			width: 2.5rem;
			height: 2.5rem;
			flex-shrink: 0;
			display: flex;
			align-items: center;
			justify-content: center;
			border-radius: var(--radius-round);
			background: var(--bg-select);
			color: var(--text-2);
			font-family: var(--serif);
			font-weight: 700;
			font-size: 1.125rem;
		}
		.mob-user-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.125rem; }
		.mob-user-name-row { display: flex; align-items: center; gap: 0.375rem; }
		.mob-user-name { font-weight: 600; font-size: 0.9375rem; }
		.mob-user-sub { font-size: 0.78125rem; color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.mob-user-actions { background: var(--bg-alt); border-top: 1px solid var(--border); }
		.mob-user-action-btn {
			width: 100%;
			min-height: 3rem;
			display: flex;
			align-items: center;
			gap: 0.625rem;
			padding: 0 1.25rem;
			border: none;
			background: none;
			color: var(--text);
			font-family: var(--sans);
			font-size: 0.9375rem;
			text-align: left;
			cursor: pointer;
		}
		.mob-user-action-btn + .mob-user-action-btn { border-top: 1px solid var(--border); }
		.mob-user-action-danger { color: var(--danger); }
		:global(.mob-user-chevron) { flex-shrink: 0; color: var(--text-4); transition: transform 200ms; }
		.mob-user-expanded :global(.mob-user-chevron) { transform: rotate(90deg); }
	}
</style>
