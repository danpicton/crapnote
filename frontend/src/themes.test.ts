import { describe, it, expect } from 'vitest';
import shell from './app.html?raw';
import ui from '$lib/styles/ui.css?raw';

/**
 * Themes are complete sets of design tokens, and every screen is drawn from
 * those tokens. These tests guard the three ways that has broken before: a
 * theme that leaves a token out and shows another theme's value, colours that
 * are too faint to read, and screens (or themes) that go around the tokens.
 */
const THEMES = ['light', 'dark', 'console-2001', 'rosso', 'bianco', 'rawblock', 'verdana'] as const;

const css = shell.replace(/\/\*[\s\S]*?\*\//g, '');

function tokensOf(theme: string): Map<string, string> {
	const block = css.match(new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`))?.[1] ?? '';
	return new Map([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ['--bg', '--bg-alt', '--bg-toolbar', '--bg-hover', '--bg-select'];

describe.each(THEMES)('theme %s', (theme) => {
	const tokens = tokensOf(theme);

	it('defines every token the base theme does, and no others', () => {
		const base = [...tokensOf('light').keys()].sort();
		expect(base.length).toBeGreaterThan(30);
		expect([...tokens.keys()].sort()).toEqual(base);
	});

	it.each([
		// WCAG AA for body-size text.
		...SURFACES.flatMap((s) => ['--text', '--text-2', '--text-3', '--accent-tx'].map((t) => [t, s, 4.5] as const)),
		['--on-accent', '--accent-fill', 4.5],
		['--on-accent', '--accent-fill-hover', 4.5],
		['--danger', '--bg', 4.5],
		['--danger', '--bg-alt', 4.5],
		['--danger', '--danger-bg', 4.5],
		['--warn', '--warn-bg', 4.5],
		['--ok', '--bg-alt', 4.5],
		['--rail-tx', '--rail-bg', 4.5],
		['--rail-on-tx', '--rail-on-bg', 4.5],
		// Placeholders and idle icons only.
		...SURFACES.map((s) => ['--text-4', s, 3] as const),
	] as const)('%s is readable on %s', (text, surface, minimum) => {
		expect(contrast(tokens.get(text)!, tokens.get(surface)!)).toBeGreaterThanOrEqual(minimum);
	});
});

describe('staying inside the tokens', () => {
	it('no theme restyles bare elements, which would hit every icon button and field alike', () => {
		const bare = css.match(/\[data-theme="[^"]+"\]\s+(button|input|select|textarea|a|h[1-6]|p)\b[^{]*/g);
		expect(bare ?? []).toEqual([]);
	});

	const screens = import.meta.glob<string>(['./routes/**/*.svelte', './lib/components/*.svelte'], {
		query: '?raw',
		import: 'default',
		eager: true,
	});
	const styles: Array<[string, string]> = Object.entries(screens).map(([file, source]) => [
		file,
		source.match(/<style>([\s\S]*)<\/style>/)?.[1] ?? '',
	]);
	styles.push(['ui.css', ui]);

	it.each(styles)('%s uses no fixed colours', (_file, style) => {
		const code = style.replace(/\/\*[\s\S]*?\*\//g, '');
		expect(code.match(/#[0-9a-f]{3,8}\b|rgba?\(|:\s*(white|black)\b/gi) ?? []).toEqual([]);
	});

	it.each(styles)('%s uses only tokens that exist', (_file, style) => {
		const known = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
		const local = new Set([...style.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
		const used = [...style.matchAll(/var\((--[\w-]+)(?=\s*[,)])/g)].map((m) => m[1]);
		// Set from the component's own markup, not the stylesheet.
		const inline = new Set(['--swipe-x', '--tag']);
		expect(used.filter((t) => !known.has(t) && !local.has(t) && !inline.has(t))).toEqual([]);
	});
});
