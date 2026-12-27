import { defineSiteConfig } from 'yaxa-svelte';

export const siteConfig = defineSiteConfig({
	name: 'svelte-brush',
	title: 'svelte-brush (USSG) — Universal Svelte Scene Graph',
	description:
		'WebGPU-first, renderer-agnostic declarative 2D + 3D graphics engine for Svelte 5 & SvelteKit 3 across Babylon.js 9.0+, PixiJS v8.23+, and Three.js.',
	url: 'https://svelte-brush.pages.dev',
	version: '0.8.0',
	defaultLocale: 'en',
	project: {
		license: 'MIT',
		type: 'open-source',
		pricingModel: 'open-source',
		repositoryUrl: 'https://github.com/FuntionalFrost/svelte-brush',
		isAccessibleForFree: true,
		badge: 'USSG · Svelte 5 + WebGPU'
	},
	legal: {
		links: {
			privacy: '',
			terms: '',
			impressum: ''
		}
	},
	theme: {
		primaryColor: '#06b6d4',
		neutralColor: 'slate',
		defaultMode: 'dark'
	},
	seo: {
		titleTemplate: '%s · svelte-brush (USSG)',
		keywords: [
			'svelte 5',
			'sveltekit 3',
			'webgpu',
			'babylonjs',
			'pixijs',
			'threejs',
			'scene graph',
			'threlte alternative'
		]
	},
	nav: [
		{ label: 'Live Studio', href: '/#studio' },
		{ label: 'Examples', href: '/examples' },
		{ label: 'Playground', href: '/playground' },
		{ label: 'Native Demos', href: '/demos' },
		{ label: 'Architecture', href: '/#architecture' },
		{ label: 'WebGPU', href: '/#webgpu' },
		{ label: 'Threlte Codemod', href: '/#codemod' },
		{ label: 'Roadmap', href: '/#roadmap' },
		{ label: 'Docs', href: '/docs' }
	],
	socials: {
		github: 'https://github.com/FuntionalFrost/svelte-brush',
		npm: 'https://www.npmjs.com/package/svelte-brush'
	}
});

export const sitemapRoutes = [
	{ loc: '/', priority: 1.0, changefreq: 'weekly' as const },
	{ loc: '/examples', priority: 0.9, changefreq: 'weekly' as const },
	{ loc: '/playground', priority: 0.9, changefreq: 'weekly' as const },
	{ loc: '/demos', priority: 0.9, changefreq: 'weekly' as const },
	{ loc: '/docs', priority: 0.9, changefreq: 'weekly' as const }
];
