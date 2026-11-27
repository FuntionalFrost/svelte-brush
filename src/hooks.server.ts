import { createYaxaHook } from 'yaxa-svelte/seo';
import { siteConfig, sitemapRoutes } from './site.config.js';

const PRERENDERED_SEO_ROUTES = new Set([
	'/sitemap.xml',
	'/robots.txt',
	'/llms.txt',
	'/site.webmanifest'
]);

const yaxaHandle = createYaxaHook({
	config: siteConfig,
	sitemap: {
		config: siteConfig,
		staticRoutes: sitemapRoutes
	}
});

export const handle: typeof yaxaHandle = ({ event, resolve }) => {
	// Let explicit prerendered +server.ts endpoints handle themselves so SvelteKit tracks route IDs
	if (event.route?.id && PRERENDERED_SEO_ROUTES.has(event.route.id)) {
		return resolve(event);
	}
	return yaxaHandle({ event, resolve });
};
