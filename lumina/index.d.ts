export declare const VERSION: string;

export { Engine, type EngineOptions } from './core/Engine.js';
export {
    Scene,
    type SceneOptions,
    type SceneFogOptions,
    type SceneSkyboxOptions,
    type DefaultLightingOptions
} from './core/Scene.js';
export {
    SceneManager,
    type SceneFactory,
    type SceneSource,
    type LoadSceneOptions,
    type UnloadSceneOptions
} from './core/SceneManager.js';
export {
    EventBus,
    type EventListener,
    type UnsubscribeFn
} from './core/EventBus.js';
export {
    TimeManager,
    type TimeManagerOptions,
    type TimeStepResult
} from './core/TimeManager.js';
export { GameObject } from './core/GameObject.js';
export { Component, type ComponentConstructor } from './core/Component.js';
export { Renderer, type RendererOptions } from './core/Renderer.js';
export {
    InputManager,
    type InputManagerOptions,
    type CursorMode,
    type NativeCursorBridge
} from './core/InputManager.js';
export {
    TouchControls,
    type TouchControlsOptions,
    type TouchButtonBinding
} from './core/TouchControls.js';

export {
    CustomMaterial,
    validateGLSL,
    DEFAULT_VERTEX_SHADER,
    DEFAULT_FRAGMENT_SHADER,
    type GLSLValidationError,
    type GLSLValidationResult,
    type CustomMaterialOptions,
    type HotReloadPatch,
    type HotReloadResult
} from './graphics/CustomMaterial.js';
export {
    ShaderSystem,
    LUBENCH_SHADER_PRESETS,
    compileLuBenchShaderGraph,
    type LuBenchShaderPreset,
    type LuBenchShaderGraphNode,
    type LuBenchShaderGraphEdge,
    type LuBenchShaderGraph,
    type CompiledShaderGraphResult
} from './graphics/ShaderSystem.js';
export {
    PostProcessingPipeline,
    LuminaBloomPass,
    ColorGradingShader,
    TONE_MAPPING_MODES,
    resolveToneMapping,
    type ToneMappingMode,
    type AntiAliasingMode,
    type BloomOptions,
    type SSAOOptions,
    type ColorGradingOptions,
    type VignetteOptions,
    type PostProcessingOptions
} from './graphics/PostProcessing.js';
export {
    CameraComponent,
    type CameraProjectionType,
    type CameraComponentOptions
} from './graphics/CameraComponent.js';
export {
    OrbitCamera,
    FirstPersonCamera,
    FollowCamera,
    type OrbitCameraOptions,
    type FirstPersonCameraOptions,
    type FollowCameraOptions
} from './graphics/CameraControllers.js';
export {
    EnvironmentSystem,
    ENVIRONMENT_PRESETS,
    createProceduralSky,
    type EnvironmentPresetId,
    type ProceduralSkyOptions,
    type ProceduralSkyMesh,
    type EnvironmentPresetConfig,
    type ApplyEnvironmentPresetOptions,
    type LoadHDRIOptions
} from './graphics/EnvironmentSystem.js';

export {
    AssetManager,
    type AssetManagerOptions,
    type LoadAssetOptions,
    type LoadTextureOptions,
    type LoadLuAssetOptions,
    type PreloadItem,
    type AssetStats
} from './assets/AssetManager.js';
export {
    LuAssetBundle,
    parseLuAssetManifest,
    buildGeometryFromMeshData,
    parseShaderUniforms,
    loadPBRTextureSet,
    createPBRMaterial,
    createLuShaderMaterial,
    resolveAssetPath,
    type Vec3Like,
    type LuMeshData,
    type LuPBRMapsSpec,
    type LuTextureEntrySpec,
    type LuUniformDescriptor,
    type LuShaderSpec,
    type LuMaterialSpec,
    type LuPhysicsSpec,
    type LuJointSpec,
    type LuAssetObjectSpec,
    type LuAssetManifest,
    type LuAssetInstantiateOptions,
    type LuAssetInstantiateResult
} from './assets/LuAssetLoader.js';

