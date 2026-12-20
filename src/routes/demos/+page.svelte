<script lang="ts">
	import { onMount } from 'svelte';
	import { Badge, Button, Callout, Card, CodeBlock, Container } from 'yaxa-svelte';
	import {
		Asset,
		Camera,
		Compute,
		createBabylonAdapter,
		createPixiAdapter,
		createThreeAdapter,
		FRESNEL_SHIELD_SHADER,
		Group,
		HOLOGRAM_SHADER,
		Inspector,
		InstancedMesh,
		Joint,
		Layer,
		Light,
		Mesh,
		PostProcess,
		RigidBody,
		Sprite,
		Stage,
		Text,
		type PixiRuntimeNamespace,
		type RenderAdapter,
		type StageController,
		type USSGPointerEvent
	} from '#lib';
	import { createRapierBackend } from '#lib/rapier/index.js';
	import { loadBabylonRuntime, loadThreeRuntime } from '../_components/engine-loaders.js';

	type EngineChoice = 'three' | 'pixi' | 'babylon';

	let activeEngine = $state<EngineChoice>('three');
	let liveAdapter = $state<RenderAdapter | null>(null);
	let hudOverlayAdapter = $state<RenderAdapter | null>(null);
	let hybridHudEnabled = $state(true);
	let loadingStatus = $state<'loading' | 'ready' | 'error'>('loading');
	let loadingDetail = $state('Dynamically importing native WebGPU/WebGL2 runtime...');
	let stageRef = $state<StageController | null>(null);
	let lastHitText = $state('Click any mesh or HUD card inside the native canvas');
	let dragOrbitPos = $state<[number, number, number]>([1.85, 1.25, 0.3]);
	let bloomEnabled = $state(true);
	let activeClip = $state<'IdleSpin' | 'PulseHover'>('IdleSpin');
	let rapierActive = $state(false);
	let rapierLoading = $state(false);

	async function toggleRapierSolver() {
		if (!stageRef || rapierLoading) return;
		if (rapierActive) {
			stageRef.physics.setBackend(null);
			rapierActive = false;
			return;
		}
		rapierLoading = true;
		try {
			type RapierRuntime = NonNullable<Parameters<typeof createRapierBackend>[0]>['runtime'] & {
				init?: () => Promise<void>;
			};
			const rapierMod = (await import('@dimforge/rapier3d-compat')) as unknown as {
				default?: RapierRuntime;
			} & RapierRuntime;
			const rapierRuntime = rapierMod.default ?? rapierMod;
			await rapierRuntime.init?.();
			const backend = createRapierBackend({ runtime: rapierRuntime });
			stageRef.physics.setBackend(backend);
			rapierActive = true;
		} catch (err) {
			lastHitText = `Rapier WASM init fallback: ${err instanceof Error ? err.message : String(err)}`;
		} finally {
			rapierLoading = false;
		}
	}

	const engineTabs: { value: EngineChoice; label: string; badge: string }[] = [
		{ value: 'three', label: 'Three.js (Live Native)', badge: 'r187' },
		{ value: 'pixi', label: 'PixiJS v8 (Live Native)', badge: 'v8.23' },
		{ value: 'babylon', label: 'Babylon.js 9 (Live Native)', badge: 'v9.38' }
	];

	const closeScript = '</' + 'script>';

	const engineSnippets: Record<EngineChoice, string> = {
		three: `${'<'}script lang="ts">
  import * as THREE from 'three';
  import { Stage, Camera, Light, Group, Mesh, Compute, Text, createThreeAdapter, HOLOGRAM_SHADER } from 'svelte-brush';

  const threeAdapter = createThreeAdapter({ runtime: THREE });
${closeScript}

<Stage adapter={threeAdapter} backend="auto">
  <Camera type="orbit" fov={48} position={[0, 2.2, 6.2]} />
  <Light type="hemispheric" intensity={1.1} />
  <Light type="directional" position={[4, 6, 4]} intensity={1.4} />
  <Compute mode="galaxy" particles={360} color="#22d3ee" />
  <Text text="Three.js Native Stage" subtext="CanvasTexture Billboard + Raycaster" position={[0, 2.1, 0]} />
  <Group autoRotate>
    <Mesh geometry="icosahedron" color="#22d3ee" shader={HOLOGRAM_SHADER} />
    <Mesh geometry="torus" scale={1.55} wireframe color="#818cf8" />
  </Group>
</Stage>`,
		pixi: `${'<'}script lang="ts">
  import * as PIXI from 'pixi.js';
  import { Stage, Sprite, Text, Compute, Inspector, createPixiAdapter } from 'svelte-brush';

  const pixiAdapter = createPixiAdapter({ runtime: PIXI });
${closeScript}

<Stage adapter={pixiAdapter} backend="auto">
  <Compute mode="boids" particles={160} color="#22d3ee" />
  <Text text="PixiJS v8 Live Stage" position={[32, 24, 0]} color="#f8fafc" />
  <Sprite position={[32, 74, 0]} size={[220, 72]} color="#22d3ee" text="GPU Vector HUD" subtext="Bounds Raycast Active" />
  <Inspector />
</Stage>`,
		babylon: `${'<'}script lang="ts">
  import * as BABYLON from '@babylonjs/core';
  import { Stage, Camera, Light, Group, Mesh, Text, RigidBody, createBabylonAdapter } from 'svelte-brush';

  const babylonAdapter = createBabylonAdapter({ runtime: BABYLON });
${closeScript}

<Stage adapter={babylonAdapter} backend="auto" physics={{ enabled: true, restitution: 0.85 }}>
  <Camera type="orbit" fov={48} position={[0, 2.4, 6.4]} />
  <Light type="hemispheric" intensity={1.2} />
  <Text text="Babylon.js 9 Live Stage" subtext="DynamicTexture + ArcRotateCamera" position={[0, 2.2, 0]} />
  <Group autoRotate>
    <Mesh geometry="icosahedron" metalness={0.6} roughness={0.25} color="#22d3ee" />
  </Group>
  <RigidBody bodyType="dynamic" collider="sphere" geometry="sphere" position={[-1.4, 1.4, 0]} />
</Stage>`
	};

	const starterScaffoldCmd = `# Clone the official starter template into a new app directory
npx degit FuntionalFrost/svelte-brush/templates/sveltekit-starter my-ussg-app
cd my-ussg-app
pnpm install
pnpm dev`;

	async function loadEngineAdapter(choice: EngineChoice) {
		activeEngine = choice;
		loadingStatus = 'loading';
		liveAdapter = null;
		stageRef = null;
		lastHitText = 'Click any mesh or HUD card inside the native canvas';

		try {
			if (choice === 'three') {
				loadingDetail = 'Loading three (r187) + GLTFLoader + UnrealBloomPass + pixi.js HUD...';
				const [runtime, pixiMod] = await Promise.all([loadThreeRuntime(), import('pixi.js')]);
				hudOverlayAdapter ??= createPixiAdapter({
					runtime: pixiMod as unknown as PixiRuntimeNamespace,
					clearBeforeRender: false
				});
				liveAdapter = createThreeAdapter({ runtime });
				loadingStatus = 'ready';
				loadingDetail =
					'Mounted THREE.WebGLRenderer + UnrealBloomPass + GLTFLoader + Pass-2 PIXI.Application HUD';
			} else if (choice === 'pixi') {
				loadingDetail = 'Loading pixi.js (v8.23) runtime bundle...';
				const pixiMod = await import('pixi.js');
				const runtime = pixiMod as unknown as PixiRuntimeNamespace;
				hudOverlayAdapter ??= createPixiAdapter({ runtime, clearBeforeRender: false });
				liveAdapter = createPixiAdapter({ runtime });
				loadingStatus = 'ready';
				loadingDetail =
					'Mounted real PIXI.Application (WebGPU/WebGL2) + Graphics + Text + Bounds Raycast';
			} else {
				loadingDetail =
					'Loading tree-shaken @babylonjs/core (v9.38) + DefaultRenderingPipeline + pixi.js HUD...';
				const [runtime, pixiMod] = await Promise.all([loadBabylonRuntime(), import('pixi.js')]);
				hudOverlayAdapter ??= createPixiAdapter({
					runtime: pixiMod as unknown as PixiRuntimeNamespace,
					clearBeforeRender: false
				});
				liveAdapter = createBabylonAdapter({ runtime });
				loadingStatus = 'ready';
				loadingDetail =
					'Mounted BABYLON.WebGPUEngine / Engine + Instanced Compute + Bloom + Pass-2 Pixi HUD';
			}
		} catch (err) {
			loadingStatus = 'error';
			loadingDetail =
				err instanceof Error ? err.message : 'Failed to initialize native engine runtime';
		}
	}

	let inspectorOpen = $state(true);

	onMount(() => {
		if (window.innerWidth < 640) {
			inspectorOpen = false;
		}
		void loadEngineAdapter(activeEngine);
	});

	function handleNodeClick(evt: USSGPointerEvent) {
		lastHitText = `[${evt.layer.toUpperCase()}] ${evt.nodeName} (${evt.engine}) · dist=${evt.distance}m`;
	}

	function handleNodeDrag(evt: USSGPointerEvent) {
		dragOrbitPos = [evt.point[0], evt.point[1], evt.point[2]];
		lastHitText = `[DRAG] ${evt.nodeName} (${evt.engine}) → [${evt.point[0].toFixed(2)}, ${evt.point[1].toFixed(2)}, ${evt.point[2].toFixed(2)}]`;
	}
