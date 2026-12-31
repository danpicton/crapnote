<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { auth } from '$lib/stores/auth.svelte';
	import { BookOpen, Archive, Trash2, Settings, LogOut } from 'lucide-svelte';

	/**
	 * Desktop navigation, drawn once by the layout so it stays put while the
	 * screens change beside it. Phones use MobileTabBar instead.
	 */
	const DESTINATIONS = [
		{ title: 'Notes', href: '/', icon: BookOpen, under: [] },
		{ title: 'Archive', href: '/archive', icon: Archive, under: ['/archive'] },
		{ title: 'Trash', href: '/trash', icon: Trash2, under: ['/trash'] },
		// User management is reached from Settings.
		{ title: 'Settings', href: '/settings', icon: Settings, under: ['/settings', '/admin'] },
	];

	// Notes is home: it covers every path the others don't.
	const current = $derived(
		DESTINATIONS.find((d) => d.under.some((path) => page.url.pathname.startsWith(path))) ??
			DESTINATIONS[0]
	);

	async function logOut() {
		await auth.logout();
		goto('/login', { replace: true });
	}
</script>

<nav class="rail" aria-label="Screens">
	<a href="/" class="mark" title="Crapnote" aria-label="Crapnote">
		C<span class="ui-dot" aria-hidden="true"></span>
	</a>
	{#each DESTINATIONS as d (d.href)}
		<a
			href={d.href}
			class={['item', { on: d === current }]}
			title={d.title}
			aria-current={d === current ? 'page' : undefined}
		>
			<d.icon size={20} aria-hidden="true" />
			<span>{d.title}</span>
		</a>
	{/each}
	<button class="item log-out" onclick={logOut} title="Log out">
		<LogOut size={20} aria-hidden="true" />
		<span>Log out</span>
	</button>
</nav>

<style>
	.rail {
		box-sizing: border-box;
		width: 72px;
		flex-shrink: 0;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		padding: 0.875rem 0.375rem 0.75rem;
		overflow-y: auto;
		scrollbar-width: none;
		background-color: var(--rail-bg);
		background-image: var(--texture);
		border-right: var(--edge) solid var(--border);
	}
	@media (max-width: 640px) {
		.rail { display: none; }
	}

	.mark {
		font-family: var(--display-font);
		font-weight: var(--display-weight);
		font-style: var(--display-style);
		font-size: 1.625rem;
		line-height: 1;
		color: var(--rail-tx);
		text-decoration: none;
		margin-bottom: 1rem;
	}

	.item {
		box-sizing: border-box;
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		padding: 0.5rem 0 0.4375rem;
		border: none;
		border-radius: var(--radius);
		background: none;
		color: var(--rail-tx);
		font-family: var(--sans);
		font-size: 0.6875rem;
		line-height: 1.1;
		text-decoration: none;
		cursor: pointer;
	}
	.item:hover { background: color-mix(in srgb, var(--rail-tx) 14%, transparent); }
	.on,
	.on:hover { background: var(--rail-on-bg); color: var(--rail-on-tx); font-weight: 600; }

	.log-out { margin-top: auto; }
</style>
