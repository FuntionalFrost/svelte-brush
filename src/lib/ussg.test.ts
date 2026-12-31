import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { syncRootInteractiveState } from './adapters/base.js';
import {
	createBabylonAdapter,
	injectBabylonScene,
	type BabylonRuntimeNamespace
} from './adapters/babylon.js';
import {
	createPixiAdapter,
	createPixiDualShader,
	type PixiRuntimeNamespace
} from './adapters/pixi.js';
import {
	createThreeAdapter,
	createThreeTslBinding,
	migrateThrelteCode,
	type ThreeRuntimeNamespace
} from './adapters/three.js';
import {
	getComputePositions,
	isHardwareGpuDevice,
	WebGPUComputeRunner
} from './core/compute-gpu.js';
import { PhysicsWorld } from './core/physics.svelte.js';
import { ResourceRegistry } from './core/registry.svelte.js';
import {
	dragOrbitPoint,
	panOrbitTarget,
	projectWorldToScreen,
	resolveInstanceTransforms,
	resolveNodeWorldPosition,
	writeMatrix4ColumnMajor
} from './core/renderer-engine.js';
import { createSpring3D, StageController } from './core/context.svelte.js';
import { FrameScheduler } from './core/scheduler.svelte.js';
import { BOIDS_COMPUTE_WGSL, HOLOGRAM_SHADER } from './core/shader.js';
import type { CollisionEvent, SceneNodeDescriptor } from './core/types.js';
import {
	createAssetStore,
	parseAssetPayload,
	preloadSceneAssets,
	serializeSceneForSSR
} from './kit/index.svelte.js';
import { createRapierBackend } from './rapier/index.js';

function createMockCanvas(): HTMLCanvasElement {
	return {
		width: 800,
		height: 600,
		clientWidth: 800,
		clientHeight: 600,
		getBoundingClientRect: () => ({ width: 800, height: 600 }),
		getContext: () => null
	} as unknown as HTMLCanvasElement;
}

describe('PhysicsWorld', () => {
	it('simulates gravity, floor elastic restitution, and emits collision events', () => {
		const world = new PhysicsWorld();
		world.configure({ fluidEnabled: false, restitution: 0.85, floorY: -1.25 });

		const hits: CollisionEvent[] = [];
		const ball: SceneNodeDescriptor = {
			id: 'rb-1',
			type: 'rigidbody',
			name: 'Ball',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: Date.now(),
			props: {
				geometry: 'sphere',
				position: [0, -0.45, 0],
				rotation: [0, 0, 0],
				scale: 1,
				physics: {
					enabled: true,
					bodyType: 'dynamic',
					collider: 'sphere',
					velocity: [0, -5, 0],
					restitution: 0.9,
					oncollide: (evt) => hits.push(evt)
				}
			}
		};

		for (let i = 0; i < 6; i++) {
			world.step([ball], 0.02, i * 0.02);
		}

		expect(world.rigidBodiesCount).toBe(1);
		expect(hits.length).toBeGreaterThanOrEqual(1);
		expect(hits[0].bodyBName).toBe('Stage Floor');
		expect(ball.props.physics!.velocity![1]).toBeGreaterThan(0);
	});

	it('applies Archimedes buoyancy and 3D Hookean elastic tether springs', () => {
		const world = new PhysicsWorld();
		world.configure({
			gravity: [0, -9.81, 0],
			fluidEnabled: true,
			fluidLevel: 0.5,
			fluidDensity: 2.2,
			fluidWaveAmplitude: 0.1
		});

		const buoy: SceneNodeDescriptor = {
			id: 'rb-buoy',
			type: 'rigidbody',
			name: 'BuoyCrate',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: Date.now(),
			props: {
				geometry: 'box',
				position: [0, -0.5, 0],
				rotation: [0, 0, 0],
				scale: 0.7,
				physics: {
					enabled: true,
					bodyType: 'dynamic',
					buoyancy: 2.0,
					velocity: [0, 0, 0],
					tetherTarget: [1.5, 1.5, 0],
					tetherStiffness: 24
				}
			}
		};

		world.step([buoy], 0.03, 0.25);

		expect(world.submergedCount).toBe(1);
		expect(buoy.props.physics!.submergedFraction).toBeGreaterThan(0);
		expect(buoy.props.physics!.velocity![1]).toBeGreaterThan(0);
		expect(buoy.props.physics!.velocity![0]).toBeGreaterThan(0);
	});

	it('resolves narrowphase rigid-body impulse collisions and invokes both callbacks', () => {
		const world = new PhysicsWorld();
		world.configure({ gravity: [0, 0, 0], fluidEnabled: false, restitution: 0.9 });

		const aHits: CollisionEvent[] = [];
		const bHits: CollisionEvent[] = [];

		const bodyA: SceneNodeDescriptor = {
			id: 'a',
			type: 'rigidbody',
			name: 'BodyA',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: Date.now(),
			props: {
				geometry: 'sphere',
				position: [-0.45, 0, 0],
				scale: 1,
				physics: {
					enabled: true,
					bodyType: 'dynamic',
					velocity: [3.2, 0, 0],
					oncollide: (e) => aHits.push(e)
				}
			}
		};

		const bodyB: SceneNodeDescriptor = {
			id: 'b',
			type: 'rigidbody',
			name: 'BodyB',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: Date.now(),
			props: {
				geometry: 'sphere',
				position: [0.45, 0, 0],
				scale: 1,
				physics: {
					enabled: true,
					bodyType: 'dynamic',
					velocity: [-3.2, 0, 0],
					oncollide: (e) => bHits.push(e)
				}
			}
		};

		world.step([bodyA, bodyB], 0.016, 0.1);

		expect(aHits.length).toBe(1);
		expect(bHits.length).toBe(1);
		expect(bodyA.props.physics!.velocity![0]).toBeLessThan(0);
		expect(bodyB.props.physics!.velocity![0]).toBeGreaterThan(0);
	});

	it('resolves box-box, sphere-box, and cylinder-cylinder narrowphase with rotational torque', () => {
		const world = new PhysicsWorld();
		world.configure({ gravity: [0, 0, 0], fluidEnabled: false, restitution: 0.85 });

		// 1. Box vs Box
		const boxA: SceneNodeDescriptor = {
			id: 'box-a',
			type: 'rigidbody',
			name: 'BoxA',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'box',
				position: [-0.65, 0, 0],
				scale: 1,
				physics: { enabled: true, collider: 'box', velocity: [4, 0, 0], angularVelocity: [0, 0, 0] }
			}
		};
		const boxB: SceneNodeDescriptor = {
			id: 'box-b',
			type: 'rigidbody',
			name: 'BoxB',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'box',
				position: [0.65, 0, 0],
				scale: 1,
				physics: {
					enabled: true,
					collider: 'box',
					velocity: [-4, 0, 0],
					angularVelocity: [0, 0, 0]
				}
			}
		};
		world.step([boxA, boxB], 0.016, 0.1);
		expect(boxA.props.physics!.velocity![0]).toBeLessThan(0);
		expect(boxB.props.physics!.velocity![0]).toBeGreaterThan(0);

		// 2. Sphere vs Box (off-axis impact induces rotational spin via tangential friction)
		const sph: SceneNodeDescriptor = {
			id: 'sph-1',
			type: 'rigidbody',
			name: 'Sphere1',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'sphere',
				position: [-1.1, 0.25, 0],
				scale: 0.8,
				physics: {
					enabled: true,
					collider: 'sphere',
					velocity: [3.5, 1.2, 0],
					angularVelocity: [0, 0, 0]
				}
			}
		};
		const crate: SceneNodeDescriptor = {
			id: 'crate-1',
			type: 'rigidbody',
			name: 'Crate1',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'box',
				position: [0, 0, 0],
				scale: 1,
				physics: { enabled: true, collider: 'box', bodyType: 'fixed' }
			}
		};
		world.step([sph, crate], 0.016, 0.2);
		expect(sph.props.physics!.velocity![0]).toBeLessThan(0);
		expect(Math.hypot(...sph.props.physics!.angularVelocity!)).toBeGreaterThan(0);

		// 3. Cylinder vs Cylinder vertical cap collision
		const cylTop: SceneNodeDescriptor = {
			id: 'cyl-top',
			type: 'rigidbody',
			name: 'CylTop',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'cylinder',
				position: [0, 1.4, 0],
				scale: 1,
				physics: { enabled: true, collider: 'cylinder', velocity: [0, -3, 0] }
			}
		};
		const cylBot: SceneNodeDescriptor = {
			id: 'cyl-bot',
			type: 'rigidbody',
			name: 'CylBot',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'cylinder',
				position: [0, 0, 0],
				scale: 1,
				physics: { enabled: true, collider: 'cylinder', bodyType: 'fixed' }
			}
		};
		world.step([cylTop, cylBot], 0.016, 0.3);
		expect(cylTop.props.physics!.velocity![1]).toBeGreaterThan(0);
	});

	it('solves multi-body distance/ball-socket joints and delegates to pluggable PhysicsBackend', () => {
		const world = new PhysicsWorld();
		world.configure({ gravity: [0, 0, 0], fluidEnabled: false });

		const bodyA: SceneNodeDescriptor = {
			id: 'j-a',
			type: 'rigidbody',
			name: 'JointBodyA',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'sphere',
				position: [-2, 0, 0],
				scale: 0.5,
				physics: { enabled: true, velocity: [0, 0, 0] }
			}
		};
		const bodyB: SceneNodeDescriptor = {
			id: 'j-b',
			type: 'rigidbody',
			name: 'JointBodyB',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'sphere',
				position: [2, 0, 0],
				scale: 0.5,
				physics: { enabled: true, velocity: [0, 0, 0] }
			}
		};

		const jId = world.addJoint({
			type: 'distance',
			bodyA: 'JointBodyA',
			bodyB: 'JointBodyB',
			restLength: 1.5,
			stiffness: 40
		});
		world.step([bodyA, bodyB], 0.02, 0.1);
		expect(bodyA.props.physics!.velocity![0]).toBeGreaterThan(0);
		expect(bodyB.props.physics!.velocity![0]).toBeLessThan(0);

		world.removeJoint(jId);
		expect(world.joints).toHaveLength(0);

		// Pluggable external WASM backend delegation
		const stepSpy = vi.fn();
		const impulseSpy = vi.fn();
		const disposeSpy = vi.fn();
		world.setBackend({
			id: 'rapier-wasm',
			step: stepSpy,
			applyImpulseAll: impulseSpy,
			dispose: disposeSpy
		});
		expect(world.activeBackendId).toBe('rapier-wasm');
		world.step([bodyA], 0.016, 0.2);
		world.applyImpulseAll([bodyA], 4.2);
		expect(stepSpy).toHaveBeenCalledOnce();
		expect(impulseSpy).toHaveBeenCalledWith([bodyA], 4.2);

		world.setBackend(null);
		expect(disposeSpy).toHaveBeenCalledOnce();
		expect(world.activeBackendId).toBe('ussg-builtin');
	});
});

