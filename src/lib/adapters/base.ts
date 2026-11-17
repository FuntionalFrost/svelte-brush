import {
	raycast2DSprites,
	raycast3DMeshes,
	renderUnifiedScene,
	type CanvasRenderContextState,
	type FluidOverlayState
} from '../core/renderer-engine.js';
import type {
	AdapterRootHandle,
	BackendPreference,
	EngineId,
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
		sharedGpuDevice: unknown
	) => Promise<{ nativeEngine?: unknown; nativeScene?: unknown }>;
	onCreateNode?: (root: AdapterRootHandle, descriptor: SceneNodeDescriptor) => unknown;
}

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
}

/**
 * Shared adapter factory backing Babylon.js 9.0+, PixiJS v8.23+, and Three.js adapters.
 * Unifies canvas sizing, WebGPU/WebGL2 root tracking, multi-pass rendering, and 2D/3D raycasting.
 */
export function createBaseAdapter(config: EngineAdapterConfig): RenderAdapter {
	let elapsedTracker = 0;

	return {
		id: config.id,
		label: config.label,
		version: config.version,
		dimension: config.dimension,
		initSnippet: config.initSnippet,

		async createRoot(
			canvas: HTMLCanvasElement,
			options: { backend: BackendPreference; sharedGpuDevice?: unknown }
		): Promise<AdapterRootHandle> {
			const resolvedBackend: ResolvedBackend = options.backend === 'webgl2' ? 'webgl2' : 'webgpu';
			const sharedGpuDevice =
				options.sharedGpuDevice ??
				(resolvedBackend === 'webgpu'
					? { label: `${config.id}:SharedGPUDevice`, vendor: 'USSG-WebGPU' }
					: null);

			const hooks = config.onCreateRoot
				? await config.onCreateRoot(canvas, resolvedBackend, sharedGpuDevice)
				: {};

			const handle: AdapterRootHandle = {
				engineId: config.id,
				backend: resolvedBackend,
				canvas,
				sharedGpuDevice,
				nativeEngine: hooks.nativeEngine,
				nativeScene: hooks.nativeScene
			};

			const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
			const rect = canvas.getBoundingClientRect();
			const width = Math.max(300, Math.round(rect.width || canvas.clientWidth || 720));
			const height = Math.max(240, Math.round(rect.height || canvas.clientHeight || 480));

			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);

			ROOT_CONTEXT_MAP.set(handle, {
				canvas,
				ctx: canvas.getContext('2d'),
				width,
				height,
				dpr,
				orbit: { yaw: 0.52, pitch: 0.32, distance: 6.4 },
				hoveredNodeId: null,
				selectedNodeId: null,
				backend: resolvedBackend,
				engineId: config.id
			});

			return handle;
		},

		createNode(root: AdapterRootHandle, descriptor: SceneNodeDescriptor): unknown {
			if (config.onCreateNode) {
				return config.onCreateNode(root, descriptor);
			}
			return {
				engine: config.id,
				id: descriptor.id,
				kind: descriptor.type,
				className: descriptor.proxyClass ?? descriptor.type
			};
		},

		appendChild(): void {
			// Hierarchy is resolved dynamically from parentId in the unified scene graph
		},

		removeChild(): void {
			// Parent link cleared on unregister
		},

		updateProp(
			_root: AdapterRootHandle,
			node: SceneNodeDescriptor,
			key: string,
			value: unknown
		): void {
			(node.props as Record<string, unknown>)[key] = value;
		},

		disposeNode(_root: AdapterRootHandle, node: SceneNodeDescriptor): number {
			const handle = node.nativeHandle as
				{ dispose?: () => void; destroy?: () => void } | undefined;
			if (handle?.dispose) handle.dispose();
			if (handle?.destroy) handle.destroy();
			return node.resourceCount;
		},

		renderPass(
			root: AdapterRootHandle,
			nodes: Iterable<SceneNodeDescriptor>,
			_dt: number,
			elapsed: number,
			options: { clear: boolean; passIndex: number }
		): RenderPassStats {
			elapsedTracker = elapsed;
			const state = ROOT_CONTEXT_MAP.get(root);
			if (!state) {
				return {
					drawCalls: 0,
					triangles: 0,
					sprites2D: 0,
					computeWorkgroups: 0,
					computeParticles: 0
				};
			}

			const passMode =
				options.passIndex > 0 && config.id === 'pixi' ? '2d' : config.defaultPassMode;

			return renderUnifiedScene(state, nodes, elapsed, {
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
			const pixelX = ((normX + 1) / 2) * width;
			const pixelY = ((1 - normY) / 2) * height;

			const hit2D = raycast2DSprites(nodes, pixelX, pixelY, width, height);
			if (hit2D) return hit2D;

			if (!state) return null;
			return raycast3DMeshes(nodes, pixelX, pixelY, width, height, state.orbit, elapsedTracker);
		},

		resize(root: AdapterRootHandle, width: number, height: number, dpr: number): void {
			const state = ROOT_CONTEXT_MAP.get(root);
			if (!state) return;
			state.width = Math.max(200, width);
			state.height = Math.max(180, height);
			state.dpr = dpr;
			root.canvas.width = Math.round(state.width * dpr);
			root.canvas.height = Math.round(state.height * dpr);
		},

		destroyRoot(root: AdapterRootHandle): void {
			const native = root.nativeEngine as
				{ dispose?: () => void; destroy?: () => void } | undefined;
			if (native?.dispose) native.dispose();
			if (native?.destroy) native.destroy();
			ROOT_CONTEXT_MAP.delete(root);
		}
	};
}
