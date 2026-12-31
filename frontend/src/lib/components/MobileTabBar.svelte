<script lang="ts">
	import { goto } from '$app/navigation';
	import { auth } from '$lib/stores/auth.svelte';
	import { BookOpen, Archive, Trash2, Settings, LogOut } from 'lucide-svelte';

	let { activeTab }: { activeTab: 'notes' | 'archive' | 'trash' | 'settings' } = $props();

	let showSignOutConfirm = $state(false);

	async function handleSignOut() {
		showSignOutConfirm = false;
		await auth.logout();
		goto('/login', { replace: true });
	}
</script>

<nav class="mob-tab-bar" aria-label="Main navigation">
	<a href="/" class={['tab', { 'tab-active': activeTab === 'notes' }]} aria-current={activeTab === 'notes' ? 'page' : undefined}>
		<BookOpen size={22} aria-hidden="true" />
		<span class="tab-label">Notes</span>
	</a>
	<a href="/archive" class={['tab', { 'tab-active': activeTab === 'archive' }]} aria-current={activeTab === 'archive' ? 'page' : undefined}>
		<Archive size={22} aria-hidden="true" />
		<span class="tab-label">Archive</span>
	</a>
	<a href="/trash" class={['tab', { 'tab-active': activeTab === 'trash' }]} aria-current={activeTab === 'trash' ? 'page' : undefined}>
		<Trash2 size={22} aria-hidden="true" />
		<span class="tab-label">Trash</span>
	</a>
	<a href="/settings" class={['tab', { 'tab-active': activeTab === 'settings' }]} aria-current={activeTab === 'settings' ? 'page' : undefined}>
		<Settings size={22} aria-hidden="true" />
		<span class="tab-label">Settings</span>
	</a>
	<button class="tab tab-signout" onclick={() => (showSignOutConfirm = true)} aria-label="Sign out">
		<LogOut size={22} aria-hidden="true" />
		<span class="tab-label">Sign out</span>
	</button>
</nav>

{#if showSignOutConfirm}
	<div class="ui-scrim" onclick={() => (showSignOutConfirm = false)} role="presentation"></div>
	<div class="signout-sheet" role="alertdialog" aria-label="Sign out confirmation">
		<div class="sheet-handle" aria-hidden="true"></div>
		<p class="ui-heading">Sign out of {auth.user?.username}?</p>
		<button class="ui-btn signout-confirm" onclick={handleSignOut}>Sign out</button>
		<button class="ui-btn" onclick={() => (showSignOutConfirm = false)}>Cancel</button>
	</div>
{/if}

<style>
	.mob-tab-bar {
		display: flex;
		border-top: var(--edge) solid var(--border);
		background: var(--bg-alt);
		padding: 0 0 calc(10px + env(safe-area-inset-bottom, 0px));
		flex-shrink: 0;
	}

	@media (min-width: 641px) {
		.mob-tab-bar { display: none !important; }
	}

	.tab {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		padding: 10px 0 4px;
		color: var(--text-3);
		background: none;
		border: none;
		cursor: pointer;
		text-decoration: none;
		min-height: 44px;
	}

	.tab-label {
		font-family: var(--sans);
		font-size: 0.71875rem;
		line-height: 1;
	}

	.tab:hover { color: var(--text); }
	.tab-active {
		color: var(--accent-tx);
		font-weight: 600;
		box-shadow: inset 0 2px 0 var(--accent);
	}

	/* Sign-out sheet */

	.signout-sheet {
		position: fixed;
		bottom: 0;
		left: 0;
		right: 0;
		z-index: 901;
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
		padding: 0.75rem 1.25rem calc(1rem + env(safe-area-inset-bottom, 0px));
		border-top: var(--edge) solid var(--border);
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		background: var(--bg-alt);
	}
	.sheet-handle {
		width: 40px;
		height: 4px;
		margin: 0 auto 0.375rem;
		border-radius: var(--radius-round);
		background: var(--border-md);
	}
	.signout-sheet .ui-heading { margin-bottom: 0.25rem; text-align: center; }
	.signout-confirm,
	.signout-confirm:hover:not(:disabled) {
		border-color: var(--gesture-delete);
		background: var(--gesture-delete);
		color: var(--gesture-tx);
	}
</style>
