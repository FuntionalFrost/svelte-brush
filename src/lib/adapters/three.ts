import { getComputePositions, isHardwareGpuDevice } from '../core/compute-gpu.js';
import { resolveInstanceTransforms, writeMatrix4ColumnMajor } from '../core/renderer-engine.js';
import type {
	AdapterRootHandle,
	RenderAdapter,
	RenderPassStats,
	ResolvedBackend,
	SceneNodeDescriptor,
	ShaderSource
} from '../core/types.js';
import { createBaseAdapter } from './base.js';
import { createProxyNamespace, type DynamicProxyNamespace } from './proxy-factory.js';

export interface ThreeSceneLike {
	add?: (obj: unknown) => void;
	remove?: (obj: unknown) => void;
	dispose?: () => void;
	children?: unknown[];
	background?: unknown;
	environment?: unknown;
}

export interface ThreeMaterialLike {
	color?: { set?: (c: string) => void };
	emissive?: { set?: (c: string) => void };
	wireframe?: boolean;
	opacity?: number;
	transparent?: boolean;
	metalness?: number;
	roughness?: number;
	map?: unknown;
	normalMap?: unknown;
	roughnessMap?: unknown;
	aoMap?: unknown;
	needsUpdate?: boolean;
	uniforms?: Record<string, { value: unknown }>;
	dispose?: () => void;
}

export interface ThreeRuntimeNamespace {
	WebGPURenderer?: new (options: Record<string, unknown>) => {
		init?: () => Promise<void>;
		setSize?: (width: number, height: number, updateStyle?: boolean) => void;
		render?: (scene: unknown, camera: unknown) => void;
		info?: { render?: { calls?: number; triangles?: number } };
		dispose?: () => void;
	};
	WebGLRenderer?: new (options: Record<string, unknown>) => {
		setSize?: (width: number, height: number, updateStyle?: boolean) => void;
		render?: (scene: unknown, camera: unknown) => void;
		info?: { render?: { calls?: number; triangles?: number } };
		dispose?: () => void;
	};
	Scene?: new () => ThreeSceneLike;
	Mesh?: new (geometry: unknown, material: unknown) => object;
	InstancedMesh?: new (
		geometry: unknown,
		material: unknown,
		count: number
	) => {
		count: number;
		instanceMatrix?: { needsUpdate?: boolean };
		setMatrixAt?: (index: number, matrix: unknown) => void;
		setColorAt?: (index: number, color: object) => void;
		dispose?: () => void;
	};
	Matrix4?: new () => { fromArray?: (array: Float32Array | number[]) => unknown };
	RepeatWrapping?: number;
	Line?: new (geometry: unknown, material: unknown) => object;
	LineBasicMaterial?: new (opts: Record<string, unknown>) => ThreeMaterialLike;
	GridHelper?: new (
		size?: number,
		divisions?: number,
		color1?: string | number,
		color2?: string | number
	) => {
		position?: { set?: (x: number, y: number, z: number) => void };
		dispose?: () => void;
	};
	ACESFilmicToneMapping?: number;
	NeutralToneMapping?: number;
	NoToneMapping?: number;
	EquirectangularReflectionMapping?: number;
	PMREMGenerator?: new (renderer: unknown) => {
		fromEquirectangular?: (tex: unknown) => { texture?: { dispose?: () => void } };
		dispose?: () => void;
	};
	Group?: new () => { add?: (obj: unknown) => void; remove?: (obj: unknown) => void };
	PerspectiveCamera?: new (
		fov: number,
		aspect: number,
		near: number,
		far: number
	) => {
		aspect?: number;
		lookAt?: (x: number, y: number, z: number) => void;
		updateProjectionMatrix?: () => void;
		position?: { set?: (x: number, y: number, z: number) => void };
	};
	OrthographicCamera?: new (...args: number[]) => {
		lookAt?: (x: number, y: number, z: number) => void;
		updateProjectionMatrix?: () => void;
	};
	DirectionalLight?: new (color?: string | number, intensity?: number) => Record<string, unknown>;
	HemisphereLight?: new (
		skyColor?: string | number,
		groundColor?: string | number,
		intensity?: number
	) => Record<string, unknown>;
	AmbientLight?: new (color?: string | number, intensity?: number) => Record<string, unknown>;
	PointLight?: new (color?: string | number, intensity?: number) => Record<string, unknown>;
	BoxGeometry?: new () => { dispose?: () => void };
	SphereGeometry?: new () => { dispose?: () => void };
	TorusGeometry?: new () => { dispose?: () => void };
	CylinderGeometry?: new () => { dispose?: () => void };
	IcosahedronGeometry?: new () => { dispose?: () => void };
	PlaneGeometry?: new () => { dispose?: () => void };
	BufferGeometry?: new () => {
		setAttribute?: (name: string, attr: unknown) => void;
		getAttribute?: (name: string) => { array?: Float32Array; needsUpdate?: boolean } | undefined;
		setIndex?: (index: number[] | Uint16Array | Uint32Array) => void;
		computeVertexNormals?: () => void;
		dispose?: () => void;
	};
	Float32BufferAttribute?: new (array: Float32Array | number[], itemSize: number) => object;
	Points?: new (geometry: unknown, material: unknown) => object;
	PointsMaterial?: new (opts: Record<string, unknown>) => ThreeMaterialLike;
	MeshStandardMaterial?: new (opts: Record<string, unknown>) => ThreeMaterialLike;
	MeshPhysicalMaterial?: new (opts: Record<string, unknown>) => ThreeMaterialLike;
	ShaderMaterial?: new (opts: Record<string, unknown>) => ThreeMaterialLike;
	Sprite?: new (material: unknown) => {
		scale?: { set?: (x: number, y: number, z: number) => void };
		dispose?: () => void;
	};
	SpriteMaterial?: new (opts: Record<string, unknown>) => ThreeMaterialLike;
	CanvasTexture?: new (canvas: HTMLCanvasElement) => { dispose?: () => void };
	TextureLoader?: new () => {
		loadAsync?: (url: string) => Promise<unknown>;
	};
	RGBELoader?: new () => {
		loadAsync?: (url: string) => Promise<unknown>;
	};
	Color?: new (color: string | number) => object;
	Vector2?: new (x: number, y: number) => unknown;
	Raycaster?: new () => {
		setFromCamera?: (coords: unknown, camera: unknown) => void;
		intersectObjects?: (
			objects: unknown[],
			recursive?: boolean
		) => Array<{
			object: unknown;
			distance: number;
			point?: { x: number; y: number; z: number };
		}>;
	};
	GLTFLoader?: new () => {
		loadAsync?: (url: string) => Promise<{
			scene?: object;
			animations?: Array<{ name?: string }>;
		}>;
	};
	AnimationMixer?: new (root: object) => {
		clipAction?: (clip: { name?: string }) => { play?: () => void };
		update?: (dt: number) => void;
	};
	EffectComposer?: new (renderer: unknown) => {
		addPass?: (pass: unknown) => void;
		setSize?: (width: number, height: number) => void;
		render?: () => void;
		dispose?: () => void;
	};
	RenderPass?: new (scene: unknown, camera: unknown) => object;
	UnrealBloomPass?: new (
		resolution: unknown,
		strength: number,
		radius: number,
		threshold: number
	) => {
		strength?: number;
		radius?: number;
		threshold?: number;
		dispose?: () => void;
	};
	[key: string]: unknown;
}

