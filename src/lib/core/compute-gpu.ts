export interface GpuBufferLike {
	destroy?: () => void;
	mapAsync?: (mode: number) => Promise<void>;
	getMappedRange?: () => ArrayBuffer;
	unmap?: () => void;
}

export interface GpuShaderModuleLike {
	label?: string;
}

export interface GpuComputePipelineLike {
	getBindGroupLayout?: (index: number) => unknown;
}

export interface GpuComputePassLike {
	setPipeline: (pipeline: GpuComputePipelineLike) => void;
	setBindGroup?: (index: number, bindGroup: unknown) => void;
	dispatchWorkgroups: (
		workgroupCountX: number,
		workgroupCountY?: number,
		workgroupCountZ?: number
	) => void;
	end: () => void;
}

export interface GpuCommandEncoderLike {
	beginComputePass: (descriptor?: { label?: string }) => GpuComputePassLike;
	copyBufferToBuffer?: (
		source: GpuBufferLike,
		sourceOffset: number,
		destination: GpuBufferLike,
		destinationOffset: number,
		size: number
	) => void;
	finish: () => unknown;
}

export interface GpuDeviceLike {
	createShaderModule: (descriptor: { label?: string; code: string }) => GpuShaderModuleLike;
	createComputePipeline: (descriptor: {
		label?: string;
		layout: 'auto';
		compute: { module: GpuShaderModuleLike; entryPoint: string };
	}) => GpuComputePipelineLike;
	createBuffer?: (descriptor: { size: number; usage: number; label?: string }) => GpuBufferLike;
	createBindGroup?: (descriptor: {
		layout: unknown;
		entries: Array<{ binding: number; resource: { buffer: GpuBufferLike } }>;
	}) => unknown;
	createCommandEncoder: () => GpuCommandEncoderLike;
	pushErrorScope?: (filter: 'validation' | 'out-of-memory' | 'internal') => void;
	popErrorScope?: () => Promise<unknown>;
	queue: {
		writeBuffer?: (buffer: GpuBufferLike, bufferOffset: number, data: ArrayBufferView) => void;
		submit: (commandBuffers: unknown[]) => void;
	};
}

interface CachedPipelineState {
	wgsl: string;
	particles: number;
	valid: boolean;
	pipeline: GpuComputePipelineLike;
	particleBuffer?: GpuBufferLike;
	uniformBuffer?: GpuBufferLike;
	stagingBuffer?: GpuBufferLike;
	bindGroup?: unknown;
	readbackPending?: boolean;
	cpuMirror?: Float32Array;
}

const GPU_BUFFER_USAGE_MAP_READ = 0x0001;
const GPU_BUFFER_USAGE_COPY_SRC = 0x0004;
const GPU_BUFFER_USAGE_COPY_DST = 0x0008;
const GPU_BUFFER_USAGE_UNIFORM = 0x0040;
const GPU_BUFFER_USAGE_STORAGE = 0x0080;
const GPU_MAP_MODE_READ = 0x0001;

const COMPUTE_POSITIONS_MIRROR = new Map<string, Float32Array>();

/**
 * Returns the latest hardware-simulated XYZ positions (`length = count * 3`) mirrored from
 * `WebGPUComputeRunner` for a given compute node ID, or `null` when unavailable.
 */
export function getComputePositions(nodeId: string): Float32Array | null {
	return COMPUTE_POSITIONS_MIRROR.get(nodeId) ?? null;
}

function createInitialParticleData(particles: number): Float32Array {
	const data = new Float32Array(particles * 8);
	for (let i = 0; i < particles; i++) {
		const angle = (i / Math.max(1, particles)) * Math.PI * 6;
		const rad = 1.15 + (i % 40) * 0.045;
		const base = i * 8;
		data[base] = Math.cos(angle) * rad;
		data[base + 1] = ((i % 15) - 7) * 0.08;
		data[base + 2] = Math.sin(angle) * rad;
		data[base + 3] = 1;
		data[base + 4] = -Math.sin(angle) * 0.85;
		data[base + 5] = 0;
		data[base + 6] = Math.cos(angle) * 0.85;
		data[base + 7] = 1;
	}
	return data;
}

