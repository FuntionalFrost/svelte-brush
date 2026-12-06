import { createContext, untrack } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { getRootCanvasState } from '../adapters/base.js';
import { PhysicsWorld } from './physics.svelte.js';
import { ResourceRegistry } from './registry.svelte.js';
import { FrameScheduler, type TickCallback } from './scheduler.svelte.js';
import type {
	AdapterRootHandle,
	BackendPreference,
	ComputeMode,
	EngineId,
	FrameTelemetry,
	RenderAdapter,
	ResolvedBackend,
	SceneNodeDescriptor,
	SceneNodeKind,
	SceneNodeProps,
	USSGPointerEvent,
	Vec3
} from './types.js';

export interface ParentNodeContext {
	getParentId: () => string | null;
	getEngineOverride?: () => EngineId | null;
}

export const [getStageContext, setStageContext] = createContext<StageController>();
export const [getParentNodeContext, setParentNodeContext] = createContext<ParentNodeContext>();

export interface RegisterNodeInput {
	type: SceneNodeKind;
	name: string;
	engine?: EngineId;
	proxyClass?: string;
	parentId: string | null;
	props: SceneNodeProps;
}

export class StageController {
	readonly registry = new ResourceRegistry();
	readonly scheduler = new FrameScheduler();
	readonly physics = new PhysicsWorld();
	readonly nodes = new SvelteMap<string, SceneNodeDescriptor>();
	readonly layerAdapters = new SvelteMap<
		string,
		{ adapter: RenderAdapter; root: AdapterRootHandle; overlayCanvas?: HTMLCanvasElement }
	>();
	private readonly pendingLayers = new SvelteSet<string>();

	sceneReady = $state(false);
	status = $state<'initializing' | 'ready' | 'fallback'>('initializing');
	backend = $state<ResolvedBackend>('webgpu');
	adapterId = $state<EngineId>('babylon');
	generation = $state(0);
	fallbackReason = $state<string | null>(null);
	selectedNodeId = $state<string | null>(null);
	hoveredNodeId = $state<string | null>(null);
	inspectorOpen = $state(true);
	offscreenPaused = $state(false);
	lastPointerEvent = $state<USSGPointerEvent | null>(null);
	pointerLog = $state<USSGPointerEvent[]>([]);

	telemetry = $state<FrameTelemetry>({
		fps: 60,
		frameTimeMs: 16.6,
		drawCalls: 0,
		triangles: 0,
		nodesCount: 0,
		sprites2DCount: 0,
		computeParticles: 0,
		computeWorkgroups: 0,
		activeResources: 0,
		hmrDisposals: 0,
		backend: 'webgpu',
		sharedGpuDevice: false,
		offscreenPaused: false,
		pointerBlockedBy2D: false,
		rigidBodiesCount: 0,
		physicsCollisions: 0,
		submergedBodies: 0
	});

	adapter: RenderAdapter;
	rootHandle: AdapterRootHandle | null = null;
	sharedGpuDevice: unknown = null;
	private canvas: HTMLCanvasElement | null = null;
	private nextNodeSeq = 0;

	constructor(initialAdapter: RenderAdapter) {
		this.adapter = initialAdapter;
		this.adapterId = initialAdapter.id;
	}

	async init(
		canvas: HTMLCanvasElement,
		adapter: RenderAdapter,
		options: {
			backend: BackendPreference;
			forceFallback?: boolean;
			sharedDevice?: boolean;
		}
	): Promise<void> {
		this.canvas = canvas;
		this.adapter = adapter;
		this.adapterId = adapter.id;
		this.sceneReady = false;
		this.status = 'initializing';
		this.fallbackReason = null;

		const requestedBackend: BackendPreference = options.forceFallback ? 'webgl2' : options.backend;

		let gpuDevice: unknown = null;
		let detectedFallbackReason: string | null = null;

		if (options.forceFallback) {
			detectedFallbackReason = 'Simulated WebGL2 fallback active';
		} else if (requestedBackend === 'webgl2') {
			detectedFallbackReason = 'Explicit backend="webgl2" requested';
		} else if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
			try {
				const gpuObj = (
					navigator as Navigator & {
						gpu?: {
							requestAdapter?: () => Promise<{ requestDevice?: () => Promise<unknown> } | null>;
						};
					}
				).gpu;
				const gpuAdapter = await gpuObj?.requestAdapter?.();
				if (gpuAdapter) {
					if (options.sharedDevice !== false) {
						gpuDevice = (await gpuAdapter.requestDevice?.()) ?? {
							label: 'SharedWebGPUDevice',
							shared: true
						};
					}
				} else {
					detectedFallbackReason =
						'navigator.gpu.requestAdapter() returned null; fell back to WebGL2';
				}
			} catch {
				detectedFallbackReason = 'WebGPU adapter initialization rejected; fell back to WebGL2';
			}
		} else {
			detectedFallbackReason = 'WebGPU API unavailable in current context; fell back to WebGL2';
		}

