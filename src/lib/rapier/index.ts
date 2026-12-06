import type {
	ColliderKind,
	PhysicsBackend,
	PhysicsJointConfig,
	SceneNodeDescriptor,
	Vec3
} from '../core/types.js';

export interface RapierVec3 {
	x: number;
	y: number;
	z: number;
}

export interface RapierQuat {
	x: number;
	y: number;
	z: number;
	w: number;
}

export interface RapierRigidBodyLike {
	handle?: number;
	translation(): RapierVec3;
	rotation(): RapierQuat;
	linvel?(): RapierVec3;
	setLinvel?(vel: RapierVec3, wakeUp: boolean): void;
	setAngvel?(vel: RapierVec3, wakeUp: boolean): void;
	applyImpulse?(impulse: RapierVec3, wakeUp: boolean): void;
}

export interface RapierColliderDescLike {
	setRestitution?(restitution: number): RapierColliderDescLike;
	setFriction?(friction: number): RapierColliderDescLike;
}

export interface RapierRigidBodyDescLike {
	setTranslation?(x: number, y: number, z: number): RapierRigidBodyDescLike;
	setLinvel?(x: number, y: number, z: number): RapierRigidBodyDescLike;
	setAngvel?(x: number, y: number, z: number): RapierRigidBodyDescLike;
	setLinearDamping?(damping: number): RapierRigidBodyDescLike;
	setAngularDamping?(damping: number): RapierRigidBodyDescLike;
}

export interface RapierWorldLike {
	timestep?: number;
	createRigidBody(desc: RapierRigidBodyDescLike): RapierRigidBodyLike;
	removeRigidBody?(body: RapierRigidBodyLike): void;
	createCollider(desc: RapierColliderDescLike, parent?: RapierRigidBodyLike): unknown;
	createImpulseJoint?(
		params: unknown,
		body1: RapierRigidBodyLike,
		body2: RapierRigidBodyLike,
		wakeUp: boolean
	): unknown;
	removeImpulseJoint?(joint: unknown, wakeUp: boolean): void;
	step(): void;
	free?(): void;
}

export interface RapierRuntimeNamespace {
	init?(): Promise<void>;
	World: new (gravity: RapierVec3) => RapierWorldLike;
	RigidBodyDesc: {
		dynamic(): RapierRigidBodyDescLike;
		fixed(): RapierRigidBodyDescLike;
		kinematicPositionBased(): RapierRigidBodyDescLike;
	};
	ColliderDesc: {
		ball(radius: number): RapierColliderDescLike;
		cuboid(hx: number, hy: number, hz: number): RapierColliderDescLike;
		cylinder?(halfHeight: number, radius: number): RapierColliderDescLike;
	};
	JointData?: {
		spherical?(anchor1: RapierVec3, anchor2: RapierVec3): unknown;
		revolute?(anchor1: RapierVec3, anchor2: RapierVec3, axis: RapierVec3): unknown;
	};
}

export interface RapierBackendOptions {
	/** Optional pre-imported `@dimforge/rapier3d-compat` namespace. */
	runtime?: RapierRuntimeNamespace;
	gravity?: Vec3;
	floorY?: number;
	restitution?: number;
}

function quatToEulerXYZ(q: RapierQuat): Vec3 {
	const sinrCosp = 2 * (q.w * q.x + q.y * q.z);
	const cosrCosp = 1 - 2 * (q.x * q.x + q.y * q.y);
	const rx = Math.atan2(sinrCosp, cosrCosp);

	const sinp = 2 * (q.w * q.y - q.z * q.x);
	const ry = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

	const sinyCosp = 2 * (q.w * q.z + q.x * q.y);
	const cosyCosp = 1 - 2 * (q.y * q.y + q.z * q.z);
	const rz = Math.atan2(sinyCosp, cosyCosp);

	return [rx, ry, rz];
}

function resolveScale(scale?: Vec3 | number): Vec3 {
	if (typeof scale === 'number') {
		const v = Math.max(0.1, Math.abs(scale));
		return [v, v, v];
	}
	if (Array.isArray(scale)) {
		return [
			Math.max(0.1, Math.abs(scale[0])),
			Math.max(0.1, Math.abs(scale[1])),
			Math.max(0.1, Math.abs(scale[2]))
		];
	}
	return [1, 1, 1];
}

