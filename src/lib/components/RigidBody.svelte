<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type {
		ColliderKind,
		CollisionEvent,
		GeometryKind,
		RigidBodyType,
		ShaderSource,
		USSGPointerEvent,
		Vec3
	} from '../core/types.js';

	export interface RigidBodyProps {
		name?: string;
		bodyType?: RigidBodyType;
		collider?: ColliderKind;
		geometry?: GeometryKind;
		position?: Vec3;
		rotation?: Vec3;
		scale?: Vec3 | number;
		velocity?: Vec3;
		angularVelocity?: Vec3;
		mass?: number;
		restitution?: number;
		friction?: number;
		linearDamping?: number;
		angularDamping?: number;
		buoyancy?: number;
		radius?: number;
		tetherTarget?: Vec3;
		tetherStiffness?: number;
		tetherDamping?: number;
		color?: string;
		wireframe?: boolean;
		metalness?: number;
		roughness?: number;
		emissive?: string;
		opacity?: number;
		visible?: boolean;
		castShadow?: boolean;
		receiveShadow?: boolean;
		shader?: ShaderSource;
		oncollide?: (event: CollisionEvent) => void;
		onclick?: (event: USSGPointerEvent) => void;
		onpointerover?: (event: USSGPointerEvent) => void;
		onpointerout?: (event: USSGPointerEvent) => void;
		children?: Snippet;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		name = 'RigidBody',
		bodyType = 'dynamic',
		collider = 'sphere',
		geometry = 'sphere',
		position = [0, 1.4, 0],
		rotation = [0, 0, 0],
		scale = [1, 1, 1],
		velocity = [0, 0, 0],
		angularVelocity = [0.2, 0.4, 0.1],
		mass,
		restitution,
		friction = 0.35,
		linearDamping = 0.16,
		angularDamping = 0.15,
		buoyancy = 1.25,
		radius,
		tetherTarget,
		tetherStiffness = 0,
		tetherDamping = 1.8,
		color = '#38bdf8',
		wireframe = false,
		metalness = 0.45,
		roughness = 0.3,
		emissive,
		opacity = 0.96,
		visible = true,
		castShadow = true,
		receiveShadow = true,
		shader,
		oncollide,
		onclick,
		onpointerover,
		onpointerout,
		children
	}: RigidBodyProps = $props();

	attachSceneNode(
		() => ({
			type: 'rigidbody',
			name,
			props: {
				geometry,
				position: [...position] as Vec3,
				rotation: [...rotation] as Vec3,
				scale,
				color,
				wireframe,
				metalness,
				roughness,
				emissive,
				opacity,
				visible,
				castShadow,
				receiveShadow,
				shader,
				autoRotate: false,
				physics: {
					enabled: true,
					bodyType,
					collider,
					mass,
					velocity: [...velocity] as Vec3,
					angularVelocity: [...angularVelocity] as Vec3,
					restitution,
					friction,
					linearDamping,
					angularDamping,
					buoyancy,
					radius,
					tetherTarget: tetherTarget ? ([...tetherTarget] as Vec3) : undefined,
					tetherStiffness,
					tetherDamping,
					oncollide
				},
				onclick,
				onpointerover,
				onpointerout
			}
		}),
		{ provideParentContext: true }
	);
</script>

{#if children}
	{@render children()}
{/if}