		// When WebGPU preference is requested without forceFallback in headless/emulated environments,
		// use the adapter's resolved capability unless forceFallback or explicit webgl2 is set.
		const effectivePref: BackendPreference =
			options.forceFallback || requestedBackend === 'webgl2'
				? 'webgl2'
				: detectedFallbackReason && requestedBackend === 'auto'
					? 'webgl2'
					: requestedBackend;

		const root = await adapter.createRoot(canvas, {
			backend: effectivePref,
			sharedGpuDevice: gpuDevice ?? (options.sharedDevice !== false ? { shared: true } : null)
		});

		this.rootHandle = root;
		this.sharedGpuDevice = root.sharedGpuDevice;
		this.backend = root.backend;
		this.fallbackReason = root.backend === 'webgl2' ? detectedFallbackReason : null;
		this.status = root.backend === 'webgl2' ? 'fallback' : 'ready';
		this.generation += 1;
		this.sceneReady = true;

		this.telemetry = {
			...this.telemetry,
			backend: root.backend,
			sharedGpuDevice: Boolean(root.sharedGpuDevice)
		};
	}

	private resolveTargetForNode(descriptor: {
		engine: EngineId;
		type: SceneNodeKind;
	}): { adapter: RenderAdapter; root: AdapterRootHandle } | null {
		if (descriptor.type === 'layer' || descriptor.engine === this.adapter.id) {
			return this.rootHandle ? { adapter: this.adapter, root: this.rootHandle } : null;
		}
		for (const entry of this.layerAdapters.values()) {
			if (entry.adapter.id === descriptor.engine) {
				return { adapter: entry.adapter, root: entry.root };
			}
		}
		return null;
	}

	async registerLayerAdapter(
		layerId: string,
		layerAdapter: RenderAdapter,
		backendPref: BackendPreference,
		forceFallback = false
	): Promise<void> {
		if (!this.canvas) return;
		this.pendingLayers.add(layerId);

		const primaryIsNative = Boolean(this.rootHandle && !getRootCanvasState(this.rootHandle)?.ctx);
		let targetCanvas = this.canvas;
		let overlayCanvas: HTMLCanvasElement | undefined;

		if (primaryIsNative && typeof document !== 'undefined' && this.canvas.parentElement) {
			overlayCanvas = document.createElement('canvas');
			overlayCanvas.className = 'pointer-events-none absolute inset-0 z-[5] block h-full w-full';
			overlayCanvas.setAttribute('aria-hidden', 'true');
			this.canvas.parentElement.insertBefore(overlayCanvas, this.canvas.nextSibling);
			targetCanvas = overlayCanvas;
		}

		const root = await layerAdapter.createRoot(targetCanvas, {
			backend: forceFallback ? 'webgl2' : backendPref,
			sharedGpuDevice: this.sharedGpuDevice,
			transparent: Boolean(overlayCanvas)
		});

		if (!this.pendingLayers.has(layerId)) {
			layerAdapter.destroyRoot(root);
			overlayCanvas?.remove();
			return;
		}
		this.pendingLayers.delete(layerId);
		this.layerAdapters.set(layerId, { adapter: layerAdapter, root, overlayCanvas });

		// Hydrate layer nodes that mounted synchronously before the layer adapter finished async init
		for (const existing of this.nodes.values()) {
			if (
				existing.engine === layerAdapter.id &&
				existing.type !== 'layer' &&
				!existing.nativeHandle
			) {
				existing.nativeHandle = layerAdapter.createNode(root, existing);
				layerAdapter.appendChild(root, existing.parentId, existing.id);
			}
		}
	}

	unregisterLayerAdapter(layerId: string): void {
		this.pendingLayers.delete(layerId);
		const entry = this.layerAdapters.get(layerId);
		if (entry) {
			entry.adapter.destroyRoot(entry.root);
			entry.overlayCanvas?.remove();
			this.layerAdapters.delete(layerId);
		}
	}

	registerNode(input: RegisterNodeInput): string {
		const id = `${input.type}-${++this.nextNodeSeq}`;
		const engine = input.engine ?? this.adapter.id;
		const resourceCount = this.registry.allocateForNode(id, input.type, engine);

		const descriptor: SceneNodeDescriptor = {
			id,
			type: input.type,
			name: input.name,
			engine,
			proxyClass: input.proxyClass,
			parentId: input.parentId,
			props: { ...input.props },
			resourceCount,
			createdAt: Date.now()
		};

		const target = this.resolveTargetForNode(descriptor);
		if (target) {
			descriptor.nativeHandle = target.adapter.createNode(target.root, descriptor);
			target.adapter.appendChild(target.root, input.parentId, id);
		}

		this.nodes.set(id, descriptor);

		const currentSelected = untrack(() => this.selectedNodeId);
		if (
			!currentSelected &&
			(input.type === 'mesh' ||
				input.type === 'rigidbody' ||
				input.type === 'asset' ||
				input.type === 'instanced' ||
				input.type === 'text' ||
				input.type === 'sprite')
		) {
			this.selectedNodeId = id;
		}

		return id;
	}

	updateNodeProps(id: string, patch: Partial<SceneNodeProps>): void {
		const existing = this.nodes.get(id);
		if (!existing) return;

		const isDynamicPhysics =
			(existing.type === 'rigidbody' || Boolean(existing.props.physics?.enabled)) &&
			(existing.props.physics?.bodyType ?? 'dynamic') === 'dynamic';

		let nextProps: SceneNodeProps;
		if (isDynamicPhysics && patch.physics && existing.props.physics) {
			// Preserve live solver-integrated position, rotation, velocity, and buoyancy state
			// when reactive component config props (restitution, buoyancy, tether, etc.) update.
			nextProps = {
				...existing.props,
				...patch,
				position: existing.props.position ?? patch.position,
				rotation: existing.props.rotation ?? patch.rotation,
				physics: {
					...existing.props.physics,
					...patch.physics,
					velocity: existing.props.physics.velocity ?? patch.physics.velocity,
					angularVelocity: existing.props.physics.angularVelocity ?? patch.physics.angularVelocity,
					submergedFraction: existing.props.physics.submergedFraction
				}
			};
		} else {
			nextProps = { ...existing.props, ...patch };
		}

		const updated: SceneNodeDescriptor = { ...existing, props: nextProps };
		this.nodes.set(id, updated);

		const target = this.resolveTargetForNode(updated);
		if (target) {
			for (const [key, val] of Object.entries(patch)) {
				target.adapter.updateProp(target.root, updated, key, val);
			}
		}
	}

	unregisterNode(id: string): void {
		const node = this.nodes.get(id);
		if (!node) return;

		this.registry.disposeForNode(
			id,
			() => {
				const target = this.resolveTargetForNode(node);
				if (target) {
					target.adapter.removeChild(target.root, node.parentId, id);
					target.adapter.disposeNode(target.root, node);
				}
			},
			'unmount'
		);

		this.nodes.delete(id);

		const currentSelected = untrack(() => this.selectedNodeId);
		if (currentSelected === id) {
			const nextMesh = Array.from(this.nodes.values()).find(
				(n) =>
					n.type === 'mesh' ||
					n.type === 'rigidbody' ||
					n.type === 'asset' ||
					n.type === 'instanced' ||
					n.type === 'text' ||
					n.type === 'sprite'
			);
			this.selectedNodeId = nextMesh?.id ?? null;
		}
	}

	simulateHmrCycle(): number {
		const count = this.registry.triggerSimulatedHmrReload((nodeId) => {
			const node = this.nodes.get(nodeId);
			if (node) {
				this.registry.allocateForNode(nodeId, node.type, node.engine);
				if (this.rootHandle) {
					node.nativeHandle = this.adapter.createNode(this.rootHandle, node);
				}
			}
		});
		return count;
	}

	recordPointerEvent(evt: USSGPointerEvent): void {
		this.lastPointerEvent = evt;
		this.pointerLog = [evt, ...this.pointerLog].slice(0, 8);
		this.telemetry = {
			...this.telemetry,
			pointerBlockedBy2D: evt.blocked3D
		};
	}

	destroy(): void {
		this.registry.clearAll('adapter-swap');
		this.scheduler.clear();
		this.pendingLayers.clear();
		for (const [layerId, entry] of this.layerAdapters.entries()) {
			entry.adapter.destroyRoot(entry.root);
			entry.overlayCanvas?.remove();
			this.layerAdapters.delete(layerId);
		}
		if (this.rootHandle) {
			this.adapter.destroyRoot(this.rootHandle);
			this.rootHandle = null;
		}
		this.nodes.clear();
		this.sceneReady = false;
	}
}

