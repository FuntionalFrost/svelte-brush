<script module lang="ts">
	import type { ComputeMode } from '../core/types.js';

	export interface ComputeProps {
		particles?: number;
		workgroups?: number;
		mode?: ComputeMode;
		color?: string;
		speed?: number;
		wgsl?: string;
		visible?: boolean;
		name?: string;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';
	import { BOIDS_COMPUTE_WGSL } from '../core/shader.js';

	let {
		particles = 420,
		workgroups,
		mode = 'galaxy',
		color = '#fb923c',
		speed = 1,
		wgsl = BOIDS_COMPUTE_WGSL,
		visible = true,
		name = 'Compute Field'
	}: ComputeProps = $props();

	attachSceneNode(() => ({
		type: 'compute',
		name,
		props: {
			particles,
			workgroups: workgroups ?? Math.ceil(particles / 64),
			computeMode: mode,
			color,
			speed,
			wgsl,
			visible
		}
	}));
</script>
