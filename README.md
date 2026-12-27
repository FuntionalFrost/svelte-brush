# svelte-brush (USSG)

**Live Studio & Docs:** https://svelte-brush.pages.dev/ · **Interactive Recipes:** https://svelte-brush.pages.dev/examples · **Playground:** https://svelte-brush.pages.dev/playground · **Live Native Engine Demos (`three` / `pixi.js` / `@babylonjs/core`):** https://svelte-brush.pages.dev/demos

**Universal Svelte Scene Graph (USSG)** — a WebGPU-first, renderer-agnostic declarative 2D + 3D graphics library and interactive studio for **Svelte 5** and **SvelteKit 3**, unifying **Babylon.js 9.0+**, **PixiJS v8.23+**, and **Three.js** behind a single pluggable `RenderAdapter` architecture.

## Why USSG?

- **Renderer-Agnostic Scene Graph**: Write `<Stage>`, `<Group>`, `<Camera>`, `<Light>`, `<Mesh>` (including `customGeometry` vertex/index buffers), `<InstancedMesh>`, `<Html>`, `<Environment>` (procedural IBL + HDRI), `<PostProcess>` (Babylon `DefaultRenderingPipeline` & Three `UnrealBloomPass`), `<Line>`, `<Grid>`, `<Audio>`, `<RigidBody>`, `<Joint>`, `<Text>`, `<Asset>`, `<Compute>`, and `<Inspector>` once—plus `useCamera()`, `focusNode()`, `flyTo()`, and `useSpring3D()`—and swap between `babylonAdapter`, `pixiAdapter`, and `threeAdapter`.
- **Zero-Boilerplate Tree-Shaken Loaders & Production Polish**: Import `loadBabylonRuntime()` / `loadThreeRuntime()` directly from `svelte-brush`, scale DPR with `<Stage quality="low" | "medium" | "high" />`, and get automatic `prefers-reduced-motion` + keyboard orbit/zoom/reset (`Arrow*`, `+`/`-`, `R`).
- **WebGPU-First + Automatic WebGL2 Fallback**: Handles asynchronous `navigator.gpu` / `WebGPUEngine` / `WebGPURenderer` initialization cleanly with reactive `sceneReady` guards, fallback snippets, `<Compute>` GPU-adaptive particle fields, and standalone `GPUComputePipeline` dispatch via `WebGPUComputeRunner`.
- **Hybrid 2D HUD + 3D World**: Layer PixiJS v8 2D vector HUD panels (`<Layer overlay />`) as a transparent Pass-2 overlay canvas over a 3D Babylon or Three stage (with shared `GPUDevice` context awareness), blocking 3D raycasts automatically behind 2D sprites.
- **Layer 1 Dynamic Proxies (`<Babylon.*>`, `<Pixi.*>`, `<Three.*>`)**: Solves the Babylon.js constructor scene injection problem automatically via `injectBabylonScene()`, with `bind:ref`, `args`, `nativeProps`, and `oncreate` escape hatches plus real `ShaderMaterial`, `SceneLoader`/`GLTFLoader`, and `raycast` runtime hooks when peered engines are passed to `create*Adapter({ runtime })`.
- **Runes-Driven RigidBody Physics (`PhysicsWorld`) + Pluggable WASM `PhysicsBackend`**: Built-in 2-substep solver for dynamic/kinematic/fixed rigid bodies, Box/Cylinder/Sphere narrowphase collisions, rotational inertia & Coulomb friction, multi-body `<Joint>` constraints (`distance`, `ball-socket`, `hinge`), Hookean spring tethers, Archimedes wave-tank buoyancy, and `physics.setBackend(...)` for external engines like Rapier or Havok.
- **Zero-Leak HMR Disposal**: Deterministic `ResourceRegistry` tied to Svelte 5 `$effect` teardown disposes GPU handles without destroying the root canvas across HMR reloads.
- **SvelteKit-Native Asset Pipeline**: `preloadSceneAssets()`, `createAssetStore()` with live `fetch` + `ReadableStream` byte progress and GLB/HDRI/Spritesheet/WGSL payload inspection, plus `serializeSceneForSSR()` without disabling SSR.
- **Zero Runtime UI Dependencies**: Self-contained `<Inspector />` overlay (with viewport X/Y/Z axis gizmos, physics play/pause/step, and Scene JSON export/import round-trip) compiled to `dist/` via `@sveltejs/package`, with optional peer dependencies for `@babylonjs/core`, `pixi.js`, `three`, and `@dimforge/rapier3d-compat`.

