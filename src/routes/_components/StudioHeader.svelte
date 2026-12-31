<script lang="ts">
	import { resolve } from '$app/paths';
	import { Badge, Button, Container, Icon, Kbd, Link, theme } from 'yaxa-svelte';
	import { siteConfig } from '../../site.config.js';
	import BrandLogo from './BrandLogo.svelte';

	interface Props {
		onOpenCommand?: () => void;
	}

	let { onOpenCommand }: Props = $props();

	let mobileOpen = $state(false);
	let scrolled = $state(false);
</script>

<svelte:window
	onscroll={() => {
		if (typeof window !== 'undefined') {
			scrolled = window.scrollY > 12;
		}
	}}
/>

<header
	class="sticky top-0 z-40 w-full border-b transition-colors duration-200 {scrolled
		? 'border-neutral-200/80 bg-white/90 shadow-xs backdrop-blur-md dark:border-neutral-800/80 dark:bg-[#070b14]/92'
		: 'border-neutral-200/40 bg-white/75 backdrop-blur-md dark:border-neutral-800/50 dark:bg-[#070b14]/75'}"
>
	<Container size="2xl">
		<div class="flex h-16 items-center justify-between gap-4">
			<div class="flex min-w-0 items-center gap-4 xl:gap-6">
				<a
					href={resolve('/')}
					class="group flex shrink-0 items-center gap-2 whitespace-nowrap transition-opacity hover:opacity-90"
				>
					<BrandLogo size="sm" showText />
				</a>

				<div class="hidden shrink-0 items-center gap-2 sm:flex">
					<Badge size="xs" variant="soft" color="primary">v{siteConfig.version}</Badge>
				</div>

				<nav aria-label="Primary navigation" class="hidden items-center gap-0.5 xl:flex">
					{#each siteConfig.nav ?? [] as item (item.href)}
						<Link
							href={item.href}
							class="rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap 2xl:px-2.5 2xl:text-sm"
							inactiveClass="text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white"
							activeClass="text-primary-600 dark:text-primary-400 font-semibold"
						>
							{item.label}
						</Link>
					{/each}
				</nav>
			</div>

			<div class="flex items-center gap-2">
				{#if onOpenCommand}
					<button
						type="button"
						onclick={onOpenCommand}
						aria-label="Open command palette"
						class="hidden items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50/80 px-2.5 py-1.5 text-xs text-neutral-500 transition-colors hover:border-primary-500/40 hover:text-neutral-900 md:inline-flex dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-400 dark:hover:text-white"
					>
						<svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
							<circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" />
							<path
								d="m20 20-3.5-3.5"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
							/>
						</svg>
						<span>Search</span>
						<span class="inline-flex items-center gap-0.5">
							<Kbd size="xs">⌘</Kbd>
							<Kbd size="xs">K</Kbd>
						</span>
					</button>
				{/if}

				{#if siteConfig.socials?.github}
					<Button
						variant="ghost"
						size="xs"
						color="neutral"
						href={siteConfig.socials.github}
						target="_blank"
						rel="noopener noreferrer"
						aria-label="GitHub repository"
					>
						<svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path
								d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
							/>
						</svg>
					</Button>
				{/if}

				<button
					type="button"
					onclick={() => theme.toggle()}
					aria-label="Toggle color mode"
					class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200/80 text-neutral-600 transition-colors hover:border-primary-500/40 hover:text-neutral-950 dark:border-neutral-800 dark:text-neutral-300 dark:hover:text-white"
				>
					{#if theme.resolvedTheme === 'dark'}
						<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
							<circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2" />
							<path
								d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
							/>
						</svg>
					{:else}
						<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
							<path
								d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					{/if}
				</button>

				<button
					type="button"
					onclick={() => (mobileOpen = !mobileOpen)}
					aria-label="Toggle navigation menu"
					aria-expanded={mobileOpen}
					class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200/80 text-neutral-700 xl:hidden dark:border-neutral-800 dark:text-neutral-200"
				>
					<Icon name={mobileOpen ? 'cross' : 'bars-3'} size="sm" />
				</button>
			</div>
		</div>

		{#if mobileOpen}
			<nav
				aria-label="Mobile navigation"
				class="border-t border-neutral-200/70 py-3 xl:hidden dark:border-neutral-800/70"
			>
				<div class="flex flex-col gap-1">
					{#each siteConfig.nav ?? [] as item (item.href)}
						<Link
							href={item.href}
							onclick={() => (mobileOpen = false)}
							class="rounded-md px-3 py-2 text-sm font-medium"
							inactiveClass="text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900"
							activeClass="text-primary-600 dark:text-primary-400 font-semibold"
						>
							{item.label}
						</Link>
					{/each}
				</div>
			</nav>
		{/if}
	</Container>
</header>