describe('ResourceRegistry & FrameScheduler', () => {
	it('tracks allocations across node kinds including text/asset and disposes deterministically', () => {
		const reg = new ResourceRegistry();
		const mCount = reg.allocateForNode('mesh-1', 'mesh', 'babylon');
		const tCount = reg.allocateForNode('text-1', 'text', 'three');
		const aCount = reg.allocateForNode('asset-1', 'asset', 'pixi');

		expect(mCount).toBe(4);
		expect(tCount).toBe(3);
		expect(aCount).toBe(4);
		expect(reg.activeCount).toBe(11);

		const cleanupSpy = vi.fn();
		const freed = reg.disposeForNode('mesh-1', cleanupSpy, 'unmount');
		expect(freed).toBe(4);
		expect(cleanupSpy).toHaveBeenCalledOnce();
		expect(reg.disposedCount).toBe(4);
		expect(reg.activeCount).toBe(7);

		const reallocated: string[] = [];
		const hmrRecycled = reg.triggerSimulatedHmrReload((id) => reallocated.push(id));
		expect(hmrRecycled).toBe(7);
		expect(reallocated).toEqual(['text-1', 'asset-1']);
		expect(reg.hmrReloadCount).toBe(1);
	});

	it('executes FrameScheduler callbacks in priority order and supports unsubscribe', () => {
		const scheduler = new FrameScheduler();
		const order: string[] = [];

		const offLate = scheduler.register(() => order.push('hud'), 200);
		scheduler.register(() => order.push('physics'), -100);
		scheduler.register(() => order.push('user'), 0);

		scheduler.step(0.016, 1.0);
		expect(order).toEqual(['physics', 'user', 'hud']);

		order.length = 0;
		offLate();
		scheduler.step(0.016, 2.0);
		expect(order).toEqual(['physics', 'user']);
		expect(scheduler.taskCount).toBe(2);
	});
});

describe('Native Engine Runtimes & Hardware WebGPU Compute', () => {
	it('wires real Babylon runtime lifecycle & injectBabylonScene()', async () => {
		const renderSpy = vi.fn();
		const disposeSpy = vi.fn();

		class MockEngine {
			async initAsync() {}
			dispose = disposeSpy;
		}
		class MockScene {
			render = renderSpy;
			dispose = vi.fn();
		}

		const createdMeshes: Array<{ name: string; scene: unknown }> = [];
		const mockBabylon: BabylonRuntimeNamespace = {
			WebGPUEngine: Object.assign(MockEngine, { IsSupportedAsync: Promise.resolve(true) }),
			Scene: MockScene,
			MeshBuilder: {
				CreateBox(name, _opts, scene) {
					const handle = {
						name,
						position: { x: 0, y: 0, z: 0 },
						rotation: { x: 0, y: 0, z: 0 },
						scaling: { x: 1, y: 1, z: 1 },
						dispose: vi.fn()
					};
					createdMeshes.push({ name, scene });
					return handle;
				}
			}
		};

		const adapter = createBabylonAdapter({ runtime: mockBabylon });
		const root = await adapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		expect(root.nativeScene).toBeInstanceOf(MockScene);

		const desc: SceneNodeDescriptor = {
			id: 'b-1',
			type: 'mesh',
			name: 'BoxNode',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: { geometry: 'box', position: [1, 2, 3] }
		};
		desc.nativeHandle = adapter.createNode(root, desc);
		expect(createdMeshes).toHaveLength(1);
		expect(createdMeshes[0].scene).toBe(root.nativeScene);

		adapter.renderPass(root, [desc], 0.016, 0.5, { clear: true, passIndex: 0 });
		expect(renderSpy).toHaveBeenCalledOnce();

		adapter.destroyRoot(root);
		expect(disposeSpy).toHaveBeenCalledOnce();

		// Direct injectBabylonScene helper test
		const custom = injectBabylonScene(
			(n: string, s: unknown) => ({ n, s }),
			['Sphere'],
			'SCENE_CTX'
		);
		expect(custom).toEqual({ n: 'Sphere', s: 'SCENE_CTX' });
	});

	it('wires Pixi dual shader compiler and Three.js native scene disposal', async () => {
		const dual = createPixiDualShader(HOLOGRAM_SHADER);
		expect(dual.gpu.fragment.entryPoint).toBe('fs_main');
		expect(dual.gl.fragment).toBe(HOLOGRAM_SHADER.glsl);

		const pixiAddSpy = vi.fn();
		const mockPixi: PixiRuntimeNamespace = {
			Application: class {
				stage = { addChild: pixiAddSpy, removeChild: vi.fn() };
				async init() {}
				render = vi.fn();
				destroy = vi.fn();
			},
			Text: class {
				x = 0;
				y = 0;
			}
		};

		const pixiAdapter = createPixiAdapter({ runtime: mockPixi });
		const pixiRoot = await pixiAdapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		pixiAdapter.createNode(pixiRoot, {
			id: 'p-text',
			type: 'text',
			name: 'HUD Label',
			engine: 'pixi',
			parentId: null,
			resourceCount: 3,
			createdAt: 0,
			props: { text: 'USSG HUD', position: [10, 20, 0] }
		});
		expect(pixiAddSpy).toHaveBeenCalledOnce();
		pixiAdapter.destroyRoot(pixiRoot);

		const tsl = createThreeTslBinding(HOLOGRAM_SHADER, 'webgpu');
		expect(tsl.target).toBe('WGSL');

		const geomDispose = vi.fn();
		const matDispose = vi.fn();
		const sceneAdd = vi.fn();
		const sceneRemove = vi.fn();
		const mockThree: ThreeRuntimeNamespace = {
			WebGPURenderer: class {
				async init() {}
				render = vi.fn();
				dispose = vi.fn();
			},
			Scene: class {
				add = sceneAdd;
				remove = sceneRemove;
			},
			BoxGeometry: class {
				dispose = geomDispose;
			},
			MeshStandardMaterial: class {
				dispose = matDispose;
			},
			Mesh: class {
				position = { set: vi.fn() };
				rotation = { set: vi.fn() };
				scale = { set: vi.fn() };
			}
		};

		const threeAdapter = createThreeAdapter({ runtime: mockThree });
		const threeRoot = await threeAdapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		const meshDesc: SceneNodeDescriptor = {
			id: 't-mesh',
			type: 'mesh',
			name: 'ThreeCube',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: { geometry: 'box', position: [0, 1, 0], scale: 2 }
		};
		meshDesc.nativeHandle = threeAdapter.createNode(threeRoot, meshDesc);
		expect(sceneAdd).toHaveBeenCalledOnce();

		threeAdapter.disposeNode(threeRoot, meshDesc);
		expect(sceneRemove).toHaveBeenCalledOnce();
		expect(geomDispose).toHaveBeenCalledOnce();
		expect(matDispose).toHaveBeenCalledOnce();
		threeAdapter.destroyRoot(threeRoot);
	});

	it('dispatches hardware WebGPU compute pipelines and cleans up GPU buffers', () => {
		const destroyBuffer = vi.fn();
		const submit = vi.fn();
		const dispatchWorkgroups = vi.fn();

		const mockGpuDevice = {
			createShaderModule: vi.fn(() => ({ label: 'shader' })),
			createComputePipeline: vi.fn(() => ({ getBindGroupLayout: () => ({}) })),
			createBuffer: vi.fn(() => ({ destroy: destroyBuffer })),
			createBindGroup: vi.fn(() => ({})),
			createCommandEncoder: vi.fn(() => ({
				beginComputePass: () => ({
					setPipeline: vi.fn(),
					setBindGroup: vi.fn(),
					dispatchWorkgroups,
					end: vi.fn()
				}),
				finish: () => 'cmd-buf'
			})),
			queue: {
				writeBuffer: vi.fn(),
				submit
			}
		};

		expect(isHardwareGpuDevice(mockGpuDevice)).toBe(true);
		expect(isHardwareGpuDevice({ label: 'mock' })).toBe(false);

		const runner = new WebGPUComputeRunner();
		const ok = runner.dispatch(
			mockGpuDevice,
			'compute-1',
			'@compute @workgroup_size(64) fn cs_main() {}',
			8,
			512,
			1.2
		);
		expect(ok).toBe(true);
		expect(dispatchWorkgroups).toHaveBeenCalledWith(8);
		expect(submit).toHaveBeenCalledOnce();
		expect(runner.dispatchCount).toBe(1);

		runner.destroy();
		expect(destroyBuffer).toHaveBeenCalledTimes(2);
	});

	it('aligns BOIDS_COMPUTE_WGSL bindings with WebGPUComputeRunner and catches validation scopes', async () => {
		expect(BOIDS_COMPUTE_WGSL).toMatch(/@group\(0\)\s*@binding\(0\)\s*var<uniform>/);
		expect(BOIDS_COMPUTE_WGSL).toMatch(/@group\(0\)\s*@binding\(1\)\s*var<storage,\s*read_write>/);

		const pushErrorScope = vi.fn();
		const popErrorScope = vi.fn(async () => ({ message: 'mock validation error' }));
		const submit = vi.fn();
		const createBindGroup = vi.fn(() => 'mock-bg');
		const mockDeviceWithError = {
			createShaderModule: vi.fn(() => ({})),
			createComputePipeline: vi.fn(() => ({ getBindGroupLayout: vi.fn(() => 'layout-0') })),
			createBuffer: vi.fn(() => ({ destroy: vi.fn() })),
			createBindGroup,
			createCommandEncoder: vi.fn(() => ({
				beginComputePass: () => ({
					setPipeline: vi.fn(),
					setBindGroup: vi.fn(),
					dispatchWorkgroups: vi.fn(),
					end: vi.fn()
				}),
				finish: () => 'cmd'
			})),
			pushErrorScope,
			popErrorScope,
			queue: { writeBuffer: vi.fn(), submit }
		};

		const runner = new WebGPUComputeRunner();
		expect(
			runner.dispatch(mockDeviceWithError, 'compute-err', BOIDS_COMPUTE_WGSL, 4, 256, 0.5)
		).toBe(true);
		expect(pushErrorScope).toHaveBeenCalledWith('validation');
		expect(createBindGroup).toHaveBeenCalledWith(
			expect.objectContaining({
				entries: [expect.objectContaining({ binding: 0 }), expect.objectContaining({ binding: 1 })]
			})
		);

		// Once popErrorScope resolves with an error, subsequent frames stop submitting broken commands
		await Promise.resolve();
		expect(
			runner.dispatch(mockDeviceWithError, 'compute-err', BOIDS_COMPUTE_WGSL, 4, 256, 0.6)
		).toBe(false);
		expect(submit).toHaveBeenCalledTimes(1);
	});

	it('compiles native shaders, triggers GLTF/Assets loaders, and runs native raycasting', async () => {
		const shadersStore: Record<string, string> = {};
		const importMeshSpy = vi.fn(async () => ({ meshes: [] }));
		const babylonPickResult = { hit: true, pickedMesh: null as unknown, distance: 3.4 };

		const mockBabylon: BabylonRuntimeNamespace = {
			WebGPUEngine: Object.assign(
				class {
					async initAsync() {}
					dispose = vi.fn();
				},
				{ IsSupportedAsync: Promise.resolve(true) }
			),
			Scene: class {
				render = vi.fn();
				dispose = vi.fn();
				pick = () => babylonPickResult;
			},
			Effect: { ShadersStore: shadersStore },
			ShaderMaterial: class {
				dispose = vi.fn();
			},
			SceneLoader: { ImportMeshAsync: importMeshSpy },
			MeshBuilder: {
				CreateIcoSphere(name) {
					return { name, position: { x: 0, y: 0, z: 0 }, dispose: vi.fn() };
				}
			}
		};

		const bAdapter = createBabylonAdapter({ runtime: mockBabylon });
		const bRoot = await bAdapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		const bAsset: SceneNodeDescriptor = {
			id: 'b-asset',
			type: 'asset',
			name: 'ReactorGLB',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'icosahedron',
				assetKind: 'gltf',
				assetUrl: '/assets/models/core-reactor.glb',
				shader: HOLOGRAM_SHADER
			}
		};
		bAsset.nativeHandle = bAdapter.createNode(bRoot, bAsset);
		babylonPickResult.pickedMesh = bAsset.nativeHandle;

		expect(shadersStore['HologramScanlineFragmentShader']).toBe(HOLOGRAM_SHADER.wgsl);
		expect(importMeshSpy).toHaveBeenCalledWith(
			'',
			'/assets/models/',
			'core-reactor.glb',
			bRoot.nativeScene
		);
		const bHit = bAdapter.raycast(bRoot, [bAsset], 0, 0, 800, 600);
		expect(bHit?.node.id).toBe('b-asset');
		expect(bHit?.distance).toBe(3.4);
		bAdapter.destroyRoot(bRoot);

		// Pixi native Shader.from + Assets.load
		const shaderFromSpy = vi.fn(() => ({ resources: {} }));
		const assetsLoadSpy = vi.fn(async () => ({}));
		const pAdapter = createPixiAdapter({
			runtime: {
				Application: class {
					stage = { addChild: vi.fn() };
					async init() {}
				},
				Sprite: class {},
				Shader: { from: shaderFromSpy },
				Assets: { load: assetsLoadSpy }
			}
		});
		const pRoot = await pAdapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		pAdapter.createNode(pRoot, {
			id: 'p-asset',
			type: 'asset',
			name: 'Atlas',
			engine: 'pixi',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				assetKind: 'spritesheet',
				assetUrl: '/assets/hud/controls-v8.json',
				shader: HOLOGRAM_SHADER
			}
		});
		expect(shaderFromSpy).toHaveBeenCalledOnce();
		expect(assetsLoadSpy).toHaveBeenCalledWith('/assets/hud/controls-v8.json');

		// Three.js ShaderMaterial, GLTFLoader, and Raycaster
		const gltfLoadSpy = vi.fn(async () => ({ scene: {} }));
		let threeMeshHandle: unknown = null;
		const tAdapter = createThreeAdapter({
			runtime: {
				WebGPURenderer: class {
					async init() {}
				},
				Scene: class {
					children: unknown[] = [];
					add(o: unknown) {
						this.children.push(o);
					}
				},
				IcosahedronGeometry: class {},
				ShaderMaterial: class {},
				PerspectiveCamera: class {},
				Mesh: class {
					position = { set: vi.fn() };
					rotation = { set: vi.fn() };
					scale = { set: vi.fn() };
				},
				Vector2: class {},
				Raycaster: class {
					setFromCamera = vi.fn();
					intersectObjects = () => [{ object: threeMeshHandle, distance: 2.75 }];
				},
				GLTFLoader: class {
					loadAsync = gltfLoadSpy;
				}
			}
		});
		const tRoot = await tAdapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		const tCam: SceneNodeDescriptor = {
			id: 't-cam',
			type: 'camera',
			name: 'MainCam',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { fov: 48 }
		};
		tCam.nativeHandle = tAdapter.createNode(tRoot, tCam);
		const tAsset: SceneNodeDescriptor = {
			id: 't-asset',
			type: 'asset',
			name: 'ThreeGLB',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'icosahedron',
				assetKind: 'gltf',
				assetUrl: '/assets/models/core-reactor.glb',
				shader: HOLOGRAM_SHADER
			}
		};
		tAsset.nativeHandle = tAdapter.createNode(tRoot, tAsset);
		threeMeshHandle = tAsset.nativeHandle;
		expect(gltfLoadSpy).toHaveBeenCalledWith('/assets/models/core-reactor.glb');

		const tHit = tAdapter.raycast(tRoot, [tCam, tAsset], 0, 0, 800, 600);
		expect(tHit?.node.id).toBe('t-asset');
		expect(tHit?.distance).toBe(2.75);
		tAdapter.destroyRoot(tRoot);
	});
});

