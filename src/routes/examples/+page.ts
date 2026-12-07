import type { PageLoad } from './$types';

export const load: PageLoad = () => ({
	seo: {
		title: 'Examples & Recipes',
		description:
			'Interactive svelte-brush (USSG) recipes: 3D product configurator with Html hotspots, hybrid PixiJS HUD, GPU Compute InstancedMesh swarm, and dual-engine parity.'
	}
});
