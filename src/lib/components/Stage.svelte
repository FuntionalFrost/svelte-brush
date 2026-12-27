<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type {
		BackendPreference,
		PhysicsWorldConfig,
		RenderAdapter,
		ResolvedBackend,
		StageQuality,
		USSGPointerEvent
	} from '../core/types.js';

	export interface StageProps {
		adapter: RenderAdapter;
		stage?: StageController | null;
		backend?: BackendPreference;
		quality?: StageQuality;
		respectReducedMotion?: boolean;
		forceFallback?: boolean;
		sharedDevice?: boolean;
		interactiveOrbit?: boolean;
		physics?: Partial<PhysicsWorldConfig>;
		background?: string;
		height?: number;
		class?: string;
		fallback?: Snippet<[{ reason: string; backend: ResolvedBackend }]>;
		hud?: Snippet;
		children?: Snippet;
		onnodeclick?: (event: USSGPointerEvent) => void;
		onpointerblock?: (event: USSGPointerEvent) => void;
		onready?: (stage: StageController) => void;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { getRootCanvasState, syncRootInteractiveState } from '../adapters/base.js';
	import {
		setParentNodeContext,
		setStageContext,
		StageController
	} from '../core/context.svelte.js';
	import type { RaycastHit, Vec3 } from '../core/types.js';
	import { dragOrbitPoint, panOrbitTarget } from '../core/renderer-engine.js';

	let {
		adapter,
		stage = $bindable<StageController | null>(null),
		backend = 'auto',
		quality = 'high',
		respectReducedMotion = true,
		forceFallback = false,
		sharedDevice = true,
		interactiveOrbit = true,
		physics,
		background = '#090d16',
		height = 520,
		class: className = '',
		fallback,
		hud,
		children,
		onnodeclick,
		onpointerblock,
		onready
	}: StageProps = $props();

	const controller = new StageController(untrack(() => adapter));
	stage = controller;
	setStageContext(controller);
	setParentNodeContext({ getParentId: () => null });
	untrack(() => onready?.(controller));

	$effect(() => {
		if (!physics) return;
		const cfg = { ...physics };
		untrack(() => controller.physics.configure(cfg));
	});

	let containerEl = $state<HTMLDivElement | null>(null);
	let canvasEl = $state<HTMLCanvasElement | null>(null);

	let activePointers: Record<number, { x: number; y: number }> = {};
	let pinchState: {
		prevDist: number;
		prevMidX: number;
		prevMidY: number;
	} | null = null;
	let dragState = $state<{
		active: boolean;
		mode: 'orbit' | 'pan' | 'node';
		moved: boolean;
		startX: number;
		startY: number;
		lastX: number;
		lastY: number;
		startYaw: number;
		startPitch: number;
		nodeDrag?: {
			nodeId: string;
			startPoint: Vec3;
			hit: RaycastHit;
			blocked3D: boolean;
		};
	} | null>(null);

	// Initialize adapter asynchronously whenever canvas, adapter, or backend preference changes
	// while keeping the underlying <canvas> element alive across HMR and adapter swaps.
	$effect(() => {
		const canvas = canvasEl;
		if (!canvas) return;
		const activeAdapter = adapter;
		const activeBackend = backend;
		const activeFallback = forceFallback;
		const activeShared = sharedDevice;

		void untrack(() =>
			controller.init(canvas, activeAdapter, {
				backend: activeBackend,
				forceFallback: activeFallback,
				sharedDevice: activeShared
			})
		);

		return () => {
			controller.destroy();
		};
	});

	// Respect OS prefers-reduced-motion for auto-orbit / ambient motion
	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		if (!respectReducedMotion) {
			controller.reducedMotion = false;
			return;
		}
		const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => {
			controller.reducedMotion = mql.matches;
		};
		sync();
		mql.addEventListener?.('change', sync);
		return () => mql.removeEventListener?.('change', sync);
	});

	// Keyboard orbit/zoom/reset ergonomics on the Stage container
	$effect(() => {
		const target = containerEl;
		if (!target) return;
		if (interactiveOrbit) {
			target.tabIndex = 0;
			target.addEventListener('keydown', handleKeyDown);
			return () => {
				target.removeEventListener('keydown', handleKeyDown);
			};
		}
		target.removeAttribute('tabindex');
	});

	// ResizeObserver for crisp HiDPI rendering (capped by quality preset)
	$effect(() => {
		const container = containerEl;
		if (!container || typeof ResizeObserver === 'undefined') return;
		const maxDpr = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2;

		const ro = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry || !controller.rootHandle) return;
			const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
			const w = Math.max(280, Math.round(entry.contentRect.width));
			const h = Math.max(220, Math.round(entry.contentRect.height));
			controller.adapter.resize(controller.rootHandle, w, h, dpr);
			for (const layer of controller.layerAdapters.values()) {
				if (layer.overlayCanvas) {
					layer.overlayCanvas.width = Math.round(w * dpr);
					layer.overlayCanvas.height = Math.round(h * dpr);
				}
				layer.adapter.resize(layer.root, w, h, dpr);
			}
		});

		ro.observe(container);
		return () => ro.disconnect();
	});

	// Modern Web Guidance: Pause offscreen rendering via content-visibility + IntersectionObserver fallback
	$effect(() => {
		const target = containerEl;
		if (!target) return;

		const hasContentVisibility =
			typeof document !== 'undefined' && 'contentVisibility' in document.documentElement.style;

		const onAutoStateChange = (event: Event) => {
			const cvEvent = event as Event & { skipped?: boolean };
			controller.offscreenPaused = Boolean(cvEvent.skipped);
		};

		target.addEventListener('contentvisibilityautostatechange', onAutoStateChange);

		let observer: IntersectionObserver | null = null;
		if (!hasContentVisibility && typeof IntersectionObserver !== 'undefined') {
			observer = new IntersectionObserver(
				(entries) => {
					const entry = entries[0];
					if (entry) {
						controller.offscreenPaused = !entry.isIntersecting;
					}
				},
				{ rootMargin: '200px' }
			);
			observer.observe(target);
		}

		return () => {
			target.removeEventListener('contentvisibilityautostatechange', onAutoStateChange);
			observer?.disconnect();
		};
	});

	// High-frequency requestAnimationFrame loop (pauses automatically when offscreen)
	$effect(() => {
		if (!controller.sceneReady || controller.offscreenPaused) return;
		const root = controller.rootHandle;
		if (!root) return;

		let rafId = 0;
		let lastTime = performance.now();
		const startTime = lastTime;
		let telemetrySyncTime = lastTime;
		let smoothedFps = 60;

		const frame = (now: number) => {
			const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
			const elapsed = (now - startTime) / 1000;
			lastTime = now;

			const instFps = 1 / dt;
			smoothedFps = smoothedFps * 0.9 + instFps * 0.1;

			const allNodes = Array.from(controller.nodes.values());
			const camNode = allNodes.find((n) => n.type === 'camera' && n.props.visible !== false);
			if (camNode) {
				controller.cameraConfig.minDistance = camNode.props.minDistance ?? 2.6;
				controller.cameraConfig.maxDistance = camNode.props.maxDistance ?? 14;
				controller.cameraConfig.damping = camNode.props.damping ?? 0.12;
				controller.cameraConfig.autoOrbit = Boolean(camNode.props.autoOrbit);
				controller.cameraConfig.autoOrbitSpeed = camNode.props.autoOrbitSpeed ?? 0.25;
				controller.cameraConfig.panLimit = camNode.props.panLimit ?? 4.5;
			}
			controller.stepCameraTransition(dt);
			controller.physics.step(allNodes, dt, elapsed);
			controller.scheduler.step(dt, elapsed);

			syncRootInteractiveState(root, {
				hoveredNodeId: controller.hoveredNodeId,
				selectedNodeId: controller.selectedNodeId,
				orbit: controller.orbit,
				fluidOverlay: {
					enabled: controller.physics.enabled && controller.physics.fluidEnabled,
					fluidLevel: controller.physics.fluidLevel,
					fluidWaveAmplitude: controller.physics.fluidWaveAmplitude
				},
				joints: controller.physics.joints
			});

			const pass1 = controller.adapter.renderPass(root, allNodes, dt, elapsed, {
				clear: true,
				passIndex: 0
			});

			let totalDraws = pass1.drawCalls;
			let totalTris = pass1.triangles;
			let totalSprites2D = pass1.sprites2D;
			const totalWorkgroups = pass1.computeWorkgroups;
			const totalParticles = pass1.computeParticles;

			for (const layer of controller.layerAdapters.values()) {
				syncRootInteractiveState(layer.root, {
					hoveredNodeId: controller.hoveredNodeId,
					selectedNodeId: controller.selectedNodeId,
					orbit: controller.orbit
				});
				const pass2 = layer.adapter.renderPass(layer.root, allNodes, dt, elapsed, {
					clear: false,
					passIndex: 1
				});
				totalDraws += pass2.drawCalls;
				totalTris += pass2.triangles;
				totalSprites2D += pass2.sprites2D;
			}

			// Throttle reactive telemetry updates to ~10Hz to avoid unnecessary DOM churn
			if (now - telemetrySyncTime >= 100) {
				telemetrySyncTime = now;
				controller.telemetry = {
					fps: Math.round(smoothedFps),
					frameTimeMs: Number((dt * 1000).toFixed(1)),
					drawCalls: totalDraws,
					triangles: totalTris,
					nodesCount: allNodes.length,
					sprites2DCount: totalSprites2D,
					computeParticles: totalParticles,
					computeWorkgroups: totalWorkgroups,
					activeResources: controller.registry.activeCount,
					hmrDisposals: controller.registry.disposedCount,
					backend: controller.backend,
					sharedGpuDevice: Boolean(controller.sharedGpuDevice),
					offscreenPaused: controller.offscreenPaused,
					pointerBlockedBy2D: controller.telemetry.pointerBlockedBy2D,
					rigidBodiesCount: controller.physics.rigidBodiesCount,
					physicsCollisions: controller.physics.collisionCount,
					submergedBodies: controller.physics.submergedCount
				};
			}

			rafId = requestAnimationFrame(frame);
		};

		rafId = requestAnimationFrame(frame);
		return () => cancelAnimationFrame(rafId);
	});

	function getCanvasLocalCoords(event: PointerEvent) {
		if (!canvasEl || !controller.rootHandle) return null;
		const rect = canvasEl.getBoundingClientRect();
		const width = Math.max(1, rect.width);
		const heightPx = Math.max(1, rect.height);
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const normX = (x / width) * 2 - 1;
		const normY = -(y / heightPx) * 2 + 1;
		const state = getRootCanvasState(controller.rootHandle);
		return {
			x,
			y,
			normX,
			normY,
			width: state?.width ?? width,
			height: state?.height ?? heightPx
		};
	}

	function performHitTest(
		normX: number,
		normY: number,
		width: number,
		heightPx: number
	): {
		hit: RaycastHit | null;
		blocked3D: boolean;
	} {
		const root = controller.rootHandle;
		if (!root) return { hit: null, blocked3D: false };
		const allNodes = Array.from(controller.nodes.values());

		// Check Pass-2 2D HUD layers first so UI overlays block 3D raycasts behind them
		for (const layer of controller.layerAdapters.values()) {
			const hit2D = layer.adapter.raycast(layer.root, allNodes, normX, normY, width, heightPx);
			if (hit2D && hit2D.layer === '2d') {
				const underlying3D = controller.adapter.raycast(
					root,
					allNodes,
					normX,
					normY,
					width,
					heightPx
				);
				return { hit: hit2D, blocked3D: Boolean(underlying3D) };
			}
		}

		const hitPrimary = controller.adapter.raycast(root, allNodes, normX, normY, width, heightPx);
		if (hitPrimary && hitPrimary.layer === '2d') {
			return { hit: hitPrimary, blocked3D: false };
		}
		return { hit: hitPrimary, blocked3D: false };
	}

	function getPinchMetrics() {
		const pts = Object.values(activePointers);
		if (pts.length < 2) return null;
		const [p1, p2] = pts;
		return {
			dist: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
			midX: (p1.x + p2.x) * 0.5,
			midY: (p1.y + p2.y) * 0.5
		};
	}

	function handlePointerDown(event: PointerEvent) {
		if (!canvasEl) return;
		activePointers[event.pointerId] = { x: event.clientX, y: event.clientY };
		try {
			canvasEl.setPointerCapture?.(event.pointerId);
		} catch {
			// Ignore synthetic or non-active pointer capture errors
		}

		const pinch = getPinchMetrics();
		if (pinch) {
			if (!interactiveOrbit) return;
			pinchState = {
				prevDist: pinch.dist,
				prevMidX: pinch.midX,
				prevMidY: pinch.midY
			};
			if (dragState) {
				dragState.moved = true;
				dragState.nodeDrag = undefined;
				dragState.mode = 'orbit';
			}
			return;
		}

		pinchState = null;
		if (event.button === 0 && !event.shiftKey && Object.keys(activePointers).length === 1) {
			const coords = getCanvasLocalCoords(event);
			if (coords) {
				const { hit, blocked3D } = performHitTest(
					coords.normX,
					coords.normY,
					coords.width,
					coords.height
				);
				if (hit && hit.node.props.ondrag) {
					controller.selectedNodeId = hit.node.id;
					dragState = {
						active: true,
						mode: 'node',
						moved: false,
						startX: event.clientX,
						startY: event.clientY,
						lastX: event.clientX,
						lastY: event.clientY,
						startYaw: controller.orbit.yaw,
						startPitch: controller.orbit.pitch,
						nodeDrag: {
							nodeId: hit.node.id,
							startPoint: [...hit.point] as Vec3,
							hit,
							blocked3D
						}
					};
					return;
				}
			}
		}

		if (!interactiveOrbit) return;
		dragState = {
			active: true,
			mode: event.button === 2 || event.shiftKey ? 'pan' : 'orbit',
			moved: false,
			startX: event.clientX,
			startY: event.clientY,
			lastX: event.clientX,
			lastY: event.clientY,
			startYaw: controller.orbit.yaw,
			startPitch: controller.orbit.pitch
		};
	}

	function handlePointerMove(event: PointerEvent) {
		if (event.pointerId in activePointers) {
			activePointers[event.pointerId] = { x: event.clientX, y: event.clientY };
		}

		const pinch = getPinchMetrics();
		if (pinch && pinchState) {
			const zoomRatio = pinchState.prevDist / pinch.dist;
			controller.orbit.distance = Math.max(
				controller.cameraConfig.minDistance,
				Math.min(controller.cameraConfig.maxDistance, controller.orbit.distance * zoomRatio)
			);

			const midDx = pinch.midX - pinchState.prevMidX;
			const midDy = pinch.midY - pinchState.prevMidY;
			controller.orbit.target = panOrbitTarget(
				controller.orbit,
				midDx,
				midDy,
				0.0022,
				controller.cameraConfig.panLimit
			);

			pinchState = {
				prevDist: pinch.dist,
				prevMidX: pinch.midX,
				prevMidY: pinch.midY
			};
			if (dragState) dragState.moved = true;
			return;
		}

		if (dragState?.active) {
			const dx = event.clientX - dragState.startX;
			const dy = event.clientY - dragState.startY;
			const stepDx = event.clientX - dragState.lastX;
			const stepDy = event.clientY - dragState.lastY;
			dragState.lastX = event.clientX;
			dragState.lastY = event.clientY;

			if (Math.hypot(dx, dy) > 2) {
				dragState.moved = true;
			}
			if (dragState.mode === 'node' && dragState.nodeDrag) {
				const { nodeId, startPoint, hit, blocked3D } = dragState.nodeDrag;
				const liveNode = controller.nodes.get(nodeId) ?? hit.node;
				const coords = getCanvasLocalCoords(event);
				const point: Vec3 =
					hit.layer === '2d'
						? [Math.round(coords?.x ?? event.clientX), Math.round(coords?.y ?? event.clientY), 0]
						: dragOrbitPoint(startPoint, controller.orbit, dx, dy, hit.distance);
				const dragEvt: USSGPointerEvent = {
					nodeId: liveNode.id,
					nodeName: liveNode.name,
					engine: liveNode.engine,
					layer: hit.layer,
					point,
					normal: hit.normal,
					distance: hit.distance,
					screenX: Math.round(coords?.x ?? event.clientX),
					screenY: Math.round(coords?.y ?? event.clientY),
					blocked3D,
					stopPropagation: () => undefined
				};
				controller.lastPointerEvent = dragEvt;
				liveNode.props.ondrag?.(dragEvt);
				return;
			}
			if (dragState.mode === 'pan') {
				controller.orbit.target = panOrbitTarget(
					controller.orbit,
					stepDx,
					stepDy,
					0.0022,
					controller.cameraConfig.panLimit
				);
			} else {
				controller.orbit.yaw = dragState.startYaw - dx * 0.008;
				controller.orbit.pitch = Math.max(-1.15, Math.min(1.25, dragState.startPitch + dy * 0.007));
			}
			return;
		}

		const coords = getCanvasLocalCoords(event);
		if (!coords) return;
		const { hit } = performHitTest(coords.normX, coords.normY, coords.width, coords.height);
		const prevHover = controller.hoveredNodeId;
		const nextHover = hit?.node.id ?? null;

		if (prevHover !== nextHover) {
			if (prevHover) {
				const prevNode = controller.nodes.get(prevHover);
				prevNode?.props.onpointerout?.({
					nodeId: prevNode.id,
					nodeName: prevNode.name,
					engine: prevNode.engine,
					layer: prevNode.type === 'sprite' ? '2d' : '3d',
					point: [0, 0, 0],
					normal: [0, 0, 1],
					distance: 0,
					screenX: coords.x,
					screenY: coords.y,
					blocked3D: false,
					stopPropagation: () => undefined
				});
			}
			controller.hoveredNodeId = nextHover;
			if (hit) {
				hit.node.props.onpointerover?.({
					nodeId: hit.node.id,
					nodeName: hit.node.name,
					engine: hit.node.engine,
					layer: hit.layer,
					point: hit.point,
					normal: hit.normal,
					distance: hit.distance,
					screenX: coords.x,
					screenY: coords.y,
					blocked3D: false,
					stopPropagation: () => undefined
				});
			}
		}
	}

	function releasePointer(event: PointerEvent, allowClick: boolean) {
		delete activePointers[event.pointerId];
		try {
			if (canvasEl?.hasPointerCapture?.(event.pointerId)) {
				canvasEl.releasePointerCapture(event.pointerId);
			}
		} catch {
			// Ignore if browser already released pointer capture
		}

		const remaining = Object.values(activePointers);
		if (remaining.length >= 2) {
			const pinch = getPinchMetrics();
			if (pinch) {
				pinchState = { prevDist: pinch.dist, prevMidX: pinch.midX, prevMidY: pinch.midY };
			}
			return;
		}

		pinchState = null;
		if (remaining.length === 1) {
			const [rem] = remaining;
			dragState = {
				active: true,
				mode: 'orbit',
				moved: true,
				startX: rem.x,
				startY: rem.y,
				lastX: rem.x,
				lastY: rem.y,
				startYaw: controller.orbit.yaw,
				startPitch: controller.orbit.pitch
			};
			return;
		}

		const wasMoved = dragState?.moved ?? false;
		dragState = null;
		if (!allowClick || wasMoved) return;

		const coords = getCanvasLocalCoords(event);
		if (!coords) return;

		const { hit, blocked3D } = performHitTest(
			coords.normX,
			coords.normY,
			coords.width,
			coords.height
		);
		if (!hit) return;

		controller.selectedNodeId = hit.node.id;

		let stopped = false;
		const pointerEvt: USSGPointerEvent = {
			nodeId: hit.node.id,
			nodeName: hit.node.name,
			engine: hit.node.engine,
			layer: hit.layer,
			point: hit.point,
			normal: hit.normal,
			distance: hit.distance,
			screenX: Math.round(coords.x),
			screenY: Math.round(coords.y),
			blocked3D,
			stopPropagation: () => {
				stopped = true;
			}
		};

		controller.recordPointerEvent(pointerEvt);
		hit.node.props.onclick?.(pointerEvt);
		if (blocked3D) {
			onpointerblock?.(pointerEvt);
		}
		if (!stopped) {
			onnodeclick?.(pointerEvt);
		}
	}

	function handleWheel(event: WheelEvent) {
		// Only capture zoom when holding Ctrl/Meta so normal page scroll is never hijacked
		if (!event.ctrlKey && !event.metaKey) return;
		event.preventDefault();
		controller.orbit.distance = Math.max(
			controller.cameraConfig.minDistance,
			Math.min(
				controller.cameraConfig.maxDistance,
				controller.orbit.distance + event.deltaY * 0.005
			)
		);
	}

	function handleKeyDown(event: KeyboardEvent) {
		if (!interactiveOrbit) return;
		const target = event.target as HTMLElement | null;
		if (
			target &&
			(target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
		) {
			return;
		}
		if (event.key === 'ArrowLeft') {
			event.preventDefault();
			controller.orbit.yaw -= 0.12;
		} else if (event.key === 'ArrowRight') {
			event.preventDefault();
			controller.orbit.yaw += 0.12;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			controller.orbit.pitch = Math.min(1.25, controller.orbit.pitch + 0.08);
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			controller.orbit.pitch = Math.max(-1.15, controller.orbit.pitch - 0.08);
		} else if (event.key === '+' || event.key === '=') {
			event.preventDefault();
			controller.orbit.distance = Math.max(
				controller.cameraConfig.minDistance,
				controller.orbit.distance - 0.5
			);
		} else if (event.key === '-') {
			event.preventDefault();
			controller.orbit.distance = Math.min(
				controller.cameraConfig.maxDistance,
				controller.orbit.distance + 0.5
			);
		} else if (event.key === 'r' || event.key === 'R') {
			controller.flyTo({ yaw: 0.55, pitch: 0.34, distance: 6.4, target: [0, 0, 0] });
		}
	}
</script>

<div
	bind:this={containerEl}
	role="region"
	aria-label={interactiveOrbit
		? 'Interactive 3D/2D Stage (Arrow keys to orbit, +/- to zoom, R to reset)'
		: '3D/2D Stage'}
	class="relative w-full overflow-hidden rounded-2xl border border-neutral-200/80 shadow-lg focus:ring-2 focus:ring-primary-500/50 focus:outline-none dark:border-neutral-800 {className}"
	style="height: {height}px; content-visibility: auto; contain-intrinsic-size: auto none auto {height}px; background: {background};"
>
	{#key adapter}
		<canvas
			bind:this={canvasEl}
			class="block h-full w-full touch-none select-none {dragState?.active
				? 'cursor-grabbing'
				: controller.hoveredNodeId
					? 'cursor-pointer'
					: interactiveOrbit
						? 'cursor-grab'
						: 'cursor-default'}"
			aria-label="Universal Svelte Scene Graph interactive canvas"
			onpointerdown={handlePointerDown}
			onpointermove={handlePointerMove}
			onpointerup={(e) => releasePointer(e, true)}
			onpointercancel={(e) => releasePointer(e, false)}
			onpointerleave={() => {
				controller.hoveredNodeId = null;
				if (Object.keys(activePointers).length === 0) {
					dragState = null;
				}
			}}
			oncontextmenu={(e) => {
				if (interactiveOrbit) e.preventDefault();
			}}
			onwheel={handleWheel}
		></canvas>
	{/key}

	<!-- Top-left runtime status pill -->
	<div
		class="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 text-[11px] font-medium"
	>
		<span
			class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-neutral-950/75 px-2.5 py-1 text-neutral-100 backdrop-blur-md"
		>
			<span
				class="h-2 w-2 rounded-full {controller.status === 'ready'
					? 'bg-emerald-400'
					: controller.status === 'fallback'
						? 'bg-amber-400'
						: 'animate-pulse bg-sky-400'}"
			></span>
			<span>{adapter.label}</span>
			<span class="text-neutral-400">·</span>
			<span
				class="font-mono uppercase {controller.backend === 'webgpu'
					? 'text-primary-400'
					: 'text-amber-300'}"
			>
				{controller.backend}
			</span>
		</span>

		{#if controller.offscreenPaused}
			<span
				class="rounded-full border border-amber-400/30 bg-amber-950/80 px-2.5 py-1 text-amber-200 backdrop-blur-md"
			>
				Paused (Offscreen)
			</span>
		{/if}
	</div>

	{#if controller.status === 'fallback' && fallback}
		<div class="pointer-events-auto absolute bottom-3 left-3 z-20 max-w-md">
			{@render fallback({
				reason: controller.fallbackReason ?? 'WebGL2 fallback active',
				backend: controller.backend
			})}
		</div>
	{/if}

	{#if hud}
		<div class="pointer-events-none absolute inset-0 z-10">
			{@render hud()}
		</div>
	{/if}

	{#if children}
		{@render children()}
	{/if}
</div>
