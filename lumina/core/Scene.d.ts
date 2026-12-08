import type * as THREE from 'three';
import type { CameraComponent } from '../graphics/CameraComponent.js';
import type { Engine } from './Engine.js';
import type { EventBus, EventListener, UnsubscribeFn } from './EventBus.js';
import type { GameObject } from './GameObject.js';

export interface SceneFogOptions {
    type?: 'linear' | 'exp2';
    color?: number | string | THREE.Color;
    near?: number;
    far?: number;
    density?: number;
}

export interface SceneSkyboxOptions {
    setEnvironment?: boolean;
    equirectangular?: boolean;
}

export interface DefaultLightingOptions {
    ambientColor?: number | string | THREE.Color;
    ambientIntensity?: number;
    sunColor?: number | string | THREE.Color;
    sunIntensity?: number;
    sunPosition?: { x: number; y: number; z: number };
    shadows?: boolean;
    shadowExtent?: number;
    shadowMapSize?: number;
    shadowNear?: number;
    shadowFar?: number;
    shadowBias?: number;
    shadowNormalBias?: number;
}

export interface SceneOptions {
    threeScene?: THREE.Scene;
    background?: number | string | THREE.Color | THREE.Texture | null;
    fog?: THREE.Fog | THREE.FogExp2 | SceneFogOptions | null;
    environment?: THREE.Texture | null;
    clearDepthOnAdditive?: boolean;
}

export class Scene {
    id: number;
    name: string;
    threeScene: THREE.Scene;
    gameObjects: GameObject[];
    lights: THREE.Light[];
    cameras: CameraComponent[];
    activeCamera: CameraComponent | null;
    active: boolean;
    loaded: boolean;
    engine: Engine | null;
    clearDepthOnAdditive: boolean;
    events: EventBus;
    userData: Record<string, any>;

    constructor(name?: string, options?: SceneOptions);

    on<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    once<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    off(event: string, listener?: Function, context?: unknown): boolean;
    emit(event: string, ...args: any[]): boolean;

    setBackground(background: number | string | THREE.Color | THREE.Texture | null): this;
    setSkybox(skybox: THREE.CubeTexture | THREE.Texture | string[] | null, options?: SceneSkyboxOptions): this;
    setEnvironment(texture: THREE.Texture | null): this;
    setFog(fogOrOptions: THREE.Fog | THREE.FogExp2 | SceneFogOptions | null): this;
    clearFog(): this;

    addLight<T extends THREE.Light>(light: T): T;
    removeLight(light: THREE.Light): this;
    addDefaultLighting(options?: DefaultLightingOptions): {
        ambient: THREE.AmbientLight;
        directional: THREE.DirectionalLight;
    };

    addGameObject(gameObject: GameObject, parent?: GameObject | null): GameObject;
    removeGameObject(gameObject: GameObject): boolean;
    findByName(name: string): GameObject | null;
    findByTag(tag: string): GameObject[];
    findById(id: number): GameObject | null;
    registerCamera(cameraComponent: CameraComponent): CameraComponent;
    unregisterCamera(cameraComponent: CameraComponent): boolean;
    getCameras(): CameraComponent[];
    setActiveCamera(cameraOrName: CameraComponent | GameObject | string | null): CameraComponent | null;
    setWireframe(wireframeEnabled: boolean): void;

    onLoad(engine: Engine): void | Promise<void>;
    onUnload(): void | Promise<void>;
    onActivate(): void;
    onDeactivate(): void;
    fixedUpdate(fixedDeltaTime: number): void;
    update(deltaTime: number): void;
    lateUpdate(deltaTime: number): void;
    dispose(): void;
}

export default Scene;