/**
 * Type guard checking whether `device` exposes a real WebGPU `GPUDevice` command interface.
 */
export function isHardwareGpuDevice(device: unknown): device is GpuDeviceLike {
	return (
		typeof device === 'object' &&
		device !== null &&
		'createShaderModule' in device &&
		typeof (device as GpuDeviceLike).createShaderModule === 'function' &&
		'createComputePipeline' in device &&
		typeof (device as GpuDeviceLike).createComputePipeline === 'function' &&
		'createCommandEncoder' in device &&
		typeof (device as GpuDeviceLike).createCommandEncoder === 'function' &&
		'queue' in device &&
		typeof (device as GpuDeviceLike).queue?.submit === 'function'
	);
}

/**
 * Executes real WGSL `GPUComputePipeline` passes on hardware WebGPU devices when present,
 * caching compiled pipelines and GPU storage buffers per `<Compute>` scene node.
 */
export class WebGPUComputeRunner {
	private pipelines = new Map<string, CachedPipelineState>();
	dispatchCount = 0;

	dispatch(
		device: unknown,
		nodeId: string,
		wgsl: string,
		workgroups: number,
		particles: number,
		elapsed: number
	): boolean {
		if (!isHardwareGpuDevice(device)) return false;

		try {
			let cached = this.pipelines.get(nodeId);
			if (!cached || cached.wgsl !== wgsl || cached.particles !== particles) {
				this.disposeNode(nodeId);
				device.pushErrorScope?.('validation');
				try {
					const shaderModule = device.createShaderModule({
						label: `ussg-compute-${nodeId}`,
						code: wgsl
					});
					const pipeline = device.createComputePipeline({
						label: `ussg-pipeline-${nodeId}`,
						layout: 'auto',
						compute: {
							module: shaderModule,
							entryPoint: 'cs_main'
						}
					});

					const byteSize = Math.max(64, particles * 32);
					const particleBuffer = device.createBuffer?.({
						label: `ussg-particles-${nodeId}`,
						size: byteSize,
						usage: GPU_BUFFER_USAGE_STORAGE | GPU_BUFFER_USAGE_COPY_DST | GPU_BUFFER_USAGE_COPY_SRC
					});
					const uniformBuffer = device.createBuffer?.({
						label: `ussg-uniforms-${nodeId}`,
						size: 16,
						usage: GPU_BUFFER_USAGE_UNIFORM | GPU_BUFFER_USAGE_COPY_DST
					});

					if (particleBuffer && device.queue.writeBuffer) {
						device.queue.writeBuffer(particleBuffer, 0, createInitialParticleData(particles));
					}

					let bindGroup: unknown;
					let valid = true;
					if (
						particleBuffer &&
						uniformBuffer &&
						device.createBindGroup &&
						pipeline.getBindGroupLayout
					) {
						try {
							const layout = pipeline.getBindGroupLayout(0);
							bindGroup = device.createBindGroup({
								layout,
								entries: [
									{ binding: 0, resource: { buffer: uniformBuffer } },
									{ binding: 1, resource: { buffer: particleBuffer } }
								]
							});
						} catch {
							// Keep valid only if no bind group layout was required, otherwise mark invalid
							valid = false;
						}
					}

					const state: CachedPipelineState = {
						wgsl,
						particles,
						valid,
						pipeline,
						particleBuffer,
						uniformBuffer,
						bindGroup
					};
					cached = state;
					this.pipelines.set(nodeId, state);

					void device.popErrorScope?.().then((err) => {
						if (err) {
							state.valid = false;
						}
					});
				} catch (innerErr) {
					void device.popErrorScope?.();
					throw innerErr;
				}
			}

			if (!cached.valid) return false;
			if (device.createBindGroup && cached.pipeline.getBindGroupLayout && !cached.bindGroup) {
				// Pipeline expected a bind group or buffers weren't created properly; only allow no-bindgroup trivial kernels when buffers weren't used
				if (cached.particleBuffer || cached.uniformBuffer) {
					return false;
				}
			}

			if (cached.uniformBuffer && device.queue.writeBuffer) {
				const simData = new Float32Array([0.016, elapsed, particles, 0]);
				device.queue.writeBuffer(cached.uniformBuffer, 0, simData);
			}

			const encoder = device.createCommandEncoder();
			const pass = encoder.beginComputePass({ label: `ussg-compute-pass-${nodeId}` });
			pass.setPipeline(cached.pipeline);
			if (cached.bindGroup && pass.setBindGroup) {
				pass.setBindGroup(0, cached.bindGroup);
			}
			pass.dispatchWorkgroups(Math.max(1, workgroups));
			pass.end();

			const byteSize = Math.max(64, particles * 32);
			const canStageReadback =
				!cached.readbackPending &&
				cached.particleBuffer &&
				typeof encoder.copyBufferToBuffer === 'function' &&
				typeof device.createBuffer === 'function';

			if (canStageReadback && cached.particleBuffer) {
				if (!cached.stagingBuffer) {
					const st = device.createBuffer?.({
						label: `ussg-staging-${nodeId}`,
						size: byteSize,
						usage: GPU_BUFFER_USAGE_MAP_READ | GPU_BUFFER_USAGE_COPY_DST
					});
					if (st && typeof st.mapAsync === 'function') {
						cached.stagingBuffer = st;
					} else {
						st?.destroy?.();
					}
				}
				if (cached.stagingBuffer) {
					encoder.copyBufferToBuffer?.(cached.particleBuffer, 0, cached.stagingBuffer, 0, byteSize);
				}
			}

			device.queue.submit([encoder.finish()]);

			const staging = cached.stagingBuffer;
			const mapAsyncFn = staging?.mapAsync;
			if (!cached.readbackPending && staging && typeof mapAsyncFn === 'function') {
				const targetState = cached;
				targetState.readbackPending = true;
				void mapAsyncFn
					.call(staging, GPU_MAP_MODE_READ)
					.then(() => {
						const mapped = staging.getMappedRange?.();
						if (mapped) {
							const view = new Float32Array(mapped);
							const count = Math.min(targetState.particles, Math.floor(view.length / 8));
							if (!targetState.cpuMirror || targetState.cpuMirror.length !== count * 3) {
								targetState.cpuMirror = new Float32Array(count * 3);
							}
							for (let i = 0; i < count; i++) {
								targetState.cpuMirror[i * 3] = view[i * 8];
								targetState.cpuMirror[i * 3 + 1] = view[i * 8 + 1];
								targetState.cpuMirror[i * 3 + 2] = view[i * 8 + 2];
							}
							COMPUTE_POSITIONS_MIRROR.set(nodeId, targetState.cpuMirror);
						}
						staging.unmap?.();
					})
					.catch(() => undefined)
					.finally(() => {
						targetState.readbackPending = false;
					});
			}

			this.dispatchCount += 1;
			return true;
		} catch {
			return false;
		}
	}

	getNodeBufferState(nodeId: string): {
		particleBuffer?: GpuBufferLike;
		particles: number;
		cpuMirror?: Float32Array;
	} | null {
		const state = this.pipelines.get(nodeId);
		if (!state) return null;
		return {
			particleBuffer: state.particleBuffer,
			particles: state.particles,
			cpuMirror: state.cpuMirror
		};
	}

	disposeNode(nodeId: string): void {
		const cached = this.pipelines.get(nodeId);
		if (!cached) return;
		cached.particleBuffer?.destroy?.();
		cached.uniformBuffer?.destroy?.();
		cached.stagingBuffer?.destroy?.();
		COMPUTE_POSITIONS_MIRROR.delete(nodeId);
		this.pipelines.delete(nodeId);
	}

	destroy(): void {
		for (const nodeId of Array.from(this.pipelines.keys())) {
			this.disposeNode(nodeId);
		}
	}
}
