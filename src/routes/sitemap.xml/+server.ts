import { createSitemapHandler } from 'yaxa-svelte/seo';
import { siteConfig, sitemapRoutes } from '../../site.config.js';
import type { RequestHandler } from './$types';

export const prerender = true;

const handler = createSitemapHandler({
	config: siteConfig,
	staticRoutes: sitemapRoutes
});

export const GET: RequestHandler = (event) => handler(event);