describe('SvelteKit Streaming Asset Pipeline & Threlte Codemod', () => {
	it('parses real GLB, HDRI, Spritesheet JSON, and WGSL static assets via fetchFn', async () => {
		const rootDir = resolve(process.cwd(), 'static');
		const glbBytes = readFileSync(resolve(rootDir, 'assets/models/core-reactor.glb'));
		const hdrBytes = readFileSync(resolve(rootDir, 'assets/env/nebula-2k.hdr'));
		const jsonBytes = readFileSync(resolve(rootDir, 'assets/hud/controls-v8.json'));
		const wgslBytes = readFileSync(resolve(rootDir, 'assets/shaders/boids-field.wgsl'));

		expect(parseAssetPayload('gltf', glbBytes).valid).toBe(true);
		expect(parseAssetPayload('gltf', glbBytes).summary).toContain('GLB v2');
		expect(parseAssetPayload('hdri', hdrBytes).summary).toBe('Radiance HDR (1024x512)');
		expect(parseAssetPayload('spritesheet', jsonBytes).summary).toBe('Spritesheet (3 frames)');
		expect(parseAssetPayload('wgsl', wgslBytes).summary).toBe('WGSL (1 entry point)');

		const files: Record<string, Uint8Array> = {
			'/assets/models/core-reactor.glb': glbBytes,
			'/assets/env/nebula-2k.hdr': hdrBytes,
			'/assets/hud/controls-v8.json': jsonBytes,
			'/assets/shaders/boids-field.wgsl': wgslBytes
		};

		const mockFetch = (async (url: string | URL | Request) => {
			const key = typeof url === 'string' ? url : url.toString();
			const bytes = files[key];
			return {
				ok: Boolean(bytes),
				status: bytes ? 200 : 404,
				headers: new Headers({ 'content-length': String(bytes?.byteLength ?? 0) }),
				arrayBuffer: async () =>
					bytes?.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
			} as Response;
		}) as unknown as typeof fetch;

		const manifest = [
			{ key: 'core-icosahedron', url: '/assets/models/core-reactor.glb', kind: 'gltf' as const },
			{ key: 'studio-hdri', url: '/assets/env/nebula-2k.hdr', kind: 'hdri' as const },
			{ key: 'pixi-hud-atlas', url: '/assets/hud/controls-v8.json', kind: 'spritesheet' as const },
			{ key: 'boids-compute', url: '/assets/shaders/boids-field.wgsl', kind: 'wgsl' as const }
		];

		const bundle = await preloadSceneAssets(manifest, {
			bundleId: 'test-bundle',
			fetchFn: mockFetch
		});
		expect(bundle.ssrReady).toBe(true);
		expect(bundle.items.every((item) => item.parsedMeta?.valid)).toBe(true);

		const store = createAssetStore();
		store.clearRouteCache();
		await store.streamLoad(manifest, 1, mockFetch);
		expect(store.ready).toBe(true);
		expect(store.progress).toBe(100);
		expect(store.assets[0].parsedMeta?.format).toBe('glTF 2.0 GLB');

		const ssr = serializeSceneForSSR([
			{ id: 'c1', type: 'camera', name: 'Cam', engine: 'babylon', position: [0, 1, 5] }
		]);
		expect(ssr.schema).toBe('ussg/v1');
		expect(ssr.ssrSafe).toBe(true);
		expect(ssr.nodeCount).toBe(1);
	});

	it('transforms legacy Threlte components into USSG Svelte 5 syntax', () => {
		const legacy = `<script lang="ts">
  import { Canvas, T, useTask } from '@threlte/core';
  import { interactivity } from '@threlte/extras';
  import { onDestroy } from 'svelte';
  interactivity();
  useTask(() => {});
  onDestroy(() => { mesh.dispose(); });
</script>
<Canvas>
  <T.PerspectiveCamera position={[0, 2, 5]} />
  <T.DirectionalLight intensity={1.2} />
  <T.Mesh on:click={() => {}}>
    <T.BoxGeometry />
    <T.MeshStandardMaterial color="#ff3e00" />
  </T.Mesh>
</Canvas>`;

		const res = migrateThrelteCode(legacy);
		expect(res.code).toContain('<Stage adapter={threeAdapter} backend="auto">');
		expect(res.code).toContain('<Camera type="orbit"');
		expect(res.code).toContain('<Light type="directional"');
		expect(res.code).toContain('<Mesh geometry="box" onclick={() => {}} color="#ff3e00" />');
		expect(res.code).toContain('useTick(() => {});');
		expect(res.code).not.toContain('onDestroy');
		expect(res.stats.eventsUpgraded).toBe(1);
		expect(res.stats.disposalsEliminated).toBeGreaterThanOrEqual(1);
	});
});

