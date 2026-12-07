<script lang="ts">
	import {
		Stage,
		Camera,
		Light,
		Group,
		Mesh,
		InstancedMesh,
		RigidBody,
		Joint,
		Text,
		Html,
		Inspector,
		babylonAdapter,
		pixiAdapter,
		threeAdapter,
		HOLOGRAM_SHADER,
		type RenderAdapter,
		type USSGPointerEvent
	} from 'svelte-brush';

	let { data } = $props();

	let engine = $state<'babylon' | 'three' | 'pixi'>('babylon');
	let backend = $state<'auto' | 'webgpu' | 'webgl2'>('auto');
	let gravity = $state(true);
	let showInspector = $state(true);
	let probePos = $state<[number, number, number]>([-1.8, 1.1, 0]);

	const adapters: Record<'babylon' | 'three' | 'pixi', RenderAdapter> = {
		babylon: babylonAdapter,
		three: threeAdapter,
		pixi: pixiAdapter
	};
</script>

<svelte:head>
	<title>{data.title}</title>
</svelte:head>

<div class="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
	<header class="flex flex-wrap items-center justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold tracking-tight">svelte-brush Starter</h1>
			<p class="text-sm text-slate-400">
				Universal Svelte Scene Graph (USSG) across Babylon.js 9, PixiJS v8, and Three.js · SSR
				nodes:
				{data.ssr.nodeCount}
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			{#each ['babylon', 'three', 'pixi'] as const as item (item)}
				<button
					type="button"
					onclick={() => (engine = item)}
					class="rounded-md border px-3 py-1.5 text-sm font-medium capitalize transition {engine ===
					item
						? 'border-sky-400 bg-sky-500/20 text-sky-200'
						: 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'}"
				>
					{item}
				</button>
			{/each}

			<button
				type="button"
				onclick={() => (gravity = !gravity)}
				class="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500"
			>
				Gravity: {gravity ? 'ON' : 'OFF'}
			</button>

			<button
				type="button"
				onclick={() => (showInspector = !showInspector)}
				class="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500"
			>
				Inspector
			</button>
		</div>
	</header>

	<Stage
		adapter={adapters[engine]}
		{backend}
		height={540}
		interactiveOrbit
		physics={{ enabled: true, gravity: gravity ? [0, -9.81, 0] : [0, 0, 0], restitution: 0.78 }}
	>
		<Camera type="orbit" position={[0, 2.2, 6]} target={[0, 0.3, 0]} fov={46} />
		<Light type="directional" position={[4, 6, 4]} intensity={1.6} color="#ffffff" />

		<Group name="HeroCluster" position={[0, 0.4, 0]}>
			<RigidBody
				name="CoreBody"
				geometry="sphere"
				color="#38bdf8"
				shader={HOLOGRAM_SHADER}
				bodyType="dynamic"
				mass={1.4}
				restitution={0.7}
			/>
			<Mesh
				name="OrbitRing"
				geometry="torus"
				position={[0, 0, 0]}
				scale={[1.4, 1.4, 1.4]}
				color="#818cf8"
				metalness={0.8}
				roughness={0.25}
			/>
		</Group>

		<RigidBody
			name="AnchorPost"
			geometry="box"
			bodyType="fixed"
			position={[2.2, 1.5, 0]}
			scale={[0.45, 0.45, 0.45]}
			color="#f59e0b"
		/>
		<RigidBody
			name="PendulumBob"
			geometry="icosahedron"
			position={[2.8, 0.2, 0]}
			scale={[0.6, 0.6, 0.6]}
			color="#f472b6"
			bodyType="dynamic"
			mass={1}
		/>
		<Joint bodyA="AnchorPost" bodyB="PendulumBob" type="distance" restLength={1.4} />

		<Text
			name="HudTitle"
			text="USSG Live Scene"
			position={[0, 2.1, 0]}
			fontSize={22}
			color="#e2e8f0"
		/>

		<InstancedMesh
			name="StarterRing"
			geometry="box"
			count={16}
			position={[0, -0.9, 0]}
			color="#38bdf8"
		/>
		<Mesh
			name="DragProbe"
			geometry="sphere"
			position={probePos}
			scale={0.35}
			color="#facc15"
			autoRotate={false}
			ondrag={(e: USSGPointerEvent) => (probePos = e.point)}
		>
			<Html position={[0, 0.6, 0]} center>
				<span class="rounded bg-slate-900/90 px-2 py-0.5 text-[10px] text-amber-300">
					Drag Probe
				</span>
			</Html>
		</Mesh>

		{#if showInspector}
			<Inspector bind:open={showInspector} position="right" />
		{/if}
	</Stage>
</div>
