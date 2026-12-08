// lumina/core/SceneManager.js
// Manages isolated scenes, single-scene switching, and additive scene loading
// author: Nazaryan A.K.
// github: @Sl1dee36

import { Scene } from './Scene.js';

export class SceneManager {
    /**
     * @param {import('./Engine.js').Engine} engine
     */
    constructor(engine) {
        this.engine = engine;
        /** @type {Map<string, Scene | ((engine: import('./Engine.js').Engine) => Scene | Promise<Scene>)>} */
        this._registry = new Map();
        /** @type {Scene[]} */
        this.loadedScenes = [];
        /** @type {Scene|null} */
        this.activeScene = null;
    }

    /**
     * Register a named Scene instance or factory function for later loading via loadScene(name).
     * @param {string} name
     * @param {Scene | ((engine: import('./Engine.js').Engine) => Scene | Promise<Scene>)} sceneOrFactory
     */
    register(name, sceneOrFactory) {
        if (!name || typeof name !== 'string') {
            throw new TypeError('SceneManager.register: name must be a non-empty string.');
        }
        this._registry.set(name, sceneOrFactory);
        return this;
    }

    /**
     * Remove a scene or factory from the registry.
     * @param {string} name
     */
    unregister(name) {
        return this._registry.delete(name);
    }

    /**
     * Helper to create a new Scene (and optionally register it by name).
     * @param {string} name
     * @param {Object} [options]
     * @param {boolean} [register=true]
     * @returns {Scene}
     */
    createScene(name, options = {}, register = true) {
        const scene = new Scene(name, options);
        if (register) {
            this.register(name, scene);
        }
        return scene;
    }

    /**
     * Return a currently loaded scene by name (or null).
     * @param {string} name
     * @returns {Scene|null}
     */
    getScene(name) {
        return this.loadedScenes.find(s => s.name === name) ?? null;
    }

    /**
     * Check whether a scene is currently loaded or registered.
     * @param {string} name
     * @returns {boolean}
     */
    hasScene(name) {
        return this.getScene(name) !== null || this._registry.has(name);
    }

    /**
     * Return all currently loaded scenes that are active.
     * @returns {Scene[]}
     */
    getActiveScenes() {
        return this.loadedScenes.filter(s => s.active);
    }

    /**
     * Load a scene by instance, registered name, or factory function.
     * Supports 'single' (replaces current scenes) and 'additive' (keeps existing scenes loaded).
     *
     * @param {Scene | string | ((engine: import('./Engine.js').Engine) => Scene | Promise<Scene>)} sceneOrName
     * @param {Object} [options]
     * @param {'single'|'additive'} [options.mode='single']
     * @param {boolean} [options.setActive] - Defaults to true in 'single' mode, or true if no activeScene exists
     * @param {boolean} [options.disposePrevious=true] - Dispose replaced scenes in 'single' mode
     * @returns {Promise<Scene>}
     */
    async loadScene(sceneOrName, options = {}) {
        const mode = options.mode ?? 'single';
        const disposePrevious = options.disposePrevious ?? true;

        const targetScene = await this._resolveScene(sceneOrName);

        if (mode === 'single') {
            for (const existing of [...this.loadedScenes]) {
                if (existing !== targetScene) {
                    await this.unloadScene(existing, { dispose: disposePrevious });
                }
            }
        }

        const alreadyLoaded = this.loadedScenes.includes(targetScene);
        if (!alreadyLoaded) {
            this.loadedScenes.push(targetScene);
            targetScene.active = true;
            await targetScene._attachToEngine(this.engine);
        } else {
            targetScene.active = true;
        }

        const shouldActivate = options.setActive !== undefined
            ? options.setActive
            : (mode === 'single' || this.activeScene === null);

        if (shouldActivate) {
            this.setActiveScene(targetScene);
        }

        targetScene.events.emit('scene:loaded', targetScene);
        this.engine.events.emit('scene:loaded', targetScene, mode);
        return targetScene;
    }

