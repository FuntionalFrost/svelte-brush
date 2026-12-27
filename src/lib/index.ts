// Core USSG Engine, Context, Runes & Shaders
export * from './core/index.js';

// Layer 1 Adapters & Dynamic Proxies (+ Threlte Migration Codemod)
export * from './adapters/index.js';

// Layer 2 Unified Semantic Svelte 5 Primitives & Universal Inspector
export { default as Stage } from './components/Stage.svelte';
export type { StageProps } from './components/Stage.svelte';
export { default as Group } from './components/Group.svelte';
export type { GroupProps } from './components/Group.svelte';
export { default as Layer } from './components/Layer.svelte';
export type { LayerProps } from './components/Layer.svelte';
export { default as Camera } from './components/Camera.svelte';
export type { CameraProps } from './components/Camera.svelte';
export { default as Light } from './components/Light.svelte';
export type { LightProps } from './components/Light.svelte';
export { default as Mesh } from './components/Mesh.svelte';
export type { MeshProps } from './components/Mesh.svelte';
export { default as InstancedMesh } from './components/InstancedMesh.svelte';
export type { InstancedMeshProps } from './components/InstancedMesh.svelte';
export { default as RigidBody } from './components/RigidBody.svelte';
export type { RigidBodyProps } from './components/RigidBody.svelte';
export { default as Joint } from './components/Joint.svelte';
export type { JointProps } from './components/Joint.svelte';
export { default as Text } from './components/Text.svelte';
export type { TextProps } from './components/Text.svelte';
export { default as Asset } from './components/Asset.svelte';
export type { AssetProps } from './components/Asset.svelte';
export { default as Sprite } from './components/Sprite.svelte';
export type { SpriteProps } from './components/Sprite.svelte';
export { default as Compute } from './components/Compute.svelte';
export type { ComputeProps } from './components/Compute.svelte';
export { default as Inspector } from './components/Inspector.svelte';
export type { InspectorProps } from './components/Inspector.svelte';
export { default as ProxyNode } from './components/ProxyNode.svelte';
export type { ProxyNodeProps } from './components/ProxyNode.svelte';
export { default as Html } from './components/Html.svelte';
export type { HtmlProps } from './components/Html.svelte';
export { default as Environment } from './components/Environment.svelte';
export type { EnvironmentProps } from './components/Environment.svelte';
export { default as PostProcess } from './components/PostProcess.svelte';
export type { PostProcessProps } from './components/PostProcess.svelte';
export { default as Line } from './components/Line.svelte';
export type { LineProps } from './components/Line.svelte';
export { default as Grid } from './components/Grid.svelte';
export type { GridProps } from './components/Grid.svelte';
export { default as Audio } from './components/Audio.svelte';
export type { AudioProps } from './components/Audio.svelte';

// SvelteKit-Native Asset Pipeline, SSR Serialization & Capability Detection
export * from './kit/index.svelte.js';
