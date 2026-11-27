import { createYaxaHook } from 'yaxa-svelte/seo';
import { siteConfig, sitemapRoutes } from './site.config.js';

export const handle = createYaxaHook({
	config: siteConfig,
	sitemap: {
		config: siteConfig,
		staticRoutes: sitemapRoutes
	}
});
