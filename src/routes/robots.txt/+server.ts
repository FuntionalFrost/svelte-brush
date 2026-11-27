import { createRobotsHandler } from 'yaxa-svelte/seo';
import { siteConfig } from '../../site.config.js';
import type { RequestHandler } from './$types';

export const prerender = true;

const handler = createRobotsHandler({ config: siteConfig, isProduction: true });

export const GET: RequestHandler = (event) => handler(event);
