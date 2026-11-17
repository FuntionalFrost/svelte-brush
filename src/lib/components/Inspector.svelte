<script module lang="ts">
	export interface InspectorProps {
		open?: boolean;
		position?: 'right' | 'left';
		class?: string;
	}
</script>

<script lang="ts">
	import { Badge, Button, Icon, Slider, Switch } from 'yaxa-svelte';
	import { useStage } from '../core/context.svelte.js';
	import type { Vec3 } from '../core/types.js';

	let {
		open = $bindable(true),
		position = 'right',
		class: className = ''
	}: InspectorProps = $props();

	const stage = useStage();

	let nodeList = $derived(Array.from(stage.nodes.values()));
	let selectedNode = $derived(
		stage.selectedNodeId ? (stage.nodes.get(stage.selectedNodeId) ?? null) : null
	);

	let posX = $derived(selectedNode?.props.position?.[0] ?? 0);
	let posY = $derived(selectedNode?.props.position?.[1] ?? 0);
	let posZ = $derived(selectedNode?.props.position?.[2] ?? 0);
	let scaleUniform = $derived(
		Array.isArray(selectedNode?.props.scale)
			? selectedNode.props.scale[0]
			: typeof selectedNode?.props.scale === 'number'
				? selectedNode.props.scale
				: 1
	);
	let rotSpeed = $derived(selectedNode?.props.rotationSpeed ?? 0.65);

	const colorSwatches = ['#ff6b35', '#38bdf8', '#a855f7', '#10b981', '#f43f5e', '#facc15'];

	function updateAxis(axis: 0 | 1 | 2, val: number) {
		if (!selectedNode) return;
		const prev: Vec3 = selectedNode.props.position ?? [0, 0, 0];
		const next: Vec3 = [...prev] as Vec3;
		next[axis] = Number(val.toFixed(2));
		stage.updateNodeProps(selectedNode.id, { position: next });
	}
</script>

<!-- Toggle Button -->
<div
	class="pointer-events-auto absolute top-3 {position === 'right'
		? 'right-3'
		: 'left-3'} z-30 flex items-center gap-2"
>
	<Button
		size="xs"
		variant="outline"
		color="neutral"
		class="border-white/15 bg-neutral-950/85 text-neutral-100 backdrop-blur-md hover:bg-neutral-900"
		onclick={() => (open = !open)}
	>
		<Icon name="sliders" size="xs" class="mr-1.5 text-primary-400" />
		{open ? 'Hide Inspector' : 'Inspector'}
	</Button>
</div>

