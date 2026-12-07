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
export { InputManager, type InputManagerOptions } from './core/InputManager.js';
export {
    TouchControls,
    type TouchControlsOptions,
    type TouchButtonBinding
} from './core/TouchControls.js';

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

export { PhysicsEngine, type PhysicsEngineOptions } from './physics/PhysicsEngine.js';
export { RigidBody, type RigidBodyOptions, type BodyType } from './physics/RigidBody.js';
export { Joint, type JointOptions, type JointType } from './physics/Joint.js';
export {
    Collider,
    BoxCollider,
    SphereCollider,
    HeightfieldCollider,
    MeshCollider,
    type ColliderType
} from './physics/Colliders.js';

