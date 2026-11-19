<script module lang="ts">
	import type { TextAlign, USSGPointerEvent, Vec3 } from '../core/types.js';

	export interface TextProps {
		text: string;
		subtext?: string;
		badge?: string;
		name?: string;
		position?: Vec3;
		rotation?: Vec3;
		scale?: Vec3 | number;
		color?: string;
		fontSize?: number;
		align?: TextAlign;
		billboard?: boolean;
		opacity?: number;
		visible?: boolean;
		onclick?: (event: USSGPointerEvent) => void;
		onpointerover?: (event: USSGPointerEvent) => void;
		onpointerout?: (event: USSGPointerEvent) => void;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		text,
		subtext,
		badge,
		name,
		position = [0, 1.6, 0],
		rotation = [0, 0, 0],
		scale = [1, 1, 1],
		color = '#f8fafc',
		fontSize = 14,
		align = 'center',
		billboard = true,
		opacity = 1,
		visible = true,
		onclick,
		onpointerover,
		onpointerout
	}: TextProps = $props();

	attachSceneNode(() => ({
		type: 'text',
		name: name ?? text,
		props: {
			text,
			subtext,
			badge,
			position: [...position] as Vec3,
			rotation: [...rotation] as Vec3,
			scale,
			color,
			fontSize,
			align,
			billboard,
			opacity,
			visible,
			onclick,
			onpointerover,
			onpointerout
		}
	}));
</script>
