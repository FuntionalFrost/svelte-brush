<script module lang="ts">
	import type { AdapterRootHandle, Vec3 } from '../core/types.js';

	export interface LineProps {
		points: Vec3[];
		name?: string;
		ref?: unknown;
		color?: string;
		lineWidth?: number;
		closed?: boolean;
		dashed?: boolean;
		opacity?: number;
		visible?: boolean;
		oncreate?: (nativeHandle: unknown, root: AdapterRootHandle) => void;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		points,
		name = 'Line',
		ref = $bindable<unknown>(null),
		color = '#38bdf8',
		lineWidth = 2,
		closed = false,
		dashed = false,
		opacity = 0.95,
		visible = true,
		oncreate
	}: LineProps = $props();

	attachSceneNode(
		() => ({
			type: 'line',
			name,
			props: {
				points,
				color,
				lineWidth,
				closed,
				dashed,
				opacity,
				visible,
				oncreate
			}
		}),
		{
			onRef: (handle) => {
				ref = handle;
			}
		}
	);
</script>
