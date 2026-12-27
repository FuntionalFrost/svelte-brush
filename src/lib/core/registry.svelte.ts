import { SvelteMap } from 'svelte/reactivity';
import type { EngineId, SceneNodeKind } from './types.js';

export type GpuResourceKind =
	'geometry' | 'material' | 'texture' | 'storageBuffer' | 'shaderPipeline' | 'sceneNode';

export interface ResourceEntry {
	id: string;
	nodeId: string;
	kind: GpuResourceKind;
	engine: EngineId;
	allocatedAt: number;
}

export interface DisposalEvent {
	id: string;
	nodeId: string;
	engine: EngineId;
	disposedKinds: GpuResourceKind[];
	timestamp: number;
	reason: 'unmount' | 'hmr' | 'adapter-swap';
}

const RESOURCE_PROFILE: Record<SceneNodeKind, GpuResourceKind[]> = {
	mesh: ['geometry', 'material', 'shaderPipeline', 'sceneNode'],
	rigidbody: ['geometry', 'material', 'shaderPipeline', 'sceneNode'],
	text: ['texture', 'material', 'sceneNode'],
	asset: ['geometry', 'material', 'texture', 'sceneNode'],
	sprite: ['texture', 'material', 'sceneNode'],
	compute: ['storageBuffer', 'shaderPipeline', 'sceneNode'],
	instanced: ['geometry', 'material', 'storageBuffer', 'sceneNode'],
	html: ['sceneNode'],
	environment: ['texture', 'shaderPipeline', 'sceneNode'],
	postprocess: ['shaderPipeline', 'sceneNode'],
	line: ['geometry', 'material', 'sceneNode'],
	grid: ['geometry', 'sceneNode'],
	audio: ['sceneNode'],
	light: ['sceneNode'],
	camera: ['sceneNode'],
	group: ['sceneNode'],
	layer: ['shaderPipeline', 'sceneNode'],
	proxy: ['geometry', 'material', 'sceneNode']
};

/**
 * Deterministic Zero-Leak HMR Resource Registry.
 * Tracks every allocated GPU resource per mounted scene-graph node and disposes
 * them automatically on `$effect` teardown while keeping the root GPU canvas alive.
 */
export class ResourceRegistry {
	readonly resources = new SvelteMap<string, ResourceEntry[]>();
	disposedCount = $state(0);
	hmrReloadCount = $state(0);
	historyLog = $state<DisposalEvent[]>([]);

	get activeCount(): number {
		let total = 0;
		for (const list of this.resources.values()) {
			total += list.length;
		}
		return total;
	}

	allocateForNode(nodeId: string, type: SceneNodeKind, engine: EngineId): number {
		const kinds = RESOURCE_PROFILE[type] ?? ['sceneNode'];
		const now = Date.now();
		const entries: ResourceEntry[] = kinds.map((kind, idx) => ({
			id: `${nodeId}:${kind}:${idx}`,
			nodeId,
			kind,
			engine,
			allocatedAt: now
		}));
		this.resources.set(nodeId, entries);
		return entries.length;
	}

	disposeForNode(
		nodeId: string,
		onDispose?: () => void,
		reason: DisposalEvent['reason'] = 'unmount'
	): number {
		const entries = this.resources.get(nodeId);
		if (onDispose) {
			onDispose();
		}
		if (!entries || entries.length === 0) {
			return 0;
		}

		this.resources.delete(nodeId);
		this.disposedCount += entries.length;

		const event: DisposalEvent = {
			id: `${nodeId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
			nodeId,
			engine: entries[0].engine,
			disposedKinds: entries.map((e) => e.kind),
			timestamp: Date.now(),
			reason
		};

		this.historyLog = [event, ...this.historyLog].slice(0, 14);
		return entries.length;
	}

	triggerSimulatedHmrReload(onNodeReallocate?: (nodeId: string) => void): number {
		this.hmrReloadCount += 1;
		let recycled = 0;
		const snapshot = Array.from(this.resources.entries());

		for (const [nodeId, entries] of snapshot) {
			recycled += entries.length;
			this.disposedCount += entries.length;
			const event: DisposalEvent = {
				id: `hmr-${nodeId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
				nodeId,
				engine: entries[0]?.engine ?? 'babylon',
				disposedKinds: entries.map((e) => e.kind),
				timestamp: Date.now(),
				reason: 'hmr'
			};
			this.historyLog = [event, ...this.historyLog].slice(0, 14);

			if (onNodeReallocate) {
				onNodeReallocate(nodeId);
			}
		}

		return recycled;
	}

	clearAll(reason: DisposalEvent['reason'] = 'adapter-swap'): number {
		let total = 0;
		for (const nodeId of Array.from(this.resources.keys())) {
			total += this.disposeForNode(nodeId, undefined, reason);
		}
		return total;
	}
}
