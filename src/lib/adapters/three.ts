import type {
	AdapterRootHandle,
	RenderAdapter,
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
}

export interface ThreeRuntimeNamespace {
	WebGPURenderer?: new (options: Record<string, unknown>) => {
		init?: () => Promise<void>;
		render?: (scene: unknown, camera: unknown) => void;
		dispose?: () => void;
	};
	WebGLRenderer?: new (options: Record<string, unknown>) => {
		render?: (scene: unknown, camera: unknown) => void;
		dispose?: () => void;
	};
	Scene?: new () => ThreeSceneLike;
	Mesh?: new (geometry: unknown, material: unknown) => object;
	Group?: new () => object;
	PerspectiveCamera?: new (fov: number, aspect: number, near: number, far: number) => unknown;
	OrthographicCamera?: new (...args: number[]) => unknown;
	DirectionalLight?: new (color?: string | number, intensity?: number) => object;
	AmbientLight?: new (color?: string | number, intensity?: number) => object;
	PointLight?: new (color?: string | number, intensity?: number) => object;
	BoxGeometry?: new () => { dispose?: () => void };
	SphereGeometry?: new () => { dispose?: () => void };
	TorusGeometry?: new () => { dispose?: () => void };
	CylinderGeometry?: new () => { dispose?: () => void };
	IcosahedronGeometry?: new () => { dispose?: () => void };
	PlaneGeometry?: new () => { dispose?: () => void };
	MeshStandardMaterial?: new (opts: Record<string, unknown>) => { dispose?: () => void };
	ShaderMaterial?: new (opts: Record<string, unknown>) => { dispose?: () => void };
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
		loadAsync?: (url: string) => Promise<{ scene?: object }>;
	};
	[key: string]: unknown;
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
					if (backend === 'webgpu' && rt.WebGPURenderer) {
						const renderer = new rt.WebGPURenderer({ canvas, antialias, forceWebGL: false });
						await renderer.init?.();
						nativeEngine = renderer;
					} else if (rt.WebGLRenderer) {
						nativeEngine = new rt.WebGLRenderer({ canvas, antialias });
					} else if (rt.WebGPURenderer) {
						const renderer = new rt.WebGPURenderer({ canvas, antialias, forceWebGL: true });
						await renderer.init?.();
						nativeEngine = renderer;
					}
					const nativeScene = new rt.Scene();
					return { nativeEngine, nativeScene };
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
				let mat: { dispose?: () => void } | undefined;

				if (
					(descriptor.type === 'mesh' ||
						descriptor.type === 'rigidbody' ||
						descriptor.type === 'asset') &&
					rt.Mesh &&
					(rt.MeshStandardMaterial || rt.ShaderMaterial)
				) {
					const geomMap: Record<string, (new () => { dispose?: () => void }) | undefined> = {
						box: rt.BoxGeometry,
						sphere: rt.SphereGeometry,
						torus: rt.TorusGeometry,
						cylinder: rt.CylinderGeometry,
						icosahedron: rt.IcosahedronGeometry,
						plane: rt.PlaneGeometry
					};
					const GeomCtor = geomMap[descriptor.props.geometry ?? 'box'] ?? rt.BoxGeometry;
					geom = GeomCtor ? new GeomCtor() : undefined;
					if (descriptor.props.shader && rt.ShaderMaterial) {
						const tslBinding = createThreeTslBinding(descriptor.props.shader, root.backend);
						mat = new rt.ShaderMaterial({
							fragmentShader: tslBinding.source,
							uniforms: descriptor.props.shader.uniforms ?? {},
							wireframe: descriptor.props.wireframe ?? false
						});
					} else if (rt.MeshStandardMaterial) {
						mat = new rt.MeshStandardMaterial({
							color: descriptor.props.color ?? '#38bdf8',
							wireframe: descriptor.props.wireframe ?? false,
							metalness: descriptor.props.metalness ?? 0.45,
							roughness: descriptor.props.roughness ?? 0.35
						});
					}
					obj = new rt.Mesh(geom, mat);
					if (
						descriptor.type === 'asset' &&
						descriptor.props.assetKind === 'gltf' &&
						descriptor.props.assetUrl &&
						rt.GLTFLoader
					) {
						const loader = new rt.GLTFLoader();
						void loader.loadAsync?.(descriptor.props.assetUrl).then((gltf) => {
							if (gltf?.scene && typeof (obj as { add?: (c: object) => void }).add === 'function') {
								(obj as { add: (c: object) => void }).add(gltf.scene);
							}
						});
					}
				} else if (descriptor.type === 'camera' && rt.PerspectiveCamera) {
					obj = new rt.PerspectiveCamera(
						descriptor.props.fov ?? 48,
						root.canvas.width / Math.max(1, root.canvas.height),
						descriptor.props.near ?? 0.1,
						descriptor.props.far ?? 100
					) as object;
				} else if (descriptor.type === 'light') {
					if (descriptor.props.lightType === 'ambient' && rt.AmbientLight) {
						obj = new rt.AmbientLight('#ffffff', descriptor.props.intensity ?? 0.8);
					} else if (rt.DirectionalLight) {
						obj = new rt.DirectionalLight('#ffffff', descriptor.props.intensity ?? 1.1);
					}
				} else if (descriptor.type === 'group' && rt.Group) {
					obj = new rt.Group();
				} else if (descriptor.proxyClass && typeof rt[descriptor.proxyClass] === 'function') {
					const Ctor = rt[descriptor.proxyClass] as new () => object;
					obj = new Ctor();
				}

				if (obj) {
					const rec = obj as Record<string, unknown>;
					rec.name = descriptor.name;
					applyThreeTransform(obj, descriptor.props);
					scene.add(obj);
					rec.dispose = () => {
						scene.remove?.(obj);
						geom?.dispose?.();
						mat?.dispose?.();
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

		onUpdateProp(_root, node) {
			if (node.nativeHandle) {
				applyThreeTransform(node.nativeHandle, node.props);
			}
		},

		onRenderFrame(root, nodes) {
			let activeCamera: unknown = null;
			for (const n of nodes) {
				if (n.type === 'camera' && n.nativeHandle) {
					activeCamera = n.nativeHandle;
				}
				if (n.nativeHandle && (n.type === 'rigidbody' || n.props.physics?.enabled)) {
					applyThreeTransform(n.nativeHandle, n.props);
				}
			}
			const renderer = root.nativeEngine as
				{ render?: (scene: unknown, camera: unknown) => void } | undefined;
			if (renderer?.render && root.nativeScene && activeCamera) {
				renderer.render(root.nativeScene, activeCamera);
			}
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
