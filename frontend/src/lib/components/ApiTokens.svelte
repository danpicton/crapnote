<script lang="ts">
	import { onMount } from 'svelte';
	import { Trash2, Copy, Check } from 'lucide-svelte';
	import { api, ApiError, type ApiToken, type CreatedApiToken } from '$lib/api';

	interface Props {
		canCreate: boolean;
		/** Pass true while the parent auth state is still resolving so we
		 * don't flash a "disabled" message before we know the user's role. */
		authLoading?: boolean;
	}

	let { canCreate, authLoading = false }: Props = $props();

	let tokens = $state<ApiToken[]>([]);
	let loading = $state(true);
	let loadError = $state('');

	let newName = $state('');
	let newScope = $state<'read' | 'read_write'>('read_write');
	let newTtlDays = $state(90);
	let createError = $state('');
	let creating = $state(false);
	let justCreated = $state<CreatedApiToken | null>(null);
	let copied = $state(false);

	onMount(loadTokens);

	async function loadTokens() {
		loading = true;
		loadError = '';
		try {
			tokens = (await api.tokens.list()) ?? [];
		} catch (err) {
			loadError = err instanceof Error ? err.message : 'Failed to load tokens.';
		} finally {
			loading = false;
		}
	}

	async function createToken(e: Event) {
		e.preventDefault();
		createError = '';
		creating = true;
		try {
			const created = await api.tokens.create(newName.trim(), newScope, newTtlDays);
			justCreated = created;
			newName = '';
			// Reload list so the new (hashed) record appears immediately.
			await loadTokens();
		} catch (err) {
			if (err instanceof ApiError) createError = prettyError(err);
			else createError = err instanceof Error ? err.message : 'Failed to create token.';
		} finally {
			creating = false;
		}
	}

	function prettyError(err: ApiError): string {
		try {
			const parsed = JSON.parse(err.message) as { error?: string };
			return parsed.error ?? err.message;
		} catch {
			return err.message;
		}
	}

	async function copyToken() {
		if (!justCreated) return;
		try {
			await navigator.clipboard.writeText(justCreated.token);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// Fallback: select the textarea so the user can copy manually.
		}
	}

	function dismissCreated() {
		justCreated = null;
		copied = false;
	}

	async function revokeToken(id: number) {
		if (!confirm('Revoke this token? External clients using it will stop working immediately.')) return;
		try {
			await api.tokens.revoke(id);
			await loadTokens();
		} catch (err) {
			alert(err instanceof Error ? err.message : 'Failed to revoke token.');
		}
	}

	async function revokeAll() {
		if (tokens.length === 0) return;
		if (!confirm(`Revoke all ${tokens.length} token(s)? This does not sign you out on other devices.`)) return;
		try {
			await api.tokens.revokeAll();
			await loadTokens();
		} catch (err) {
			alert(err instanceof Error ? err.message : 'Failed to revoke tokens.');
		}
	}

	function relativeTime(iso?: string): string {
		if (!iso) return '—';
		const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins} min ago`;
		const hrs = Math.floor(mins / 60);
		if (hrs < 24) return `${hrs} hr ago`;
		const days = Math.floor(hrs / 24);
		return `${days} days ago`;
	}

	function fmtExpires(t: ApiToken): string {
		if (t.revoked_at) return 'Revoked';
		if (!t.expires_at) return 'Never';
		return new Date(t.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
	}

	function tokenStatus(t: ApiToken): 'active' | 'revoked' | 'expired' {
		if (t.revoked_at) return 'revoked';
		if (t.expires_at && new Date(t.expires_at) < new Date()) return 'expired';
		return 'active';
	}
</script>

<div class="tokens">
	{#if justCreated}
		<div class="ui-message new-token" role="alert">
			<strong>Your new token (shown once — copy it now):</strong>
			<div class="token-row">
				<code class="ui-input token-value">{justCreated.token}</code>
				<button type="button" class="ui-btn" onclick={copyToken} aria-label="Copy token">
					{#if copied}
						<Check size={14} /> Copied
					{:else}
						<Copy size={14} /> Copy
					{/if}
				</button>
			</div>
			<p class="ui-hint">Store this somewhere safe. You won't be able to see it again.</p>
			<button type="button" class="ui-btn" onclick={dismissCreated}>Dismiss</button>
		</div>
	{/if}

		{#if canCreate}
			<form class="create-form" onsubmit={createToken}>
				{#if createError}
					<p role="alert" class="ui-message ui-message-error">{createError}</p>
				{/if}
				<div class="fields-row">
					<div class="ui-field field-name">
						<label for="token-name" class="ui-label">Name</label>
						<input
							id="token-name"
							class="ui-input"
							type="text"
							placeholder="Token name (e.g. cli-laptop)"
							bind:value={newName}
							maxlength={80}
							required
						/>
					</div>
					<div class="ui-field">
						<span class="ui-label" aria-hidden="true">Scope</span>
						<select class="ui-input" bind:value={newScope} aria-label="Scope">
							<option value="read_write">Read + write</option>
							<option value="read">Read only</option>
						</select>
					</div>
					<div class="ui-field field-expires">
						<label for="token-ttl" class="ui-label">Expires (days)</label>
						<input id="token-ttl" class="ui-input" type="number" min="-1" max="3650" bind:value={newTtlDays} />
					</div>
					<button type="submit" class="ui-btn ui-btn-primary" disabled={creating}>
						{creating ? 'Creating…' : 'Create token'}
					</button>
				</div>
				<p class="ui-hint">A token is shown once, when it is created. Use -1 for no expiry.</p>
			</form>
		{:else if !authLoading}
			<p class="ui-hint">API token creation is disabled for your account. Ask an administrator to enable it.</p>
		{/if}

	{#if loading}
		<p class="ui-hint">Loading tokens…</p>
	{:else if loadError}
		<p role="alert" class="ui-message ui-message-error">{loadError}</p>
	{:else if tokens.length > 0}
		<div class="table-wrap">
		<table class="ui-table">
			<thead>
				<tr>
					<th>Name</th>
					<th>Prefix</th>
					<th>Scope</th>
					<th>Status</th>
					<th>Last used</th>
					<th>Expires</th>
					<th>
						<button type="button" class="ui-btn ui-btn-danger revoke-all" onclick={revokeAll}>Revoke all</button>
					</th>
				</tr>
			</thead>
			<tbody>
				{#each tokens as t (t.id)}
					{const st = $derived(tokenStatus(t))}
					<tr class={{ 'row-muted': st !== 'active' }}>
						<td class="col-name">{t.name}</td>
						<td class="col-prefix"><code>{t.prefix}…</code></td>
						<td class="col-scope"><span class="dot-cell"><span class={['dot', {
							'dot-accent': t.scope === 'read_write',
							'dot-muted': t.scope === 'read',
						}]}></span>{t.scope === 'read_write' ? 'Read + write' : 'Read only'}</span></td>
						<td class="col-status"><span class="dot-cell"><span class={['dot', {
							'dot-green': st === 'active',
							'dot-muted': st !== 'active',
						}]}></span>{st === 'active' ? 'Active' : st === 'revoked' ? 'Revoked' : 'Expired'}</span></td>
						<td class="col-used">{relativeTime(t.last_used_at)}</td>
						<td class="col-expires">{fmtExpires(t)}</td>
						<td class="col-action">
							{#if !t.revoked_at}
								<button class="ui-icon-btn ui-icon-btn-danger" onclick={() => revokeToken(t.id)} aria-label="Revoke token" title="Revoke token">
									<Trash2 size={14} />
								</button>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		</div>
	{/if}
</div>

<style>
	.tokens { display: flex; flex-direction: column; gap: 1.25rem; }

	.new-token { flex-direction: column; align-items: flex-start; border-color: var(--accent); background: var(--accent-lt); }
	.token-row { display: flex; gap: 0.5rem; align-self: stretch; }
	.token-value { font-family: var(--mono); overflow-x: auto; white-space: nowrap; }

	.create-form { display: flex; flex-direction: column; gap: 0.75rem; }
	.fields-row { display: flex; gap: 0.75rem; align-items: flex-end; flex-wrap: wrap; }
	.fields-row .ui-btn { min-height: 2.25rem; }
	.field-name { flex: 1; min-width: 12rem; }
	.field-expires { width: 7.5rem; }

	.table-wrap { overflow-x: auto; }
	.row-muted { opacity: 0.6; }
	.col-name { font-weight: 600; color: var(--text); }
	.col-prefix code { font-family: var(--mono); }
	.col-action { width: 1px; text-align: right; }
	th:last-child { text-align: right; }
	.revoke-all { min-height: 1.75rem; padding: 0.125rem 0.625rem; font-size: 0.75rem; }

	.dot-cell { display: inline-flex; align-items: center; gap: 0.4rem; }
	.dot { width: 7px; height: 7px; border-radius: var(--radius-round); flex-shrink: 0; }
	.dot-accent { background: var(--accent); }
	.dot-green { background: var(--ok); }
	.dot-muted { background: var(--border-md); }

	@media (max-width: 640px) {
		.fields-row > * { flex: 1 1 8rem; width: auto; }
		.fields-row .field-name, .fields-row .ui-btn { flex-basis: 100%; }
		.fields-row .ui-btn { min-height: 2.75rem; }
	}
</style>
