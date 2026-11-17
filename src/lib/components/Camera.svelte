<script module lang="ts">
	import type { CameraKind, Vec3 } from '../core/types.js';

	export interface CameraProps {
		type?: CameraKind;
		name?: string;
		position?: Vec3;
		target?: Vec3;
		fov?: number;
		near?: number;
		far?: number;
		visible?: boolean;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		type = 'orbit',
		name = 'Main Camera',
		position = [0, 2.2, 6.4],
		target = [0, 0, 0],
		fov = 48,
		near = 0.1,
		far = 200,
		visible = true
	}: CameraProps = $props();

	attachSceneNode(() => ({
		type: 'camera',
		name,
		props: {
			cameraType: type,
			position,
			target,
			fov,
			near,
			far,
			visible
		}
	}));
</script>
