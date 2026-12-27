# Changelog

## 0.8.0

### Features

- **Zero-Boilerplate Package Loaders (`loadThreeRuntime`, `loadBabylonRuntime`):** Exported tree-shaken `loadBabylonRuntime()` from `svelte-brush` / `svelte-brush/babylon` and `loadThreeRuntime({ gltf, bloom })` from `svelte-brush` / `svelte-brush/three`.
- **Ergonomic Core Helpers (`focusNode`, `importSceneJson`, `useSpring3D`, `createSpring3D`):** Added `stage.focusNode(idOrName)` + `useCamera().focusNode`, `stage.importSceneJson(json)` round-trip + Inspector **Import JSON**, and `useSpring3D` / `createSpring3D`.
- **New Primitives (`<Grid>`, `<Audio>`):** Added cross-engine 3D reference `<Grid />` (Three `GridHelper`, Babylon `CreateLineSystem`, Software 3D) and spatial Web Audio `<Audio />`.
- **Stage Production Polish & A11y:** Added `quality="low" | "medium" | "high"` DPR scaling, `respectReducedMotion` (`prefers-reduced-motion: reduce`), dynamic `grab`/`grabbing`/`pointer` cursors, and keyboard orbit/zoom/reset (`Arrow*`, `+`/`-`, `R`).
- **Showcase & Docs:** Added `/playground` interactive sandbox, `/examples` Recipe 5 (`3D GPU Data Viz + <Grid>`), and synced `README.md`.

## 0.7.0

### Features

- **Real Animated `.glb` & Live Rapier WASM Demo:** Upgraded `static/assets/models/core-reactor.glb` to a spec-compliant glTF 2.0 binary with PBR materials and dual keyframe clips (`IdleSpin`, `PulseHover`), and added live GLB clip switching, `<PostProcess bloom />` toggle, and **Built-in vs. Rapier WASM** solver switching on `/demos`.
- **Three.js `<PostProcess>` Bloom Parity:** Added optional `EffectComposer`, `RenderPass`, and `UnrealBloomPass` wiring to `createThreeAdapter` with reactive `bloom`, `bloomThreshold`, and `bloomIntensity` updates, resize handling, and disposal.
- **Tree-Shaken Babylon & Three Loaders:** Added `loadBabylonRuntime()` (subpath `@babylonjs/core/*` imports) and `loadThreeRuntime()` (`three` + `GLTFLoader` + `EffectComposer`/`UnrealBloomPass`) for the showcase routes, cutting lazy Babylon chunk size significantly.

## 0.6.0

### Features

- **Procedural IBL, Babylon Bloom & `customGeometry`:** Added procedural equirectangular/PMREM IBL presets in `<Environment>`, `DefaultRenderingPipeline` bloom in Babylon `<PostProcess>`, and `<Mesh customGeometry={...} />` vertex/index buffer support across Three.js, Babylon.js, and the software fallback renderer.
- **Mobile Optimization & E2E Coverage:** Eliminated `390×844` horizontal overflow across `/`, `/examples`, `/demos`, and `/docs`, guarded `<Html>`/`<Inspector>` gizmos within canvas bounds, indexed `/examples` & `/docs` in `⌘K`, and added unit + mobile E2E tests.

## 0.5.0

### Features

- **Layer 1 Escape Hatches & Lifecycle Hooks:** Added `bind:ref`, `args` (`constructorArgs`), `oncreate`, and `...rest` native property forwarding (`nativeProps`) across `<ProxyNode>` / `<Three.*>` / `<Babylon.*>` / `<Pixi.*>` and core Layer 2 primitives (`<Mesh>`, `<InstancedMesh>`, `<Camera>`, `<Line>`).
- **Camera Ergonomics & `flyTo()`:** Added `minDistance`, `maxDistance`, `damping`, `autoOrbit`, `autoOrbitSpeed`, and `panLimit` to `<Camera>`, `bind:stage` on `<Stage>`, plus `stage.flyTo(...)` eased transitions and `useCamera()`.
- **New Scene Primitives (`<Html>`, `<Environment>`, `<PostProcess>`, `<Line>`):** Added 3D-projected Svelte DOM overlays (`<Html>`), procedural IBL presets + ACES/Neutral tone mapping (`<Environment>`), thin cross-engine `<PostProcess>`, and `<Line>` polylines across Three, Babylon, Pixi, and Canvas2D.
- **Inspector Gizmos & Physics Stepping:** Added opt-in 3D axis translate gizmos (`gizmos`), physics Play/Pause/Step controls, and Scene JSON export (`exportSceneJson()`) to `<Inspector>`.
- **Showcase Site Upgrade:** Added `/examples` interactive recipe gallery (`Product Configurator`, `Hybrid 3D + Pixi HUD`, `Compute + InstancedMesh Swarm`, `Dual-Engine Parity`), hero Live GPU mode switcher on `/`, and sticky TOC + escape-hatch/Rapier guides on `/docs`.

