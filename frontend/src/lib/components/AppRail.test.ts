import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppRail from './AppRail.svelte';

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

const mockAuth = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock('$lib/stores/auth.svelte', () => ({ auth: mockAuth }));

const mockPage = vi.hoisted(() => ({ url: new URL('http://localhost/') }));
vi.mock('$app/state', () => ({ page: mockPage }));

function at(path: string) {
	mockPage.url = new URL(`http://localhost${path}`);
	render(AppRail);
}

beforeEach(() => {
	vi.clearAllMocks();
	mockAuth.logout.mockResolvedValue(undefined);
});

describe('AppRail', () => {
	it('reaches every screen, and home from the brand mark', () => {
		at('/');

		const links = Object.fromEntries(
			screen.getAllByRole('link').map((a) => [a.getAttribute('title'), a.getAttribute('href')])
		);
		expect(links).toEqual({
			Crapnote: '/', Notes: '/', Archive: '/archive', Trash: '/trash', Settings: '/settings',
		});
	});

	it.each([
		['/', 'Notes'],
		['/notes/3', 'Notes'],
		['/archive', 'Archive'],
		['/archive/5', 'Archive'],
		['/trash', 'Trash'],
		['/settings', 'Settings'],
		// User management is reached from Settings, so it stays lit.
		['/admin', 'Settings'],
	])('at %s marks only %s as the current screen', (path, expected) => {
		at(path);

		const current = screen.getAllByRole('link').filter((a) => a.hasAttribute('aria-current'));
		expect(current.map((a) => a.getAttribute('title'))).toEqual([expected]);
	});

	it('logs out before going to the login page', async () => {
		at('/trash');

		await fireEvent.click(screen.getByRole('button', { name: /log out/i }));

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login', { replace: true }));
		expect(mockAuth.logout.mock.invocationCallOrder[0]).toBeLessThan(goto.mock.invocationCallOrder[0]);
	});
});
