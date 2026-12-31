<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Badge,
		Button,
		Callout,
		Card,
		CodeBlock,
		CodeGroup,
		Container,
		Icon,
		Progress,
		Select,
		Slider,
		Steps,
		Switch,
		Tabs,
		toast,
		type CodeGroupItem,
		type SelectOption,
		type StepGuideItem,
		type TabItem
	} from 'yaxa-svelte';
	import {
		Asset,
		Babylon,
		babylonAdapter,
		BOIDS_COMPUTE_WGSL,
		Camera,
		Compute,
		createAssetStore,
		createBabylonAdapter,
		createPixiAdapter,
		createThreeAdapter,
		detectWebGPUCapability,
		FRESNEL_SHIELD_SHADER,
		Group,
		HOLOGRAM_SHADER,
		Inspector,
		Joint,
		Layer,
		Light,
		Mesh,
		migrateThrelteCode,
		pixiAdapter,
		PLASMA_WAVE_SHADER,
		resolveShaderForBackend,
		RigidBody,
		Sprite,
		Stage,
		Text,
		threeAdapter,
		type BackendPreference,
		type BabylonRuntimeNamespace,
		type CollisionEvent,
		type ComputeMode,
		type EngineId,
		type GeometryKind,
		type PixiRuntimeNamespace,
		type RenderAdapter,
		type StageController,
		type ThreeRuntimeNamespace,
		type USSGPointerEvent,
		type Vec3
	} from '#lib';
	import { loadBabylonRuntime, loadThreeRuntime } from './_components/engine-loaders.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// --- Live Studio State ---
	let activeEngine = $state<EngineId>('babylon');
	let backendPref = $state<BackendPreference>('auto');
	let forceFallback = $state(false);
	let liveGpuMode = $state(false);
	let liveGpuLoading = $state(false);
	let liveRuntimeAdapters = $state<Partial<Record<EngineId, RenderAdapter>>>({});
	let showHudLayer = $state(true);
	let inspectorOpen = $state(true);

	onMount(() => {
		if (window.innerWidth < 640) {
			inspectorOpen = false;
		}
	});
	let computeMode = $state<ComputeMode>('galaxy');
	let activeShaderKey = $state<'hologram' | 'plasma' | 'fresnel'>('hologram');
	let spinBoost = $state(false);
	let physicsEnabled = $state(true);
	let fluidEnabled = $state(true);
	let tetherEnabled = $state(true);
	let restitution = $state(0.82);
	let buoyancyScale = $state(1.25);
	let fluidLevel = $state(-0.35);
	let stageRef = $state<StageController | null>(null);
	let collisionLog = $state<CollisionEvent[]>([]);

	interface SatelliteNode {
		id: string;
		name: string;
		geometry: GeometryKind;
		position: Vec3;
		velocity: Vec3;
		color: string;
	}

	let satellites = $state<SatelliteNode[]>([
		{
			id: 'sat-1',
			name: 'Drop RigidBody #1',
			geometry: 'box',
			position: [1.85, 1.45, -0.35],
			velocity: [-0.8, 0.3, 0.25],
			color: '#38bdf8'
		}
	]);

	let pointerEvents = $state<USSGPointerEvent[]>([]);
	const capabilityPromise = $derived(
		typeof window !== 'undefined' ? detectWebGPUCapability() : Promise.resolve(null)
	);

	const adapterMap: Record<EngineId, RenderAdapter> = {
		babylon: babylonAdapter,
		pixi: pixiAdapter,
		three: threeAdapter
	};

	let currentAdapter = $derived(
		liveGpuMode
			? (liveRuntimeAdapters[activeEngine] ?? adapterMap[activeEngine])
			: adapterMap[activeEngine]
	);

	async function toggleHeroLiveGpu() {
		if (liveGpuMode) {
			liveGpuMode = false;
			return;
		}
		liveGpuLoading = true;
		try {
			if (!liveRuntimeAdapters[activeEngine]) {
				if (activeEngine === 'three') {
					const runtime = await loadThreeRuntime();
					liveRuntimeAdapters = {
						...liveRuntimeAdapters,
						three: createThreeAdapter({ runtime })
					};
				} else if (activeEngine === 'pixi') {
					const mod = await import('pixi.js');
					liveRuntimeAdapters = {
						...liveRuntimeAdapters,
						pixi: createPixiAdapter({ runtime: mod as unknown as PixiRuntimeNamespace })
					};
				} else {
					const runtime = await loadBabylonRuntime();
					liveRuntimeAdapters = {
						...liveRuntimeAdapters,
						babylon: createBabylonAdapter({ runtime })
					};
				}
			}
			liveGpuMode = true;
		} finally {
			liveGpuLoading = false;
		}
	}

	$effect(() => {
		if (!liveGpuMode) return;
		const engine = activeEngine;
		if (liveRuntimeAdapters[engine]) return;
		void (async () => {
			liveGpuLoading = true;
			try {
				if (engine === 'three') {
					const mod = await import('three');
					liveRuntimeAdapters = {
						...liveRuntimeAdapters,
						three: createThreeAdapter({ runtime: mod as unknown as ThreeRuntimeNamespace })
					};
				} else if (engine === 'pixi') {
					const mod = await import('pixi.js');
					liveRuntimeAdapters = {
						...liveRuntimeAdapters,
						pixi: createPixiAdapter({ runtime: mod as unknown as PixiRuntimeNamespace })
					};
				} else {
					const mod = await import('@babylonjs/core');
					liveRuntimeAdapters = {
						...liveRuntimeAdapters,
						babylon: createBabylonAdapter({ runtime: mod as unknown as BabylonRuntimeNamespace })
					};
				}
			} finally {
				liveGpuLoading = false;
			}
		})();
	});

	let engineAccent = $derived(
		activeEngine === 'babylon' ? '#fb923c' : activeEngine === 'pixi' ? '#f472b6' : '#38bdf8'
	);

	let activeShader = $derived(
		activeShaderKey === 'hologram'
			? HOLOGRAM_SHADER
			: activeShaderKey === 'plasma'
				? PLASMA_WAVE_SHADER
				: FRESNEL_SHIELD_SHADER
	);

	const engineTabs: TabItem[] = [
		{ value: 'babylon', label: 'Babylon.js 9.0', badge: 'WebGPU' },
		{ value: 'pixi', label: 'PixiJS v8.23+', badge: '2D + 3D' },
		{ value: 'three', label: 'Three.js r175+', badge: 'TSL' }
	];

	const computeOptions: SelectOption[] = [
		{ value: 'galaxy', label: 'Spiral Galaxy (Compute)' },
		{ value: 'boids', label: 'Boids Swarm (Compute)' },
		{ value: 'vortex', label: 'Plasma Vortex (Compute)' },
		{ value: 'wave', label: 'Harmonic Wave Grid' }
	];

	const shaderTabs: TabItem[] = [
		{ value: 'hologram', label: 'HologramScanline' },
		{ value: 'plasma', label: 'PlasmaIridescence' },
		{ value: 'fresnel', label: 'EnergyShieldFresnel' }
	];

	let resolvedShaderOutput = $derived.by(() => {
		const resolvedBackend = forceFallback || backendPref === 'webgl2' ? 'webgl2' : 'webgpu';
		return resolveShaderForBackend(activeShader, activeEngine, resolvedBackend);
	});

	const geometryCycle: GeometryKind[] = ['box', 'sphere', 'torus', 'icosahedron', 'cylinder'];
	const colorCycle = ['#10b981', '#a855f7', '#facc15', '#f43f5e', '#38bdf8'];

	function spawnSatellite() {
		const idx = satellites.length + 1;
		const angle = idx * 1.35;
		satellites = [
			...satellites,
			{
				id: `sat-${Date.now()}-${idx}`,
				name: `RigidBody #${idx}`,
				geometry: geometryCycle[idx % geometryCycle.length],
				position: [
					Number((Math.cos(angle) * 1.35).toFixed(2)),
					2.05,
					Number((Math.sin(angle) * 1.1).toFixed(2))
				],
				velocity: [
					Number((Math.cos(angle) * 0.9).toFixed(2)),
					0.4,
					Number((Math.sin(angle) * 0.9).toFixed(2))
				],
				color: colorCycle[idx % colorCycle.length]
			}
		];
		toast.info('Dropped RigidBody', `Mounted RigidBody #${idx} into PhysicsWorld`);
	}

	function unmountLastSatellite() {
		if (satellites.length === 0) return;
		const removed = satellites[satellites.length - 1];
		satellites = satellites.slice(0, -1);
		toast.success('Zero-Leak Teardown', `Disposed ${removed.name} geometries & materials`);
	}

	function handleRigidBodyCollide(evt: CollisionEvent) {
		if (collisionLog.some((item) => item.id === evt.id)) return;
		collisionLog = [evt, ...collisionLog].slice(0, 6);
	}

	function impulseAllRigidBodies() {
		if (!stageRef) return;
		stageRef.physics.applyImpulseAll(stageRef.nodes.values());
		toast.info('RigidBody Impulse', 'Applied elastic upward & radial impulse to dynamic bodies');
	}

	function handleStageNodeClick(evt: USSGPointerEvent) {
		pointerEvents = [evt, ...pointerEvents].slice(0, 5);
		if (evt.layer === '2d') {
			spinBoost = !spinBoost;
			toast.success(
				evt.blocked3D ? '2D HUD Blocked 3D Raycast!' : '2D HUD Sprite Triggered',
				`Clicked ${evt.nodeName} (${evt.engine})`
			);
		} else {
			toast.info(`3D Hit: ${evt.nodeName}`, `Engine: ${evt.engine} · Dist: ${evt.distance}m`);
		}
	}

	function copyInstallCommand() {
		if (typeof navigator !== 'undefined' && navigator.clipboard) {
			void navigator.clipboard.writeText('pnpm add svelte-brush');
			toast.success('Copied install command', 'pnpm add svelte-brush');
		}
	}

	const closeScriptTag = '</' + 'script>';

	// --- Architecture Code Examples ---
	const architectureCodeItems: CodeGroupItem[] = [
		{
			label: 'Layer 2: Semantic',
			value: 'semantic',
			language: 'svelte',
			filename: 'Scene.svelte',
			code: `<script lang="ts">
  import { Stage, Group, Camera, Light, Mesh, Compute, babylonAdapter } from 'svelte-brush';
${closeScriptTag}

<!-- Swap babylonAdapter / pixiAdapter / threeAdapter with zero scene rewrites -->
<Stage adapter={babylonAdapter} backend="auto">
  {#snippet fallback({ reason })}
    <p>Running in WebGL2 fallback: {reason}</p>
  {/snippet}

  <Camera type="orbit" fov={48} position={[0, 2.2, 6.4]} />
  <Light type="hemispheric" intensity={1.1} />
  <Compute mode="galaxy" particles={1024} />

  <Group autoRotate>
    <Mesh geometry="icosahedron" color="#ff6b35" shader={HOLOGRAM_SHADER} />
  </Group>
</Stage>`
		},
		{
			label: 'Layer 1: Dynamic Proxy',
			value: 'proxy',
			language: 'svelte',
			filename: 'BabylonNative.svelte',
			code: `<script lang="ts">
  import { Stage, Babylon, Pixi, Three, babylonAdapter } from 'svelte-brush';
${closeScriptTag}

<!-- Babylon constructors normally require (name, opts, scene).
     USSG pulls the active Babylon Scene from Svelte Context automatically! -->
<Stage adapter={babylonAdapter} backend="webgpu">
  <Babylon.ArcRotateCamera position={[0, 2, 6]} />
  <Babylon.HemisphericLight intensity={1.1} />
  <Babylon.Sphere position={[-1.8, 0.5, 0]} color="#fb923c" />
  <Babylon.Torus position={[1.8, 0.2, 0]} wireframe />
</Stage>`
		},
		{
			label: 'Hybrid 2D + 3D',
			value: 'hybrid',
			language: 'svelte',
			filename: 'HybridGameHud.svelte',
			code: `<script lang="ts">
  import { Stage, Layer, Mesh, Sprite, babylonAdapter, pixiAdapter } from 'svelte-brush';
${closeScriptTag}

<!-- Pass 1: Babylon 9.0 3D World · Pass 2: Pixi v8 2D HUD sharing one GPUDevice -->
<Stage adapter={babylonAdapter} sharedDevice={true} backend="auto">
  <Mesh geometry="icosahedron" onclick={() => console.log('3D Hit')} />

  <Layer adapter={pixiAdapter} mode="2d-hud" blockPointerEvents={true}>
    <Sprite
      position={[20, 20, 0]}
      text="Shield Overload"
      onclick={(e) => {
        // Clicking this Pixi 2D sprite automatically blocks 3D raycasts behind it!
        console.log('blocked3D:', e.blocked3D);
      }}
    />
  </Layer>
</Stage>`
		}
	];

	// --- Interactive Threlte Codemod State ---
	const threltePresets: Record<string, string> = {
		basic: `<script lang="ts">
  import { Canvas, T, useTask } from '@threlte/core';
  import { interactivity } from '@threlte/extras';
  import { onDestroy } from 'svelte';

  interactivity();
  let rotation = 0;

  useTask((delta) => {
    rotation += delta;
  });

  onDestroy(() => {
    boxGeometry.dispose();
  });
${closeScriptTag}

<Canvas>
  <T.PerspectiveCamera makeDefault position={[0, 2, 6]} />
  <T.DirectionalLight position={[4, 6, 4]} intensity={1.2} />
  <T.Group rotation={[0, rotation, 0]}>
    <T.Mesh on:click={() => console.log('clicked')} on:pointerenter={() => {}}>
      <T.BoxGeometry args={[1, 1, 1]} />
      <T.MeshStandardMaterial color="#ff3e00" />
    </T.Mesh>
  </T.Group>
</Canvas>`,
		scene: `<script lang="ts">
  import { Canvas, T, useThrelte } from '@threlte/core';
  const { scene } = useThrelte();
${closeScriptTag}

<Canvas>
  <T.OrthographicCamera position={[0, 5, 5]} />
  <T.AmbientLight intensity={0.6} />
  <T.Mesh position={[0, 1, 0]}>
    <T.TorusGeometry />
    <T.MeshStandardMaterial color="#38bdf8" />
  </T.Mesh>
</Canvas>`
	};

	let threlteInput = $state(threltePresets.basic);
	let codemodResult = $derived(migrateThrelteCode(threlteInput));

	// --- SvelteKit Asset Store Simulator ---
	const assetStore = $derived(createAssetStore(data.preloadedBundle));

	// --- 4-Phase Roadmap ---
	const roadmapSteps: StepGuideItem[] = [
		{
			title: 'Phase 1 — svelte-brush/core, Physics & Escape Hatches',
			badge: 'v0.5.0 Shipped',
			description:
				'RenderAdapter contract, async StageController, FrameScheduler (useTick, useSpring, useCamera), PhysicsWorld + svelte-brush/rapier WASM backend, and Layer 1 bind:ref / args / oncreate escape hatches.',
			code: `<Three.SpotLight args={['#fff', 2]} penumbra={0.4} bind:ref={spot} />`,
			language: 'svelte'
		},
		{
			title: 'Phase 2 — Multi-Engine Adapters & PBR / Instancing',
			badge: 'v0.5.0 Shipped',
			description:
				'Babylon.js 9.0+, PixiJS v8.23+, and Three.js adapters with real GPUDevice extraction, Pass-2 Pixi HUD overlays, PBR texture maps, <InstancedMesh>, <Html>, <Environment>, <Line>, and <PostProcess>.',
			code: `<InstancedMesh count={48} computeSource="galaxy-field" />`,
			language: 'svelte'
		},
		{
			title: 'Phase 3 — Interactive Recipes, Live GPU Studio & Codemod',
			badge: 'v0.5.0 Shipped',
			description:
				'Editable Threlte-to-USSG codemod, hero Live GPU runtime switcher, /demos live WebGPU/WebGL2 engines, and /examples recipes for configurators, swarms, and dual-engine parity.',
			code: `const { code, stats } = migrateThrelteCode(threlteSource);`,
			language: 'typescript'
		},
		{
			title: 'Phase 4 — Inspector Gizmos & svelte-brush/kit',
			badge: 'v0.5.0 Shipped',
			description:
				'Viewport 3D axis gizmos, physics play/pause/step, Scene JSON export, plus SvelteKit 3 preloadSceneAssets(), WebGPU detection, and SSR scene serialization.',
			code: `export const load = async () => ({
  preloadedBundle: await preloadSceneAssets(manifest)
});`,
			language: 'typescript'
		}
	];
