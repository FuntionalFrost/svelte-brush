import { getComputePositions } from '../core/compute-gpu.js';
import { resolveInstanceTransforms, writeMatrix4ColumnMajor } from '../core/renderer-engine.js';
import type {
	AdapterRootHandle,
	RenderAdapter,
	RenderPassStats,
	ResolvedBackend,
	SceneNodeDescriptor,
	Vec3
} from '../core/types.js';
import { createBaseAdapter } from './base.js';
import { createProxyNamespace, type DynamicProxyNamespace } from './proxy-factory.js';

export interface BabylonRuntimeNamespace {
	WebGPUEngine?: {
		new (
			canvas: HTMLCanvasElement,
			options?: Record<string, unknown>
		): {
			initAsync?: () => Promise<void>;
			beginFrame?: () => void;
			endFrame?: () => void;
			resize?: () => void;
			dispose?: () => void;
		};
		IsSupportedAsync?: Promise<boolean>;
	};
	Engine?: new (
		canvas: HTMLCanvasElement,
		antialias?: boolean,
		options?: Record<string, unknown>
	) => {
		beginFrame?: () => void;
		endFrame?: () => void;
		resize?: () => void;
		dispose?: () => void;
	};
	Scene?: new (engine: unknown) => {
		clearColor?: unknown;
		environmentTexture?: unknown;
		activeCamera?: unknown;
		render?: () => void;
		dispose?: () => void;
		meshes?: unknown[];
		getActiveMeshes?: () => { length: number };
		pick?: (
			x: number,
			y: number
		) => {
			hit?: boolean;
			pickedMesh?: unknown;
			pickedPoint?: { x: number; y: number; z: number };
			distance?: number;
		} | null;
	};
	MeshBuilder?: Record<
		string,
		(name: string, options: Record<string, unknown>, scene: unknown) => object
	>;
	TransformNode?: new (name: string, scene: unknown) => object;
	ArcRotateCamera?: new (
		name: string,
		alpha: number,
		beta: number,
		radius: number,
		target: unknown,
		scene: unknown
	) => Record<string, unknown>;
	FreeCamera?: new (name: string, position: unknown, scene: unknown) => Record<string, unknown>;
	HemisphericLight?: new (
		name: string,
		direction: unknown,
		scene: unknown
	) => Record<string, unknown>;
	DirectionalLight?: new (
		name: string,
		direction: unknown,
		scene: unknown
	) => Record<string, unknown>;
	PointLight?: new (name: string, position: unknown, scene: unknown) => Record<string, unknown>;
	ShadowGenerator?: new (
		mapSize: number,
		light: unknown
	) => {
		addShadowCaster?: (mesh: unknown, includeDescendants?: boolean) => void;
		dispose?: () => void;
	};
	Vector3?: new (x: number, y: number, z: number) => unknown;
	Color3?: { FromHexString?: (hex: string) => unknown };
	Color4?: new (r: number, g: number, b: number, a: number) => unknown;
	StandardMaterial?: new (name: string, scene: unknown) => Record<string, unknown>;
	PBRMaterial?: new (name: string, scene: unknown) => Record<string, unknown>;
	ShaderMaterial?: new (
		name: string,
		scene: unknown,
		shaderPath: unknown,
		options?: Record<string, unknown>
	) => {
		setFloat?: (name: string, val: number) => void;
		setColor3?: (name: string, color: unknown) => void;
		dispose?: () => void;
	};
	Effect?: { ShadersStore?: Record<string, string> };
	ShaderStore?: {
		ShadersStore?: Record<string, string>;
		ShadersStoreWGSL?: Record<string, string>;
	};
	ShaderLanguage?: { GLSL?: number; WGSL?: number };
	Texture?: new (url: string, scene: unknown) => object;
	CubeTexture?: {
		new (url: string, scene: unknown): object;
		CreateFromPrefilteredData?: (url: string, scene: unknown) => object;
	};
	DynamicTexture?: new (
		name: string,
		options: { width: number; height: number },
		scene: unknown,
		generateMipMaps?: boolean
	) => {
		hasAlpha?: boolean;
		getContext?: () => CanvasRenderingContext2D | null;
		update?: () => void;
		dispose?: () => void;
	};
	Mesh?: new (name: string, scene: unknown) => { dispose?: () => void };
	VertexData?: {
		new (): {
			positions?: number[] | Float32Array;
			indices?: number[] | Uint16Array | Uint32Array;
			normals?: number[] | Float32Array;
			uvs?: number[] | Float32Array;
			applyToMesh?: (mesh: unknown) => void;
		};
		ComputeNormals?: (
			positions: number[] | Float32Array,
			indices: number[] | Uint16Array | Uint32Array,
			normals: number[]
		) => void;
	};
	DefaultRenderingPipeline?: new (
		name: string,
		hdr: boolean,
		scene: unknown,
		cameras?: unknown[]
	) => {
		bloomEnabled?: boolean;
		bloomThreshold?: number;
		bloomWeight?: number;
		fxaaEnabled?: boolean;
		imageProcessingEnabled?: boolean;
		dispose?: () => void;
	};
	SceneLoader?: {
		ImportMeshAsync?: (
			meshNames: string,
			rootUrl: string,
			sceneFilename: string,
			scene: unknown
		) => Promise<{
			meshes?: unknown[];
			animationGroups?: Array<{ name?: string; play?: (loop?: boolean) => void }>;
		}>;
	};
	[key: string]: unknown;
}

export interface BabylonAdapterOptions {
	antialias?: boolean;
	adaptToDeviceRatio?: boolean;
	powerPreference?: 'high-performance' | 'low-power';
	/** Optional `@babylonjs/core` namespace for live WebGPU/WebGL2 Babylon rendering. */
	runtime?: BabylonRuntimeNamespace;
}

export interface BabylonSceneContract {
	readonly engineName: 'BabylonScene';
	readonly backend: ResolvedBackend;
	readonly nodesCreated: number;
}

export type BabylonProxyClass =
	| 'Mesh'
	| 'Box'
	| 'Sphere'
	| 'Torus'
	| 'Cylinder'
	| 'Ground'
	| 'TransformNode'
	| 'HemisphericLight'
	| 'DirectionalLight'
	| 'PointLight'
	| 'ArcRotateCamera'
	| 'StandardMaterial'
	| 'PBRMaterial'
	| 'NodeMaterial';

const DEFAULT_BABYLON_VERTEX_GLSL = `precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec3 vNormal;
varying vec2 vUv;
void main(void) {
  vNormal = normal;
  vUv = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

const DEFAULT_BABYLON_VERTEX_WGSL = `attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
uniform worldViewProjection: mat4x4f;
varying vNormal: vec3f;
varying vUv: vec2f;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
  vertexOutputs.vNormal = vertexInputs.normal;
  vertexOutputs.vUv = vertexInputs.uv;
  vertexOutputs.position = uniforms.worldViewProjection * vec4f(vertexInputs.position, 1.0);
}`;

function buildBabylonFragmentWgsl(shaderName: string): string {
	if (shaderName === 'EnergyShieldFresnel') {
		return `uniform uTime: f32;
