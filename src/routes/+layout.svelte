<script lang="ts">
	import './layout.css';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import favicon from './favicon.svg';
	import {
		CommandPalette,
		initYaxaState,
		Seo,
		Toaster,
		theme,
		type CommandItem
	} from 'yaxa-svelte';
	import { siteConfig } from '../site.config.js';
	import StudioFooter from './_components/StudioFooter.svelte';
	import StudioHeader from './_components/StudioHeader.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	initYaxaState(() => siteConfig);

	if (typeof window !== 'undefined') {
		if (!localStorage.getItem('yaxa-theme')) {
			theme.setMode('dark');
		}
		theme.setAccent('sky');
		theme.setNeutral('slate');
	}

	let commandOpen = $state(false);

	function jumpTo(id: string) {
		if (typeof document !== 'undefined') {
			document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
		}
	}

	const commandItems: CommandItem[] = [
		{
			id: 'studio',
			label: 'Live Multi-Engine Studio',
			description: 'Test Babylon.js 9.0, PixiJS v8.23+, Three.js, Hybrid HUD & Inspector',
			icon: 'cube',
			group: 'Interactive',
			onSelect: () => jumpTo('studio')
		},
		{
			id: 'examples',
			label: 'Interactive Scene Recipes (/examples)',
			description: 'Product Configurator, Hybrid 3D+HUD, Compute Swarm, Dual Parity & 3D Data Viz',
			icon: 'sparkles',
			group: 'Interactive',
			onSelect: () => void goto(resolve('/examples'))
		},
		{
			id: 'playground',
			label: 'Live Scene Playground (/playground)',
			description: 'Interactive presets, Scene JSON round-trip & Svelte 5 snippet generator',
			icon: 'code',
			group: 'Interactive',
			onSelect: () => void goto(resolve('/playground'))
		},
		{
			id: 'native-demos',
			label: 'Live Native Engine Demos',
			description: 'Run real Three.js, PixiJS v8 & Babylon.js 9 runtimes in browser',
			icon: 'bolt',
			group: 'Interactive',
			onSelect: () => void goto(resolve('/demos'))
		},
		{
			id: 'docs',
			label: 'API Reference & Docs (/docs)',
			description:
				'Primitives (<Html>, <Environment>, <PostProcess>, <Line>), customGeometry & Rapier',
			icon: 'book',
			group: 'Documentation',
			onSelect: () => void goto(resolve('/docs'))
		},
		{
			id: 'architecture',
			label: 'Two-Layer USSG Architecture',
			description: 'Cross-engine semantic primitives vs Layer 1 Dynamic Proxies',
			icon: 'layers',
			group: 'Documentation',
			onSelect: () => jumpTo('architecture')
		},
		{
			id: 'webgpu',
			label: 'WebGPU-First & Async Mounting',
			description: 'WGSL/GLSL/TSL shader abstraction, Compute pipelines & WebGL2 fallback',
			icon: 'bolt',
			group: 'Documentation',
			onSelect: () => jumpTo('webgpu')
		},
		{
			id: 'codemod',
			label: 'Threlte Migration Codemod & Benchmark',
			description: 'Convert <Canvas> and <T.*> into unified USSG syntax in real time',
			icon: 'code',
			group: 'Migration',
			onSelect: () => jumpTo('codemod')
		},
		{
			id: 'kit',
			label: 'SvelteKit Asset Pipeline & SSR',
			description: 'Preload scenes in +page.ts with typed progress runes & goto() caching',
			icon: 'folder',
			group: 'SvelteKit',
			onSelect: () => jumpTo('kit-pipeline')
		},
		{
			id: 'roadmap',
			label: '4-Phase Engineering Roadmap',
			description: 'Core -> Babylon & Pixi -> Three & Codemod -> SvelteKit integration',
			icon: 'list',
			group: 'Roadmap',
			onSelect: () => jumpTo('roadmap')
		},
		{
			id: 'theme-toggle',
			label: 'Toggle Dark / Light Theme',
			description: 'Switch between dark and light surface modes',
			icon: 'sun',
			group: 'Preferences',
			onSelect: () => theme.toggle()
		}
	];
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<Seo config={siteConfig} />

<div
	class="flex min-h-screen flex-col bg-[#f8fafc] text-neutral-900 transition-colors dark:bg-[#070b14] dark:text-neutral-50"
>
	<StudioHeader onOpenCommand={() => (commandOpen = true)} />

	<main class="flex-1">
		{@render children()}
	</main>

	<StudioFooter />
</div>

<CommandPalette
	bind:open={commandOpen}
	items={commandItems}
	placeholder="Jump to studio, adapters, WebGPU, or Threlte codemod..."
/>

<Toaster richColors position="top-right" closeButton />