/**
 * Access the nearest parent `<Stage>` reactive controller.
 */
export function useStage(): StageController {
	const stage = getStageContext();
	if (!stage) {
		throw new Error('useStage() must be called inside a <Stage> component.');
	}
	return stage;
}

/**
 * Access the reactive Runes-Driven PhysicsWorld (`restitution`, `fluidDensity`, `recentCollisions`, `applyImpulseAll`).
 */
export function usePhysics(): PhysicsWorld {
	return useStage().physics;
}

/**
 * Register a priority-ordered frame callback with automatic Svelte 5 teardown.
 */
export function useTick(callback: TickCallback, priority = 0): void {
	const stage = useStage();
	$effect(() => {
		if (!stage.sceneReady) return;
		return stage.scheduler.register(callback, priority);
	});
}

/**
 * Reactive spatial transform primitive bridged between Svelte $state and 60-120fps loops.
 */
export function useTransform(initial?: { position?: Vec3; rotation?: Vec3; scale?: Vec3 }) {
	const state = $state({
		position: (initial?.position ? [...initial.position] : [0, 0, 0]) as Vec3,
		rotation: (initial?.rotation ? [...initial.rotation] : [0, 0, 0]) as Vec3,
		scale: (initial?.scale ? [...initial.scale] : [1, 1, 1]) as Vec3
	});
	return state;
}

