import type {
	ColliderKind,
	CollisionEvent,
	PhysicsBackend,
	PhysicsBodyProps,
	PhysicsJointConfig,
	PhysicsWorldConfig,
	SceneNodeDescriptor,
	Vec3
} from './types.js';

interface BodyRuntime {
	node: SceneNodeDescriptor;
	phys: PhysicsBodyProps;
	collider: ColliderKind;
	radius: number;
	halfExtents: Vec3;
	mass: number;
	invMass: number;
	invInertia: Vec3;
}

interface NarrowphaseContact {
	normal: Vec3;
	penetration: number;
	contactPoint: Vec3;
}

function clamp(v: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, v));
}

function cross(a: Vec3, b: Vec3): Vec3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function resolveScaleVec(node: SceneNodeDescriptor): Vec3 {
	const s = node.props.scale;
	if (typeof s === 'number') {
		const v = Math.max(0.15, Math.abs(s));
		return [v, v, v];
	}
	if (Array.isArray(s)) {
		return [
			Math.max(0.15, Math.abs(s[0])),
			Math.max(0.15, Math.abs(s[1])),
			Math.max(0.15, Math.abs(s[2]))
		];
	}
	return [1, 1, 1];
}

function resolveBodyMetrics(
	node: SceneNodeDescriptor,
	phys: PhysicsBodyProps,
	invMass: number,
	mass: number
): { collider: ColliderKind; radius: number; halfExtents: Vec3; invInertia: Vec3 } {
	const collider: ColliderKind =
		phys.collider ??
		(node.props.geometry === 'box'
			? 'box'
			: node.props.geometry === 'cylinder'
				? 'cylinder'
				: 'sphere');

	const [sx, sy, sz] = resolveScaleVec(node);
	const avgScale = (sx + sy + sz) / 3;
	const baseRadius =
		typeof phys.radius === 'number'
			? Math.max(0.15, phys.radius)
			: Math.max(0.2, avgScale * (collider === 'box' ? 0.82 : 0.78));

	let halfExtents: Vec3;
	if (collider === 'box') {
		halfExtents = [sx * 0.72, sy * 0.72, sz * 0.72];
	} else if (collider === 'cylinder') {
		const rCyl = Math.max(sx, sz) * 0.58;
		halfExtents = [rCyl, sy * 0.78, rCyl];
	} else {
		halfExtents = [baseRadius, baseRadius, baseRadius];
	}

	if (invMass === 0) {
		return { collider, radius: baseRadius, halfExtents, invInertia: [0, 0, 0] };
	}

	let invInertia: Vec3;
	if (collider === 'box') {
		const wx = halfExtents[0] * 2;
		const wy = halfExtents[1] * 2;
		const wz = halfExtents[2] * 2;
		const ix = (1 / 12) * mass * (wy * wy + wz * wz);
		const iy = (1 / 12) * mass * (wx * wx + wz * wz);
		const iz = (1 / 12) * mass * (wx * wx + wy * wy);
		invInertia = [1 / Math.max(0.02, ix), 1 / Math.max(0.02, iy), 1 / Math.max(0.02, iz)];
	} else if (collider === 'cylinder') {
		const rCyl = halfExtents[0];
		const hCyl = halfExtents[1] * 2;
		const iy = 0.5 * mass * rCyl * rCyl;
		const ixz = (1 / 12) * mass * (3 * rCyl * rCyl + hCyl * hCyl);
		invInertia = [1 / Math.max(0.02, ixz), 1 / Math.max(0.02, iy), 1 / Math.max(0.02, ixz)];
	} else {
		const iSphere = 0.4 * mass * baseRadius * baseRadius;
		const inv = 1 / Math.max(0.02, iSphere);
		invInertia = [inv, inv, inv];
	}

	return { collider, radius: baseRadius, halfExtents, invInertia };
}

function closestPointOnBox(point: Vec3, center: Vec3, half: Vec3): Vec3 {
	return [
		clamp(point[0], center[0] - half[0], center[0] + half[0]),
		clamp(point[1], center[1] - half[1], center[1] + half[1]),
		clamp(point[2], center[2] - half[2], center[2] + half[2])
	];
}

