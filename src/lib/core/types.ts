/**
 * Core type contracts for Universal Svelte Scene Graph (USSG / svelte-brush).
 */

export type BackendPreference = 'auto' | 'webgpu' | 'webgl2';
export type ResolvedBackend = 'webgpu' | 'webgl2';
export type EngineId = 'babylon' | 'pixi' | 'three';
export type StageQuality = 'low' | 'medium' | 'high';

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export type GeometryKind = 'box' | 'sphere' | 'torus' | 'cylinder' | 'icosahedron' | 'plane';
export type LightKind = 'ambient' | 'directional' | 'point' | 'hemispheric';
export type CameraKind = 'perspective' | 'orthographic' | 'orbit';
export type ComputeMode = 'boids' | 'vortex' | 'galaxy' | 'wave';
export type RigidBodyType = 'dynamic' | 'kinematic' | 'fixed';
export type ColliderKind = 'sphere' | 'box' | 'cylinder' | 'hull';
export type JointKind = 'distance' | 'ball-socket' | 'hinge';
export type EnvironmentPreset = 'studio' | 'night' | 'sunset';
export type ToneMappingMode = 'aces' | 'neutral' | 'none';

export interface CustomGeometryData {
	positions: number[] | Float32Array;
	indices?: number[] | Uint16Array | Uint32Array;
	normals?: number[] | Float32Array;
	uvs?: number[] | Float32Array;
}

export interface CameraFlyToOptions {
	target?: Vec3;
	distance?: number;
	yaw?: number;
	pitch?: number;
	durationMs?: number;
}

export interface PhysicsJointConfig {
	id: string;
	type: JointKind;
	/** Node ID or node name of body A */
	bodyA: string;
	/** Node ID or node name of body B */
	bodyB: string;
	anchorA?: Vec3;
	anchorB?: Vec3;
	restLength?: number;
	stiffness?: number;
	damping?: number;
	axis?: Vec3;
}

export interface PhysicsBackend {
	readonly id: string;
	init?(): Promise<void>;
	step(
		nodes: SceneNodeDescriptor[],
		joints: PhysicsJointConfig[],
		dt: number,
		elapsed: number
	): void;
	applyImpulseAll?(nodes: Iterable<SceneNodeDescriptor>, strength?: number): void;
	dispose?(): void;
}

export interface CollisionEvent {
	id: string;
	bodyAId: string;
	bodyAName: string;
	bodyBId: string;
	bodyBName: string;
	point: Vec3;
	normal: Vec3;
	impactSpeed: number;
	restitution: number;
	timestamp: number;
}

export interface PhysicsWorldConfig {
	enabled: boolean;
	gravity: Vec3;
	restitution: number;
	fluidEnabled: boolean;
	fluidLevel: number;
	fluidDensity: number;
	fluidWaveAmplitude: number;
	fluidDrag: number;
	floorY: number;
	backend?: PhysicsBackend | null;
}

export interface PhysicsBodyProps {
	enabled?: boolean;
	bodyType?: RigidBodyType;
	collider?: ColliderKind;
	mass?: number;
	velocity?: Vec3;
	angularVelocity?: Vec3;
	restitution?: number;
	friction?: number;
	linearDamping?: number;
	angularDamping?: number;
	buoyancy?: number;
	radius?: number;
	tetherTarget?: Vec3;
	tetherStiffness?: number;
	tetherDamping?: number;
	submergedFraction?: number;
	oncollide?: (event: CollisionEvent) => void;
}

export interface ShaderSource {
	name?: string;
	wgsl: string;
	glsl: string;
	tsl?: string;
	uniforms?: Record<string, number | Vec2 | Vec3 | number[]>;
}

export interface USSGPointerEvent {
	nodeId: string;
	nodeName: string;
	engine: EngineId;
	layer: '2d' | '3d';
	point: Vec3;
	normal: Vec3;
	distance: number;
	screenX: number;
	screenY: number;
	blocked3D: boolean;
	stopPropagation: () => void;
}

export type TextAlign = 'left' | 'center' | 'right';

export type SceneNodeKind =
	| 'group'
	| 'mesh'
	| 'rigidbody'
	| 'text'
	| 'asset'
	| 'light'
	| 'camera'
	| 'sprite'
	| 'layer'
	| 'compute'
	| 'instanced'
	| 'html'
	| 'environment'
	| 'postprocess'
	| 'line'
	| 'grid'
	| 'audio'
	| 'proxy';

export interface InstanceTransform {
	position: Vec3;
	rotation?: Vec3;
	scale?: Vec3 | number;
	color?: string;
}

export interface SceneNodeProps {
	// Spatial & visibility
	position?: Vec3;
	rotation?: Vec3;
	scale?: Vec3 | number;
	visible?: boolean;
	opacity?: number;

	// 3D Geometry & Material
	geometry?: GeometryKind;
	customGeometry?: CustomGeometryData;
	color?: string;
	wireframe?: boolean;
	metalness?: number;
	roughness?: number;
	emissive?: string;
	map?: string;
	normalMap?: string;
	roughnessMap?: string;
	aoMap?: string;
	uvScale?: Vec2;
	shader?: ShaderSource;
	autoRotate?: boolean;
	rotationSpeed?: number;
	castShadow?: boolean;
	receiveShadow?: boolean;

	// InstancedMesh
	instanceCount?: number;
	instances?: InstanceTransform[];
	computeSource?: string;

	// Lighting
	lightType?: LightKind;
	intensity?: number;
	direction?: Vec3;
	shadowMapSize?: number;

