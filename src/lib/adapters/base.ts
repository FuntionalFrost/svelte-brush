import { isHardwareGpuDevice, WebGPUComputeRunner } from '../core/compute-gpu.js';
import {
	raycast2DSprites,
	raycast3DMeshes,
	renderUnifiedScene,
	type CanvasRenderContextState,
	type FluidOverlayState
} from '../core/renderer-engine.js';
import { BOIDS_COMPUTE_WGSL } from '../core/shader.js';
import type {
	AdapterRootHandle,
	BackendPreference,
	EngineId,
	PhysicsJointConfig,
	RaycastHit,
	RenderAdapter,
	RenderPassStats,
	ResolvedBackend,
	SceneNodeDescriptor
} from '../core/types.js';

export interface EngineAdapterConfig {
	id: EngineId;
	label: string;
	version: string;
	dimension: '2d' | '3d' | 'hybrid';
	initSnippet: string;
	defaultPassMode: '2d' | '3d' | 'all';
	onCreateRoot?: (
		canvas: HTMLCanvasElement,
		backend: ResolvedBackend,
		sharedGpuDevice: unknown,
		transparent?: boolean
	) => Promise<{
		nativeEngine?: unknown;
		nativeScene?: unknown;
		resolvedBackend?: ResolvedBackend;
		sharedGpuDevice?: unknown;
	}>;
	onDestroyRoot?: (root: AdapterRootHandle) => void;
	onCreateNode?: (root: AdapterRootHandle, descriptor: SceneNodeDescriptor) => unknown;
	onAttachChild?: (
		root: AdapterRootHandle,
		parentHandle: unknown,
		childHandle: unknown,
		parentId: string | null,
		childId: string
	) => void;
	onDetachChild?: (
		root: AdapterRootHandle,
		parentHandle: unknown,
		childHandle: unknown,
		parentId: string | null,
		childId: string
	) => void;
	onUpdateProp?: (
		root: AdapterRootHandle,
		node: SceneNodeDescriptor,
		key: string,
		value: unknown
	) => void;
	onResize?: (root: AdapterRootHandle, width: number, height: number, dpr: number) => void;
	onRenderFrame?: (
		root: AdapterRootHandle,
		nodes: SceneNodeDescriptor[],
		elapsed: number,
		dt: number,
		orbit: CanvasRenderContextState['orbit']
	) => Partial<RenderPassStats> | void;
	onRaycast?: (
		root: AdapterRootHandle,
		nodes: SceneNodeDescriptor[],
		normX: number,
		normY: number,
		width: number,
		height: number
	) => RaycastHit | null;
}

const DEFAULT_ORBIT: CanvasRenderContextState['orbit'] = {
	yaw: 0.52,
	pitch: 0.32,
	distance: 6.4,
	target: [0, 0, 0]
};

const ROOT_CONTEXT_MAP = new WeakMap<AdapterRootHandle, CanvasRenderContextState>();

export function getRootCanvasState(root: AdapterRootHandle): CanvasRenderContextState | undefined {
	return ROOT_CONTEXT_MAP.get(root);
}

export function syncRootInteractiveState(
	root: AdapterRootHandle,
	patch: {
		hoveredNodeId?: string | null;
		selectedNodeId?: string | null;
		orbit?: Partial<CanvasRenderContextState['orbit']>;
		fluidOverlay?: FluidOverlayState;
		joints?: PhysicsJointConfig[];
	}
): void {
	const state = ROOT_CONTEXT_MAP.get(root);
	if (!state) return;
	if (patch.hoveredNodeId !== undefined) state.hoveredNodeId = patch.hoveredNodeId;
	if (patch.selectedNodeId !== undefined) state.selectedNodeId = patch.selectedNodeId;
	if (patch.orbit) {
		state.orbit = { ...state.orbit, ...patch.orbit };
	}
	if (patch.fluidOverlay !== undefined) {
		state.fluidOverlay = patch.fluidOverlay;
	}
	if (patch.joints !== undefined) {
		state.joints = patch.joints;
	}
}

/**
 * Shared adapter factory backing Babylon.js 9.0+, PixiJS v8.23+, and Three.js adapters.
 * Unifies canvas sizing, WebGPU/WebGL2 root tracking, hardware WGSL compute dispatch,
 * multi-pass rendering, and 2D/3D raycasting.
 */
