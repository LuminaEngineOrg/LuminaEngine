import type * as THREE from 'three';
import type { AssetManager, AssetManagerOptions } from '../assets/AssetManager.js';
import type { AudioEngine, AudioEngineOptions } from '../audio/AudioEngine.js';
import type { CameraComponent } from '../graphics/CameraComponent.js';
import type { EnvironmentSystem } from '../graphics/EnvironmentSystem.js';
import type { PostProcessingOptions, PostProcessingPipeline } from '../graphics/PostProcessing.js';
import type { ShaderSystem } from '../graphics/ShaderSystem.js';
import type { PhysicsEngine, PhysicsEngineOptions } from '../physics/PhysicsEngine.js';
import type { PrefabSystem } from '../serialization/PrefabSystem.js';
import type { DebugSystem, DebugSystemOptions } from '../debug/DebugTools.js';
import type { LiveLinkClient, LiveLinkOptions } from '../devtools/LiveLinkClient.js';
import type { UICanvas, UICanvasOptions } from '../ui/UICanvas.js';
import type { EventBus, EventListener, UnsubscribeFn } from './EventBus.js';
import type { GameObject } from './GameObject.js';
import type { InputManager, InputManagerOptions } from './InputManager.js';
import type { Renderer, RendererOptions } from './Renderer.js';
import type { Scene } from './Scene.js';
import type { LoadSceneOptions, SceneManager, SceneSource, UnloadSceneOptions } from './SceneManager.js';
import type { TimeManager, TimeManagerOptions, TimeStepResult } from './TimeManager.js';

export interface EngineOptions {
    headless?: boolean;
    renderer?: RendererOptions;
    postProcessing?: PostProcessingOptions;
    physics?: PhysicsEngineOptions;
    input?: InputManagerOptions;
    time?: TimeManagerOptions;
    assets?: AssetManagerOptions;
    audio?: AudioEngineOptions;
    debug?: DebugSystemOptions;
    liveLink?: LiveLinkOptions;
    ui?: UICanvasOptions;
    maxDeltaTime?: number;
    defaultSceneName?: string;
}

export class Engine {
    events: EventBus;
    time: TimeManager;
    headless: boolean;
    renderer: Renderer | null;
    inputManager: InputManager;
    physicsEngine: PhysicsEngine;
    assets: AssetManager;
    shaders: ShaderSystem;
    postProcessing: PostProcessingPipeline;
    environment: EnvironmentSystem;
    audio: AudioEngine;
    prefabs: PrefabSystem;
    debug: DebugSystem;
    liveLink: LiveLinkClient;
    ui: UICanvas;
    sceneManager: SceneManager;
    lastTime: number;
    isRunning: boolean;

    constructor(canvasOrId: string | HTMLCanvasElement | null, options?: EngineOptions);

    on<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    once<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    off(event: string, listener?: Function, context?: unknown): boolean;
    emit(event: string, ...args: any[]): boolean;

    get activeScene(): Scene | null;
    get activeCamera(): CameraComponent | null;
    getActiveThreeCamera(): THREE.Camera | null;
    setActiveCamera(cameraOrName: CameraComponent | GameObject | string | null): CameraComponent | null;
    get scenes(): Scene[];
    get gameObjects(): GameObject[];
    get maxDeltaTime(): number;
    set maxDeltaTime(value: number);

    loadScene(sceneOrName: SceneSource, options?: LoadSceneOptions): Promise<Scene>;
    unloadScene(sceneOrName: Scene | string, options?: UnloadSceneOptions): Promise<boolean>;

    addGameObject(gameObject: GameObject, parent?: GameObject | null): GameObject;
    removeGameObject(gameObject: GameObject): boolean;
    findByName(name: string): GameObject | null;
    findByTag(tag: string): GameObject[];
    setRenderMode(wireframeEnabled: boolean): void;

    start(): void;
    stop(): void;
    step(rawDeltaSeconds: number): TimeStepResult;
    gameLoop(currentTime?: number): void;
    dispose(): void;
}

export default Engine;

