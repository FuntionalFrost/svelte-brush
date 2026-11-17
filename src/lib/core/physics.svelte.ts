import type {
	CollisionEvent,
	PhysicsBodyProps,
	PhysicsWorldConfig,
	SceneNodeDescriptor,
	Vec3
} from './types.js';

function resolveScaleRadius(node: SceneNodeDescriptor, physics: PhysicsBodyProps): number {
	if (typeof physics.radius === 'number') return Math.max(0.15, physics.radius);
	const s = node.props.scale;
	const avgScale =
		typeof s === 'number'
			? Math.abs(s)
			: Array.isArray(s)
				? (Math.abs(s[0]) + Math.abs(s[1]) + Math.abs(s[2])) / 3
				: 1;
	const shapeBase = node.props.geometry === 'box' ? 0.82 : 0.78;
	return Math.max(0.2, avgScale * shapeBase);
}

function clamp(v: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, v));
}

/**
 * Runes-driven 3D RigidBody, Elasticity, Fluid Buoyancy, and Collision solver.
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
	recentCollisions = $state<CollisionEvent[]>([]);

	private lastEventTimeByPair: Record<string, number> = {};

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
			id: `col-${now}-${Math.random().toString(36).slice(2, 6)}`,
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
		const bodies: Array<{
			node: SceneNodeDescriptor;
			phys: PhysicsBodyProps;
			radius: number;
			mass: number;
			invMass: number;
		}> = [];

		for (const node of nodes) {
			const isRigidBody = node.type === 'rigidbody' || Boolean(node.props.physics?.enabled);
			if (!isRigidBody || node.props.visible === false) continue;

			if (!node.props.physics) node.props.physics = { enabled: true };
			const phys = node.props.physics;
			const bodyType = phys.bodyType ?? 'dynamic';
			const radius = resolveScaleRadius(node, phys);
			const mass = Math.max(0.25, phys.mass ?? radius * radius * radius * 2.4);
			const invMass = bodyType === 'dynamic' ? 1 / mass : 0;

			if (!node.props.position) node.props.position = [0, 0, 0];
			if (!node.props.rotation) node.props.rotation = [0, 0, 0];
			if (!phys.velocity) phys.velocity = [0, 0, 0];
			if (!phys.angularVelocity) phys.angularVelocity = [0.25, 0.45, 0.15];

			bodies.push({ node, phys, radius, mass, invMass });
		}

		this.rigidBodiesCount = bodies.length;
		if (!this.enabled || bodies.length === 0) {
			this.submergedCount = 0;
			return;
		}

		// Use 2 sub-steps for crisp collision & spring stability
		const subSteps = 2;
		const subDt = Math.min(0.03, dt) / subSteps;
		let submergedTotal = 0;

		for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
			submergedTotal = 0;

			// 1. Force integration: Gravity, Elastic Tether Springs, Archimedes Buoyancy
			for (const b of bodies) {
				const { node, phys, radius, mass, invMass } = b;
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
					const depth = waterY - (pos[1] - radius);
					if (depth > 0) {
						submerged = clamp(depth / (radius * 2), 0, 1);
						submergedTotal += 1;

						const buoyancyMult = phys.buoyancy ?? 1.25;
						const upwardAccel =
							Math.abs(this.gravity[1]) * this.fluidDensity * buoyancyMult * submerged;
						ay += upwardAccel;

						// Gentle horizontal wave drift from wave slope
						const waveGradX = Math.cos(pos[0] * 1.5 + elapsed * 2.2) * this.fluidWaveAmplitude;
						const waveGradZ = Math.sin(pos[2] * 1.5 + elapsed * 1.7) * this.fluidWaveAmplitude;
						ax += waveGradX * 2.4 * submerged;
						az += waveGradZ * 2.4 * submerged;

						// Quadratic/linear water drag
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

				// Air damping & semi-implicit Euler integration
				const airDamp = Math.exp(-linearDamping * subDt);
				vel[0] = (vel[0] + ax * subDt) * airDamp;
				vel[1] = (vel[1] + ay * subDt) * airDamp;
				vel[2] = (vel[2] + az * subDt) * airDamp;

				pos[0] += vel[0] * subDt;
				pos[1] += vel[1] * subDt;
				pos[2] += vel[2] * subDt;

				rot[0] += angVel[0] * subDt;
				rot[1] += angVel[1] * subDt;
				rot[2] += angVel[2] * subDt;

				// Floor collision with elastic restitution
				const minY = this.floorY + radius;
				if (pos[1] < minY) {
					const impactSpeed = Math.abs(vel[1]);
					pos[1] = minY;
					if (vel[1] < 0) {
						vel[1] = -vel[1] * bodyRestitution;
						vel[0] *= 1 - friction * 0.35;
						vel[2] *= 1 - friction * 0.35;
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

				// Soft arena wall bounds (keeps dynamic rigid bodies visible on stage)
				const bound = this.arenaBound;
				if (pos[0] < -bound) {
					pos[0] = -bound;
					if (vel[0] < 0) vel[0] = -vel[0] * bodyRestitution;
				} else if (pos[0] > bound) {
					pos[0] = bound;
					if (vel[0] > 0) vel[0] = -vel[0] * bodyRestitution;
				}

				if (pos[2] < -bound) {
					pos[2] = -bound;
					if (vel[2] < 0) vel[2] = -vel[2] * bodyRestitution;
				} else if (pos[2] > bound) {
					pos[2] = bound;
					if (vel[2] > 0) vel[2] = -vel[2] * bodyRestitution;
				}
			}

			// 2. Narrowphase Body-to-Body Collisions with Impulse Restitution
			for (let i = 0; i < bodies.length; i++) {
				for (let j = i + 1; j < bodies.length; j++) {
					const A = bodies[i];
					const B = bodies[j];
					const totalInvMass = A.invMass + B.invMass;
					if (totalInvMass === 0) continue;

					const pA = A.node.props.position!;
					const pB = B.node.props.position!;
					const dx = pB[0] - pA[0];
					const dy = pB[1] - pA[1];
					const dz = pB[2] - pA[2];
					const distSq = dx * dx + dy * dy + dz * dz;
					const minDist = A.radius + B.radius;

					if (distSq >= minDist * minDist) continue;

					const dist = Math.sqrt(distSq) || 0.0001;
					const nx = dx / dist;
					const ny = dy / dist;
					const nz = dz / dist;
					const penetration = minDist - dist;

					// Positional correction (Baumgarte separation)
					const corrA = (penetration * A.invMass) / totalInvMass;
					const corrB = (penetration * B.invMass) / totalInvMass;
					pA[0] -= nx * corrA;
					pA[1] -= ny * corrA;
					pA[2] -= nz * corrA;
					pB[0] += nx * corrB;
					pB[1] += ny * corrB;
					pB[2] += nz * corrB;

					const vA = A.phys.velocity!;
					const vB = B.phys.velocity!;
					const rvx = vB[0] - vA[0];
					const rvy = vB[1] - vA[1];
					const rvz = vB[2] - vA[2];
					const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;

					if (velAlongNormal > 0) continue;

					const eA = A.phys.restitution ?? this.restitution;
					const eB = B.phys.restitution ?? this.restitution;
					const e = clamp(Math.max(eA, eB), 0, 1);

					const jImpulse = (-(1 + e) * velAlongNormal) / totalInvMass;
					const ix = jImpulse * nx;
					const iy = jImpulse * ny;
					const iz = jImpulse * nz;

					if (A.invMass > 0) {
						vA[0] -= ix * A.invMass;
						vA[1] -= iy * A.invMass;
						vA[2] -= iz * A.invMass;
						A.phys.angularVelocity![0] += (ny - nz) * 0.5;
						A.phys.angularVelocity![2] += (nx - ny) * 0.5;
					}
					if (B.invMass > 0) {
						vB[0] += ix * B.invMass;
						vB[1] += iy * B.invMass;
						vB[2] += iz * B.invMass;
						B.phys.angularVelocity![0] -= (ny - nz) * 0.5;
						B.phys.angularVelocity![2] -= (nx - ny) * 0.5;
					}

					const impactSpeed = Math.abs(velAlongNormal);
					if (stepIdx === 0 && impactSpeed > 0.75) {
						const contactPt: Vec3 = [
							Number((pA[0] + nx * A.radius).toFixed(2)),
							Number((pA[1] + ny * A.radius).toFixed(2)),
							Number((pA[2] + nz * A.radius).toFixed(2))
						];
						this.recordCollision(
							A.node,
							B.node.id,
							B.node.name,
							contactPt,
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
