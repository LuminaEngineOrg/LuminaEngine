// lumina/index.js
// Central entry point for LuminaEngine
// author: Nazaryan A.K.
// github: @Sl1dee36

export const VERSION = '2.0.1';

export { Engine } from './core/Engine.js';
export { Scene } from './core/Scene.js';
export { SceneManager } from './core/SceneManager.js';
export { EventBus } from './core/EventBus.js';
export { TimeManager } from './core/TimeManager.js';
export { GameObject } from './core/GameObject.js';
export { Component } from './core/Component.js';
export { Renderer } from './core/Renderer.js';
export { InputManager } from './core/InputManager.js';
export { TouchControls } from './core/TouchControls.js';

export {
    CustomMaterial,
    validateGLSL,
    DEFAULT_VERTEX_SHADER,
    DEFAULT_FRAGMENT_SHADER
} from './graphics/CustomMaterial.js';
export {
    ShaderSystem,
    LUBENCH_SHADER_PRESETS,
    compileLuBenchShaderGraph
} from './graphics/ShaderSystem.js';
export {
    PostProcessingPipeline,
    LuminaBloomPass,
    ColorGradingShader,
    TONE_MAPPING_MODES,
    resolveToneMapping
} from './graphics/PostProcessing.js';
export { CameraComponent } from './graphics/CameraComponent.js';
export {
    OrbitCamera,
    FirstPersonCamera,
    FollowCamera
} from './graphics/CameraControllers.js';
export {
    EnvironmentSystem,
    ENVIRONMENT_PRESETS,
    createProceduralSky
} from './graphics/EnvironmentSystem.js';

export { AssetManager } from './assets/AssetManager.js';
export {
    LuAssetBundle,
    parseLuAssetManifest,
    buildGeometryFromMeshData,
    parseShaderUniforms,
    loadPBRTextureSet,
    createPBRMaterial,
    createLuShaderMaterial,
    resolveAssetPath
} from './assets/LuAssetLoader.js';

export { PhysicsEngine } from './physics/PhysicsEngine.js';
export { RigidBody } from './physics/RigidBody.js';
export { Joint } from './physics/Joint.js';
export {
    CollisionLayers,
    Collider,
    BoxCollider,
    SphereCollider,
    CapsuleCollider,
    HeightfieldCollider,
    MeshCollider
} from './physics/Colliders.js';
export { SpatialHashGrid, Octree } from './physics/Broadphase.js';
export { TriangleBVH, closestPointOnTriangle, intersectRayTriangle } from './physics/BVH.js';

export { AnimationComponent } from './animation/AnimationComponent.js';
export { AudioEngine, AudioSourceComponent } from './audio/AudioEngine.js';
export {
    ParticleSystem,
    ParticlePresets,
    evaluateScalarCurve,
    evaluateColorGradient
} from './effects/ParticleSystem.js';
export {
    Prefab,
    PrefabSystem,
    SceneSerializer
} from './serialization/PrefabSystem.js';

export {
    DebugOverlay,
    DebugGizmos,
    DebugSystem
} from './debug/DebugTools.js';
export { LiveLinkClient } from './devtools/LiveLinkClient.js';
export {
    LODComponent,
    InstanceBatcher,
    CullHintComponent
} from './graphics/RenderOptimizer.js';
export {
    UICanvas,
    computeWidgetRect,
    drawGameCursor
} from './ui/UICanvas.js';
export {
    AdaptiveTerrain,
    buildAdaptiveTerrainMesh
} from './terrain/AdaptiveTerrain.js';
