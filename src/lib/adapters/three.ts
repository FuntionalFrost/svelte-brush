import type {
	AdapterRootHandle,
	RenderAdapter,
	ResolvedBackend,
	SceneNodeDescriptor,
	ShaderSource
} from '../core/types.js';
import { createBaseAdapter } from './base.js';
import { createProxyNamespace, type DynamicProxyNamespace } from './proxy-factory.js';

export interface ThreeAdapterOptions {
	antialias?: boolean;
	powerPreference?: 'high-performance' | 'low-power';
	toneMapping?: 'aces' | 'neutral' | 'none';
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

export function createThreeTslBinding(shader: ShaderSource, backend: ResolvedBackend) {
	return {
		compiler: 'Three Shading Language (TSL)',
		target: backend === 'webgpu' ? 'WGSL' : 'GLSL 300 es',
		source: shader.tsl ?? (backend === 'webgpu' ? shader.wgsl : shader.glsl)
	};
}

/**
 * Creates a Three.js adapter powered by `WebGPURenderer` with automatic WebGL2 backend fallback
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

		async onCreateRoot(_canvas, backend, sharedGpuDevice) {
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
			return {
				threeType: descriptor.proxyClass ?? descriptor.type,
				name: descriptor.name,
				tsl: descriptor.props.shader
					? createThreeTslBinding(descriptor.props.shader, root.backend)
					: undefined,
				dispose: () => undefined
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
		/<T\.Mesh([^>]*)>\s*<T\.(\w+)Geometry([^>]*)\/>\s*<T\.Mesh\w*Material([^>]*)\/>\s*<\/T\.Mesh>/g,
		(_m, meshAttrs: string, geomName: string, _geomAttrs: string, matAttrs: string) => {
			tagsMigrated += 3;
			const geom = geomName.toLowerCase();
			return `<Mesh geometry="${geom}"${meshAttrs}${matAttrs} />`;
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
