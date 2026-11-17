<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { EngineId, GeometryKind, USSGPointerEvent, Vec2, Vec3 } from '../core/types.js';

	export interface ProxyNodeProps {
		engine?: EngineId;
		proxyClass?: string;
		name?: string;
		position?: Vec3;
		rotation?: Vec3;
		scale?: Vec3 | number;
		visible?: boolean;
		opacity?: number;
		geometry?: GeometryKind;
		color?: string;
		wireframe?: boolean;
		metalness?: number;
		roughness?: number;
		emissive?: string;
		autoRotate?: boolean;
		rotationSpeed?: number;
		size?: Vec2;
		text?: string;
		subtext?: string;
		badge?: string;
		blocksRaycast?: boolean;
		proxyArgs?: Record<string, unknown>;
		onclick?: (event: USSGPointerEvent) => void;
		onpointerover?: (event: USSGPointerEvent) => void;
		onpointerout?: (event: USSGPointerEvent) => void;
		ondrag?: (event: USSGPointerEvent) => void;
		children?: Snippet;
	}
</script>

<script lang="ts">
	import { attachSceneNode, useStage } from '../core/context.svelte.js';

	let {
		engine,
		proxyClass = 'Node',
		name,
		position = [0, 0, 0],
		rotation = [0, 0, 0],
		scale = [1, 1, 1],
		visible = true,
		opacity = 1,
		geometry = 'box',
		color,
		wireframe = false,
		metalness = 0.4,
		roughness = 0.35,
		emissive,
		autoRotate = false,
		rotationSpeed = 0.8,
		size,
		text,
		subtext,
		badge,
		blocksRaycast = true,
		proxyArgs,
		onclick,
		onpointerover,
		onpointerout,
		ondrag,
		children
	}: ProxyNodeProps = $props();

	const stage = useStage();

	attachSceneNode(
		() => {
			const resolvedEngine = engine ?? stage.adapterId;
			return {
				type: 'proxy',
				name: name ?? `${resolvedEngine}.${proxyClass}`,
				engine: resolvedEngine,
				proxyClass,
				props: {
					position,
					rotation,
					scale,
					visible,
					opacity,
					geometry,
					color,
					wireframe,
					metalness,
					roughness,
					emissive,
					autoRotate,
					rotationSpeed,
					size,
					text,
					subtext,
					badge,
					blocksRaycast,
					proxyArgs,
					injectedScene: resolvedEngine === 'babylon',
					onclick,
					onpointerover,
					onpointerout,
					ondrag
				}
			};
		},
		{
			provideParentContext: true,
			engineOverride: () => engine ?? null
		}
	);
</script>

{#if children}
	{@render children()}
{/if}
