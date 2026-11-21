import type {
	AdapterRootHandle,
	RenderAdapter,
	SceneNodeDescriptor,
	ShaderSource
} from '../core/types.js';
import { createBaseAdapter } from './base.js';
import { createProxyNamespace, type DynamicProxyNamespace } from './proxy-factory.js';

export interface PixiStageLike {
	addChild?: (child: unknown) => void;
	removeChild?: (child: unknown) => void;
	destroy?: () => void;
}

export interface PixiRuntimeNamespace {
	Application?: new () => {
		init?: (options: Record<string, unknown>) => Promise<void>;
		render?: () => void;
		destroy?: () => void;
		stage?: PixiStageLike;
	};
	Container?: new () => object;
	Sprite?: new (options?: Record<string, unknown>) => object;
	Graphics?: new () => object;
	Text?: new (options?: Record<string, unknown>) => object;
	Shader?: { from?: (options: Record<string, unknown>) => object };
	Assets?: { load?: (url: string) => Promise<unknown> };
	[key: string]: unknown;
}

export interface PixiAdapterOptions {
	clearBeforeRender?: boolean;
	resolution?: number;
	antialias?: boolean;
	/** Optional `pixi.js` v8 namespace for live WebGPU/WebGL2 Pixi rendering. */
	runtime?: PixiRuntimeNamespace;
}

export type PixiProxyClass =
	| 'Sprite'
	| 'Container'
	| 'Graphics'
	| 'Text'
	| 'AnimatedSprite'
	| 'Mesh3D'
	| 'Camera3D'
	| 'Light3D';

function resolvePixiRuntime(explicit?: PixiRuntimeNamespace): PixiRuntimeNamespace | undefined {
	if (explicit) return explicit;
	const g = globalThis as { PIXI?: PixiRuntimeNamespace };
	return g.PIXI;
}

function applyPixiTransform(handle: unknown, props: SceneNodeDescriptor['props']): void {
	if (!handle || typeof handle !== 'object') return;
	const node = handle as Record<string, unknown>;
	if (props.position) {
		node.x = props.position[0];
		node.y = props.position[1];
	}
	if (props.visible !== undefined) {
		node.visible = props.visible;
	}
	if (props.opacity !== undefined) {
		node.alpha = props.opacity;
	}
}

/**
 * Maps an engine-agnostic ShaderSource into PixiJS v8 dual-program (`gpu` WGSL + `gl` GLSL) format.
 */
export function createPixiDualShader(shader: ShaderSource) {
	return {
		gpu: {
			fragment: {
				source: shader.wgsl,
				entryPoint: 'fs_main'
			}
		},
		gl: {
			fragment: shader.glsl
		},
		resources: shader.uniforms ?? {}
	};
}

/**
 * Creates a PixiJS v8.23+ adapter supporting standalone 2D/@pixi/3d scenes,
 * live `pixi.js` runtime bindings (`options.runtime` or `globalThis.PIXI`),
 * and Pass-2 2D HUD composition sharing a WebGPU GPUDevice over a 3D Babylon/Three stage.
 */
export function createPixiAdapter(options: PixiAdapterOptions = {}): RenderAdapter {
	const clearBeforeRender = options.clearBeforeRender ?? true;
	const antialias = options.antialias ?? true;

	return createBaseAdapter({
		id: 'pixi',
		label: 'PixiJS v8.23+',
		version: '8.23+',
		dimension: 'hybrid',
		defaultPassMode: 'all',
		initSnippet: `const app = new Application();
await app.init({
  canvas,
  preference: 'webgpu',
  antialias: ${antialias},
  clearBeforeRender: ${clearBeforeRender},
  gpuDevice: sharedGpuDevice // Zero-copy hybrid 2D HUD pass
});`,

		async onCreateRoot(canvas, backend, sharedGpuDevice) {
			const rt = resolvePixiRuntime(options.runtime);
			if (rt?.Application) {
				try {
					const app = new rt.Application();
					await app.init?.({
						canvas,
						preference: backend,
						antialias,
						clearBeforeRender,
						gpuDevice: sharedGpuDevice
					});
					return {
						nativeEngine: app,
						nativeScene: app.stage ?? { addChild: () => undefined }
					};
				} catch {
					// Fall back to unified canvas handle
				}
			}

			return {
				nativeEngine: {
					kind: 'PIXI.Application',
					preference: backend,
					clearBeforeRender,
					sharedGpuDevice
				},
				nativeScene: {
					kind: 'PIXI.Container',
					view3DEnabled: true
				}
			};
		},

		onCreateNode(root: AdapterRootHandle, descriptor: SceneNodeDescriptor) {
			const rt = resolvePixiRuntime(options.runtime);
			const stage = root.nativeScene as PixiStageLike | undefined;

			if (rt && stage && typeof stage.addChild === 'function') {
				let obj: object | undefined;
				const cls = descriptor.proxyClass;
				if (cls && typeof rt[cls] === 'function') {
					const Ctor = rt[cls] as new (opts?: Record<string, unknown>) => object;
					obj = new Ctor(descriptor.props.proxyArgs ?? {});
				} else if ((descriptor.type === 'text' || descriptor.props.text) && rt.Text) {
					obj = new rt.Text({ text: descriptor.props.text ?? descriptor.name });
				} else if (descriptor.type === 'sprite' && rt.Graphics) {
					obj = new rt.Graphics();
				} else if (rt.Sprite && (descriptor.type === 'sprite' || descriptor.type === 'asset')) {
					obj = new rt.Sprite();
				} else if (rt.Container) {
					obj = new rt.Container();
				}

				if (obj) {
					applyPixiTransform(obj, descriptor.props);
					if (descriptor.props.shader && rt.Shader?.from) {
						(obj as Record<string, unknown>).shader = rt.Shader.from(
							createPixiDualShader(descriptor.props.shader)
						);
					}
					if (
						descriptor.type === 'asset' &&
						(descriptor.props.assetKind === 'spritesheet' ||
							descriptor.props.assetKind === 'texture') &&
						descriptor.props.assetUrl &&
						rt.Assets?.load
					) {
						void rt.Assets.load(descriptor.props.assetUrl).catch(() => undefined);
					}
					stage.addChild(obj);
					return obj;
				}
			}

			return {
				pixiType: descriptor.proxyClass ?? descriptor.type,
				label: descriptor.name,
				dualShader: descriptor.props.shader
					? createPixiDualShader(descriptor.props.shader)
					: undefined,
				destroy: () => undefined
			};
		},

		onUpdateProp(_root, node) {
			if (node.nativeHandle) {
				applyPixiTransform(node.nativeHandle, node.props);
			}
		},

		onRenderFrame(root) {
			const app = root.nativeEngine as { render?: () => void } | undefined;
			app?.render?.();
		}
	});
}

export const pixiAdapter = createPixiAdapter();

/**
 * Layer 1 Dynamic Proxy for PixiJS v8.23+ (`<Pixi.Sprite />`, `<Pixi.Graphics />`, `<Pixi.Mesh3D />`).
 */
export const Pixi: DynamicProxyNamespace<PixiProxyClass> =
	createProxyNamespace<PixiProxyClass>('pixi');