uniform uColor: vec3f;
uniform uShift: f32;
varying vNormal: vec3f;
varying vUv: vec2f;
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let fresnel = pow(1.0 - abs(input.vNormal.z), 2.8);
  let pulse = 0.6 + 0.4 * sin(uniforms.uTime * 3.0 + input.vUv.x * 12.56);
  fragmentOutputs.color = vec4f(uniforms.uColor * fresnel * pulse * 1.35, clamp(fresnel * 0.92, 0.14, 0.92));
}`;
	}
	return `uniform uTime: f32;
uniform uColor: vec3f;
uniform uShift: f32;
varying vNormal: vec3f;
varying vUv: vec2f;
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let fresnel = pow(1.0 - abs(input.vNormal.z), 2.2);
  let scan = 0.5 + 0.5 * sin(input.vUv.y * 42.0 - uniforms.uTime * 4.5);
  fragmentOutputs.color = vec4f(uniforms.uColor * (0.45 + fresnel * 0.85) * (0.75 + 0.25 * scan), 0.9);
}`;
}

function resolveBabylonRuntime(
	explicit?: BabylonRuntimeNamespace
): BabylonRuntimeNamespace | undefined {
	if (explicit) return explicit;
	const g = globalThis as { BABYLON?: BabylonRuntimeNamespace };
	return g.BABYLON;
}

const BABYLON_TEXTURE_CACHE = new WeakMap<
	AdapterRootHandle,
	Map<string, { dispose?: () => void }>
>();

function applyBabylonNativeProps(handle: unknown, nativeProps?: Record<string, unknown>): void {
	if (!handle || typeof handle !== 'object' || !nativeProps) return;
	const rec = handle as Record<string, unknown>;
	for (const [k, v] of Object.entries(nativeProps)) {
		if (v === undefined) continue;
		rec[k] = v;
	}
}

function getBabylonTextureCache(root: AdapterRootHandle): Map<string, { dispose?: () => void }> {
	let cache = BABYLON_TEXTURE_CACHE.get(root);
	if (!cache) {
		cache = new Map();
		BABYLON_TEXTURE_CACHE.set(root, cache);
	}
	return cache;
}

function getBabylonTexture(
	rt: BabylonRuntimeNamespace,
	root: AdapterRootHandle,
	url: string,
	uvScale?: [number, number]
): object | undefined {
	if (!rt.Texture || !root.nativeScene) return undefined;
	const u = uvScale?.[0] ?? 1;
	const v = uvScale?.[1] ?? 1;
	const key = `${url}|${u},${v}`;
	const cache = getBabylonTextureCache(root);
	const cached = cache.get(key);
	if (cached) return cached;

	const tex = new rt.Texture(url, root.nativeScene) as {
		uScale?: number;
		vScale?: number;
		dispose?: () => void;
	};
	if (u !== 1) tex.uScale = u;
	if (v !== 1) tex.vScale = v;
	cache.set(key, tex);
	return tex;
}

function applyBabylonPbrMaps(
	rt: BabylonRuntimeNamespace | undefined,
	root: AdapterRootHandle,
	mat: Record<string, unknown>,
	props: SceneNodeDescriptor['props']
): void {
	if (!rt?.Texture) return;
	const isPbr =
		'albedoColor' in mat || 'metallic' in mat || 'useRoughnessFromMetallicTextureGreen' in mat;
	if (props.map) {
		const tex = getBabylonTexture(rt, root, props.map, props.uvScale);
		if (tex) {
			if (isPbr) {
				mat.albedoTexture = tex;
			} else {
				mat.diffuseTexture = tex;
			}
		}
	}
	if (props.normalMap) {
		const tex = getBabylonTexture(rt, root, props.normalMap, props.uvScale);
		if (tex) mat.bumpTexture = tex;
	}
	if (props.roughnessMap) {
		const tex = getBabylonTexture(rt, root, props.roughnessMap, props.uvScale);
		if (tex) {
			if (isPbr) {
				mat.metallicTexture = tex;
				mat.useRoughnessFromMetallicTextureAlpha = false;
				mat.useRoughnessFromMetallicTextureGreen = true;
			} else {
				mat.specularTexture = tex;
			}
		}
	}
	if (props.aoMap) {
		const tex = getBabylonTexture(rt, root, props.aoMap, props.uvScale);
		if (tex) mat.ambientTexture = tex;
	}
}

function syncBabylonThinInstances(
	descriptor: SceneNodeDescriptor,
	allNodes: SceneNodeDescriptor[],
	elapsed: number
): void {
	const meshObj = descriptor.nativeHandle as
		| {
				thinInstanceSetBuffer?: (
					kind: string,
					buffer: Float32Array | null,
					stride?: number,
					staticBuffer?: boolean
				) => void;
				thinInstanceBufferUpdated?: (kind: string) => void;
				__ussgThinBuffer?: Float32Array;
		  }
		| undefined;
	if (!meshObj || typeof meshObj.thinInstanceSetBuffer !== 'function') return;

	const maxCount = Math.max(
		1,
		descriptor.props.instances?.length ?? descriptor.props.instanceCount ?? 64
	);
	const items = resolveInstanceTransforms(descriptor, allNodes, elapsed, maxCount);
	const neededLen = items.length * 16;
	let buf = meshObj.__ussgThinBuffer;
	const isFirst = !buf || buf.length !== neededLen;
	if (isFirst) {
		buf = new Float32Array(neededLen);
		meshObj.__ussgThinBuffer = buf;
	}
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		writeMatrix4ColumnMajor(buf!, i * 16, item.position, item.rotation, item.scale ?? 0.25);
	}
	if (isFirst) {
		meshObj.thinInstanceSetBuffer('matrix', buf!, 16, false);
	} else {
		meshObj.thinInstanceBufferUpdated?.('matrix');
	}
}

function assignVec3(target: unknown, value: Vec3): void {
	if (!target || typeof target !== 'object') return;
	const rec = target as {
		x?: number;
		y?: number;
		z?: number;
		set?: (x: number, y: number, z: number) => void;
	};
	if (typeof rec.set === 'function') {
		rec.set(value[0], value[1], value[2]);
	} else {
		rec.x = value[0];
		rec.y = value[1];
		rec.z = value[2];
	}
}

function applyBabylonTransform(handle: unknown, props: SceneNodeDescriptor['props']): void {
	if (!handle || typeof handle !== 'object') return;
	const node = handle as Record<string, unknown>;
	if (props.position && 'position' in node) {
		assignVec3(node.position, props.position);
	}
	if (props.rotation && 'rotation' in node) {
		assignVec3(node.rotation, props.rotation);
	}
	if (props.scale !== undefined && 'scaling' in node) {
		const s: Vec3 =
			typeof props.scale === 'number' ? [props.scale, props.scale, props.scale] : props.scale;
		assignVec3(node.scaling, s);
	}
	if (typeof node.setEnabled === 'function') {
		(node.setEnabled as (enabled: boolean) => void)(props.visible !== false);
	}
	if (props.opacity !== undefined && 'visibility' in node) {
		node.visibility = props.opacity;
	}
}

function updateBabylonMaterialProps(
	handle: unknown,
	props: SceneNodeDescriptor['props'],
	rt?: BabylonRuntimeNamespace,
	root?: AdapterRootHandle
): void {
	if (!handle || typeof handle !== 'object') return;
	const mat = (handle as { material?: Record<string, unknown> }).material;
	if (!mat) return;

	if (props.color && rt?.Color3?.FromHexString) {
		const c = rt.Color3.FromHexString(props.color);
		if ('albedoColor' in mat) mat.albedoColor = c;
		if ('diffuseColor' in mat) mat.diffuseColor = c;
	}
	if (props.emissive && rt?.Color3?.FromHexString && 'emissiveColor' in mat) {
		mat.emissiveColor = rt.Color3.FromHexString(props.emissive);
	}
	if (props.wireframe !== undefined && 'wireframe' in mat) {
		mat.wireframe = props.wireframe;
	}
	if (props.opacity !== undefined && 'alpha' in mat) {
		mat.alpha = props.opacity;
	}
	if (props.metalness !== undefined && 'metallic' in mat) {
		mat.metallic = props.metalness;
	}
	if (props.roughness !== undefined && 'roughness' in mat) {
		mat.roughness = props.roughness;
	}
	if (root) {
		applyBabylonPbrMaps(rt, root, mat, props);
	}
}

/**
 * Solves the Babylon.js constructor problem by automatically pulling the active Scene
 * from context and appending it as the final argument when calling constructors or MeshBuilder helpers.
 */
export function injectBabylonScene<TResult, TArgs extends unknown[] = unknown[]>(
	factoryOrCtor:
		((...args: [...TArgs, unknown]) => TResult) | (new (...args: [...TArgs, unknown]) => TResult),
	args: TArgs,
	scene: unknown
): TResult {
	const finalArgs = [...args, scene] as [...TArgs, unknown];
	try {
		return new (factoryOrCtor as new (...a: [...TArgs, unknown]) => TResult)(...finalArgs);
	} catch {
		return (factoryOrCtor as (...a: [...TArgs, unknown]) => TResult)(...finalArgs);
	}
}

/**
 * Creates a Babylon.js 9.0+ WebGPU-first adapter with explicit `WebGPUEngine.IsSupportedAsync`
 * capability check, live runtime bridge (`options.runtime` or `globalThis.BABYLON`),
 * PBR/Shader/DynamicTexture/Shadow hooks, and clean WebGL2 Engine fallback.
 */
export function createBabylonAdapter(options: BabylonAdapterOptions = {}): RenderAdapter {
	const antialias = options.antialias ?? true;

	return createBaseAdapter({
		id: 'babylon',
		label: 'Babylon.js 9.0',
		version: '9.0+',
		dimension: '3d',
		defaultPassMode: '3d',
		initSnippet: `const webgpuOk = await WebGPUEngine.IsSupportedAsync;
