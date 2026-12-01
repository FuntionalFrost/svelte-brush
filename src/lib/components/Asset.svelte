<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { GeometryKind, ShaderSource, USSGPointerEvent, Vec3 } from '../core/types.js';

	export interface AssetProps {
		key: string;
		url: string;
		kind?: 'gltf' | 'hdri' | 'spritesheet' | 'texture' | 'wgsl';
		name?: string;
		geometry?: GeometryKind;
		position?: Vec3;
		rotation?: Vec3;
		scale?: Vec3 | number;
		color?: string;
		wireframe?: boolean;
		metalness?: number;
		roughness?: number;
		emissive?: string;
		shader?: ShaderSource;
		autoRotate?: boolean;
		rotationSpeed?: number;
		visible?: boolean;
		opacity?: number;
		castShadow?: boolean;
		receiveShadow?: boolean;
		autoplay?: boolean;
		animation?: string | number;
		onload?: (info: { key: string; url: string; animations: string[]; meshes: number }) => void;
		onerror?: (error: Error) => void;
		onclick?: (event: USSGPointerEvent) => void;
		onpointerover?: (event: USSGPointerEvent) => void;
		onpointerout?: (event: USSGPointerEvent) => void;
		children?: Snippet;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		key,
		url,
		kind = 'gltf',
		name,
		geometry = 'icosahedron',
		position = [0, 0, 0],
		rotation = [0, 0, 0],
		scale = 1,
		color = '#38bdf8',
		wireframe = false,
		metalness = 0.55,
		roughness = 0.25,
		emissive,
		shader,
		autoRotate = true,
		rotationSpeed = 0.65,
		visible = true,
		opacity = 0.98,
		castShadow = true,
		receiveShadow = true,
		autoplay = true,
		animation,
		onload,
		onerror,
		onclick,
		onpointerover,
		onpointerout,
		children
	}: AssetProps = $props();

	attachSceneNode(
		() => ({
			type: 'asset',
			name: name ?? `Asset (${key})`,
			props: {
				assetKey: key,
				assetUrl: url,
				assetKind: kind,
				assetFormat: kind.toUpperCase(),
				geometry,
				position: [...position] as Vec3,
				rotation: [...rotation] as Vec3,
				scale,
				color,
				wireframe,
				metalness,
				roughness,
				emissive,
				shader,
				autoRotate,
				rotationSpeed,
				visible,
				opacity,
				castShadow,
				receiveShadow,
				autoplay,
				animation,
				onload,
				onerror,
				badge: kind.toUpperCase(),
				onclick,
				onpointerover,
				onpointerout
			}
		}),
		{ provideParentContext: true }
	);
</script>

{#if children}
	{@render children()}
{/if}
