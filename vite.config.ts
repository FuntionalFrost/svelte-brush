import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { yaxa } from 'yaxa-svelte/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				runes: true
			},
			adapter: adapter(),
			prerender: {
				entries: ['*', '/sitemap.xml', '/robots.txt', '/llms.txt', '/site.webmanifest']
			}
		}),
		yaxa()
	]
});
