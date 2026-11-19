import { createYaxaHook } from 'yaxa-svelte/seo';
import { siteConfig } from './site.config.js';

export const handle = createYaxaHook({
	config: siteConfig,
	sitemap: {
		config: siteConfig,
		staticRoutes: [
			{ loc: '/', priority: 1.0, changefreq: 'weekly' },
			{ loc: '/docs', priority: 0.9, changefreq: 'weekly' }
		]
	}
});
