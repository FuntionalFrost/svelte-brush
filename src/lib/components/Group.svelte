<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { Vec3 } from '../core/types.js';

	export interface GroupProps {
		name?: string;
		position?: Vec3;
		rotation?: Vec3;
		scale?: Vec3 | number;
		visible?: boolean;
		autoRotate?: boolean;
		rotationSpeed?: number;
		children?: Snippet;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		name = 'Group',
		position = [0, 0, 0],
		rotation = [0, 0, 0],
		scale = [1, 1, 1],
		visible = true,
		autoRotate = false,
		rotationSpeed = 0.4,
		children
	}: GroupProps = $props();

	attachSceneNode(
		() => ({
			type: 'group',
			name,
			props: {
				position,
				rotation,
				scale,
				visible,
				autoRotate,
				rotationSpeed
			}
		}),
		{ provideParentContext: true }
	);
</script>

{#if children}
	{@render children()}
{/if}
