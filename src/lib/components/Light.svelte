<script module lang="ts">
	import type { LightKind, Vec3 } from '../core/types.js';

	export interface LightProps {
		type?: LightKind;
		name?: string;
		color?: string;
		intensity?: number;
		position?: Vec3;
		direction?: Vec3;
		castShadow?: boolean;
		shadowMapSize?: number;
		visible?: boolean;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		type = 'hemispheric',
		name = 'Key Light',
		color = '#ffffff',
		intensity = 1.05,
		position = [3, 5, 4],
		direction = [0.6, 0.85, 0.7],
		castShadow = false,
		shadowMapSize = 1024,
		visible = true
	}: LightProps = $props();

	attachSceneNode(() => ({
		type: 'light',
		name,
		props: {
			lightType: type,
			color,
			intensity,
			position,
			direction,
			castShadow,
			shadowMapSize,
			visible
		}
	}));
</script>
