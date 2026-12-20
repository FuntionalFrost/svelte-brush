import type { BabylonRuntimeNamespace, ThreeRuntimeNamespace } from '#lib';

/**
 * Dynamically loads Three.js core + GLTFLoader + EffectComposer/UnrealBloomPass
 * on demand without bloating the initial route bundle.
 */
export async function loadThreeRuntime(): Promise<ThreeRuntimeNamespace> {
	const [threeCore, gltfMod, composerMod, renderPassMod, bloomPassMod] = await Promise.all([
		import('three'),
		// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
		import('three/examples/jsm/loaders/GLTFLoader.js'),
		// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
		import('three/examples/jsm/postprocessing/EffectComposer.js'),
		// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
		import('three/examples/jsm/postprocessing/RenderPass.js'),
		// @ts-expect-error three/examples/jsm lacks bundled .d.ts without @types/three
		import('three/examples/jsm/postprocessing/UnrealBloomPass.js')
	]);

	return {
		...(threeCore as unknown as ThreeRuntimeNamespace),
		GLTFLoader: gltfMod.GLTFLoader as unknown as ThreeRuntimeNamespace['GLTFLoader'],
		EffectComposer:
			composerMod.EffectComposer as unknown as ThreeRuntimeNamespace['EffectComposer'],
		RenderPass: renderPassMod.RenderPass as unknown as ThreeRuntimeNamespace['RenderPass'],
		UnrealBloomPass:
			bloomPassMod.UnrealBloomPass as unknown as ThreeRuntimeNamespace['UnrealBloomPass']
	};
}

/**
 * Dynamically loads tree-shaken `@babylonjs/core/*` subpath modules instead of the
 * full `@babylonjs/core` barrel, trimming megabytes from the lazy Babylon chunk.
 */
export async function loadBabylonRuntime(): Promise<BabylonRuntimeNamespace> {
	const [
		{ Engine },
		{ WebGPUEngine },
		{ Scene },
		{ ArcRotateCamera },
		{ FreeCamera },
		{ HemisphericLight },
		{ DirectionalLight },
		{ PointLight },
		{ ShadowGenerator },
		{ Vector3 },
		{ Color3, Color4 },
		{ StandardMaterial },
		{ PBRMaterial },
		{ ShaderMaterial },
		{ Effect },
		{ ShaderStore },
		{ ShaderLanguage },
		{ Texture },
		{ CubeTexture },
		{ DynamicTexture },
		{ TransformNode },
		{ Mesh },
		{ VertexData },
		{ MeshBuilder },
		{ DefaultRenderingPipeline }
	] = await Promise.all([
		import('@babylonjs/core/Engines/engine.js'),
		import('@babylonjs/core/Engines/webgpuEngine.js'),
		import('@babylonjs/core/scene.js'),
		import('@babylonjs/core/Cameras/arcRotateCamera.js'),
		import('@babylonjs/core/Cameras/freeCamera.js'),
		import('@babylonjs/core/Lights/hemisphericLight.js'),
		import('@babylonjs/core/Lights/directionalLight.js'),
		import('@babylonjs/core/Lights/pointLight.js'),
		import('@babylonjs/core/Lights/Shadows/shadowGenerator.js'),
		import('@babylonjs/core/Maths/math.vector.js'),
		import('@babylonjs/core/Maths/math.color.js'),
		import('@babylonjs/core/Materials/standardMaterial.js'),
		import('@babylonjs/core/Materials/PBR/pbrMaterial.js'),
		import('@babylonjs/core/Materials/shaderMaterial.js'),
		import('@babylonjs/core/Materials/effect.js'),
		import('@babylonjs/core/Engines/shaderStore.js'),
		import('@babylonjs/core/Materials/shaderLanguage.js'),
		import('@babylonjs/core/Materials/Textures/texture.js'),
		import('@babylonjs/core/Materials/Textures/cubeTexture.js'),
		import('@babylonjs/core/Materials/Textures/dynamicTexture.js'),
		import('@babylonjs/core/Meshes/transformNode.js'),
		import('@babylonjs/core/Meshes/mesh.js'),
		import('@babylonjs/core/Meshes/mesh.vertexData.js'),
		import('@babylonjs/core/Meshes/meshBuilder.js'),
		import('@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js'),
		import('@babylonjs/core/Helpers/sceneHelpers.js'),
		import('@babylonjs/core/Meshes/instancedMesh.js'),
		import('@babylonjs/core/Meshes/thinInstanceMesh.js'),
		import('@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js'),
		import('@babylonjs/core/Culling/ray.js')
	]);

	return {
		Engine,
		WebGPUEngine,
		Scene,
		ArcRotateCamera,
		FreeCamera,
		HemisphericLight,
		DirectionalLight,
		PointLight,
		ShadowGenerator,
		Vector3,
		Color3,
		Color4,
		StandardMaterial,
		PBRMaterial,
		ShaderMaterial,
		Effect,
		ShaderStore,
		ShaderLanguage,
		Texture,
		CubeTexture,
		DynamicTexture,
		TransformNode,
		Mesh,
		VertexData,
		MeshBuilder,
		DefaultRenderingPipeline
	} as unknown as BabylonRuntimeNamespace;
}
