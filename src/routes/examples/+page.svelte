<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Badge,
		Button,
		Card,
		CodeBlock,
		Container,
		Select,
		type SelectOption
	} from 'yaxa-svelte';
	import {
		babylonAdapter,
		Camera,
		Compute,
		createBabylonAdapter,
		createThreeAdapter,
		Environment,
		Grid,
		Group,
		HOLOGRAM_SHADER,
		Html,
		Inspector,
		InstancedMesh,
		Joint,
		Layer,
		Light,
		Line,
		Mesh,
		pixiAdapter,
		PostProcess,
		RigidBody,
		Sprite,
		Stage,
		Text,
		threeAdapter,
		type ComputeMode,
		type CustomGeometryData,
		type InstanceTransform,
		type RenderAdapter,
		type StageController,
		type USSGPointerEvent,
		type Vec3
	} from '#lib';
	import { loadBabylonRuntime, loadThreeRuntime } from '../_components/engine-loaders.js';
	import { siteConfig } from '../../site.config.js';

	type RecipeId = 'configurator' | 'hybrid' | 'swarm' | 'parity' | 'viz';

	let activeRecipe = $state<RecipeId>('configurator');
	let showCode = $state(true);
	let inspectorOpen = $state(true);

	onMount(() => {
		if (window.innerWidth < 640) {
			inspectorOpen = false;
		}
	});

	// Recipe 1: Product Configurator state
	let configStage = $state<StageController | null>(null);
	let coreColor = $state('#38bdf8');
	let ringSpin = $state(0.75);
	let beaconPos = $state<Vec3>([1.15, 1.15, 0.25]);
	let activeHotspot = $state('Core Reactor');

	// Recipe 3: Swarm state
	let swarmMode = $state<ComputeMode>('galaxy');
	const swarmOptions: SelectOption[] = [
		{ value: 'galaxy', label: 'Galaxy Spiral' },
		{ value: 'boids', label: 'Boids Swarm' },
		{ value: 'vortex', label: 'Vortex Funnel' },
		{ value: 'wave', label: 'Harmonic Wave' }
	];

	// Recipe 5: 3D GPU Data Viz state
	let vizStage = $state<StageController | null>(null);
	const vizBarInstances: InstanceTransform[] = Array.from({ length: 18 }, (_, i) => {
		const row = Math.floor(i / 6);
		const col = i % 6;
		const val = 0.45 + 0.85 * Math.abs(Math.sin(col * 0.7 + row * 1.1));
		return {
			position: [(col - 2.5) * 0.85, -1.1 + val * 0.5, (row - 1) * 1.05],
			scale: [0.32, val, 0.32],
			color: val > 1.05 ? '#38bdf8' : val > 0.75 ? '#818cf8' : '#22d3ee'
		};
	});
	const vizTrendLine: Vec3[] = Array.from({ length: 6 }, (_, col) => {
		const val = 0.45 + 0.85 * Math.abs(Math.sin(col * 0.7 + 1.1));
		return [(col - 2.5) * 0.85, -0.8 + val, 0];
	});
	// Recipe 4: Live Dual-Engine Parity state (dynamically loaded)
	let parityLoading = $state(false);
	let parityReady = $state(false);
	let parityThreeAdapter = $state<RenderAdapter>(threeAdapter);
	let parityBabylonAdapter = $state<RenderAdapter>(babylonAdapter);

	async function enableDualLiveGpu() {
		if (parityReady || parityLoading) return;
		parityLoading = true;
		try {
			const [threeRuntime, babylonRuntime] = await Promise.all([
				loadThreeRuntime(),
				loadBabylonRuntime()
			]);
			parityThreeAdapter = createThreeAdapter({ runtime: threeRuntime });
			parityBabylonAdapter = createBabylonAdapter({ runtime: babylonRuntime });
			parityReady = true;
		} finally {
			parityLoading = false;
		}
	}

	function handleDragBeacon(evt: USSGPointerEvent) {
		beaconPos = [evt.point[0], evt.point[1], evt.point[2]];
	}

	const orbitGuidePoints: Vec3[] = Array.from({ length: 25 }, (_, i) => {
		const a = (i / 24) * Math.PI * 2;
		return [Math.cos(a) * 2.25, -0.45, Math.sin(a) * 2.25];
	});

	const pedestalPyramid: CustomGeometryData = {
		positions: [
			-0.9, -1.25, 0.9, 0.9, -1.25, 0.9, 0.9, -1.25, -0.9, -0.9, -1.25, -0.9, 0, -0.65, 0
		],
		indices: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 0, 3, 2, 0, 2, 1]
	};

	const recipeMeta: Record<
		RecipeId,
		{ title: string; subtitle: string; code: string; filename: string }
	> = {
		configurator: {
			title: '3D Product Configurator + <Html> Hotspots + flyTo()',
			filename: 'ProductConfigurator.svelte',
			subtitle:
				'Combines <Environment preset="studio" />, <PostProcess vignette />, interactive <Html> hotspots, camera flyTo() presets, and ondrag node manipulation.',
			code: `<Stage bind:stage adapter={threeAdapter} backend="auto">
  <Camera type="orbit" minDistance={2.8} maxDistance={10} />
  <Environment preset="studio" toneMapping="aces" exposure={1.05} />
  <PostProcess bloom vignette />
  <Mesh geometry="icosahedron" color={coreColor} shader={HOLOGRAM_SHADER}>
    <Html position={[0, 1.35, 0]} center>
      <button onclick={() => stage?.flyTo({ distance: 3.8, pitch: 0.45 })}>
        Inspect Core
      </button>
    </Html>
  </Mesh>
  <Mesh geometry="sphere" position={beaconPos} ondrag={(e) => (beaconPos = e.point)} />
</Stage>`
		},
		hybrid: {
			title: 'Hybrid 3D Physics + Pass-2 PixiJS v8 HUD',
			filename: 'HybridPhysicsHud.svelte',
			subtitle:
				'Layers a transparent Pass-2 PixiJS 2D HUD over a 3D rigid-body & joint simulation; clicking 2D HUD sprites blocks 3D raycasts behind them.',
			code: `<Stage adapter={babylonAdapter} physics={{ enabled: true, fluidEnabled: true }}>
  <RigidBody
    name="SphereA"
    geometry="sphere"
    buoyancy={1.3}
    position={[-1.1, 1.2, 0]}
  />
  <RigidBody name="BoxB" geometry="box" position={[1.1, 1.0, 0]} />
  <Joint bodyA="SphereA" bodyB="BoxB" type="distance" restLength={2.2} />
  <Layer adapter={pixiAdapter} mode="2d-hud" blockPointerEvents={true}>
    <Sprite text="HUD Telemetry" subtext="Blocks 3D Raycast" position={[20, 68, 0]} />
  </Layer>
</Stage>`
		},
		swarm: {
			title: 'GPU <Compute> + <InstancedMesh> Swarm + <Line>',
			filename: 'ComputeSwarm.svelte',
			subtitle:
				'Links a <Compute> particle simulation directly to <InstancedMesh computeSource="swarm-compute" /> with a <Line> orbital trajectory guide.',
			code: `<Stage adapter={threeAdapter} backend="auto">
  <Compute name="swarm-compute" mode={swarmMode} particles={260} color="#22d3ee" />
  <InstancedMesh geometry="box" count={48} computeSource="swarm-compute" color="#38bdf8" />
  <Line points={orbitGuidePoints} color="#818cf8" dashed closed />
</Stage>`
		},
		parity: {
			title: 'Dual-Engine 1:1 Parity (Three.js + Babylon.js 9)',
			filename: 'DualEngineParity.svelte',
			subtitle:
				'Mounts the exact same declarative Svelte 5 scene tree simultaneously into Three.js and Babylon.js 9 — toggle Live GPU to execute both native engines side-by-side.',
			code: `{#each [threeAdapter, babylonAdapter] as adapter (adapter.id)}
  <Stage {adapter} backend="auto">
    <Camera type="orbit" autoOrbit autoOrbitSpeed={0.35} />
    <Environment preset="night" />
    <Group autoRotate>
      <Mesh geometry="icosahedron" shader={HOLOGRAM_SHADER} />
      <Mesh geometry="torus" scale={1.45} wireframe color="#a855f7" />
    </Group>
    <InstancedMesh count={16} position={[0, -0.85, 0]} color="#38bdf8" />
  </Stage>
{/each}`
		},
		viz: {
			title: '3D GPU Data Viz + <Grid> + focusNode()',
			filename: 'GpuDataViz3D.svelte',
			subtitle:
				'Pairs <Grid /> with <InstancedMesh> 3D telemetry bars, a <Line> trend curve, and <Html> tooltips calling stage.focusNode().',
			code: `<Stage bind:stage adapter={threeAdapter} quality="high">
  <Grid size={10} divisions={10} position={[0, -1.15, 0]} />
  <InstancedMesh name="TelemetryBars" geometry="box" instances={vizBarInstances} />
  <Line name="TrendCurve" points={vizTrendLine} color="#facc15" />
  <Mesh name="PeakNode" geometry="sphere" position={[0.42, 0.55, 0]} scale={0.22} color="#facc15">
    <Html position={[0, 0.45, 0]} center>
      <button onclick={() => stage?.focusNode('PeakNode')}>Focus Peak</button>
    </Html>
  </Mesh>
</Stage>`
		}
	};
