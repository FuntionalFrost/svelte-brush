<script module lang="ts">
	import type { JointKind, Vec3 } from '../core/types.js';

	export interface JointProps {
		/** Node ID or name of the first RigidBody */
		bodyA: string;
		/** Node ID or name of the second RigidBody */
		bodyB: string;
		type?: JointKind;
		anchorA?: Vec3;
		anchorB?: Vec3;
		restLength?: number;
		stiffness?: number;
		damping?: number;
		axis?: Vec3;
		enabled?: boolean;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { usePhysics } from '../core/context.svelte.js';

	let {
		bodyA,
		bodyB,
		type = 'distance',
		anchorA = [0, 0, 0],
		anchorB = [0, 0, 0],
		restLength = 1.85,
		stiffness = 18,
		damping = 2.2,
		axis = [0, 1, 0],
		enabled = true
	}: JointProps = $props();

	const physics = usePhysics();

	$effect(() => {
		if (!enabled) return;
		const config = {
			bodyA,
			bodyB,
			type,
			anchorA: [...anchorA] as Vec3,
			anchorB: [...anchorB] as Vec3,
			restLength,
			stiffness,
			damping,
			axis: [...axis] as Vec3
		};
		const id = untrack(() => physics.addJoint(config));
		return () => {
			physics.removeJoint(id);
		};
	});
</script>