const engine = webgpuOk
  ? await (async () => {
      const e = new WebGPUEngine(canvas, { antialias: ${antialias} });
      await e.initAsync();
      return e;
    })()
  : new Engine(canvas, ${antialias});
const scene = new Scene(engine); // Auto-injected into <Babylon.*>`,

		async onCreateRoot(canvas, backend, sharedGpuDevice) {
			const rt = resolveBabylonRuntime(options.runtime);
			if (rt?.Scene && (rt.WebGPUEngine || rt.Engine)) {
				try {
					let useWebGpu = backend === 'webgpu' && Boolean(rt.WebGPUEngine);
					if (useWebGpu && rt.WebGPUEngine?.IsSupportedAsync) {
						useWebGpu = await rt.WebGPUEngine.IsSupportedAsync;
					}
					let nativeEngine: unknown;
					let resolvedBackend: ResolvedBackend = backend;
					if (useWebGpu && rt.WebGPUEngine) {
						const e = new rt.WebGPUEngine(canvas, { antialias });
						await e.initAsync?.();
						nativeEngine = e;
						resolvedBackend = 'webgpu';
					} else if (rt.Engine) {
						nativeEngine = new rt.Engine(canvas, antialias);
						resolvedBackend = 'webgl2';
					} else if (rt.WebGPUEngine) {
						const e = new rt.WebGPUEngine(canvas, { antialias });
						await e.initAsync?.();
						nativeEngine = e;
					}
					const nativeScene = new rt.Scene(nativeEngine);
					if (rt.Color4) {
						nativeScene.clearColor = new rt.Color4(0.024, 0.039, 0.078, 1);
					}
					const extractedDevice = (nativeEngine as { _device?: unknown } | undefined)?._device;
					return {
						nativeEngine,
						nativeScene,
						resolvedBackend,
						sharedGpuDevice: extractedDevice ?? sharedGpuDevice
					};
				} catch {
					// Fall back to unified software projection metadata handle
				}
			}

			const nativeScene: BabylonSceneContract = {
				engineName: 'BabylonScene',
				backend,
				nodesCreated: 0
			};
			return {
				nativeEngine: {
					kind: backend === 'webgpu' ? 'BABYLON.WebGPUEngine' : 'BABYLON.Engine',
					antialias,
					sharedGpuDevice
				},
				nativeScene
			};
		},

		onCreateNode(root: AdapterRootHandle, descriptor: SceneNodeDescriptor) {
			const className = descriptor.proxyClass ?? descriptor.type;
			const rt = resolveBabylonRuntime(options.runtime);
			const isLiveScene =
				typeof root.nativeScene === 'object' &&
				root.nativeScene !== null &&
				'render' in root.nativeScene;

			if (rt && isLiveScene) {
				const vec3 = (x: number, y: number, z: number) =>
					rt.Vector3 ? new rt.Vector3(x, y, z) : { x, y, z };

				// 1. Live Camera
				if (descriptor.type === 'camera') {
					const pos = descriptor.props.position ?? [0, 2.2, 6.4];
					const tgt = descriptor.props.target ?? [0, 0, 0];
					const targetVec = vec3(tgt[0], tgt[1], tgt[2]);
					let cam: Record<string, unknown> | undefined;

					if (rt.ArcRotateCamera) {
						const dx = pos[0] - tgt[0];
						const dy = pos[1] - tgt[1];
						const dz = pos[2] - tgt[2];
						const radius = Math.max(1.5, Math.hypot(dx, dy, dz));
						const alpha = Math.atan2(dz, dx);
						const beta = Math.acos(Math.max(-0.98, Math.min(0.98, dy / radius)));
						cam = new rt.ArcRotateCamera(
							descriptor.name,
							alpha,
							beta,
							radius,
							targetVec,
							root.nativeScene
						);
					} else if (rt.FreeCamera) {
						cam = new rt.FreeCamera(
							descriptor.name,
							vec3(pos[0], pos[1], pos[2]),
							root.nativeScene
						);
						if (typeof cam.setTarget === 'function') {
							(cam.setTarget as (t: unknown) => void)(targetVec);
						}
					}

					if (cam) {
						if (descriptor.props.fov) {
							cam.fov = (descriptor.props.fov * Math.PI) / 180;
						}
						(root.nativeScene as { activeCamera?: unknown }).activeCamera = cam;
						return cam;
					}
				}

				// 2. Live Lights
				if (descriptor.type === 'light') {
					const dir = descriptor.props.direction ?? [0.6, 0.85, 0.7];
					const pos = descriptor.props.position ?? [3, 5, 4];
					let light: Record<string, unknown> | undefined;

					if (descriptor.props.lightType === 'directional' && rt.DirectionalLight) {
						light = new rt.DirectionalLight(
							descriptor.name,
							vec3(-dir[0], -dir[1], -dir[2]),
							root.nativeScene
						);
					} else if (descriptor.props.lightType === 'point' && rt.PointLight) {
						light = new rt.PointLight(
							descriptor.name,
							vec3(pos[0], pos[1], pos[2]),
							root.nativeScene
						);
					} else if (rt.HemisphericLight) {
						light = new rt.HemisphericLight(
							descriptor.name,
							vec3(dir[0], dir[1], dir[2]),
							root.nativeScene
						);
					}

					if (light) {
						light.intensity = descriptor.props.intensity ?? 1.05;
						if (descriptor.props.color && rt.Color3?.FromHexString) {
							light.diffuse = rt.Color3.FromHexString(descriptor.props.color);
						}
						if (
							descriptor.props.castShadow &&
							(descriptor.props.lightType === 'directional' ||
								descriptor.props.lightType === 'point') &&
							rt.ShadowGenerator
						) {
							const sg = new rt.ShadowGenerator(descriptor.props.shadowMapSize ?? 1024, light);
							const sceneRec = root.nativeScene as {
								__ussgShadowGenerators?: Array<{
									addShadowCaster?: (mesh: unknown, includeDescendants?: boolean) => void;
									dispose?: () => void;
								}>;
								meshes?: unknown[];
							};
							sceneRec.__ussgShadowGenerators ??= [];
							sceneRec.__ussgShadowGenerators.push(sg);
							for (const existingMesh of sceneRec.meshes ?? []) {
								sg.addShadowCaster?.(existingMesh, true);
							}
							const baseLightDispose = light.dispose as (() => void) | undefined;
							light.dispose = () => {
								if (sceneRec.__ussgShadowGenerators) {
									sceneRec.__ussgShadowGenerators = sceneRec.__ussgShadowGenerators.filter(
										(g) => g !== sg
									);
								}
								sg.dispose?.();
								baseLightDispose?.call(light);
							};
						}
						return light;
					}
				}

				// 3. Live Group hierarchy container
				if (descriptor.type === 'group' && rt.TransformNode) {
					const groupNode = new rt.TransformNode(descriptor.name, root.nativeScene);
					applyBabylonTransform(groupNode, descriptor.props);
					return groupNode;
				}

				// 4. Live Billboarded <Text> DynamicTexture
				if (descriptor.type === 'text' && rt.MeshBuilder?.CreatePlane) {
					const plane = rt.MeshBuilder.CreatePlane(
						descriptor.name,
						{ width: 2.6, height: 0.78 },
						root.nativeScene
					) as Record<string, unknown>;
					applyBabylonTransform(plane, descriptor.props);
					plane.billboardMode = 7;

					let dynTex: { dispose?: () => void } | undefined;
					let txtMat: { dispose?: () => void } | undefined;
					if (rt.DynamicTexture && rt.StandardMaterial) {
						dynTex = new rt.DynamicTexture(
							`${descriptor.name}_tex`,
							{ width: 512, height: 154 },
							root.nativeScene,
							true
						);
						const texRec = dynTex as {
							hasAlpha?: boolean;
							getContext?: () => CanvasRenderingContext2D | null;
							update?: () => void;
						};
						texRec.hasAlpha = true;
						const ctx = texRec.getContext?.();
						if (ctx) {
							ctx.clearRect(0, 0, 512, 154);
							ctx.fillStyle = 'rgba(7, 11, 20, 0.84)';
							ctx.fillRect(8, 12, 496, 130);
							ctx.strokeStyle = descriptor.props.color ?? '#22d3ee';
							ctx.lineWidth = 3;
							ctx.strokeRect(8, 12, 496, 130);
							ctx.fillStyle = descriptor.props.color ?? '#f8fafc';
							ctx.font = '700 32px Inter, system-ui, sans-serif';
							ctx.textAlign = 'center';
							ctx.fillText(descriptor.props.text ?? descriptor.name, 256, 68);
							if (descriptor.props.subtext) {
								ctx.fillStyle = '#94a3b8';
								ctx.font = '500 20px JetBrains Mono, monospace';
								ctx.fillText(descriptor.props.subtext, 256, 112);
							}
							texRec.update?.();
						}

						const mat = new rt.StandardMaterial(`${descriptor.name}_mat`, root.nativeScene);
						mat.diffuseTexture = dynTex;
						mat.emissiveTexture = dynTex;
						mat.disableLighting = true;
						mat.backFaceCulling = false;
						txtMat = mat as { dispose?: () => void };
						plane.material = mat;
					}

					const baseDispose = plane.dispose as (() => void) | undefined;
					plane.dispose = () => {
						dynTex?.dispose?.();
						txtMat?.dispose?.();
						baseDispose?.call(plane);
					};
					return plane;
				}

				if (descriptor.type === 'html') {
					return { htmlOverlay: true, dispose: () => undefined };
				}

				if (descriptor.type === 'environment' || descriptor.type === 'postprocess') {
					const sceneRec = root.nativeScene as {
						clearColor?: unknown;
						environmentIntensity?: number;
						cameras?: unknown[];
						createDefaultEnvironment?: (opts?: Record<string, unknown>) => {
							dispose?: () => void;
						} | null;
						imageProcessingConfiguration?: {
							toneMappingEnabled?: boolean;
							toneMappingType?: number;
							exposure?: number;
							vignetteEnabled?: boolean;
						};
					};
					let envHelper: { dispose?: () => void } | null = null;
					let pipeline: {
						bloomEnabled?: boolean;
						bloomThreshold?: number;
						bloomWeight?: number;
						fxaaEnabled?: boolean;
						imageProcessingEnabled?: boolean;
						dispose?: () => void;
					} | null = null;

					if (descriptor.type === 'environment') {
						if (
							descriptor.props.envPreset &&
							rt.Color4 &&
							descriptor.props.envBackground !== false
						) {
							const bgMap: Record<string, [number, number, number]> = {
								studio: [0.043, 0.071, 0.133],
								night: [0.016, 0.027, 0.067],
								sunset: [0.122, 0.071, 0.141]
							};
							const [r, g, b] = bgMap[descriptor.props.envPreset] ?? bgMap.studio;
							sceneRec.clearColor = new rt.Color4(r, g, b, 1);
						}
						if (
							!descriptor.props.envUrl &&
							typeof sceneRec.createDefaultEnvironment === 'function'
						) {
							try {
								envHelper =
									sceneRec.createDefaultEnvironment({
										createGround: false,
										createSkybox: false,
										environmentTextureSize: 128
									}) ?? null;
							} catch {
								// Ignore in mock/headless scenes without full Engine capabilities
							}
						}
						if (descriptor.props.envIntensity !== undefined) {
							sceneRec.environmentIntensity = descriptor.props.envIntensity;
						}
					} else if (descriptor.type === 'postprocess' && rt.DefaultRenderingPipeline) {
						try {
							pipeline = new rt.DefaultRenderingPipeline(
								`${descriptor.name}_pipeline`,
								true,
								root.nativeScene,
								sceneRec.cameras ?? []
							);
							pipeline.bloomEnabled = descriptor.props.bloom ?? true;
							pipeline.bloomThreshold = descriptor.props.bloomThreshold ?? 0.75;
							pipeline.bloomWeight = descriptor.props.bloomIntensity ?? 0.45;
							pipeline.fxaaEnabled = descriptor.props.fxaa ?? true;
							pipeline.imageProcessingEnabled = true;
						} catch {
							pipeline = null;
						}
					}
					const ipc = sceneRec.imageProcessingConfiguration;
					if (ipc) {
						ipc.toneMappingEnabled = descriptor.props.toneMapping !== 'none';
						if (descriptor.props.exposure !== undefined) {
							ipc.exposure = descriptor.props.exposure;
						}
						if (descriptor.props.vignette !== undefined) {
							ipc.vignetteEnabled = descriptor.props.vignette;
						}
					}
					return {
						[descriptor.type]: true,
						hasBloomPipeline: Boolean(pipeline),
						hasProceduralEnv: Boolean(envHelper),
						dispose: () => {
							pipeline?.dispose?.();
							envHelper?.dispose?.();
						}
					};
				}

				if (descriptor.type === 'grid' && rt.MeshBuilder?.CreateLineSystem && rt.Vector3) {
					const size = descriptor.props.gridSize ?? 12;
					const divs = Math.max(2, descriptor.props.gridDivisions ?? 12);
					const half = size * 0.5;
					const step = size / divs;
					const lines: unknown[][] = [];
					for (let i = 0; i <= divs; i++) {
						const offset = -half + i * step;
						lines.push([new rt.Vector3(-half, 0, offset), new rt.Vector3(half, 0, offset)]);
						lines.push([new rt.Vector3(offset, 0, -half), new rt.Vector3(offset, 0, half)]);
					}
					const gridMesh = injectBabylonScene(
						rt.MeshBuilder.CreateLineSystem,
						[descriptor.name, { lines, updatable: false }],
						root.nativeScene
					) as Record<string, unknown>;
					applyBabylonTransform(gridMesh, descriptor.props);
					if (descriptor.props.color && rt.Color3?.FromHexString) {
						gridMesh.color = rt.Color3.FromHexString(descriptor.props.color);
					}
					return gridMesh;
				}

				if (descriptor.type === 'line' && rt.MeshBuilder?.CreateLines && rt.Vector3) {
					const pts = (descriptor.props.points ?? []).map((p) => new rt.Vector3!(p[0], p[1], p[2]));
					const linesMesh = injectBabylonScene(
						rt.MeshBuilder.CreateLines,
						[descriptor.name, { points: pts, updatable: true }],
						root.nativeScene
					) as Record<string, unknown>;
					if (descriptor.props.color && rt.Color3?.FromHexString) {
						linesMesh.color = rt.Color3.FromHexString(descriptor.props.color);
					}
					return linesMesh;
				}

				// 5. Environment / Texture <Asset>
				if (descriptor.type === 'asset' && descriptor.props.assetUrl) {
					const sceneObj = root.nativeScene as { environmentTexture?: unknown };
					if (descriptor.props.assetKind === 'hdri' && rt.CubeTexture) {
						try {
							sceneObj.environmentTexture = rt.CubeTexture.CreateFromPrefilteredData
								? rt.CubeTexture.CreateFromPrefilteredData(
										descriptor.props.assetUrl,
										root.nativeScene
									)
								: new rt.CubeTexture(descriptor.props.assetUrl, root.nativeScene);
						} catch {
							// Ignore invalid/mock environment URL in offline mode
						}
					}
				}

				// 5.5 Live GPU/Instanced Particle <Compute>
				if (descriptor.type === 'compute' && rt.TransformNode) {
					const computeNode = new rt.TransformNode(descriptor.name, root.nativeScene) as Record<
						string,
						unknown
					>;
					applyBabylonTransform(computeNode, descriptor.props);

					const count = Math.min(180, Math.max(12, descriptor.props.particles ?? 120));
					const instances: Array<{
						position?: {
							set?: (x: number, y: number, z: number) => void;
							x: number;
							y: number;
							z: number;
						};
						dispose?: () => void;
					}> = [];
					let templateMesh:
						| {
								isVisible?: boolean;
								material?: unknown;
								createInstance?: (name: string) => {
									parent?: unknown;
									position?: {
										set?: (x: number, y: number, z: number) => void;
										x: number;
										y: number;
										z: number;
									};
									dispose?: () => void;
								};
								dispose?: () => void;
						  }
						| undefined;
					let pMat: { dispose?: () => void } | undefined;

					if (rt.MeshBuilder?.CreateSphere) {
						templateMesh = rt.MeshBuilder.CreateSphere(
							`${descriptor.name}_dot`,
							{ diameter: 0.08, segments: 6 },
							root.nativeScene
						) as typeof templateMesh;
						if (templateMesh && rt.StandardMaterial) {
							const sm = new rt.StandardMaterial(`${descriptor.name}_pmat`, root.nativeScene);
							sm.disableLighting = true;
							if (rt.Color3?.FromHexString) {
								sm.emissiveColor = rt.Color3.FromHexString(descriptor.props.color ?? '#22d3ee');
							}
							pMat = sm as { dispose?: () => void };
							templateMesh.material = sm;
						}
						if (templateMesh && typeof templateMesh.createInstance === 'function') {
							templateMesh.isVisible = false;
							for (let i = 0; i < count; i++) {
								const inst = templateMesh.createInstance(`${descriptor.name}_p${i}`);
								inst.parent = computeNode;
								const angle = (i / count) * Math.PI * 6;
								const rad = 1.2 + (i % 40) * 0.045;
								if (inst.position?.set) {
									inst.position.set(
										Math.cos(angle) * rad,
										((i % 15) - 7) * 0.08,
										Math.sin(angle) * rad
									);
								}
								instances.push(inst);
							}
						}
					}

					computeNode.__ussgParticles = instances;
					const baseComputeDispose = computeNode.dispose as (() => void) | undefined;
					computeNode.dispose = () => {
						for (const inst of instances) {
							inst.dispose?.();
						}
						pMat?.dispose?.();
						templateMesh?.dispose?.();
						baseComputeDispose?.call(computeNode);
					};
					return computeNode;
				}

				// 6. Live Mesh / RigidBody / GLTF Asset / Proxy
				const geomMethodMap: Record<string, string> = {
					box: 'CreateBox',
					sphere: 'CreateSphere',
					torus: 'CreateTorus',
					cylinder: 'CreateCylinder',
					icosahedron: 'CreateIcoSphere',
					plane: 'CreateGround'
				};
				let nativeObj: unknown;
				const builderKey =
					rt.MeshBuilder && className in rt.MeshBuilder
						? className
						: geomMethodMap[descriptor.props.geometry ?? 'box'];

				if (descriptor.props.customGeometry && rt.Mesh && rt.VertexData) {
					const custom = descriptor.props.customGeometry;
					const customMesh = new rt.Mesh(descriptor.name, root.nativeScene);
					const vd = new rt.VertexData();
					vd.positions = Array.from(custom.positions);
					const indices = custom.indices?.length
						? Array.from(custom.indices)
						: Array.from({ length: Math.floor(custom.positions.length / 3) }, (_, i) => i);
					vd.indices = indices;
					if (custom.normals?.length) {
						vd.normals = Array.from(custom.normals);
					} else if (typeof rt.VertexData.ComputeNormals === 'function') {
						const computedNormals: number[] = [];
						rt.VertexData.ComputeNormals(vd.positions, indices, computedNormals);
						vd.normals = computedNormals;
					}
					if (custom.uvs?.length) {
						vd.uvs = Array.from(custom.uvs);
					}
					vd.applyToMesh?.(customMesh);
					nativeObj = customMesh;
				} else if (
					rt.MeshBuilder &&
					builderKey &&
					typeof rt.MeshBuilder[builderKey] === 'function'
				) {
					const builderOpts: Record<string, unknown> =
						descriptor.props.geometry === 'torus'
							? { diameter: 1.35, thickness: 0.14, tessellation: 36 }
							: descriptor.props.geometry === 'icosahedron'
								? { radius: 0.65, subdivisions: 2 }
								: { size: 1, diameter: 1, radius: 0.65 };
					nativeObj = injectBabylonScene(
						rt.MeshBuilder[builderKey],
						[descriptor.name, builderOpts],
						root.nativeScene
					);
				} else if (typeof rt[className] === 'function') {
					const ctorArgs = descriptor.props.constructorArgs;
					if (ctorArgs?.length) {
						nativeObj = injectBabylonScene(
							rt[className] as (...args: unknown[]) => unknown,
							ctorArgs,
							root.nativeScene
						);
					} else {
						const pos = descriptor.props.position ?? [0, 0, 0];
						nativeObj = injectBabylonScene(
							rt[className] as (...args: unknown[]) => unknown,
							[descriptor.name, vec3(pos[0], pos[1], pos[2])],
							root.nativeScene
						);
					}
				}

				if (nativeObj) {
					applyBabylonTransform(nativeObj, descriptor.props);
					applyBabylonNativeProps(nativeObj, descriptor.props.nativeProps);

					let createdMaterial: { dispose?: () => void } | undefined;
					if (descriptor.props.shader && rt.ShaderMaterial) {
						const shaderName = descriptor.props.shader.name ?? `ussg_${descriptor.id}`;
						const wgslStore = rt.ShaderStore?.ShadersStoreWGSL;
						const useNativeWgsl =
							root.backend === 'webgpu' &&
							rt.ShaderLanguage?.WGSL !== undefined &&
							Boolean(wgslStore);

						if (useNativeWgsl && wgslStore) {
							wgslStore[`${shaderName}VertexShader`] = DEFAULT_BABYLON_VERTEX_WGSL;
							wgslStore[`${shaderName}FragmentShader`] = buildBabylonFragmentWgsl(shaderName);
						} else if (rt.Effect?.ShadersStore) {
							rt.Effect.ShadersStore[`${shaderName}VertexShader`] = DEFAULT_BABYLON_VERTEX_GLSL;
							rt.Effect.ShadersStore[`${shaderName}FragmentShader`] =
								root.backend === 'webgpu'
									? descriptor.props.shader.wgsl
									: descriptor.props.shader.glsl;
						}

						const matOptions: Record<string, unknown> = {
							attributes: ['position', 'normal', 'uv'],
							uniforms: ['worldViewProjection', 'uTime', 'uColor', 'uShift'],
							needAlphaBlending:
								(descriptor.props.opacity ?? 1) < 1 ||
								descriptor.props.shader.name === 'EnergyShieldFresnel'
						};
						if (useNativeWgsl && rt.ShaderLanguage?.WGSL !== undefined) {
							matOptions.shaderLanguage = rt.ShaderLanguage.WGSL;
						}

						const shaderMat = new rt.ShaderMaterial(
							`${descriptor.name}_mat`,
							root.nativeScene,
							{ vertex: shaderName, fragment: shaderName },
							matOptions
						);
						shaderMat.setFloat?.('uTime', 0);
						if (descriptor.props.color && rt.Color3?.FromHexString) {
							shaderMat.setColor3?.('uColor', rt.Color3.FromHexString(descriptor.props.color));
						}
						createdMaterial = shaderMat;
						(nativeObj as Record<string, unknown>).material = shaderMat;
					} else if (
						rt.PBRMaterial &&
						(descriptor.props.metalness !== undefined ||
							descriptor.props.roughness !== undefined ||
							descriptor.props.map ||
							descriptor.props.normalMap ||
							descriptor.props.roughnessMap ||
							descriptor.props.aoMap ||
							descriptor.props.uvScale)
					) {
						const pbr = new rt.PBRMaterial(`${descriptor.name}_pbr`, root.nativeScene);
						pbr.metallic = descriptor.props.metalness ?? 0.45;
						pbr.roughness = descriptor.props.roughness ?? 0.35;
						if (descriptor.props.color && rt.Color3?.FromHexString) {
							pbr.albedoColor = rt.Color3.FromHexString(descriptor.props.color);
						}
						if (descriptor.props.emissive && rt.Color3?.FromHexString) {
							pbr.emissiveColor = rt.Color3.FromHexString(descriptor.props.emissive);
						}
						if (descriptor.props.wireframe !== undefined) {
							pbr.wireframe = descriptor.props.wireframe;
						}
						if (descriptor.props.opacity !== undefined) {
							pbr.alpha = descriptor.props.opacity;
						}
						applyBabylonPbrMaps(rt, root, pbr, descriptor.props);
						if (
							descriptor.type === 'asset' &&
							descriptor.props.assetKind === 'texture' &&
							descriptor.props.assetUrl
						) {
							const tex = getBabylonTexture(
								rt,
								root,
								descriptor.props.assetUrl,
								descriptor.props.uvScale
							);
							if (tex) pbr.albedoTexture = tex;
						}
						createdMaterial = pbr as { dispose?: () => void };
						(nativeObj as Record<string, unknown>).material = pbr;
					} else if (
						(descriptor.props.color || descriptor.props.wireframe) &&
						rt.StandardMaterial
					) {
						const stdMat = new rt.StandardMaterial(`${descriptor.name}_std`, root.nativeScene);
						if (descriptor.props.color && rt.Color3?.FromHexString) {
							stdMat.diffuseColor = rt.Color3.FromHexString(descriptor.props.color);
						}
						if (descriptor.props.emissive && rt.Color3?.FromHexString) {
							stdMat.emissiveColor = rt.Color3.FromHexString(descriptor.props.emissive);
						}
						if (descriptor.props.wireframe !== undefined) {
							stdMat.wireframe = descriptor.props.wireframe;
						}
						if (descriptor.props.opacity !== undefined) {
							stdMat.alpha = descriptor.props.opacity;
						}
						applyBabylonPbrMaps(rt, root, stdMat, descriptor.props);
						createdMaterial = stdMat as { dispose?: () => void };
						(nativeObj as Record<string, unknown>).material = stdMat;
					}

					if (descriptor.type === 'instanced') {
						descriptor.nativeHandle = nativeObj;
						syncBabylonThinInstances(descriptor, [descriptor], 0);
					}

					if (typeof nativeObj === 'object') {
						(nativeObj as Record<string, unknown>).receiveShadows =
							descriptor.props.receiveShadow !== false;
						if (descriptor.props.castShadow !== false) {
							const gens = (
								root.nativeScene as {
									__ussgShadowGenerators?: Array<{
										addShadowCaster?: (mesh: unknown, includeDescendants?: boolean) => void;
									}>;
								}
							).__ussgShadowGenerators;
							for (const sg of gens ?? []) {
								sg.addShadowCaster?.(nativeObj, true);
							}
						}
					}

					if (
						descriptor.type === 'asset' &&
						descriptor.props.assetKind === 'gltf' &&
						descriptor.props.assetUrl &&
						rt.SceneLoader?.ImportMeshAsync
					) {
						const url = descriptor.props.assetUrl;
						const splitIdx = url.lastIndexOf('/');
						const rootUrl = splitIdx >= 0 ? url.slice(0, splitIdx + 1) : '/';
						const fileName = splitIdx >= 0 ? url.slice(splitIdx + 1) : url;
						void rt.SceneLoader.ImportMeshAsync('', rootUrl, fileName, root.nativeScene)
							.then((res) => {
								for (const m of res?.meshes ?? []) {
									if (m && typeof m === 'object') {
										const rec = m as Record<string, unknown>;
										if (!rec.parent && nativeObj) {
											rec.parent = nativeObj;
										}
										rec.receiveShadows = descriptor.props.receiveShadow !== false;
									}
								}
								const groups = res?.animationGroups ?? [];
								if (groups.length > 0 && descriptor.props.autoplay !== false) {
									if (typeof descriptor.props.animation === 'number') {
										groups[descriptor.props.animation]?.play?.(true);
									} else if (typeof descriptor.props.animation === 'string') {
										groups.find((g) => g.name === descriptor.props.animation)?.play?.(true);
									} else {
										for (const g of groups) g.play?.(true);
									}
								}
								descriptor.props.onload?.({
									key: descriptor.props.assetKey ?? descriptor.name,
									url,
									animations: groups.map((g, idx) => g.name ?? `Group_${idx}`),
									meshes: res?.meshes?.length ?? 0
								});
							})
							.catch((err) => {
								descriptor.props.onerror?.(err instanceof Error ? err : new Error(String(err)));
							});
					}

					if (createdMaterial) {
						const meshDispose = (nativeObj as { dispose?: () => void }).dispose;
						(nativeObj as { dispose?: () => void }).dispose = () => {
							createdMaterial?.dispose?.();
							meshDispose?.call(nativeObj);
						};
					}

					return nativeObj;
				}
			}

			return injectBabylonScene(
				(name: string, props: unknown, scene: unknown) => ({
					babylonType: className,
					name,
					props,
					sceneInjected: Boolean(scene),
					dispose: () => undefined
				}),
				[descriptor.name, descriptor.props],
				root.nativeScene
			);
		},

		onAttachChild(_root, parentHandle, childHandle) {
			if (!parentHandle || !childHandle || typeof childHandle !== 'object') return;
			if ('parent' in childHandle) {
				(childHandle as { parent?: unknown }).parent = parentHandle;
			}
		},

		onDetachChild(_root, _parentHandle, childHandle) {
			if (!childHandle || typeof childHandle !== 'object') return;
			if ('parent' in childHandle) {
				(childHandle as { parent?: unknown }).parent = null;
			}
		},

		onUpdateProp(root, node, key) {
			if (node.nativeHandle) {
				applyBabylonTransform(node.nativeHandle, node.props);
				if (key === 'nativeProps') {
					applyBabylonNativeProps(node.nativeHandle, node.props.nativeProps);
				}
				updateBabylonMaterialProps(
					node.nativeHandle,
					node.props,
					resolveBabylonRuntime(options.runtime),
					root
				);
				if (
					node.type === 'instanced' &&
					(key === 'instances' || key === 'instanceCount' || key === 'computeSource')
				) {
					syncBabylonThinInstances(node, [node], 0);
				}
			}
		},

		onDestroyRoot(root) {
			const cache = BABYLON_TEXTURE_CACHE.get(root);
			if (cache) {
				for (const tex of cache.values()) {
					tex.dispose?.();
				}
				cache.clear();
				BABYLON_TEXTURE_CACHE.delete(root);
			}
		},

		onResize(root) {
			const engine = root.nativeEngine as { resize?: () => void } | undefined;
			engine?.resize?.();
		},

		onRenderFrame(root, nodes, elapsed, dt, orbit): Partial<RenderPassStats> | void {
			let meshCount = 0;
			let computeParticles = 0;
			for (const n of nodes) {
				if (n.props.visible === false) continue;

				if (n.props.autoRotate && n.type !== 'rigidbody') {
					const rot = n.props.rotation ?? [0, 0, 0];
					const speed = n.props.rotationSpeed ?? 0.65;
					n.props.rotation = [rot[0], rot[1] + dt * speed, rot[2]];
					if (n.nativeHandle) {
						applyBabylonTransform(n.nativeHandle, n.props);
					}
				}

				if (n.nativeHandle && (n.type === 'rigidbody' || n.props.physics?.enabled)) {
					applyBabylonTransform(n.nativeHandle, n.props);
				}

				if (n.nativeHandle && typeof n.nativeHandle === 'object') {
					const mat = (
						n.nativeHandle as { material?: { setFloat?: (k: string, v: number) => void } }
					).material;
					mat?.setFloat?.('uTime', elapsed);

					if (n.type === 'camera' && 'alpha' in n.nativeHandle && 'beta' in n.nativeHandle) {
						const cam = n.nativeHandle as {
							alpha: number;
							beta: number;
							radius: number;
							target?: unknown;
						};
						cam.alpha = -orbit.yaw + Math.PI * 0.5;
						cam.beta = Math.max(0.2, Math.min(Math.PI - 0.2, Math.PI * 0.5 - orbit.pitch));
						cam.radius = orbit.distance;
						if (orbit.target && cam.target) {
							assignVec3(cam.target, orbit.target);
						}
					}

					if (n.type === 'instanced') {
						syncBabylonThinInstances(n, nodes, elapsed);
					}

					if (n.type === 'compute') {
						const particles = (
							n.nativeHandle as {
								__ussgParticles?: Array<{
									position?: {
										set?: (x: number, y: number, z: number) => void;
										x: number;
										y: number;
										z: number;
									};
								}>;
							}
						).__ussgParticles;
						if (particles?.length) {
							computeParticles += particles.length;
							const gpuPositions = getComputePositions(n.id);
							if (gpuPositions && gpuPositions.length >= 3) {
								const gpuCount = Math.floor(gpuPositions.length / 3);
								for (let i = 0; i < particles.length; i++) {
									const p = particles[i];
									const src = (i % gpuCount) * 3;
									const px = gpuPositions[src];
									const py = gpuPositions[src + 1];
									const pz = gpuPositions[src + 2];
									if (p.position?.set) {
										p.position.set(px, py, pz);
									} else if (p.position) {
										p.position.x = px;
										p.position.y = py;
										p.position.z = pz;
									}
								}
							} else {
								const speedMul = n.props.speed ?? 1;
								const mode = n.props.computeMode ?? 'galaxy';
								for (let i = 0; i < particles.length; i++) {
									const p = particles[i];
									const t = elapsed * 0.45 * speedMul + i * 0.14;
									const rad = 1.15 + (i % 35) * 0.055;
									let px = Math.cos(t) * rad;
									let py = ((i % 15) - 7) * 0.08;
									let pz = Math.sin(t) * rad;
									if (mode === 'wave') {
										px = ((i % 15) - 7) * 0.28;
										pz = (Math.floor(i / 15) - 4) * 0.28;
										py = Math.sin(px * 1.6 + elapsed * 2.2) * 0.45;
									} else if (mode === 'vortex') {
										px = Math.cos(t * 1.4) * rad;
										pz = Math.sin(t * 1.4) * rad;
										py = Math.sin(t * 2.1) * 0.65;
									}
									if (p.position?.set) {
										p.position.set(px, py, pz);
									} else if (p.position) {
										p.position.x = px;
										p.position.y = py;
										p.position.z = pz;
									}
								}
							}
						}
					}
				}

				if (
					n.type === 'mesh' ||
					n.type === 'rigidbody' ||
					n.type === 'asset' ||
					n.type === 'instanced' ||
					n.type === 'proxy'
				) {
					meshCount += 1;
				}
			}

			const engine = root.nativeEngine as
				| {
						beginFrame?: () => void;
						endFrame?: () => void;
				  }
				| undefined;
			const scene = root.nativeScene as
				| {
						render?: () => void;
						getActiveMeshes?: () => { length: number };
				  }
				| undefined;
			engine?.beginFrame?.();
			scene?.render?.();
			engine?.endFrame?.();
			const activeLen = scene?.getActiveMeshes?.().length ?? meshCount;
			return {
				drawCalls: Math.max(1, activeLen),
				triangles: activeLen * 240,
				computeParticles
			};
		},

		onRaycast(root, nodes, normX, normY, width, height) {
			const scene = root.nativeScene as
				| {
						pick?: (
							x: number,
							y: number
						) => {
							hit?: boolean;
							pickedMesh?: unknown;
							pickedPoint?: { x: number; y: number; z: number };
							distance?: number;
						} | null;
				  }
				| undefined;
			if (!scene || typeof scene.pick !== 'function') return null;

			const pixelX = ((normX + 1) / 2) * width;
			const pixelY = ((1 - normY) / 2) * height;
			const result = scene.pick(pixelX, pixelY);
			if (!result?.hit || !result.pickedMesh) return null;

			const matched = nodes.find((n) => n.nativeHandle === result.pickedMesh);
			if (!matched) return null;

			return {
				node: matched,
				point: result.pickedPoint
					? [result.pickedPoint.x, result.pickedPoint.y, result.pickedPoint.z]
					: (matched.props.position ?? [0, 0, 0]),
				normal: [0, 0, 1],
				distance: Number((result.distance ?? 1).toFixed(2)),
				layer: '3d'
			};
		}
	});
}

