<script module lang="ts">
	export interface PostProcessProps {
		bloom?: boolean;
		bloomThreshold?: number;
		bloomIntensity?: number;
		vignette?: boolean;
		fxaa?: boolean;
		exposure?: number;
		visible?: boolean;
		name?: string;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		bloom = true,
		bloomThreshold = 0.75,
		bloomIntensity = 0.45,
		vignette = false,
		fxaa = true,
		exposure = 1,
		visible = true,
		name = 'PostProcess'
	}: PostProcessProps = $props();

	attachSceneNode(() => ({
		type: 'postprocess',
		name,
		props: {
			bloom,
			bloomThreshold,
			bloomIntensity,
			vignette,
			fxaa,
			exposure,
			visible
		}
	}));
</script>
