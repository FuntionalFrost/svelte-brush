import type {
	AdapterRootHandle,
	RenderAdapter,
	ResolvedBackend,
	SceneNodeDescriptor
} from '../core/types.js';
import { createBaseAdapter } from './base.js';
import { createProxyNamespace, type DynamicProxyNamespace } from './proxy-factory.js';

export interface BabylonAdapterOptions {
	antialias?: boolean;
	adaptToDeviceRatio?: boolean;
	powerPreference?: 'high-performance' | 'low-power';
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
 * Creates a Babylon.js 9.0+ WebGPU-first adapter with explicit WebGPUEngine.IsSupportedAsync
 * capability check and clean WebGL2 Engine fallback.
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

		async onCreateRoot(_canvas, backend, sharedGpuDevice) {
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
