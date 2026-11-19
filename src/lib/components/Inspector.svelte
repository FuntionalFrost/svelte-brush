<script module lang="ts">
	export interface InspectorProps {
		open?: boolean;
		position?: 'right' | 'left';
		class?: string;
	}
</script>

<script lang="ts">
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
	<button
		type="button"
		class="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-neutral-950/85 px-2.5 py-1.5 text-xs font-medium text-neutral-100 backdrop-blur-md transition-colors hover:bg-neutral-900"
		onclick={() => (open = !open)}
	>
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="0 0 20 20"
			fill="currentColor"
			class="h-3.5 w-3.5 text-orange-400"
			aria-hidden="true"
		>
			<path
				d="M17 4.25a.75.75 0 0 1-.75.75H11.5v.75a.75.75 0 0 1-1.5 0V3.5a.75.75 0 0 1 1.5 0v.75h4.75a.75.75 0 0 1 .75.75Zm-8.5 0a.75.75 0 0 1-.75.75H3.75a.75.75 0 0 1 0-1.5h4a.75.75 0 0 1 .75.75ZM17 10a.75.75 0 0 1-.75.75H7.5v.75a.75.75 0 0 1-1.5 0V9.25a.75.75 0 0 1 1.5 0V10h8.75a.75.75 0 0 1 .75.75Zm-12.5 0a.75.75 0 0 1-.75.75h-.01a.75.75 0 0 1 0-1.5h.01a.75.75 0 0 1 .75.75ZM17 15.75a.75.75 0 0 1-.75.75h-2.75v.75a.75.75 0 0 1-1.5 0V15a.75.75 0 0 1 1.5 0v.75h2.75a.75.75 0 0 1 .75.75Zm-6.5 0a.75.75 0 0 1-.75.75h-6a.75.75 0 0 1 0-1.5h6a.75.75 0 0 1 .75.75Z"
			/>
		</svg>
		{open ? 'Hide Inspector' : 'Inspector'}
	</button>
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
				<div class="font-mono text-sm font-bold text-orange-400">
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
				<span
					class="rounded-full px-2 py-0.5 text-[10px] font-medium {stage.telemetry.sharedGpuDevice
						? 'bg-emerald-500/20 text-emerald-300'
						: 'bg-white/10 text-neutral-300'}"
				>
					{stage.telemetry.sharedGpuDevice ? 'Shared GPUDevice' : 'WebGL2'}
				</span>
			</div>

			<div class="max-h-24 space-y-1 overflow-y-auto pr-1">
				{#each nodeList as node (node.id)}
					{@const active = stage.selectedNodeId === node.id}
					<button
						type="button"
						onclick={() => (stage.selectedNodeId = node.id)}
						class="flex w-full items-center justify-between rounded-md px-2 py-1 text-left transition-colors {active
							? 'bg-orange-500/20 text-white ring-1 ring-orange-500/50'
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
					<div class="min-w-0">
						<div class="truncate font-semibold text-white">{selectedNode.name}</div>
						<div class="font-mono text-[10px] text-neutral-400">
							{selectedNode.type} · {selectedNode.resourceCount} GPU handles
						</div>
					</div>
					<button
						type="button"
						aria-label="Dispose node"
						class="shrink-0 rounded-md p-1.5 text-rose-400 transition-colors hover:bg-rose-500/15"
						onclick={() => stage.unregisterNode(selectedNode.id)}
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							viewBox="0 0 20 20"
							fill="currentColor"
							class="h-3.5 w-3.5"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 1 0 .23 1.482l.149-.022.841 10.518A2.75 2.75 0 0 0 7.596 19h4.807a2.75 2.75 0 0 0 2.742-2.53l.841-10.52.149.023a.75.75 0 0 0 .23-1.482A41.03 41.03 0 0 0 14 4.193V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4ZM8.58 7.72a.75.75 0 0 0-1.5.06l.3 7.5a.75.75 0 1 0 1.5-.06l-.3-7.5Zm4.34.06a.75.75 0 1 0-1.5-.06l-.3 7.5a.75.75 0 1 0 1.5.06l.3-7.5Z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>
				</div>

				{#if selectedNode.type === 'mesh' || selectedNode.type === 'rigidbody' || selectedNode.type === 'asset' || selectedNode.type === 'text' || selectedNode.type === 'proxy' || selectedNode.type === 'group'}
					<div class="space-y-1.5">
						<div>
							<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
								<span>Position X</span>
								<span class="font-mono text-neutral-400">{posX.toFixed(2)}</span>
							</div>
							<input
								type="range"
								min={-3}
								max={3}
								step={0.1}
								aria-label="Position X"
								value={posX}
								oninput={(e) => updateAxis(0, Number(e.currentTarget.value))}
								class="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-orange-500"
							/>
						</div>

						<div>
							<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
								<span>Position Y</span>
								<span class="font-mono text-neutral-400">{posY.toFixed(2)}</span>
							</div>
							<input
								type="range"
								min={-2}
								max={2.5}
								step={0.1}
								aria-label="Position Y"
								value={posY}
								oninput={(e) => updateAxis(1, Number(e.currentTarget.value))}
								class="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-orange-500"
							/>
						</div>

						<div>
							<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
								<span>Position Z</span>
								<span class="font-mono text-neutral-400">{posZ.toFixed(2)}</span>
							</div>
							<input
								type="range"
								min={-3}
								max={3}
								step={0.1}
								aria-label="Position Z"
								value={posZ}
								oninput={(e) => updateAxis(2, Number(e.currentTarget.value))}
								class="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-orange-500"
							/>
						</div>

						<div class="grid grid-cols-2 gap-2.5 pt-0.5">
							<div>
								<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
									<span>Scale</span>
									<span class="font-mono text-neutral-400">{scaleUniform.toFixed(2)}x</span>
								</div>
								<input
									type="range"
									min={0.35}
									max={2.2}
									step={0.05}
									aria-label="Uniform Scale"
									value={scaleUniform}
									oninput={(e) => {
										const v = Number(e.currentTarget.value);
										stage.updateNodeProps(selectedNode.id, { scale: [v, v, v] });
									}}
									class="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-orange-500"
								/>
							</div>

							<div>
								<div class="mb-0.5 flex justify-between text-[11px] text-neutral-300">
									<span>Spin</span>
									<span class="font-mono text-neutral-400">{rotSpeed.toFixed(2)}</span>
								</div>
								<input
									type="range"
									min={0}
									max={3}
									step={0.1}
									aria-label="Rotation Speed"
									value={rotSpeed}
									oninput={(e) => {
										const v = Number(e.currentTarget.value);
										stage.updateNodeProps(selectedNode.id, {
											rotationSpeed: v,
											autoRotate: v > 0
										});
									}}
									class="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-orange-500"
								/>
							</div>
						</div>
					</div>
				{/if}

				<div class="grid grid-cols-2 gap-2 pt-0.5">
					<div class="flex items-center justify-between rounded-md bg-white/5 px-2 py-1">
						<span class="text-[11px] text-neutral-300">Wire</span>
						<button
							type="button"
							role="switch"
							aria-label="Toggle wireframe"
							aria-checked={Boolean(selectedNode.props.wireframe)}
							onclick={() =>
								stage.updateNodeProps(selectedNode.id, {
									wireframe: !selectedNode.props.wireframe
								})}
							class="relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full transition-colors {selectedNode
								.props.wireframe
								? 'bg-orange-500'
								: 'bg-white/20'}"
						>
							<span
								class="inline-block h-3 w-3 rounded-full bg-white transition-transform {selectedNode
									.props.wireframe
									? 'translate-x-3.5'
									: 'translate-x-0.5'}"
							></span>
						</button>
					</div>

					<div class="flex items-center justify-between rounded-md bg-white/5 px-2 py-1">
						<span class="text-[11px] text-neutral-300">Visible</span>
						<button
							type="button"
							role="switch"
							aria-label="Toggle visibility"
							aria-checked={selectedNode.props.visible !== false}
							onclick={() =>
								stage.updateNodeProps(selectedNode.id, {
									visible: selectedNode.props.visible === false
								})}
							class="relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full transition-colors {selectedNode
								.props.visible !== false
								? 'bg-emerald-500'
								: 'bg-white/20'}"
						>
							<span
								class="inline-block h-3 w-3 rounded-full bg-white transition-transform {selectedNode
									.props.visible !== false
									? 'translate-x-3.5'
									: 'translate-x-0.5'}"
							></span>
						</button>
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
									? 'border-white ring-2 ring-orange-400'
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
				<button
					type="button"
					class="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/18 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/28"
					onclick={() => stage.physics.applyImpulseAll(stage.nodes.values())}
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 20 20"
						fill="currentColor"
						class="h-3.5 w-3.5"
						aria-hidden="true"
					>
						<path
							d="M11.983 1.907a.75.75 0 0 0-1.292-.657l-8.5 9.5A.75.75 0 0 0 2.75 12h6.572l-1.305 6.093a.75.75 0 0 0 1.292.657l8.5-9.5A.75.75 0 0 0 17.25 8h-6.572l1.305-6.093Z"
						/>
					</svg>
					Impulse RigidBodies ({stage.physics.collisionCount} hits)
				</button>
			{/if}
			<button
				type="button"
				class="flex w-full items-center justify-center gap-1.5 rounded-lg bg-orange-500/18 px-2.5 py-1.5 text-xs font-medium text-orange-300 transition-colors hover:bg-orange-500/28"
				onclick={() => stage.simulateHmrCycle()}
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					viewBox="0 0 20 20"
					fill="currentColor"
					class="h-3.5 w-3.5"
					aria-hidden="true"
				>
					<path
						fill-rule="evenodd"
						d="M15.312 11.424a5.5 5.5 0 0 1-9.201 2.466l-.312-.311h2.433a.75.75 0 0 0 0-1.5H3.989a.75.75 0 0 0-.75.75v4.242a.75.75 0 0 0 1.5 0v-2.43l.31.31a7 7 0 0 0 11.712-3.138.75.75 0 0 0-1.449-.39Zm1.23-3.723a.75.75 0 0 0 .219-.53V2.929a.75.75 0 0 0-1.5 0V5.36l-.31-.31A7 7 0 0 0 3.239 8.188a.75.75 0 1 0 1.448.389A5.5 5.5 0 0 1 13.89 6.11l.311.31h-2.432a.75.75 0 0 0 0 1.5h4.243a.75.75 0 0 0 .53-.219Z"
						clip-rule="evenodd"
					/>
				</svg>
				Simulate Zero-Leak HMR ({stage.registry.hmrReloadCount})
			</button>
		</div>
	</aside>
{/if}
