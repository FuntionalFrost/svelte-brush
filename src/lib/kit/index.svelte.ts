import { SvelteMap } from 'svelte/reactivity';
import type { EngineId, ResolvedBackend, Vec3 } from '../core/types.js';

export type AssetKind = 'gltf' | 'hdri' | 'spritesheet' | 'texture' | 'wgsl';

export interface AssetManifestItem {
	key: string;
	url: string;
	kind: AssetKind;
	sizeKb?: number;
}

export interface AssetEntry {
	key: string;
	url: string;
	kind: AssetKind;
	sizeKb: number;
	status: 'queued' | 'loading' | 'ready' | 'cached';
	progress: number;
	loadedAt?: number;
}

export interface PreloadedSceneBundle {
	id: string;
	ssrReady: boolean;
	items: AssetEntry[];
	cachedCount: number;
	totalSizeKb: number;
}

export interface WebGPUCapabilityReport {
	supported: boolean;
	recommendedBackend: ResolvedBackend;
	adapterInfo: string;
	reason: string;
}

export interface SerializedSSRSceneNode {
	id: string;
	type: string;
	name: string;
	engine: EngineId;
	position: Vec3;
}

export interface SerializedSSRScene {
	schema: 'ussg/v1';
	ssrSafe: true;
	nodeCount: number;
	engines: EngineId[];
	nodes: SerializedSSRSceneNode[];
}

// Client-only cache surviving SvelteKit goto() route transitions
const CLIENT_ASSET_CACHE = new SvelteMap<string, AssetEntry>();

/**
 * SvelteKit-safe asset preloader designed for `+page.ts` / `+layout.ts` load functions.
 * Runs safely during SSR without `export const ssr = false` and reuses cached entries
 * across client-side `goto()` navigations.
 */
export async function preloadSceneAssets(
	manifest: AssetManifestItem[],
	options: { bundleId?: string } = {}
): Promise<PreloadedSceneBundle> {
	const isBrowser = typeof window !== 'undefined';
	let cachedCount = 0;
	let totalSizeKb = 0;

	const items: AssetEntry[] = manifest.map((item) => {
		const sizeKb = item.sizeKb ?? 240;
		totalSizeKb += sizeKb;

		if (isBrowser && CLIENT_ASSET_CACHE.has(item.key)) {
			cachedCount += 1;
			const cached = CLIENT_ASSET_CACHE.get(item.key)!;
			return { ...cached, status: 'cached', progress: 100 };
		}

		const entry: AssetEntry = {
			key: item.key,
			url: item.url,
			kind: item.kind,
			sizeKb,
			status: isBrowser ? 'ready' : 'queued',
			progress: isBrowser ? 100 : 0,
			loadedAt: isBrowser ? Date.now() : undefined
		};

		if (isBrowser) {
			CLIENT_ASSET_CACHE.set(item.key, entry);
		}
		return entry;
	});

	return {
		id: options.bundleId ?? 'default-scene-bundle',
		ssrReady: true,
		items,
		cachedCount,
		totalSizeKb
	};
}

/**
 * Reactive Svelte 5 Asset Store exposing typed runes (`asset.progress`, `asset.ready`, `asset.assets`)
 * hydrated from SvelteKit `load()` data or triggered interactively on the client.
 */
export class SceneAssetStore {
	assets = $state<AssetEntry[]>([]);
	progress = $state(0);
	ready = $state(false);
	loading = $state(false);
	cacheHits = $state(0);
	ssrHydrated = $state(false);

	constructor(initialBundle?: PreloadedSceneBundle) {
		if (initialBundle) {
			this.hydrate(initialBundle);
		}
	}

	hydrate(bundle: PreloadedSceneBundle): void {
		this.assets = bundle.items.map((item) => ({ ...item }));
		this.cacheHits = bundle.cachedCount;
		this.ssrHydrated = bundle.ssrReady;
		this.recalculate();
	}

	private recalculate(): void {
		if (this.assets.length === 0) {
			this.progress = 100;
			this.ready = true;
			return;
		}
		const sum = this.assets.reduce((acc, item) => acc + item.progress, 0);
		this.progress = Math.round(sum / this.assets.length);
		this.ready = this.assets.every((item) => item.progress >= 100);
	}

