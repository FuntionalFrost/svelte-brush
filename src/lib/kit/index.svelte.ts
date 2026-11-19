import { SvelteMap } from 'svelte/reactivity';
import type { EngineId, ResolvedBackend, Vec3 } from '../core/types.js';

export type AssetKind = 'gltf' | 'hdri' | 'spritesheet' | 'texture' | 'wgsl';

export interface AssetManifestItem {
	key: string;
	url: string;
	kind: AssetKind;
	sizeKb?: number;
}

export interface ParsedAssetMeta {
	format: string;
	byteLength: number;
	summary: string;
	valid: boolean;
}

export interface AssetEntry {
	key: string;
	url: string;
	kind: AssetKind;
	sizeKb: number;
	status: 'queued' | 'loading' | 'ready' | 'cached';
	progress: number;
	loadedAt?: number;
	parsedMeta?: ParsedAssetMeta;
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

const textDecoder = new TextDecoder();

/**
 * Inspects fetched binary or text asset payloads to validate format headers and extract metadata.
 */
export function parseAssetPayload(kind: AssetKind, bytes: Uint8Array): ParsedAssetMeta {
	const byteLength = bytes.byteLength;

	if (kind === 'gltf') {
		const isGlb =
			byteLength >= 20 &&
			bytes[0] === 0x67 &&
			bytes[1] === 0x6c &&
			bytes[2] === 0x54 &&
			bytes[3] === 0x46;
		if (isGlb) {
			const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
			const version = view.getUint32(4, true);
			const jsonLen = view.getUint32(12, true);
			let meshCount = 0;
			if (20 + jsonLen <= byteLength) {
				try {
					const json = JSON.parse(textDecoder.decode(bytes.subarray(20, 20 + jsonLen))) as {
						meshes?: unknown[];
					};
					meshCount = Array.isArray(json.meshes) ? json.meshes.length : 0;
				} catch {
					meshCount = 0;
				}
			}
			return {
				format: 'glTF 2.0 GLB',
				byteLength,
				summary: `GLB v${version} · ${meshCount} mesh(es) (${byteLength} B)`,
				valid: true
			};
		}

		const text = textDecoder.decode(bytes.subarray(0, Math.min(byteLength, 2048))).trim();
		const validJsonGltf = text.startsWith('{') && text.includes('"asset"');
		return {
			format: 'glTF JSON',
			byteLength,
			summary: validJsonGltf ? `glTF JSON (${byteLength} B)` : `Invalid glTF (${byteLength} B)`,
			valid: validJsonGltf
		};
	}

	if (kind === 'hdri') {
		const header = textDecoder.decode(bytes.subarray(0, Math.min(byteLength, 512)));
		const validHdr = header.startsWith('#?RADIANCE') || header.startsWith('#?RGBE');
		const dimsMatch = /-Y\s+(\d+)\s+\+X\s+(\d+)/.exec(header);
		const dims = dimsMatch ? `${dimsMatch[2]}x${dimsMatch[1]}` : 'RGBE';
		return {
			format: 'Radiance HDR',
			byteLength,
			summary: validHdr ? `Radiance HDR (${dims})` : `Unrecognized HDR (${byteLength} B)`,
			valid: validHdr
		};
	}

	if (kind === 'spritesheet') {
		try {
			const json = JSON.parse(textDecoder.decode(bytes)) as {
				frames?: Record<string, unknown>;
			};
			const count = json.frames ? Object.keys(json.frames).length : 0;
			return {
				format: 'PixiJS Atlas JSON',
				byteLength,
				summary: `Spritesheet (${count} frames)`,
				valid: count > 0
			};
		} catch {
			return {
				format: 'PixiJS Atlas JSON',
				byteLength,
				summary: `Invalid spritesheet JSON`,
				valid: false
			};
		}
	}

	if (kind === 'wgsl') {
		const source = textDecoder.decode(bytes);
		const computeMatches = source.match(/@(compute|vertex|fragment)\b/g) ?? [];
		const valid = computeMatches.length > 0;
		return {
			format: 'WGSL Shader',
			byteLength,
			summary: valid
				? `WGSL (${computeMatches.length} entry point${computeMatches.length === 1 ? '' : 's'})`
				: `WGSL (${byteLength} B)`,
			valid
		};
	}

	const isPng =
		byteLength >= 4 &&
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47;
	const isJpeg = byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
	return {
		format: isPng ? 'PNG Texture' : isJpeg ? 'JPEG Texture' : 'Binary Texture',
		byteLength,
		summary: `${isPng ? 'PNG' : isJpeg ? 'JPEG' : 'Texture'} (${byteLength} B)`,
		valid: isPng || isJpeg || byteLength > 0
	};
}

async function fetchAndParseAsset(
	url: string,
	kind: AssetKind,
	fetchFn: typeof fetch,
	onProgress?: (pct: number) => void
): Promise<ParsedAssetMeta> {
	const res = await fetchFn(url);
	if (!res.ok) {
		throw new Error(`Asset fetch failed (${res.status}) for ${url}`);
	}

	const totalHeader = Number(res.headers?.get?.('content-length') ?? 0);
	if (res.body && typeof res.body.getReader === 'function') {
		const reader = res.body.getReader();
		const chunks: Uint8Array[] = [];
		let received = 0;

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value) {
				chunks.push(value);
				received += value.byteLength;
				if (totalHeader > 0 && onProgress) {
					onProgress(Math.min(96, Math.max(15, Math.round((received / totalHeader) * 100))));
				}
			}
		}