## 0.4.0

### Features

- **Official `svelte-brush/rapier` Subpath (`createRapierBackend`):** Added opt-in Rapier3D WASM `PhysicsBackend` integration (`./rapier` export with optional `@dimforge/rapier3d-compat` peer dependency), supporting dynamic/fixed/kinematic bodies, sphere/box/cylinder colliders, spherical & revolute impulse joints, `applyImpulseAll`, and clean teardown.
- **Native `<InstancedMesh>` Primitive:** Added `<InstancedMesh>` backed by `THREE.InstancedMesh`, Babylon `thinInstanceSetBuffer`, Pixi `Graphics` batches, and Canvas2D batched projection, with optional `computeSource` linkage to `<Compute>`.
- **Per-Mesh PBR Texture Maps:** Added `map`, `normalMap`, `roughnessMap`, `aoMap`, and `uvScale` props to `<Mesh>` and `<InstancedMesh>` with cached texture loading and root-level disposal across `three` and `babylon`.
- **Node `ondrag` Interaction & Native `GPUDevice` Extraction:** Wired node-level `ondrag` pointer projection (`dragOrbitPoint`) in `<Stage>`, extracted native `GPUDevice` handles from `WebGPURenderer` / `WebGPUEngine` / Pixi `WebGPURenderer`, and added async non-blocking staging readback (`getComputePositions`) to `WebGPUComputeRunner`.
- **Live `/demos` & E2E Coverage:** Added `<InstancedMesh>` and draggable `ondrag` beacon demos to `/demos` and verified them in Playwright E2E tests.

## 0.3.1

### Added & Fixed

- **Viewport Touch & Pan Controls (`Stage.svelte`):** Added multi-touch pinch-to-zoom, two-finger touch pan, Shift+drag / right-click drag panning via `panOrbitTarget()`, `OrbitState.target` camera syncing across `babylon`, `three`, and the software renderer, and defensive `setPointerCapture` / `releasePointerCapture` guards.
- **Docs & Metadata Accuracy:** Fixed `<RigidBody name="..." />` examples (`README.md` and `/docs`), aligned `/docs` and `/` subpath names (`svelte-brush/core`, `svelte-brush/kit`, etc.) and version display (`siteConfig.version`), clarified `<Compute>` vs `WebGPUComputeRunner`, and documented shadows, GLTF animations, and dev/CI test scripts.

## 0.3.0

### Features

- **Babylon.js 9 Instanced `<Compute>` Particles:** Replaced the empty `TransformNode` with animated emissive instanced particle clouds (`galaxy`, `boids`, `vortex`, `wave`) and particle count telemetry in `babylonAdapter`.
- **Native Hybrid `<Layer>` Overlay Canvas:** `StageController` automatically creates an aligned transparent Pass-2 overlay `<canvas>` when mounting `<Layer adapter={pixiAdapter}>` over a live native 3D engine (`three` or `babylon`), hydrating layer nodes cleanly, keeping pointer raycast blocking active, and toggling cleanly on `/demos`.
- **Shadows, GLTF Animations & Asset Lifecycle Hooks:** Added `castShadow`, `receiveShadow`, `shadowMapSize`, `autoplay`, `animation`, `onload`, and `onerror` across `<Light>`, `<Mesh>`, `<RigidBody>`, `<Asset>`, `babylon.ts` (`ShadowGenerator`, `animationGroups`), and `three.ts` (`shadowMap`, `AnimationMixer`).