	// Camera
	cameraType?: CameraKind;
	fov?: number;
	target?: Vec3;
	near?: number;
	far?: number;
	minDistance?: number;
	maxDistance?: number;
	damping?: number;
	autoOrbit?: boolean;
	autoOrbitSpeed?: number;
	panLimit?: number;

	// Environment & Tone Mapping
	envPreset?: EnvironmentPreset;
	envUrl?: string;
	envIntensity?: number;
	envBackground?: boolean;
	toneMapping?: ToneMappingMode;
	exposure?: number;

	// Post-Processing
	bloom?: boolean;
	bloomThreshold?: number;
	bloomIntensity?: number;
	vignette?: boolean;
	fxaa?: boolean;

	// 3D Line / Polyline & Grid
	points?: Vec3[];
	lineWidth?: number;
	closed?: boolean;
	dashed?: boolean;
	gridSize?: number;
	gridDivisions?: number;
	gridAccentColor?: string;

	// 2D Sprite / HUD Layer
	size?: Vec2;
	text?: string;
	subtext?: string;
	badge?: string;
	blocksRaycast?: boolean;
	cornerRadius?: number;
	mode?: '2d-hud' | '3d-overlay';
	blockPointerEvents?: boolean;

	// WebGPU Compute
	workgroups?: number;
	particles?: number;
	computeMode?: ComputeMode;
	wgsl?: string;
	speed?: number;

	// Layer 1 Proxy metadata & Escape Hatches
	proxyArgs?: Record<string, unknown>;
	constructorArgs?: unknown[];
	nativeProps?: Record<string, unknown>;
	injectedScene?: boolean;
	oncreate?: (nativeHandle: unknown, root: AdapterRootHandle) => void;

	// 3D / 2D Text Primitive
	fontSize?: number;
	align?: TextAlign;
	billboard?: boolean;

	// Preloaded Asset Primitive
	assetKey?: string;
	assetUrl?: string;
	assetKind?: 'gltf' | 'hdri' | 'spritesheet' | 'texture' | 'wgsl';
	assetFormat?: string;
	autoplay?: boolean;
	animation?: string | number;
	onload?: (info: { key: string; url: string; animations: string[]; meshes: number }) => void;
	onerror?: (error: Error) => void;

	// RigidBody Physics, Elasticity & Buoyancy
	physics?: PhysicsBodyProps;

	// Unified Pointer Events
	onclick?: (event: USSGPointerEvent) => void;
	onpointerover?: (event: USSGPointerEvent) => void;
	onpointerout?: (event: USSGPointerEvent) => void;
	ondrag?: (event: USSGPointerEvent) => void;
}

export interface SceneNodeDescriptor {
	id: string;
	type: SceneNodeKind;
	name: string;
	engine: EngineId;
	proxyClass?: string;
	parentId: string | null;
	props: SceneNodeProps;
	resourceCount: number;
	createdAt: number;
	nativeHandle?: unknown;
}

export interface FrameTelemetry {
	fps: number;
	frameTimeMs: number;
	drawCalls: number;
	triangles: number;
	nodesCount: number;
	sprites2DCount: number;
	computeParticles: number;
	computeWorkgroups: number;
	activeResources: number;
	hmrDisposals: number;
	backend: ResolvedBackend;
	sharedGpuDevice: boolean;
	offscreenPaused: boolean;
	pointerBlockedBy2D: boolean;
	rigidBodiesCount: number;
	physicsCollisions: number;
	submergedBodies: number;
}

export interface AdapterRootHandle {
	engineId: EngineId;
	backend: ResolvedBackend;
	canvas: HTMLCanvasElement;
	sharedGpuDevice: unknown;
	nativeEngine?: unknown;
	nativeScene?: unknown;
}

export interface RenderPassStats {
	drawCalls: number;
	triangles: number;
	sprites2D: number;
	computeWorkgroups: number;
	computeParticles: number;
}

export interface RaycastHit {
	node: SceneNodeDescriptor;
	point: Vec3;
	normal: Vec3;
	distance: number;
	layer: '2d' | '3d';
}

export interface RenderAdapter {
	readonly id: EngineId;
	readonly label: string;
	readonly version: string;
	readonly dimension: '2d' | '3d' | 'hybrid';
	readonly initSnippet: string;
	createRoot(
		canvas: HTMLCanvasElement,
		options: { backend: BackendPreference; sharedGpuDevice?: unknown; transparent?: boolean }
	): Promise<AdapterRootHandle>;
	createNode(root: AdapterRootHandle, descriptor: SceneNodeDescriptor): unknown;
	appendChild(root: AdapterRootHandle, parentId: string | null, childId: string): void;
	removeChild(root: AdapterRootHandle, parentId: string | null, childId: string): void;
	updateProp(root: AdapterRootHandle, node: SceneNodeDescriptor, key: string, value: unknown): void;
	disposeNode(root: AdapterRootHandle, node: SceneNodeDescriptor): number;
	renderPass(
		root: AdapterRootHandle,
		nodes: Iterable<SceneNodeDescriptor>,
		dt: number,
		elapsed: number,
		options: { clear: boolean; passIndex: number }
	): RenderPassStats;
	raycast(
		root: AdapterRootHandle,
		nodes: Iterable<SceneNodeDescriptor>,
		normX: number,
		normY: number,
		width: number,
		height: number
	): RaycastHit | null;
	resize(root: AdapterRootHandle, width: number, height: number, dpr: number): void;
	destroyRoot(root: AdapterRootHandle): void;
}
