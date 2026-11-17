<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { RenderAdapter } from '../core/types.js';

	export interface LayerProps {
		adapter: RenderAdapter;
		mode?: '2d-hud' | '3d-overlay';
		blockPointerEvents?: boolean;
		visible?: boolean;
		name?: string;
		children?: Snippet;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { attachSceneNode, useStage } from '../core/context.svelte.js';

	let {
		adapter,
		mode = '2d-hud',
		blockPointerEvents = true,
		visible = true,
		name = 'Hybrid Layer',
		children
	}: LayerProps = $props();

	const stage = useStage();

	const binding = attachSceneNode(
		() => ({
			type: 'layer',
			name,
			engine: adapter.id,
			props: {
				mode,
				blockPointerEvents,
				visible
			}
		}),
		{
			provideParentContext: true,
			engineOverride: () => adapter.id
		}
	);

	$effect(() => {
		const id = binding.nodeId;
		if (!stage.sceneReady || !id) return;
		const activeAdapter = adapter;
		const resolvedBackend = stage.backend;

		void untrack(() =>
			stage.registerLayerAdapter(id, activeAdapter, resolvedBackend, resolvedBackend === 'webgl2')
		);

		return () => {
			stage.unregisterLayerAdapter(id);
		};
	});
</script>

{#if children}
	{@render children()}
{/if}
