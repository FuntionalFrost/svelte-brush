import { createManifestHandler } from 'yaxa-svelte/seo';
import { siteConfig } from '../../site.config.js';
import type { RequestHandler } from './$types';

export const prerender = true;

const handler = createManifestHandler({ config: siteConfig });

export const GET: RequestHandler = (event) => handler(event);
