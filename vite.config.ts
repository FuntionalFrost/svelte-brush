import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Plugin } from 'vite';
import { yaxa } from 'yaxa-svelte/vite';

const yaxaCssShim = (): Plugin => ({
	name: 'yaxa-css-theme-shim',
	enforce: 'pre',
	load(id) {
		const cleanId = id.split('?')[0].replace(/\\/g, '/');
		if (cleanId.endsWith('yaxa-svelte/dist/styles/yaxa.css')) {
			return '/* yaxa theme.css is imported directly in src/routes/layout.css */';
		}
	}
});

export default defineConfig({
	plugins: [
		yaxaCssShim(),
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