export function createBaseAdapter(config: EngineAdapterConfig): RenderAdapter {
	let elapsedTracker = 0;
	const computeRunner = new WebGPUComputeRunner();
	const nodeHandlesByRoot = new WeakMap<AdapterRootHandle, Map<string, unknown>>();

	const getHandlesMap = (root: AdapterRootHandle): Map<string, unknown> => {
		let map = nodeHandlesByRoot.get(root);
		if (!map) {
			map = new Map();
			nodeHandlesByRoot.set(root, map);
		}
		return map;
	};

	return {
		id: config.id,
		label: config.label,
		version: config.version,
		dimension: config.dimension,
		initSnippet: config.initSnippet,

		async createRoot(
			canvas: HTMLCanvasElement,
			options: { backend: BackendPreference; sharedGpuDevice?: unknown; transparent?: boolean }
		): Promise<AdapterRootHandle> {
			const initialBackend: ResolvedBackend = options.backend === 'webgl2' ? 'webgl2' : 'webgpu';
			const sharedGpuDevice =
				options.sharedGpuDevice ??
				(initialBackend === 'webgpu'
					? { label: `${config.id}:SharedGPUDevice`, vendor: 'USSG-WebGPU' }
					: null);

			const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
			const rect = canvas.getBoundingClientRect();
			const width = Math.max(300, Math.round(rect.width || canvas.clientWidth || 720));
			const height = Math.max(240, Math.round(rect.height || canvas.clientHeight || 480));

			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);

			const hooks = config.onCreateRoot
				? await config.onCreateRoot(canvas, initialBackend, sharedGpuDevice, options.transparent)
				: {};

			const resolvedBackend = hooks.resolvedBackend ?? initialBackend;

			const handle: AdapterRootHandle = {
				engineId: config.id,
				backend: resolvedBackend,
				canvas,
				sharedGpuDevice: hooks.sharedGpuDevice ?? sharedGpuDevice,
				nativeEngine: hooks.nativeEngine,
				nativeScene: hooks.nativeScene
			};

			// Only request 2D software canvas context when native 3D WebGPU/WebGL engine isn't owning the canvas
			const nativeOwnsCanvas =
				typeof hooks.nativeScene === 'object' &&
				hooks.nativeScene !== null &&
				('render' in hooks.nativeScene ||
					'addChild' in hooks.nativeScene ||
					'add' in hooks.nativeScene);

			ROOT_CONTEXT_MAP.set(handle, {
				canvas,
				ctx: nativeOwnsCanvas ? null : canvas.getContext('2d'),
				width,
				height,
				dpr,
				orbit: { ...DEFAULT_ORBIT },
				hoveredNodeId: null,
				selectedNodeId: null,
				backend: resolvedBackend,
				engineId: config.id
			});

			return handle;
		},

		createNode(root: AdapterRootHandle, descriptor: SceneNodeDescriptor): unknown {
			const created = config.onCreateNode
				? config.onCreateNode(root, descriptor)
				: {
						engine: config.id,
						id: descriptor.id,
						kind: descriptor.type,
						className: descriptor.proxyClass ?? descriptor.type
					};
			getHandlesMap(root).set(descriptor.id, created);
			return created;
		},

		appendChild(root: AdapterRootHandle, parentId: string | null, childId: string): void {
			if (!config.onAttachChild) return;
			const handles = getHandlesMap(root);
			const parentHandle = parentId ? handles.get(parentId) : undefined;
			const childHandle = handles.get(childId);
			if (childHandle !== undefined) {
				config.onAttachChild(root, parentHandle, childHandle, parentId, childId);
			}
		},

		removeChild(root: AdapterRootHandle, parentId: string | null, childId: string): void {
			if (!config.onDetachChild) return;
			const handles = getHandlesMap(root);
			const parentHandle = parentId ? handles.get(parentId) : undefined;
			const childHandle = handles.get(childId);
			if (childHandle !== undefined) {
				config.onDetachChild(root, parentHandle, childHandle, parentId, childId);
			}
		},

		updateProp(
			root: AdapterRootHandle,
			node: SceneNodeDescriptor,
			key: string,
			value: unknown
		): void {
			(node.props as Record<string, unknown>)[key] = value;
			config.onUpdateProp?.(root, node, key, value);
		},

		disposeNode(root: AdapterRootHandle, node: SceneNodeDescriptor): number {
			if (node.type === 'compute') {
				computeRunner.disposeNode(node.id);
			}
			getHandlesMap(root).delete(node.id);
			const handle = node.nativeHandle as
				{ dispose?: () => void; destroy?: (opts?: unknown) => void } | undefined;
			if (handle?.dispose) handle.dispose();
			if (handle?.destroy) handle.destroy();
			return node.resourceCount;
		},

		renderPass(
			root: AdapterRootHandle,
			nodes: Iterable<SceneNodeDescriptor>,
			dt: number,
			elapsed: number,
			options: { clear: boolean; passIndex: number }
		): RenderPassStats {
			elapsedTracker = elapsed;
			const allNodes = Array.from(nodes);

			// Execute hardware WGSL compute dispatches when a real WebGPU GPUDevice is attached
			if (root.backend === 'webgpu' && isHardwareGpuDevice(root.sharedGpuDevice)) {
				for (const n of allNodes) {
					if (n.type !== 'compute' || n.props.visible === false) continue;
					const particles = n.props.particles ?? 420;
					const workgroups = n.props.workgroups ?? Math.ceil(particles / 64);
					computeRunner.dispatch(
						root.sharedGpuDevice,
						n.id,
						n.props.wgsl ?? BOIDS_COMPUTE_WGSL,
						workgroups,
						particles,
						elapsed
					);
				}
			}

			const state = ROOT_CONTEXT_MAP.get(root);
			const nativeStats = config.onRenderFrame?.(
				root,
				allNodes,
				elapsed,
				dt,
				state?.orbit ?? DEFAULT_ORBIT
			);

			if (!state) {
				return {
					drawCalls: nativeStats?.drawCalls ?? 0,
					triangles: nativeStats?.triangles ?? 0,
					sprites2D: nativeStats?.sprites2D ?? 0,
					computeWorkgroups: nativeStats?.computeWorkgroups ?? 0,
					computeParticles: nativeStats?.computeParticles ?? 0
				};
			}

			if (!state.ctx) {
				return {
					drawCalls: nativeStats?.drawCalls ?? Math.max(1, allNodes.length),
					triangles: nativeStats?.triangles ?? 0,
					sprites2D: nativeStats?.sprites2D ?? 0,
					computeWorkgroups: nativeStats?.computeWorkgroups ?? 0,
					computeParticles: nativeStats?.computeParticles ?? 0
				};
			}

			const passMode =
				options.passIndex > 0 && config.id === 'pixi' ? '2d' : config.defaultPassMode;

			return renderUnifiedScene(state, allNodes, elapsed, {
				clear: options.clear,
				passMode
			});
		},

		raycast(
			root: AdapterRootHandle,
			nodes: Iterable<SceneNodeDescriptor>,
			normX: number,
			normY: number,
			width: number,
			height: number
		): RaycastHit | null {
			const state = ROOT_CONTEXT_MAP.get(root);
			const allNodes = Array.from(nodes);
			const pixelX = ((normX + 1) / 2) * width;
			const pixelY = ((1 - normY) / 2) * height;

			const hit2D = raycast2DSprites(allNodes, pixelX, pixelY, width, height);
			if (hit2D) return hit2D;

			if (config.onRaycast) {
				const nativeHit = config.onRaycast(root, allNodes, normX, normY, width, height);
				if (nativeHit) return nativeHit;
			}

			if (!state) return null;
			return raycast3DMeshes(allNodes, pixelX, pixelY, width, height, state.orbit, elapsedTracker);
		},

		resize(root: AdapterRootHandle, width: number, height: number, dpr: number): void {
			const state = ROOT_CONTEXT_MAP.get(root);
			if (!state) return;
			state.width = Math.max(200, width);
			state.height = Math.max(180, height);
			state.dpr = dpr;
			root.canvas.width = Math.round(state.width * dpr);
			root.canvas.height = Math.round(state.height * dpr);
			config.onResize?.(root, state.width, state.height, dpr);
		},

		destroyRoot(root: AdapterRootHandle): void {
			computeRunner.destroy();
			config.onDestroyRoot?.(root);
			const nativeScene = root.nativeScene as { dispose?: () => void } | undefined;
			if (nativeScene?.dispose) nativeScene.dispose();
			const native = root.nativeEngine as
				{ dispose?: () => void; destroy?: () => void } | undefined;
			if (native?.dispose) native.dispose();
			if (native?.destroy) native.destroy();
			ROOT_CONTEXT_MAP.delete(root);
		}
	};
}
