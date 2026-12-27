import type {
	ComputeMode,
	CustomGeometryData,
	EngineId,
	GeometryKind,
	InstanceTransform,
	PhysicsJointConfig,
	RaycastHit,
	RenderPassStats,
	ResolvedBackend,
	SceneNodeDescriptor,
	Vec3
} from './types.js';
import { getComputePositions } from './compute-gpu.js';

interface GeometryData {
	vertices: Vec3[];
	faces: number[][];
}

interface ProjectedFace {
	points: [number, number][];
	depth: number;
	fill: string;
	stroke: string;
	alpha: number;
	wireframe: boolean;
}

export interface OrbitState {
	yaw: number;
	pitch: number;
	distance: number;
	target?: Vec3;
}

function getOrbitCameraBasis(orbit: OrbitState): {
	rightX: number;
	rightZ: number;
	upX: number;
	upY: number;
	upZ: number;
} {
	const cosY = Math.cos(orbit.yaw);
	const sinY = Math.sin(orbit.yaw);
	const cosP = Math.cos(orbit.pitch);
	const sinP = Math.sin(orbit.pitch);
	return {
		rightX: cosY,
		rightZ: -sinY,
		upX: -sinY * sinP,
		upY: cosP,
		upZ: -cosY * sinP
	};
}

/**
 * Applies screen-space pan deltas (pixels) to an OrbitState target along the camera's local right/up axes.
 */
export function panOrbitTarget(
	orbit: OrbitState,
	dx: number,
	dy: number,
	sensitivity = 0.0022,
	panLimit = 4.5
): Vec3 {
	const { rightX, rightZ, upX, upY, upZ } = getOrbitCameraBasis(orbit);
	const scale = orbit.distance * sensitivity;
	const prev = orbit.target ?? [0, 0, 0];
	const clamp = (v: number) => Math.max(-panLimit, Math.min(panLimit, v));
	return [
		clamp(prev[0] - rightX * dx * scale + upX * dy * scale),
		clamp(prev[1] + upY * dy * scale),
		clamp(prev[2] - rightZ * dx * scale + upZ * dy * scale)
	];
}

/**
 * Projects a cumulative screen-space pointer drag delta onto the camera-facing plane at `distance`.
 */
export function dragOrbitPoint(
	origin: Vec3,
	orbit: OrbitState,
	dx: number,
	dy: number,
	distance = orbit.distance,
	sensitivity = 0.0022
): Vec3 {
	const { rightX, rightZ, upX, upY, upZ } = getOrbitCameraBasis(orbit);
	const scale = Math.max(0.5, distance) * sensitivity;
	return [
		Number((origin[0] + rightX * dx * scale - upX * dy * scale).toFixed(3)),
		Number((origin[1] - upY * dy * scale).toFixed(3)),
		Number((origin[2] + rightZ * dx * scale - upZ * dy * scale).toFixed(3))
	];
}

export interface FluidOverlayState {
	enabled: boolean;
	fluidLevel: number;
	fluidWaveAmplitude: number;
}

export interface CanvasRenderContextState {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D | null;
	width: number;
	height: number;
	dpr: number;
	orbit: OrbitState;
	hoveredNodeId: string | null;
	selectedNodeId: string | null;
	backend: ResolvedBackend;
	engineId: EngineId;
	fluidOverlay?: FluidOverlayState;
	joints?: PhysicsJointConfig[];
}

const GEOMETRY_CACHE = new Map<GeometryKind, GeometryData>();

function normalizeVec3(v: Vec3): Vec3 {
	const len = Math.hypot(v[0], v[1], v[2]) || 1;
	return [v[0] / len, v[1] / len, v[2] / len];
}