## Architecture

```
┌────────────────────────────────────────────────────────────────────┐
│  Layer 2: Cross-Engine Semantic Primitives                         │
│  <Stage>, <Group>, <Layer>, <Camera>, <Light>, <Mesh>,             │
│  <InstancedMesh>, <Html>, <Environment>, <PostProcess>, <Line>,    │
│  <Grid>, <Audio>, <RigidBody>, <Joint>, <Text>, <Asset>, <Sprite>, │
│  <Inspector>                                                       │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ RenderAdapter
        ┌─────────────────────────┼─────────────────────────┐
        ▼                         ▼                         ▼
┌───────────────┐         ┌───────────────┐         ┌───────────────┐
│ svelte-brush/ │         │ svelte-brush/ │         │ svelte-brush/ │
│    babylon    │         │     pixi      │         │     three     │
│ (<Babylon.*>) │         │  (<Pixi.*>)   │         │  (<Three.*>)  │
└───────────────┘         └───────────────┘         └───────────────┘
  Layer 1: Dynamic Proxies + Optional Live Engine Runtime Bridges
```

## Installation

```bash
pnpm add svelte-brush
# Or from GitHub Packages: pnpm add @funtionalfrost/svelte-brush
# Optional native rendering engines & WASM physics (install only what you use):
pnpm add -D @babylonjs/core pixi.js three @dimforge/rapier3d-compat
```

## Starter Template (`templates/sveltekit-starter`)

Scaffold a pre-configured Svelte 5 + SvelteKit 3 + Tailwind v4 starter app wired for USSG:

```bash
npx degit FuntionalFrost/svelte-brush/templates/sveltekit-starter my-ussg-app
cd my-ussg-app
pnpm install
pnpm dev
```

See [templates/sveltekit-starter/README.md](templates/sveltekit-starter/README.md) for optional native engine runtime setup and live `/demos` parity examples.

## Quick Start

### Declarative Multi-Engine Scene + RigidBody Physics

```svelte
<script lang="ts">
	import {
		Stage,
		Camera,
		Light,
		Group,
		Mesh,
		RigidBody,
		Joint,
		Text,
		Asset,
		Inspector,
		babylonAdapter
	} from 'svelte-brush';
</script>

<Stage
	adapter={babylonAdapter}
	backend="auto"
	physics={{ enabled: true, fluidEnabled: true, restitution: 0.85 }}
>
	<Camera type="orbit" fov={48} position={[0, 2.2, 6.4]} />
	<Light type="hemispheric" intensity={1.1} />

	<Text text="USSG WebGPU Stage" position={[0, 2.25, 0]} />
	<Asset
		key="core-reactor"
		url="/assets/models/core-reactor.glb"
		kind="gltf"
		position={[2, 0.5, 0]}
	/>

	<Group autoRotate>
		<Mesh geometry="icosahedron" color="#ff6b35" />
	</Group>

	<RigidBody
		name="Buoyant Sphere"
		bodyType="dynamic"
		collider="sphere"
		buoyancy={1.4}
		restitution={0.88}
		position={[-0.9, 0.8, 0]}
	/>
	<RigidBody name="Coupled Crate" bodyType="dynamic" collider="box" position={[0.9, 1.0, 0]} />
	<Joint
		bodyA="Buoyant Sphere"
		bodyB="Coupled Crate"
		type="distance"
		restLength={1.8}
		stiffness={24}
	/>

	<Inspector />
</Stage>
```

### Environment, Post-Processing, `<Html>` Hotspots & Layer 1 Escape Hatches

```svelte
<script lang="ts">
	import {
		Stage,
		Camera,
		Environment,
		PostProcess,
		Mesh,
		Html,
		type StageController
	} from 'svelte-brush';
	import { Three, threeAdapter } from 'svelte-brush/three';

	let stage = $state<StageController | null>(null);
	let spotRef = $state<unknown>(null);
</script>

<Stage bind:stage adapter={threeAdapter} backend="auto">
	<Camera type="orbit" minDistance={2.8} maxDistance={10} />
	<Environment preset="studio" toneMapping="aces" exposure={1.05} />
	<PostProcess bloom vignette />

	<Mesh geometry="icosahedron" color="#38bdf8">
		<Html position={[0, 1.35, 0]} center>
			<button onclick={() => stage?.flyTo({ distance: 3.8, pitch: 0.45 })}> Inspect Core </button>
		</Html>
	</Mesh>

	<!-- Layer 1 escape hatch with constructor args, nativeProps & bind:ref -->
	<Three.SpotLight
		args={['#ffffff', 2]}
		penumbra={0.4}
		bind:ref={spotRef}
		oncreate={(node) => console.log(node)}
	/>
</Stage>
```