function detectSphereBox(
	pSphere: Vec3,
	rSphere: number,
	pBox: Vec3,
	hBox: Vec3,
	flipNormal: boolean
): NarrowphaseContact | null {
	const closest = closestPointOnBox(pSphere, pBox, hBox);
	const vx = pSphere[0] - closest[0];
	const vy = pSphere[1] - closest[1];
	const vz = pSphere[2] - closest[2];
	const distSq = vx * vx + vy * vy + vz * vz;

	if (distSq >= rSphere * rSphere) return null;

	let nx: number;
	let ny: number;
	let nz: number;
	let penetration: number;

	if (distSq > 1e-8) {
		const dist = Math.sqrt(distSq);
		nx = vx / dist;
		ny = vy / dist;
		nz = vz / dist;
		penetration = rSphere - dist;
	} else {
		// Center inside box: push out along minimum face overlap
		const dx = hBox[0] - Math.abs(pSphere[0] - pBox[0]);
		const dy = hBox[1] - Math.abs(pSphere[1] - pBox[1]);
		const dz = hBox[2] - Math.abs(pSphere[2] - pBox[2]);
		if (dx <= dy && dx <= dz) {
			nx = pSphere[0] >= pBox[0] ? 1 : -1;
			ny = 0;
			nz = 0;
			penetration = rSphere + dx;
		} else if (dy <= dz) {
			nx = 0;
			ny = pSphere[1] >= pBox[1] ? 1 : -1;
			nz = 0;
			penetration = rSphere + dy;
		} else {
			nx = 0;
			ny = 0;
			nz = pSphere[2] >= pBox[2] ? 1 : -1;
			penetration = rSphere + dz;
		}
	}

	// Currently normal points from box -> sphere; flip if sphere is A so normal always points A -> B
	const sign = flipNormal ? -1 : 1;
	return {
		normal: [nx * sign, ny * sign, nz * sign],
		penetration,
		contactPoint: closest
	};
}

