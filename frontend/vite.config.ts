import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { csp } from './csp.config.ts';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter({
				pages: 'build',
				assets: 'build',
				fallback: 'index.html',
				precompress: false,
				strict: false
			}),
			// SvelteKit 3 has no built-in $lib. This is its documented way to keep it.
			alias: {
				$lib: 'src/lib'
			},
			// We register the service worker manually from sw-register.ts so we can
			// also wire up the online → flush-queue background sync hook there.
			serviceWorker: {
				register: false
			},
			csp
		})
	]
});
