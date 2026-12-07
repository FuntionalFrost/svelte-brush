import { getComputePositions, isHardwareGpuDevice } from '../core/compute-gpu.js';
import { resolveInstanceTransforms } from '../core/renderer-engine.js';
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

export interface PixiStageLike {
	addChild?: (child: unknown) => void;
	removeChild?: (child: unknown) => void;
	destroy?: (opts?: unknown) => void;
	children?: unknown[];
}

export interface PixiBoundsLike {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface PixiDisplayObjectLike {
	x?: number;
	y?: number;
	visible?: boolean;
	alpha?: number;
	rotation?: number;
	tint?: string | number;
	label?: string;
	width?: number;
	height?: number;
	scale?: { set?: (x: number, y?: number) => void; x?: number; y?: number };
	addChild?: (child: unknown) => void;
	removeChild?: (child: unknown) => void;
	getBounds?: () => PixiBoundsLike;
	destroy?: (opts?: unknown) => void;
}

export interface PixiGraphicsLike extends PixiDisplayObjectLike {
	clear?: () => PixiGraphicsLike;
	roundRect?: (x: number, y: number, w: number, h: number, r?: number) => PixiGraphicsLike;
	circle?: (x: number, y: number, r: number) => PixiGraphicsLike;
	fill?: (style: unknown) => PixiGraphicsLike;
	stroke?: (style: unknown) => PixiGraphicsLike;
}

export interface PixiRuntimeNamespace {
	Application?: new () => {
		init?: (options: Record<string, unknown>) => Promise<void>;
		render?: () => void;
		destroy?: () => void;
		renderer?: { resize?: (width: number, height: number) => void };
		stage?: PixiStageLike;
	};
	Container?: new () => PixiDisplayObjectLike;
	Sprite?: new (options?: Record<string, unknown>) => PixiDisplayObjectLike;
	Graphics?: new () => PixiGraphicsLike;
	Text?: new (options?: Record<string, unknown>) => PixiDisplayObjectLike;
	Shader?: {
		from?: (options: Record<string, unknown>) => {
			resources?: Record<string, Record<string, unknown>>;
		};
	};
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
	const node = handle as PixiDisplayObjectLike;
	if (props.position) {
		node.x = props.position[0];
		node.y = props.position[1];
	}
	if (props.rotation && typeof node.rotation === 'number') {
		node.rotation = props.rotation[2];
	}
	if (props.scale !== undefined && node.scale?.set) {
		if (typeof props.scale === 'number') {
			node.scale.set(props.scale, props.scale);
		} else {
			node.scale.set(props.scale[0], props.scale[1]);
		}
	}
	if (props.visible !== undefined) {
		node.visible = props.visible;
	}
	if (props.opacity !== undefined) {
		node.alpha = props.opacity;
	}
}

function drawPixiCardGraphics(g: PixiGraphicsLike, props: SceneNodeDescriptor['props']): void {
	const w = props.size?.[0] ?? 188;
	const h = props.size?.[1] ?? 66;
	const r = props.cornerRadius ?? 12;
	const accent = props.color ?? '#22d3ee';

	g.clear?.();
	g.roundRect?.(0, 0, w, h, r)
		?.fill?.({ color: 0x091122, alpha: 0.88 })
		?.stroke?.({ width: 1.5, color: accent, alpha: 0.85 });
}

const DEFAULT_PIXI_VERTEX_WGSL = `struct VSOut { @builtin(position) position: vec4f, @location(0) vUv: vec2f };
@vertex fn vs_main(@location(0) aPosition: vec2f, @location(1) aUV: vec2f) -> VSOut {
  var out: VSOut;
  out.position = vec4f(aPosition, 0.0, 1.0);
  out.vUv = aUV;
  return out;
}`;

const DEFAULT_PIXI_VERTEX_GLSL = `attribute vec2 aPosition;
attribute vec2 aUV;
varying vec2 vUv;
void main() {
  vUv = aUV;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

/**
 * Maps an engine-agnostic ShaderSource into PixiJS v8 dual-program (`gpu` WGSL + `gl` GLSL) format.
 */
export function createPixiDualShader(shader: ShaderSource) {
	return {
		gpu: {
			vertex: {
				source: DEFAULT_PIXI_VERTEX_WGSL,
				entryPoint: 'vs_main'
			},
			fragment: {
				source: shader.wgsl,
				entryPoint: 'fs_main'
			}
		},
		gl: {
			vertex: DEFAULT_PIXI_VERTEX_GLSL,
			fragment: shader.glsl
		},
		resources: {
			uTime: 0,
			...(shader.uniforms ?? {})
		}
	};
}

/**
 * Creates a PixiJS v8.23+ adapter supporting standalone 2D/@pixi/3d scenes,
 * live `pixi.js` runtime bindings (`options.runtime` or `globalThis.PIXI`),
 * live Graphics/Text HUD rendering, bounds raycasting, and Pass-2 WebGPU shared-device HUD composition.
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

		async onCreateRoot(canvas, backend, sharedGpuDevice, transparent) {
			const rt = resolvePixiRuntime(options.runtime);
			const isTransparent = Boolean(transparent) || !clearBeforeRender;
			if (rt?.Application) {
				try {
					const app = new rt.Application();
					const resolvedBackend: ResolvedBackend = backend === 'webgpu' ? 'webgpu' : 'webgl2';
					await app.init?.({
						canvas,
						preference: resolvedBackend === 'webgpu' ? 'webgpu' : 'webgl',
						antialias,
						autoStart: false,
						clearBeforeRender: true,
						backgroundAlpha: isTransparent ? 0 : 1,
						background: isTransparent ? '#000000' : '#060a14',
						width: canvas.clientWidth || 720,
						height: canvas.clientHeight || 480
					});
					const extractedDevice = (app as { renderer?: { gpu?: { device?: unknown } } }).renderer
						?.gpu?.device;
					return {
						nativeEngine: app,
						nativeScene: app.stage ?? { addChild: () => undefined },
						resolvedBackend,
						sharedGpuDevice: isHardwareGpuDevice(extractedDevice)
							? extractedDevice
							: sharedGpuDevice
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
				let obj: PixiDisplayObjectLike | undefined;
				const cls = descriptor.proxyClass;

				if (cls && typeof rt[cls] === 'function') {
					const Ctor = rt[cls] as new (opts?: Record<string, unknown>) => PixiDisplayObjectLike;
					obj = new Ctor(descriptor.props.proxyArgs ?? {});
				} else if (descriptor.type === 'text' && rt.Text) {
					obj = new rt.Text({
						text: descriptor.props.text ?? descriptor.name,
						style: {
							fill: descriptor.props.color ?? '#f8fafc',
							fontSize: descriptor.props.fontSize ?? 18,
							fontWeight: '700',
							fontFamily: 'Inter, system-ui, sans-serif'
						}
					});
				} else if (descriptor.type === 'sprite') {
					if (rt.Container && rt.Graphics) {
						const container = new rt.Container();
						const card = new rt.Graphics();
						drawPixiCardGraphics(card, descriptor.props);
						container.addChild?.(card);
						if (rt.Text && descriptor.props.text) {
							const title = new rt.Text({
								text: descriptor.props.text,
								style: {
									fill: '#f8fafc',
									fontSize: 13,
									fontWeight: '700',
									fontFamily: 'Inter, system-ui, sans-serif'
								}
							});
							title.x = 12;
							title.y = 12;
							container.addChild?.(title);
							if (descriptor.props.subtext) {
								const sub = new rt.Text({
									text: descriptor.props.subtext,
									style: {
										fill: '#94a3b8',
										fontSize: 11,
										fontFamily: 'JetBrains Mono, monospace'
									}
								});
								sub.x = 12;
								sub.y = 34;
								container.addChild?.(sub);
							}
						}
						obj = container;
					} else if (rt.Graphics) {
						const g = new rt.Graphics();
						drawPixiCardGraphics(g, descriptor.props);
						obj = g;
					} else if (rt.Sprite) {
						obj = new rt.Sprite();
					}
				} else if (
					descriptor.type === 'html' ||
					descriptor.type === 'environment' ||
					descriptor.type === 'postprocess'
				) {
					return { noop: true, destroy: () => undefined };
				} else if (
					(descriptor.type === 'compute' ||
						descriptor.type === 'instanced' ||
						descriptor.type === 'line') &&
					rt.Graphics
				) {
					obj = new rt.Graphics();
				} else if (rt.Graphics && (descriptor.type === 'mesh' || descriptor.type === 'rigidbody')) {
					const g = new rt.Graphics();
					const r = 22;
					g.circle?.(0, 0, r)?.fill?.({ color: descriptor.props.color ?? '#22d3ee', alpha: 0.85 });
					obj = g;
				} else if (rt.Sprite && descriptor.type === 'asset') {
					obj = new rt.Sprite();
				} else if (rt.Container) {
					obj = new rt.Container();
				}

				if (obj) {
					obj.label = descriptor.name;
					applyPixiTransform(obj, descriptor.props);
					if (
						descriptor.props.shader &&
						rt.Shader?.from &&
						descriptor.type !== 'mesh' &&
						descriptor.type !== 'rigidbody'
					) {
						try {
							(obj as Record<string, unknown>).shader = rt.Shader.from(
								createPixiDualShader(descriptor.props.shader)
							);
						} catch {
							// Keep standard Pixi Graphics/Container rendering if custom 3D shader is incompatible
						}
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

					const origDestroy = obj.destroy;
					obj.destroy = () => {
						stage.removeChild?.(obj);
						try {
							origDestroy?.call(obj);
						} catch {
							// Ignore Pixi child destruction errors during rapid adapter swaps
						}
					};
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

		onAttachChild(root, parentHandle, childHandle) {
			if (!childHandle || typeof childHandle !== 'object') return;
			const parent = (parentHandle ?? root.nativeScene) as PixiStageLike | undefined;
			if (!parent?.addChild) return;
			const stage = root.nativeScene as PixiStageLike | undefined;
			if (parentHandle && stage && parentHandle !== stage) {
				stage.removeChild?.(childHandle);
			}
			parent.addChild(childHandle);
		},

		onDetachChild(root, parentHandle, childHandle) {
			if (!childHandle) return;
			const parent = (parentHandle ?? root.nativeScene) as PixiStageLike | undefined;
			parent?.removeChild?.(childHandle);
		},

		onUpdateProp(_root, node) {
			if (node.nativeHandle) {
				applyPixiTransform(node.nativeHandle, node.props);
			}
		},

		onResize(root, width, height) {
			const app = root.nativeEngine as
				{ renderer?: { resize?: (w: number, h: number) => void } } | undefined;
			app?.renderer?.resize?.(width, height);
		},

		onRenderFrame(root, nodes, elapsed, dt, orbit): Partial<RenderPassStats> | void {
			let sprites2D = 0;
			let computeParticles = 0;
			const width = root.canvas.clientWidth || 720;
			const height = root.canvas.clientHeight || 480;

			for (const n of nodes) {
				if (n.props.visible === false || n.engine !== 'pixi') continue;

				if (n.type === 'sprite' || n.type === 'text') {
					sprites2D += 1;
				}

				if (n.props.autoRotate && n.type !== 'rigidbody') {
					const rot = n.props.rotation ?? [0, 0, 0];
					const speed = n.props.rotationSpeed ?? 0.65;
					n.props.rotation = [rot[0], rot[1], rot[2] + dt * speed];
					if (n.nativeHandle) {
						applyPixiTransform(n.nativeHandle, n.props);
					}
				}

				// Project 3D RigidBodies/Meshes cleanly into 2D Pixi stage coordinates when running live Pixi
				if (n.nativeHandle && (n.type === 'mesh' || n.type === 'rigidbody')) {
					const pos = n.props.position ?? [0, 0, 0];
					const g = n.nativeHandle as PixiDisplayObjectLike;
					g.x = width * 0.5 + (pos[0] * Math.cos(orbit.yaw) - pos[2] * Math.sin(orbit.yaw)) * 75;
					g.y = height * 0.52 - pos[1] * 75;
				}

				if (n.type === 'line' && n.nativeHandle && 'clear' in (n.nativeHandle as object)) {
					const g = n.nativeHandle as PixiGraphicsLike & {
						moveTo?: (x: number, y: number) => PixiGraphicsLike;
						lineTo?: (x: number, y: number) => PixiGraphicsLike;
					};
					const pts = n.props.points ?? [];
					g.clear?.();
					if (pts.length >= 2) {
						for (let i = 0; i < pts.length; i++) {
							const p = pts[i];
							const px =
								width * 0.5 + (p[0] * Math.cos(orbit.yaw) - p[2] * Math.sin(orbit.yaw)) * 75;
							const py = height * 0.52 - p[1] * 75;
							if (i === 0) g.moveTo?.(px, py);
							else g.lineTo?.(px, py);
						}
						g.stroke?.({ color: n.props.color ?? '#38bdf8', width: n.props.lineWidth ?? 2 });
					}
				}

				if (n.type === 'instanced' && n.nativeHandle && 'circle' in (n.nativeHandle as object)) {
					const g = n.nativeHandle as PixiGraphicsLike;
					const items = resolveInstanceTransforms(n, nodes, elapsed, 256);
					g.clear?.();
					for (const item of items) {
						const px =
							width * 0.5 +
							(item.position[0] * Math.cos(orbit.yaw) - item.position[2] * Math.sin(orbit.yaw)) *
								75;
						const py = height * 0.52 - item.position[1] * 75;
						g.circle?.(px, py, 6)?.fill?.({
							color: item.color ?? n.props.color ?? '#38bdf8',
							alpha: 0.85
						});
					}
				}

				if (n.type === 'compute' && n.nativeHandle && 'circle' in (n.nativeHandle as object)) {
					const g = n.nativeHandle as PixiGraphicsLike;
					const count = Math.min(180, n.props.particles ?? 120);
					computeParticles += count;
					const gpuPositions = getComputePositions(n.id);
					g.clear?.();
					if (gpuPositions && gpuPositions.length >= 3) {
						const gpuCount = Math.floor(gpuPositions.length / 3);
						for (let i = 0; i < count; i++) {
							const src = (i % gpuCount) * 3;
							const gx = gpuPositions[src];
							const gy = gpuPositions[src + 1];
							const gz = gpuPositions[src + 2];
							const px = width * 0.5 + (gx * Math.cos(orbit.yaw) - gz * Math.sin(orbit.yaw)) * 75;
							const py = height * 0.52 - gy * 75;
							g.circle?.(px, py, 2.2)?.fill?.({ color: n.props.color ?? '#22d3ee', alpha: 0.72 });
						}
					} else {
						for (let i = 0; i < count; i++) {
							const angle = (i / count) * Math.PI * 4 + elapsed * (0.4 + (i % 5) * 0.08);
							const rad = 45 + (i % 45) * 3.2;
							const px = width * 0.5 + Math.cos(angle) * rad;
							const py = height * 0.5 + Math.sin(angle) * rad * 0.55;
							g.circle?.(px, py, 2.2)?.fill?.({ color: n.props.color ?? '#22d3ee', alpha: 0.72 });
						}
					}
				}

				if (n.nativeHandle && typeof n.nativeHandle === 'object') {
					const shader = (
						n.nativeHandle as {
							shader?: { resources?: Record<string, unknown> };
						}
					).shader;
					if (shader?.resources) {
						shader.resources.uTime = elapsed;
					}
				}
			}

			const app = root.nativeEngine as { render?: () => void; stage?: unknown } | undefined;
			if (app?.stage) {
				try {
					app.render?.();
				} catch {
					// Ignore transient render errors during unmount
				}
			}
			return {
				drawCalls: Math.max(1, sprites2D + (computeParticles > 0 ? 1 : 0)),
				sprites2D,
				computeParticles
			};
		},

		onRaycast(_root, nodes, normX, normY, width, height) {
			const px = ((normX + 1) / 2) * width;
			const py = ((1 - normY) / 2) * height;
			for (let i = nodes.length - 1; i >= 0; i--) {
				const n = nodes[i];
				if (
					n.engine !== 'pixi' ||
					n.props.visible === false ||
					!n.nativeHandle ||
					typeof n.nativeHandle !== 'object'
				) {
					continue;
				}
				const obj = n.nativeHandle as PixiDisplayObjectLike;
				const bounds = obj.getBounds?.();
				if (!bounds) continue;
				if (
					px >= bounds.x &&
					px <= bounds.x + bounds.width &&
					py >= bounds.y &&
					py <= bounds.y + bounds.height
				) {
					return {
						node: n,
						point: [px, py, 0],
						normal: [0, 0, 1],
						distance: 0,
						layer: n.type === 'sprite' ? '2d' : '3d'
					};
				}
			}
			return null;
		}
	});
}

export const pixiAdapter = createPixiAdapter();

/**
 * Layer 1 Dynamic Proxy for PixiJS v8.23+ (`<Pixi.Sprite />`, `<Pixi.Graphics />`, `<Pixi.Mesh3D />`).
 */
export const Pixi: DynamicProxyNamespace<PixiProxyClass> =
	createProxyNamespace<PixiProxyClass>('pixi');
