import type {
	AdapterRootHandle,
	RenderAdapter,
	SceneNodeDescriptor,
	ShaderSource
} from '../core/types.js';
import { createBaseAdapter } from './base.js';
import { createProxyNamespace, type DynamicProxyNamespace } from './proxy-factory.js';

export interface PixiAdapterOptions {
	clearBeforeRender?: boolean;
	resolution?: number;
	antialias?: boolean;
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
 * Creates a PixiJS v8.23+ adapter supporting both standalone 2D/@pixi/3d scenes and
 * Pass-2 2D HUD composition sharing a WebGPU GPUDevice over a 3D Babylon/Three stage.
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

		async onCreateRoot(_canvas, backend, sharedGpuDevice) {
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

		onCreateNode(_root: AdapterRootHandle, descriptor: SceneNodeDescriptor) {
			return {
				pixiType: descriptor.proxyClass ?? descriptor.type,
				label: descriptor.name,
				dualShader: descriptor.props.shader
					? createPixiDualShader(descriptor.props.shader)
					: undefined,
				destroy: () => undefined
			};
		}
	});
}

export const pixiAdapter = createPixiAdapter();

/**
 * Layer 1 Dynamic Proxy for PixiJS v8.23+ (`<Pixi.Sprite />`, `<Pixi.Graphics />`, `<Pixi.Mesh3D />`).
 */
export const Pixi: DynamicProxyNamespace<PixiProxyClass> =
	createProxyNamespace<PixiProxyClass>('pixi');