</script>

<!-- Hero & Live Interactive Studio -->
<section
	id="studio"
	class="relative overflow-hidden border-b border-neutral-200/70 studio-grid-bg py-12 dark:border-neutral-800/80"
>
	<div
		class="pointer-events-none absolute inset-x-0 -top-24 -z-10 h-96 bg-linear-to-b from-primary-500/14 via-indigo-500/8 to-transparent blur-3xl"
	></div>

	<Container size="2xl">
		<div class="mb-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
			<div class="max-w-3xl space-y-4">
				<div class="flex flex-wrap items-center gap-2">
					<Badge variant="soft" color="primary">Svelte 5 Runes + SvelteKit 3</Badge>
					<Badge variant="outline" color="neutral">WebGPU-First + Auto WebGL2 Fallback</Badge>
					<Badge variant="soft" color="success">Zero-Leak HMR</Badge>
				</div>

				<h1
					class="text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-5xl dark:text-white"
				>
					Universal Svelte Scene Graph
					<span
						class="block bg-linear-to-r from-primary-500 via-sky-400 to-indigo-400 bg-clip-text text-transparent dark:from-primary-300 dark:via-sky-300 dark:to-indigo-400"
					>
						One Declarative Tree. Three Engines.
					</span>
				</h1>

				<p class="max-w-2xl text-base text-neutral-600 sm:text-lg dark:text-neutral-300">
					Write declarative 2D + 3D graphics once in Svelte 5 and hot-swap between
					<strong>Babylon.js 9.0+</strong>, <strong>PixiJS v8.23+</strong>, and
					<strong>Three.js</strong>—with shared-device hybrid 2D HUD layers, WGSL compute pipelines,
					deterministic HMR disposal, and SSR-safe SvelteKit asset streaming.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2.5">
				<Button variant="solid" color="primary" onclick={copyInstallCommand}>
					<Icon name="copy" size="xs" class="mr-2" />
					pnpm add svelte-brush
				</Button>
				<Button
					variant="outline"
					color="neutral"
					onclick={() => document.getElementById('codemod')?.scrollIntoView({ behavior: 'smooth' })}
				>
					<Icon name="code" size="xs" class="mr-2" />
					Try Threlte Codemod
				</Button>
			</div>
		</div>

		<!-- Studio Control Bar -->
		<Card variant="outline" padding="sm" class="mb-4">
			<div class="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
				<div class="flex min-w-0 flex-wrap items-center gap-4">
					<div class="max-w-full min-w-0">
						<div class="mb-1 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">
							Active Render Adapter
						</div>
						<Tabs
							items={engineTabs}
							bind:value={activeEngine}
							variant="segmented"
							ui={{ list: 'flex-wrap justify-start' }}
						/>
					</div>

					<div class="min-w-44">
						<div class="mb-1 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">
							Compute Pipeline
						</div>
						<Select
							size="sm"
							aria-label="Compute simulation mode"
							options={computeOptions}
							bind:value={computeMode}
						/>
					</div>
				</div>

				<div class="flex flex-wrap items-center gap-4">
					<div class="flex items-center gap-2">
						<Switch
							size="sm"
							aria-label="Toggle PixiJS v8 2D HUD Layer"
							bind:checked={showHudLayer}
						/>
						<span class="text-xs font-medium text-neutral-700 dark:text-neutral-200">
							Pass-2 Pixi 2D HUD
						</span>
					</div>

					<div class="flex items-center gap-2">
						<Switch size="sm" aria-label="Simulate WebGL2 fallback" bind:checked={forceFallback} />
						<span class="text-xs font-medium text-neutral-700 dark:text-neutral-200">
							Simulate WebGL2 Fallback
						</span>
					</div>

					<div class="flex flex-wrap items-center gap-1.5">
						<Button
							size="xs"
							variant={liveGpuMode ? 'solid' : 'outline'}
							color={liveGpuMode ? 'success' : 'primary'}
							disabled={liveGpuLoading}
							onclick={() => void toggleHeroLiveGpu()}
						>
							{liveGpuLoading
								? 'Loading GPU Runtime...'
								: liveGpuMode
									? 'Live GPU: ON'
									: 'Upgrade to Live GPU'}
						</Button>
						<Button size="xs" variant="soft" color="neutral" href="/examples">Examples</Button>
						<Button size="xs" variant="soft" color="primary" onclick={spawnSatellite}>
							<Icon name="plus" size="xs" class="mr-1" />
							Drop RigidBody
						</Button>
						<Button
							size="xs"
							variant="outline"
							color="neutral"
							disabled={satellites.length === 0}
							onclick={unmountLastSatellite}
						>
							<Icon name="minus" size="xs" class="mr-1" />
							Dispose Last
						</Button>
					</div>
				</div>
			</div>
		</Card>

		<!-- RigidBody Physics, Elasticity & Buoyancy Controls -->
		<Card variant="outline" padding="sm" class="mb-4">
			<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
				<div class="flex flex-wrap items-center gap-4">
					<div class="flex items-center gap-2">
						<Switch bind:checked={physicsEnabled} aria-label="Toggle RigidBody Physics" />
						<span class="text-xs font-medium text-neutral-700 dark:text-neutral-200">
							RigidBody Physics
						</span>
					</div>
					<div class="flex items-center gap-2">
						<Switch bind:checked={fluidEnabled} aria-label="Toggle Buoyancy Wave Tank" />
						<span class="text-xs font-medium text-neutral-700 dark:text-neutral-200">
							Buoyancy Wave Tank
						</span>
					</div>
					<div class="flex items-center gap-2">
						<Switch bind:checked={tetherEnabled} aria-label="Toggle Elastic 3D Tether" />
						<span class="text-xs font-medium text-neutral-700 dark:text-neutral-200">
							Elastic 3D Tether
						</span>
					</div>
				</div>

				<div class="flex flex-wrap items-center gap-4">
					<div class="flex items-center gap-2">
						<span class="text-xs whitespace-nowrap text-neutral-500 dark:text-neutral-400">
							Elasticity
							<span class="font-mono text-neutral-800 dark:text-neutral-200">
								{restitution.toFixed(2)}
							</span>
						</span>
						<div class="w-20">
							<Slider
								min={0.1}
								max={0.98}
								step={0.02}
								aria-label="Restitution Elasticity"
								bind:value={restitution}
							/>
						</div>
					</div>

					<div class="flex items-center gap-2">
						<span class="text-xs whitespace-nowrap text-neutral-500 dark:text-neutral-400">
							Buoyancy
							<span class="font-mono text-neutral-800 dark:text-neutral-200">
								{buoyancyScale.toFixed(2)}
							</span>
						</span>
						<div class="w-20">
							<Slider
								min={0}
								max={2.4}
								step={0.05}
								aria-label="Buoyancy Density Scale"
								bind:value={buoyancyScale}
							/>
						</div>
					</div>

					<div class="flex items-center gap-2">
						<span class="text-xs whitespace-nowrap text-neutral-500 dark:text-neutral-400">
							Fluid Level
							<span class="font-mono text-neutral-800 dark:text-neutral-200">
								{fluidLevel.toFixed(2)}
							</span>
						</span>
						<div class="w-20">
							<Slider
								min={-1.0}
								max={0.3}
								step={0.05}
								aria-label="Fluid Wave Tank Level"
								bind:value={fluidLevel}
							/>
						</div>
					</div>

					<Button size="xs" variant="soft" color="success" onclick={impulseAllRigidBodies}>
						Impulse / Bounce All
					</Button>
				</div>
			</div>
		</Card>

		<!-- Live Multi-Engine Stage -->
		{#key currentAdapter}
			<Stage
				adapter={currentAdapter}
				backend={liveGpuMode && activeEngine !== 'babylon' ? 'webgl2' : backendPref}
				{forceFallback}
				sharedDevice={true}
				background="#060a14"
				height={540}
				physics={{
					enabled: physicsEnabled,
					restitution,
					fluidEnabled,
					fluidLevel,
					fluidDensity: Number((buoyancyScale * 1.4).toFixed(2))
				}}
				onready={(stage) => (stageRef = stage)}
				onnodeclick={handleStageNodeClick}
			>
				{#snippet fallback({ reason })}
					{#if forceFallback || !(liveGpuMode && activeEngine !== 'babylon')}
						<Callout type="warning" title="WebGL2 Fallback Snippet Active" class="my-0 shadow-xl">
							{reason}. <code>&lt;Compute&gt;</code> automatically scaled particle workgroups while keeping
							all scene nodes mounted.
						</Callout>
					{/if}
				{/snippet}

				<Camera type="orbit" fov={48} position={[0, 2.2, 6.4]} />
				<Light type="hemispheric" intensity={1.15} position={[3, 5, 4]} />
				<Text
					name="3D Stage Label"
					text="USSG WebGPU Stage"
					subtext="Shared Device · Physics + Compute"
					position={[0, 2.25, 0]}
					color={engineAccent}
				/>
				<Asset
					key="core-icosahedron"
					url="/assets/models/core-reactor.glb"
					kind="gltf"
					name="Preloaded Reactor GLB"
					geometry="icosahedron"
					position={[2.05, 0.55, 0.55]}
					scale={0.58}
					color="#38bdf8"
				/>

				<Compute
					mode={computeMode}
					particles={440}
					color={engineAccent}
					speed={spinBoost ? 2.1 : 1}
				/>

				<Group name="Quantum Assembly" autoRotate={true} rotationSpeed={spinBoost ? 0.85 : 0.25}>
					<Mesh
						name="Quantum Core"
						geometry="icosahedron"
						position={[0, 0.2, 0]}
						scale={1.15}
						color={engineAccent}
						shader={activeShader}
						autoRotate={true}
						rotationSpeed={spinBoost ? 1.8 : 0.75}
					/>
					<Mesh
						name="Orbital Ring"
						geometry="torus"
						position={[0, 0.2, 0]}
						rotation={[1.05, 0.35, 0]}
						scale={1.45}
						color="#38bdf8"
						wireframe={true}
						autoRotate={true}
						rotationSpeed={spinBoost ? 1.4 : 0.55}
					/>
					<Babylon.Sphere
						name="Babylon.Sphere (Auto Scene)"
						position={[-1.95, 0.5, 0.55]}
						scale={0.62}
						color="#fb923c"
						autoRotate={true}
						rotationSpeed={0.9}
					/>
				</Group>

				<!-- RigidBody Elasticity, Buoyancy & Collision Bodies -->
				<RigidBody
					name="Elastic Sphere"
					bodyType="dynamic"
					collider="sphere"
					geometry="sphere"
					position={[-1.45, 2.05, 0.45]}
					velocity={[1.15, 0.35, -0.35]}
					scale={0.62}
					{restitution}
					buoyancy={0.95 * buoyancyScale}
					color="#38bdf8"
					oncollide={handleRigidBodyCollide}
				/>
				<RigidBody
					name="Buoyant Crate"
					bodyType="dynamic"
					collider="box"
					geometry="box"
					position={[0.55, 1.35, 0.95]}
					velocity={[-0.75, -0.2, -0.45]}
					scale={0.72}
					{restitution}
					buoyancy={1.55 * buoyancyScale}
					color="#10b981"
					oncollide={handleRigidBodyCollide}
				/>
				<RigidBody
					name="Tethered Hull"
					bodyType="dynamic"
					collider="hull"
					geometry="icosahedron"
					position={[1.55, 1.15, -0.85]}
					velocity={[0.9, 0.15, 0.8]}
					scale={0.68}
					{restitution}
					buoyancy={1.15 * buoyancyScale}
					tetherTarget={[0.85, 2.0, -0.85]}
					tetherStiffness={tetherEnabled ? 18 : 0}
					color="#f59e0b"
					oncollide={handleRigidBodyCollide}
				/>
				<RigidBody
					name="Fixed Bumper Anvil"
					bodyType="fixed"
					collider="cylinder"
					geometry="cylinder"
					position={[0, -0.85, 0.25]}
					scale={[0.95, 0.42, 0.95]}
					restitution={Math.min(0.98, restitution + 0.08)}
					buoyancy={0}
					color="#64748b"
					oncollide={handleRigidBodyCollide}
				/>
				<Joint
					bodyA="Elastic Sphere"
					bodyB="Buoyant Crate"
					type="distance"
					restLength={1.9}
					stiffness={10}
					enabled={tetherEnabled}
				/>
				{#each satellites as sat (sat.id)}
					<RigidBody
						name={sat.name}
						bodyType="dynamic"
						collider="sphere"
						geometry={sat.geometry}
						position={sat.position}
						velocity={sat.velocity}
						scale={0.64}
						{restitution}
						buoyancy={1.15 * buoyancyScale}
						color={sat.color}
						oncollide={handleRigidBodyCollide}
					/>
				{/each}

				{#if showHudLayer && !(liveGpuMode && activeEngine === 'pixi')}
					<Layer
						adapter={pixiAdapter}
						mode="2d-hud"
						blockPointerEvents={true}
						name="Pixi v8 2D HUD"
					>
						<Sprite
							name="HUD: Boost Reactor"
							position={[16, 56, 0]}
							size={[196, 68]}
							color="#f472b6"
							text={spinBoost ? 'Overdrive: ON (Click)' : 'Boost Spin (Pixi HUD)'}
							subtext="Click tests 2D→3D block"
							badge="Pass 2 · Blocks Raycast"
						/>
						<Sprite
							name="HUD: Shared Device"
							position={[16, 134, 0]}
							size={[196, 64]}
							color="#10b981"
							text="Shared GPUDevice"
							subtext="Drag background to orbit"
							badge="60-120fps Unified Tick"
						/>
					</Layer>
				{/if}

				<Inspector bind:open={inspectorOpen} />
			</Stage>
		{/key}

		<!-- Live Pointer Raycasting, RigidBody Telemetry & Environment Strip -->
		<div class="mt-4 grid gap-4 lg:grid-cols-3">
			<Card variant="subtle" padding="sm">
				<div class="mb-2 flex items-center justify-between gap-2">
					<span class="text-xs font-semibold tracking-wider text-neutral-500 uppercase">
						Unified Pointer & 2D Occlusion Log
					</span>
					<Badge size="xs" variant="soft" color="info">Click 2D HUD vs 3D Mesh</Badge>
				</div>
				{#if pointerEvents.length === 0}
					<p class="text-xs text-neutral-500 dark:text-neutral-400">
						Click any 3D mesh or the left-side PixiJS 2D HUD cards inside the canvas to inspect
						unified hit-testing and 2D-over-3D pointer blocking.
					</p>
				{:else}
					<div class="space-y-1.5">
						{#each pointerEvents as evt, i (`${evt.nodeId}-${i}`)}
							<div
								class="flex items-center justify-between gap-2 rounded-lg border border-neutral-200/70 bg-white/70 px-2.5 py-1.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/70"
							>
								<span class="truncate font-medium">
									[{evt.layer.toUpperCase()}] {evt.nodeName}
								</span>
								<div class="flex shrink-0 items-center gap-1.5">
									{#if evt.blocked3D}
										<Badge size="xs" color="warning" variant="soft">Blocked 3D Behind</Badge>
									{/if}
									<Badge size="xs" color="neutral" variant="outline">{evt.engine}</Badge>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</Card>

			<Card variant="subtle" padding="sm">
				<div class="mb-2 flex items-center justify-between gap-2">
					<span class="text-xs font-semibold tracking-wider text-neutral-500 uppercase">
						RigidBody Collisions & Buoyancy
					</span>
					<div class="flex shrink-0 items-center gap-1.5">
						<Badge size="xs" variant="soft" color="warning">
							{stageRef?.physics.collisionCount ?? 0} hits
						</Badge>
						<Badge size="xs" variant="soft" color="info">
							{stageRef?.physics.submergedCount ?? 0} buoyant
						</Badge>
					</div>
				</div>
				{#if collisionLog.length === 0}
					<p class="text-xs text-neutral-500 dark:text-neutral-400">
						Waiting for elastic rigid-body impacts, tether rebounds, or submerged wave tank motion.
					</p>
				{:else}
					<div class="space-y-1.5">
						{#each collisionLog as hit (hit.id)}
							<div
								class="flex items-center justify-between gap-2 rounded-lg border border-neutral-200/70 bg-white/70 px-2.5 py-1.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/70"
							>
								<span class="truncate font-medium">
									{hit.bodyAName} ↔ {hit.bodyBName}
								</span>
								<div class="flex shrink-0 items-center gap-1.5 font-mono">
									<Badge size="xs" color="success" variant="soft">
										v={hit.impactSpeed.toFixed(2)}
									</Badge>
									<Badge size="xs" color="neutral" variant="outline">
										e={hit.restitution.toFixed(2)}
									</Badge>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</Card>

			<Card variant="subtle" padding="sm">
				{#await capabilityPromise}
					<div class="mb-2 flex items-center justify-between">
						<span class="text-xs font-semibold tracking-wider text-neutral-500 uppercase">
							Browser WebGPU Hardware Probe
						</span>
						<Badge size="xs" variant="soft" color="info">DETECTING</Badge>
					</div>
					<p class="text-xs text-neutral-500">Probing navigator.gpu...</p>
				{:then capabilityReport}
					<div class="mb-2 flex items-center justify-between">
						<span class="text-xs font-semibold tracking-wider text-neutral-500 uppercase">
							Browser WebGPU Hardware Probe
						</span>
						<Badge
							size="xs"
							variant="soft"
							color={capabilityReport?.supported ? 'success' : 'warning'}
						>
							{capabilityReport?.recommendedBackend.toUpperCase() ?? 'SSR READY'}
						</Badge>
					</div>
					<div class="space-y-1 text-xs text-neutral-600 dark:text-neutral-300">
						<div>
							<strong>Detected Adapter:</strong>
							{capabilityReport?.adapterInfo ?? 'Hydrates on client'}
						</div>
						<div>
							<strong>Status:</strong>
							{capabilityReport?.reason ?? 'SSR placeholder rendered cleanly'}
						</div>
						<div class="text-[11px] text-neutral-500">
							Stage uses CSS <code>content-visibility: auto</code> +
							<code>contentvisibilityautostatechange</code> (with <code>IntersectionObserver</code>
							fallback) to pause rendering automatically when offscreen.
						</div>
					</div>
				{/await}
			</Card>
		</div>
	</Container>
</section>

<!-- Section 2: Two-Layer Architecture & Solving the Babylon.js Constructor Problem -->
<section id="architecture" class="border-b border-neutral-200/70 py-14 dark:border-neutral-800/80">
	<Container size="2xl">
		<div class="mb-8 max-w-3xl space-y-2">
			<Badge variant="soft" color="primary">Architecture</Badge>
			<h2 class="text-2xl font-bold tracking-tight sm:text-3xl">Two-Layer Universal Scene Graph</h2>
			<p class="text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
				Instead of maintaining three separate wrapper libraries, USSG separates cross-engine
				semantic primitives (Layer 2) from dynamic engine proxies (Layer 1) behind a single
				pluggable <code>RenderAdapter</code> interface.
			</p>
		</div>

		<div class="mb-8 grid gap-4 md:grid-cols-3">
			<Card variant="outline" hover padding="md">
				<div class="mb-2 flex items-center justify-between">
					<Badge color="warning" variant="soft">@svelte-brush/babylon</Badge>
					<span class="font-mono text-xs text-neutral-500">v9.0+</span>
				</div>
				<h3 class="mb-1.5 text-base font-bold">Automatic Scene Injection</h3>
				<p class="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
					Babylon requires passing <code>scene</code> into constructors like
					<code>MeshBuilder.CreateBox(name, opts, scene)</code>.
					<code>&lt;Babylon.*&gt;</code> pulls the active <code>Scene</code> from Svelte Context via
					<code>injectBabylonScene()</code> automatically.
				</p>
			</Card>

			<Card variant="outline" hover padding="md">
				<div class="mb-2 flex items-center justify-between">
					<Badge color="primary" variant="soft">@svelte-brush/pixi</Badge>
					<span class="font-mono text-xs text-neutral-500">v8.23+</span>
				</div>
				<h3 class="mb-1.5 text-base font-bold">Hybrid 2D HUD &amp; @pixi/3d</h3>
				<p class="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
					Composes crisp 2D vector UI and sprites as Pass 2 over a 3D Babylon or Three world on the
					exact same canvas &amp; <code>GPUDevice</code>, blocking 3D raycasts behind 2D HUD hits.
				</p>
			</Card>

			<Card variant="outline" hover padding="md">
				<div class="mb-2 flex items-center justify-between">
					<Badge color="info" variant="soft">@svelte-brush/three</Badge>
					<span class="font-mono text-xs text-neutral-500">WebGPURenderer</span>
				</div>
				<h3 class="mb-1.5 text-base font-bold">TSL + Threlte Drop-In</h3>
				<p class="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
					Compiles Three Shading Language (TSL) to WGSL/GLSL automatically and includes a
					deterministic codemod that converts <code>&lt;Canvas&gt;</code> and
					<code>&lt;T.*&gt;</code> components into USSG.
				</p>
			</Card>
		</div>

		<CodeGroup items={architectureCodeItems} ui={{ body: '[&>div>div:first-child]:hidden' }} />
	</Container>
</section>

<!-- Section 3: WebGPU-First Differentiators & Async Mounting -->
<section id="webgpu" class="border-b border-neutral-200/70 py-14 dark:border-neutral-800/80">
	<Container size="2xl">
		<div class="mb-8 max-w-3xl space-y-2">
			<Badge variant="soft" color="info">WebGPU-First</Badge>
			<h2 class="text-2xl font-bold tracking-tight sm:text-3xl">
				Unified WebGPU Init, Compute &amp; Dual-Target Shaders
			</h2>
			<p class="text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
				<code>navigator.gpu.requestAdapter()</code> and <code>engine.initAsync()</code> are always
				asynchronous. <code>&lt;Stage&gt;</code> provides a reactive context immediately at mount
				where <code>sceneReady</code> flips from <code>false</code> to <code>true</code> once ready—so
				child meshes attach with zero race conditions.
			</p>
		</div>

		<!-- Engine WebGPU Table -->
		<Card variant="outline" padding="none" class="mb-8 min-w-0 overflow-hidden">
			<div class="w-full overflow-x-auto">
				<table class="w-full text-left text-xs sm:text-sm">
					<thead
						class="border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
					>
						<tr>
							<th class="px-4 py-3 font-semibold">Engine</th>
							<th class="px-4 py-3 font-semibold">WebGPU Initialization</th>
							<th class="px-4 py-3 font-semibold">Fallback &amp; USSG Abstraction</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-neutral-200 dark:divide-neutral-800">
						<tr>
							<td class="px-4 py-3 font-semibold">Babylon.js 9.0</td>
							<td class="px-4 py-3 font-mono text-xs">
								const e = new WebGPUEngine(canvas); await e.initAsync();
							</td>
							<td class="px-4 py-3 text-neutral-600 dark:text-neutral-300">
								USSG probes <code>WebGPUEngine.IsSupportedAsync</code> before instantiation and
								swaps to <code>Engine</code> (WebGL2) transparently.
							</td>
						</tr>
						<tr>
							<td class="px-4 py-3 font-semibold">PixiJS v8.23+</td>
							<td class="px-4 py-3 font-mono text-xs">
								await app.init(&#123; preference: 'webgpu', gpuDevice &#125;)
							</td>
							<td class="px-4 py-3 text-neutral-600 dark:text-neutral-300">
								Forces <code>preference: 'webgpu'</code>, shares parent <code>GPUDevice</code>, and
								maps shaders to dual <code>gpu</code> (WGSL) / <code>gl</code> (GLSL).
							</td>
						</tr>
						<tr>
							<td class="px-4 py-3 font-semibold">Three.js</td>
							<td class="px-4 py-3 font-mono text-xs">
								const r = new WebGPURenderer(); await r.init();
							</td>
							<td class="px-4 py-3 text-neutral-600 dark:text-neutral-300">
								Falls back to WebGL2 internally and routes <code>defineShader()</code> through TSL when
								compiling node materials.
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</Card>

		<!-- Interactive Dual Shader Inspector -->
		<div class="grid items-stretch gap-6 lg:grid-cols-2">
			<Card
				variant="outline"
				padding="md"
				ui={{ root: 'min-w-0 flex flex-col', body: 'min-w-0 flex flex-1 flex-col' }}
			>
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<div class="min-w-0">
						<h3 class="text-base font-bold">Engine-Agnostic Shader Compiler</h3>
						<p class="text-xs text-neutral-500">
							Adapts output dynamically to the active Studio engine &amp; backend ({resolvedShaderOutput.targetFormat}).
						</p>
					</div>
					<Badge size="xs" color="primary" variant="soft">
						{resolvedShaderOutput.language.toUpperCase()}
					</Badge>
				</div>
				<div class="mb-3 max-w-full overflow-x-auto">
					<Tabs items={shaderTabs} bind:value={activeShaderKey} variant="pill" />
				</div>
				<div class="min-w-0 flex-1">
					<CodeBlock
						code={resolvedShaderOutput.code}
						language="rust"
						filename={resolvedShaderOutput.targetFormat}
						themeMode="dark"
					/>
				</div>
			</Card>

			<Card
				variant="outline"
				padding="md"
				ui={{ root: 'min-w-0 flex flex-col', body: 'min-w-0 flex flex-1 flex-col' }}
			>
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<div class="min-w-0">
						<h3 class="text-base font-bold">Declarative &lt;Compute&gt; Pipeline</h3>
						<p class="text-xs text-neutral-500">
							Binds WGSL compute kernels directly into the unified <code>useTick</code> scheduler.
						</p>
					</div>
					<Badge size="xs" color="success" variant="soft">@workgroup_size(64)</Badge>
				</div>
				<div class="max-h-80 min-w-0 flex-1 overflow-y-auto">
					<CodeBlock code={BOIDS_COMPUTE_WGSL} language="rust" filename="boids-compute.wgsl" />
				</div>
			</Card>
		</div>
	</Container>
</section>

<!-- Section 4: Threlte Migration Codemod & Benchmark Matrix -->
<section id="codemod" class="border-b border-neutral-200/70 py-14 dark:border-neutral-800/80">
	<Container size="2xl">
		<div class="mb-8 max-w-3xl space-y-2">
			<Badge variant="soft" color="warning">Migration &amp; Comparison</Badge>
			<h2 class="text-2xl font-bold tracking-tight sm:text-3xl">
				Interactive Threlte-to-USSG Codemod
			</h2>
			<p class="text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
				Edit or load a Threlte component on the left to compile it into Svelte 5 USSG code with
				upgraded event handlers, semantic primitives, and automatic HMR disposal.
			</p>
		</div>

		<div class="mb-4 flex flex-wrap items-center gap-2">
			<Button
				size="xs"
				variant="soft"
				color="primary"
				onclick={() => (threlteInput = threltePresets.basic)}
			>
				Load Preset: Interactive Box + Task
			</Button>
			<Button
				size="xs"
				variant="outline"
				color="neutral"
				onclick={() => (threlteInput = threltePresets.scene)}
			>
				Load Preset: Ortho + Torus
			</Button>
			<div class="ml-auto flex flex-wrap gap-2">
				<Badge size="xs" variant="soft" color="success">
					{codemodResult.stats.tagsMigrated} Tags Migrated
				</Badge>
				<Badge size="xs" variant="soft" color="info">
					{codemodResult.stats.eventsUpgraded} Events Upgraded
				</Badge>
				<Badge size="xs" variant="soft" color="primary">
					{codemodResult.stats.disposalsEliminated} dispose() Removed
				</Badge>
			</div>
		</div>

		<div class="mb-10 grid items-stretch gap-4 lg:grid-cols-2">
			<Card
				variant="outline"
				padding="sm"
				ui={{ root: 'min-w-0 flex flex-col', body: 'min-w-0 flex flex-1 flex-col' }}
			>
				<div class="mb-2 text-xs font-semibold text-neutral-500 uppercase">
					Input: Legacy Threlte (@threlte/core)
				</div>
				<textarea
					bind:value={threlteInput}
					aria-label="Threlte source code input"
					rows={17}
					class="min-h-80 w-full min-w-0 flex-1 rounded-xl border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs text-neutral-900 focus:ring-2 focus:ring-primary-500 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
				></textarea>
			</Card>

			<div
				class="h-full min-w-0 [&>div]:my-0 [&>div]:flex [&>div]:h-full [&>div]:min-w-0 [&>div]:flex-col"
			>
				<CodeBlock
					code={codemodResult.code}
					language="svelte"
					filename="MigratedUSSG.svelte"
					showLineNumbers
				/>
			</div>
		</div>

		<!-- Feature Comparison Matrix -->
		<Card variant="outline" padding="none" class="min-w-0 overflow-hidden">
			<div class="w-full overflow-x-auto">
				<table class="w-full text-left text-xs sm:text-sm">
					<thead
						class="border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
					>
						<tr>
							<th class="px-4 py-3 font-semibold">Capability</th>
							<th class="px-4 py-3 font-semibold text-primary-600 dark:text-primary-400">
								svelte-brush (USSG)
							</th>
							<th class="px-4 py-3 font-semibold">Threlte</th>
							<th class="px-4 py-3 font-semibold">svelte-pixi</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-neutral-200 dark:divide-neutral-800">
						<tr>
							<td class="px-4 py-2.5 font-medium">Supported Engines</td>
							<td class="px-4 py-2.5">Babylon 9.0, Pixi v8, Three.js</td>
							<td class="px-4 py-2.5 text-neutral-500">Three.js only</td>
							<td class="px-4 py-2.5 text-neutral-500">PixiJS only</td>
						</tr>
						<tr>
							<td class="px-4 py-2.5 font-medium">Hybrid 2D HUD + 3D World</td>
							<td class="px-4 py-2.5">Shared GPUDevice / Overlay Canvas + 2D Pointer Block</td>
							<td class="px-4 py-2.5 text-neutral-500">DOM overlay / separate canvas</td>
							<td class="px-4 py-2.5 text-neutral-500">2D focused</td>
						</tr>
						<tr>
							<td class="px-4 py-2.5 font-medium">WebGPU + Compute Shaders</td>
							<td class="px-4 py-2.5">&lt;Stage backend="auto"&gt; + &lt;Compute&gt;</td>
							<td class="px-4 py-2.5 text-neutral-500">Manual WebGPURenderer setup</td>
							<td class="px-4 py-2.5 text-neutral-500">Manual shader setup</td>
						</tr>
						<tr>
							<td class="px-4 py-2.5 font-medium">Zero-Leak HMR Disposal</td>
							<td class="px-4 py-2.5">Automatic ResourceRegistry + live canvas</td>
							<td class="px-4 py-2.5 text-neutral-500">Manual dispose rules</td>
							<td class="px-4 py-2.5 text-neutral-500">Manual destroy</td>
						</tr>
						<tr>
							<td class="px-4 py-2.5 font-medium">Built-in DevTools Overlay</td>
							<td class="px-4 py-2.5">Universal &lt;Inspector /&gt; across engines</td>
							<td class="px-4 py-2.5 text-neutral-500">External browser extension</td>
							<td class="px-4 py-2.5 text-neutral-500">External browser extension</td>
						</tr>
					</tbody>
				</table>
			</div>
		</Card>
	</Container>
</section>

<!-- Section 5: SvelteKit Asset Pipeline & 4-Phase Roadmap -->
<section id="kit-pipeline" class="py-14">
	<Container size="2xl">
		<div class="mb-12 grid gap-8 lg:grid-cols-2">
			<Card variant="outline" padding="md" class="min-w-0">
				<div class="mb-4 flex items-center justify-between">
					<div>
						<Badge size="xs" variant="soft" color="primary">svelte-brush/kit</Badge>
						<h2 class="mt-1 text-xl font-bold">SvelteKit-Native Asset Pipeline</h2>
					</div>
					<Badge size="xs" color={assetStore.ready ? 'success' : 'info'} variant="soft">
						{assetStore.progress}% · {assetStore.ready ? 'Ready' : 'Loading'}
					</Badge>
				</div>

				<p class="mb-4 text-xs text-neutral-600 dark:text-neutral-300">
					Preloaded directly inside <code>src/routes/+page.ts</code> with
					<code>ssr = true</code>. Cached entries survive client-side <code>goto()</code> route navigations
					without re-fetching.
				</p>

				<div class="mb-4">
					<Progress value={assetStore.progress} color={assetStore.ready ? 'success' : 'primary'} />
				</div>

				<div class="mb-4 space-y-2">
					{#each assetStore.assets as item (item.key)}
						<div
							class="flex items-center justify-between rounded-lg border border-neutral-200/70 px-3 py-2 text-xs dark:border-neutral-800"
						>
							<div>
								<div class="font-medium">{item.key}</div>
								<div class="font-mono text-[10px] text-neutral-500">
									{item.url} · {item.sizeKb} KB
									{#if item.parsedMeta?.summary}
										<span class="text-emerald-600 dark:text-emerald-400">
											· {item.parsedMeta.summary}
										</span>
									{/if}
								</div>
							</div>
							<Badge
								size="xs"
								variant="soft"
								color={item.status === 'cached'
									? 'info'
									: item.status === 'ready'
										? 'success'
										: 'warning'}
							>
								{item.status} ({item.progress}%)
							</Badge>
						</div>
					{/each}
				</div>

				<div class="flex flex-wrap gap-2">
					<Button
						size="xs"
						variant="solid"
						color="primary"
						onclick={() => {
							assetStore.clearRouteCache();
							void assetStore.streamLoad(data.sceneManifest, 120);
						}}
					>
						Stream Fresh Route Load
					</Button>
					<Button
						size="xs"
						variant="soft"
						color="success"
						onclick={() => void assetStore.streamLoad(data.sceneManifest, 120)}
					>
						Simulate goto() Navigation ({assetStore.cacheHits} cached)
					</Button>
				</div>
			</Card>

			<Card variant="outline" padding="md" class="min-w-0">
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<div>
						<Badge size="xs" variant="soft" color="success">Zero SSR Friction</Badge>
						<h3 class="mt-1 text-xl font-bold">Server-Safe Scene Serialization</h3>
					</div>
					<Badge size="xs" variant="outline" color="neutral">ssr: true</Badge>
				</div>
				<p class="mb-3 text-xs text-neutral-600 dark:text-neutral-300">
					No <code>export const ssr = false</code> or manual <code>&#123;#if browser&#125;</code>
					wrappers required. <code>serializeSceneForSSR()</code> produces deterministic metadata on the
					server while client hydration initializes WebGPU asynchronously.
				</p>
				<div class="max-h-96 min-w-0 overflow-y-auto">
					<CodeBlock
						code={JSON.stringify(data.ssrSceneSnapshot, null, 2).replace(
							/\[\s+(-?\d+(?:\.\d+)?),\s+(-?\d+(?:\.\d+)?),\s+(-?\d+(?:\.\d+)?)\s+\]/g,
							'[$1, $2, $3]'
						)}
						language="json"
						filename="SSR Hydration Snapshot (+page.ts)"
					/>
				</div>
			</Card>
		</div>

		<div id="roadmap" class="pt-4">
			<div class="mb-6 max-w-2xl space-y-2">
				<Badge variant="soft" color="neutral">Architecture Plan</Badge>
				<h2 class="text-2xl font-bold tracking-tight sm:text-3xl">4-Phase Execution Roadmap</h2>
			</div>
			<Steps items={roadmapSteps} />
		</div>
	</Container>
</section>