### Binding Real Engine Runtimes (`@babylonjs/core`, `pixi.js`, `three`)

```ts
import * as BABYLON from '@babylonjs/core';
import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import { createBabylonAdapter } from 'svelte-brush/babylon';
import { createPixiAdapter } from 'svelte-brush/pixi';
import { createThreeAdapter } from 'svelte-brush/three';

export const babylon = createBabylonAdapter({ runtime: BABYLON });
export const pixi = createPixiAdapter({ runtime: PIXI });
export const three = createThreeAdapter({ runtime: THREE });
```

Each adapter accepts an optional `runtime` module and automatically extracts the engine's native WebGPU `GPUDevice` while hooking `<Mesh>` (`map`, `normalMap`, `roughnessMap`, `aoMap`, `uvScale`, `shader`), `<InstancedMesh>` (`THREE.InstancedMesh` / Babylon `thinInstanceSetBuffer` / `computeSource`), `castShadow` / `receiveShadow` (`ShadowGenerator` / `shadowMap`), `<Asset kind="gltf" />` (`SceneLoader` / `GLTFLoader` with `AnimationGroup` / `AnimationMixer` playback plus `onload` / `onerror` callbacks), `<Compute>` GPU staging readback (`WebGPUComputeRunner`), and `ondrag` / `adapter.raycast()` into native calls. `<Stage>` and native Babylon/Three orbit cameras share `panOrbitTarget` for drag orbit, Shift/right-drag pan, scroll zoom, and multi-touch pinch-to-zoom / two-finger pan. Custom WASM physics solvers can be attached via `usePhysics().setBackend(backend)` (`PhysicsBackend`), including the opt-in `svelte-brush/rapier` wrapper (`createRapierBackend()` with optional `@dimforge/rapier3d-compat` peer dependency).

### Static Showcase & SEO Routes (`yaxa-svelte`)

The showcase app uses `@sveltejs/adapter-static` (`build/`). Shared routes exported from `src/site.config.ts` (`sitemapRoutes`) power both `src/hooks.server.ts` (`createYaxaHook`) during dev/SSR and prerendered `+server.ts` routes (`/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/site.webmanifest`) generated directly into `build/`.

### SvelteKit Asset Preloading (`+page.ts`)

```ts
import { preloadSceneAssets, serializeSceneForSSR } from 'svelte-brush/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
	const preloadedBundle = await preloadSceneAssets(
		[
			{ key: 'core-icosahedron', url: '/assets/models/core-reactor.glb', kind: 'gltf' },
			{ key: 'studio-hdri', url: '/assets/env/nebula-2k.hdr', kind: 'hdri' },
			{ key: 'pixi-hud-atlas', url: '/assets/hud/controls-v8.json', kind: 'spritesheet' },
			{ key: 'boids-compute', url: '/assets/shaders/boids-field.wgsl', kind: 'wgsl' }
		],
		{ bundleId: 'main-scene', fetchFn: fetch }
	);

	return { preloadedBundle };
};
```

### Threlte Migration Codemod

```ts
import { migrateThrelteCode } from 'svelte-brush/three';

const { code, stats } = migrateThrelteCode(legacyThrelteSource);
```

## Development Scripts

```bash
pnpm dev          # Start SvelteKit showcase studio
pnpm check        # Run svelte-kit sync & svelte-check TypeScript validation
pnpm lint         # Verify Prettier & ESLint rules
pnpm test         # Run Vitest unit & integration test suite
pnpm test:e2e     # Run Playwright browser E2E suite against preview build
pnpm build        # Build static SvelteKit site (build/) and npm library (dist/)
pnpm package      # Build only the npm package into dist/ via @sveltejs/package
pnpm publint      # Verify package.json exports and dist/ bundle metadata
pnpm test:pack    # Smoke-test packed tarball import/type resolution in a clean project
pnpm test:starter # Verify templates/sveltekit-starter builds cleanly with packed package
```

## License

MIT
