import { serializeSceneForSSR } from 'svelte-brush';

export const prerender = true;

export function load() {
	const ssr = serializeSceneForSSR([
		{ id: 'cam', type: 'camera', name: 'MainCamera', engine: 'babylon', position: [0, 2, 6] },
		{ id: 'hero', type: 'mesh', name: 'CoreSphere', engine: 'babylon', position: [0, 0, 0] }
	]);

	return {
		title: 'svelte-brush Starter',
		ssr
	};
}