describe('Deeper Native Engine Parity (Babylon / Pixi / Three)', () => {
	it('handles Babylon ArcRotateCamera, lights, TransformNode hierarchy, PBR/Shader uTime, DynamicTexture Text, and resize', async () => {
		const shadersStore: Record<string, string> = {};
		const resizeSpy = vi.fn();
		const beginFrameSpy = vi.fn();
		const endFrameSpy = vi.fn();
		const renderSpy = vi.fn();
		const setFloatSpy = vi.fn();
		const dynamicFillTextSpy = vi.fn();
		const dynamicUpdateSpy = vi.fn();

		const mockBabylon: BabylonRuntimeNamespace = {
			Engine: class {
				beginFrame = beginFrameSpy;
				endFrame = endFrameSpy;
				resize = resizeSpy;
				dispose = vi.fn();
			},
			Scene: class {
				activeCamera: unknown = null;
				render = renderSpy;
				dispose = vi.fn();
				getEngine = () => ({ getDeltaTime: () => 16.67 });
			},
			Vector3: class {
				x: number;
				y: number;
				z: number;
				constructor(x = 0, y = 0, z = 0) {
					this.x = x;
					this.y = y;
					this.z = z;
				}
			},
			Color3: {
				FromHexString: (hex: string) => ({ hex })
			},
			Effect: { ShadersStore: shadersStore },
			ArcRotateCamera: class {
				[key: string]: unknown;
				alpha = 0;
				beta = 0;
				radius = 5;
				fov = 0.8;
				attachControl = vi.fn();
				dispose = vi.fn();
			},
			HemisphericLight: class {
				[key: string]: unknown;
				intensity = 1;
				dispose = vi.fn();
			},
			DirectionalLight: class {
				[key: string]: unknown;
				intensity = 1;
				dispose = vi.fn();
			},
			TransformNode: class {
				[key: string]: unknown;
				name: string;
				position = { x: 0, y: 0, z: 0 };
				parent: unknown = null;
				dispose = vi.fn();
				constructor(name: string) {
					this.name = name;
				}
			},
			PBRMaterial: class {
				[key: string]: unknown;
				metallic = 0;
				roughness = 0.5;
				dispose = vi.fn();
			},
			ShaderMaterial: class {
				[key: string]: unknown;
				setFloat = setFloatSpy;
				setVector3 = vi.fn();
				dispose = vi.fn();
			},
			DynamicTexture: class {
				hasAlpha = false;
				getContext = () =>
					({
						clearRect: vi.fn(),
						fillRect: vi.fn(),
						strokeRect: vi.fn(),
						fillText: dynamicFillTextSpy
					}) as unknown as CanvasRenderingContext2D;
				update = dynamicUpdateSpy;
				dispose = vi.fn();
			},
			StandardMaterial: class {
				[key: string]: unknown;
				diffuseTexture: unknown = null;
				emissiveTexture: unknown = null;
				disableLighting = false;
				backFaceCulling = true;
				dispose = vi.fn();
			},
			MeshBuilder: {
				CreatePlane(name) {
					return { name, billboardMode: 0, position: { x: 0, y: 0, z: 0 }, dispose: vi.fn() };
				},
				CreateIcoSphere(name) {
					return { name, position: { x: 0, y: 0, z: 0 }, dispose: vi.fn() };
				},
				CreateBox(name) {
					return {
						name,
						parent: null as unknown,
						position: { x: 0, y: 0, z: 0 },
						dispose: vi.fn()
					};
				}
			}
		};

		const adapter = createBabylonAdapter({ runtime: mockBabylon });
		const root = await adapter.createRoot(createMockCanvas(), { backend: 'webgl2' });

		const cam: SceneNodeDescriptor = {
			id: 'b-cam',
			type: 'camera',
			name: 'OrbitCam',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { cameraType: 'orbit', fov: 50 }
		};
		cam.nativeHandle = adapter.createNode(root, cam);
		expect((root.nativeScene as { activeCamera?: unknown }).activeCamera).toBe(cam.nativeHandle);

		const light: SceneNodeDescriptor = {
			id: 'b-light',
			type: 'light',
			name: 'Hemi',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { lightType: 'hemispheric', intensity: 1.25 }
		};
		light.nativeHandle = adapter.createNode(root, light);

		const group: SceneNodeDescriptor = {
			id: 'b-group',
			type: 'group',
			name: 'Cluster',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { position: [1, 2, 0] }
		};
		group.nativeHandle = adapter.createNode(root, group);

		const childMesh: SceneNodeDescriptor = {
			id: 'b-pbr',
			type: 'mesh',
			name: 'PBRBox',
			engine: 'babylon',
			parentId: 'b-group',
			resourceCount: 2,
			createdAt: 0,
			props: { geometry: 'box', metalness: 0.9, roughness: 0.15, color: '#38bdf8' }
		};
		childMesh.nativeHandle = adapter.createNode(root, childMesh);
		adapter.appendChild(root, 'b-group', 'b-pbr');
		expect((childMesh.nativeHandle as { parent?: unknown }).parent).toBe(group.nativeHandle);
		expect(
			(childMesh.nativeHandle as { material?: { metallic?: number } }).material?.metallic
		).toBe(0.9);

		const shaderMesh: SceneNodeDescriptor = {
			id: 'b-shader',
			type: 'mesh',
			name: 'HoloMesh',
			engine: 'babylon',
			parentId: null,
			resourceCount: 2,
			createdAt: 0,
			props: { geometry: 'icosahedron', shader: HOLOGRAM_SHADER }
		};
		shaderMesh.nativeHandle = adapter.createNode(root, shaderMesh);
		expect(shadersStore['HologramScanlineVertexShader']).toContain('gl_Position');

		const textNode: SceneNodeDescriptor = {
			id: 'b-text',
			type: 'text',
			name: 'Title',
			engine: 'babylon',
			parentId: null,
			resourceCount: 2,
			createdAt: 0,
			props: { text: 'Babylon Live', color: '#22d3ee', billboard: true }
		};
		textNode.nativeHandle = adapter.createNode(root, textNode);
		expect(dynamicFillTextSpy).toHaveBeenCalledWith('Babylon Live', 256, 68);
		expect(dynamicUpdateSpy).toHaveBeenCalledOnce();

		syncRootInteractiveState(root, { orbit: { yaw: 0.4, pitch: 0.25, distance: 7.5 } });
		adapter.renderPass(root, [cam, light, group, childMesh, shaderMesh, textNode], 0.016, 1.5, {
			clear: true,
			passIndex: 0
		});
		expect(setFloatSpy).toHaveBeenCalledWith('uTime', 1.5);
		expect(beginFrameSpy).toHaveBeenCalledOnce();
		expect(renderSpy).toHaveBeenCalledOnce();
		expect(endFrameSpy).toHaveBeenCalledOnce();
		expect((cam.nativeHandle as { radius?: number }).radius).toBe(7.5);

		adapter.removeChild(root, 'b-group', 'b-pbr');
		expect((childMesh.nativeHandle as { parent?: unknown }).parent).toBeNull();

		adapter.resize(root, 1280, 720, 1);
		expect(resizeSpy).toHaveBeenCalledOnce();
		adapter.destroyRoot(root);
	});

	it('handles Pixi Graphics/Text HUD sprites, Group hierarchy, Compute redraw, bounds raycast, and resize', async () => {
		const rendererResizeSpy = vi.fn();
		const stageAddSpy = vi.fn();
		const roundRectSpy = vi.fn();
		const circleSpy = vi.fn();

		class MockContainer {
			children: unknown[] = [];
			x = 0;
			y = 0;
			scale = { set: vi.fn() };
			alpha = 1;
			visible = true;
			addChild = vi.fn((child: unknown) => {
				this.children.push(child);
				return child;
			});
			removeChild = vi.fn((child: unknown) => {
				this.children = this.children.filter((c) => c !== child);
				return child;
			});
			destroy = vi.fn();
		}

		class MockGraphics extends MockContainer {
			clear = vi.fn(() => this);
			roundRect = (...args: unknown[]) => {
				roundRectSpy(...args);
				return this;
			};
			fill = vi.fn(() => this);
			stroke = vi.fn(() => this);
			circle = (...args: unknown[]) => {
				circleSpy(...args);
				return this;
			};
			getBounds = () => ({ x: 20, y: 80, width: 220, height: 64 });
		}

		const mockPixi: PixiRuntimeNamespace = {
			Application: class {
				stage = Object.assign(new MockContainer(), { addChild: stageAddSpy });
				renderer = { resize: rendererResizeSpy };
				render = vi.fn();
				destroy = vi.fn();
				async init() {}
			},
			Container: MockContainer,
			Graphics: MockGraphics,
			Text: class extends MockContainer {
				text = '';
			}
		};

		const adapter = createPixiAdapter({ runtime: mockPixi });
		const root = await adapter.createRoot(createMockCanvas(), { backend: 'webgl2' });

		const group: SceneNodeDescriptor = {
			id: 'p-group',
			type: 'group',
			name: 'HudLayer',
			engine: 'pixi',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { position: [10, 12, 0] }
		};
		group.nativeHandle = adapter.createNode(root, group);

		const sprite: SceneNodeDescriptor = {
			id: 'p-sprite',
			type: 'sprite',
			name: 'HudCard',
			engine: 'pixi',
			parentId: 'p-group',
			resourceCount: 2,
			createdAt: 0,
			props: { position: [20, 80, 0], size: [220, 64], text: 'Pixi Card', color: '#22d3ee' }
		};
		sprite.nativeHandle = adapter.createNode(root, sprite);
		adapter.appendChild(root, 'p-group', 'p-sprite');
		expect(roundRectSpy).toHaveBeenCalled();
		expect((group.nativeHandle as MockContainer).children).toContain(sprite.nativeHandle);

		const computeNode: SceneNodeDescriptor = {
			id: 'p-compute',
			type: 'compute',
			name: 'Boids',
			engine: 'pixi',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { particles: 24, color: '#22d3ee' }
		};
		computeNode.nativeHandle = adapter.createNode(root, computeNode);
		adapter.renderPass(root, [group, sprite, computeNode], 0.016, 0.8, {
			clear: true,
			passIndex: 0
		});
		expect(circleSpy).toHaveBeenCalled();

		// NDC coords corresponding to pixel ~(100, 100) inside sprite bounds (20..240, 80..144) on 800x600
		const hit = adapter.raycast(root, [sprite], -0.75, 0.666, 800, 600);
		expect(hit?.node.id).toBe('p-sprite');

		adapter.removeChild(root, 'p-group', 'p-sprite');
		expect((group.nativeHandle as MockContainer).children).not.toContain(sprite.nativeHandle);

		adapter.resize(root, 1024, 640, 1);
		expect(rendererResizeSpy).toHaveBeenCalledWith(1024, 640);
		adapter.destroyRoot(root);
	});

	it('handles Three Group hierarchy, PerspectiveCamera aspect/orbit, Points Compute, CanvasTexture Text, Asset loaders, and resize', async () => {
		const setSizeSpy = vi.fn();
		const renderSpy = vi.fn();
		const textureLoadSpy = vi.fn(async () => ({ dispose: vi.fn() }));
		const rgbeLoadSpy = vi.fn(async () => ({ mapping: 0, dispose: vi.fn() }));
		const updateProjectionSpy = vi.fn();

		class MockObject3D {
			[key: string]: unknown;
			children: unknown[] = [];
			parent: MockObject3D | null = null;
			position = { set: vi.fn() };
			rotation = { set: vi.fn() };
			scale = { set: vi.fn() };
			visible = true;
			add = vi.fn((child: unknown) => {
				(child as MockObject3D).parent = this;
				this.children.push(child);
			});
			remove = vi.fn((child: unknown) => {
				if ((child as MockObject3D).parent === this) (child as MockObject3D).parent = null;
				this.children = this.children.filter((c) => c !== child);
			});
		}

		const mockThree: ThreeRuntimeNamespace = {
			WebGLRenderer: class {
				info = { render: { calls: 7, triangles: 420 } };
				setSize = setSizeSpy;
				render = renderSpy;
				dispose = vi.fn();
			},
			Scene: class extends MockObject3D {
				environment: unknown = null;
			},
			Group: class extends MockObject3D {},
			PerspectiveCamera: class extends MockObject3D {
				isPerspectiveCamera = true;
				aspect = 1;
				lookAt = vi.fn();
				updateProjectionMatrix = updateProjectionSpy;
			},
			HemisphereLight: class extends MockObject3D {},
			MeshPhysicalMaterial: class {
				metalness = 0;
				roughness = 0.5;
				dispose = vi.fn();
			},
			ShaderMaterial: class {
				uniforms = { uTime: { value: 0 }, uShift: { value: 0 } };
				dispose = vi.fn();
			},
			IcosahedronGeometry: class {
				dispose = vi.fn();
			},
			Mesh: class extends MockObject3D {
				material: unknown;
				geometry: unknown;
				constructor(g?: unknown, m?: unknown) {
					super();
					this.geometry = g;
					this.material = m;
				}
			},
			BufferGeometry: class {
				attributes: Record<string, { array: Float32Array; needsUpdate?: boolean }> = {};
				setAttribute = (name: string, attr: unknown) => {
					this.attributes[name] = attr as { array: Float32Array; needsUpdate?: boolean };
				};
				getAttribute = (name: string) => this.attributes[name];
				dispose = vi.fn();
			},
			Float32BufferAttribute: class {
				array: number[] | Float32Array;
				needsUpdate = false;
				constructor(array: number[] | Float32Array) {
					this.array = array;
				}
			},
			PointsMaterial: class {
				dispose = vi.fn();
			},
			Points: class extends MockObject3D {
				geometry: unknown;
				constructor(g?: unknown) {
					super();
					this.geometry = g;
				}
			},
			CanvasTexture: class {
				dispose = vi.fn();
			},
			SpriteMaterial: class {
				dispose = vi.fn();
			},
			Sprite: class extends MockObject3D {},
			TextureLoader: class {
				loadAsync = textureLoadSpy;
			},
			RGBELoader: class {
				loadAsync = rgbeLoadSpy;
			}
		};

		const adapter = createThreeAdapter({ runtime: mockThree });
		const root = await adapter.createRoot(createMockCanvas(), { backend: 'webgl2' });

		const cam: SceneNodeDescriptor = {
			id: 't-cam',
			type: 'camera',
			name: 'Cam',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { cameraType: 'orbit', fov: 48 }
		};
		cam.nativeHandle = adapter.createNode(root, cam);

		const light: SceneNodeDescriptor = {
			id: 't-light',
			type: 'light',
			name: 'Hemi',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { lightType: 'hemispheric', intensity: 1.1 }
		};
		light.nativeHandle = adapter.createNode(root, light);

		const group: SceneNodeDescriptor = {
			id: 't-group',
			type: 'group',
			name: 'Cluster',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: {}
		};
		group.nativeHandle = adapter.createNode(root, group);

		const shaderMesh: SceneNodeDescriptor = {
			id: 't-mesh',
			type: 'mesh',
			name: 'HoloMesh',
			engine: 'three',
			parentId: 't-group',
			resourceCount: 2,
			createdAt: 0,
			props: { geometry: 'icosahedron', shader: HOLOGRAM_SHADER }
		};
		shaderMesh.nativeHandle = adapter.createNode(root, shaderMesh);
		adapter.appendChild(root, 't-group', 't-mesh');
		expect((group.nativeHandle as MockObject3D).children).toContain(shaderMesh.nativeHandle);

		const computeNode: SceneNodeDescriptor = {
			id: 't-compute',
			type: 'compute',
			name: 'Galaxy',
			engine: 'three',
			parentId: null,
			resourceCount: 2,
			createdAt: 0,
			props: { particles: 40, color: '#22d3ee' }
		};
		computeNode.nativeHandle = adapter.createNode(root, computeNode);

		const texAsset: SceneNodeDescriptor = {
			id: 't-tex',
			type: 'asset',
			name: 'Tex',
			engine: 'three',
			parentId: null,
			resourceCount: 2,
			createdAt: 0,
			props: { assetKind: 'texture', assetUrl: '/assets/tex.png', geometry: 'icosahedron' }
		};
		texAsset.nativeHandle = adapter.createNode(root, texAsset);
		expect(textureLoadSpy).toHaveBeenCalledWith('/assets/tex.png');

		const hdriAsset: SceneNodeDescriptor = {
			id: 't-hdr',
			type: 'asset',
			name: 'Env',
			engine: 'three',
			parentId: null,
			resourceCount: 2,
			createdAt: 0,
			props: { assetKind: 'hdri', assetUrl: '/assets/env/nebula-2k.hdr', geometry: 'icosahedron' }
		};
		hdriAsset.nativeHandle = adapter.createNode(root, hdriAsset);
		expect(rgbeLoadSpy).toHaveBeenCalledWith('/assets/env/nebula-2k.hdr');

		syncRootInteractiveState(root, { orbit: { yaw: 0.5, pitch: 0.3, distance: 6 } });
		const stats = adapter.renderPass(
			root,
			[cam, light, group, shaderMesh, computeNode, texAsset, hdriAsset],
			0.016,
			2.25,
			{ clear: true, passIndex: 0 }
		);
		expect(stats.drawCalls).toBe(7);
		expect(stats.triangles).toBe(420);
		expect(
			(shaderMesh.nativeHandle as { material?: { uniforms?: { uTime?: { value: number } } } })
				.material?.uniforms?.uTime?.value
		).toBe(2.25);
		expect(
			(
				computeNode.nativeHandle as {
					geometry?: { attributes?: { position?: { needsUpdate?: boolean } } };
				}
			).geometry?.attributes?.position?.needsUpdate
		).toBe(true);
		expect(renderSpy).toHaveBeenCalledOnce();

		adapter.resize(root, 1280, 640, 1);
		expect(setSizeSpy).toHaveBeenCalledWith(1280, 640, false);
		expect((cam.nativeHandle as { aspect: number }).aspect).toBe(2);
		expect(updateProjectionSpy).toHaveBeenCalled();

		adapter.removeChild(root, 't-group', 't-mesh');
		expect((group.nativeHandle as MockObject3D).children).not.toContain(shaderMesh.nativeHandle);
		adapter.destroyRoot(root);
	});

	it('wires Babylon Compute instances, ShadowGenerator, GLTF animations, Three AnimationMixer, and transparent Layer HUD init', async () => {
		const addShadowCasterSpy = vi.fn();
		const playAnimGroupSpy = vi.fn();
		const onLoadBabylonSpy = vi.fn();
		const setInstancePosSpy = vi.fn();

		const bAdapter = createBabylonAdapter({
			runtime: {
				Engine: class {
					beginFrame = vi.fn();
					endFrame = vi.fn();
					dispose = vi.fn();
				},
				Scene: class {
					render = vi.fn();
					dispose = vi.fn();
				},
				Vector3: class {
					constructor(
						public x = 0,
						public y = 0,
						public z = 0
					) {}
				},
				Color3: { FromHexString: (hex: string) => ({ hex }) },
				TransformNode: class {
					[key: string]: unknown;
					dispose = vi.fn();
				},
				StandardMaterial: class {
					[key: string]: unknown;
					dispose = vi.fn();
				},
				DirectionalLight: class {
					[key: string]: unknown;
					dispose = vi.fn();
				},
				ShadowGenerator: class {
					addShadowCaster = addShadowCasterSpy;
					dispose = vi.fn();
				},
				SceneLoader: {
					ImportMeshAsync: vi.fn(async () => ({
						meshes: [{ name: 'part', parent: null, receiveShadows: false }],
						animationGroups: [{ name: 'Spin', play: playAnimGroupSpy }]
					}))
				},
				MeshBuilder: {
					CreateSphere: () => ({
						isVisible: true,
						material: null,
						createInstance: () => ({
							parent: null,
							position: { x: 0, y: 0, z: 0, set: setInstancePosSpy },
							dispose: vi.fn()
						}),
						dispose: vi.fn()
					}),
					CreateBox: (name) => ({ name, parent: null, receiveShadows: false, dispose: vi.fn() })
				}
			}
		});

		const bRoot = await bAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		const bLight: SceneNodeDescriptor = {
			id: 'b-sun',
			type: 'light',
			name: 'Sun',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { lightType: 'directional', castShadow: true, shadowMapSize: 2048 }
		};
		bLight.nativeHandle = bAdapter.createNode(bRoot, bLight);

		const bCompute: SceneNodeDescriptor = {
			id: 'b-comp',
			type: 'compute',
			name: 'Galaxy',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { particles: 16, computeMode: 'galaxy', color: '#22d3ee' }
		};
		bCompute.nativeHandle = bAdapter.createNode(bRoot, bCompute);

		const bAsset: SceneNodeDescriptor = {
			id: 'b-gltf',
			type: 'asset',
			name: 'Reactor',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: {
				geometry: 'box',
				assetKey: 'reactor',
				assetKind: 'gltf',
				assetUrl: '/assets/models/core-reactor.glb',
				castShadow: true,
				receiveShadow: true,
				autoplay: true,
				onload: onLoadBabylonSpy
			}
		};
		bAsset.nativeHandle = bAdapter.createNode(bRoot, bAsset);
		await Promise.resolve();
		await Promise.resolve();

		expect(addShadowCasterSpy).toHaveBeenCalled();
		expect(playAnimGroupSpy).toHaveBeenCalledWith(true);
		expect(onLoadBabylonSpy).toHaveBeenCalledWith({
			key: 'reactor',
			url: '/assets/models/core-reactor.glb',
			animations: ['Spin'],
			meshes: 1
		});

		const bStats = bAdapter.renderPass(bRoot, [bLight, bCompute, bAsset], 0.016, 1.2, {
			clear: true,
			passIndex: 0
		});
		expect(bStats.computeParticles).toBe(16);
		expect(setInstancePosSpy).toHaveBeenCalled();
		bAdapter.destroyRoot(bRoot);

		// Three.js shadows + AnimationMixer + onload + Pixi transparent overlay Layer
		const mixerPlaySpy = vi.fn();
		const mixerUpdateSpy = vi.fn();
		const onLoadThreeSpy = vi.fn();
		const mapSizeSetSpy = vi.fn();
		const renderer = {
			shadowMap: { enabled: false },
			setSize: vi.fn(),
			render: vi.fn(),
			dispose: vi.fn()
		};
		class MockThreeObj {
			[key: string]: unknown;
			position = { set: vi.fn() };
			rotation = { set: vi.fn() };
			scale = { set: vi.fn() };
			add = vi.fn();
			remove = vi.fn();
		}

		const tAdapter = createThreeAdapter({
			runtime: {
				WebGLRenderer: class {
					shadowMap = renderer.shadowMap;
					setSize = renderer.setSize;
					render = renderer.render;
					dispose = renderer.dispose;
				},
				Scene: class extends MockThreeObj {
					children: unknown[] = [];
				},
				BoxGeometry: class {
					dispose = vi.fn();
				},
				MeshPhysicalMaterial: class {
					dispose = vi.fn();
				},
				Mesh: class extends MockThreeObj {},
				DirectionalLight: class extends MockThreeObj {
					castShadow = false;
					shadow = { mapSize: { set: mapSizeSetSpy } };
				},
				GLTFLoader: class {
					loadAsync = vi.fn(async () => ({
						scene: { traverse: vi.fn() },
						animations: [{ name: 'Idle' }]
					}));
				},
				AnimationMixer: class {
					clipAction = () => ({ play: mixerPlaySpy });
					update = mixerUpdateSpy;
				}
			}
		});

		const tRoot = await tAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		expect(renderer.shadowMap.enabled).toBe(true);

		const tLight: SceneNodeDescriptor = {
			id: 't-sun',
			type: 'light',
			name: 'Sun',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { lightType: 'directional', castShadow: true, shadowMapSize: 2048 }
		};
		tLight.nativeHandle = tAdapter.createNode(tRoot, tLight);
		expect((tLight.nativeHandle as { castShadow?: boolean }).castShadow).toBe(true);
		expect(mapSizeSetSpy).toHaveBeenCalledWith(2048, 2048);

		const tAsset: SceneNodeDescriptor = {
			id: 't-gltf',
			type: 'asset',
			name: 'ReactorThree',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: {
				geometry: 'box',
				assetKey: 'reactor-3',
				assetKind: 'gltf',
				assetUrl: '/assets/models/core-reactor.glb',
				castShadow: true,
				receiveShadow: true,
				animation: 'Idle',
				autoplay: true,
				onload: onLoadThreeSpy
			}
		};
		tAsset.nativeHandle = tAdapter.createNode(tRoot, tAsset);
		await Promise.resolve();
		await Promise.resolve();
		expect(mixerPlaySpy).toHaveBeenCalledOnce();
		expect(onLoadThreeSpy).toHaveBeenCalledWith({
			key: 'reactor-3',
			url: '/assets/models/core-reactor.glb',
			animations: ['Idle'],
			meshes: 1
		});

		tAdapter.renderPass(tRoot, [tLight, tAsset], 0.025, 1.0, { clear: true, passIndex: 0 });
		expect(mixerUpdateSpy).toHaveBeenCalledWith(0.025);
		tAdapter.destroyRoot(tRoot);

		// Pixi transparent overlay mode
		const pixiInitSpy = vi.fn(async () => undefined);
		const pOverlay = createPixiAdapter({
			runtime: {
				Application: class {
					stage = { addChild: vi.fn() };
					init = pixiInitSpy;
				}
			}
		});
		const pRoot = await pOverlay.createRoot(createMockCanvas(), {
			backend: 'webgl2',
			transparent: true
		});
		expect(pixiInitSpy).toHaveBeenCalledWith(expect.objectContaining({ backgroundAlpha: 0 }));
		pOverlay.destroyRoot(pRoot);
	});

	it('computes clamped orbit pan targets and syncs orbit.target to Babylon and Three cameras', async () => {
		const initial = {
			yaw: 0,
			pitch: 0,
			distance: 6,
			target: [0, 0, 0] as [number, number, number]
		};
		const pannedRight = panOrbitTarget(initial, 100, -50);
		expect(pannedRight[0]).toBeLessThan(0);
		expect(pannedRight[1]).toBeLessThan(0);

		const clamped = panOrbitTarget(
			{ yaw: -0.6, pitch: 0.2, distance: 6, target: [4.4, 4.4, 4.4] },
			-10000,
			10000
		);
		expect(clamped).toEqual([4.5, 4.5, 4.5]);

		const camTargetSetSpy = vi.fn();
		const bAdapter = createBabylonAdapter({
			runtime: {
				Engine: class {
					beginFrame = vi.fn();
					endFrame = vi.fn();
					dispose = vi.fn();
				},
				Scene: class {
					activeCamera: unknown = null;
					render = vi.fn();
					dispose = vi.fn();
				},
				Vector3: class {
					constructor(
						public x = 0,
						public y = 0,
						public z = 0
					) {}
				},
				ArcRotateCamera: class {
					[key: string]: unknown;
					alpha = 0;
					beta = 0;
					radius = 5;
					target = { x: 0, y: 0, z: 0, set: camTargetSetSpy };
					dispose = vi.fn();
				}
			}
		});
		const bRoot = await bAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		const bCam: SceneNodeDescriptor = {
			id: 'b-pan-cam',
			type: 'camera',
			name: 'Cam',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { cameraType: 'orbit' }
		};
		bCam.nativeHandle = bAdapter.createNode(bRoot, bCam);
		syncRootInteractiveState(bRoot, {
			orbit: { yaw: 0.4, pitch: 0.2, distance: 5.5, target: [1.2, -0.5, 0.8] }
		});
		bAdapter.renderPass(bRoot, [bCam], 0.016, 0.5, { clear: true, passIndex: 0 });
		expect(camTargetSetSpy).toHaveBeenCalledWith(1.2, -0.5, 0.8);
		bAdapter.destroyRoot(bRoot);

		const lookAtSpy = vi.fn();
		const tAdapter = createThreeAdapter({
			runtime: {
				WebGLRenderer: class {
					setSize = vi.fn();
					render = vi.fn();
					dispose = vi.fn();
				},
				Scene: class {
					children: unknown[] = [];
					add = vi.fn();
				},
				PerspectiveCamera: class {
					[key: string]: unknown;
					position = { set: vi.fn() };
					lookAt = lookAtSpy;
				}
			}
		});
		const tRoot = await tAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		const tCam: SceneNodeDescriptor = {
			id: 't-pan-cam',
			type: 'camera',
			name: 'Cam3',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { cameraType: 'orbit' }
		};
		tCam.nativeHandle = tAdapter.createNode(tRoot, tCam);
		syncRootInteractiveState(tRoot, {
			orbit: { yaw: 0, pitch: 0, distance: 5, target: [-0.6, 1.1, 0.4] }
		});
		tAdapter.renderPass(tRoot, [tCam], 0.016, 0.5, { clear: true, passIndex: 0 });
		expect(lookAtSpy).toHaveBeenCalledWith(-0.6, 1.1, 0.4);
		tAdapter.destroyRoot(tRoot);
	});

	it('wires ondrag projection helper, PBR texture maps, GPUDevice extraction, InstancedMesh, and compute buffer mirror', async () => {
		const dragged = dragOrbitPoint([0, 0, 0], { yaw: 0, pitch: 0, distance: 6 }, 100, -50, 6);
		expect(dragged[0]).toBeGreaterThan(0);
		expect(dragged[1]).toBeGreaterThan(0);

		const matrixOut = new Float32Array(16);
		writeMatrix4ColumnMajor(matrixOut, 0, [1.5, -2.5, 3.5], [0, 0, 0], 2);
		expect(matrixOut[0]).toBe(2);
		expect(matrixOut[5]).toBe(2);
		expect(matrixOut[10]).toBe(2);
		expect(matrixOut.slice(12, 15)).toEqual(new Float32Array([1.5, -2.5, 3.5]));

		// Hardware WebGPU compute readback mirror
		const rawMirror = new Float32Array(2 * 8);
		rawMirror[0] = 2.25;
		rawMirror[1] = 0.75;
		rawMirror[2] = -1.5;
		rawMirror[8] = -0.5;
		rawMirror[9] = 1.25;
		rawMirror[10] = 0.875;
		const stagingDestroy = vi.fn();
		const stagingBuffer = {
			destroy: stagingDestroy,
			mapAsync: vi.fn(async () => undefined),
			getMappedRange: vi.fn(() => rawMirror.buffer),
			unmap: vi.fn()
		};
		let bufSeq = 0;
		const gpuDeviceWithReadback = {
			createShaderModule: vi.fn(() => ({ label: 'compute' })),
			createComputePipeline: vi.fn(() => ({ getBindGroupLayout: () => ({}) })),
			createBuffer: vi.fn((desc: { label?: string }) => {
				if (desc.label?.startsWith('ussg-staging-')) return stagingBuffer;
				bufSeq += 1;
				return { destroy: vi.fn(), label: desc.label ?? `buf-${bufSeq}` };
			}),
			createBindGroup: vi.fn(() => ({})),
			createCommandEncoder: vi.fn(() => ({
				beginComputePass: () => ({
					setPipeline: vi.fn(),
					setBindGroup: vi.fn(),
					dispatchWorkgroups: vi.fn(),
					end: vi.fn()
				}),
				copyBufferToBuffer: vi.fn(),
				finish: () => 'cmd'
			})),
			queue: { writeBuffer: vi.fn(), submit: vi.fn() }
		};

		const runner = new WebGPUComputeRunner();
		expect(
			runner.dispatch(gpuDeviceWithReadback, 'gpu-node-1', BOIDS_COMPUTE_WGSL, 1, 2, 0.4)
		).toBe(true);
		await Promise.resolve();
		await Promise.resolve();
		const mirrored = getComputePositions('gpu-node-1');
		expect(mirrored).not.toBeNull();
		expect(Array.from(mirrored!)).toEqual([2.25, 0.75, -1.5, -0.5, 1.25, 0.875]);

		const instComputeNode: SceneNodeDescriptor = {
			id: 'inst-linked',
			type: 'instanced',
			name: 'InstLinked',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: { instanceCount: 2, computeSource: 'gpu-node-1' }
		};
		const computeDesc: SceneNodeDescriptor = {
			id: 'gpu-node-1',
			type: 'compute',
			name: 'GPUField',
			engine: 'three',
			parentId: null,
			resourceCount: 3,
			createdAt: 0,
			props: { particles: 2 }
		};
		const resolvedInst = resolveInstanceTransforms(
			instComputeNode,
			[computeDesc, instComputeNode],
			0
		);
		expect(resolvedInst.map((i) => i.position)).toEqual([
			[2.25, 0.75, -1.5],
			[-0.5, 1.25, 0.875]
		]);
		runner.destroy();
		expect(getComputePositions('gpu-node-1')).toBeNull();
		expect(stagingDestroy).toHaveBeenCalledOnce();

		// Three.js PBR maps, GPUDevice extraction, and InstancedMesh
		const loadedTextures: Array<{
			url: string;
			dispose: ReturnType<typeof vi.fn>;
			repeat: { set: ReturnType<typeof vi.fn> };
		}> = [];
		const setMatrixAtSpy = vi.fn();
		const threeBackendDevice = {
			createShaderModule: vi.fn(),
			createComputePipeline: vi.fn(),
			createCommandEncoder: vi.fn(),
			queue: { submit: vi.fn() }
		};
		const tAdapter = createThreeAdapter({
			runtime: {
				WebGPURenderer: class {
					backend = { device: threeBackendDevice };
					init = vi.fn(async () => undefined);
					setSize = vi.fn();
					render = vi.fn();
					dispose = vi.fn();
				},
				Scene: class {
					children: unknown[] = [];
					add = vi.fn((o: unknown) => this.children.push(o));
					remove = vi.fn();
				},
				BoxGeometry: class {
					dispose = vi.fn();
				},
				MeshStandardMaterial: class {
					[key: string]: unknown;
					dispose = vi.fn();
				},
				Mesh: class {
					[key: string]: unknown;
					position = { set: vi.fn() };
					rotation = { set: vi.fn() };
					scale = { set: vi.fn() };
					constructor(
						public geometry: unknown,
						public material: unknown
					) {}
				},
				InstancedMesh: class {
					[key: string]: unknown;
					count: number;
					instanceMatrix = { needsUpdate: false };
					position = { set: vi.fn() };
					rotation = { set: vi.fn() };
					scale = { set: vi.fn() };
					setMatrixAt = setMatrixAtSpy;
					dispose = vi.fn();
					constructor(
						public geometry: unknown,
						public material: unknown,
						count: number
					) {
						this.count = count;
					}
				},
				Matrix4: class {
					fromArray(arr: Float32Array | number[]) {
						return Array.from(arr);
					}
				},
				RepeatWrapping: 1000,
				TextureLoader: class {
					loadAsync = vi.fn(async (url: string) => {
						const tex = {
							url,
							repeat: { set: vi.fn() },
							dispose: vi.fn()
						};
						loadedTextures.push(tex);
						return tex;
					});
				}
			}
		});
		const tRoot = await tAdapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		expect(tRoot.sharedGpuDevice).toBe(threeBackendDevice);

		const pbrMesh: SceneNodeDescriptor = {
			id: 't-pbr',
			type: 'mesh',
			name: 'PbrCube',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'box',
				map: '/tex/albedo.png',
				normalMap: '/tex/normal.png',
				roughnessMap: '/tex/rough.png',
				aoMap: '/tex/ao.png',
				uvScale: [2, 3]
			}
		};
		pbrMesh.nativeHandle = tAdapter.createNode(tRoot, pbrMesh);
		await Promise.resolve();
		await Promise.resolve();
		const matObj = (pbrMesh.nativeHandle as { material: Record<string, unknown> }).material;
		expect(matObj.map).toBeDefined();
		expect(matObj.normalMap).toBeDefined();
		expect(matObj.roughnessMap).toBeDefined();
		expect(matObj.aoMap).toBeDefined();
		expect(loadedTextures[0]?.repeat.set).toHaveBeenCalledWith(2, 3);

		const instNode: SceneNodeDescriptor = {
			id: 't-inst',
			type: 'instanced',
			name: 'InstCubes',
			engine: 'three',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				instanceCount: 3,
				instances: [{ position: [1, 0, 0] }, { position: [0, 2, 0] }, { position: [0, 0, 3] }]
			}
		};
		instNode.nativeHandle = tAdapter.createNode(tRoot, instNode);
		expect(setMatrixAtSpy).toHaveBeenCalledTimes(3);
		tAdapter.destroyRoot(tRoot);
		expect(loadedTextures.every((t) => t.dispose.mock.calls.length === 1)).toBe(true);

		// Babylon.js PBR maps, _device extraction, and thinInstanceSetBuffer
		const thinBufferSpy = vi.fn();
		const babylonDevice = { label: 'BabylonRealWebGPUDevice' };
		const bTextures: Array<{
			url: string;
			uScale?: number;
			vScale?: number;
			dispose: ReturnType<typeof vi.fn>;
		}> = [];
		const bAdapter = createBabylonAdapter({
			runtime: {
				WebGPUEngine: class {
					_device = babylonDevice;
					initAsync = vi.fn(async () => undefined);
					beginFrame = vi.fn();
					endFrame = vi.fn();
					dispose = vi.fn();
				},
				Scene: class {
					render = vi.fn();
					dispose = vi.fn();
				},
				PBRMaterial: class {
					[key: string]: unknown;
					dispose = vi.fn();
				},
				Texture: class {
					url: string;
					uScale?: number;
					vScale?: number;
					dispose = vi.fn();
					constructor(url: string) {
						this.url = url;
						bTextures.push(this);
					}
				},
				MeshBuilder: {
					CreateBox: () => ({
						position: { x: 0, y: 0, z: 0 },
						rotation: { x: 0, y: 0, z: 0 },
						scaling: { x: 1, y: 1, z: 1 },
						thinInstanceSetBuffer: thinBufferSpy,
						dispose: vi.fn()
					})
				}
			}
		});
		const bRoot = await bAdapter.createRoot(createMockCanvas(), { backend: 'webgpu' });
		expect(bRoot.sharedGpuDevice).toBe(babylonDevice);

		const bInstNode: SceneNodeDescriptor = {
			id: 'b-inst',
			type: 'instanced',
			name: 'BabylonThinBatch',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'box',
				map: '/tex/albedo.png',
				normalMap: '/tex/normal.png',
				roughnessMap: '/tex/rough.png',
				aoMap: '/tex/ao.png',
				uvScale: [2, 2],
				instances: [{ position: [2, 1, -1] }, { position: [-1, 0, 2] }]
			}
		};
		bInstNode.nativeHandle = bAdapter.createNode(bRoot, bInstNode);
		const bMat = (bInstNode.nativeHandle as { material: Record<string, unknown> }).material;
		expect(bMat.albedoTexture).toBeDefined();
		expect(bMat.bumpTexture).toBeDefined();
		expect(bMat.metallicTexture).toBeDefined();
		expect(bMat.ambientTexture).toBeDefined();
		expect(bTextures[0]?.uScale).toBe(2);
		expect(thinBufferSpy).toHaveBeenCalledWith('matrix', expect.any(Float32Array), 16, false);
		bAdapter.destroyRoot(bRoot);
		expect(bTextures.every((t) => t.dispose.mock.calls.length === 1)).toBe(true);
	});

	it('creates a Rapier3D PhysicsBackend via svelte-brush/rapier and syncs bodies, joints, impulses, and disposal', async () => {
		const stepSpy = vi.fn();
		const freeSpy = vi.fn();
		const applyImpulseSpy = vi.fn();
		const createJointSpy = vi.fn(() => ({ id: 'joint-1' }));
		const removeJointSpy = vi.fn();
		const removeBodySpy = vi.fn();

		const createdBodies: Array<{
			translation: () => { x: number; y: number; z: number };
			rotation: () => { x: number; y: number; z: number; w: number };
			linvel: () => { x: number; y: number; z: number };
			applyImpulse: typeof applyImpulseSpy;
		}> = [];

		const mockRapier = {
			init: vi.fn(async () => undefined),
			World: class {
				timestep = 0.016;
				createRigidBody() {
					const b = {
						translation: () => ({ x: 1.5, y: 0.75, z: -0.5 }),
						rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
						linvel: () => ({ x: 0.2, y: -1.1, z: 0 }),
						applyImpulse: applyImpulseSpy
					};
					createdBodies.push(b);
					return b;
				}
				removeRigidBody = removeBodySpy;
				createCollider = vi.fn();
				createImpulseJoint = createJointSpy;
				removeImpulseJoint = removeJointSpy;
				step = stepSpy;
				free = freeSpy;
			},
			RigidBodyDesc: {
				dynamic: () => ({
					setTranslation: vi.fn(),
					setLinvel: vi.fn(),
					setAngvel: vi.fn(),
					setLinearDamping: vi.fn(),
					setAngularDamping: vi.fn()
				}),
				fixed: () => ({ setTranslation: vi.fn() }),
				kinematicPositionBased: () => ({ setTranslation: vi.fn() })
			},
			ColliderDesc: {
				ball: () => ({ setRestitution: vi.fn(), setFriction: vi.fn() }),
				cuboid: () => ({ setRestitution: vi.fn(), setFriction: vi.fn() }),
				cylinder: () => ({ setRestitution: vi.fn(), setFriction: vi.fn() })
			},
			JointData: {
				spherical: vi.fn(() => ({ kind: 'spherical' })),
				revolute: vi.fn(() => ({ kind: 'revolute' }))
			}
		};

		const backend = createRapierBackend({ runtime: mockRapier, floorY: -1.25 });
		expect(backend.id).toBe('rapier3d');
		await backend.init?.();
		expect(mockRapier.init).toHaveBeenCalledOnce();

		const bodyA: SceneNodeDescriptor = {
			id: 'rb-a',
			type: 'rigidbody',
			name: 'SphereA',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'sphere',
				position: [0, 2, 0],
				physics: { enabled: true, bodyType: 'dynamic', collider: 'sphere', velocity: [0, 0, 0] }
			}
		};
		const bodyB: SceneNodeDescriptor = {
			id: 'rb-b',
			type: 'rigidbody',
			name: 'BoxB',
			engine: 'babylon',
			parentId: null,
			resourceCount: 4,
			createdAt: 0,
			props: {
				geometry: 'box',
				position: [2, 2, 0],
				physics: { enabled: true, bodyType: 'dynamic', collider: 'box', velocity: [0, 0, 0] }
			}
		};

		backend.step(
			[bodyA, bodyB],
			[{ id: 'j-1', type: 'distance', bodyA: 'SphereA', bodyB: 'BoxB' }],
			0.016,
			0.1
		);
		expect(stepSpy).toHaveBeenCalledOnce();
		expect(createJointSpy).toHaveBeenCalledOnce();
		expect(bodyA.props.position).toEqual([1.5, 0.75, -0.5]);
		expect(bodyA.props.physics?.velocity).toEqual([0.2, -1.1, 0]);

		backend.applyImpulseAll?.([bodyA, bodyB], 4);
		expect(applyImpulseSpy).toHaveBeenCalledTimes(2);

		// Unmounting bodyB removes its Rapier body and joint cleanly
		backend.step([bodyA], [], 0.016, 0.2);
		expect(removeBodySpy).toHaveBeenCalledOnce();
		expect(removeJointSpy).toHaveBeenCalledOnce();

		backend.dispose?.();
		expect(freeSpy).toHaveBeenCalledOnce();
	});

	it('supports Layer 1 constructorArgs/nativeProps, Line, Environment toneMapping, Html projection, flyTo, and Scene JSON export', async () => {
		// 1. Camera flyTo & exportSceneJson
		const mockAdapter = createThreeAdapter();
		const ctrl = new StageController(mockAdapter);
		const prevYaw = ctrl.orbit.yaw;
		ctrl.flyTo({ yaw: 1.4, pitch: 0.5, distance: 4.2, target: [1, 0.5, -1], durationMs: 200 });
		ctrl.stepCameraTransition(0.1);
		expect(ctrl.orbit.yaw).toBeGreaterThan(prevYaw);
		ctrl.stepCameraTransition(0.2);
		expect(ctrl.orbit.yaw).toBeCloseTo(1.4, 3);
		expect(ctrl.orbit.distance).toBeCloseTo(4.2, 3);
		expect(ctrl.orbit.target).toEqual([1, 0.5, -1]);

		// 2. projectWorldToScreen & resolveNodeWorldPosition
		const parentNode: SceneNodeDescriptor = {
			id: 'grp-1',
			type: 'group',
			name: 'ParentGroup',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { position: [1, 0, 0] }
		};
		const childHtml: SceneNodeDescriptor = {
			id: 'html-1',
			type: 'html',
			name: 'Hotspot',
			engine: 'three',
			parentId: 'grp-1',
			resourceCount: 1,
			createdAt: 0,
			props: { position: [0, 1.5, 0] }
		};
		const nodeMap = new Map([
			[parentNode.id, parentNode],
			[childHtml.id, childHtml]
		]);
		expect(resolveNodeWorldPosition(childHtml, nodeMap, 0)).toEqual([1, 1.5, 0]);
		const projected = projectWorldToScreen([0, 0, 0], { yaw: 0, pitch: 0, distance: 6 }, 800, 600);
		expect(projected).not.toBeNull();
		expect(projected!.x).toBeCloseTo(400, 1);
		expect(projected!.y).toBeCloseTo(300, 1);

		const exported = JSON.parse(ctrl.exportSceneJson()) as { schema: string; engine: string };
		expect(exported.schema).toBe('ussg/v1');
		expect(exported.engine).toBe('three');

		// 3. Three.js Layer 1 constructorArgs + nativeProps, Line, and Environment toneMapping
		const spotCtorArgs: unknown[][] = [];
		const lineSpy = vi.fn();
		const rendererObj = {
			toneMapping: 0,
			toneMappingExposure: 1,
			setSize: vi.fn(),
			render: vi.fn(),
			dispose: vi.fn()
		};
		const tAdapter = createThreeAdapter({
			runtime: {
				ACESFilmicToneMapping: 4,
				NeutralToneMapping: 7,
				NoToneMapping: 0,
				WebGLRenderer: class {
					constructor() {
						return rendererObj;
					}
				},
				Scene: class {
					children: unknown[] = [];
					background: unknown = null;
					add = vi.fn();
				},
				Color: class {
					constructor(public c: string | number) {}
				},
				BufferGeometry: class {
					setAttribute = vi.fn();
					dispose = vi.fn();
				},
				Float32BufferAttribute: class {},
				LineBasicMaterial: class {
					dispose = vi.fn();
				},
				Line: class {
					position = { set: vi.fn() };
					rotation = { set: vi.fn() };
					scale = { set: vi.fn() };
					constructor(
						public geom: unknown,
						public mat: unknown
					) {
						lineSpy(geom, mat);
					}
				},
				SpotLight: class {
					penumbra = 0;
					position = { set: vi.fn() };
					rotation = { set: vi.fn() };
					scale = { set: vi.fn() };
					constructor(...args: unknown[]) {
						spotCtorArgs.push(args);
					}
				}
			}
		});
		const tRoot = await tAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		expect(rendererObj.toneMapping).toBe(4);

		const envNode: SceneNodeDescriptor = {
			id: 'env-1',
			type: 'environment',
			name: 'StudioEnv',
			engine: 'three',
			parentId: null,
			resourceCount: 3,
			createdAt: 0,
			props: { envPreset: 'night', toneMapping: 'neutral', exposure: 1.35 }
		};
		tAdapter.createNode(tRoot, envNode);
		expect(rendererObj.toneMapping).toBe(7);
		expect(rendererObj.toneMappingExposure).toBe(1.35);

		const spotNode: SceneNodeDescriptor = {
			id: 'spot-1',
			type: 'proxy',
			proxyClass: 'SpotLight',
			name: 'Spot',
			engine: 'three',
			parentId: null,
			resourceCount: 3,
			createdAt: 0,
			props: { constructorArgs: ['#ffffff', 2.5], nativeProps: { penumbra: 0.45 } }
		};
		spotNode.nativeHandle = tAdapter.createNode(tRoot, spotNode);
		expect(spotCtorArgs[0]).toEqual(['#ffffff', 2.5]);
		expect((spotNode.nativeHandle as { penumbra: number }).penumbra).toBe(0.45);

		const lineNode: SceneNodeDescriptor = {
			id: 'line-1',
			type: 'line',
			name: 'Path',
			engine: 'three',
			parentId: null,
			resourceCount: 3,
			createdAt: 0,
			props: {
				points: [
					[0, 0, 0],
					[1, 1, 0]
				],
				color: '#38bdf8'
			}
		};
		tAdapter.createNode(tRoot, lineNode);
		expect(lineSpy).toHaveBeenCalledOnce();
		tAdapter.destroyRoot(tRoot);
	});

	it('wires customGeometry buffers, procedural IBL, and Babylon DefaultRenderingPipeline bloom', async () => {
		const threeAttrs: Record<string, unknown> = {};
		let threeIndices: unknown = null;
		let computedThreeNormals = false;

		class MockBufferGeometry {
			setAttribute(name: string, attr: unknown) {
				threeAttrs[name] = attr;
			}
			setIndex(idx: unknown) {
				threeIndices = idx;
			}
			computeVertexNormals() {
				computedThreeNormals = true;
			}
			dispose = vi.fn();
		}

		const tAdapter = createThreeAdapter({
			runtime: {
				Scene: class {
					add = vi.fn();
					remove = vi.fn();
				},
				WebGLRenderer: class {
					setSize = vi.fn();
					render = vi.fn();
					dispose = vi.fn();
				},
				PerspectiveCamera: class {
					position = { set: vi.fn() };
					lookAt = vi.fn();
				},
				BufferGeometry: MockBufferGeometry,
				Float32BufferAttribute: class {
					constructor(
						public array: Float32Array | number[],
						public itemSize: number
					) {}
				},
				MeshStandardMaterial: class {
					dispose = vi.fn();
				},
				Mesh: class {
					constructor(
						public geometry: unknown,
						public material: unknown
					) {}
					dispose = vi.fn();
				}
			}
		});
		const tRoot = await tAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		tAdapter.createNode(tRoot, {
			id: 'custom-three',
			type: 'mesh',
			name: 'CustomPyramid',
			engine: 'three',
			parentId: null,
			resourceCount: 3,
			createdAt: 0,
			props: {
				customGeometry: {
					positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
					indices: [0, 1, 2]
				}
			}
		});
		expect(threeAttrs.position).toBeDefined();
		expect(threeIndices).toEqual([0, 1, 2]);
		expect(computedThreeNormals).toBe(true);
		tAdapter.destroyRoot(tRoot);

		const pipelineDispose = vi.fn();
		const envDispose = vi.fn();
		let babylonAppliedToMesh = false;
		let babylonPipelineConfig: { bloomEnabled?: boolean; bloomWeight?: number } = {};

		class MockBabylonPipeline {
			bloomEnabled = false;
			bloomThreshold = 0;
			bloomWeight = 0;
			fxaaEnabled = false;
			imageProcessingEnabled = false;
			dispose = pipelineDispose;
		}
		class MockBabylonPipelineFactory extends MockBabylonPipeline {
			constructor() {
				super();
				const inst = new MockBabylonPipeline();
				babylonPipelineConfig = inst;
				return inst;
			}
		}

		const bAdapter = createBabylonAdapter({
			runtime: {
				Engine: class {
					dispose = vi.fn();
				},
				Scene: class {
					cameras: unknown[] = [];
					render = vi.fn();
					dispose = vi.fn();
					createDefaultEnvironment() {
						return { dispose: envDispose };
					}
				},
				Mesh: class {
					dispose = vi.fn();
				},
				VertexData: Object.assign(
					class {
						positions?: number[] | Float32Array;
						indices?: number[] | Uint16Array | Uint32Array;
						normals?: number[] | Float32Array;
						applyToMesh() {
							babylonAppliedToMesh = true;
						}
					},
					{
						ComputeNormals: vi.fn()
					}
				),
				DefaultRenderingPipeline: MockBabylonPipelineFactory
			}
		});
		const bRoot = await bAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		const envHandle = bAdapter.createNode(bRoot, {
			id: 'b-env',
			type: 'environment',
			name: 'Env',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { envPreset: 'studio' }
		}) as { hasProceduralEnv?: boolean; dispose?: () => void };
		expect(envHandle.hasProceduralEnv).toBe(true);

		const ppHandle = bAdapter.createNode(bRoot, {
			id: 'b-pp',
			type: 'postprocess',
			name: 'PP',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { bloom: true, bloomIntensity: 0.72 }
		}) as { hasBloomPipeline?: boolean; dispose?: () => void };
		expect(ppHandle.hasBloomPipeline).toBe(true);
		expect(babylonPipelineConfig.bloomEnabled).toBe(true);
		expect(babylonPipelineConfig.bloomWeight).toBe(0.72);

		bAdapter.createNode(bRoot, {
			id: 'b-custom',
			type: 'mesh',
			name: 'CustomTri',
			engine: 'babylon',
			parentId: null,
			resourceCount: 2,
			createdAt: 0,
			props: {
				customGeometry: {
					positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
					indices: [0, 1, 2]
				}
			}
		});
		expect(babylonAppliedToMesh).toBe(true);

		envHandle.dispose?.();
		ppHandle.dispose?.();
		expect(envDispose).toHaveBeenCalledOnce();
		expect(pipelineDispose).toHaveBeenCalledOnce();
		bAdapter.destroyRoot(bRoot);
	});

	it('wires Three.js EffectComposer + UnrealBloomPass for <PostProcess bloom /> and disposes cleanly', async () => {
		const composerRenderSpy = vi.fn();
		const composerResizeSpy = vi.fn();
		const composerDisposeSpy = vi.fn();
		const bloomDisposeSpy = vi.fn();
		const addedPasses: unknown[] = [];

		const bloomAdapter = createThreeAdapter({
			runtime: {
				Scene: class {
					add = vi.fn();
					remove = vi.fn();
					children: unknown[] = [];
				},
				WebGLRenderer: class {
					setSize = vi.fn();
					render = vi.fn();
					dispose = vi.fn();
				},
				PerspectiveCamera: class {
					position = { set: vi.fn() };
					lookAt = vi.fn();
				},
				Vector2: class {
					constructor(
						public x: number,
						public y: number
					) {}
				},
				EffectComposer: class {
					addPass(p: unknown) {
						addedPasses.push(p);
					}
					setSize = composerResizeSpy;
					render = composerRenderSpy;
					dispose = composerDisposeSpy;
				},
				RenderPass: class {
					constructor(
						public scene: unknown,
						public camera: unknown
					) {}
				},
				UnrealBloomPass: class {
					constructor(
						public res: unknown,
						public strength: number,
						public radius: number,
						public threshold: number
					) {}
					dispose = bloomDisposeSpy;
				}
			}
		});

		const root = await bloomAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		const camNode: SceneNodeDescriptor = {
			id: 'cam-bloom',
			type: 'camera',
			name: 'Cam',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { cameraType: 'orbit', fov: 48 }
		};
		camNode.nativeHandle = bloomAdapter.createNode(root, camNode);

		const ppNode: SceneNodeDescriptor = {
			id: 'pp-bloom',
			type: 'postprocess',
			name: 'PostProcess',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { bloom: true, bloomIntensity: 0.85, bloomThreshold: 0.45 }
		};
		const ppHandle = bloomAdapter.createNode(root, ppNode) as { dispose?: () => void };

		bloomAdapter.renderPass(root, [camNode, ppNode], 0.016, 0.5, {
			clear: true,
			passIndex: 0
		});
		expect(addedPasses.length).toBe(2);
		expect(composerRenderSpy).toHaveBeenCalledOnce();

		bloomAdapter.resize?.(root, 1024, 768, 1);
		expect(composerResizeSpy).toHaveBeenCalledWith(1024, 768);

		ppHandle.dispose?.();
		expect(bloomDisposeSpy).toHaveBeenCalledOnce();
		expect(composerDisposeSpy).toHaveBeenCalledOnce();
		bloomAdapter.destroyRoot(root);
	});

	it('supports createSpring3D, focusNode, importSceneJson, reducedMotion, and <Grid>', async () => {
		// 1. createSpring3D convergence + snap
		const spring = createSpring3D([0, 0, 0], { stiffness: 160, damping: 16 });
		spring.setTarget([2, -1, 4]);
		for (let i = 0; i < 120; i++) {
			spring.step(0.016);
		}
		expect(spring.value[0]).toBeCloseTo(2, 1);
		expect(spring.value[1]).toBeCloseTo(-1, 1);
		expect(spring.value[2]).toBeCloseTo(4, 1);
		spring.snap([0, 0, 0]);
		expect(spring.value).toEqual([0, 0, 0]);

		// 2. StageController.focusNode, importSceneJson, and reducedMotion
		const mockAdapter = createThreeAdapter();
		const stage = new StageController(mockAdapter);
		const nodeId = stage.registerNode({
			type: 'mesh',
			name: 'TargetCrystal',
			engine: 'three',
			parentId: null,
			props: { position: [2, 1, -1], scale: 1.5, color: '#38bdf8' }
		});
		expect(stage.focusNode('TargetCrystal')).toBe(true);
		expect(stage.focusNode('MissingNode')).toBe(false);
		stage.stepCameraTransition(1.0);
		expect(stage.orbit.target).toEqual([2, 1, -1]);

		const exported = stage.exportSceneJson();
		const parsed = JSON.parse(exported) as {
			nodes: Array<{ id: string; name: string; props: Record<string, unknown> }>;
		};
		parsed.nodes[0].name = 'RenamedCrystal';
		parsed.nodes[0].props.color = '#f472b6';
		parsed.nodes[0].props.position = [0, 3, 0];
		const importRes = stage.importSceneJson(JSON.stringify(parsed));
		expect(importRes.updated).toBe(1);
		expect(importRes.errors).toEqual([]);
		expect(stage.nodes.get(nodeId)?.name).toBe('RenamedCrystal');
		expect(stage.nodes.get(nodeId)?.props.color).toBe('#f472b6');
		expect(stage.nodes.get(nodeId)?.props.position).toEqual([0, 3, 0]);

		const badRes = stage.importSceneJson('{invalid');
		expect(badRes.updated).toBe(0);
		expect(badRes.errors.length).toBeGreaterThan(0);

		stage.cameraConfig.autoOrbit = true;
		stage.reducedMotion = true;
		const yawBefore = stage.orbit.yaw;
		stage.stepCameraTransition(0.5);
		expect(stage.orbit.yaw).toBe(yawBefore);

		// 3. <Grid> in Three.js and Babylon.js mock runtimes
		const gridHelperSpy = vi.fn();
		const tGridAdapter = createThreeAdapter({
			runtime: {
				Scene: class {
					add = vi.fn();
					remove = vi.fn();
				},
				WebGLRenderer: class {
					setSize = vi.fn();
					render = vi.fn();
					dispose = vi.fn();
				},
				PerspectiveCamera: class {
					position = { set: vi.fn() };
					lookAt = vi.fn();
				},
				GridHelper: class {
					position = { set: vi.fn() };
					dispose = vi.fn();
					constructor(size?: number, divs?: number) {
						gridHelperSpy(size, divs);
					}
				}
			}
		});
		const tRoot = await tGridAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		tGridAdapter.createNode(tRoot, {
			id: 'g-1',
			type: 'grid',
			name: 'RefGrid',
			engine: 'three',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { gridSize: 10, gridDivisions: 10, position: [0, -1, 0] }
		});
		expect(gridHelperSpy).toHaveBeenCalledWith(10, 10);
		tGridAdapter.destroyRoot(tRoot);

		let lineSystemCalls = 0;
		const bGridAdapter = createBabylonAdapter({
			runtime: {
				Engine: class {
					dispose = vi.fn();
				},
				Scene: class {
					render = vi.fn();
					dispose = vi.fn();
				},
				Vector3: class {
					constructor(
						public x: number,
						public y: number,
						public z: number
					) {}
				},
				MeshBuilder: {
					CreateLineSystem() {
						lineSystemCalls += 1;
						return { dispose: vi.fn() };
					}
				}
			}
		});
		const bRoot = await bGridAdapter.createRoot(createMockCanvas(), { backend: 'webgl2' });
		bGridAdapter.createNode(bRoot, {
			id: 'g-2',
			type: 'grid',
			name: 'BabylonGrid',
			engine: 'babylon',
			parentId: null,
			resourceCount: 1,
			createdAt: 0,
			props: { gridSize: 8, gridDivisions: 4 }
		});
		expect(lineSystemCalls).toBe(1);
		bGridAdapter.destroyRoot(bRoot);
	});
});
