<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type {
		AdapterRootHandle,
		GeometryKind,
		InstanceTransform,
		USSGPointerEvent,
		Vec2,
		Vec3
	} from '../core/types.js';

	export interface InstancedMeshProps {
		count?: number;
		geometry?: GeometryKind;
		name?: string;
		ref?: unknown;
		instances?: InstanceTransform[];
		computeSource?: string;
		position?: Vec3;
		rotation?: Vec3;
		scale?: Vec3 | number;
		color?: string;
		wireframe?: boolean;
		metalness?: number;
		roughness?: number;
		emissive?: string;
		map?: string;
		normalMap?: string;
		roughnessMap?: string;
		aoMap?: string;
		uvScale?: Vec2;
		opacity?: number;
		visible?: boolean;
		castShadow?: boolean;
		receiveShadow?: boolean;
		oncreate?: (nativeHandle: unknown, root: AdapterRootHandle) => void;
		onclick?: (event: USSGPointerEvent) => void;
		onpointerover?: (event: USSGPointerEvent) => void;
		onpointerout?: (event: USSGPointerEvent) => void;
		ondrag?: (event: USSGPointerEvent) => void;
		children?: Snippet;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		count = 64,
		geometry = 'box',
		name = 'InstancedMesh',
		ref = $bindable<unknown>(null),
		instances,
		computeSource,
		position = [0, 0, 0],
		rotation = [0, 0, 0],
		scale = [1, 1, 1],
		color = '#38bdf8',
		wireframe = false,
		metalness = 0.45,
		roughness = 0.35,
		emissive,
		map,
		normalMap,
		roughnessMap,
		aoMap,
		uvScale,
		opacity = 0.96,
		visible = true,
		castShadow = true,
		receiveShadow = true,
		oncreate,
		onclick,
		onpointerover,
		onpointerout,
		ondrag,
		children
	}: InstancedMeshProps = $props();

	attachSceneNode(
		() => ({
			type: 'instanced',
			name,
			props: {
				instanceCount: count,
				geometry,
				instances,
				computeSource,
				position: [...position] as Vec3,
				rotation: [...rotation] as Vec3,
				scale,
				color,
				wireframe,
				metalness,
				roughness,
				emissive,
				map,
				normalMap,
				roughnessMap,
				aoMap,
				uvScale,
				opacity,
				visible,
				castShadow,
				receiveShadow,
				oncreate,
				onclick,
				onpointerover,
				onpointerout,
				ondrag
			}
		}),
		{
			provideParentContext: true,
			onRef: (handle) => {
				ref = handle;
			}
		}
	);
</script>

{#if children}
	{@render children()}
{/if}
