# Changelog

## 0.1.0

Initial public release of **svelte-brush (USSG)** — Universal Svelte Scene Graph for Svelte 5 and SvelteKit 3.

### Features

- **Renderer-Agnostic Layer 2 Primitives:** `<Stage>`, `<Group>`, `<Layer>`, `<Camera>`, `<Light>`, `<Mesh>`, `<RigidBody>`, `<Joint>`, `<Text>`, `<Asset>`, `<Sprite>`, `<Compute>`, `<Inspector>`, and `<ProxyNode>`.
- **Layer 1 Engine Adapters & Dynamic Proxies:** `svelte-brush/babylon` (`<Babylon.*>`, `injectBabylonScene()`), `svelte-brush/pixi` (`<Pixi.*>`, dual WGSL/GLSL shaders), and `svelte-brush/three` (`<Three.*>`, TSL compilation, `migrateThrelteCode()`).
- **Native Engine Runtime Bridge:** Optional live `runtime` bindings delegating `<Mesh shader>` to native `ShaderMaterial`, `<Asset kind="gltf">` to `SceneLoader.ImportMeshAsync` / `GLTFLoader` / `Assets.load`, and `adapter.raycast()` to `scene.pick` / `Raycaster`.
- **WebGPU Compute & Automatic WebGL2 Fallback:** `WebGPUComputeRunner` dispatching WGSL compute pipelines on hardware `GPUDevice` instances with validation error scopes and uniform/storage buffer management.
- **Runes-Driven 3D Physics:** 2-substep `PhysicsWorld` with Box/Cylinder/Sphere narrowphase collisions, rotational inertia, Coulomb friction, Hookean spring tethers, Archimedes wave-tank buoyancy, `<Joint>` constraints (`distance`, `ball-socket`, `hinge`), and pluggable `PhysicsBackend` support (`setBackend()`).
- **SvelteKit Asset & SSR Helpers (`svelte-brush/kit`):** `preloadSceneAssets()`, `createAssetStore()`, `parseAssetPayload()`, `detectWebGPUCapability()`, and `serializeSceneForSSR()`.
