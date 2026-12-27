<script module lang="ts">
	import type { Vec3 } from '../core/types.js';

	export interface GridProps {
		size?: number;
		divisions?: number;
		color?: string;
		accentColor?: string;
		position?: Vec3;
		opacity?: number;
		visible?: boolean;
		name?: string;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		size = 12,
		divisions = 12,
		color = '#334155',
		accentColor = '#38bdf8',
		position = [0, -1.25, 0],
		opacity = 0.45,
		visible = true,
		name = 'Grid'
	}: GridProps = $props();

	attachSceneNode(() => ({
		type: 'grid',
		name,
		props: {
			gridSize: size,
			gridDivisions: divisions,
			color,
			gridAccentColor: accentColor,
			position: [...position] as Vec3,
			opacity,
			visible
		}
	}));
</script>
