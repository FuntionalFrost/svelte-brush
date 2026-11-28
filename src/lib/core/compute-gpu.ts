export interface GpuBufferLike {
	destroy?: () => void;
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
	bindGroup?: unknown;
}

const GPU_BUFFER_USAGE_STORAGE = 0x0080;
const GPU_BUFFER_USAGE_UNIFORM = 0x0040;
const GPU_BUFFER_USAGE_COPY_DST = 0x0008;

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
						usage: GPU_BUFFER_USAGE_STORAGE | GPU_BUFFER_USAGE_COPY_DST
					});
					const uniformBuffer = device.createBuffer?.({
						label: `ussg-uniforms-${nodeId}`,
						size: 16,
						usage: GPU_BUFFER_USAGE_UNIFORM | GPU_BUFFER_USAGE_COPY_DST
					});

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
			device.queue.submit([encoder.finish()]);

			this.dispatchCount += 1;
			return true;
		} catch {
			return false;
		}
	}

	disposeNode(nodeId: string): void {
		const cached = this.pipelines.get(nodeId);
		if (!cached) return;
		cached.particleBuffer?.destroy?.();
		cached.uniformBuffer?.destroy?.();
		this.pipelines.delete(nodeId);
	}

	destroy(): void {
		for (const nodeId of Array.from(this.pipelines.keys())) {
			this.disposeNode(nodeId);
		}
	}
}