    /**
     * Unload a currently loaded scene by instance or name.
     * @param {Scene | string} sceneOrName
     * @param {Object} [options]
     * @param {boolean} [options.dispose=true]
     * @returns {Promise<boolean>}
     */
    async unloadScene(sceneOrName, options = {}) {
        const dispose = options.dispose ?? true;
        const scene = typeof sceneOrName === 'string'
            ? this.getScene(sceneOrName)
            : sceneOrName;

        if (!scene) return false;

        const index = this.loadedScenes.indexOf(scene);
        if (index === -1) return false;

        await scene.onUnload();

        const wasActive = this.activeScene === scene;
        this.loadedScenes.splice(index, 1);

        if (wasActive) {
            scene.onDeactivate();
            scene.events.emit('scene:deactivated', scene);
            this.engine.events.emit('scene:deactivated', scene);

            const fallback = this.loadedScenes[this.loadedScenes.length - 1] ?? null;
            this.activeScene = null;
            if (fallback) {
                this.setActiveScene(fallback);
            } else if (this.engine.renderer) {
                this.engine.renderer.scene = null;
            }
        }

        scene.events.emit('scene:unloaded', scene);

        if (dispose) {
            scene.dispose();
        } else {
            scene.active = false;
            scene.loaded = false;
        }

        this.engine.events.emit('scene:unloaded', scene);
        return true;
    }

    /**
     * Set the primary active scene among loaded scenes (syncs Renderer.scene).
     * @param {Scene | string} sceneOrName
     * @returns {Scene}
     */
    setActiveScene(sceneOrName) {
        const scene = typeof sceneOrName === 'string'
            ? this.getScene(sceneOrName)
            : sceneOrName;

        if (!scene || !this.loadedScenes.includes(scene)) {
            throw new Error(`SceneManager.setActiveScene: Scene "${typeof sceneOrName === 'string' ? sceneOrName : sceneOrName?.name}" is not loaded.`);
        }

        if (this.activeScene === scene) {
            if (this.engine.renderer) {
                this.engine.renderer.scene = scene.threeScene;
            }
            return scene;
        }

        const prev = this.activeScene;
        if (prev) {
            prev.onDeactivate();
            prev.events.emit('scene:deactivated', prev);
            this.engine.events.emit('scene:deactivated', prev);
        }

        this.activeScene = scene;
        scene.active = true;

        if (this.engine.renderer) {
            this.engine.renderer.scene = scene.threeScene;
            if (scene.activeCamera) {
                this.engine.renderer.camera = scene.activeCamera.threeCamera;
                scene.activeCamera.setAspect(this.engine.renderer.width / Math.max(this.engine.renderer.height, 1));
            } else {
                this.engine.renderer.resetToDefaultCamera?.();
            }
        }

        scene.onActivate();
        scene.events.emit('scene:activated', scene, prev);
        this.engine.events.emit('scene:activated', scene, prev);
        return scene;
    }

    async _resolveScene(sceneOrName) {
        if (sceneOrName instanceof Scene) {
            return sceneOrName;
        }
        if (typeof sceneOrName === 'function') {
            const result = await sceneOrName(this.engine);
            if (!(result instanceof Scene)) {
                throw new TypeError('SceneManager: Scene factory must return a Scene instance.');
            }
            return result;
        }
        if (typeof sceneOrName === 'string') {
            const loaded = this.getScene(sceneOrName);
            if (loaded) return loaded;

            const registered = this._registry.get(sceneOrName);
            if (!registered) {
                throw new Error(`SceneManager.loadScene: Scene "${sceneOrName}" is not registered.`);
            }
            if (typeof registered === 'function') {
                const result = await registered(this.engine);
                if (!(result instanceof Scene)) {
                    throw new TypeError(`SceneManager: Factory for "${sceneOrName}" must return a Scene instance.`);
                }
                return result;
            }
            return registered;
        }
        throw new TypeError('SceneManager.loadScene: Expected a Scene instance, registered scene name, or factory function.');
    }

    fixedUpdate(fixedDeltaTime) {
        for (const scene of [...this.loadedScenes]) {
            if (scene.active) {
                scene.fixedUpdate(fixedDeltaTime);
            }
        }
    }

    update(deltaTime) {
        for (const scene of [...this.loadedScenes]) {
            if (scene.active) {
                scene.update(deltaTime);
            }
        }
    }

    lateUpdate(deltaTime) {
        for (const scene of [...this.loadedScenes]) {
            if (scene.active) {
                scene.lateUpdate(deltaTime);
            }
        }
    }

    dispose() {
        for (const scene of [...this.loadedScenes]) {
            scene.dispose();
        }
        this.loadedScenes.length = 0;
        this.activeScene = null;
        this._registry.clear();
    }
}

export default SceneManager;

