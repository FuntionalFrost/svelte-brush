<script module lang="ts">
	import type { USSGPointerEvent, Vec2, Vec3 } from '../core/types.js';

	export interface SpriteProps {
		name?: string;
		position?: Vec3;
		size?: Vec2;
		color?: string;
		text?: string;
		subtext?: string;
		badge?: string;
		blocksRaycast?: boolean;
		cornerRadius?: number;
		visible?: boolean;
		opacity?: number;
		onclick?: (event: USSGPointerEvent) => void;
		onpointerover?: (event: USSGPointerEvent) => void;
		onpointerout?: (event: USSGPointerEvent) => void;
		ondrag?: (event: USSGPointerEvent) => void;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		name = 'HUD Sprite',
		position = [16, 16, 0],
		size = [184, 68],
		color = '#f472b6',
		text,
		subtext,
		badge,
		blocksRaycast = true,
		cornerRadius = 12,
		visible = true,
		opacity = 1,
		onclick,
		onpointerover,
		onpointerout,
		ondrag
	}: SpriteProps = $props();

	attachSceneNode(() => ({
		type: 'sprite',
		name,
		props: {
			position,
			size,
			color,
			text,
			subtext,
			badge,
			blocksRaycast,
			cornerRadius,
			visible,
			opacity,
			onclick,
			onpointerover,
			onpointerout,
			ondrag
		}
	}));
</script>