export const babylonAdapter = createBabylonAdapter();

/**
 * Layer 1 Dynamic Proxy for Babylon.js 9.0+ (`<Babylon.Mesh />`, `<Babylon.Sphere />`, etc.).
 * Automatically injects the active Babylon `Scene` from Svelte Context.
 */
export const Babylon: DynamicProxyNamespace<BabylonProxyClass> =
	createProxyNamespace<BabylonProxyClass>('babylon');

/**
 * Dynamically imports tree-shaken `@babylonjs/core/*` subpath modules instead of the
 * full barrel export, reducing bundle size while wiring all USSG runtime capabilities.
 */
export async function loadBabylonRuntime(): Promise<BabylonRuntimeNamespace> {
	const [
		{ Engine },
		{ WebGPUEngine },
		{ Scene },
		{ ArcRotateCamera },
		{ FreeCamera },
		{ HemisphericLight },
		{ DirectionalLight },
		{ PointLight },
		{ ShadowGenerator },
		{ Vector3 },
		{ Color3, Color4 },
		{ StandardMaterial },
		{ PBRMaterial },
		{ ShaderMaterial },
		{ Effect },
		{ ShaderStore },
		{ ShaderLanguage },
		{ Texture },
		{ CubeTexture },
		{ DynamicTexture },
		{ TransformNode },
		{ Mesh },
		{ VertexData },
		{ MeshBuilder },
		{ DefaultRenderingPipeline }
	] = await Promise.all([
		import('@babylonjs/core/Engines/engine.js'),
		import('@babylonjs/core/Engines/webgpuEngine.js'),
		import('@babylonjs/core/scene.js'),
		import('@babylonjs/core/Cameras/arcRotateCamera.js'),
		import('@babylonjs/core/Cameras/freeCamera.js'),
		import('@babylonjs/core/Lights/hemisphericLight.js'),
		import('@babylonjs/core/Lights/directionalLight.js'),
		import('@babylonjs/core/Lights/pointLight.js'),
		import('@babylonjs/core/Lights/Shadows/shadowGenerator.js'),
		import('@babylonjs/core/Maths/math.vector.js'),
		import('@babylonjs/core/Maths/math.color.js'),
		import('@babylonjs/core/Materials/standardMaterial.js'),
		import('@babylonjs/core/Materials/PBR/pbrMaterial.js'),
		import('@babylonjs/core/Materials/shaderMaterial.js'),
		import('@babylonjs/core/Materials/effect.js'),
		import('@babylonjs/core/Engines/shaderStore.js'),
		import('@babylonjs/core/Materials/shaderLanguage.js'),
		import('@babylonjs/core/Materials/Textures/texture.js'),
		import('@babylonjs/core/Materials/Textures/cubeTexture.js'),
		import('@babylonjs/core/Materials/Textures/dynamicTexture.js'),
		import('@babylonjs/core/Meshes/transformNode.js'),
		import('@babylonjs/core/Meshes/mesh.js'),
		import('@babylonjs/core/Meshes/mesh.vertexData.js'),
		import('@babylonjs/core/Meshes/meshBuilder.js'),
		import('@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js'),
		import('@babylonjs/core/Helpers/sceneHelpers.js'),
		import('@babylonjs/core/Meshes/instancedMesh.js'),
		import('@babylonjs/core/Meshes/thinInstanceMesh.js'),
		import('@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js'),
		import('@babylonjs/core/Culling/ray.js')
	]);

	return {
		Engine,
		WebGPUEngine,
		Scene,
		ArcRotateCamera,
		FreeCamera,
		HemisphericLight,
		DirectionalLight,
		PointLight,
		ShadowGenerator,
		Vector3,
		Color3,
		Color4,
		StandardMaterial,
		PBRMaterial,
		ShaderMaterial,
		Effect,
		ShaderStore,
		ShaderLanguage,
		Texture,
		CubeTexture,
		DynamicTexture,
		TransformNode,
		Mesh,
		VertexData,
		MeshBuilder,
		DefaultRenderingPipeline
	} as unknown as BabylonRuntimeNamespace;
}
