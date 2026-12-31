// Stand-in for SvelteKit's `$app/manifest` module, which only has its values
// inside a real build. vitest.config.ts aliases `$app` to this directory.
export const immutable = [{ path: '_app/immutable/entry.js' }];
export const assets = [{ path: 'manifest.json' }];
export const prerendered: { path: string }[] = [];