const DEFAULT_THREE_VERTEX_GLSL = `varying vec2 vUv;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

function parseHexToVec3(hex = '#22d3ee'): [number, number, number] {
	const clean = hex.replace('#', '');
	const num = Number.parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
	if (Number.isNaN(num)) return [0.13, 0.83, 0.93];
	return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

export interface ThreeAdapterOptions {
	antialias?: boolean;
	powerPreference?: 'high-performance' | 'low-power';
	toneMapping?: 'aces' | 'neutral' | 'none';
	/** Optional `three` namespace for live `WebGPURenderer` / `WebGLRenderer` rendering. */
	runtime?: ThreeRuntimeNamespace;
}

export type ThreeProxyClass =
	| 'Mesh'
	| 'Group'
	| 'PerspectiveCamera'
	| 'OrthographicCamera'
	| 'DirectionalLight'
	| 'AmbientLight'
	| 'PointLight'
	| 'MeshStandardMaterial'
	| 'BoxGeometry'
	| 'SphereGeometry'
	| 'TorusGeometry';

function resolveThreeRuntime(explicit?: ThreeRuntimeNamespace): ThreeRuntimeNamespace | undefined {
	if (explicit) return explicit;
	const g = globalThis as { THREE?: ThreeRuntimeNamespace };
	return g.THREE;
}

const THREE_TEXTURE_CACHE = new WeakMap<AdapterRootHandle, Map<string, { dispose?: () => void }>>();

interface ThreePostProcessState {
	composer?: {
		addPass?: (pass: unknown) => void;
		setSize?: (width: number, height: number) => void;
		render?: () => void;
		dispose?: () => void;
	};
	bloomPass?: {
		strength?: number;
		radius?: number;
		threshold?: number;
		dispose?: () => void;
	};
	camera?: unknown;
	bloom: boolean;
	threshold: number;
	intensity: number;
}

const THREE_POSTPROCESS_STATE = new WeakMap<AdapterRootHandle, ThreePostProcessState>();

function getThreeTextureCache(root: AdapterRootHandle): Map<string, { dispose?: () => void }> {
	let cache = THREE_TEXTURE_CACHE.get(root);
	if (!cache) {
		cache = new Map();
		THREE_TEXTURE_CACHE.set(root, cache);
	}
	return cache;
}

function loadThreeTexture(
	rt: ThreeRuntimeNamespace,
	root: AdapterRootHandle,
	url: string,
	uvScale?: [number, number]
): Promise<unknown> | null {
	if (!rt.TextureLoader) return null;
	const u = uvScale?.[0] ?? 1;
	const v = uvScale?.[1] ?? 1;
	const key = `${url}|${u},${v}`;
	const cache = getThreeTextureCache(root);
	const cached = cache.get(key);
	if (cached) return Promise.resolve(cached);

	const loader = new rt.TextureLoader();
	const promise = loader.loadAsync?.(url);
	if (!promise) return null;
	return promise.then((tex) => {
		if (tex && typeof tex === 'object') {
			const texObj = tex as {
				repeat?: { set?: (x: number, y: number) => void };
				wrapS?: number;
				wrapT?: number;
				needsUpdate?: boolean;
				dispose?: () => void;
			};
			if ((u !== 1 || v !== 1) && texObj.repeat?.set) {
				if (rt.RepeatWrapping !== undefined) {
					texObj.wrapS = rt.RepeatWrapping;
					texObj.wrapT = rt.RepeatWrapping;
				}
				texObj.repeat.set(u, v);
				texObj.needsUpdate = true;
			}
			cache.set(key, texObj);
		}
		return tex;
	});
}

function applyThreePbrMaps(
	rt: ThreeRuntimeNamespace | undefined,
	root: AdapterRootHandle,
	mat: ThreeMaterialLike | undefined,
	props: SceneNodeDescriptor['props']
): void {
	if (!rt?.TextureLoader || !mat) return;
	const slots: Array<
		[
			keyof Pick<SceneNodeDescriptor['props'], 'map' | 'normalMap' | 'roughnessMap' | 'aoMap'>,
			string | undefined
		]
	> = [
		['map', props.map],
		['normalMap', props.normalMap],
		['roughnessMap', props.roughnessMap],
		['aoMap', props.aoMap]
	];
	for (const [slot, url] of slots) {
		if (!url) continue;
		const loaded = loadThreeTexture(rt, root, url, props.uvScale);
		if (!loaded) continue;
		void loaded
			.then((tex) => {
				if (tex) {
					mat[slot] = tex;
					mat.needsUpdate = true;
				}
			})
			.catch((err) => {
				props.onerror?.(err instanceof Error ? err : new Error(String(err)));
			});
	}
}

function syncThreeInstancedMatrices(
	rt: ThreeRuntimeNamespace | undefined,
	descriptor: SceneNodeDescriptor,
	allNodes: SceneNodeDescriptor[],
	elapsed: number
): number {
	const instMesh = descriptor.nativeHandle as
		| {
				count?: number;
				instanceMatrix?: { needsUpdate?: boolean };
				setMatrixAt?: (index: number, matrix: unknown) => void;
				setColorAt?: (index: number, color: object) => void;
		  }
		| undefined;
	if (!instMesh?.setMatrixAt || !rt?.Matrix4) return 0;

	const maxCount = Math.max(1, instMesh.count ?? descriptor.props.instanceCount ?? 64);
	const items = resolveInstanceTransforms(descriptor, allNodes, elapsed, maxCount);
	const mat = new rt.Matrix4();
	const scratch = new Float32Array(16);

	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		writeMatrix4ColumnMajor(scratch, 0, item.position, item.rotation, item.scale ?? 0.25);
		const m = mat.fromArray ? mat.fromArray(scratch) : mat;
		instMesh.setMatrixAt(i, m);
		if (item.color && instMesh.setColorAt && rt.Color) {
			instMesh.setColorAt(i, new rt.Color(item.color));
		}
	}
	if (instMesh.instanceMatrix) {
		instMesh.instanceMatrix.needsUpdate = true;
	}
	return items.length;
}

function applyThreeTransform(handle: unknown, props: SceneNodeDescriptor['props']): void {
	if (!handle || typeof handle !== 'object') return;
	const obj = handle as {
		position?: { set?: (x: number, y: number, z: number) => void };
		rotation?: { set?: (x: number, y: number, z: number) => void };
		scale?: { set?: (x: number, y: number, z: number) => void };
		visible?: boolean;
	};
	if (props.position && obj.position?.set) {
		obj.position.set(props.position[0], props.position[1], props.position[2]);
	}
	if (props.rotation && obj.rotation?.set) {
		obj.rotation.set(props.rotation[0], props.rotation[1], props.rotation[2]);
	}
	if (props.scale !== undefined && obj.scale?.set) {
		if (typeof props.scale === 'number') {
			obj.scale.set(props.scale, props.scale, props.scale);
		} else {
			obj.scale.set(props.scale[0], props.scale[1], props.scale[2]);
		}
	}
	if (props.visible !== undefined) {
		obj.visible = props.visible;
	}
}

function applyThreeNativeProps(handle: unknown, nativeProps?: Record<string, unknown>): void {
	if (!handle || typeof handle !== 'object' || !nativeProps) return;
	const rec = handle as Record<string, unknown>;
	for (const [k, v] of Object.entries(nativeProps)) {
		if (v === undefined) continue;
		const existing = rec[k] as { set?: (...args: unknown[]) => void } | undefined;
		if (
			existing &&
			typeof existing === 'object' &&
			typeof existing.set === 'function' &&
			Array.isArray(v)
		) {
			existing.set(...v);
		} else {
			rec[k] = v;
		}
	}
}

function applyThreeToneMapping(
	rt: ThreeRuntimeNamespace,
	renderer: unknown,
	mode: 'aces' | 'neutral' | 'none' | undefined,
	exposure: number | undefined
): void {
	if (!renderer || typeof renderer !== 'object') return;
	const r = renderer as { toneMapping?: number; toneMappingExposure?: number };
	if (mode === 'aces' && rt.ACESFilmicToneMapping !== undefined) {
		r.toneMapping = rt.ACESFilmicToneMapping;
	} else if (mode === 'neutral' && rt.NeutralToneMapping !== undefined) {
		r.toneMapping = rt.NeutralToneMapping;
	} else if (mode === 'none' && rt.NoToneMapping !== undefined) {
		r.toneMapping = rt.NoToneMapping;
	}
	if (exposure !== undefined) {
		r.toneMappingExposure = exposure;
	}
}

function createThreeProceduralEnvironment(
	rt: ThreeRuntimeNamespace,
	renderer: unknown,
	preset: string
): { texture: unknown; dispose: () => void } | null {
	if (!rt.CanvasTexture || typeof document === 'undefined') return null;
	const canvas = document.createElement('canvas');
	canvas.width = 128;
	canvas.height = 64;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
	if (preset === 'night') {
		grad.addColorStop(0, '#09112b');
		grad.addColorStop(0.5, '#1e293b');
		grad.addColorStop(1, '#020617');
	} else if (preset === 'sunset') {
		grad.addColorStop(0, '#311042');
		grad.addColorStop(0.45, '#f97316');
		grad.addColorStop(0.6, '#7c2d12');
		grad.addColorStop(1, '#0f172a');
	} else {
		grad.addColorStop(0, '#e0f2fe');
		grad.addColorStop(0.45, '#38bdf8');
		grad.addColorStop(0.55, '#1e293b');
		grad.addColorStop(1, '#090d16');
	}
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, canvas.width, canvas.height);

	// Softbox highlights for crisp PBR specular reflections
	ctx.fillStyle = preset === 'night' ? 'rgba(99, 102, 241, 0.7)' : 'rgba(255, 255, 255, 0.85)';
	ctx.fillRect(22, 10, 26, 12);
	ctx.fillStyle = preset === 'sunset' ? 'rgba(251, 146, 60, 0.8)' : 'rgba(56, 189, 248, 0.65)';
	ctx.fillRect(82, 14, 24, 10);

	const rawTex = new rt.CanvasTexture(canvas) as {
		mapping?: number;
		dispose?: () => void;
	};
	if (rt.EquirectangularReflectionMapping !== undefined) {
		rawTex.mapping = rt.EquirectangularReflectionMapping;
	}

	if (rt.PMREMGenerator && renderer) {
		try {
			const pmrem = new rt.PMREMGenerator(renderer);
			const pmremTarget = pmrem.fromEquirectangular?.(rawTex);
			rawTex.dispose?.();
			pmrem.dispose?.();
			if (pmremTarget?.texture) {
				const envTex = pmremTarget.texture;
				return { texture: envTex, dispose: () => envTex.dispose?.() };
			}
		} catch {
			// Fall back to direct equirectangular CanvasTexture when PMREM is unavailable
		}
	}

	return { texture: rawTex, dispose: () => rawTex.dispose?.() };
}

export function createThreeTslBinding(shader: ShaderSource, backend: ResolvedBackend) {
	return {
		compiler: 'Three Shading Language (TSL)',
		target: backend === 'webgpu' ? 'WGSL' : 'GLSL 300 es',
		source: shader.tsl ?? (backend === 'webgpu' ? shader.wgsl : shader.glsl)
	};
}

/**
 * Creates a Three.js adapter powered by `WebGPURenderer` with automatic WebGL2 backend fallback,
 * optional live `three` runtime bridge (`options.runtime` or `globalThis.THREE`),
 * and TSL node shader bindings.
 */
export function createThreeAdapter(options: ThreeAdapterOptions = {}): RenderAdapter {
	const antialias = options.antialias ?? true;

	return createBaseAdapter({
		id: 'three',
		label: 'Three.js WebGPU',
		version: 'r175+',
		dimension: '3d',
		defaultPassMode: '3d',
		initSnippet: `const renderer = new WebGPURenderer({
  canvas,
  antialias: ${antialias},
  forceWebGL: backend === 'webgl2'
});
await renderer.init();
const scene = new THREE.Scene();`,

		async onCreateRoot(canvas, backend, sharedGpuDevice) {
			const rt = resolveThreeRuntime(options.runtime);
			if (rt?.Scene && (rt.WebGPURenderer || rt.WebGLRenderer)) {
				try {
					let nativeEngine: unknown;
					let resolvedBackend: ResolvedBackend = backend;
					if (backend === 'webgpu' && rt.WebGPURenderer) {
						try {
							const renderer = new rt.WebGPURenderer({
								canvas,
								antialias,
								forceWebGL: false,
								...(isHardwareGpuDevice(sharedGpuDevice) ? { device: sharedGpuDevice } : {})
							});
							await renderer.init?.();
							nativeEngine = renderer;
							resolvedBackend = 'webgpu';
						} catch {
							if (rt.WebGLRenderer) {
								nativeEngine = new rt.WebGLRenderer({ canvas, antialias });
								resolvedBackend = 'webgl2';
							}
						}
					} else if (rt.WebGLRenderer) {
						nativeEngine = new rt.WebGLRenderer({ canvas, antialias });
						resolvedBackend = 'webgl2';
					} else if (rt.WebGPURenderer) {
						const renderer = new rt.WebGPURenderer({ canvas, antialias, forceWebGL: true });
						await renderer.init?.();
						nativeEngine = renderer;
						resolvedBackend = 'webgl2';
					}
					const w = canvas.clientWidth || 720;
					const h = canvas.clientHeight || 480;
					(
						nativeEngine as { setSize?: (w: number, h: number, s?: boolean) => void } | undefined
					)?.setSize?.(w, h, false);
					const shadowMap = (nativeEngine as { shadowMap?: { enabled?: boolean } } | undefined)
						?.shadowMap;
					if (shadowMap && typeof shadowMap === 'object') {
						shadowMap.enabled = true;
					}
					applyThreeToneMapping(rt, nativeEngine, options.toneMapping ?? 'aces', 1.0);

					const nativeScene = new rt.Scene();
					if (rt.Color) {
						nativeScene.background = new rt.Color('#060a14');
					}
					const extractedDevice = (nativeEngine as { backend?: { device?: unknown } } | undefined)
						?.backend?.device;
					return {
						nativeEngine,
						nativeScene,
						resolvedBackend,
						sharedGpuDevice: extractedDevice ?? sharedGpuDevice
					};
				} catch {
					// Fall back to software projection metadata handle
				}
			}

			return {
				nativeEngine: {
					kind: 'THREE.WebGPURenderer',
					backend,
					antialias,
					sharedGpuDevice
				},
				nativeScene: {
					kind: 'THREE.Scene'
				}
			};
		},

		onCreateNode(root: AdapterRootHandle, descriptor: SceneNodeDescriptor) {
			const rt = resolveThreeRuntime(options.runtime);
			const scene = root.nativeScene as ThreeSceneLike | undefined;

			if (rt && scene && typeof scene.add === 'function') {
				let obj: object | undefined;
				let geom: { dispose?: () => void } | undefined;
				let mat: ThreeMaterialLike | undefined;
				let tex: { dispose?: () => void } | undefined;

				if (descriptor.type === 'html') {
					return { htmlOverlay: true, dispose: () => undefined };
				}

				if (descriptor.type === 'environment') {
					const preset = descriptor.props.envPreset ?? 'studio';
					const presetBg: Record<string, string> = {
						studio: '#0b1222',
						night: '#040712',
						sunset: '#1f1224'
					};
					if (descriptor.props.envBackground !== false && rt.Color) {
						scene.background = new rt.Color(presetBg[preset] ?? '#0b1222');
					}
					let createdEnv: { texture: unknown; dispose: () => void } | null = null;
					if (descriptor.props.envUrl && rt.RGBELoader) {
						const loader = new rt.RGBELoader();
						void loader
							.loadAsync?.(descriptor.props.envUrl)
							.then((envTex) => {
								scene.environment = envTex;
							})
							.catch(() => undefined);
					} else {
						createdEnv = createThreeProceduralEnvironment(rt, root.nativeEngine, preset);
						if (createdEnv) {
							scene.environment = createdEnv.texture;
						}
					}
					if (descriptor.props.envIntensity !== undefined) {
						(scene as Record<string, unknown>).environmentIntensity = descriptor.props.envIntensity;
					}
					applyThreeToneMapping(
						rt,
						root.nativeEngine,
						descriptor.props.toneMapping ?? 'aces',
						descriptor.props.exposure ?? 1
					);
					return {
						environment: true,
						environmentTexture: createdEnv?.texture ?? scene.environment,
						dispose: () => {
							if (createdEnv) {
								if (scene.environment === createdEnv.texture) {
									scene.environment = null;
								}
								createdEnv.dispose();
							}
						}
					};
				}

				if (descriptor.type === 'grid' && rt.GridHelper) {
					const grid = new rt.GridHelper(
						descriptor.props.gridSize ?? 12,
						descriptor.props.gridDivisions ?? 12,
						descriptor.props.gridAccentColor ?? '#38bdf8',
						descriptor.props.color ?? '#334155'
					);
					applyThreeTransform(grid, descriptor.props);
					scene.add(grid);
					return {
						...grid,
						dispose: () => {
							scene.remove?.(grid);
							grid.dispose?.();
						}
					};
				}

				if (descriptor.type === 'postprocess') {
					applyThreeToneMapping(rt, root.nativeEngine, 'aces', descriptor.props.exposure ?? 1);
					const ppState: ThreePostProcessState = {
						bloom: descriptor.props.bloom ?? true,
						threshold: descriptor.props.bloomThreshold ?? 0.75,
						intensity: descriptor.props.bloomIntensity ?? 0.45
					};
					THREE_POSTPROCESS_STATE.set(root, ppState);
					return {
						postprocess: true,
						dispose: () => {
							const current = THREE_POSTPROCESS_STATE.get(root);
							if (current === ppState) {
								current.bloomPass?.dispose?.();
								current.composer?.dispose?.();
								THREE_POSTPROCESS_STATE.delete(root);
							}
						}
					};
				}

				if (
					descriptor.type === 'line' &&
					rt.Line &&
					rt.LineBasicMaterial &&
					rt.BufferGeometry &&
					rt.Float32BufferAttribute
				) {
					const pts = descriptor.props.points ?? [];
					const arr = new Float32Array(pts.length * 3);
					for (let i = 0; i < pts.length; i++) {
						arr[i * 3] = pts[i][0];
						arr[i * 3 + 1] = pts[i][1];
						arr[i * 3 + 2] = pts[i][2];
					}
					const lineGeom = new rt.BufferGeometry();
					lineGeom.setAttribute?.('position', new rt.Float32BufferAttribute(arr, 3));
					const lineMat = new rt.LineBasicMaterial({
						color: descriptor.props.color ?? '#38bdf8',
						linewidth: descriptor.props.lineWidth ?? 2,
						transparent: (descriptor.props.opacity ?? 0.95) < 1,
						opacity: descriptor.props.opacity ?? 0.95
					});
					geom = lineGeom;
					mat = lineMat;
					obj = new rt.Line(lineGeom, lineMat);
				} else if (
					(descriptor.type === 'mesh' ||
						descriptor.type === 'rigidbody' ||
						descriptor.type === 'asset' ||
						descriptor.type === 'instanced') &&
					(rt.Mesh || rt.InstancedMesh) &&
					(rt.MeshPhysicalMaterial || rt.MeshStandardMaterial || rt.ShaderMaterial)
				) {
					const geomMap: Record<string, (new () => { dispose?: () => void }) | undefined> = {
						box: rt.BoxGeometry,
						sphere: rt.SphereGeometry,
						torus: rt.TorusGeometry,
						cylinder: rt.CylinderGeometry,
						icosahedron: rt.IcosahedronGeometry,
						plane: rt.PlaneGeometry
					};
					if (descriptor.props.customGeometry && rt.BufferGeometry && rt.Float32BufferAttribute) {
						const custom = descriptor.props.customGeometry;
						const bg = new rt.BufferGeometry();
						const posArr =
							custom.positions instanceof Float32Array
								? custom.positions
								: new Float32Array(custom.positions);
						bg.setAttribute?.('position', new rt.Float32BufferAttribute(posArr, 3));
						if (custom.normals?.length) {
							const normArr =
								custom.normals instanceof Float32Array
									? custom.normals
									: new Float32Array(custom.normals);
							bg.setAttribute?.('normal', new rt.Float32BufferAttribute(normArr, 3));
						} else {
							bg.computeVertexNormals?.();
						}
						if (custom.uvs?.length) {
							const uvArr =
								custom.uvs instanceof Float32Array ? custom.uvs : new Float32Array(custom.uvs);
							bg.setAttribute?.('uv', new rt.Float32BufferAttribute(uvArr, 2));
						}
						if (custom.indices?.length) {
							bg.setIndex?.(Array.from(custom.indices));
						}
						geom = bg;
					} else {
						const GeomCtor = geomMap[descriptor.props.geometry ?? 'box'] ?? rt.BoxGeometry;
						geom = GeomCtor ? new GeomCtor() : undefined;
					}
					if (descriptor.props.shader && rt.ShaderMaterial) {
						const tslBinding = createThreeTslBinding(descriptor.props.shader, root.backend);
						const opacity = descriptor.props.opacity ?? 1;
						mat = new rt.ShaderMaterial({
							vertexShader: DEFAULT_THREE_VERTEX_GLSL,
							fragmentShader: descriptor.props.shader.glsl,
							uniforms: {
								uTime: { value: 0 },
								uShift: { value: 0.4 },
								uColor: { value: parseHexToVec3(descriptor.props.color) },
								...(descriptor.props.shader.uniforms ?? {})
							},
							transparent: opacity < 1 || descriptor.props.shader.name === 'EnergyShieldFresnel',
							wireframe: descriptor.props.wireframe ?? false
						});
						(mat as Record<string, unknown>).ussgTslBinding = tslBinding;
					} else {
						const MatCtor = rt.MeshPhysicalMaterial ?? rt.MeshStandardMaterial;
						if (MatCtor) {
							const opacity = descriptor.props.opacity ?? 1;
							mat = new MatCtor({
								color: descriptor.props.color ?? '#38bdf8',
								emissive: descriptor.props.emissive ?? '#000000',
								wireframe: descriptor.props.wireframe ?? false,
								metalness: descriptor.props.metalness ?? 0.45,
								roughness: descriptor.props.roughness ?? 0.35,
								opacity,
								transparent: opacity < 1
							});
						}
					}
					applyThreePbrMaps(rt, root, mat, descriptor.props);

					if (descriptor.type === 'instanced' && rt.InstancedMesh) {
						const count = Math.max(
							1,
							descriptor.props.instances?.length ?? descriptor.props.instanceCount ?? 64
						);
						const inst = new rt.InstancedMesh(geom, mat, count);
						obj = inst;
						descriptor.nativeHandle = inst;
						syncThreeInstancedMatrices(rt, descriptor, [descriptor], 0);
					} else if (rt.Mesh) {
						obj = new rt.Mesh(geom, mat);
					}
					if (obj) {
						(obj as Record<string, unknown>).castShadow = descriptor.props.castShadow ?? true;
						(obj as Record<string, unknown>).receiveShadow = descriptor.props.receiveShadow ?? true;
					}

					if (descriptor.type === 'asset' && descriptor.props.assetUrl) {
						if (descriptor.props.assetKind === 'gltf' && rt.GLTFLoader) {
							const loader = new rt.GLTFLoader();
							void loader
								.loadAsync?.(descriptor.props.assetUrl)
								.then((gltf) => {
									if (gltf?.scene) {
										const sceneRec = gltf.scene as {
											traverse?: (fn: (child: Record<string, unknown>) => void) => void;
										};
										sceneRec.traverse?.((child) => {
											child.castShadow = descriptor.props.castShadow ?? true;
											child.receiveShadow = descriptor.props.receiveShadow ?? true;
										});
										if (typeof (obj as { add?: (c: object) => void }).add === 'function') {
											(obj as { add: (c: object) => void }).add(gltf.scene);
										}
										if (gltf.animations?.length && rt.AnimationMixer && obj) {
											const mixer = new rt.AnimationMixer(gltf.scene);
											const selected =
												typeof descriptor.props.animation === 'number'
													? gltf.animations[descriptor.props.animation]
													: typeof descriptor.props.animation === 'string'
														? gltf.animations.find((a) => a.name === descriptor.props.animation)
														: gltf.animations[0];
											if (descriptor.props.autoplay !== false && selected) {
												mixer.clipAction?.(selected)?.play?.();
											}
											(obj as Record<string, unknown>).__ussgMixer = mixer;
										}
									}
									descriptor.props.onload?.({
										key: descriptor.props.assetKey ?? descriptor.name,
										url: descriptor.props.assetUrl ?? '',
										animations: (gltf?.animations ?? []).map((a, idx) => a.name ?? `Clip_${idx}`),
										meshes: 1
									});
								})
								.catch((err) => {
									descriptor.props.onerror?.(err instanceof Error ? err : new Error(String(err)));
								});
						} else if (descriptor.props.assetKind === 'texture' && rt.TextureLoader && mat) {
							const loader = new rt.TextureLoader();
							void loader.loadAsync?.(descriptor.props.assetUrl).then((loaded) => {
								if (mat) mat.map = loaded;
							});
						} else if (descriptor.props.assetKind === 'hdri' && rt.RGBELoader) {
							const loader = new rt.RGBELoader();
							void loader.loadAsync?.(descriptor.props.assetUrl).then((envTex) => {
								scene.environment = envTex;
							});
						}
					}
				} else if (
					descriptor.type === 'text' &&
					rt.Sprite &&
					rt.SpriteMaterial &&
					rt.CanvasTexture
				) {
					const texCanvas =
						typeof document !== 'undefined' ? document.createElement('canvas') : undefined;
					if (texCanvas) {
						texCanvas.width = 512;
						texCanvas.height = 144;
						const ctx = texCanvas.getContext('2d');
						if (ctx) {
							ctx.clearRect(0, 0, 512, 144);
							ctx.fillStyle = 'rgba(7, 11, 20, 0.85)';
							ctx.fillRect(6, 10, 500, 124);
							ctx.strokeStyle = descriptor.props.color ?? '#22d3ee';
							ctx.lineWidth = 3;
							ctx.strokeRect(6, 10, 500, 124);
							ctx.fillStyle = descriptor.props.color ?? '#f8fafc';
							ctx.font = '700 30px Inter, system-ui, sans-serif';
							ctx.textAlign = 'center';
							ctx.fillText(descriptor.props.text ?? descriptor.name, 256, 62);
							if (descriptor.props.subtext) {
								ctx.fillStyle = '#94a3b8';
								ctx.font = '500 19px JetBrains Mono, monospace';
								ctx.fillText(descriptor.props.subtext, 256, 104);
							}
						}
						tex = new rt.CanvasTexture(texCanvas);
						mat = new rt.SpriteMaterial({ map: tex, transparent: true });
						const sprite = new rt.Sprite(mat);
						sprite.scale?.set?.(2.6, 0.74, 1);
						obj = sprite;
					}
				} else if (
					descriptor.type === 'compute' &&
					rt.Points &&
					rt.BufferGeometry &&
					rt.Float32BufferAttribute &&
					rt.PointsMaterial
				) {
					const count = Math.min(1200, descriptor.props.particles ?? 360);
					const positions = new Float32Array(count * 3);
					for (let i = 0; i < count; i++) {
						const angle = (i / count) * Math.PI * 6;
						const rad = 1.2 + (i % 40) * 0.045;
						positions[i * 3] = Math.cos(angle) * rad;
						positions[i * 3 + 1] = ((i % 15) - 7) * 0.08;
						positions[i * 3 + 2] = Math.sin(angle) * rad;
					}
					const pGeom = new rt.BufferGeometry();
					pGeom.setAttribute?.('position', new rt.Float32BufferAttribute(positions, 3));
					mat = new rt.PointsMaterial({
						color: descriptor.props.color ?? '#22d3ee',
						size: 0.06,
						transparent: true,
						opacity: 0.85
					});
					geom = pGeom;
					obj = new rt.Points(pGeom, mat);
				} else if (descriptor.type === 'camera') {
					if (descriptor.props.cameraType === 'orthographic' && rt.OrthographicCamera) {
						obj = new rt.OrthographicCamera(-5, 5, 4, -4, 0.1, 100) as object;
					} else if (rt.PerspectiveCamera) {
						const aspect =
							(root.canvas.clientWidth || root.canvas.width || 720) /
							Math.max(1, root.canvas.clientHeight || root.canvas.height || 480);
						const cam = new rt.PerspectiveCamera(
							descriptor.props.fov ?? 48,
							aspect,
							descriptor.props.near ?? 0.1,
							descriptor.props.far ?? 100
						);
						const pos = descriptor.props.position ?? [0, 2.2, 6.4];
						cam.position?.set?.(pos[0], pos[1], pos[2]);
						const tgt = descriptor.props.target ?? [0, 0, 0];
						cam.lookAt?.(tgt[0], tgt[1], tgt[2]);
						obj = cam as object;
					}
				} else if (descriptor.type === 'light') {
					const intensity = descriptor.props.intensity ?? 1.1;
					const color = descriptor.props.color ?? '#ffffff';
					if (descriptor.props.lightType === 'ambient' && rt.AmbientLight) {
						obj = new rt.AmbientLight(color, intensity);
					} else if (descriptor.props.lightType === 'hemispheric' && rt.HemisphereLight) {
						obj = new rt.HemisphereLight(color, '#1e293b', intensity);
					} else if (descriptor.props.lightType === 'point' && rt.PointLight) {
						obj = new rt.PointLight(color, intensity);
					} else if (rt.DirectionalLight) {
						obj = new rt.DirectionalLight(color, intensity);
					}
					if (
						obj &&
						descriptor.props.castShadow &&
						(descriptor.props.lightType === 'directional' || descriptor.props.lightType === 'point')
					) {
						const lightObj = obj as {
							castShadow?: boolean;
							shadow?: { mapSize?: { set?: (w: number, h: number) => void } };
						};
						lightObj.castShadow = true;
						const mapSize = descriptor.props.shadowMapSize ?? 1024;
						lightObj.shadow?.mapSize?.set?.(mapSize, mapSize);
					}
				} else if (descriptor.type === 'group' && rt.Group) {
					obj = new rt.Group();
				} else if (descriptor.proxyClass && typeof rt[descriptor.proxyClass] === 'function') {
					const Ctor = rt[descriptor.proxyClass] as new (...args: unknown[]) => object;
					const ctorArgs = descriptor.props.constructorArgs ?? [];
					obj = new Ctor(...ctorArgs);
					applyThreeNativeProps(obj, descriptor.props.nativeProps);
				}

				if (obj) {
					const rec = obj as Record<string, unknown>;
					rec.name = descriptor.name;
					applyThreeTransform(obj, descriptor.props);
					applyThreeNativeProps(obj, descriptor.props.nativeProps);
					scene.add(obj);
					rec.dispose = () => {
						const parentObj = rec.parent as { remove?: (o: object) => void } | undefined;
						if (parentObj?.remove) {
							parentObj.remove(obj);
						} else {
							scene.remove?.(obj);
						}
						geom?.dispose?.();
						mat?.dispose?.();
						tex?.dispose?.();
					};
					return obj;
				}
			}

			return {
				threeType: descriptor.proxyClass ?? descriptor.type,
				name: descriptor.name,
				tsl: descriptor.props.shader
					? createThreeTslBinding(descriptor.props.shader, root.backend)
					: undefined,
				dispose: () => undefined
			};
		},

		onAttachChild(root, parentHandle, childHandle) {
			if (!parentHandle || !childHandle || typeof parentHandle !== 'object') return;
			const parentObj = parentHandle as { add?: (c: unknown) => void };
			if (typeof parentObj.add === 'function') {
				const scene = root.nativeScene as ThreeSceneLike | undefined;
				scene?.remove?.(childHandle);
				parentObj.add(childHandle);
			}
		},

		onDetachChild(_root, parentHandle, childHandle) {
			if (!parentHandle || !childHandle || typeof parentHandle !== 'object') return;
			const parentObj = parentHandle as { remove?: (c: unknown) => void };
			parentObj.remove?.(childHandle);
		},

		onUpdateProp(root, node, key) {
			const rt = resolveThreeRuntime(options.runtime);
			if (node.type === 'environment' || node.type === 'postprocess') {
				if (rt) {
					applyThreeToneMapping(
						rt,
						root.nativeEngine,
						node.props.toneMapping ?? 'aces',
						node.props.exposure ?? 1
					);
				}
				if (node.type === 'postprocess') {
					const ppState = THREE_POSTPROCESS_STATE.get(root);
					if (ppState) {
						ppState.bloom = node.props.bloom ?? true;
						ppState.threshold = node.props.bloomThreshold ?? 0.75;
						ppState.intensity = node.props.bloomIntensity ?? 0.45;
						if (ppState.bloomPass) {
							ppState.bloomPass.strength = ppState.intensity;
							ppState.bloomPass.threshold = ppState.threshold;
						}
					}
				}
				return;
			}
			if (node.nativeHandle) {
				applyThreeTransform(node.nativeHandle, node.props);
				if (key === 'nativeProps') {
					applyThreeNativeProps(node.nativeHandle, node.props.nativeProps);
				}
				const mat = (node.nativeHandle as { material?: ThreeMaterialLike }).material;
				if (mat) {
					if (node.props.color) mat.color?.set?.(node.props.color);
					if (node.props.emissive) mat.emissive?.set?.(node.props.emissive);
					if (node.props.wireframe !== undefined) mat.wireframe = node.props.wireframe;
					if (node.props.opacity !== undefined) {
						mat.opacity = node.props.opacity;
						mat.transparent = node.props.opacity < 1;
					}
					if (node.props.metalness !== undefined) mat.metalness = node.props.metalness;
					if (node.props.roughness !== undefined) mat.roughness = node.props.roughness;
					if (
						key === 'map' ||
						key === 'normalMap' ||
						key === 'roughnessMap' ||
						key === 'aoMap' ||
						key === 'uvScale'
					) {
						applyThreePbrMaps(rt, root, mat, node.props);
					}
				}
				if (
					node.type === 'instanced' &&
					(key === 'instances' || key === 'instanceCount' || key === 'computeSource')
				) {
					syncThreeInstancedMatrices(rt, node, [node], 0);
				}
			}
		},

		onDestroyRoot(root) {
			const cache = THREE_TEXTURE_CACHE.get(root);
			if (cache) {
				for (const tex of cache.values()) {
					tex.dispose?.();
				}
				cache.clear();
				THREE_TEXTURE_CACHE.delete(root);
			}
			const ppState = THREE_POSTPROCESS_STATE.get(root);
			if (ppState) {
				ppState.bloomPass?.dispose?.();
				ppState.composer?.dispose?.();
				THREE_POSTPROCESS_STATE.delete(root);
			}
		},

		onResize(root, width, height) {
			const renderer = root.nativeEngine as
				{ setSize?: (w: number, h: number, s?: boolean) => void } | undefined;
			renderer?.setSize?.(width, height, false);
			THREE_POSTPROCESS_STATE.get(root)?.composer?.setSize?.(width, height);

			const scene = root.nativeScene as ThreeSceneLike | undefined;
			const aspect = width / Math.max(1, height);
			for (const child of scene?.children ?? []) {
				const cam = child as {
					isPerspectiveCamera?: boolean;
					aspect?: number;
					updateProjectionMatrix?: () => void;
				};
				if (cam.isPerspectiveCamera) {
					cam.aspect = aspect;
					cam.updateProjectionMatrix?.();
				}
			}
		},

		onRenderFrame(root, nodes, elapsed, dt, orbit): Partial<RenderPassStats> | void {
			let activeCamera: unknown = null;
			let computeParticles = 0;

			for (const n of nodes) {
				if (n.props.visible === false) continue;

				if (n.type === 'camera' && n.nativeHandle) {
					activeCamera = n.nativeHandle;
					const cam = n.nativeHandle as {
						position?: { set?: (x: number, y: number, z: number) => void };
						lookAt?: (x: number, y: number, z: number) => void;
					};
					const tgt = orbit.target ?? n.props.target ?? [0, 0, 0];
					const r = orbit.distance;
					const cx = Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * r;
					const cy = Math.sin(orbit.pitch) * r + 0.6;
					const cz = Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * r;
					cam.position?.set?.(tgt[0] + cx, tgt[1] + cy, tgt[2] + cz);
					cam.lookAt?.(tgt[0], tgt[1], tgt[2]);
				}

				if (n.props.autoRotate && n.type !== 'rigidbody') {
					const rot = n.props.rotation ?? [0, 0, 0];
					const speed = n.props.rotationSpeed ?? 0.65;
					n.props.rotation = [rot[0], rot[1] + dt * speed, rot[2]];
					if (n.nativeHandle) {
						applyThreeTransform(n.nativeHandle, n.props);
					}
				}

				if (n.nativeHandle && (n.type === 'rigidbody' || n.props.physics?.enabled)) {
					applyThreeTransform(n.nativeHandle, n.props);
				}

				if (n.nativeHandle && typeof n.nativeHandle === 'object') {
					const mixer = (n.nativeHandle as { __ussgMixer?: { update?: (d: number) => void } })
						.__ussgMixer;
					mixer?.update?.(dt);
					const mat = (n.nativeHandle as { material?: ThreeMaterialLike }).material;
					if (mat?.uniforms?.uTime) {
						mat.uniforms.uTime.value = elapsed;
					}

					if (n.type === 'instanced') {
						syncThreeInstancedMatrices(resolveThreeRuntime(options.runtime), n, nodes, elapsed);
					}

					if (n.type === 'compute') {
						const ptsObj = n.nativeHandle as {
							geometry?: {
								getAttribute?: (
									name: string
								) => { array?: Float32Array; needsUpdate?: boolean } | undefined;
							};
							rotation?: { y: number };
						};
						const posAttr = ptsObj.geometry?.getAttribute?.('position');
						if (posAttr?.array) {
							const arr = posAttr.array;
							const count = Math.floor(arr.length / 3);
							computeParticles += count;
							const gpuPositions = getComputePositions(n.id);
							if (gpuPositions && gpuPositions.length >= 3) {
								const gpuCount = Math.floor(gpuPositions.length / 3);
								for (let i = 0; i < count; i++) {
									const srcIdx = (i % gpuCount) * 3;
									arr[i * 3] = gpuPositions[srcIdx];
									arr[i * 3 + 1] = gpuPositions[srcIdx + 1];
									arr[i * 3 + 2] = gpuPositions[srcIdx + 2];
								}
							} else {
								const speedMul = n.props.speed ?? 1;
								const mode = n.props.computeMode ?? 'galaxy';
								for (let i = 0; i < count; i++) {
									const t = elapsed * 0.45 * speedMul + i * 0.14;
									const rad = 1.15 + (i % 35) * 0.055;
									if (mode === 'wave') {
										arr[i * 3 + 1] = Math.sin(arr[i * 3] * 1.6 + elapsed * 2.2) * 0.45;
									} else if (mode === 'vortex') {
										arr[i * 3] = Math.cos(t * 1.4) * rad;
										arr[i * 3 + 2] = Math.sin(t * 1.4) * rad;
										arr[i * 3 + 1] = Math.sin(t * 2.1) * 0.65;
									} else {
										arr[i * 3] = Math.cos(t) * rad;
										arr[i * 3 + 2] = Math.sin(t) * rad;
									}
								}
							}
							posAttr.needsUpdate = true;
						}
					}
				}
			}

			const renderer = root.nativeEngine as
				| {
						render?: (scene: unknown, camera: unknown) => void;
						info?: { render?: { calls?: number; triangles?: number } };
				  }
				| undefined;
			if (renderer?.render && root.nativeScene && activeCamera) {
				const rt = resolveThreeRuntime(options.runtime);
				const ppState = THREE_POSTPROCESS_STATE.get(root);
				let renderedViaComposer = false;
				if (
					ppState?.bloom &&
					rt?.EffectComposer &&
					rt.RenderPass &&
					rt.UnrealBloomPass &&
					rt.Vector2
				) {
					try {
						if (!ppState.composer || ppState.camera !== activeCamera) {
							ppState.bloomPass?.dispose?.();
							ppState.composer?.dispose?.();
							const w = root.canvas.clientWidth || root.canvas.width || 720;
							const h = root.canvas.clientHeight || root.canvas.height || 480;
							const composer = new rt.EffectComposer(renderer);
							const renderPass = new rt.RenderPass(root.nativeScene, activeCamera);
							const bloomPass = new rt.UnrealBloomPass(
								new rt.Vector2(w, h),
								ppState.intensity,
								0.4,
								ppState.threshold
							);
							composer.addPass?.(renderPass);
							composer.addPass?.(bloomPass);
							ppState.composer = composer;
							ppState.bloomPass = bloomPass;
							ppState.camera = activeCamera;
						}
						ppState.composer.render?.();
						renderedViaComposer = true;
					} catch {
						// Fall back to direct renderer.render if EffectComposer fails in mock/headless
					}
				}
				if (!renderedViaComposer) {
					renderer.render(root.nativeScene, activeCamera);
				}
			}
			return {
				drawCalls: renderer?.info?.render?.calls ?? Math.max(1, nodes.length),
				triangles: renderer?.info?.render?.triangles ?? nodes.length * 180,
				computeParticles
			};
		},

		onRaycast(root, nodes, normX, normY) {
			const rt = resolveThreeRuntime(options.runtime);
			const scene = root.nativeScene as ThreeSceneLike | undefined;
			if (!rt?.Raycaster || !rt.Vector2 || !scene) return null;

			const camNode = nodes.find((n) => n.type === 'camera' && n.nativeHandle);
			if (!camNode?.nativeHandle) return null;

			const raycaster = new rt.Raycaster();
			raycaster.setFromCamera?.(new rt.Vector2(normX, normY), camNode.nativeHandle);
			const targets =
				scene.children ?? nodes.map((n) => n.nativeHandle).filter((h): h is object => Boolean(h));
			const hits = raycaster.intersectObjects?.(targets, true) ?? [];
			if (hits.length === 0) return null;

			const first = hits[0];
			const matched = nodes.find((n) => n.nativeHandle === first.object);
			if (!matched) return null;

			return {
				node: matched,
				point: first.point
					? [first.point.x, first.point.y, first.point.z]
					: (matched.props.position ?? [0, 0, 0]),
				normal: [0, 0, 1],
				distance: Number((first.distance ?? 1).toFixed(2)),
				layer: '3d'
			};
		}
	});
}

export const threeAdapter = createThreeAdapter();

/**
 * Dynamically imports `three` plus optional `GLTFLoader` and `EffectComposer`/`UnrealBloomPass`
 * for zero-boilerplate tree-shaken setup.
 */
export async function loadThreeRuntime(options?: {
	gltf?: boolean;
	bloom?: boolean;
}): Promise<ThreeRuntimeNamespace> {
	const includeGltf = options?.gltf ?? true;
	const includeBloom = options?.bloom ?? true;

	const threeCore = await import('three');
	const runtime: ThreeRuntimeNamespace = {
		...(threeCore as unknown as ThreeRuntimeNamespace)
	};

	const extras: Promise<void>[] = [];
	if (includeGltf) {
		extras.push(
			// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
			import('three/examples/jsm/loaders/GLTFLoader.js').then((mod) => {
				runtime.GLTFLoader = mod.GLTFLoader as unknown as ThreeRuntimeNamespace['GLTFLoader'];
			})
		);
	}
	if (includeBloom) {
		extras.push(
			Promise.all([
				// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
				import('three/examples/jsm/postprocessing/EffectComposer.js'),
				// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
				import('three/examples/jsm/postprocessing/RenderPass.js'),
				// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
				import('three/examples/jsm/postprocessing/UnrealBloomPass.js')
			]).then(([composerMod, renderPassMod, bloomPassMod]) => {
				runtime.EffectComposer =
					composerMod.EffectComposer as unknown as ThreeRuntimeNamespace['EffectComposer'];
				runtime.RenderPass =
					renderPassMod.RenderPass as unknown as ThreeRuntimeNamespace['RenderPass'];
				runtime.UnrealBloomPass =
					bloomPassMod.UnrealBloomPass as unknown as ThreeRuntimeNamespace['UnrealBloomPass'];
			})
		);
	}

	if (extras.length > 0) {
		await Promise.all(extras);
	}
	return runtime;
}

/**
 * Layer 1 Dynamic Proxy for Three.js (`<Three.Mesh />`, `<Three.Group />`, etc.).
 */
export const Three: DynamicProxyNamespace<ThreeProxyClass> =
	createProxyNamespace<ThreeProxyClass>('three');

export interface ThrelteMigrationResult {
	code: string;
	stats: {
		tagsMigrated: number;
		eventsUpgraded: number;
		hooksMigrated: number;
		disposalsEliminated: number;
	};
}

/**
 * Deterministic codemod translating legacy Threlte (`<Canvas>`, `<T.*>`, `useTask`, `on:*`)
 * components into unified Svelte 5 `svelte-brush` (USSG) syntax.
 */
export function migrateThrelteCode(source: string): ThrelteMigrationResult {
	let output = source;
	let tagsMigrated = 0;
	let eventsUpgraded = 0;
	let hooksMigrated = 0;
	let disposalsEliminated = 0;

	// 1. Rewrite @threlte/core and @threlte/extras imports
	const usedPrimitives = new Set<string>(['Stage', 'threeAdapter']);
	if (/<T\.(PerspectiveCamera|OrthographicCamera)\b/.test(output)) usedPrimitives.add('Camera');
	if (/<T\.(DirectionalLight|AmbientLight|PointLight|HemisphereLight)\b/.test(output))
		usedPrimitives.add('Light');
	if (/<T\.Group\b/.test(output)) usedPrimitives.add('Group');
	if (/<T\.Mesh\b/.test(output)) usedPrimitives.add('Mesh');
	if (/\buseTask\b/.test(output)) usedPrimitives.add('useTick');
	if (/\buseThrelte\b/.test(output)) usedPrimitives.add('useStage');
	if (
		/<T\.(?!PerspectiveCamera|OrthographicCamera|DirectionalLight|AmbientLight|PointLight|HemisphereLight|Group|Mesh\b)[A-Z]\w*/.test(
			output
		)
	) {
		usedPrimitives.add('Three');
	}

	output = output.replace(/import\s+\{[^}]*\}\s+from\s+['"]@threlte\/core['"];?/g, () => {
		hooksMigrated += 1;
		return `import { ${Array.from(usedPrimitives).join(', ')} } from 'svelte-brush';`;
	});

	output = output.replace(/import\s+\{[^}]*\}\s+from\s+['"]@threlte\/extras['"];?\s*\n?/g, () => {
		hooksMigrated += 1;
		return '';
	});

	// 2. Remove manual interactivity() calls (USSG unifies pointer raycasting out of the box)
	output = output.replace(/^\s*interactivity\(\);\s*\n?/gm, () => {
		hooksMigrated += 1;
		return '';
	});

	// 3. Remove manual .dispose() cleanup boilerplate handled by ResourceRegistry
	output = output.replace(
		/^\s*onDestroy\(\(\)\s*=>\s*\{[^}]*\.dispose\(\)[^}]*\}\);\s*\n?/gm,
		() => {
			disposalsEliminated += 1;
			return '';
		}
	);
	output = output.replace(/^\s*\w+\.dispose\(\);\s*\n?/gm, () => {
		disposalsEliminated += 1;
		return '';
	});
	if (!/\bonDestroy\s*\(/.test(output)) {
		output = output.replace(
			/^\s*import\s+\{\s*onDestroy\s*\}\s+from\s+['"]svelte['"];?\s*\n?/gm,
			''
		);
	}

	// 4. Replace <Canvas ...> / </Canvas> with <Stage adapter={threeAdapter} backend="auto">
	output = output.replace(/<Canvas\b([^>]*)>/g, (_m, attrs: string) => {
		tagsMigrated += 1;
		return `<Stage adapter={threeAdapter} backend="auto"${attrs}>`;
	});
	output = output.replace(/<\/Canvas>/g, () => {
		tagsMigrated += 1;
		return '</Stage>';
	});

	// 5. Upgrade Svelte 4 event syntax (on:click -> onclick, on:pointerenter -> onpointerover)
	const eventMap: Record<string, string> = {
		'on:click': 'onclick',
		'on:pointerenter': 'onpointerover',
		'on:pointerover': 'onpointerover',
		'on:pointerleave': 'onpointerout',
		'on:pointerout': 'onpointerout'
	};
	for (const [legacy, modern] of Object.entries(eventMap)) {
		const re = new RegExp(`\\b${legacy}=`, 'g');
		output = output.replace(re, () => {
			eventsUpgraded += 1;
			return `${modern}=`;
		});
	}

	// 6. Collapse nested <T.Mesh ...><T.BoxGeometry ... /><T.MeshStandardMaterial ... /></T.Mesh>
	output = output.replace(
		/<T\.Mesh((?:=>|[^>])*)>\s*<T\.(\w+)Geometry((?:=>|[^>])*)\/>\s*<T\.Mesh\w*Material((?:=>|[^>])*)\/>\s*<\/T\.Mesh>/g,
		(_m, meshAttrs: string, geomName: string, _geomAttrs: string, matAttrs: string) => {
			tagsMigrated += 3;
			const geom = geomName.toLowerCase();
			return `<Mesh geometry="${geom}"${meshAttrs}${matAttrs.trimEnd()} />`;
		}
	);

	// 7. Semantic <T.*> mappings
	output = output.replace(/<T\.PerspectiveCamera\b/g, () => {
		tagsMigrated += 1;
		return '<Camera type="orbit"';
	});
	output = output.replace(/<\/T\.PerspectiveCamera>/g, '</Camera>');
	output = output.replace(/<T\.OrthographicCamera\b/g, () => {
		tagsMigrated += 1;
		return '<Camera type="orthographic"';
	});
	output = output.replace(/<\/T\.OrthographicCamera>/g, '</Camera>');

	output = output.replace(
		/<T\.(Directional|Ambient|Point|Hemisphere)Light\b/g,
		(_m, kind: string) => {
			tagsMigrated += 1;
			const mapped = kind.toLowerCase() === 'hemisphere' ? 'hemispheric' : kind.toLowerCase();
			return `<Light type="${mapped}"`;
		}
	);
	output = output.replace(/<\/T\.(?:Directional|Ambient|Point|Hemisphere)Light>/g, '</Light>');

	output = output.replace(/<T\.Group\b/g, () => {
		tagsMigrated += 1;
		return '<Group';
	});
	output = output.replace(/<\/T\.Group>/g, '</Group>');

	output = output.replace(/<T\.Mesh\b/g, () => {
		tagsMigrated += 1;
		return '<Mesh';
	});
	output = output.replace(/<\/T\.Mesh>/g, '</Mesh>');

	// 8. Any remaining <T.ClassName> becomes Layer 1 <Three.ClassName>
	output = output.replace(/<(\/?)T\.([A-Z]\w*)/g, (_m, slash: string, cls: string) => {
		tagsMigrated += 1;
		return `<${slash}Three.${cls}`;
	});

	// 9. Replace useTask / useThrelte
	output = output.replace(/\buseTask\b/g, () => {
		hooksMigrated += 1;
		return 'useTick';
	});
	output = output.replace(/\buseThrelte\b/g, () => {
		hooksMigrated += 1;
		return 'useStage';
	});

	return {
		code: output.trim(),
		stats: {
			tagsMigrated,
			eventsUpgraded,
			hooksMigrated,
			disposalsEliminated
		}
	};
}
