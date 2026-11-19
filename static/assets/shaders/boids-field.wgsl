struct SimUniforms {
  dt: f32,
  elapsed: f32,
  particleCount: f32,
  mode: f32,
};

struct Particle {
  pos: vec4<f32>,
  vel: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uSim: SimUniforms;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= arrayLength(&particles)) {
    return;
  }

  var p = particles[idx];
  let center = -p.pos.xyz * 0.35;
  let swirl = vec3<f32>(-p.pos.z, sin(uSim.elapsed + f32(idx) * 0.05) * 0.25, p.pos.x);
  p.vel = vec4<f32>(p.vel.xyz * 0.985 + (center + swirl * 0.4) * uSim.dt, p.vel.w);
  p.pos = vec4<f32>(p.pos.xyz + p.vel.xyz * uSim.dt, p.pos.w);
  particles[idx] = p;
}
