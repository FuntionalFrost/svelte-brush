<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type {
		AdapterRootHandle,
		CustomGeometryData,
		GeometryKind,
		PhysicsBodyProps,
		ShaderSource,
		USSGPointerEvent,
		Vec2,
		Vec3
	} from '../core/types.js';

	export interface MeshProps {
		geometry?: GeometryKind;
		customGeometry?: CustomGeometryData;
		name?: string;
		ref?: unknown;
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
		shader?: ShaderSource;
		autoRotate?: boolean;
		rotationSpeed?: number;
		castShadow?: boolean;
		receiveShadow?: boolean;
		physics?: PhysicsBodyProps;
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
		geometry = 'box',
		customGeometry,
		name = 'Mesh',
		ref = $bindable<unknown>(null),
		position = [0, 0, 0],
		rotation = [0, 0, 0],
		scale = [1, 1, 1],
		color = '#ff6b35',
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
		shader,
		autoRotate = true,
		rotationSpeed = 0.65,
		castShadow = true,
		receiveShadow = true,
		physics,
		oncreate,
		onclick,
		onpointerover,
		onpointerout,
		ondrag,
		children
	}: MeshProps = $props();

	attachSceneNode(
		() => ({
			type: 'mesh',
			name,
			props: {
				geometry,
				customGeometry,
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
				shader,
				autoRotate,
				rotationSpeed,
				castShadow,
				receiveShadow,
				physics,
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