</script>

<section class="border-b border-neutral-200/70 studio-grid-bg py-12 dark:border-neutral-800/80">
	<Container size="2xl">
		<div class="mb-8 flex flex-wrap items-end justify-between gap-4">
			<div class="max-w-3xl space-y-3">
				<div class="flex flex-wrap items-center gap-2">
					<Badge variant="soft" color="primary">Live Native Runtime Demos</Badge>
					<Badge variant="outline" color="neutral">Zero-Mock Browser Execution</Badge>
				</div>
				<h1 class="text-3xl font-extrabold tracking-tight sm:text-4xl">
					Real Three.js, PixiJS &amp; Babylon.js Runtimes
				</h1>
				<p class="text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
					Unlike the zero-dependency software fallback studio on the home page, each stage below
					dynamically imports the real published NPM engine package (<code>three</code>,
					<code>pixi.js</code>, or <code>@babylonjs/core</code>) and executes native materials,
					shaders, lights, cameras, text textures, and raycasting directly on GPU buffers.
				</p>
			</div>

			<div class="flex flex-wrap gap-2">
				<Button variant="outline" color="neutral" href="/docs">API Reference</Button>
				<Button variant="soft" color="primary" href="/">Software Studio</Button>
			</div>
		</div>

		<Card variant="outline" padding="sm" class="mb-4">
			<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
				<div class="flex flex-wrap gap-1.5" role="tablist" aria-label="Native Render Engine">
					{#each engineTabs as tab (tab.value)}
						<button
							type="button"
							role="tab"
							aria-selected={activeEngine === tab.value}
							onclick={() => void loadEngineAdapter(tab.value)}
							class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors {activeEngine ===
							tab.value
								? 'border-primary-500 bg-primary-600 text-white'
								: 'border-neutral-200 bg-white/80 text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-200 dark:hover:bg-neutral-800'}"
						>
							{tab.label}
							<span
								class="rounded px-1.5 py-0.5 text-[10px] {activeEngine === tab.value
									? 'bg-white/20 text-white'
									: 'bg-neutral-200/70 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'}"
							>
								{tab.badge}
							</span>
						</button>
					{/each}
				</div>
				<div class="flex flex-wrap items-center gap-2 text-xs">
					<Badge
						size="xs"
						variant="soft"
						color={loadingStatus === 'ready'
							? 'success'
							: loadingStatus === 'error'
								? 'warning'
								: 'info'}
					>
						{loadingStatus === 'ready' ? 'LIVE NATIVE ENGINE' : loadingStatus.toUpperCase()}
					</Badge>
					<span class="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
						{loadingDetail}
					</span>
				</div>
			</div>
		</Card>

		{#if liveAdapter}
			{#key activeEngine}
				<Stage
					adapter={liveAdapter}
					backend={activeEngine === 'babylon' ? 'auto' : 'webgl2'}
					background="#060a14"
					height={520}
					physics={{ enabled: activeEngine !== 'pixi', restitution: 0.86, fluidEnabled: false }}
					onready={(stage) => (stageRef = stage)}
					onnodeclick={handleNodeClick}
				>
					<Camera type="orbit" fov={48} position={[0, 2.1, 6.2]} />
					<Light type="hemispheric" intensity={1.15} color="#e0f2fe" />
					<Light
						type="directional"
						position={[4, 6, 4]}
						intensity={1.35}
						color="#ffffff"
						castShadow
						shadowMapSize={1024}
					/>

					{#if activeEngine === 'pixi'}
						<Compute mode="boids" particles={160} color="#22d3ee" />
						<Text
							text="PixiJS v8 Native Runtime"
							position={[28, 72, 0]}
							color="#22d3ee"
							fontSize={20}
						/>
						<Sprite
							name="Native HUD: Reactor Telemetry"
							position={[28, 114, 0]}
							size={[240, 72]}
							color="#22d3ee"
							text="GPU Vector HUD Card"
							subtext="Click tests getBounds() hit"
						/>
						<Sprite
							name="Native HUD: Orbit Node"
							position={[28, 200, 0]}
							size={[240, 72]}
							color="#818cf8"
							text="Shared WebGPU Ready"
							subtext="PIXI.Graphics + PIXI.Text"
						/>
					{:else}
						<PostProcess bloom={bloomEnabled} bloomIntensity={0.62} bloomThreshold={0.55} />
						<Compute mode="galaxy" particles={380} color="#22d3ee" />
						{#if activeEngine === 'three'}
							{#key activeClip}
								<Asset
									key="core-reactor"
									name="Reactor GLB ({activeClip})"
									url="/assets/models/core-reactor.glb"
									kind="gltf"
									position={[-2.05, 0.2, 0]}
									scale={0.75}
									autoplay={true}
									animation={activeClip}
								/>
							{/key}
						{/if}
						<Text
							text={activeEngine === 'three'
								? 'Three.js Live Runtime'
								: 'Babylon.js 9 Live Runtime'}
							subtext="Native ShaderMaterial + PBR + Physics"
							position={[0, 2.05, 0]}
							color="#22d3ee"
						/>
						<Group name="Prism Reactor Group" autoRotate={true} rotationSpeed={0.55}>
							<Mesh
								name="Native Shader Core"
								geometry="icosahedron"
								position={[0, 0.25, 0]}
								scale={1.05}
								color="#22d3ee"
								shader={HOLOGRAM_SHADER}
								autoRotate={true}
								rotationSpeed={0.9}
							/>
							<Mesh
								name="Native Shield Ring"
								geometry="torus"
								position={[0, 0.25, 0]}
								scale={1.45}
								rotation={[0.9, 0.3, 0]}
								color="#818cf8"
								shader={FRESNEL_SHIELD_SHADER}
							/>
						</Group>
						<RigidBody
							name="Native Physics Sphere"
							bodyType="dynamic"
							collider="sphere"
							geometry="sphere"
							position={[-1.55, 1.35, 0.25]}
							velocity={[0.9, 0.4, 0]}
							scale={0.62}
							metalness={0.65}
							roughness={0.22}
							color="#38bdf8"
						/>
						<RigidBody
							name="Native PBR Crate"
							bodyType="dynamic"
							collider="box"
							geometry="box"
							position={[1.55, 1.05, -0.25]}
							velocity={[-0.7, 0.2, 0.15]}
							scale={0.68}
							metalness={0.75}
							roughness={0.2}
							color="#818cf8"
						/>
						<Joint
							bodyA="Native Physics Sphere"
							bodyB="Native PBR Crate"
							type="distance"
							restLength={2.3}
							stiffness={12}
						/>
						<Mesh
							name="Draggable Beacon"
							geometry="sphere"
							position={dragOrbitPos}
							scale={0.34}
							color="#facc15"
							emissive="#ca8a04"
							metalness={0.5}
							roughness={0.2}
							autoRotate={false}
							ondrag={handleNodeDrag}
						/>
						<InstancedMesh
							name="Instanced Ring"
							geometry="box"
							count={18}
							position={[0, -0.95, 0]}
							color="#38bdf8"
							metalness={0.55}
							roughness={0.28}
						/>
						<Mesh
							name="Shadow Receiver Pedestal"
							geometry="cylinder"
							position={[0, -1.55, 0]}
							scale={[4.2, 0.08, 4.2]}
							color="#0f172a"
							metalness={0.2}
							roughness={0.85}
							autoRotate={false}
							castShadow={false}
							receiveShadow={true}
						/>

						{#if hybridHudEnabled && hudOverlayAdapter}
							<Layer adapter={hudOverlayAdapter} mode="2d-hud" blockPointerEvents={true}>
								<Sprite
									name="Native Hybrid Pixi HUD"
									position={[24, 64, 0]}
									size={[248, 70]}
									color="#22d3ee"
									text="Hybrid PixiJS v8 HUD"
									subtext="Pass 2 Overlay · Click Blocks 3D"
								/>
							</Layer>
						{/if}
					{/if}

					<Inspector bind:open={inspectorOpen} />
				</Stage>
			{/key}
		{:else}
			<Card variant="outline" padding="lg" class="flex h-80 items-center justify-center">
				<div class="space-y-2 text-center">
					<div class="font-mono text-sm font-semibold text-primary-500">
						{loadingDetail}
					</div>
					<p class="text-xs text-neutral-500">
						Code-split runtime chunks initialize automatically in the browser.
					</p>
				</div>
			</Card>
		{/if}

		<div class="mt-4 flex flex-wrap items-center justify-between gap-3">
			<Callout type="info" title="Last Native Raycast Hit" class="my-0 flex-1">
				<span class="font-mono text-xs">{lastHitText}</span>
			</Callout>
			{#if stageRef && activeEngine !== 'pixi'}
				<div class="flex flex-wrap gap-2">
					<Button
						size="sm"
						variant={bloomEnabled ? 'soft' : 'outline'}
						color="primary"
						onclick={() => (bloomEnabled = !bloomEnabled)}
					>
						Bloom: {bloomEnabled ? 'ON' : 'OFF'}
					</Button>
					{#if activeEngine === 'three'}
						<Button
							size="sm"
							variant="outline"
							color="neutral"
							onclick={() => (activeClip = activeClip === 'IdleSpin' ? 'PulseHover' : 'IdleSpin')}
						>
							GLB Clip: {activeClip}
						</Button>
					{/if}
					<Button
						size="sm"
						variant={rapierActive ? 'solid' : 'outline'}
						color={rapierActive ? 'warning' : 'neutral'}
						disabled={rapierLoading}
						onclick={() => void toggleRapierSolver()}
					>
						{rapierLoading
							? 'Loading Rapier...'
							: rapierActive
								? 'Solver: Rapier WASM'
								: 'Solver: Built-in'}
					</Button>
					<Button
						size="sm"
						variant={hybridHudEnabled ? 'soft' : 'outline'}
						color="success"
						onclick={() => (hybridHudEnabled = !hybridHudEnabled)}
					>
						Hybrid Pixi HUD: {hybridHudEnabled ? 'ON' : 'OFF'}
					</Button>
					<Button
						size="sm"
						variant="soft"
						color="primary"
						onclick={() => stageRef?.physics.applyImpulseAll(stageRef.nodes.values(), 5.2)}
					>
						Impulse Native RigidBodies
					</Button>
				</div>
			{/if}
		</div>

		<div class="mt-10 grid gap-6 lg:grid-cols-2">
			<Card variant="outline" padding="md" class="min-w-0">
				<h2 class="mb-3 text-lg font-bold">Engine Adapter Wiring ({activeEngine})</h2>
				<CodeBlock
					code={engineSnippets[activeEngine]}
					language="svelte"
					filename="NativeDemo.svelte"
				/>
			</Card>

			<Card variant="outline" padding="md" id="starter-template" class="min-w-0">
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<h2 class="text-lg font-bold">Official SvelteKit Starter Template</h2>
					<Badge size="xs" variant="soft" color="success">templates/sveltekit-starter</Badge>
				</div>
				<p class="mb-3 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
					Scaffold a pre-configured Svelte 5 + SvelteKit 3 + Tailwind v4 project wired to
					<code>svelte-brush</code>, streaming asset preloading in <code>+page.ts</code>,
					<code>&lt;RigidBody&gt;</code> physics, <code>&lt;Joint&gt;</code> constraints, and the
					universal <code>&lt;Inspector /&gt;</code>.
				</p>
				<CodeBlock code={starterScaffoldCmd} language="bash" filename="Terminal" />
			</Card>
		</div>
	</Container>
</section>
