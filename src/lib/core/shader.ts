import type { EngineId, ResolvedBackend, ShaderSource } from './types.js';

export interface ResolvedShaderDescriptor {
	name: string;
	language: 'wgsl' | 'glsl' | 'tsl';
	targetFormat: string;
	code: string;
	uniforms: Record<string, number | [number, number] | [number, number, number] | number[]>;
}

/**
 * Defines a dual-backend shader object carrying WGSL, GLSL, and optional TSL source.
 */
export function defineShader(source: ShaderSource): ShaderSource {
	return {
		name: source.name ?? 'CustomShader',
		wgsl: source.wgsl.trim(),
		glsl: source.glsl.trim(),
		tsl: source.tsl?.trim(),
		uniforms: source.uniforms ?? {}
	};
}

/**
 * Resolves an engine-agnostic ShaderSource into the target engine's native format
 * for either WebGPU or WebGL2 fallback execution.
 */
export function resolveShaderForBackend(
	shader: ShaderSource,
	engine: EngineId,
	backend: ResolvedBackend
): ResolvedShaderDescriptor {
	const name = shader.name ?? 'USSGShader';
	const uniforms = shader.uniforms ?? {};

	if (engine === 'three') {
		if (shader.tsl) {
			return {
				name,
				language: 'tsl',
				targetFormat: backend === 'webgpu' ? 'Three TSL -> WGSL' : 'Three TSL -> GLSL2',
				code: shader.tsl,
				uniforms
			};
		}
		return {
			name,
			language: backend === 'webgpu' ? 'wgsl' : 'glsl',
			targetFormat: backend === 'webgpu' ? 'WebGPURenderer WGSL' : 'WebGL2 GLSL 300 es',
			code: backend === 'webgpu' ? shader.wgsl : shader.glsl,
			uniforms
		};
	}

	if (engine === 'pixi') {
		return {
			name,
			language: backend === 'webgpu' ? 'wgsl' : 'glsl',
			targetFormat: backend === 'webgpu' ? 'Pixi v8 gpu: { fragment }' : 'Pixi v8 gl: { fragment }',
			code: backend === 'webgpu' ? shader.wgsl : shader.glsl,
			uniforms
		};
	}

	return {
		name,
		language: backend === 'webgpu' ? 'wgsl' : 'glsl',
		targetFormat: backend === 'webgpu' ? 'Babylon WebGPU ShaderMaterial' : 'Babylon GLSL Shader',
		code: backend === 'webgpu' ? shader.wgsl : shader.glsl,
		uniforms
	};
}

export const HOLOGRAM_SHADER = defineShader({
	name: 'HologramScanline',
	wgsl: `struct Uniforms { time: f32, color: vec3f };
@group(0) @binding(0) var<uniform> u: Uniforms;
@fragment fn fs_main(@location(0) normal: vec3f, @location(1) uv: vec2f) -> @location(0) vec4f {
  let fresnel = pow(1.0 - abs(normal.z), 2.4);
  let scan = 0.5 + 0.5 * sin(uv.y * 42.0 - u.time * 4.5);
  return vec4f(u.color * (0.45 + fresnel * 0.9) * (0.75 + 0.25 * scan), 0.92);
}`,
	glsl: `precision highp float;
uniform float uTime;
uniform vec3 uColor;
varying vec3 vNormal;
varying vec2 vUv;
void main() {
  float fresnel = pow(1.0 - abs(vNormal.z), 2.4);
  float scan = 0.5 + 0.5 * sin(vUv.y * 42.0 - uTime * 4.5);
  gl_FragColor = vec4(uColor * (0.45 + fresnel * 0.9) * (0.75 + 0.25 * scan), 0.92);
}`,
	tsl: `import { normalView, uv, timerLocal, sin, pow, color } from 'three/tsl';
const fresnel = pow(normalView.z.abs().oneMinus(), 2.4);
const scan = sin(uv().y.mul(42.0).sub(timerLocal(4.5))).mul(0.5).add(0.5);
export const fragmentNode = color(uColor).mul(fresnel.add(0.45)).mul(scan.mul(0.25).add(0.75));`
});

export const PLASMA_WAVE_SHADER = defineShader({
	name: 'PlasmaIridescence',
	wgsl: `struct Uniforms { time: f32, shift: f32 };
@group(0) @binding(0) var<uniform> u: Uniforms;
@fragment fn fs_main(@location(1) uv: vec2f) -> @location(0) vec4f {
  let w = sin(uv.x * 10.0 + u.time) * cos(uv.y * 10.0 - u.time * 0.8);
  let col = vec3f(0.5 + 0.5 * sin(w + u.shift), 0.5 + 0.5 * sin(w + 2.1), 0.95);
  return vec4f(col, 1.0);
}`,
	glsl: `precision highp float;
uniform float uTime;
uniform float uShift;
varying vec2 vUv;
void main() {
  float w = sin(vUv.x * 10.0 + uTime) * cos(vUv.y * 10.0 - uTime * 0.8);
  vec3 col = vec3(0.5 + 0.5 * sin(w + uShift), 0.5 + 0.5 * sin(w + 2.1), 0.95);
  gl_FragColor = vec4(col, 1.0);
}`,
	tsl: `import { uv, timerLocal, sin, cos, vec3 } from 'three/tsl';
const w = sin(uv().x.mul(10).add(timerLocal())).mul(cos(uv().y.mul(10).sub(timerLocal(0.8))));
export const colorNode = vec3(sin(w).mul(0.5).add(0.5), sin(w.add(2.1)).mul(0.5).add(0.5), 0.95);`
});

export const FRESNEL_SHIELD_SHADER = defineShader({
	name: 'EnergyShieldFresnel',
	wgsl: `@fragment fn fs_main(@location(0) n: vec3f) -> @location(0) vec4f {
  let rim = pow(1.0 - max(dot(normalize(n), vec3f(0.0, 0.0, 1.0)), 0.0), 3.0);
  return vec4f(0.18, 0.78, 1.0, rim);
}`,
	glsl: `precision highp float;
varying vec3 vNormal;
void main() {
  float rim = pow(1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), 3.0);
  gl_FragColor = vec4(0.18, 0.78, 1.0, rim);
}`
});

export const BOIDS_COMPUTE_WGSL = `struct SimUniforms {
  dt: f32,
  elapsed: f32,
  particleCount: f32,
  mode: f32,
};

struct Particle {
  pos: vec4f,
  vel: vec4f,
};

@group(0) @binding(0) var<uniform> uSim: SimUniforms;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&particles)) { return; }
  var p = particles[i];
  let swirl = vec3f(-p.pos.z, sin(p.pos.x + uSim.dt + uSim.elapsed * 0.25) * 0.4, p.pos.x);
  let swirlLen = max(length(swirl), 0.0001);
  let radialPull = -p.pos.xyz * 0.35;
  let desiredVel = (swirl / swirlLen) * 1.4 + radialPull;
  p.vel = vec4f(mix(p.vel.xyz, desiredVel, 0.08), 1.0);
  p.pos = vec4f(p.pos.xyz + p.vel.xyz * uSim.dt, 1.0);
  particles[i] = p;
}`;
