// lumina/index.js
// Central entry point for LuminaEngine
// author: Nazaryan A.K.
// github: @Sl1dee36

export const VERSION = '1.6.0';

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
    Collider,
    BoxCollider,
    SphereCollider,
    HeightfieldCollider,
    MeshCollider
} from './physics/Colliders.js';
