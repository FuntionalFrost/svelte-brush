<script lang="ts">
	import { onMount } from 'svelte';
	import { Badge, Button, Card, CodeBlock, Container, Switch } from 'yaxa-svelte';
	import {
		babylonAdapter,
		Camera,
		Environment,
		FRESNEL_SHIELD_SHADER,
		Grid,
		Group,
		HOLOGRAM_SHADER,
		Inspector,
		InstancedMesh,
		Light,
		Line,
		Mesh,
		pixiAdapter,
		PostProcess,
		RigidBody,
		Stage,
		Text,
		threeAdapter,
		type EngineId,
		type RenderAdapter,
		type StageController,
		type StageQuality,
		type Vec3
	} from '#lib';

	type PresetId = 'configurator' | 'physics' | 'dataviz';

	let preset = $state<PresetId>('configurator');
	let engine = $state<EngineId>('babylon');
	let quality = $state<StageQuality>('high');
	let showGrid = $state(true);
	let inspectorOpen = $state(true);
	let stageRef = $state<StageController | null>(null);
	let sceneJson = $state('');
	let jsonStatus = $state('');
	let copiedSnippet = $state(false);

	onMount(() => {
		if (window.innerWidth < 640) {
			inspectorOpen = false;
		}
	});

	const adapterMap: Record<EngineId, RenderAdapter> = {
		babylon: babylonAdapter,
		three: threeAdapter,
		pixi: pixiAdapter
	};

	const vizCurve: Vec3[] = [
		[-2.2, -0.4, 0],
		[-1.1, 0.35, 0],
		[0, 0.1, 0],
		[1.1, 0.95, 0],
		[2.2, 0.45, 0]
	];

	function syncFromStage() {
		if (!stageRef) return;
		sceneJson = stageRef.exportSceneJson();
		jsonStatus = 'Synced from live Stage';
	}

	function applyToStage() {
		if (!stageRef || !sceneJson.trim()) return;
		const res = stageRef.importSceneJson(sceneJson);
		jsonStatus =
			res.errors.length > 0
				? `Applied ${res.updated} (${res.errors[0]})`
				: `Applied ${res.updated} nodes cleanly`;
	}

	const generatedSnippet = $derived(`<script lang="ts">
  import { Stage, Camera, Light, ${showGrid ? 'Grid, ' : ''}Mesh, ${
		preset === 'physics'
			? 'RigidBody, '
			: preset === 'dataviz'
				? 'InstancedMesh, Line, '
				: 'Environment, PostProcess, '
	}${engine}Adapter } from 'svelte-brush';
</${'script'}>

<Stage adapter={${engine}Adapter} quality="${quality}" height={480}>
  <Camera type="orbit" autoOrbit={${preset === 'configurator'}} />
  <Light type="directional" position={[4, 6, 4]} intensity={1.3} />
  ${showGrid ? '<Grid size={10} divisions={10} position={[0, -1.25, 0]} />\n  ' : ''}${
		preset === 'configurator'
			? '<Environment preset="studio" />\n  <PostProcess bloom />\n  <Mesh name="CoreOrb" geometry="icosahedron" color="#38bdf8" />'
			: preset === 'physics'
				? '<RigidBody name="DropSphere" geometry="sphere" position={[-0.8, 1.4, 0]} />\n  <RigidBody name="DropBox" geometry="box" position={[0.9, 1.1, 0]} />'
				: '<InstancedMesh name="Bars" count={16} position={[0, -0.8, 0]} color="#38bdf8" />\n  <Line name="Trend" points={[[-2, -0.4, 0], [0, 0.2, 0], [2, 0.6, 0]]} color="#facc15" />'
	}
</Stage>`);

	function copySnippet() {
		void navigator.clipboard?.writeText(generatedSnippet).catch(() => undefined);
		copiedSnippet = true;
		setTimeout(() => {
			copiedSnippet = false;
		}, 1500);
	}
</script>