export {
    PhysicsEngine,
    type PhysicsEngineOptions,
    type BroadphaseType,
    type SpatialQueryOptions,
    type RaycastHit
} from './physics/PhysicsEngine.js';
export { RigidBody, type RigidBodyOptions, type BodyType } from './physics/RigidBody.js';
export { Joint, type JointOptions, type JointType } from './physics/Joint.js';
export {
    CollisionLayers,
    Collider,
    BoxCollider,
    SphereCollider,
    CapsuleCollider,
    HeightfieldCollider,
    MeshCollider,
    type ColliderType,
    type ColliderOptions,
    type CapsuleColliderOptions,
    type MeshColliderOptions
} from './physics/Colliders.js';
export {
    SpatialHashGrid,
    Octree,
    type SpatialHashGridOptions,
    type OctreeOptions
} from './physics/Broadphase.js';
export {
    TriangleBVH,
    closestPointOnTriangle,
    intersectRayTriangle,
    type BVHOptions,
    type BVHRaycastHit
} from './physics/BVH.js';
export {
    AnimationComponent,
    type AnimationComponentOptions,
    type AnimationStateConfig,
    type AnimationPlayOptions,
    type AnimationCrossFadeOptions,
    type AnimationKeyframeEventData
} from './animation/AnimationComponent.js';
export {
    AudioEngine,
    AudioSourceComponent,
    type AudioEngineOptions,
    type ProceduralSoundOptions,
    type Play2DOptions,
    type AudioPlaybackHandle,
    type AudioSourceOptions
} from './audio/AudioEngine.js';
export {
    ParticleSystem,
    ParticlePresets,
    evaluateScalarCurve,
    evaluateColorGradient,
    type ParticleShape,
    type ParticleBlending,
    type ParticleGeometryType,
    type ParticlePresetName,
    type ScalarKeyframe,
    type ColorGradientStop,
    type ScalarCurve,
    type ParticleSystemOptions
} from './effects/ParticleSystem.js';
export {
    Prefab,
    PrefabSystem,
    SceneSerializer,
    type SerializedTransform,
    type SerializedComponent,
    type SerializedGameObject,
    type SerializedPrefab,
    type SerializedScene,
    type PrefabInstantiateOverrides,
    type ComponentSerializerHandlers
} from './serialization/PrefabSystem.js';
export {
    DebugOverlay,
    DebugGizmos,
    DebugSystem,
    type DebugStats,
    type DebugOverlayOptions,
    type DebugGizmosOptions,
    type DebugSystemOptions
} from './debug/DebugTools.js';
export {
    LiveLinkClient,
    type LiveLinkOptions,
    type LiveLinkMessage,
    type LiveLinkResult
} from './devtools/LiveLinkClient.js';
export {
    LODComponent,
    InstanceBatcher,
    CullHintComponent,
    type LODLevel,
    type LODComponentOptions,
    type InstanceBatchOptions,
    type InstanceBatchReport,
    type CullHintOptions
} from './graphics/RenderOptimizer.js';
export {
    UICanvas,
    computeWidgetRect,
    drawGameCursor,
    type UIAnchor,
    type UIWidgetKind,
    type GameCursorVariant,
    type UIRect,
    type UIWidget,
    type UIHudState,
    type GameCursorStyle,
    type UICanvasOptions
} from './ui/UICanvas.js';
export {
    AdaptiveTerrain,
    buildAdaptiveTerrainMesh,
    type TerrainBrushKind,
    type TerrainBrushFalloff,
    type AdaptiveTerrainConfig,
    type AdaptiveTerrainLodOptions,
    type AdaptiveTerrainStats,
    type AdaptiveTerrainMeshData,
    type TerrainLodEntry,
    type TerrainSculptBrush
} from './terrain/AdaptiveTerrain.js';