function detectNarrowphaseContact(A: BodyRuntime, B: BodyRuntime): NarrowphaseContact | null {
	const pA = A.node.props.position!;
	const pB = B.node.props.position!;
	const dx = pB[0] - pA[0];
	const dy = pB[1] - pA[1];
	const dz = pB[2] - pA[2];

	// 1. Box vs Box (axis-aligned half-extents manifold)
	if (A.collider === 'box' && B.collider === 'box') {
		const ox = A.halfExtents[0] + B.halfExtents[0] - Math.abs(dx);
		const oy = A.halfExtents[1] + B.halfExtents[1] - Math.abs(dy);
		const oz = A.halfExtents[2] + B.halfExtents[2] - Math.abs(dz);
		if (ox <= 0 || oy <= 0 || oz <= 0) return null;

		let normal: Vec3;
		let penetration: number;
		if (ox <= oy && ox <= oz) {
			normal = [dx >= 0 ? 1 : -1, 0, 0];
			penetration = ox;
		} else if (oy <= oz) {
			normal = [0, dy >= 0 ? 1 : -1, 0];
			penetration = oy;
		} else {
			normal = [0, 0, dz >= 0 ? 1 : -1];
			penetration = oz;
		}
		return {
			normal,
			penetration,
			contactPoint: [(pA[0] + pB[0]) * 0.5, (pA[1] + pB[1]) * 0.5, (pA[2] + pB[2]) * 0.5]
		};
	}

	// 2. Sphere/Hull vs Box
	if ((A.collider === 'sphere' || A.collider === 'hull') && B.collider === 'box') {
		return detectSphereBox(pA, A.radius, pB, B.halfExtents, true);
	}
	if (A.collider === 'box' && (B.collider === 'sphere' || B.collider === 'hull')) {
		return detectSphereBox(pB, B.radius, pA, A.halfExtents, false);
	}

	// 3. Cylinder vs Cylinder / Box / Sphere
	if (A.collider === 'cylinder' && B.collider === 'cylinder') {
		const oy = A.halfExtents[1] + B.halfExtents[1] - Math.abs(dy);
		if (oy <= 0) return null;
		const distXZ = Math.hypot(dx, dz);
		const or = A.halfExtents[0] + B.halfExtents[0] - distXZ;
		if (or <= 0) return null;

		if (oy < or) {
			const ny = dy >= 0 ? 1 : -1;
			return {
				normal: [0, ny, 0],
				penetration: oy,
				contactPoint: [(pA[0] + pB[0]) * 0.5, pA[1] + ny * A.halfExtents[1], (pA[2] + pB[2]) * 0.5]
			};
		}
		const invDist = distXZ > 1e-6 ? 1 / distXZ : 0;
		const nx = invDist > 0 ? dx * invDist : 1;
		const nz = invDist > 0 ? dz * invDist : 0;
		return {
			normal: [nx, 0, nz],
			penetration: or,
			contactPoint: [
				pA[0] + nx * A.halfExtents[0],
				(pA[1] + pB[1]) * 0.5,
				pA[2] + nz * A.halfExtents[0]
			]
		};
	}

	if (A.collider === 'cylinder' || B.collider === 'cylinder') {
		const cylIsA = A.collider === 'cylinder';
		const cyl = cylIsA ? A : B;
		const other = cylIsA ? B : A;
		const pCyl = cyl.node.props.position!;
		const pOther = other.node.props.position!;

		const rCyl = cyl.halfExtents[0];
		const hCyl = cyl.halfExtents[1];
		const clampedY = clamp(pOther[1], pCyl[1] - hCyl, pCyl[1] + hCyl);
		const dxz = pOther[0] - pCyl[0];
		const dzx = pOther[2] - pCyl[2];
		const distXZ = Math.hypot(dxz, dzx);
		const scaleXZ = distXZ > rCyl && distXZ > 1e-6 ? rCyl / distXZ : 1;
		const closest: Vec3 = [pCyl[0] + dxz * scaleXZ, clampedY, pCyl[2] + dzx * scaleXZ];

		const vx = pOther[0] - closest[0];
		const vy = pOther[1] - closest[1];
		const vz = pOther[2] - closest[2];
		const distSq = vx * vx + vy * vy + vz * vz;
		const rOther =
			other.collider === 'box'
				? (other.halfExtents[0] + other.halfExtents[1] + other.halfExtents[2]) / 3
				: other.radius;

		if (distSq >= rOther * rOther) return null;
		const dist = Math.sqrt(distSq) || 0.0001;
		const sign = cylIsA ? 1 : -1;
		return {
			normal: [(vx / dist) * sign, (vy / dist) * sign, (vz / dist) * sign],
			penetration: rOther - dist,
			contactPoint: closest
		};
	}

	// 4. Default Sphere / Hull vs Sphere / Hull
	const distSq = dx * dx + dy * dy + dz * dz;
	const minDist = A.radius + B.radius;
	if (distSq >= minDist * minDist) return null;

	const dist = Math.sqrt(distSq) || 0.0001;
	const nx = dx / dist;
	const ny = dy / dist;
	const nz = dz / dist;
	return {
		normal: [nx, ny, nz],
		penetration: minDist - dist,
		contactPoint: [pA[0] + nx * A.radius, pA[1] + ny * A.radius, pA[2] + nz * A.radius]
	};
}

/**
 * Runes-driven 3D RigidBody, Elasticity, Fluid Buoyancy, Shape-Specific Narrowphase Collision,
 * Multi-Body Joint Constraint, and Pluggable WASM Backend solver.
 */
export class PhysicsWorld {
	enabled = $state(true);
	gravity = $state<Vec3>([0, -9.81, 0]);
	restitution = $state(0.82);
	fluidEnabled = $state(true);
	fluidLevel = $state(-0.35);
	fluidDensity = $state(1.8);
	fluidWaveAmplitude = $state(0.12);
	fluidDrag = $state(2.2);
	floorY = $state(-1.25);
	arenaBound = $state(2.6);

	rigidBodiesCount = $state(0);
	collisionCount = $state(0);
	submergedCount = $state(0);
	activeBackendId = $state<string>('ussg-builtin');
	joints = $state<PhysicsJointConfig[]>([]);
	recentCollisions = $state<CollisionEvent[]>([]);

	private lastEventTimeByPair: Record<string, number> = {};
	private customBackend: PhysicsBackend | null = null;
	private nextJointSeq = 0;
	private nextCollisionSeq = 0;

	setBackend(backend: PhysicsBackend | null): void {
		if (this.customBackend && this.customBackend !== backend) {
			this.customBackend.dispose?.();
		}
		this.customBackend = backend;
		this.activeBackendId = backend?.id ?? 'ussg-builtin';
		if (backend?.init) {
			void backend.init();
		}
	}