function createColliderDesc(
	rt: RapierRuntimeNamespace,
	collider: ColliderKind,
	node: SceneNodeDescriptor
): RapierColliderDescLike {
	const [sx, sy, sz] = resolveScale(node.props.scale);
	const phys = node.props.physics;
	if (collider === 'box') {
		return rt.ColliderDesc.cuboid(sx * 0.5, sy * 0.5, sz * 0.5);
	}
	if (collider === 'cylinder' && rt.ColliderDesc.cylinder) {
		return rt.ColliderDesc.cylinder(sy * 0.5, Math.max(sx, sz) * 0.5);
	}
	const r = typeof phys?.radius === 'number' ? phys.radius : ((sx + sy + sz) / 3) * 0.5;
	return rt.ColliderDesc.ball(Math.max(0.1, r));
}

/**
 * Creates a Rapier3D WASM `PhysicsBackend` for `svelte-brush` (`usePhysics().setBackend(...)`).
 * Loads `@dimforge/rapier3d-compat` lazily during `init()` unless `options.runtime` is supplied.
 */
export function createRapierBackend(options: RapierBackendOptions = {}): PhysicsBackend {
	const gravity = options.gravity ?? [0, -9.81, 0];
	const floorY = options.floorY ?? -1.25;
	const defaultRestitution = options.restitution ?? 0.82;

	let rt: RapierRuntimeNamespace | undefined = options.runtime;
	let world: RapierWorldLike | null = null;
	let initStarted = false;

	const bodyMap = new Map<string, { body: RapierRigidBodyLike; bodyType: string }>();
	const jointMap = new Map<string, unknown>();

	return {
		id: 'rapier3d',

		async init(): Promise<void> {
			if (world || initStarted) return;
			initStarted = true;

			if (!rt) {
				const pkgName = '@dimforge/rapier3d-compat';
				const mod = (await import(/* @vite-ignore */ pkgName)) as {
					default?: RapierRuntimeNamespace;
				} & Partial<RapierRuntimeNamespace>;
				rt = (mod.default ?? mod) as RapierRuntimeNamespace;
			}

			await rt.init?.();
			world = new rt.World({ x: gravity[0], y: gravity[1], z: gravity[2] });

			// Static arena floor matching PhysicsWorld.floorY
			const floorDesc = rt.RigidBodyDesc.fixed();
			floorDesc.setTranslation?.(0, floorY - 0.25, 0);
			const floorBody = world.createRigidBody(floorDesc);
			const floorCollider = rt.ColliderDesc.cuboid(12, 0.25, 12);
			floorCollider.setRestitution?.(defaultRestitution);
			floorCollider.setFriction?.(0.5);
			world.createCollider(floorCollider, floorBody);
		},

		step(nodes: SceneNodeDescriptor[], joints: PhysicsJointConfig[], dt: number): void {
			if (!world || !rt) return;

			const activeIds = new Set<string>();
			const nodeByKey = new Map<string, SceneNodeDescriptor>();

			for (const n of nodes) {
				const isRigid = n.type === 'rigidbody' || Boolean(n.props.physics?.enabled);
				if (!isRigid || n.props.physics?.enabled === false) continue;

				activeIds.add(n.id);
				nodeByKey.set(n.id, n);
				nodeByKey.set(n.name, n);

				if (!bodyMap.has(n.id)) {
					const phys = n.props.physics ?? {};
					const bodyType = phys.bodyType ?? 'dynamic';
					const pos = n.props.position ?? [0, 0, 0];
					const desc =
						bodyType === 'fixed'
							? rt.RigidBodyDesc.fixed()
							: bodyType === 'kinematic'
								? rt.RigidBodyDesc.kinematicPositionBased()
								: rt.RigidBodyDesc.dynamic();

					desc.setTranslation?.(pos[0], pos[1], pos[2]);
					if (phys.velocity) {
						desc.setLinvel?.(phys.velocity[0], phys.velocity[1], phys.velocity[2]);
					}
					if (phys.angularVelocity) {
						desc.setAngvel?.(
							phys.angularVelocity[0],
							phys.angularVelocity[1],
							phys.angularVelocity[2]
						);
					}
					if (typeof phys.linearDamping === 'number') {
						desc.setLinearDamping?.(phys.linearDamping);
					}
					if (typeof phys.angularDamping === 'number') {
						desc.setAngularDamping?.(phys.angularDamping);
					}

					const body = world.createRigidBody(desc);
					const collider: ColliderKind =
						phys.collider ??
						(n.props.geometry === 'box'
							? 'box'
							: n.props.geometry === 'cylinder'
								? 'cylinder'
								: 'sphere');
					const colDesc = createColliderDesc(rt, collider, n);
					colDesc.setRestitution?.(phys.restitution ?? defaultRestitution);
					colDesc.setFriction?.(phys.friction ?? 0.35);
					world.createCollider(colDesc, body);

					bodyMap.set(n.id, { body, bodyType });
				}
			}

			// Remove unmounted bodies
			for (const [id, entry] of bodyMap.entries()) {
				if (!activeIds.has(id)) {
					world.removeRigidBody?.(entry.body);
					bodyMap.delete(id);
				}
			}

			// Sync joints when Rapier JointData is available
			if (rt.JointData && world.createImpulseJoint) {
				const activeJointIds = new Set<string>();
				for (const j of joints) {
					activeJointIds.add(j.id);
					if (jointMap.has(j.id)) continue;

					const nodeA = nodeByKey.get(j.bodyA);
					const nodeB = nodeByKey.get(j.bodyB);
					const entryA = nodeA ? bodyMap.get(nodeA.id) : undefined;
					const entryB = nodeB ? bodyMap.get(nodeB.id) : undefined;
					if (!entryA || !entryB) continue;

					const a1 = j.anchorA ?? [0, 0, 0];
					const a2 = j.anchorB ?? [0, 0, 0];
					const params =
						j.type === 'hinge' && rt.JointData.revolute
							? rt.JointData.revolute(
									{ x: a1[0], y: a1[1], z: a1[2] },
									{ x: a2[0], y: a2[1], z: a2[2] },
									{ x: j.axis?.[0] ?? 0, y: j.axis?.[1] ?? 1, z: j.axis?.[2] ?? 0 }
								)
							: rt.JointData.spherical?.(
									{ x: a1[0], y: a1[1], z: a1[2] },
									{ x: a2[0], y: a2[1], z: a2[2] }
								);
					if (params) {
						const handle = world.createImpulseJoint(params, entryA.body, entryB.body, true);
						jointMap.set(j.id, handle);
					}
				}
				for (const [jid, handle] of jointMap.entries()) {
					if (!activeJointIds.has(jid)) {
						world.removeImpulseJoint?.(handle, true);
						jointMap.delete(jid);
					}
				}
			}

			world.timestep = Math.min(0.05, Math.max(0.001, dt));
			world.step();

			// Write back Rapier transforms onto USSG nodes
			for (const [id, entry] of bodyMap.entries()) {
				if (entry.bodyType !== 'dynamic') continue;
				const node = nodeByKey.get(id);
				if (!node) continue;
				const t = entry.body.translation();
				const q = entry.body.rotation();
				node.props.position = [t.x, t.y, t.z];
				node.props.rotation = quatToEulerXYZ(q);
				const lv = entry.body.linvel?.();
				if (lv && node.props.physics) {
					node.props.physics.velocity = [lv.x, lv.y, lv.z];
				}
			}
		},

		applyImpulseAll(_nodes: Iterable<SceneNodeDescriptor>, strength = 5.5): void {
			if (!world) return;
			let idx = 0;
			for (const entry of bodyMap.values()) {
				if (entry.bodyType !== 'dynamic') continue;
				const dir = idx % 2 === 0 ? 1 : -1;
				entry.body.applyImpulse?.(
					{
						x: dir * strength * 0.35,
						y: strength,
						z: ((idx % 3) - 1) * strength * 0.2
					},
					true
				);
				idx += 1;
			}
		},

		dispose(): void {
			bodyMap.clear();
			jointMap.clear();
			world?.free?.();
			world = null;
			initStarted = false;
		}
	};
}
