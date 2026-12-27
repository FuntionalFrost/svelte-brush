<script lang="ts">
	import { Badge, Button, Callout, Card, CodeBlock, Container } from 'yaxa-svelte';
	import { siteConfig } from '../../site.config.js';

	const closeScript = '</' + 'script>';

	const installCode = `pnpm add svelte-brush
# Optional native 3D / 2D engines
# (bring your own peer dependencies):
pnpm add -D @babylonjs/core pixi.js three`;

	const nativeBridgeCode = `${'<'}script lang="ts">
  import * as BABYLON from '@babylonjs/core';
  import { Stage, Group, Mesh, RigidBody, Joint, Text, Asset, createBabylonAdapter } from 'svelte-brush';

  const babylon = createBabylonAdapter({ runtime: BABYLON });
${closeScript}

<Stage adapter={babylon} backend="auto" physics={{ fluidEnabled: true, restitution: 0.85 }}>
  <Text text="Quantum Reactor" subtext="Babylon WebGPU + Pixi HUD" position={[0, 2.2, 0]} />
  <Asset key="core-reactor" url="/assets/models/core-reactor.glb" kind="gltf" position={[2, 0.5, 0]} />

  <Group autoRotate>
    <Mesh geometry="icosahedron" color="#ff6b35" />
  </Group>

  <RigidBody
    name="Buoyant Sphere"
    bodyType="dynamic"
    collider="sphere"
    buoyancy={1.4}
    restitution={0.88}
    position={[-1.1, 0.6, 0]}
  />
  <RigidBody name="Coupled Crate" bodyType="dynamic" collider="box" position={[1.1, 0.9, 0]} />
  <Joint bodyA="Buoyant Sphere" bodyB="Coupled Crate" type="distance" restLength={2.1} stiffness={24} />
</Stage>`;

	const kitLoaderCode = `// src/routes/+page.ts
import { preloadSceneAssets, serializeSceneForSSR } from 'svelte-brush/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
  const preloadedBundle = await preloadSceneAssets(
    [
      { key: 'core', url: '/assets/models/core-reactor.glb', kind: 'gltf' },
      { key: 'env', url: '/assets/env/nebula-2k.hdr', kind: 'hdri' },
      { key: 'atlas', url: '/assets/hud/controls-v8.json', kind: 'spritesheet' },
      { key: 'boids', url: '/assets/shaders/boids-field.wgsl', kind: 'wgsl' }
    ],
    { bundleId: 'main-scene', fetchFn: fetch }
  );

  return { preloadedBundle };
};`;

	const entryPoints = [
		{
			pkg: 'svelte-brush',
			desc: 'Full bundle: Layer 2 primitives, Layer 1 proxies, PhysicsWorld, WebGPU compute, & Kit helpers.'
		},
		{
			pkg: 'svelte-brush/core',
			desc: 'RenderAdapter, StageController, ResourceRegistry, FrameScheduler, PhysicsWorld, PhysicsBackend interface, WebGPUComputeRunner.'
		},
		{
			pkg: 'svelte-brush/babylon',
			desc: 'createBabylonAdapter(), loadBabylonRuntime() (tree-shaken), injectBabylonScene(), <Babylon.*> dynamic proxy namespace.'
		},
		{
			pkg: 'svelte-brush/pixi',
			desc: 'createPixiAdapter(), createPixiDualShader() (WGSL+GLSL), <Pixi.*> dynamic proxy namespace.'
		},
		{
			pkg: 'svelte-brush/three',
			desc: 'createThreeAdapter(), loadThreeRuntime({ gltf, bloom }), createThreeTslBinding(), migrateThrelteCode(), <Three.*> proxy namespace.'
		},
		{
			pkg: 'svelte-brush/kit',
			desc: 'preloadSceneAssets(), createAssetStore(), parseAssetPayload(), detectWebGPUCapability(), serializeSceneForSSR().'
		},
		{
			pkg: 'svelte-brush/rapier',
			desc: 'Optional Rapier3D WASM PhysicsBackend wrapper: createRapierBackend() for usePhysics().setBackend(...).'
		}
	];

	const primitives = [
		{
			name: '<Stage>',
			props:
				'adapter, backend, quality, respectReducedMotion, forceFallback, sharedDevice, interactiveOrbit, physics, onready, onnodeclick',
			notes:
				'Manages async WebGPU/WebGL2 init, DPR quality capping, prefers-reduced-motion, ResizeObserver, offscreen auto-pause, PhysicsWorld stepping, pointer/touch orbit & pan, and keyboard orbit/zoom/reset (Arrow*, +/-, R).'
		},
		{
			name: '<Mesh>, <InstancedMesh>, <Group> & <Light>',
			props:
				'geometry, customGeometry, count, instances, computeSource, map, normalMap, roughnessMap, aoMap, uvScale, shader, castShadow, receiveShadow, ondrag',
			notes:
				'Cross-engine hierarchical 3D transforms, custom vertex/index BufferGeometry (customGeometry), PBR texture maps, native InstancedMesh / thinInstance batches, directional/point shadows, and node-level ondrag interaction.'
		},
		{
			name: '<RigidBody>',
			props:
				'bodyType, collider ("sphere" | "box" | "cylinder"), velocity, angularVelocity, restitution, friction, buoyancy, tetherTarget, tetherStiffness, castShadow, receiveShadow, oncollide',
			notes:
				'2-substep solver with shape-specific narrowphase collisions, rotational inertia, Coulomb friction spin, Hookean springs, and Archimedes wave tank buoyancy.'
		},
		{
			name: '<Joint>',
			props:
				'bodyA, bodyB, type ("distance" | "ball-socket" | "hinge"), anchorA, anchorB, restLength, stiffness, damping, axis',
			notes:
				'Connects two RigidBody nodes by ID or name with impulse-damped distance, ball-socket, or angular hinge constraints and live canvas connector overlays.'
		},
		{
			name: '<Text> & <Asset>',
			props:
				'text, subtext, fontSize, key, url, kind (gltf | hdri | spritesheet | texture | wgsl), autoplay, animation, onload, onerror',
			notes:
				'Billboards 3D labels, streams binary GLB/HDRI/WGSL/spritesheet assets, plays GLTF AnimationGroup / AnimationMixer clips, and emits load/error callbacks.'
		},
		{
			name: '<Layer> & <Sprite>',
			props: 'adapter, mode ("2d-hud" | "3d-overlay"), blockPointerEvents, text, subtext, badge',
			notes:
				'Multi-pass hybrid composition with automatic aligned transparent overlay canvas over native WebGPU/WebGL2 3D engines, blocking 3D raycasts behind 2D HUD hits.'
		},
		{
			name: '<Html>, <Environment>, <PostProcess> & <Line>',
			props: 'position, center, distanceFactor, preset, bloom, vignette, points, dashed',
			notes:
				'Anchors Svelte DOM snippets to 3D nodes (<Html>), configures procedural IBL & ACES tone mapping (<Environment>), Babylon DefaultRenderingPipeline / Three UnrealBloomPass (<PostProcess>), and 3D polylines (<Line>).'
		},
		{
			name: '<Grid> & <Audio>',
			props: 'size, divisions, color, accentColor, url, spatial, loop, autoplay, playing, volume',
			notes:
				'Renders cross-engine XZ reference grids (<Grid>) via Three GridHelper, Babylon CreateLineSystem, and Canvas2D projection, plus HRTF spatial Web Audio (<Audio>) synced to the active camera.'
		},
		{
			name: '<Compute> & <Inspector>',
			props:
				'mode ("galaxy" | "boids" | "vortex" | "wave"), particles, workgroups, wgsl, gizmos, bind:open',
			notes:
				'Executes WebGPUComputeRunner WGSL passes with async staging readback (getComputePositions) and live GPUDevice extraction alongside <Inspector> gizmos, physics stepping, and Scene JSON export/import.'
		}
	];

	const tocSections = [
		{ id: 'quick-start', label: 'Installation & Quick Start' },
		{ id: 'entry-points', label: 'Entry Points & Subpaths' },
		{ id: 'primitives', label: 'Layer 2 Primitives' },
		{ id: 'escape-hatches', label: 'Layer 1 Escape Hatches' },
		{ id: 'hooks', label: 'Runes & Hooks' },
		{ id: 'rapier', label: 'Rapier WASM Physics' },
		{ id: 'bundle-sizes', label: 'Bundle & Bridge Hooks' }
	];

	const escapeHatchCode = `<script lang="ts">
  import { Stage, Three, threeAdapter } from 'svelte-brush';

  let spotRef = $state<unknown>(null);
</${'script'}>

<Stage adapter={threeAdapter}>
  <Three.SpotLight
    args={['#ffffff', 2.4]}
    position={[2, 5, 3]}
    penumbra={0.4}
    bind:ref={spotRef}
    oncreate={(native) => console.log('Native handle:', native)}
  />
</Stage>`;

	const rapierCode = `import { usePhysics } from 'svelte-brush';
import { createRapierBackend } from 'svelte-brush/rapier';

const physics = usePhysics();
physics.setBackend(createRapierBackend({ gravity: [0, -9.81, 0], floorY: -1.25 }));`;

	const hooks = [
		{
			name: 'useStage()',
			desc: 'Returns the reactive StageController instance (sceneReady, backend, telemetry, nodes, physics, registry).'
		},
		{
			name: 'useTick(cb, priority)',
			desc: 'Registers a priority-ordered per-frame callback tied to Svelte 5 $effect teardown.'
		},
		{
			name: 'useTransform(init)',
			desc: 'Runes-backed { position, rotation, scale } state synchronized cleanly with render loops.'
		},
		{
			name: 'useSpring(target, opts) & useSpring3D(target, opts)',
			desc: 'Frame-accurate scalar and Vec3 spring interpolation running at priority -100 inside FrameScheduler (plus standalone createSpring3D).'
		},
		{
			name: 'usePhysics()',
			desc: 'Accesses the reactive PhysicsWorld (restitution, fluidDensity, fluidLevel, joints, setBackend, applyImpulseAll).'
		},
		{
			name: 'useCompute(opts)',
			desc: 'Adapts particle & workgroup counts dynamically across WebGPU and WebGL2 fallback.'
		},
		{
			name: 'useCamera()',
			desc: 'Returns { orbit, flyTo, focusNode, setTarget, setDistance, reset } for smooth eased camera framing inside <Stage>.'
		},
		{
			name: 'exportSceneJson() / importSceneJson()',
			desc: 'Round-trip serializable node transforms and material properties on StageController and <Inspector>.'
		},
		{
			name: 'panOrbitTarget / dragOrbitPoint',
			desc: 'Shared camera-basis helpers for Stage Shift/right-drag pan, two-finger touch pan, and 3D node ondrag screen-to-world projection.'
		}
	];
