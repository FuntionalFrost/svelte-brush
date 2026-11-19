import { definePageSeo } from 'yaxa-svelte';
import { preloadSceneAssets, serializeSceneForSSR } from '#lib';
import type { PageLoad } from './$types';

export const prerender = true;

export const load: PageLoad = async ({ fetch }) => {
	const sceneManifest = [
		{
			key: 'core-icosahedron',
			url: '/assets/models/core-reactor.glb',
			kind: 'gltf' as const,
			sizeKb: 420
		},
		{
			key: 'studio-hdri',
			url: '/assets/env/nebula-2k.hdr',
			kind: 'hdri' as const,
			sizeKb: 1180
		},
		{
			key: 'pixi-hud-atlas',
			url: '/assets/hud/controls-v8.json',
			kind: 'spritesheet' as const,
			sizeKb: 165
		},
		{
			key: 'boids-compute',
			url: '/assets/shaders/boids-field.wgsl',
			kind: 'wgsl' as const,
			sizeKb: 28
		}
	];

	const preloadedBundle = await preloadSceneAssets(sceneManifest, {
		bundleId: 'ussg-showcase-bundle',
		fetchFn: fetch
	});

	const ssrSceneSnapshot = serializeSceneForSSR([
		{
			id: 'camera-main',
			type: 'camera',
			name: 'Orbit Camera',
			engine: 'babylon',
			position: [0, 2.2, 6.4]
		},
		{
			id: 'mesh-core',
			type: 'mesh',
			name: 'Quantum Core',
			engine: 'babylon',
			position: [0, 0.2, 0]
		},
		{
			id: 'mesh-ring',
			type: 'mesh',
			name: 'Orbital Torus',
			engine: 'babylon',
			position: [0, 0.2, 0]
		},
		{
			id: 'compute-galaxy',
			type: 'compute',
			name: 'WebGPU Particle Field',
			engine: 'babylon',
			position: [0, 0, 0]
		},
		{
			id: 'hud-layer',
			type: 'layer',
			name: 'Pixi v8 2D HUD',
			engine: 'pixi',
			position: [16, 16, 0]
		}
	]);

	return {
		seo: definePageSeo({
			title: 'Universal Svelte Scene Graph (USSG)',
			description:
				'WebGPU-first, adapter-driven 2D + 3D graphics engine for Svelte 5 & SvelteKit 3 across Babylon.js 9.0+, PixiJS v8.23+, and Three.js.',
			badge: 'USSG · Svelte 5'
		}),
		sceneManifest,
		preloadedBundle,
		ssrSceneSnapshot
	};
};
