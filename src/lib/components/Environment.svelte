<script module lang="ts">
	import type { EnvironmentPreset, ToneMappingMode } from '../core/types.js';

	export interface EnvironmentProps {
		preset?: EnvironmentPreset;
		url?: string;
		intensity?: number;
		background?: boolean;
		toneMapping?: ToneMappingMode;
		exposure?: number;
		visible?: boolean;
		name?: string;
	}
</script>

<script lang="ts">
	import { attachSceneNode } from '../core/context.svelte.js';

	let {
		preset = 'studio',
		url,
		intensity = 1,
		background = false,
		toneMapping = 'aces',
		exposure = 1,
		visible = true,
		name = 'Environment'
	}: EnvironmentProps = $props();

	attachSceneNode(() => ({
		type: 'environment',
		name,
		props: {
			envPreset: preset,
			envUrl: url,
			envIntensity: intensity,
			envBackground: background,
			toneMapping,
			exposure,
			visible
		}
	}));
</script>
