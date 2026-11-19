import { definePageSeo } from 'yaxa-svelte';
import type { PageLoad } from './$types';

export const prerender = true;

export const load: PageLoad = () => {
	return {
		seo: definePageSeo({
			title: 'Documentation & API Reference',
			description:
				'API reference for svelte-brush (USSG): package entry points, Layer 2 semantic primitives, native engine runtime bridges, RigidBody physics, and SvelteKit streaming.'
		})
	};
};