<section class="border-b border-neutral-200/70 studio-grid-bg py-12 dark:border-neutral-800/80">
	<Container size="2xl">
		<div class="mb-6 flex flex-wrap items-end justify-between gap-4">
			<div class="max-w-3xl space-y-2">
				<div class="flex flex-wrap items-center gap-2">
					<Badge variant="soft" color="primary">Interactive Sandbox</Badge>
					<Badge variant="outline" color="neutral">Scene JSON Round-Trip</Badge>
				</div>
				<h1 class="text-3xl font-extrabold tracking-tight sm:text-4xl">USSG Live Playground</h1>
				<p class="text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
					Switch presets, engines, and quality tiers, tweak nodes via Scene JSON, and copy the
					generated Svelte 5 component.
				</p>
			</div>

			<div class="flex flex-wrap gap-2">
				<Button size="sm" variant="outline" color="neutral" href="/examples">Recipes</Button>
				<Button size="sm" variant="soft" color="primary" onclick={copySnippet}>
					{copiedSnippet ? 'Copied Svelte 5!' : 'Copy Svelte 5 Snippet'}
				</Button>
			</div>
		</div>

		<!-- Toolbar -->
		<Card variant="outline" padding="sm" class="mb-4">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Scene Presets">
					{#each ['configurator', 'physics', 'dataviz'] as const as id (id)}
						<Button
							size="xs"
							variant={preset === id ? 'solid' : 'outline'}
							color={preset === id ? 'primary' : 'neutral'}
							onclick={() => (preset = id)}
						>
							{id === 'configurator'
								? 'Configurator'
								: id === 'physics'
									? 'Physics Lab'
									: '3D Data Viz'}
						</Button>
					{/each}
				</div>

				<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Render Engine">
					{#each ['babylon', 'three', 'pixi'] as const as eng (eng)}
						<Button
							size="xs"
							variant={engine === eng ? 'soft' : 'outline'}
							color={engine === eng ? 'primary' : 'neutral'}
							onclick={() => (engine = eng)}
						>
							{eng}
						</Button>
					{/each}
				</div>

				<div class="flex flex-wrap items-center gap-3">
					<div class="flex items-center gap-1.5">
						<Switch size="sm" aria-label="Toggle reference grid" bind:checked={showGrid} />
						<span class="text-xs font-medium">&lt;Grid /&gt;</span>
					</div>
					<div class="flex items-center gap-1" role="group" aria-label="Stage Quality">
						{#each ['low', 'medium', 'high'] as const as q (q)}
							<Button
								size="xs"
								variant={quality === q ? 'soft' : 'ghost'}
								color="neutral"
								onclick={() => (quality = q)}
							>
								{q}
							</Button>
						{/each}
					</div>
				</div>
			</div>
		</Card>

		<div class="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
			<div class="min-w-0">
				<Stage
					bind:stage={stageRef}
					adapter={adapterMap[engine]}
					{quality}
					height={480}
					background="#070c18"
					physics={{ enabled: preset === 'physics', restitution: 0.84 }}
				>
					<Camera type="orbit" autoOrbit={preset === 'configurator'} autoOrbitSpeed={0.25} />
					<Environment preset="studio" />
					<PostProcess bloom />
					<Light type="directional" position={[4, 6, 4]} intensity={1.35} />
					{#if showGrid}
						<Grid size={10} divisions={10} position={[0, -1.25, 0]} />
					{/if}

					{#if preset === 'configurator'}
						<Group name="HeroGroup" autoRotate>
							<Mesh
								name="CoreOrb"
								geometry="icosahedron"
								color="#38bdf8"
								shader={HOLOGRAM_SHADER}
							/>
							<Mesh
								name="OuterRing"
								geometry="torus"
								scale={1.45}
								color="#818cf8"
								shader={FRESNEL_SHIELD_SHADER}
							/>
						</Group>
					{:else if preset === 'physics'}
						<RigidBody
							name="DropSphere"
							geometry="sphere"
							position={[-0.9, 1.4, 0]}
							color="#38bdf8"
							restitution={0.86}
						/>
						<RigidBody
							name="DropBox"
							geometry="box"
							position={[0.9, 1.1, 0]}
							color="#f472b6"
							restitution={0.78}
						/>
					{:else}
						<InstancedMesh name="Bars" count={16} position={[0, -0.85, 0]} color="#38bdf8" />
						<Line name="Trend" points={vizCurve} color="#facc15" lineWidth={2.5} />
						<Text text="3D Data Viz Preset" position={[0, 1.9, 0]} />
					{/if}

					<Inspector bind:open={inspectorOpen} />
				</Stage>
			</div>

			<div class="flex min-w-0 flex-col gap-4">
				<Card variant="outline" padding="md" class="min-w-0">
					<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
						<span class="text-sm font-bold">Live Scene JSON</span>
						<div class="flex gap-1.5">
							<Button size="xs" variant="outline" color="neutral" onclick={syncFromStage}>
								Export JSON
							</Button>
							<Button size="xs" variant="soft" color="primary" onclick={applyToStage}>
								Apply JSON
							</Button>
						</div>
					</div>
					<textarea
						bind:value={sceneJson}
						rows={8}
						aria-label="Playground Scene JSON"
						placeholder="Click Export JSON to inspect or edit live node transforms..."
						class="w-full min-w-0 rounded-lg border border-neutral-200 bg-neutral-50 p-2 font-mono text-xs text-neutral-900 focus:border-primary-500 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
					></textarea>
					{#if jsonStatus}
						<p class="mt-1.5 text-[11px] text-neutral-500">{jsonStatus}</p>
					{/if}
				</Card>

				<div class="min-w-0">
					<CodeBlock code={generatedSnippet} language="svelte" filename="PlaygroundScene.svelte" />
				</div>
			</div>
		</div>
	</Container>
</section>
