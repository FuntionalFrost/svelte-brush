<script module lang="ts">
	import type { Vec3 } from '../core/types.js';

	export interface AudioProps {
		url?: string;
		position?: Vec3;
		spatial?: boolean;
		loop?: boolean;
		autoplay?: boolean;
		playing?: boolean;
		volume?: number;
		refDistance?: number;
		maxDistance?: number;
		name?: string;
	}
</script>

<script lang="ts">
	import { attachSceneNode, useStage, useTick } from '../core/context.svelte.js';

	let {
		url,
		position = [0, 0, 0],
		spatial = true,
		loop = false,
		autoplay = false,
		playing = false,
		volume = 0.6,
		refDistance = 2,
		maxDistance = 20,
		name = 'SpatialAudio'
	}: AudioProps = $props();

	const stage = useStage();

	attachSceneNode(() => ({
		type: 'audio',
		name,
		props: {
			assetUrl: url,
			position: [...position] as Vec3,
			visible: true
		}
	}));

	let audioEl = $state<HTMLAudioElement | null>(null);
	let audioCtx = $state<AudioContext | null>(null);
	let gainNode = $state<GainNode | null>(null);
	let pannerNode = $state<PannerNode | null>(null);

	$effect(() => {
		if (typeof window === 'undefined' || !url) return;
		const Ctx =
			window.AudioContext ??
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return;

		const el = new window.Audio();
		el.src = url;
		el.loop = loop;
		el.crossOrigin = 'anonymous';
		audioEl = el;

		try {
			const ctx = new Ctx();
			const src = ctx.createMediaElementSource(el);
			const gain = ctx.createGain();
			gain.gain.value = volume;

			if (spatial && typeof ctx.createPanner === 'function') {
				const panner = ctx.createPanner();
				panner.panningModel = 'HRTF';
				panner.distanceModel = 'inverse';
				panner.refDistance = refDistance;
				panner.maxDistance = maxDistance;
				src.connect(panner);
				panner.connect(gain);
				pannerNode = panner;
			} else {
				src.connect(gain);
				pannerNode = null;
			}
			gain.connect(ctx.destination);
			audioCtx = ctx;
			gainNode = gain;

			if (autoplay || playing) {
				void ctx.resume().then(() => el.play().catch(() => undefined));
			}
		} catch {
			// Ignore Web Audio initialization failures in headless/restricted environments
		}

		return () => {
			el.pause();
			el.src = '';
			audioEl = null;
			pannerNode = null;
			gainNode = null;
			void audioCtx?.close().catch(() => undefined);
			audioCtx = null;
		};
	});

	$effect(() => {
		if (gainNode) {
			gainNode.gain.value = Math.max(0, Math.min(1, volume));
		}
		if (audioEl) {
			audioEl.loop = loop;
			if (playing) {
				void audioCtx?.resume().then(() => audioEl?.play().catch(() => undefined));
			} else if (!autoplay) {
				audioEl.pause();
			}
		}
	});

	useTick(() => {
		if (!spatial || !pannerNode || !audioCtx) return;
		const [px, py, pz] = position;
		if (pannerNode.positionX) {
			pannerNode.positionX.value = px;
			pannerNode.positionY.value = py;
			pannerNode.positionZ.value = pz;
		}
		const listener = audioCtx.listener;
		if (listener?.positionX) {
			const tgt = stage.orbit.target ?? [0, 0, 0];
			const r = stage.orbit.distance;
			const lx = tgt[0] + Math.sin(stage.orbit.yaw) * Math.cos(stage.orbit.pitch) * r;
			const ly = tgt[1] + Math.sin(stage.orbit.pitch) * r + 0.6;
			const lz = tgt[2] + Math.cos(stage.orbit.yaw) * Math.cos(stage.orbit.pitch) * r;
			listener.positionX.value = lx;
			listener.positionY.value = ly;
			listener.positionZ.value = lz;
		}
	}, 40);
</script>
