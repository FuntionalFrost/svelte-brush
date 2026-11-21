import type {
	AdapterRootHandle,
	RenderAdapter,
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
		): { initAsync?: () => Promise<void>; dispose?: () => void };
		IsSupportedAsync?: Promise<boolean>;
	};
	Engine?: new (
		canvas: HTMLCanvasElement,
		antialias?: boolean,
		options?: Record<string, unknown>
	) => { dispose?: () => void };
	Scene?: new (engine: unknown) => {
		render?: () => void;
		dispose?: () => void;
		meshes?: unknown[];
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
	Vector3?: new (x: number, y: number, z: number) => unknown;
	Color3?: { FromHexString?: (hex: string) => unknown };
	StandardMaterial?: new (name: string, scene: unknown) => object;
	ShaderMaterial?: new (
		name: string,
		scene: unknown,
		shaderPath: unknown,
		options?: Record<string, unknown>
	) => object;
	Effect?: { ShadersStore?: Record<string, string> };
	SceneLoader?: {
		ImportMeshAsync?: (
			meshNames: string,
			rootUrl: string,
			sceneFilename: string,
			scene: unknown
		) => Promise<{ meshes?: unknown[] }>;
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

function resolveBabylonRuntime(
	explicit?: BabylonRuntimeNamespace
): BabylonRuntimeNamespace | undefined {
	if (explicit) return explicit;
	const g = globalThis as { BABYLON?: BabylonRuntimeNamespace };
	return g.BABYLON;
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
 * and clean WebGL2 Engine fallback.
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
					const nativeEngine =
						useWebGpu && rt.WebGPUEngine
							? await (async () => {
									const e = new rt.WebGPUEngine!(canvas, { antialias });
									await e.initAsync?.();
									return e;
								})()
							: new rt.Engine!(canvas, antialias);
					const nativeScene = new rt.Scene(nativeEngine);
					return { nativeEngine, nativeScene };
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

				if (rt.MeshBuilder && builderKey && typeof rt.MeshBuilder[builderKey] === 'function') {
					nativeObj = injectBabylonScene(
						rt.MeshBuilder[builderKey],
						[descriptor.name, { size: 1, diameter: 1 }],
						root.nativeScene
					);
				} else if (typeof rt[className] === 'function') {
					const pos = descriptor.props.position ?? [0, 0, 0];
					const arg = rt.Vector3 ? new rt.Vector3(pos[0], pos[1], pos[2]) : {};
					nativeObj = injectBabylonScene(
						rt[className] as (...args: unknown[]) => unknown,
						[descriptor.name, arg],
						root.nativeScene
					);
				}

				if (nativeObj) {
					applyBabylonTransform(nativeObj, descriptor.props);

					// Bind ShaderMaterial or StandardMaterial on live Babylon meshes
					let createdMaterial: { dispose?: () => void } | undefined;
					if (descriptor.props.shader && rt.ShaderMaterial) {
						const shaderName = descriptor.props.shader.name ?? `ussg_${descriptor.id}`;
						if (rt.Effect?.ShadersStore) {
							rt.Effect.ShadersStore[`${shaderName}FragmentShader`] =
								root.backend === 'webgpu'
									? descriptor.props.shader.wgsl
									: descriptor.props.shader.glsl;
						}
						createdMaterial = new rt.ShaderMaterial(
							`${descriptor.name}_mat`,
							root.nativeScene,
							{ fragment: shaderName },
							{
								attributes: ['position', 'normal', 'uv'],
								uniforms: ['worldViewProjection', 'uTime', 'uColor']
							}
						) as { dispose?: () => void };
						(nativeObj as Record<string, unknown>).material = createdMaterial;
					} else if (descriptor.props.color && rt.StandardMaterial) {
						const stdMat = new rt.StandardMaterial(`${descriptor.name}_std`, root.nativeScene);
						if (rt.Color3?.FromHexString) {
							(stdMat as Record<string, unknown>).diffuseColor = rt.Color3.FromHexString(
								descriptor.props.color
							);
						}
						if (descriptor.props.wireframe !== undefined) {
							(stdMat as Record<string, unknown>).wireframe = descriptor.props.wireframe;
						}
						createdMaterial = stdMat as { dispose?: () => void };
						(nativeObj as Record<string, unknown>).material = createdMaterial;
					}

					// Trigger native GLTF SceneLoader import for <Asset kind="gltf"> nodes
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
						void rt.SceneLoader.ImportMeshAsync('', rootUrl, fileName, root.nativeScene).catch(
							() => undefined
						);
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

		onUpdateProp(_root, node) {
			if (node.nativeHandle) {
				applyBabylonTransform(node.nativeHandle, node.props);
			}
		},

		onRenderFrame(root, nodes) {
			for (const n of nodes) {
				if (n.nativeHandle && (n.type === 'rigidbody' || n.props.physics?.enabled)) {
					applyBabylonTransform(n.nativeHandle, n.props);
				}
			}
			const scene = root.nativeScene as { render?: () => void } | undefined;
			scene?.render?.();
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
