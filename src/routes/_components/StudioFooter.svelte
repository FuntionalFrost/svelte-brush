<script lang="ts">
	import { resolve } from '$app/paths';
	import { Badge, Container, Link } from 'yaxa-svelte';
	import { siteConfig } from '../../site.config.js';
	import BrandLogo from './BrandLogo.svelte';

	const currentYear = new Date().getFullYear();

	const resourceLinks = [
		{ label: 'API Reference', href: '/docs' },
		{ label: 'GitHub Repository', href: siteConfig.socials?.github ?? '#', external: true },
		{ label: 'npm Package', href: siteConfig.socials?.npm ?? '#', external: true },
		{ label: 'sitemap.xml', href: '/sitemap.xml' },
		{ label: 'llms.txt', href: '/llms.txt' }
	];
</script>

<footer
	class="border-t border-neutral-200/80 bg-white/70 dark:border-neutral-800/80 dark:bg-[#050811]"
>
	<Container size="2xl">
		<div class="grid gap-10 py-12 md:grid-cols-4">
			<div class="space-y-4 md:col-span-2">
				<div class="flex flex-wrap items-center gap-3">
					<a href={resolve('/')} class="group inline-flex items-center">
						<BrandLogo size="sm" showText />
					</a>
					<Badge size="xs" variant="soft" color="primary">MIT Open-Source</Badge>
				</div>
				<p class="max-w-md text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
					{siteConfig.description}
				</p>
				<div class="flex flex-wrap items-center gap-2 font-mono text-[11px] text-neutral-500">
					<span>Babylon 9.0+</span>
					<span>·</span>
					<span>PixiJS v8.23+</span>
					<span>·</span>
					<span>Three.js WebGPU</span>
				</div>
			</div>

			<div class="space-y-3">
				<div
					class="text-xs font-semibold tracking-wider text-neutral-900 uppercase dark:text-white"
				>
					Studio Sections
				</div>
				<ul class="space-y-2 text-xs text-neutral-600 dark:text-neutral-400">
					{#each siteConfig.nav ?? [] as item (item.href)}
						<li>
							<Link
								href={item.href}
								inactiveClass="text-neutral-600 dark:text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400"
								activeClass="text-primary-600 dark:text-primary-400 font-medium"
							>
								{item.label}
							</Link>
						</li>
					{/each}
				</ul>
			</div>

			<div class="space-y-3">
				<div
					class="text-xs font-semibold tracking-wider text-neutral-900 uppercase dark:text-white"
				>
					Resources
				</div>
				<ul class="space-y-2 text-xs text-neutral-600 dark:text-neutral-400">
					{#each resourceLinks as link (link.label)}
						<li>
							<Link
								href={link.href}
								external={link.external}
								inactiveClass="text-neutral-600 dark:text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400"
								activeClass="text-primary-600 dark:text-primary-400 font-medium"
							>
								{link.label}
							</Link>
						</li>
					{/each}
				</ul>
			</div>
		</div>

		<div
			class="flex flex-col items-start justify-between gap-2 border-t border-neutral-200/70 py-6 text-xs text-neutral-500 sm:flex-row sm:items-center dark:border-neutral-800/80"
		>
			<span>© {currentYear} svelte-brush (USSG). MIT License.</span>
			<span class="font-mono text-[11px]">Built with Svelte 5 Runes &amp; SvelteKit 3</span>
		</div>
	</Container>
</footer>
