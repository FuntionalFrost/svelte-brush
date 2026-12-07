<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { Vec3 } from '../core/types.js';

	export interface HtmlProps {
		position?: Vec3;
		name?: string;
		center?: boolean;
		distanceFactor?: number;
		visible?: boolean;
		zIndex?: number;
		class?: string;
		children?: Snippet;
	}
</script>

<script lang="ts">
	import { attachSceneNode, useStage, useTick } from '../core/context.svelte.js';
	import { projectWorldToScreen, resolveNodeWorldPosition } from '../core/renderer-engine.js';

	let {
		position = [0, 0, 0],
		name = 'Html Overlay',
		center = true,
		distanceFactor,
		visible = true,
		zIndex = 15,
		class: className = '',
		children
	}: HtmlProps = $props();

	const stage = useStage();
	let overlayEl = $state<HTMLDivElement | null>(null);

	const binding = attachSceneNode(() => ({
		type: 'html',
		name,
		props: {
			position: [...position] as Vec3,
			visible
		}
	}));

	useTick((_dt, elapsed) => {
		const el = overlayEl;
		if (!el) return;
		if (!visible) {
			el.style.opacity = '0';
			el.style.pointerEvents = 'none';
			return;
		}

		const canvas = stage.rootHandle?.canvas;
		const width = canvas?.clientWidth || canvas?.width || 720;
		const height = canvas?.clientHeight || canvas?.height || 480;

		const desc = binding.nodeId ? stage.nodes.get(binding.nodeId) : undefined;
		const worldPos = desc ? resolveNodeWorldPosition(desc, stage.nodes, elapsed) : position;

		const cam = Array.from(stage.nodes.values()).find((n) => n.type === 'camera');
		const fov = cam?.props.fov ?? 48;
		const proj = projectWorldToScreen(worldPos, stage.orbit, width, height, fov);

		if (!proj || proj.x < 12 || proj.x > width - 12 || proj.y < 12 || proj.y > height - 12) {
			el.style.opacity = '0';
			el.style.pointerEvents = 'none';
			return;
		}

		el.style.opacity = '1';
		el.style.pointerEvents = 'auto';
		const scale = distanceFactor ? Math.max(0.45, Math.min(2.2, distanceFactor / proj.depth)) : 1;
		const anchorOffset = center ? 'translate(-50%, -50%)' : 'translate(0, 0)';
		el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) ${anchorOffset} scale(${scale.toFixed(3)})`;
	}, 20);
</script>

<div
	bind:this={overlayEl}
	class="pointer-events-auto absolute top-0 left-0 will-change-transform select-none {className}"
	style="z-index: {zIndex}; opacity: {visible ? 1 : 0};"
>
	{#if children}
		{@render children()}
	{/if}
</div>