	addJoint(joint: Omit<PhysicsJointConfig, 'id'> & { id?: string }): string {
		const id = joint.id ?? `joint-${++this.nextJointSeq}`;
		const entry: PhysicsJointConfig = { ...joint, id };
		this.joints = [...this.joints.filter((j) => j.id !== id), entry];
		return id;
	}

	removeJoint(id: string): void {
		this.joints = this.joints.filter((j) => j.id !== id);
	}

	configure(patch: Partial<PhysicsWorldConfig>): void {
		if (patch.enabled !== undefined) this.enabled = patch.enabled;
		if (patch.gravity !== undefined) this.gravity = [...patch.gravity] as Vec3;
		if (patch.restitution !== undefined) this.restitution = patch.restitution;
		if (patch.fluidEnabled !== undefined) this.fluidEnabled = patch.fluidEnabled;
		if (patch.fluidLevel !== undefined) this.fluidLevel = patch.fluidLevel;
		if (patch.fluidDensity !== undefined) this.fluidDensity = patch.fluidDensity;
		if (patch.fluidWaveAmplitude !== undefined) this.fluidWaveAmplitude = patch.fluidWaveAmplitude;
		if (patch.fluidDrag !== undefined) this.fluidDrag = patch.fluidDrag;
		if (patch.floorY !== undefined) this.floorY = patch.floorY;
		if (patch.backend !== undefined) this.setBackend(patch.backend);
	}

	sampleWaveHeight(x: number, z: number, elapsed: number): number {
		if (!this.fluidEnabled) return -999;
		return (
			this.fluidLevel +
			Math.sin(x * 1.5 + elapsed * 2.2) *
				Math.cos(z * 1.5 + elapsed * 1.7) *
				this.fluidWaveAmplitude
		);
	}

	private recordCollision(
		bodyA: SceneNodeDescriptor,
		bodyBId: string,
		bodyBName: string,
		point: Vec3,
		normal: Vec3,
		impactSpeed: number,
		restitution: number,
		otherNode?: SceneNodeDescriptor
	): void {
		const now = Date.now();
		const pairKey = bodyA.id < bodyBId ? `${bodyA.id}:${bodyBId}` : `${bodyBId}:${bodyA.id}`;
		const prevTime = this.lastEventTimeByPair[pairKey] ?? 0;
		if (now - prevTime < 180) return;
		this.lastEventTimeByPair[pairKey] = now;

		const evt: CollisionEvent = {
			id: `col-${now}-${++this.nextCollisionSeq}`,
			bodyAId: bodyA.id,
			bodyAName: bodyA.name,
			bodyBId,
			bodyBName,
			point,
			normal,
			impactSpeed: Number(impactSpeed.toFixed(2)),
			restitution: Number(restitution.toFixed(2)),
			timestamp: now
		};

		this.collisionCount += 1;
		this.recentCollisions = [evt, ...this.recentCollisions].slice(0, 8);

		bodyA.props.physics?.oncollide?.(evt);
		otherNode?.props.physics?.oncollide?.(evt);
	}

	applyImpulseAll(nodes: Iterable<SceneNodeDescriptor>, strength = 5.4): void {
		if (this.customBackend?.applyImpulseAll) {
			this.customBackend.applyImpulseAll(nodes, strength);
			return;
		}
		let idx = 0;
		for (const node of nodes) {
			const isPhysics = node.type === 'rigidbody' || Boolean(node.props.physics?.enabled);
			if (!isPhysics || node.props.visible === false) continue;

			if (!node.props.physics) node.props.physics = { enabled: true };
			const phys = node.props.physics;
			if ((phys.bodyType ?? 'dynamic') !== 'dynamic') continue;

			const angle = idx * 1.7 + performance.now() * 0.002;
			const vx = Math.cos(angle) * (strength * 0.48);
			const vy = strength * (0.85 + (idx % 3) * 0.18);
			const vz = Math.sin(angle) * (strength * 0.48);
			phys.velocity = [vx, vy, vz];
			phys.angularVelocity = [
				(Math.random() - 0.5) * 4.5,
				(Math.random() - 0.5) * 4.5,
				(Math.random() - 0.5) * 4.5
			];
			idx += 1;
		}
	}