/**
 * Frame-accurate spring physics rune updated inside the unified scheduler at priority -100.
 */
export function useSpring(
	target: () => number,
	options: { stiffness?: number; damping?: number; initial?: number } = {}
) {
	const stiffness = options.stiffness ?? 120;
	const damping = options.damping ?? 14;
	const initialVal = options.initial ?? target();

	const springState = $state({
		value: initialVal,
		velocity: 0
	});

	useTick((dt) => {
		const goal = target();
		const force = (goal - springState.value) * stiffness;
		springState.velocity = (springState.velocity + force * dt) * Math.max(0, 1 - damping * dt);
		springState.value += springState.velocity * dt;
	}, -100);

	return springState;
}

/**
 * Reactive WebGPU compute helper that adapts workgroup dispatch and particle counts
 * cleanly when the `<Stage>` falls back to WebGL2.
 */
export function useCompute(options: { particles: number; mode: ComputeMode; wgsl?: string }) {
	const stage = useStage();
	return {
		get activeParticles(): number {
			return stage.backend === 'webgpu'
				? options.particles
				: Math.max(64, Math.floor(options.particles * 0.4));
		},
		get workgroups(): number {
			return Math.ceil(this.activeParticles / 64);
		},
		get mode(): ComputeMode {
			return options.mode;
		},
		get wgsl(): string | undefined {
			return options.wgsl;
		}
	};
}

export interface SceneNodeBindingConfig {
	type: SceneNodeKind;
	name: string;
	engine?: EngineId;
	proxyClass?: string;
	props: SceneNodeProps;
}

/**
 * Shared Svelte 5 lifecycle and reactive prop-sync helper for all USSG scene-graph primitives.
 * Eliminates async WebGPU race conditions by waiting for `stage.sceneReady` and guarantees
 * deterministic GPU resource disposal on `$effect` teardown.
 */
export function attachSceneNode(
	getConfig: () => SceneNodeBindingConfig,
	options: { provideParentContext?: boolean; engineOverride?: () => EngineId | null } = {}
): { readonly nodeId: string | null } {
	const stage = useStage();
	const parent = getParentNodeContext();
	let nodeId = $state<string | null>(null);

	if (options.provideParentContext) {
		setParentNodeContext({
			getParentId: () => nodeId,
			getEngineOverride: () => options.engineOverride?.() ?? parent.getEngineOverride?.() ?? null
		});
	}

	$effect(() => {
		if (!stage.sceneReady) return;
		void stage.generation;
		const parentId = parent.getParentId();
		const initial = untrack(getConfig);
		const resolvedEngine = initial.engine ?? parent.getEngineOverride?.() ?? stage.adapterId;

		const id = untrack(() =>
			stage.registerNode({
				type: initial.type,
				name: initial.name,
				engine: resolvedEngine,
				proxyClass: initial.proxyClass,
				parentId,
				props: initial.props
			})
		);
		nodeId = id;

		return () => {
			nodeId = null;
			stage.unregisterNode(id);
		};
	});

	$effect(() => {
		const id = nodeId;
		if (!id) return;
		const cfg = getConfig();
		untrack(() => {
			stage.updateNodeProps(id, cfg.props);
		});
	});

	return {
		get nodeId() {
			return nodeId;
		}
	};
}