{#if open}
	<aside
		class="pointer-events-auto absolute top-12 bottom-3 {position === 'right'
			? 'right-3'
			: 'left-3'} z-20 flex w-72 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border border-white/12 bg-neutral-950/88 text-xs text-neutral-100 shadow-2xl backdrop-blur-xl {className}"
		aria-label="Universal Scene Graph Inspector"
	>
		<!-- Telemetry Grid -->
		<div class="grid grid-cols-3 gap-1.5 border-b border-white/10 p-2.5">
			<div class="rounded-lg bg-white/5 px-2 py-1.5">
				<div class="text-[10px] text-neutral-400">FPS</div>
				<div class="font-mono text-sm font-bold text-emerald-400">{stage.telemetry.fps}</div>
			</div>
			<div class="rounded-lg bg-white/5 px-2 py-1.5">
				<div class="text-[10px] text-neutral-400">Draws</div>
				<div class="font-mono text-sm font-bold text-sky-400">{stage.telemetry.drawCalls}</div>
			</div>
			<div class="rounded-lg bg-white/5 px-2 py-1.5">
				<div class="text-[10px] text-neutral-400">Disposed</div>
				<div class="font-mono text-sm font-bold text-primary-400">
					{stage.registry.disposedCount}
				</div>
			</div>
		</div>

		<!-- Scene Graph Hierarchy -->
		<div class="border-b border-white/10 px-3 py-2">
			<div class="mb-1.5 flex items-center justify-between">
				<span class="text-[10px] font-semibold tracking-wider text-neutral-400 uppercase">
					Scene Tree ({nodeList.length})
				</span>
				<Badge
					size="xs"
					variant="soft"
					color={stage.telemetry.sharedGpuDevice ? 'success' : 'neutral'}
				>
					{stage.telemetry.sharedGpuDevice ? 'Shared GPUDevice' : 'WebGL2'}
				</Badge>
			</div>

			<div class="max-h-24 space-y-1 overflow-y-auto pr-1">
				{#each nodeList as node (node.id)}
					{@const active = stage.selectedNodeId === node.id}
					<button
						type="button"
						onclick={() => (stage.selectedNodeId = node.id)}
						class="flex w-full items-center justify-between rounded-md px-2 py-1 text-left transition-colors {active
							? 'bg-primary-500/20 text-white ring-1 ring-primary-500/50'
							: 'text-neutral-300 hover:bg-white/5'}"
					>
						<span class="flex min-w-0 items-center gap-1.5 truncate">
							{#if node.parentId}
								<span class="text-neutral-500">└</span>
							{/if}
							<span class="truncate font-medium">{node.name}</span>
						</span>
						<span
							class="ml-1 shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-neutral-300 uppercase"
						>
							{node.engine}
						</span>
					</button>
				{/each}
			</div>
		</div>

		<!-- Selected Node Live Props -->
		<div class="flex-1 space-y-2 overflow-y-auto p-2.5">
			{#if selectedNode}
				<div class="flex items-center justify-between">
					<div>
						<div class="font-semibold text-white">{selectedNode.name}</div>
						<div class="font-mono text-[10px] text-neutral-400">
							{selectedNode.type} · {selectedNode.resourceCount} GPU handles
						</div>
					</div>
					<Button
						size="xs"
						variant="ghost"
						color="error"
						aria-label="Dispose node"
						onclick={() => stage.unregisterNode(selectedNode.id)}
					>
						<Icon name="trash" size="xs" />
					</Button>
				</div>

				{#if selectedNode.type === 'mesh' || selectedNode.type === 'rigidbody' || selectedNode.type === 'proxy' || selectedNode.type === 'group'}
					<div class="space-y-1.5">
						<div>
							<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
								<span>Position X</span>
								<span class="font-mono text-neutral-400">{posX.toFixed(2)}</span>
							</div>
							<Slider
								min={-3}
								max={3}
								step={0.1}
								aria-label="Position X"
								bind:value={() => posX, (v) => updateAxis(0, v)}
							/>
						</div>

						<div>
							<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
								<span>Position Y</span>
								<span class="font-mono text-neutral-400">{posY.toFixed(2)}</span>
							</div>
							<Slider
								min={-2}
								max={2.5}
								step={0.1}
								aria-label="Position Y"
								bind:value={() => posY, (v) => updateAxis(1, v)}
							/>
						</div>

						<div>
							<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
								<span>Position Z</span>
								<span class="font-mono text-neutral-400">{posZ.toFixed(2)}</span>
							</div>
							<Slider
								min={-3}
								max={3}
								step={0.1}
								aria-label="Position Z"
								bind:value={() => posZ, (v) => updateAxis(2, v)}
							/>
						</div>

						<div class="grid grid-cols-2 gap-2.5 pt-0.5">
							<div>
								<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
									<span>Scale</span>
									<span class="font-mono text-neutral-400">{scaleUniform.toFixed(2)}x</span>
								</div>
								<Slider
									min={0.35}
									max={2.2}
									step={0.05}
									aria-label="Uniform Scale"
									bind:value={
										() => scaleUniform,
										(v) => stage.updateNodeProps(selectedNode.id, { scale: [v, v, v] })
									}
								/>
							</div>

							<div>
								<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
									<span>Spin</span>
									<span class="font-mono text-neutral-400">{rotSpeed.toFixed(2)}</span>
								</div>
								<Slider
									min={0}
									max={3}
									step={0.1}
									aria-label="Rotation Speed"
									bind:value={
										() => rotSpeed,
										(v) =>
											stage.updateNodeProps(selectedNode.id, {
												rotationSpeed: v,
												autoRotate: v > 0
											})
									}
								/>
							</div>
						</div>
					</div>
				{/if}

				<div class="grid grid-cols-2 gap-2 pt-0.5">
					<div class="flex items-center justify-between rounded-md bg-white/5 px-2 py-1">
						<span class="text-[11px] text-neutral-300">Wire</span>
						<Switch
							size="sm"
							aria-label="Toggle wireframe"
							bind:checked={
								() => Boolean(selectedNode.props.wireframe),
								(v) => stage.updateNodeProps(selectedNode.id, { wireframe: v })
							}
						/>
					</div>

					<div class="flex items-center justify-between rounded-md bg-white/5 px-2 py-1">
						<span class="text-[11px] text-neutral-300">Visible</span>
						<Switch
							size="sm"
							aria-label="Toggle visibility"
							bind:checked={
								() => selectedNode.props.visible !== false,
								(v) => stage.updateNodeProps(selectedNode.id, { visible: v })
							}
						/>
					</div>
				</div>

				<!-- Color Swatches -->
				<div>
					<div class="mb-1 text-[11px] text-neutral-400">Albedo / Tint</div>
					<div class="flex flex-wrap gap-1.5">
						{#each colorSwatches as hex (hex)}
							<button
								type="button"
								aria-label="Set color {hex}"
								onclick={() => stage.updateNodeProps(selectedNode.id, { color: hex })}
								class="h-5 w-5 rounded-full border transition-transform hover:scale-110 {selectedNode
									.props.color === hex
									? 'border-white ring-2 ring-primary-400'
									: 'border-white/25'}"
								style="background-color: {hex};"
							></button>
						{/each}
					</div>
				</div>
			{:else}
				<p class="py-4 text-center text-neutral-400">
					Click a mesh, 2D sprite, or tree node to inspect live props.
				</p>
			{/if}
		</div>

		<!-- HMR & Physics Test Actions -->
		<div class="space-y-1.5 border-t border-white/10 p-2.5">
			{#if stage.physics.rigidBodiesCount > 0}
				<Button
					size="xs"
					variant="soft"
					color="success"
					class="w-full justify-center"
					onclick={() => stage.physics.applyImpulseAll(stage.nodes.values())}
				>
					<Icon name="bolt" size="xs" class="mr-1.5" />
					Impulse RigidBodies ({stage.physics.collisionCount} hits)
				</Button>
			{/if}
			<Button
				size="xs"
				variant="soft"
				color="primary"
				class="w-full justify-center"
				onclick={() => stage.simulateHmrCycle()}
			>
				<Icon name="refresh-cw" size="xs" class="mr-1.5" />
				Simulate Zero-Leak HMR ({stage.registry.hmrReloadCount})
			</Button>
		</div>
	</aside>
{/if}