	step(nodes: Iterable<SceneNodeDescriptor>, dt: number, elapsed: number): void {
		const allNodes = Array.from(nodes);
		if (this.customBackend && this.enabled) {
			this.customBackend.step(allNodes, this.joints, dt, elapsed);
			return;
		}

		const bodies: BodyRuntime[] = [];
		const byIdOrName: Record<string, BodyRuntime> = {};

		for (const node of allNodes) {
			const isRigidBody = node.type === 'rigidbody' || Boolean(node.props.physics?.enabled);
			if (!isRigidBody || node.props.visible === false) continue;

			if (!node.props.physics) node.props.physics = { enabled: true };
			const phys = node.props.physics;
			const bodyType = phys.bodyType ?? 'dynamic';
			const [, ,] = resolveScaleVec(node);
			const approxVol = (typeof phys.radius === 'number' ? phys.radius ** 3 : 0.8) * 2.4;
			const mass = Math.max(0.25, phys.mass ?? approxVol);
			const invMass = bodyType === 'dynamic' ? 1 / mass : 0;
			const metrics = resolveBodyMetrics(node, phys, invMass, mass);

			if (!node.props.position) node.props.position = [0, 0, 0];
			if (!node.props.rotation) node.props.rotation = [0, 0, 0];
			if (!phys.velocity) phys.velocity = [0, 0, 0];
			if (!phys.angularVelocity) phys.angularVelocity = [0.25, 0.45, 0.15];

			const body: BodyRuntime = {
				node,
				phys,
				collider: metrics.collider,
				radius: metrics.radius,
				halfExtents: metrics.halfExtents,
				mass,
				invMass,
				invInertia: metrics.invInertia
			};
			bodies.push(body);
			byIdOrName[node.id] = body;
			byIdOrName[node.name] = body;
		}

		this.rigidBodiesCount = bodies.length;
		if (!this.enabled || bodies.length === 0) {
			this.submergedCount = 0;
			return;
		}

		const subSteps = 2;
		const subDt = Math.min(0.03, dt) / subSteps;
		let submergedTotal = 0;

		for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
			submergedTotal = 0;

			// 1. Force integration: Gravity, Elastic Tether Springs, Archimedes Buoyancy
			for (const b of bodies) {
				const { node, phys, halfExtents, mass, invMass } = b;
				const pos = node.props.position!;
				const rot = node.props.rotation!;
				const vel = phys.velocity!;
				const angVel = phys.angularVelocity!;

				if (invMass === 0) {
					phys.submergedFraction = 0;
					continue;
				}

				const bodyRestitution = clamp(phys.restitution ?? this.restitution, 0, 1);
				const friction = clamp(phys.friction ?? 0.35, 0, 1);
				const linearDamping = clamp(phys.linearDamping ?? 0.18, 0, 4);
				const angularDamping = clamp(phys.angularDamping ?? 0.15, 0, 4);

				let ax = this.gravity[0];
				let ay = this.gravity[1];
				let az = this.gravity[2];

				// 3D Hookean Elastic Tether Spring
				if ((phys.tetherStiffness ?? 0) > 0 && phys.tetherTarget) {
					const k = phys.tetherStiffness!;
					const c = phys.tetherDamping ?? 1.8;
					const dx = pos[0] - phys.tetherTarget[0];
					const dy = pos[1] - phys.tetherTarget[1];
					const dz = pos[2] - phys.tetherTarget[2];
					ax += (-k * dx - c * vel[0]) / mass;
					ay += (-k * dy - c * vel[1]) / mass;
					az += (-k * dz - c * vel[2]) / mass;
				}

				// Archimedes Fluid Buoyancy & Hydrodynamic Drag
				let submerged = 0;
				if (this.fluidEnabled) {
					const waterY = this.sampleWaveHeight(pos[0], pos[2], elapsed);
					const depth = waterY - (pos[1] - halfExtents[1]);
					if (depth > 0) {
						submerged = clamp(depth / (halfExtents[1] * 2), 0, 1);
						submergedTotal += 1;

						const buoyancyMult = phys.buoyancy ?? 1.25;
						const upwardAccel =
							Math.abs(this.gravity[1]) * this.fluidDensity * buoyancyMult * submerged;
						ay += upwardAccel;

						const waveGradX = Math.cos(pos[0] * 1.5 + elapsed * 2.2) * this.fluidWaveAmplitude;
						const waveGradZ = Math.sin(pos[2] * 1.5 + elapsed * 1.7) * this.fluidWaveAmplitude;
						ax += waveGradX * 2.4 * submerged;
						az += waveGradZ * 2.4 * submerged;

						const waterDamp = Math.exp(-this.fluidDrag * submerged * subDt);
						vel[0] *= waterDamp;
						vel[1] *= waterDamp;
						vel[2] *= waterDamp;
						angVel[0] *= waterDamp;
						angVel[1] *= waterDamp;
						angVel[2] *= waterDamp;
					}
				}
				phys.submergedFraction = Number(submerged.toFixed(2));

				const airDamp = Math.exp(-linearDamping * subDt);
				const angDamp = Math.exp(-angularDamping * subDt);
				vel[0] = (vel[0] + ax * subDt) * airDamp;
				vel[1] = (vel[1] + ay * subDt) * airDamp;
				vel[2] = (vel[2] + az * subDt) * airDamp;

				angVel[0] *= angDamp;
				angVel[1] *= angDamp;
				angVel[2] *= angDamp;

				pos[0] += vel[0] * subDt;
				pos[1] += vel[1] * subDt;
				pos[2] += vel[2] * subDt;

				rot[0] += angVel[0] * subDt;
				rot[1] += angVel[1] * subDt;
				rot[2] += angVel[2] * subDt;

				// Floor collision with elastic restitution & rolling spin coupling
				const minY = this.floorY + halfExtents[1];
				if (pos[1] < minY) {
					const impactSpeed = Math.abs(vel[1]);
					pos[1] = minY;
					if (vel[1] < 0) {
						vel[1] = -vel[1] * bodyRestitution;
						vel[0] *= 1 - friction * 0.35;
						vel[2] *= 1 - friction * 0.35;
						angVel[2] -= vel[0] * friction * 0.45;
						angVel[0] += vel[2] * friction * 0.45;
						if (stepIdx === 0 && impactSpeed > 0.85) {
							this.recordCollision(
								node,
								'floor-plane',
								'Stage Floor',
								[pos[0], this.floorY, pos[2]],
								[0, 1, 0],
								impactSpeed,
								bodyRestitution
							);
						}
					}
				}

				const bound = this.arenaBound;
				if (pos[0] - halfExtents[0] < -bound) {
					pos[0] = -bound + halfExtents[0];
					if (vel[0] < 0) vel[0] = -vel[0] * bodyRestitution;
				} else if (pos[0] + halfExtents[0] > bound) {
					pos[0] = bound - halfExtents[0];
					if (vel[0] > 0) vel[0] = -vel[0] * bodyRestitution;
				}

				if (pos[2] - halfExtents[2] < -bound) {
					pos[2] = -bound + halfExtents[2];
					if (vel[2] < 0) vel[2] = -vel[2] * bodyRestitution;
				} else if (pos[2] + halfExtents[2] > bound) {
					pos[2] = bound - halfExtents[2];
					if (vel[2] > 0) vel[2] = -vel[2] * bodyRestitution;
				}
			}

			// 2. Multi-body Joint Constraints (distance, ball-socket, hinge)
			for (const j of this.joints) {
				const A = byIdOrName[j.bodyA];
				const B = byIdOrName[j.bodyB];
				if (!A || !B) continue;
				const totalInvMass = A.invMass + B.invMass;
				if (totalInvMass === 0) continue;

				const pA = A.node.props.position!;
				const pB = B.node.props.position!;
				const aA = j.anchorA ?? [0, 0, 0];
				const aB = j.anchorB ?? [0, 0, 0];

				const wxA: Vec3 = [pA[0] + aA[0], pA[1] + aA[1], pA[2] + aA[2]];
				const wxB: Vec3 = [pB[0] + aB[0], pB[1] + aB[1], pB[2] + aB[2]];
				const dx = wxB[0] - wxA[0];
				const dy = wxB[1] - wxA[1];
				const dz = wxB[2] - wxA[2];
				const dist = Math.hypot(dx, dy, dz) || 0.0001;
				const nx = dx / dist;
				const ny = dy / dist;
				const nz = dz / dist;

				const restLen = j.type === 'distance' ? (j.restLength ?? 1.6) : 0;
				const error = dist - restLen;
				const k = j.stiffness ?? (j.type === 'distance' ? 28 : 55);
				const c = j.damping ?? 2.4;

				const vA = A.phys.velocity!;
				const vB = B.phys.velocity!;
				const relVelAlong = (vB[0] - vA[0]) * nx + (vB[1] - vA[1]) * ny + (vB[2] - vA[2]) * nz;
				const springImpulse = (k * error + c * relVelAlong) * subDt;

				if (A.invMass > 0) {
					vA[0] += nx * springImpulse * A.invMass;
					vA[1] += ny * springImpulse * A.invMass;
					vA[2] += nz * springImpulse * A.invMass;
				}
				if (B.invMass > 0) {
					vB[0] -= nx * springImpulse * B.invMass;
					vB[1] -= ny * springImpulse * B.invMass;
					vB[2] -= nz * springImpulse * B.invMass;
				}

				if (j.type === 'ball-socket' || j.type === 'hinge') {
					const proj = error * 0.35;
					pA[0] += (nx * proj * A.invMass) / totalInvMass;
					pA[1] += (ny * proj * A.invMass) / totalInvMass;
					pA[2] += (nz * proj * A.invMass) / totalInvMass;
					pB[0] -= (nx * proj * B.invMass) / totalInvMass;
					pB[1] -= (ny * proj * B.invMass) / totalInvMass;
					pB[2] -= (nz * proj * B.invMass) / totalInvMass;
				}

				if (j.type === 'hinge') {
					const axis = j.axis ?? [0, 1, 0];
					const len = Math.hypot(axis[0], axis[1], axis[2]) || 1;
					const axN: Vec3 = [axis[0] / len, axis[1] / len, axis[2] / len];
					const wA = A.phys.angularVelocity!;
					const wB = B.phys.angularVelocity!;
					const dotA = dot(wA, axN);
					const dotB = dot(wB, axN);
					// Damp off-axis relative rotation
					for (let kAxis = 0; kAxis < 3; kAxis++) {
						if (A.invMass > 0) wA[kAxis] = wA[kAxis] * 0.92 + axN[kAxis] * dotA * 0.08;
						if (B.invMass > 0) wB[kAxis] = wB[kAxis] * 0.92 + axN[kAxis] * dotB * 0.08;
					}
				}
			}

			// 3. Shape-Specific Narrowphase Collisions with Rotational Inertia & Friction Impulse
			for (let i = 0; i < bodies.length; i++) {
				for (let j = i + 1; j < bodies.length; j++) {
					const A = bodies[i];
					const B = bodies[j];
					const totalInvMass = A.invMass + B.invMass;
					if (totalInvMass === 0) continue;

					const contact = detectNarrowphaseContact(A, B);
					if (!contact) continue;

					const [nx, ny, nz] = contact.normal;
					const pA = A.node.props.position!;
					const pB = B.node.props.position!;

					// Positional correction (Baumgarte separation)
					const corrA = (contact.penetration * A.invMass) / totalInvMass;
					const corrB = (contact.penetration * B.invMass) / totalInvMass;
					pA[0] -= nx * corrA;
					pA[1] -= ny * corrA;
					pA[2] -= nz * corrA;
					pB[0] += nx * corrB;
					pB[1] += ny * corrB;
					pB[2] += nz * corrB;

					const vA = A.phys.velocity!;
					const vB = B.phys.velocity!;
					const wA = A.phys.angularVelocity!;
					const wB = B.phys.angularVelocity!;

					const rA: Vec3 = [
						contact.contactPoint[0] - pA[0],
						contact.contactPoint[1] - pA[1],
						contact.contactPoint[2] - pA[2]
					];
					const rB: Vec3 = [
						contact.contactPoint[0] - pB[0],
						contact.contactPoint[1] - pB[1],
						contact.contactPoint[2] - pB[2]
					];

					const wACrossR = cross(wA, rA);
					const wBCrossR = cross(wB, rB);
					const rvx = vB[0] + wBCrossR[0] - (vA[0] + wACrossR[0]);
					const rvy = vB[1] + wBCrossR[1] - (vA[1] + wACrossR[1]);
					const rvz = vB[2] + wBCrossR[2] - (vA[2] + wACrossR[2]);

					const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;
					if (velAlongNormal > 0) continue;

					const rACrossN = cross(rA, contact.normal);
					const rBCrossN = cross(rB, contact.normal);
					const angA = cross(
						[
							rACrossN[0] * A.invInertia[0],
							rACrossN[1] * A.invInertia[1],
							rACrossN[2] * A.invInertia[2]
						],
						rA
					);
					const angB = cross(
						[
							rBCrossN[0] * B.invInertia[0],
							rBCrossN[1] * B.invInertia[1],
							rBCrossN[2] * B.invInertia[2]
						],
						rB
					);

					const denom =
						totalInvMass + dot(angA, contact.normal) + dot(angB, contact.normal) || totalInvMass;

					const eA = A.phys.restitution ?? this.restitution;
					const eB = B.phys.restitution ?? this.restitution;
					const e = clamp(Math.max(eA, eB), 0, 1);

					const jImpulse = (-(1 + e) * velAlongNormal) / denom;
					const ix = jImpulse * nx;
					const iy = jImpulse * ny;
					const iz = jImpulse * nz;

					if (A.invMass > 0) {
						vA[0] -= ix * A.invMass;
						vA[1] -= iy * A.invMass;
						vA[2] -= iz * A.invMass;
						const torqueA = cross(rA, [ix, iy, iz]);
						wA[0] -= torqueA[0] * A.invInertia[0];
						wA[1] -= torqueA[1] * A.invInertia[1];
						wA[2] -= torqueA[2] * A.invInertia[2];
					}
					if (B.invMass > 0) {
						vB[0] += ix * B.invMass;
						vB[1] += iy * B.invMass;
						vB[2] += iz * B.invMass;
						const torqueB = cross(rB, [ix, iy, iz]);
						wB[0] += torqueB[0] * B.invInertia[0];
						wB[1] += torqueB[1] * B.invInertia[1];
						wB[2] += torqueB[2] * B.invInertia[2];
					}

					// Tangential Coulomb friction impulse -> realistic spin & surface drag
					const tx = rvx - velAlongNormal * nx;
					const ty = rvy - velAlongNormal * ny;
					const tz = rvz - velAlongNormal * nz;
					const tLen = Math.hypot(tx, ty, tz);
					if (tLen > 1e-4) {
						const tVec: Vec3 = [tx / tLen, ty / tLen, tz / tLen];
						const mu = ((A.phys.friction ?? 0.35) + (B.phys.friction ?? 0.35)) * 0.5;
						const jtRaw = -(rvx * tVec[0] + rvy * tVec[1] + rvz * tVec[2]) / denom;
						const maxJt = Math.abs(jImpulse) * mu;
						const jt = clamp(jtRaw, -maxJt, maxJt);
						const fx = jt * tVec[0];
						const fy = jt * tVec[1];
						const fz = jt * tVec[2];

						if (A.invMass > 0) {
							vA[0] -= fx * A.invMass;
							vA[1] -= fy * A.invMass;
							vA[2] -= fz * A.invMass;
							const tqA = cross(rA, [fx, fy, fz]);
							wA[0] -= tqA[0] * A.invInertia[0];
							wA[1] -= tqA[1] * A.invInertia[1];
							wA[2] -= tqA[2] * A.invInertia[2];
						}
						if (B.invMass > 0) {
							vB[0] += fx * B.invMass;
							vB[1] += fy * B.invMass;
							vB[2] += fz * B.invMass;
							const tqB = cross(rB, [fx, fy, fz]);
							wB[0] += tqB[0] * B.invInertia[0];
							wB[1] += tqB[1] * B.invInertia[1];
							wB[2] += tqB[2] * B.invInertia[2];
						}
					}

					const impactSpeed = Math.abs(velAlongNormal);
					if (stepIdx === 0 && impactSpeed > 0.75) {
						this.recordCollision(
							A.node,
							B.node.id,
							B.node.name,
							[
								Number(contact.contactPoint[0].toFixed(2)),
								Number(contact.contactPoint[1].toFixed(2)),
								Number(contact.contactPoint[2].toFixed(2))
							],
							[Number(nx.toFixed(2)), Number(ny.toFixed(2)), Number(nz.toFixed(2))],
							impactSpeed,
							e,
							B.node
						);
					}
				}
			}
		}

		this.submergedCount = submergedTotal;
	}
}