function subVec3(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function crossVec3(a: Vec3, b: Vec3): Vec3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dotVec3(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function parseHexColor(hex: string): [number, number, number] {
	const clean = hex.replace('#', '');
	if (clean.length === 3) {
		const r = parseInt(clean[0] + clean[0], 16);
		const g = parseInt(clean[1] + clean[1], 16);
		const b = parseInt(clean[2] + clean[2], 16);
		return [Number.isNaN(r) ? 255 : r, Number.isNaN(g) ? 62 : g, Number.isNaN(b) ? 0 : b];
	}
	const r = parseInt(clean.slice(0, 2), 16);
	const g = parseInt(clean.slice(2, 4), 16);
	const b = parseInt(clean.slice(4, 6), 16);
	return [Number.isNaN(r) ? 255 : r, Number.isNaN(g) ? 100 : g, Number.isNaN(b) ? 40 : b];
}

function shadeColor(
	hex: string,
	intensity: number,
	specular: number,
	emissiveHex?: string
): string {
	const [r, g, b] = parseHexColor(hex);
	const [er, eg, eb] = emissiveHex ? parseHexColor(emissiveHex) : [0, 0, 0];
	const sr = Math.min(255, Math.round(r * intensity + specular * 210 + er * 0.35));
	const sg = Math.min(255, Math.round(g * intensity + specular * 210 + eg * 0.35));
	const sb = Math.min(255, Math.round(b * intensity + specular * 225 + eb * 0.35));
	return `rgb(${sr}, ${sg}, ${sb})`;
}

function buildCustomGeometry(custom: CustomGeometryData): GeometryData {
	const pos = custom.positions;
	const vertices: Vec3[] = [];
	for (let i = 0; i + 2 < pos.length; i += 3) {
		vertices.push([pos[i], pos[i + 1], pos[i + 2]]);
	}
	const faces: number[][] = [];
	if (custom.indices && custom.indices.length >= 3) {
		for (let i = 0; i + 2 < custom.indices.length; i += 3) {
			faces.push([custom.indices[i], custom.indices[i + 1], custom.indices[i + 2]]);
		}
	} else {
		for (let i = 0; i + 2 < vertices.length; i += 3) {
			faces.push([i, i + 1, i + 2]);
		}
	}
	return { vertices, faces };
}

function getGeometry(kind: GeometryKind): GeometryData {
	const cached = GEOMETRY_CACHE.get(kind);
	if (cached) return cached;

	let data: GeometryData;
	if (kind === 'box') {
		const s = 0.72;
		data = {
			vertices: [
				[-s, -s, -s],
				[s, -s, -s],
				[s, s, -s],
				[-s, s, -s],
				[-s, -s, s],
				[s, -s, s],
				[s, s, s],
				[-s, s, s]
			],
			faces: [
				[0, 3, 2, 1],
				[4, 5, 6, 7],
				[0, 1, 5, 4],
				[2, 3, 7, 6],
				[1, 2, 6, 5],
				[3, 0, 4, 7]
			]
		};
	} else if (kind === 'plane') {
		const s = 1.6;
		data = {
			vertices: [
				[-s, 0, -s],
				[s, 0, -s],
				[s, 0, s],
				[-s, 0, s]
			],
			faces: [
				[0, 1, 2, 3],
				[3, 2, 1, 0]
			]
		};
	} else if (kind === 'icosahedron') {
		const t = (1 + Math.sqrt(5)) / 2;
		const raw: Vec3[] = [
			[-1, t, 0],
			[1, t, 0],
			[-1, -t, 0],
			[1, -t, 0],
			[0, -1, t],
			[0, 1, t],
			[0, -1, -t],
			[0, 1, -t],
			[t, 0, -1],
			[t, 0, 1],
			[-t, 0, -1],
			[-t, 0, 1]
		];
		const vertices = raw.map((v) => {
			const n = normalizeVec3(v);
			return [n[0] * 0.92, n[1] * 0.92, n[2] * 0.92] as Vec3;
		});
		const faces = [
			[0, 11, 5],
			[0, 5, 1],
			[0, 1, 7],
			[0, 7, 10],
			[0, 10, 11],
			[1, 5, 9],
			[5, 11, 4],
			[11, 10, 2],
			[10, 7, 6],
			[7, 1, 8],
			[3, 9, 4],
			[3, 4, 2],
			[3, 2, 6],
			[3, 6, 8],
			[3, 8, 9],
			[4, 9, 5],
			[2, 4, 11],
			[6, 2, 10],
			[8, 6, 7],
			[9, 8, 1]
		];
		data = { vertices, faces };
	} else if (kind === 'sphere') {
		const latSteps = 10;
		const lonSteps = 16;
		const r = 0.84;
		const vertices: Vec3[] = [];
		const faces: number[][] = [];

		for (let lat = 0; lat <= latSteps; lat++) {
			const theta = (lat * Math.PI) / latSteps;
			const sinT = Math.sin(theta);
			const cosT = Math.cos(theta);
			for (let lon = 0; lon <= lonSteps; lon++) {
				const phi = (lon * 2 * Math.PI) / lonSteps;
				vertices.push([r * sinT * Math.cos(phi), r * cosT, r * sinT * Math.sin(phi)]);
			}
		}

		for (let lat = 0; lat < latSteps; lat++) {
			for (let lon = 0; lon < lonSteps; lon++) {
				const a = lat * (lonSteps + 1) + lon;
				const b = a + lonSteps + 1;
				faces.push([a, b, b + 1, a + 1]);
			}
		}
		data = { vertices, faces };
	} else if (kind === 'cylinder') {
		const segs = 16;
		const r = 0.58;
		const h = 0.78;
		const vertices: Vec3[] = [];
		const faces: number[][] = [];
		for (let i = 0; i < segs; i++) {
			const a = (i / segs) * Math.PI * 2;
			vertices.push([Math.cos(a) * r, h, Math.sin(a) * r]);
			vertices.push([Math.cos(a) * r, -h, Math.sin(a) * r]);
		}
		const topCenter = vertices.length;
		vertices.push([0, h, 0]);
		const botCenter = vertices.length;
		vertices.push([0, -h, 0]);

		for (let i = 0; i < segs; i++) {
			const next = (i + 1) % segs;
			const t0 = i * 2;
			const b0 = i * 2 + 1;
			const t1 = next * 2;
			const b1 = next * 2 + 1;
			faces.push([t0, t1, b1, b0]);
			faces.push([topCenter, t1, t0]);
			faces.push([botCenter, b0, b1]);
		}
		data = { vertices, faces };
	} else {
		// Torus
		const R = 0.72;
		const r = 0.25;
		const major = 18;
		const minor = 10;
		const vertices: Vec3[] = [];
		const faces: number[][] = [];

		for (let i = 0; i <= major; i++) {
			const u = (i / major) * Math.PI * 2;
			const cosU = Math.cos(u);
			const sinU = Math.sin(u);
			for (let j = 0; j <= minor; j++) {
				const v = (j / minor) * Math.PI * 2;
				const cosV = Math.cos(v);
				const sinV = Math.sin(v);
				vertices.push([(R + r * cosV) * cosU, r * sinV, (R + r * cosV) * sinU]);
			}
		}

		for (let i = 0; i < major; i++) {
			for (let j = 0; j < minor; j++) {
				const a = i * (minor + 1) + j;
				const b = (i + 1) * (minor + 1) + j;
				faces.push([a, b, b + 1, a + 1]);
			}
		}
		data = { vertices, faces };
	}

	GEOMETRY_CACHE.set(kind, data);
	return data;
}

function rotatePoint(p: Vec3, rot: Vec3): Vec3 {
	const [rx, ry, rz] = rot;
	// X
	const cy = Math.cos(rx);
	const sy = Math.sin(rx);
	const y1 = p[1] * cy - p[2] * sy;
	const z1 = p[1] * sy + p[2] * cy;
	// Y
	const cx = Math.cos(ry);
	const sx = Math.sin(ry);
	const x2 = p[0] * cx + z1 * sx;
	const z2 = -p[0] * sx + z1 * cx;
	// Z
	const cz = Math.cos(rz);
	const sz = Math.sin(rz);
	const x3 = x2 * cz - y1 * sz;
	const y3 = x2 * sz + y1 * cz;
	return [x3, y3, z2];
}

function resolveScale(scale?: Vec3 | number): Vec3 {
	if (typeof scale === 'number') return [scale, scale, scale];
	if (Array.isArray(scale)) return scale;
	return [1, 1, 1];
}

function resolveWorldTransform(
	node: SceneNodeDescriptor,
	nodeMap: Map<string, SceneNodeDescriptor>,
	elapsed: number
): { position: Vec3; rotation: Vec3; scale: Vec3; visible: boolean } {
	const chain: SceneNodeDescriptor[] = [];
	let current: SceneNodeDescriptor | undefined = node;
	let guard = 0;
	while (current && guard++ < 16) {
		chain.unshift(current);
		current = current.parentId ? nodeMap.get(current.parentId) : undefined;
	}

	let pos: Vec3 = [0, 0, 0];
	let rot: Vec3 = [0, 0, 0];
	let scl: Vec3 = [1, 1, 1];
	let visible = true;

	for (const item of chain) {
		if (item.props.visible === false) {
			visible = false;
		}
		const itemScale = resolveScale(item.props.scale);
		const itemPos = item.props.position ?? [0, 0, 0];
		const baseRot = item.props.rotation ?? [0, 0, 0];
		const autoSpin = item.props.autoRotate ? elapsed * (item.props.rotationSpeed ?? 0.8) : 0;
		const itemRot: Vec3 = [baseRot[0] + autoSpin * 0.35, baseRot[1] + autoSpin, baseRot[2]];

		const rotatedLocal = rotatePoint(
			[itemPos[0] * scl[0], itemPos[1] * scl[1], itemPos[2] * scl[2]],
			rot
		);
		pos = [pos[0] + rotatedLocal[0], pos[1] + rotatedLocal[1], pos[2] + rotatedLocal[2]];
		rot = [rot[0] + itemRot[0], rot[1] + itemRot[1], rot[2] + itemRot[2]];
		scl = [scl[0] * itemScale[0], scl[1] * itemScale[1], scl[2] * itemScale[2]];
	}

	return { position: pos, rotation: rot, scale: scl, visible };
}

function projectToScreen(
	worldPoint: Vec3,
	orbit: OrbitState,
	width: number,
	height: number,
	fov = 48
): { x: number; y: number; depth: number; viewPos: Vec3 } | null {
	// Camera position on orbit sphere
	const cosP = Math.cos(orbit.pitch);
	const sinP = Math.sin(orbit.pitch);
	const cosY = Math.cos(orbit.yaw);
	const sinY = Math.sin(orbit.yaw);

	const tx = orbit.target?.[0] ?? 0;
	const ty = orbit.target?.[1] ?? 0;
	const tz = orbit.target?.[2] ?? 0;
	const offset: Vec3 = [
		orbit.distance * cosP * sinY,
		orbit.distance * sinP,
		orbit.distance * cosP * cosY
	];
	const camPos: Vec3 = [tx + offset[0], ty + offset[1], tz + offset[2]];

	const forward = normalizeVec3([-offset[0], -offset[1], -offset[2]]);
	const worldUp: Vec3 = [0, 1, 0];
	const right = normalizeVec3(crossVec3(forward, worldUp));
	const up = crossVec3(right, forward);

	const rel = subVec3(worldPoint, camPos);
	const vx = dotVec3(rel, right);
	const vy = dotVec3(rel, up);
	const vz = dotVec3(rel, forward);

	if (vz <= 0.25) return null;

	const focal = height / 2 / Math.tan(((fov * Math.PI) / 180) * 0.5);
	const sx = width / 2 + (vx * focal) / vz;
	const sy = height / 2 - (vy * focal) / vz;

	return { x: sx, y: sy, depth: vz, viewPos: [vx, vy, vz] };
}

/**
 * Projects a 3D world-space coordinate into 2D canvas pixel coordinates + depth.
 * Returns `null` when behind the active camera plane.
 */
export function projectWorldToScreen(
	worldPoint: Vec3,
	orbit: OrbitState,
	width: number,
	height: number,
	fov = 48
): { x: number; y: number; depth: number } | null {
	const proj = projectToScreen(worldPoint, orbit, width, height, fov);
	if (!proj) return null;
	return { x: proj.x, y: proj.y, depth: proj.depth };
}

/**
 * Resolves the world-space position of a node (accounting for parent `<Group>` transforms).
 */
export function resolveNodeWorldPosition(
	node: SceneNodeDescriptor,
	nodeMap: Map<string, SceneNodeDescriptor>,
	elapsed = 0
): Vec3 {
	return resolveWorldTransform(node, nodeMap, elapsed).position;
}

function getEnginePalette(engineId: EngineId) {
	if (engineId === 'babylon') {
		return {
			bgTop: '#0d111d',
			bgBottom: '#15192b',
			grid: 'rgba(251, 146, 60, 0.14)',
			accent: '#fb923c',
			badge: 'Babylon.js 9.0'
		};
	}
	if (engineId === 'pixi') {
		return {
			bgTop: '#0b101b',
			bgBottom: '#151226',
			grid: 'rgba(236, 72, 153, 0.14)',
			accent: '#f472b6',
			badge: 'PixiJS v8.23+ / @pixi/3d'
		};
	}
	return {
		bgTop: '#090f18',
		bgBottom: '#0f1b2b',
		grid: 'rgba(56, 189, 248, 0.14)',
		accent: '#38bdf8',
		badge: 'Three.js WebGPU'
	};
}

function computeParticlePosition(
	index: number,
	total: number,
	mode: ComputeMode,
	elapsed: number
): { pos: Vec3; speedNorm: number } {
	const t = index / Math.max(1, total);
	if (mode === 'boids') {
		const angle = t * Math.PI * 10 + elapsed * (0.65 + (index % 5) * 0.08);
		const radius = 2.1 + Math.sin(elapsed * 1.1 + index) * 0.7;
		const y = Math.sin(angle * 0.5 + elapsed) * 0.9;
		return {
			pos: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
			speedNorm: 0.5 + 0.5 * Math.sin(angle)
		};
	}
	if (mode === 'vortex') {
		const angle = t * Math.PI * 16 - elapsed * 1.4;
		const radius = 0.5 + t * 2.8;
		const y = -1.1 + ((t + elapsed * 0.18) % 1) * 2.4;
		return {
			pos: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
			speedNorm: 1 - t
		};
	}
	if (mode === 'wave') {
		const grid = Math.max(4, Math.round(Math.sqrt(total)));
		const gx = (index % grid) / grid - 0.5;
		const gz = Math.floor(index / grid) / grid - 0.5;
		const wx = gx * 5.2;
		const wz = gz * 5.2;
		const dist = Math.hypot(wx, wz);
		const y = Math.sin(dist * 2.4 - elapsed * 3.0) * 0.35 - 1.05;
		return { pos: [wx, y, wz], speedNorm: (y + 1.4) * 1.2 };
	}
	// galaxy
	const arms = 3;
	const armAngle = ((index % arms) / arms) * Math.PI * 2;
	const dist = 0.35 + Math.pow(t, 0.72) * 3.1;
	const spin = dist * 1.35 - elapsed * (0.95 - t * 0.35);
	const jitterY = Math.sin(index * 12.9898) * (0.28 * (1 - t * 0.6));
	return {
		pos: [Math.cos(armAngle + spin) * dist, jitterY, Math.sin(armAngle + spin) * dist],
		speedNorm: 1 - t * 0.7
	};
}

/**
 * Resolves per-instance transforms for `<InstancedMesh>` nodes across hardware adapters and software fallback,
 * sourcing live positions from explicit `instances`, linked hardware/analytic `<Compute>` fields, or procedural grids.
 */
export function resolveInstanceTransforms(
	node: SceneNodeDescriptor,
	allNodes: SceneNodeDescriptor[],
	elapsed: number,
	maxCount = 512
): InstanceTransform[] {
	if (node.props.instances?.length) {
		return node.props.instances.slice(0, maxCount);
	}

	const count = Math.min(maxCount, Math.max(1, node.props.instanceCount ?? 64));
	const computeSource = node.props.computeSource;
	const computeNode = computeSource
		? allNodes.find(
				(n) => n.type === 'compute' && (n.id === computeSource || n.name === computeSource)
			)
		: undefined;

	const gpuMirror = computeNode ? getComputePositions(computeNode.id) : null;
	const speed = computeNode?.props.speed ?? 1;
	const mode = computeNode?.props.computeMode ?? 'galaxy';
	const result: InstanceTransform[] = [];

	if (computeNode) {
		const gpuCount = gpuMirror ? Math.floor(gpuMirror.length / 3) : 0;
		for (let i = 0; i < count; i++) {
			let pos: Vec3;
			if (gpuMirror && gpuCount > 0) {
				const idx = (i % gpuCount) * 3;
				pos = [gpuMirror[idx], gpuMirror[idx + 1], gpuMirror[idx + 2]];
			} else {
				pos = computeParticlePosition(i, count, mode, elapsed * speed).pos;
			}
			result.push({
				position: pos,
				rotation: [elapsed * 0.4 + i * 0.05, elapsed * 0.7 + i * 0.08, 0],
				scale: 0.16
			});
		}
		return result;
	}

	const cols = Math.max(2, Math.ceil(Math.sqrt(count)));
	const rows = Math.max(1, Math.ceil(count / cols));
	const spacing = 0.72;
	for (let i = 0; i < count; i++) {
		const col = i % cols;
		const row = Math.floor(i / cols);
		const x = (col - (cols - 1) * 0.5) * spacing;
		const z = (row - (rows - 1) * 0.5) * spacing;
		const y = Math.sin(x * 1.4 + z * 1.4 + elapsed * 1.6) * 0.18;
		result.push({
			position: [x, y, z],
			rotation: [0, elapsed * 0.45 + i * 0.1, 0],
			scale: 0.24
		});
	}
	return result;
}

/**
 * Writes a column-major 4x4 affine transform matrix (compatible with both Three.js `Matrix4.fromArray`
 * and Babylon.js `Mesh.thinInstanceSetBuffer`) into `out` starting at `offset`.
 */
export function writeMatrix4ColumnMajor(
	out: Float32Array,
	offset: number,
	position: Vec3,
	rotation: Vec3 = [0, 0, 0],
	scale: Vec3 | number = 1
): void {
	const [sx, sy, sz] = resolveScale(scale);
	const [rx, ry, rz] = rotation;
	const cx = Math.cos(rx);
	const sxr = Math.sin(rx);
	const cy = Math.cos(ry);
	const syr = Math.sin(ry);
	const cz = Math.cos(rz);
	const szr = Math.sin(rz);

	// Intrinsic ZYX / Euler XYZ column-major basis
	out[offset + 0] = cy * cz * sx;
	out[offset + 1] = (sxr * syr * cz + cx * szr) * sx;
	out[offset + 2] = (-cx * syr * cz + sxr * szr) * sx;
	out[offset + 3] = 0;

	out[offset + 4] = -cy * szr * sy;
	out[offset + 5] = (-sxr * syr * szr + cx * cz) * sy;
	out[offset + 6] = (cx * syr * szr + sxr * cz) * sy;
	out[offset + 7] = 0;

	out[offset + 8] = syr * sz;
	out[offset + 9] = -sxr * cy * sz;
	out[offset + 10] = cx * cy * sz;
	out[offset + 11] = 0;

	out[offset + 12] = position[0];
	out[offset + 13] = position[1];
	out[offset + 14] = position[2];
	out[offset + 15] = 1;
}

export function renderUnifiedScene(
	state: CanvasRenderContextState,
	nodes: Iterable<SceneNodeDescriptor>,
	elapsed: number,
	options: { clear: boolean; passMode: '3d' | '2d' | 'all' }
): RenderPassStats {
	const ctx = state.ctx;
	if (!ctx) {
		return { drawCalls: 0, triangles: 0, sprites2D: 0, computeWorkgroups: 0, computeParticles: 0 };
	}

	const { width, height, dpr, orbit, engineId, backend } = state;
	const allNodes = Array.from(nodes);
	const nodeMap = new Map(allNodes.map((n) => [n.id, n]));
	const palette = getEnginePalette(engineId);

	ctx.save();
	ctx.scale(dpr, dpr);

	const envNode = allNodes.find((n) => n.type === 'environment' && n.props.visible !== false);
	const postNode = allNodes.find((n) => n.type === 'postprocess' && n.props.visible !== false);

	if (options.clear) {
		const envTop =
			envNode?.props.envPreset === 'sunset'
				? '#1f1224'
				: envNode?.props.envPreset === 'night'
					? '#040711'
					: envNode?.props.envPreset === 'studio'
						? '#101829'
						: palette.bgTop;
		const envBottom =
			envNode?.props.envPreset === 'sunset'
				? '#2a1622'
				: envNode?.props.envPreset === 'night'
					? '#070b18'
					: palette.bgBottom;
		const grad = ctx.createLinearGradient(0, 0, 0, height);
		grad.addColorStop(0, envTop);
		grad.addColorStop(1, envBottom);
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, width, height);

		// Subtle radial ambient glow
		const radial = ctx.createRadialGradient(
			width * 0.5,
			height * 0.45,
			10,
			width * 0.5,
			height * 0.45,
			Math.max(width, height) * 0.55
		);
		radial.addColorStop(
			0,
			backend === 'webgpu' ? 'rgba(255, 62, 0, 0.08)' : 'rgba(56, 189, 248, 0.07)'
		);
		radial.addColorStop(1, 'rgba(0, 0, 0, 0)');
		ctx.fillStyle = radial;
		ctx.fillRect(0, 0, width, height);

		// Perspective floor grid
		ctx.strokeStyle = palette.grid;
		ctx.lineWidth = 1;
		const gridHalf = 4;
		for (let i = -gridHalf; i <= gridHalf; i++) {
			const a = projectToScreen([i * 0.75, -1.25, -gridHalf * 0.75], orbit, width, height);
			const b = projectToScreen([i * 0.75, -1.25, gridHalf * 0.75], orbit, width, height);
			if (a && b) {
				ctx.beginPath();
				ctx.moveTo(a.x, a.y);
				ctx.lineTo(b.x, b.y);
				ctx.stroke();
			}
			const c = projectToScreen([-gridHalf * 0.75, -1.25, i * 0.75], orbit, width, height);
			const d = projectToScreen([gridHalf * 0.75, -1.25, i * 0.75], orbit, width, height);
			if (c && d) {
				ctx.beginPath();
				ctx.moveTo(c.x, c.y);
				ctx.lineTo(d.x, d.y);
				ctx.stroke();
			}
		}
	}

	let drawCalls = 0;
	let triangles = 0;
	let sprites2D = 0;
	let computeWorkgroups = 0;
	let computeParticles = 0;

	// Determine light direction from first active directional/point light
	let lightDir: Vec3 = normalizeVec3([0.6, 0.85, 0.7]);
	let lightIntensity = 1.0;
	let cameraFov = 48;

	for (const n of allNodes) {
		if (n.props.visible === false) continue;
		if (n.type === 'light') {
			if (n.props.direction) lightDir = normalizeVec3(n.props.direction);
			else if (n.props.position) lightDir = normalizeVec3(n.props.position);
			if (typeof n.props.intensity === 'number') lightIntensity = n.props.intensity;
		}
		if (n.type === 'camera' && typeof n.props.fov === 'number') {
			cameraFov = n.props.fov;
		}
	}

	if (options.passMode === '3d' || options.passMode === 'all') {
		// 1. Render WebGPU Compute Particles (if any)
		for (const n of allNodes) {
			if (n.type !== 'compute' || n.props.visible === false) continue;
			const desiredCount = n.props.particles ?? 420;
			const effectiveCount =
				backend === 'webgpu' ? desiredCount : Math.max(96, Math.floor(desiredCount * 0.4));
			const speed = n.props.speed ?? 1;
			const mode = n.props.computeMode ?? 'galaxy';
			const baseColor = n.props.color ?? (backend === 'webgpu' ? '#ff6b35' : '#38bdf8');
			const [cr, cg, cb] = parseHexColor(baseColor);

			computeWorkgroups += Math.ceil(effectiveCount / 64);
			computeParticles += effectiveCount;
			drawCalls += 1;

			for (let i = 0; i < effectiveCount; i++) {
				const p = computeParticlePosition(i, effectiveCount, mode, elapsed * speed);
				const proj = projectToScreen(p.pos, orbit, width, height, cameraFov);
				if (!proj) continue;
				const radius = Math.max(1.1, Math.min(4.2, 8.5 / proj.depth));
				const alpha = Math.max(0.25, Math.min(0.92, p.speedNorm * 0.9));
				ctx.fillStyle = `rgba(${cr}, ${Math.min(255, cg + Math.round(p.speedNorm * 70))}, ${cb}, ${alpha})`;
				ctx.beginPath();
				ctx.arc(proj.x, proj.y, radius, 0, Math.PI * 2);
				ctx.fill();
			}
		}

		// 2. Render 3D Meshes & Layer-1 3D Proxies
		const projectedFaces: ProjectedFace[] = [];

		const pushMeshFaces = (
			geom: GeometryData,
			worldPos: Vec3,
			worldRot: Vec3,
			worldScale: Vec3,
			baseColor: string,
			wireframe: boolean,
			opacity: number,
			metalness: number,
			emissive: string | undefined,
			hasShader: boolean,
			isSelected: boolean,
			isHovered: boolean
		) => {
			const worldVerts: Vec3[] = geom.vertices.map((v) => {
				const scaled: Vec3 = [v[0] * worldScale[0], v[1] * worldScale[1], v[2] * worldScale[2]];
				const rotated = rotatePoint(scaled, worldRot);
				return [rotated[0] + worldPos[0], rotated[1] + worldPos[1], rotated[2] + worldPos[2]];
			});

			const screenVerts = worldVerts.map((v) =>
				projectToScreen(v, orbit, width, height, cameraFov)
			);

			triangles += geom.faces.length * 2;

			for (const face of geom.faces) {
				const sPts = face.map((idx) => screenVerts[idx]);
				if (sPts.some((p) => p === null)) continue;

				const v0 = worldVerts[face[0]];
				const v1 = worldVerts[face[1]];
				const v2 = worldVerts[face[2]];
				const normal = normalizeVec3(crossVec3(subVec3(v1, v0), subVec3(v2, v0)));

				const p0 = sPts[0]!;
				const p1 = sPts[1]!;
				const p2 = sPts[2]!;
				const cross2D = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
				if (!wireframe && cross2D < 0) continue;

				const ndotl = Math.max(0, dotVec3(normal, lightDir));
				const ambient = 0.28;
				const specular = Math.pow(ndotl, 6) * (0.25 + metalness * 0.5);
				const shade = Math.min(1.35, (ambient + ndotl * 0.78) * lightIntensity);

				let stroke = isSelected
					? '#fde047'
					: isHovered
						? '#ffffff'
						: wireframe
							? baseColor
							: 'rgba(255,255,255,0.16)';

				if (hasShader) {
					const wave = 0.8 + 0.2 * Math.sin(elapsed * 4 + v0[1] * 3.5);
					stroke = isSelected ? '#fde047' : `rgba(125, 211, 252, ${0.45 * wave})`;
				}

				const avgDepth =
					sPts.reduce((acc, item) => acc + (item?.depth ?? 0), 0) / Math.max(1, sPts.length);

				projectedFaces.push({
					points: sPts.map((pt) => [pt!.x, pt!.y]),
					depth: avgDepth,
					fill: shadeColor(baseColor, shade, specular, emissive),
					stroke,
					alpha: wireframe ? 0.9 : opacity,
					wireframe
				});
			}
		};

		for (const n of allNodes) {
			if (
				n.type !== 'mesh' &&
				n.type !== 'rigidbody' &&
				n.type !== 'asset' &&
				n.type !== 'instanced' &&
				!(n.type === 'proxy' && n.engine !== 'pixi')
			)
				continue;
			const transform = resolveWorldTransform(n, nodeMap, elapsed);
			if (!transform.visible) continue;

			const geom = n.props.customGeometry
				? buildCustomGeometry(n.props.customGeometry)
				: getGeometry(n.props.geometry ?? 'box');
			const isSelected = state.selectedNodeId === n.id;
			const isHovered = state.hoveredNodeId === n.id;
			const baseColor = n.props.color ?? palette.accent;
			const wireframe = n.props.wireframe ?? false;
			const opacity = n.props.opacity ?? 0.96;
			const metalness = n.props.metalness ?? 0.35;

			drawCalls += 1;

			if (n.type === 'instanced') {
				const items = resolveInstanceTransforms(n, allNodes, elapsed, 256);
				for (const item of items) {
					const iScale = resolveScale(item.scale ?? 0.26);
					const localPos = rotatePoint(
						[
							item.position[0] * transform.scale[0],
							item.position[1] * transform.scale[1],
							item.position[2] * transform.scale[2]
						],
						transform.rotation
					);
					pushMeshFaces(
						geom,
						[
							transform.position[0] + localPos[0],
							transform.position[1] + localPos[1],
							transform.position[2] + localPos[2]
						],
						item.rotation ?? transform.rotation,
						[
							iScale[0] * transform.scale[0],
							iScale[1] * transform.scale[1],
							iScale[2] * transform.scale[2]
						],
						item.color ?? baseColor,
						wireframe,
						opacity,
						metalness,
						n.props.emissive,
						Boolean(n.props.shader),
						isSelected,
						isHovered
					);
				}
				continue;
			}

			pushMeshFaces(
				geom,
				transform.position,
				transform.rotation,
				transform.scale,
				baseColor,
				wireframe,
				opacity,
				metalness,
				n.props.emissive,
				Boolean(n.props.shader),
				isSelected,
				isHovered
			);
		}

		// Painter's algorithm depth sort (back to front)
		projectedFaces.sort((a, b) => b.depth - a.depth);

		for (const face of projectedFaces) {
			if (face.points.length < 3) continue;
			ctx.save();
			ctx.globalAlpha = face.alpha;
			ctx.beginPath();
			ctx.moveTo(face.points[0][0], face.points[0][1]);
			for (let i = 1; i < face.points.length; i++) {
				ctx.lineTo(face.points[i][0], face.points[i][1]);
			}
			ctx.closePath();

			if (!face.wireframe) {
				ctx.fillStyle = face.fill;
				ctx.fill();
			}
			ctx.strokeStyle = face.stroke;
			ctx.lineWidth = face.wireframe ? 1.4 : 0.85;
			ctx.stroke();
			ctx.restore();
		}

		// 3D Ground Reference Grids (<Grid>)
		for (const n of allNodes) {
			if (n.type !== 'grid' || n.props.visible === false) continue;
			const size = n.props.gridSize ?? 12;
			const divs = Math.max(2, Math.min(24, n.props.gridDivisions ?? 12));
			const half = size * 0.5;
			const step = size / divs;
			const [gx, gy, gz] = n.props.position ?? [0, -1.25, 0];
			ctx.save();
			ctx.lineWidth = 1;
			ctx.globalAlpha = n.props.opacity ?? 0.45;
			for (let i = 0; i <= divs; i++) {
				const offset = -half + i * step;
				const isCenter = Math.abs(offset) < 1e-4;
				ctx.strokeStyle = isCenter
					? (n.props.gridAccentColor ?? '#38bdf8')
					: (n.props.color ?? '#334155');
				const a1 = projectToScreen([gx - half, gy, gz + offset], orbit, width, height, cameraFov);
				const b1 = projectToScreen([gx + half, gy, gz + offset], orbit, width, height, cameraFov);
				if (a1 && b1) {
					ctx.beginPath();
					ctx.moveTo(a1.x, a1.y);
					ctx.lineTo(b1.x, b1.y);
					ctx.stroke();
				}
				const a2 = projectToScreen([gx + offset, gy, gz - half], orbit, width, height, cameraFov);
				const b2 = projectToScreen([gx + offset, gy, gz + half], orbit, width, height, cameraFov);
				if (a2 && b2) {
					ctx.beginPath();
					ctx.moveTo(a2.x, a2.y);
					ctx.lineTo(b2.x, b2.y);
					ctx.stroke();
				}
			}
			ctx.restore();
			drawCalls += 1;
		}

		// 3D Polylines (<Line>)
		for (const n of allNodes) {
			if (n.type !== 'line' || n.props.visible === false || !n.props.points?.length) continue;
			const pts = n.props.points;
			const screenPts = pts.map((pt) => projectToScreen(pt, orbit, width, height, cameraFov));
			ctx.save();
			ctx.strokeStyle = n.props.color ?? '#38bdf8';
			ctx.lineWidth = n.props.lineWidth ?? 2;
			ctx.globalAlpha = n.props.opacity ?? 0.95;
			if (n.props.dashed) {
				ctx.setLineDash([6, 4]);
			}
			ctx.beginPath();
			let started = false;
			for (const sp of screenPts) {
				if (!sp) continue;
				if (!started) {
					ctx.moveTo(sp.x, sp.y);
					started = true;
				} else {
					ctx.lineTo(sp.x, sp.y);
				}
			}
			if (n.props.closed && started) {
				ctx.closePath();
			}
			if (started) {
				ctx.stroke();
				drawCalls += 1;
			}
			ctx.restore();
		}

		// Optional thin <PostProcess vignette /> overlay
		if (postNode?.props.vignette) {
			ctx.save();
			const vig = ctx.createRadialGradient(
				width * 0.5,
				height * 0.5,
				Math.min(width, height) * 0.25,
				width * 0.5,
				height * 0.5,
				Math.max(width, height) * 0.72
			);
			vig.addColorStop(0, 'rgba(0,0,0,0)');
			vig.addColorStop(1, 'rgba(0,0,0,0.45)');
			ctx.fillStyle = vig;
			ctx.fillRect(0, 0, width, height);
			ctx.restore();
		}

		// Render translucent animated 3D fluid buoyancy surface & rigidbody tethers/splashes
		if (state.fluidOverlay?.enabled) {
			const fLevel = state.fluidOverlay.fluidLevel;
			const fAmp = state.fluidOverlay.fluidWaveAmplitude;
			const gridSteps = 8;
			const span = 2.65;

			const wavePoint = (gx: number, gz: number): Vec3 => {
				const wx = -span + (gx / gridSteps) * span * 2;
				const wz = -span + (gz / gridSteps) * span * 2;
				const wy =
					fLevel + Math.sin(wx * 1.5 + elapsed * 2.2) * Math.cos(wz * 1.5 + elapsed * 1.7) * fAmp;
				return [wx, wy, wz];
			};

			// Translucent water surface tiles
			ctx.save();
			for (let ix = 0; ix < gridSteps; ix++) {
				for (let iz = 0; iz < gridSteps; iz++) {
					const p0 = projectToScreen(wavePoint(ix, iz), orbit, width, height, cameraFov);
					const p1 = projectToScreen(wavePoint(ix + 1, iz), orbit, width, height, cameraFov);
					const p2 = projectToScreen(wavePoint(ix + 1, iz + 1), orbit, width, height, cameraFov);
					const p3 = projectToScreen(wavePoint(ix, iz + 1), orbit, width, height, cameraFov);
					if (!p0 || !p1 || !p2 || !p3) continue;

					ctx.beginPath();
					ctx.moveTo(p0.x, p0.y);
					ctx.lineTo(p1.x, p1.y);
					ctx.lineTo(p2.x, p2.y);
					ctx.lineTo(p3.x, p3.y);
					ctx.closePath();
					ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
					ctx.fill();
					ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
					ctx.lineWidth = 0.75;
					ctx.stroke();
				}
			}
			ctx.restore();
			drawCalls += 1;
		}

		// Elastic tether springs & submerged waterline rings
		for (const n of allNodes) {
			if ((n.type !== 'rigidbody' && !n.props.physics?.enabled) || n.props.visible === false)
				continue;
			const pos = n.props.position;
			if (!pos) continue;

			if ((n.props.physics?.tetherStiffness ?? 0) > 0 && n.props.physics?.tetherTarget) {
				const anchor = projectToScreen(
					n.props.physics.tetherTarget,
					orbit,
					width,
					height,
					cameraFov
				);
				const bodyPt = projectToScreen(pos, orbit, width, height, cameraFov);
				if (anchor && bodyPt) {
					ctx.save();
					ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
					ctx.lineWidth = 1.6;
					ctx.setLineDash([4, 3]);
					ctx.beginPath();
					ctx.moveTo(anchor.x, anchor.y);
					ctx.lineTo(bodyPt.x, bodyPt.y);
					ctx.stroke();
					ctx.setLineDash([]);
					ctx.fillStyle = '#facc15';
					ctx.beginPath();
					ctx.arc(anchor.x, anchor.y, 4, 0, Math.PI * 2);
					ctx.fill();
					ctx.restore();
				}
			}

			if (state.fluidOverlay?.enabled && (n.props.physics?.submergedFraction ?? 0) > 0) {
				const waterY =
					state.fluidOverlay.fluidLevel +
					Math.sin(pos[0] * 1.5 + elapsed * 2.2) *
						Math.cos(pos[2] * 1.5 + elapsed * 1.7) *
						state.fluidOverlay.fluidWaveAmplitude;
				const ringPt = projectToScreen([pos[0], waterY, pos[2]], orbit, width, height, cameraFov);
				if (ringPt) {
					ctx.save();
					ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
					ctx.lineWidth = 1.5;
					const rx = Math.max(12, 160 / ringPt.depth);
					const ry = rx * 0.42;
					ctx.beginPath();
					ctx.ellipse(ringPt.x, ringPt.y, rx, ry, 0, 0, Math.PI * 2);
					ctx.stroke();
					ctx.restore();
				}
			}
		}

		// Multi-body <Joint> connector visualization (distance, ball-socket, hinge)
		if (state.joints && state.joints.length > 0) {
			const nodeByIdOrName: Record<string, SceneNodeDescriptor> = {};
			for (const n of allNodes) {
				nodeByIdOrName[n.id] = n;
				if (n.name) nodeByIdOrName[n.name] = n;
			}

			for (const j of state.joints) {
				const nodeA = nodeByIdOrName[j.bodyA];
				const nodeB = nodeByIdOrName[j.bodyB];
				const pA = nodeA?.props.position;
				const pB = nodeB?.props.position;
				if (!pA || !pB || nodeA.props.visible === false || nodeB.props.visible === false) continue;

				const aA = j.anchorA ?? [0, 0, 0];
				const aB = j.anchorB ?? [0, 0, 0];
				const ptA = projectToScreen(
					[pA[0] + aA[0], pA[1] + aA[1], pA[2] + aA[2]],
					orbit,
					width,
					height,
					cameraFov
				);
				const ptB = projectToScreen(
					[pB[0] + aB[0], pB[1] + aB[1], pB[2] + aB[2]],
					orbit,
					width,
					height,
					cameraFov
				);
				if (!ptA || !ptB) continue;

				const strokeColor =
					j.type === 'distance'
						? 'rgba(52, 211, 153, 0.92)'
						: j.type === 'ball-socket'
							? 'rgba(192, 132, 252, 0.92)'
							: 'rgba(56, 189, 248, 0.92)';
				const dotColor =
					j.type === 'distance' ? '#34d399' : j.type === 'ball-socket' ? '#c084fc' : '#38bdf8';
				const badgeLabel =
					j.type === 'distance' ? 'DIST' : j.type === 'ball-socket' ? 'BALL' : 'HINGE';

				ctx.save();
				ctx.strokeStyle = strokeColor;
				ctx.lineWidth = 1.8;
				ctx.setLineDash(j.type === 'distance' ? [5, 4] : []);
				ctx.beginPath();
				ctx.moveTo(ptA.x, ptA.y);
				ctx.lineTo(ptB.x, ptB.y);
				ctx.stroke();
				ctx.setLineDash([]);

				ctx.fillStyle = dotColor;
				ctx.beginPath();
				ctx.arc(ptA.x, ptA.y, 3.5, 0, Math.PI * 2);
				ctx.arc(ptB.x, ptB.y, 3.5, 0, Math.PI * 2);
				ctx.fill();

				const midX = (ptA.x + ptB.x) * 0.5;
				const midY = (ptA.y + ptB.y) * 0.5;
				ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace';
				const textW = ctx.measureText(badgeLabel).width + 8;
				ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
				ctx.fillRect(midX - textW * 0.5, midY - 8, textW, 15);
				ctx.strokeStyle = strokeColor;
				ctx.lineWidth = 1;
				ctx.strokeRect(midX - textW * 0.5, midY - 8, textW, 15);
				ctx.fillStyle = dotColor;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText(badgeLabel, midX, midY);
				ctx.restore();
				drawCalls += 1;
			}
		}

		// Floating tags for Preloaded <Asset> nodes & 3D <Text> billboards
		for (const n of allNodes) {
			if ((n.type !== 'asset' && n.type !== 'text') || n.props.visible === false) continue;
			const transform = resolveWorldTransform(n, nodeMap, elapsed);
			if (!transform.visible) continue;

			if (n.type === 'asset') {
				const tagY = transform.position[1] + Math.max(0.75, transform.scale[1] * 0.95);
				const tagPt = projectToScreen(
					[transform.position[0], tagY, transform.position[2]],
					orbit,
					width,
					height,
					cameraFov
				);
				if (!tagPt) continue;
				const label = `[${(n.props.assetKind ?? 'gltf').toUpperCase()}] ${n.props.assetKey ?? n.name}`;
				ctx.save();
				ctx.font = '600 10px JetBrains Mono, monospace';
				const tw = ctx.measureText(label).width + 14;
				ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
				ctx.strokeStyle = n.props.color ?? palette.accent;
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.roundRect(tagPt.x - tw / 2, tagPt.y - 18, tw, 18, 6);
				ctx.fill();
				ctx.stroke();
				ctx.fillStyle = '#e2e8f0';
				ctx.textAlign = 'center';
				ctx.fillText(label, tagPt.x, tagPt.y - 6);
				ctx.restore();
				continue;
			}

			// n.type === 'text'
			const textPt = projectToScreen(transform.position, orbit, width, height, cameraFov);
			if (!textPt) continue;
			drawCalls += 1;

			const isSelected = state.selectedNodeId === n.id;
			const isHovered = state.hoveredNodeId === n.id;
			const accent = n.props.color ?? '#f8fafc';
			const fontPx = Math.max(10, Math.min(22, n.props.fontSize ?? 13));
			const mainText = n.props.text ?? n.name;
			const subText = n.props.subtext;
			const align = n.props.align ?? 'center';

			ctx.save();
			ctx.globalAlpha = n.props.opacity ?? 1;
			ctx.font = `700 ${fontPx}px Inter, system-ui, sans-serif`;
			const mainW = ctx.measureText(mainText).width;
			ctx.font = '500 10px JetBrains Mono, monospace';
			const subW = subText ? ctx.measureText(subText).width : 0;
			const boxW = Math.max(mainW, subW) + 22;
			const boxH = subText ? fontPx + 24 : fontPx + 14;
			const boxX =
				align === 'left' ? textPt.x : align === 'right' ? textPt.x - boxW : textPt.x - boxW / 2;
			const boxY = textPt.y - boxH / 2;

			ctx.fillStyle = 'rgba(9, 13, 22, 0.84)';
			ctx.strokeStyle = isSelected ? '#fde047' : isHovered ? '#ffffff' : accent;
			ctx.lineWidth = isSelected || isHovered ? 1.8 : 1.15;
			ctx.beginPath();
			ctx.roundRect(boxX, boxY, boxW, boxH, 9);
			ctx.fill();
			ctx.stroke();

			ctx.textAlign = align;
			const textX = align === 'left' ? boxX + 11 : align === 'right' ? boxX + boxW - 11 : textPt.x;
			ctx.fillStyle = accent;
			ctx.font = `700 ${fontPx}px Inter, system-ui, sans-serif`;
			ctx.fillText(mainText, textX, boxY + fontPx + 4);

			if (subText) {
				ctx.fillStyle = '#94a3b8';
				ctx.font = '500 10px JetBrains Mono, monospace';
				ctx.fillText(subText, textX, boxY + fontPx + 18);
			}
			ctx.restore();
		}
	}

	if (options.passMode === '2d' || options.passMode === 'all') {
		// 3. Pass 2: Hybrid 2D HUD Sprites (PixiJS v8 / Layer-1 2D Proxies)
		for (const n of allNodes) {
			const is2DSprite = n.type === 'sprite' || (n.type === 'proxy' && n.engine === 'pixi');
			if (!is2DSprite || n.props.visible === false) continue;

			const parentLayer = n.parentId ? nodeMap.get(n.parentId) : undefined;
			if (parentLayer && parentLayer.props.visible === false) continue;

			sprites2D += 1;
			drawCalls += 1;

			const rect = computeSpriteRect(n, width, height);
			const isSelected = state.selectedNodeId === n.id;
			const isHovered = state.hoveredNodeId === n.id;
			const accent = n.props.color ?? '#f472b6';
			const radius = n.props.cornerRadius ?? 12;

			ctx.save();
			ctx.beginPath();
			ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
			ctx.fillStyle = isHovered ? 'rgba(24, 24, 34, 0.92)' : 'rgba(15, 20, 32, 0.84)';
			ctx.fill();

			ctx.lineWidth = isSelected || isHovered ? 2 : 1.25;
			ctx.strokeStyle = isSelected ? '#fde047' : isHovered ? '#ffffff' : accent;
			ctx.stroke();

			// Status dot
			ctx.fillStyle = accent;
			ctx.beginPath();
			ctx.arc(rect.x + 16, rect.y + 18, 4, 0, Math.PI * 2);
			ctx.fill();

			// Title & Subtext
			ctx.fillStyle = '#f8fafc';
			ctx.font = '600 12px Inter, system-ui, sans-serif';
			ctx.fillText(n.props.text ?? n.name, rect.x + 28, rect.y + 22);

			if (n.props.subtext) {
				ctx.fillStyle = '#94a3b8';
				ctx.font = '500 10.5px JetBrains Mono, monospace';
				ctx.fillText(n.props.subtext, rect.x + 14, rect.y + 42);
			}

			if (n.props.badge) {
				ctx.fillStyle = accent;
				ctx.font = '700 9.5px JetBrains Mono, monospace';
				ctx.fillText(n.props.badge.toUpperCase(), rect.x + 14, rect.y + rect.h - 10);
			}

			ctx.restore();
		}
	}

	ctx.restore();

	return {
		drawCalls,
		triangles,
		sprites2D,
		computeWorkgroups,
		computeParticles
	};
}

export function computeSpriteRect(
	node: SceneNodeDescriptor,
	width: number,
	height: number
): { x: number; y: number; w: number; h: number } {
	const [px, py] = node.props.position ?? [20, 20, 0];
	const [sw, sh] = node.props.size ?? [176, 68];

	// Negative coordinates anchor from right/bottom edges
	const x = px < 0 ? width + px - sw : px;
	const y = py < 0 ? height + py - sh : py;
	return { x, y, w: sw, h: sh };
}

export function raycast2DSprites(
	nodes: Iterable<SceneNodeDescriptor>,
	pixelX: number,
	pixelY: number,
	width: number,
	height: number
): RaycastHit | null {
	const list = Array.from(nodes);
	const nodeMap = new Map(list.map((n) => [n.id, n]));

	// Iterate in reverse mount order so topmost 2D HUD catches pointer first
	for (let i = list.length - 1; i >= 0; i--) {
		const n = list[i];
		const is2D = n.type === 'sprite' || (n.type === 'proxy' && n.engine === 'pixi');
		if (!is2D || n.props.visible === false || n.props.blocksRaycast === false) continue;

		const parent = n.parentId ? nodeMap.get(n.parentId) : undefined;
		if (parent && parent.props.visible === false) continue;
		if (parent && parent.props.blockPointerEvents === false) continue;

		const rect = computeSpriteRect(n, width, height);
		if (
			pixelX >= rect.x &&
			pixelX <= rect.x + rect.w &&
			pixelY >= rect.y &&
			pixelY <= rect.y + rect.h
		) {
			return {
				node: n,
				point: [pixelX, pixelY, 0],
				normal: [0, 0, 1],
				distance: 0,
				layer: '2d'
			};
		}
	}

	return null;
}

export function raycast3DMeshes(
	nodes: Iterable<SceneNodeDescriptor>,
	pixelX: number,
	pixelY: number,
	width: number,
	height: number,
	orbit: OrbitState,
	elapsed: number
): RaycastHit | null {
	const list = Array.from(nodes);
	const nodeMap = new Map(list.map((n) => [n.id, n]));
	let closest: RaycastHit | null = null;

	for (const n of list) {
		if (
			n.type !== 'mesh' &&
			n.type !== 'rigidbody' &&
			n.type !== 'asset' &&
			n.type !== 'instanced' &&
			n.type !== 'text' &&
			!(n.type === 'proxy' && n.engine !== 'pixi')
		)
			continue;
		const transform = resolveWorldTransform(n, nodeMap, elapsed);
		if (!transform.visible) continue;

		const proj = projectToScreen(transform.position, orbit, width, height);
		if (!proj) continue;

		const avgScale =
			(Math.abs(transform.scale[0]) + Math.abs(transform.scale[1]) + Math.abs(transform.scale[2])) /
			3;
		const hitRadiusPx = Math.max(24, (avgScale * height * 0.48) / proj.depth);
		const distPx = Math.hypot(pixelX - proj.x, pixelY - proj.y);

		if (distPx <= hitRadiusPx) {
			if (!closest || proj.depth < closest.distance) {
				closest = {
					node: n,
					point: transform.position,
					normal: normalizeVec3([
						(pixelX - proj.x) / hitRadiusPx,
						-(pixelY - proj.y) / hitRadiusPx,
						1
					]),
					distance: Number(proj.depth.toFixed(2)),
					layer: '3d'
				};
			}
		}
	}

	return closest;
}