## 0.2.1

### Fixed

- **Babylon.js 9 WebGPU Swapchain & WGSL Shaders:** Added `engine.beginFrame()` / `engine.endFrame()` around `scene.render()` so `BABYLON.WebGPUEngine` flushes frames cleanly to the canvas swapchain, registered Babylon-dialect WGSL vertex/fragment shaders in `ShaderStore.ShadersStoreWGSL` with `ShaderLanguage.WGSL` and `needAlphaBlending`, and refined `CreateTorus` / `CreateIcoSphere` geometry sizing.
- **Demos & Site Metadata:** Rendered `<code>` tags instead of literal backticks in `/demos` description copy and synced `siteConfig.version`.

## 0.2.0

### Features

- **Deeper Native Engine Parity:** Added live `ArcRotateCamera`/`PerspectiveCamera` orbit sync & resize handling, `TransformNode`/`Group` parent-child hierarchy, `PBRMaterial`/`MeshPhysicalMaterial` updates, live `ShaderMaterial` `uTime` uniform ticks, `DynamicTexture`/`CanvasTexture` billboard `<Text>`, rounded `PIXI.Graphics` HUD cards, `<Compute>` native particle buffers (`THREE.Points` / `PIXI.Graphics`), `TextureLoader`/`RGBELoader`/`CubeTexture` asset loading, and live Pixi bounds raycasting across `babylon`, `pixi`, and `three` adapters.
- **Live Native Engine Showcase (`/demos`):** Added prerendered `/demos` route dynamically importing published `three`, `pixi.js`, and `@babylonjs/core` bundles with canvas isolation, raycasting, and physics demos.
- **Official SvelteKit Starter Template:** Added standalone Svelte 5 + SvelteKit 3 + Tailwind v4 starter under `templates/sveltekit-starter`.
- **Packaging & Verification:** Added Playwright E2E suite (`test:e2e`), packed-tarball smoke test (`test:pack`), starter template build check (`test:starter`), and `publint` CI checks.

## 0.1.0

Initial public release of **svelte-brush (USSG)** — Universal Svelte Scene Graph for Svelte 5 and SvelteKit 3.

### Features

- **Renderer-Agnostic Layer 2 Primitives:** `<Stage>`, `<Group>`, `<Layer>`, `<Camera>`, `<Light>`, `<Mesh>`, `<RigidBody>`, `<Joint>`, `<Text>`, `<Asset>`, `<Sprite>`, `<Compute>`, `<Inspector>`, and `<ProxyNode>`.
- **Layer 1 Engine Adapters & Dynamic Proxies:** `svelte-brush/babylon` (`<Babylon.*>`, `injectBabylonScene()`), `svelte-brush/pixi` (`<Pixi.*>`, dual WGSL/GLSL shaders), and `svelte-brush/three` (`<Three.*>`, TSL compilation, `migrateThrelteCode()`).
- **Native Engine Runtime Bridge:** Optional live `runtime` bindings delegating `<Mesh shader>` to native `ShaderMaterial`, `<Asset kind="gltf">` to `SceneLoader.ImportMeshAsync` / `GLTFLoader` / `Assets.load`, and `adapter.raycast()` to `scene.pick` / `Raycaster`.
- **WebGPU Compute & Automatic WebGL2 Fallback:** `WebGPUComputeRunner` dispatching WGSL compute pipelines on hardware `GPUDevice` instances with validation error scopes and uniform/storage buffer management.
- **Runes-Driven 3D Physics:** 2-substep `PhysicsWorld` with Box/Cylinder/Sphere narrowphase collisions, rotational inertia, Coulomb friction, Hookean spring tethers, Archimedes wave-tank buoyancy, `<Joint>` constraints (`distance`, `ball-socket`, `hinge`), and pluggable `PhysicsBackend` support (`setBackend()`).
- **SvelteKit Asset & SSR Helpers (`svelte-brush/kit`):** `preloadSceneAssets()`, `createAssetStore()`, `parseAssetPayload()`, `detectWebGPUCapability()`, and `serializeSceneForSSR()`.