</script>

<section class="border-b border-neutral-200/70 studio-grid-bg py-12 dark:border-neutral-800/80">
	<Container size="2xl">
		<div class="mb-8 flex flex-wrap items-end justify-between gap-4">
			<div class="max-w-3xl space-y-3">
				<div class="flex flex-wrap items-center gap-2">
					<Badge variant="soft" color="primary">Interactive Recipes</Badge>
					<Badge variant="outline" color="neutral">v{siteConfig.version} Showcase</Badge>
				</div>
				<h1 class="text-3xl font-extrabold tracking-tight sm:text-4xl">Real-World Scene Recipes</h1>
				<p class="text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
					Five focused patterns demonstrating what makes <code>svelte-brush</code> distinct:
					cross-engine Svelte 5 parity, <code>&lt;Html&gt;</code> DOM hotspots, Pass-2 PixiJS HUD
					composition, GPU-linked <code>&lt;InstancedMesh&gt;</code> swarms, and
					<code>&lt;Grid /&gt;</code> 3D GPU Data Viz.
				</p>
			</div>

			<div class="flex flex-wrap gap-2">
				<Button variant="outline" color="neutral" href="/docs">API Reference</Button>
				<Button variant="soft" color="primary" href="/demos">Live Native Demos</Button>
			</div>
		</div>

		<!-- Recipe Selector Tabs -->
		<div class="mb-5 flex flex-wrap items-center justify-between gap-3">
			<div class="flex flex-wrap gap-2" role="tablist" aria-label="Example Recipes">
				{#each ['configurator', 'hybrid', 'swarm', 'parity', 'viz'] as const as id (id)}
					<Button
						size="sm"
						variant={activeRecipe === id ? 'solid' : 'outline'}
						color={activeRecipe === id ? 'primary' : 'neutral'}
						onclick={() => (activeRecipe = id)}
					>
						{id === 'configurator'
							? '1. Product Configurator'
							: id === 'hybrid'
								? '2. Hybrid 3D + Pixi HUD'
								: id === 'swarm'
									? '3. Instanced Swarm'
									: id === 'parity'
										? '4. Dual-Engine Parity'
										: '5. 3D GPU Data Viz'}
					</Button>
				{/each}
			</div>

			<Button size="sm" variant="outline" color="neutral" onclick={() => (showCode = !showCode)}>
				{showCode ? 'Hide Source' : 'Show Source'}
			</Button>
		</div>

		<Card variant="outline" padding="sm" class="mb-4">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<div class="text-sm font-bold">{recipeMeta[activeRecipe].title}</div>
					<p class="text-xs text-neutral-600 dark:text-neutral-400">
						{recipeMeta[activeRecipe].subtitle}
					</p>
				</div>

				{#if activeRecipe === 'configurator'}
					<div class="flex flex-wrap items-center gap-2">
						<Button
							size="xs"
							variant="soft"
							color="primary"
							onclick={() =>
								configStage?.flyTo({ yaw: 0.1, pitch: 0.2, distance: 4.1, target: [0, 0.2, 0] })}
						>
							Front View
						</Button>
						<Button
							size="xs"
							variant="soft"
							color="neutral"
							onclick={() =>
								configStage?.flyTo({ yaw: 0.75, pitch: 1.05, distance: 5.8, target: [0, 0, 0] })}
						>
							Top Orbit
						</Button>
						<Button
							size="xs"
							variant="outline"
							color="neutral"
							onclick={() =>
								configStage?.flyTo({ yaw: 0.55, pitch: 0.34, distance: 6.4, target: [0, 0, 0] })}
						>
							Reset Camera
						</Button>
					</div>
				{:else if activeRecipe === 'swarm'}
					<div class="w-48">
						<Select
							size="sm"
							aria-label="Swarm compute mode"
							options={swarmOptions}
							bind:value={swarmMode}
						/>
					</div>
				{:else if activeRecipe === 'parity'}
					<Button
						size="xs"
						variant={parityReady ? 'soft' : 'solid'}
						color="primary"
						disabled={parityLoading || parityReady}
						onclick={() => void enableDualLiveGpu()}
					>
						{parityReady
							? 'Live GPU Active (Three + Babylon)'
							: parityLoading
								? 'Loading Three & Babylon...'
								: 'Upgrade Both to Live GPU'}
					</Button>
				{/if}
			</div>
		</Card>

		<!-- Interactive Stage Area -->
		{#if activeRecipe === 'configurator'}
			<Stage
				bind:stage={configStage}
				adapter={threeAdapter}
				backend="auto"
				height={500}
				background="#080d1a"
			>
				<Camera type="orbit" minDistance={2.8} maxDistance={10} />
				<Environment preset="studio" toneMapping="aces" exposure={1.05} />
				<PostProcess bloom vignette />
				<Light type="directional" position={[4, 6, 4]} intensity={1.4} />
				<Group autoRotate rotationSpeed={ringSpin}>
					<Mesh
						name="Core Reactor"
						geometry="icosahedron"
						color={coreColor}
						shader={HOLOGRAM_SHADER}
					>
						<Html position={[0, 1.3, 0]} center>
							<button
								type="button"
								onclick={() => {
									activeHotspot = 'Core Reactor';
									configStage?.flyTo({
										yaw: 0.25,
										pitch: 0.35,
										distance: 4.0,
										target: [0, 0.2, 0]
									});
								}}
								class="rounded-full border border-sky-400/50 bg-neutral-950/85 px-2.5 py-1 text-[11px] font-semibold text-sky-300 shadow-lg backdrop-blur hover:bg-sky-950"
							>
								Core · Click to Focus
							</button>
						</Html>
					</Mesh>
					<Mesh name="Shield Torus" geometry="torus" scale={1.55} wireframe color="#818cf8" />
				</Group>
				<Mesh
					name="Custom Pedestal"
					customGeometry={pedestalPyramid}
					color="#334155"
					metalness={0.65}
					roughness={0.28}
					autoRotate={false}
				/>
				<Mesh
					name="Draggable Calibration Probe"
					geometry="sphere"
					position={beaconPos}
					scale={0.35}
					color="#facc15"
					emissive="#ca8a04"
					autoRotate={false}
					ondrag={handleDragBeacon}
				>
					<Html position={[0, 0.65, 0]} center>
						<span class="rounded bg-amber-950/90 px-2 py-0.5 font-mono text-[10px] text-amber-300">
							Drag Probe ({beaconPos[0].toFixed(1)}, {beaconPos[1].toFixed(1)})
						</span>
					</Html>
				</Mesh>
				<Inspector bind:open={inspectorOpen} gizmos={true} />
			</Stage>
			<div class="mt-3 flex flex-wrap items-center gap-2 text-xs">
				<span class="text-neutral-500">Material Finish:</span>
				{#each ['#38bdf8', '#fb923c', '#10b981', '#a855f7'] as hex (hex)}
					<button
						type="button"
						class="h-5 w-5 rounded-full border {coreColor === hex
							? 'border-white ring-2 ring-primary-400'
							: 'border-white/20'}"
						style="background: {hex};"
						aria-label="Select finish {hex}"
						onclick={() => (coreColor = hex)}
					></button>
				{/each}
				<span class="ml-3 text-neutral-500">Active Hotspot:</span>
				<Badge size="xs" variant="soft" color="info">{activeHotspot}</Badge>
			</div>
		{:else if activeRecipe === 'hybrid'}
			<Stage
				adapter={babylonAdapter}
				backend="auto"
				height={500}
				physics={{ enabled: true, fluidEnabled: true, restitution: 0.85 }}
			>
				<Camera type="orbit" />
				<Environment preset="night" />
				<Light type="directional" position={[3, 6, 3]} intensity={1.3} />
				<RigidBody
					name="Buoyant Sphere"
					geometry="sphere"
					buoyancy={1.35}
					position={[-1.1, 1.2, 0]}
					color="#38bdf8"
				/>
				<RigidBody name="Linked Crate" geometry="box" position={[1.1, 1.0, 0]} color="#fb923c" />
				<Joint
					bodyA="Buoyant Sphere"
					bodyB="Linked Crate"
					type="distance"
					restLength={2.2}
					stiffness={18}
				/>
				<Layer adapter={pixiAdapter} mode="2d-hud" blockPointerEvents={true}>
					<Sprite
						name="HUD Panel"
						position={[22, 68, 0]}
						size={[230, 68]}
						color="#22d3ee"
						text="Pass-2 PixiJS HUD"
						subtext="Blocks 3D Raycasts Behind"
					/>
				</Layer>
				<Inspector bind:open={inspectorOpen} />
			</Stage>
		{:else if activeRecipe === 'swarm'}
			<Stage adapter={threeAdapter} backend="auto" height={500}>
				<Camera type="orbit" autoOrbit autoOrbitSpeed={0.22} />
				<Environment preset="studio" />
				<Compute name="swarm-compute" mode={swarmMode} particles={260} color="#22d3ee" />
				<InstancedMesh
					name="Swarm Instances"
					geometry="box"
					count={48}
					computeSource="swarm-compute"
					color="#38bdf8"
				/>
				<Line name="Orbit Guide" points={orbitGuidePoints} color="#818cf8" dashed closed />
				<Text text="Compute → InstancedMesh" subtext="48 Batched Nodes" position={[0, 2.0, 0]} />
				<Inspector bind:open={inspectorOpen} />
			</Stage>
		{:else if activeRecipe === 'viz'}
			<Stage
				bind:stage={vizStage}
				adapter={threeAdapter}
				backend="auto"
				quality="high"
				height={500}
				background="#070c18"
			>
				<Camera type="orbit" fov={48} position={[0, 2.3, 6.2]} />
				<Environment preset="studio" />
				<Light type="directional" position={[4, 6, 4]} intensity={1.3} />
				<Grid size={10} divisions={10} position={[0, -1.15, 0]} />
				<InstancedMesh name="TelemetryBars" geometry="box" instances={vizBarInstances} />
				<Line name="TrendCurve" points={vizTrendLine} color="#facc15" lineWidth={2.5} />
				<Mesh
					name="PeakNode"
					geometry="sphere"
					position={[0.42, 0.55, 0]}
					scale={0.22}
					color="#facc15"
					autoRotate={false}
				>
					<Html position={[0, 0.45, 0]} center>
						<button
							type="button"
							onclick={() => vizStage?.focusNode('PeakNode')}
							class="rounded-full border border-amber-400/50 bg-neutral-950/90 px-2.5 py-1 text-[11px] font-semibold text-amber-300 shadow-lg hover:bg-amber-950"
						>
							Peak Node · Focus
						</button>
					</Html>
				</Mesh>
				<Text
					text="3D GPU Telemetry Grid"
					subtext="18 Instanced Bars + Trend Curve"
					position={[0, 2.0, 0]}
				/>
				<Inspector bind:open={inspectorOpen} />
			</Stage>
		{:else}
			<div class="grid gap-4 lg:grid-cols-2">
				{#each [parityThreeAdapter, parityBabylonAdapter] as engAdapter (engAdapter)}
					<Card variant="outline" padding="sm" class="min-w-0">
						<div class="mb-2 flex items-center justify-between text-xs font-semibold">
							<span>{engAdapter.label}</span>
							<Badge size="xs" variant="soft" color={parityReady ? 'success' : 'neutral'}>
								{parityReady ? 'Live GPU Runtime' : 'Software Fallback'}
							</Badge>
						</div>
						<Stage
							adapter={engAdapter}
							backend={engAdapter.id === 'three' ? 'webgl2' : 'auto'}
							height={400}
						>
							<Camera type="orbit" autoOrbit autoOrbitSpeed={0.35} />
							<Environment preset="night" />
							<Light type="directional" position={[4, 5, 4]} intensity={1.3} />
							<Group autoRotate>
								<Mesh geometry="icosahedron" color="#22d3ee" shader={HOLOGRAM_SHADER} />
								<Mesh geometry="torus" scale={1.45} wireframe color="#a855f7" />
							</Group>
							<InstancedMesh
								name="Parity Ring"
								count={16}
								position={[0, -0.85, 0]}
								color="#38bdf8"
							/>
						</Stage>
					</Card>
				{/each}
			</div>
		{/if}

		{#if showCode}
			<div class="mt-6">
				<CodeBlock
					code={recipeMeta[activeRecipe].code}
					language="svelte"
					filename={recipeMeta[activeRecipe].filename}
				/>
			</div>
		{/if}
	</Container>
</section>
