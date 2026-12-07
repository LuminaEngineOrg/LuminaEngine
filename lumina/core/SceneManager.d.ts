import type { Engine } from './Engine.js';
import type { Scene, SceneOptions } from './Scene.js';

export type SceneFactory = (engine: Engine) => Scene | Promise<Scene>;
export type SceneSource = Scene | string | SceneFactory;

export interface LoadSceneOptions {
    mode?: 'single' | 'additive';
    setActive?: boolean;
    disposePrevious?: boolean;
}

export interface UnloadSceneOptions {
    dispose?: boolean;
}

export class SceneManager {
    engine: Engine;
    loadedScenes: Scene[];
    activeScene: Scene | null;

    constructor(engine: Engine);

    register(name: string, sceneOrFactory: Scene | SceneFactory): this;
    unregister(name: string): boolean;
    createScene(name: string, options?: SceneOptions, register?: boolean): Scene;
    getScene(name: string): Scene | null;
    hasScene(name: string): boolean;
    getActiveScenes(): Scene[];

    loadScene(sceneOrName: SceneSource, options?: LoadSceneOptions): Promise<Scene>;
    unloadScene(sceneOrName: Scene | string, options?: UnloadSceneOptions): Promise<boolean>;
    setActiveScene(sceneOrName: Scene | string): Scene;

    fixedUpdate(fixedDeltaTime: number): void;
    update(deltaTime: number): void;
    lateUpdate(deltaTime: number): void;
    dispose(): void;
}

export default SceneManager;

