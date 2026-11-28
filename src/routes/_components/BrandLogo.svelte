<script lang="ts">
	interface Props {
		size?: 'sm' | 'md' | 'lg';
		showText?: boolean;
		class?: string;
	}

	let { size = 'md', showText = false, class: className = '' }: Props = $props();

	const uid = $props.id();
	const bgGradId = `sb-bg-${uid}`;
	const ribbonGradId = `sb-ribbon-${uid}`;

	let iconBoxClass = $derived(size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8');
</script>

<span class="inline-flex items-center gap-2.5 select-none {className}">
	<svg
		class="shrink-0 transition-transform duration-200 group-hover:scale-105 {iconBoxClass}"
		viewBox="0 0 64 64"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<defs>
			<linearGradient id={bgGradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
				<stop offset="0%" stop-color="#0f172a" />
				<stop offset="100%" stop-color="#070b14" />
			</linearGradient>
			<linearGradient
				id={ribbonGradId}
				x1="12"
				y1="48"
				x2="52"
				y2="16"
				gradientUnits="userSpaceOnUse"
			>
				<stop offset="0%" stop-color="#22d3ee" />
				<stop offset="55%" stop-color="#38bdf8" />
				<stop offset="100%" stop-color="#818cf8" />
			</linearGradient>
		</defs>

		<rect
			x="2"
			y="2"
			width="60"
			height="60"
			rx="14"
			fill="url(#{bgGradId})"
			stroke="#22d3ee"
			stroke-opacity="0.28"
			stroke-width="2"
		/>
		<polygon
			points="32,10 51,21 51,43 32,54 13,43 13,21"
			stroke="#38bdf8"
			stroke-opacity="0.4"
			stroke-width="2.2"
			stroke-linejoin="round"
		/>
		<path
			d="M32 10V32M32 32L51 43M32 32L13 43"
			stroke="#818cf8"
			stroke-opacity="0.35"
			stroke-width="1.75"
			stroke-linecap="round"
		/>
		<path
			d="M15 41C19 25 29 21 34 32C39 42 46 35 49 21"
			stroke="url(#{ribbonGradId})"
			stroke-width="5.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<circle cx="49" cy="21" r="3" fill="#22d3ee" />
	</svg>

	{#if showText}
		<span class="flex items-baseline gap-2">
			<span
				class="font-display text-base font-bold tracking-tight text-neutral-950 dark:text-white"
			>
				svelte-brush
			</span>
			<span
				class="rounded border border-primary-500/25 bg-primary-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-primary-600 uppercase dark:text-primary-400"
			>
				USSG
			</span>
		</span>
	{/if}
</span>