</script>

<section class="border-b border-neutral-200/70 studio-grid-bg py-12 dark:border-neutral-800/80">
	<Container size="xl">
		<div class="mb-8 flex flex-wrap items-end justify-between gap-4">
			<div class="max-w-3xl space-y-3">
				<div class="flex items-center gap-2">
					<Badge variant="soft" color="primary">API Documentation</Badge>
					<Badge variant="outline" color="neutral">v{siteConfig.version}</Badge>
				</div>
				<h1 class="text-3xl font-extrabold tracking-tight sm:text-4xl">
					svelte-brush (USSG) Reference
				</h1>
				<p class="text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
					Universal Svelte Scene Graph (USSG) for Svelte 5 &amp; SvelteKit 3 — supporting Babylon.js
					9.0+, PixiJS v8.23+, and Three.js with optional native runtime bindings, zero runtime UI
					dependencies, and streaming asset preloading.
				</p>
			</div>

			<div class="flex flex-wrap gap-2">
				<Button variant="soft" color="primary" href="/examples">Examples &amp; Recipes</Button>
				<Button variant="outline" color="neutral" href="/playground">Live Playground</Button>
				<Button variant="outline" color="neutral" href="/demos">Live Native Demos</Button>
				<Button variant="outline" color="neutral" href="/">Back to Live Studio</Button>
			</div>
		</div>

		<div class="grid gap-8 lg:grid-cols-[210px_1fr]">
			<aside class="hidden lg:block">
				<nav
					aria-label="Documentation sections"
					class="sticky top-20 space-y-1 rounded-xl border border-neutral-200/80 bg-white/70 p-3 text-xs backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/70"
				>
					<div class="mb-2 px-2 text-[10px] font-bold tracking-wider text-neutral-400 uppercase">
						On This Page
					</div>
					{#each tocSections as sec (sec.id)}
						<a
							href="#{sec.id}"
							class="block rounded-md px-2 py-1.5 font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white"
						>
							{sec.label}
						</a>
					{/each}
				</nav>
			</aside>

			<div class="min-w-0">
				<Callout type="info" title="Zero Runtime UI Dependencies">
					<code>svelte-brush</code> ships self-contained components bundled via
					<code>@sveltejs/package</code> into <code>dist/</code> with full TypeScript declarations and
					optional engine peer dependencies.
				</Callout>

				<div id="quick-start" class="mt-8 grid scroll-mt-20 gap-6 lg:grid-cols-2">
					<Card variant="outline" padding="md" class="min-w-0">
						<h2 class="mb-3 text-lg font-bold">Installation</h2>
						<CodeBlock code={installCode} language="bash" filename="Terminal" />
					</Card>

					<Card id="entry-points" variant="outline" padding="md" class="min-w-0 scroll-mt-20">
						<h2 class="mb-3 text-lg font-bold">Package Entry Points</h2>
						<div class="space-y-2.5">
							{#each entryPoints as item (item.pkg)}
								<div
									class="rounded-lg border border-neutral-200/70 p-2.5 text-xs dark:border-neutral-800"
								>
									<div class="font-mono font-semibold text-primary-600 dark:text-primary-400">
										{item.pkg}
									</div>
									<div class="mt-0.5 text-neutral-600 dark:text-neutral-400">{item.desc}</div>
								</div>
							{/each}
						</div>
					</Card>
				</div>

				<div class="mt-8 grid gap-6 lg:grid-cols-2">
					<Card variant="outline" padding="md" class="min-w-0">
						<h2 class="mb-3 text-lg font-bold">Native Engine Bridge + Physics Example</h2>
						<CodeBlock code={nativeBridgeCode} language="svelte" filename="NativeScene.svelte" />
					</Card>

					<Card variant="outline" padding="md" class="min-w-0">
						<h2 class="mb-3 text-lg font-bold">SvelteKit Streaming Asset Loader</h2>
						<CodeBlock code={kitLoaderCode} language="typescript" filename="+page.ts" />
					</Card>
				</div>

				<div id="primitives" class="mt-10 scroll-mt-20">
					<h2 class="mb-4 text-xl font-bold">Layer 2 Semantic Primitives</h2>
					<div class="grid gap-4 md:grid-cols-2">
						{#each primitives as p (p.name)}
							<Card variant="outline" padding="md">
								<div class="font-mono text-sm font-bold text-primary-600 dark:text-primary-400">
									{p.name}
								</div>
								<div class="mt-1 font-mono text-[11px] text-neutral-500">{p.props}</div>
								<p class="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
									{p.notes}
								</p>
							</Card>
						{/each}
					</div>
				</div>

				<div id="escape-hatches" class="mt-10 grid scroll-mt-20 gap-6 lg:grid-cols-2">
					<Card variant="outline" padding="md">
						<h2 class="mb-2 text-lg font-bold">
							Layer 1 Escape Hatches (bind:ref, args, oncreate)
						</h2>
						<p class="mb-3 text-xs text-neutral-600 dark:text-neutral-400">
							Drop straight down to native <code>&lt;Three.*&gt;</code>,
							<code>&lt;Babylon.*&gt;</code>, or <code>&lt;Pixi.*&gt;</code> constructors with
							constructor <code>args</code>, forwarded native props, <code>bind:ref</code>, and
							<code>oncreate</code>.
						</p>
						<CodeBlock code={escapeHatchCode} language="svelte" filename="EscapeHatch.svelte" />
					</Card>

					<Card id="rapier" variant="outline" padding="md" class="scroll-mt-20">
						<h2 class="mb-2 text-lg font-bold">Official svelte-brush/rapier WASM Backend</h2>
						<p class="mb-3 text-xs text-neutral-600 dark:text-neutral-400">
							Install optional <code>@dimforge/rapier3d-compat</code> and attach
							<code>createRapierBackend()</code> via <code>usePhysics().setBackend(...)</code> without
							bloating core bundle size.
						</p>
						<CodeBlock code={rapierCode} language="typescript" filename="PhysicsSetup.ts" />
					</Card>
				</div>

				<div id="hooks" class="mt-10 scroll-mt-20">
					<h2 class="mb-4 text-xl font-bold">Runes &amp; Hooks</h2>
					<div class="grid gap-4 md:grid-cols-3">
						{#each hooks as h (h.name)}
							<Card variant="subtle" padding="sm">
								<div class="font-mono text-xs font-bold text-neutral-900 dark:text-white">
									{h.name}
								</div>
								<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{h.desc}</p>
							</Card>
						{/each}
					</div>
				</div>

				<div id="bundle-sizes" class="mt-10 scroll-mt-20">
					<h2 class="mb-4 text-xl font-bold">Native Engine Bridge Hooks</h2>
					<div class="grid gap-4 md:grid-cols-3">
						<Card variant="outline" padding="sm">
							<div class="font-mono text-xs font-bold text-primary-600 dark:text-primary-400">
								Custom WGSL / GLSL Shaders
							</div>
							<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
								Passes <code>shader</code> descriptors on
								<code>&lt;Mesh shader=&#123;...&#125; /&gt;</code>
								to Babylon <code>ShaderMaterial</code>, Three <code>ShaderMaterial</code>, and Pixi
								dual WGSL/GLSL shaders.
							</p>
						</Card>
						<Card variant="outline" padding="sm">
							<div class="font-mono text-xs font-bold text-primary-600 dark:text-primary-400">
								Shadows &amp; Live GLTF Loading
							</div>
							<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
								Wires <code>castShadow</code> / <code>receiveShadow</code> into Babylon
								<code>ShadowGenerator</code> and Three <code>shadowMap</code>, and streams
								<code>&lt;Asset kind="gltf" /&gt;</code> with <code>AnimationGroup</code> /
								<code>AnimationMixer</code> playback and <code>onload</code> / <code>onerror</code> callbacks.
							</p>
						</Card>
						<Card variant="outline" padding="sm">
							<div class="font-mono text-xs font-bold text-primary-600 dark:text-primary-400">
								Multi-Touch, Raycast &amp; PhysicsBackend
							</div>
							<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
								Supports orbit drag, Shift/right-drag pan, and multi-touch pinch/two-finger pan
								alongside
								<code>adapter.raycast()</code> and pluggable WASM solvers via
								<code>physics.setBackend(PhysicsBackend)</code>.
							</p>
						</Card>
						<Card variant="outline" padding="sm">
							<div class="font-mono text-xs font-bold text-primary-600 dark:text-primary-400">
								Tree-Shaken Runtimes &amp; Bloom Parity
							</div>
							<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
								Pass tree-shaken <code>@babylonjs/core/*</code> subpath exports to
								<code>createBabylonAdapter(&#123; runtime &#125;)</code> and optional
								<code>EffectComposer</code> / <code>RenderPass</code> / <code>UnrealBloomPass</code>
								to <code>createThreeAdapter(&#123; runtime &#125;)</code> for cross-engine
								<code>&lt;PostProcess bloom /&gt;</code> parity.
							</p>
						</Card>
					</div>

					<div class="mt-6">
						<Card variant="subtle" padding="md">
							<div class="flex flex-wrap items-center justify-between gap-4">
								<div>
									<div class="font-mono text-xs font-bold text-primary-600 dark:text-primary-400">
										Official SvelteKit 3 Starter Template
									</div>
									<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
										Scaffold a standalone Svelte 5 + SvelteKit 3 + Tailwind v4 USSG app via
										<code>npx degit FuntionalFrost/svelte-brush/templates/sveltekit-starter</code>
										or inspect live WebGPU/WebGL2 native runtime parity on the Demos route.
									</p>
								</div>
								<div class="flex flex-wrap gap-2">
									<Button href="/examples" size="sm" variant="soft">Examples &amp; Recipes</Button>
									<Button href="/demos" size="sm" variant="outline">Open Live Native Demos</Button>
								</div>
							</div>
						</Card>
					</div>
				</div>
			</div>
		</div>
	</Container>
</section>