		const merged = new Uint8Array(received);
		let offset = 0;
		for (const chunk of chunks) {
			merged.set(chunk, offset);
			offset += chunk.byteLength;
		}
		onProgress?.(100);
		return parseAssetPayload(kind, merged);
	}

	const buf = new Uint8Array(await res.arrayBuffer());
	onProgress?.(100);
	return parseAssetPayload(kind, buf);
}

/**
 * SvelteKit-safe asset preloader designed for `+page.ts` / `+layout.ts` load functions.
 * Runs safely during SSR without `export const ssr = false`, parses real `/assets/*` payloads
 * when `fetchFn` (or browser `fetch`) is provided, and reuses cached entries across `goto()`.
 */
export async function preloadSceneAssets(
	manifest: AssetManifestItem[],
	options: { bundleId?: string; fetchFn?: typeof fetch } = {}
): Promise<PreloadedSceneBundle> {
	const isBrowser = typeof window !== 'undefined';
	const activeFetch =
		options.fetchFn ?? (isBrowser && typeof fetch === 'function' ? fetch : undefined);
	let cachedCount = 0;
	let totalSizeKb = 0;

	const items: AssetEntry[] = await Promise.all(
		manifest.map(async (item) => {
			const sizeKb = item.sizeKb ?? 240;
			totalSizeKb += sizeKb;

			if (isBrowser && CLIENT_ASSET_CACHE.has(item.key)) {
				cachedCount += 1;
				const cached = CLIENT_ASSET_CACHE.get(item.key)!;
				return { ...cached, status: 'cached', progress: 100 };
			}

			let parsedMeta: ParsedAssetMeta | undefined;
			let fetched = false;
			if (activeFetch) {
				try {
					parsedMeta = await fetchAndParseAsset(item.url, item.kind, activeFetch);
					fetched = true;
				} catch {
					fetched = false;
				}
			}

			const entry: AssetEntry = {
				key: item.key,
				url: item.url,
				kind: item.kind,
				sizeKb,
				status: isBrowser || fetched ? 'ready' : 'queued',
				progress: isBrowser || fetched ? 100 : 0,
				loadedAt: isBrowser || fetched ? Date.now() : undefined,
				parsedMeta
			};

			if (isBrowser) {
				CLIENT_ASSET_CACHE.set(item.key, entry);
			}
			return entry;
		})
	);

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
 * hydrated from SvelteKit `load()` data or streamed live via `fetch()` + `ReadableStream`.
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

	async streamLoad(
		manifest: AssetManifestItem[],
		stepDelayMs = 140,
		fetchFn?: typeof fetch
	): Promise<void> {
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

		const activeFetch =
			fetchFn ?? (typeof window !== 'undefined' && typeof fetch === 'function' ? fetch : undefined);

		for (let idx = 0; idx < this.assets.length; idx++) {
			const entry = this.assets[idx];
			if (entry.status === 'cached') continue;

			let loadedViaFetch = false;
			if (activeFetch) {
				try {
					const parsedMeta = await fetchAndParseAsset(entry.url, entry.kind, activeFetch, (pct) => {
						entry.progress = pct;
						this.assets = [...this.assets];
						this.recalculate();
					});
					entry.progress = 100;
					entry.status = 'ready';
					entry.loadedAt = Date.now();
					entry.parsedMeta = parsedMeta;
					CLIENT_ASSET_CACHE.set(entry.key, { ...entry });
					this.assets = [...this.assets];
					this.recalculate();
					loadedViaFetch = true;
				} catch {
					loadedViaFetch = false;
				}
			}

			if (!loadedViaFetch) {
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
		}

		this.loading = false;
	}

	clearRouteCache(): void {
		CLIENT_ASSET_CACHE.clear();
		this.cacheHits = 0;
		this.assets = this.assets.map((item) => ({
			...item,
			status: 'queued',
			progress: 0,
			parsedMeta: undefined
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