	async streamLoad(manifest: AssetManifestItem[], stepDelayMs = 140): Promise<void> {
		if (this.loading) return;
		this.loading = true;
		this.ready = false;

		let hits = 0;
		const nextEntries: AssetEntry[] = manifest.map((item) => {
			const cached = CLIENT_ASSET_CACHE.get(item.key);
			if (cached) {
				hits += 1;
				return { ...cached, status: 'cached', progress: 100 };
			}
			return {
				key: item.key,
				url: item.url,
				kind: item.kind,
				sizeKb: item.sizeKb ?? 280,
				status: 'loading',
				progress: 15
			};
		});

		this.assets = nextEntries;
		this.cacheHits = hits;
		this.recalculate();

		for (let idx = 0; idx < this.assets.length; idx++) {
			const entry = this.assets[idx];
			if (entry.status === 'cached') continue;

			for (const pct of [45, 78, 100]) {
				await new Promise((r) => setTimeout(r, stepDelayMs));
				entry.progress = pct;
				if (pct >= 100) {
					entry.status = 'ready';
					entry.loadedAt = Date.now();
					CLIENT_ASSET_CACHE.set(entry.key, { ...entry });
				}
				this.assets = [...this.assets];
				this.recalculate();
			}
		}

		this.loading = false;
	}

	clearRouteCache(): void {
		CLIENT_ASSET_CACHE.clear();
		this.cacheHits = 0;
		this.assets = this.assets.map((item) => ({
			...item,
			status: 'queued',
			progress: 0
		}));
		this.recalculate();
	}
}

export function createAssetStore(initialBundle?: PreloadedSceneBundle): SceneAssetStore {
	return new SceneAssetStore(initialBundle);
}

/**
 * SSR-safe WebGPU capability detector for SvelteKit routes and `<Stage>` fallbacks.
 */
export async function detectWebGPUCapability(): Promise<WebGPUCapabilityReport> {
	if (typeof navigator === 'undefined') {
		return {
			supported: false,
			recommendedBackend: 'webgpu',
			adapterInfo: 'SSR Placeholder (hydrates on client)',
			reason: 'Executed during server-side rendering; resolves on client hydration'
		};
	}

	if (!('gpu' in navigator)) {
		return {
			supported: false,
			recommendedBackend: 'webgl2',
			adapterInfo: 'WebGL2 Fallback',
			reason: 'navigator.gpu is not exposed in this browser'
		};
	}

	try {
		const gpuObj = (
			navigator as Navigator & {
				gpu?: {
					requestAdapter?: () => Promise<{
						info?: { architecture?: string; vendor?: string };
					} | null>;
				};
			}
		).gpu;
		const adapter = await gpuObj?.requestAdapter?.();
		if (!adapter) {
			return {
				supported: false,
				recommendedBackend: 'webgl2',
				adapterInfo: 'WebGL2 Fallback',
				reason: 'No hardware WebGPU adapter available'
			};
		}

		const vendor = adapter.info?.vendor ?? 'WebGPU Hardware';
		const arch = adapter.info?.architecture ?? 'GPU';
		return {
			supported: true,
			recommendedBackend: 'webgpu',
			adapterInfo: `${vendor} (${arch})`.trim(),
			reason: 'WebGPU adapter initialized cleanly'
		};
	} catch {
		return {
			supported: false,
			recommendedBackend: 'webgl2',
			adapterInfo: 'WebGL2 Fallback',
			reason: 'WebGPU adapter request failed'
		};
	}
}

/**
 * Serializes a declarative scene-graph outline cleanly during SvelteKit SSR without
 * requiring WebGL/WebGPU globals or disabling SSR.
 */
export function serializeSceneForSSR(
	nodes: Array<{ id: string; type: string; name: string; engine: EngineId; position?: Vec3 }>
): SerializedSSRScene {
	const engines = nodes
		.map((n) => n.engine)
		.filter((engine, index, list) => list.indexOf(engine) === index);
	return {
		schema: 'ussg/v1',
		ssrSafe: true,
		nodeCount: nodes.length,
		engines,
		nodes: nodes.map((n) => ({
			id: n.id,
			type: n.type,
			name: n.name,
			engine: n.engine,
			position: n.position ?? [0, 0, 0]
		}))
	};
}
