<script module lang="ts">
	import type { AdapterRootHandle, CameraKind, Vec3 } from '../core/types.js';

	export interface CameraProps {
		type?: CameraKind;
		name?: string;
		ref?: unknown;
		position?: Vec3;
		target?: Vec3;
		fov?: number;
		near?: number;
		far?: number;
		minDistance?: number;
		maxDistance?: number;
		damping?: number;
		autoOrbit?: boolean;
		autoOrbitSpeed?: number;
		panLimit?: number;
		visible?: boolean;
		oncreate?: (nativeHandle: unknown, root: AdapterRootHandle) => void;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		type = 'orbit',
		name = 'Main Camera',
		ref = $bindable<unknown>(null),
		position = [0, 2.2, 6.4],
		target = [0, 0, 0],
		fov = 48,
		near = 0.1,
		far = 200,
		minDistance = 2.6,
		maxDistance = 14,
		damping = 0.12,
		autoOrbit = false,
		autoOrbitSpeed = 0.25,
		panLimit = 4.5,
		visible = true,
		oncreate
	}: CameraProps = $props();

	attachSceneNode(
		() => ({
			type: 'camera',
			name,
			props: {
				cameraType: type,
				position,
				target,
				fov,
				near,
				far,
				minDistance,
				maxDistance,
				damping,
				autoOrbit,
				autoOrbitSpeed,
				panLimit,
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
