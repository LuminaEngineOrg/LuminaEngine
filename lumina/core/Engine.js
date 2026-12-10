// lumina/core/Engine.js
// Main game loop & subsystem coordinator
// author: Nazaryan A.K.
// github: @Sl1dee36

import { Renderer } from './Renderer.js';
import { PhysicsEngine } from '../physics/PhysicsEngine.js';
import { InputManager } from './InputManager.js';
import { EventBus } from './EventBus.js';
import { TimeManager } from './TimeManager.js';
import { Scene } from './Scene.js';
import { SceneManager } from './SceneManager.js';
import { AssetManager } from '../assets/AssetManager.js';
import { ShaderSystem } from '../graphics/ShaderSystem.js';
import { PostProcessingPipeline } from '../graphics/PostProcessing.js';
import { EnvironmentSystem } from '../graphics/EnvironmentSystem.js';
import { AudioEngine } from '../audio/AudioEngine.js';
import { PrefabSystem } from '../serialization/PrefabSystem.js';
import { DebugSystem } from '../debug/DebugTools.js';
import { LiveLinkClient } from '../devtools/LiveLinkClient.js';
import { UICanvas } from '../ui/UICanvas.js';

export class Engine {
    /**
     * @param {string|HTMLCanvasElement|null} canvasOrId
     * @param {Object} [options]
     * @param {boolean} [options.headless=false] - Run without creating a WebGLRenderer (useful for tests/servers)
     * @param {Object} [options.renderer]
     * @param {Object} [options.physics]
     * @param {Object} [options.input]
     * @param {Object} [options.time]
     * @param {Object} [options.assets]
     * @param {number} [options.maxDeltaTime=0.1]
     * @param {string} [options.defaultSceneName='DefaultScene']
     */
    constructor(canvasOrId, options = {}) {
        this.events = new EventBus();
        this.time = new TimeManager({
            maxDeltaTime: options.maxDeltaTime,
            ...(options.time ?? {}),
            events: this.events
        });

        this.headless = Boolean(options.headless);
        if (this.headless) {
            this.renderer = null;
            this.inputManager = new InputManager(null, {
                enablePointerLock: false,
                ...(options.input ?? {})
            });
        } else {
            this.renderer = new Renderer(canvasOrId, options.renderer);
            this.inputManager = new InputManager(this.renderer.domElement, options.input);
        }

        this.physicsEngine = new PhysicsEngine(options.physics);
        this.assets = new AssetManager(options.assets);
        this.shaders = new ShaderSystem(this);
        this.postProcessing = new PostProcessingPipeline(this.renderer, options.postProcessing);
        this.environment = new EnvironmentSystem(this);
        this.audio = new AudioEngine({ ...(options.audio ?? {}), events: this.events });
        this.prefabs = new PrefabSystem(this);
        this.debug = new DebugSystem(this, options.debug);
        this.liveLink = new LiveLinkClient(this, options.liveLink);
        this.ui = new UICanvas(this, {
            width: this.renderer?.width ?? 800,
            height: this.renderer?.height ?? 450,
            enableWebGLComposite: !this.headless,
            ...(options.ui ?? {})
        });
        this.inputManager.attachUICanvas(this.ui);
        this.sceneManager = new SceneManager(this);

        if (this.renderer) {
            this.renderer.postProcessing = this.postProcessing;
            this.renderer.uiOverlay = this.ui;
            this.renderer.onResize((w, h) => {
                this.postProcessing.setSize(w, h);
                this.ui.setSize(w, h);
                const aspect = w / Math.max(h, 1);
                for (const scene of this.sceneManager.loadedScenes) {
                    for (const cam of scene.cameras) {
                        cam.setAspect(aspect);
                    }
                }
            });
        }

        // Initialize default active scene immediately so addGameObject() works synchronously
        const defaultScene = new Scene(options.defaultSceneName ?? 'DefaultScene', {
            threeScene: this.renderer?.scene
        });
        defaultScene.engine = this;
        defaultScene.loaded = true;
        defaultScene.active = true;
        this.sceneManager.loadedScenes.push(defaultScene);
        this.sceneManager.activeScene = defaultScene;

        this.lastTime = performance.now();
        this.isRunning = false;
        this._rafId = null;
        this._boundGameLoop = this.gameLoop.bind(this);
    }

    // --- EventBus shortcuts ---

    on(event, listener, context = null) {
        return this.events.on(event, listener, context);
    }

    once(event, listener, context = null) {
        return this.events.once(event, listener, context);
    }

    off(event, listener, context) {
        return this.events.off(event, listener, context);
    }

    emit(event, ...args) {
        return this.events.emit(event, ...args);
    }

    // --- Compatibility & Scene accessors ---

    get activeScene() {
        return this.sceneManager.activeScene;
    }

    get activeCamera() {
        return this.activeScene?.activeCamera ?? null;
    }

    getActiveThreeCamera() {
        return this.activeScene?.activeCamera?.threeCamera ?? this.renderer?.camera ?? null;
    }

    setActiveCamera(cameraOrName) {
        if (!this.activeScene) {
            throw new Error('Engine.setActiveCamera: No active scene loaded.');
        }
        return this.activeScene.setActiveCamera(cameraOrName);
    }

    get scenes() {
        return this.sceneManager.loadedScenes;
    }

    get gameObjects() {
        return this.activeScene ? this.activeScene.gameObjects : [];
    }

    get maxDeltaTime() {
        return this.time.maxDeltaTime;
    }

    set maxDeltaTime(value) {
        this.time.maxDeltaTime = Math.max(value, 0);
    }

    loadScene(sceneOrName, options = {}) {
        return this.sceneManager.loadScene(sceneOrName, options);
    }

    unloadScene(sceneOrName, options = {}) {
        return this.sceneManager.unloadScene(sceneOrName, options);
    }

    addGameObject(gameObject, parent = null) {
        if (!this.activeScene) {
            throw new Error('Engine.addGameObject: No active scene loaded.');
        }
        return this.activeScene.addGameObject(gameObject, parent);
    }

    removeGameObject(gameObject) {
        const targetScene = gameObject?.scene ?? this.activeScene;
        if (!targetScene) return false;
        return targetScene.removeGameObject(gameObject);
    }

    findByName(name) {
        if (this.activeScene) {
            const inActive = this.activeScene.findByName(name);
            if (inActive) return inActive;
        }
        for (const scene of this.sceneManager.loadedScenes) {
            if (scene === this.activeScene) continue;
            const found = scene.findByName(name);
            if (found) return found;
        }
        return null;
    }

    findByTag(tag) {
        const results = [];
        for (const scene of this.sceneManager.loadedScenes) {
            results.push(...scene.findByTag(tag));
        }
        return results;
    }

    setRenderMode(wireframeEnabled) {
        for (const scene of this.sceneManager.loadedScenes) {
            scene.setWireframe(wireframeEnabled);
        }
    }

    // --- Main Loop ---

    start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.lastTime = performance.now();
        this.events.emit('engine:start', this);
        if (typeof requestAnimationFrame === 'function') {
            this._rafId = requestAnimationFrame(this._boundGameLoop);
        }
    }

    stop() {
        if (!this.isRunning && this._rafId === null) return;
        this.isRunning = false;
        if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        this.events.emit('engine:stop', this);
    }

    /**
     * Execute one deterministic engine tick given raw frame delta in seconds.
     * Runs fixed-timestep physics + fixedUpdate, then variable update, lateUpdate, render, and input reset.
     * @param {number} rawDeltaSeconds
     */
    step(rawDeltaSeconds) {
        const tick = this.time.advance(rawDeltaSeconds);

        for (let i = 0; i < tick.fixedSteps; i++) {
            this.physicsEngine.update(tick.fixedDeltaTime);
            this.sceneManager.fixedUpdate(tick.fixedDeltaTime);
            this.events.emit('engine:fixedUpdate', tick.fixedDeltaTime);
        }

        this.sceneManager.update(tick.deltaTime);
        this.events.emit('engine:update', tick.deltaTime, tick.unscaledDeltaTime);
        this.sceneManager.lateUpdate(tick.deltaTime);

        const activeCam = this.getActiveThreeCamera();
        this.audio.attachToCamera(activeCam);
        const viewW = this.renderer?.width ?? 1;
        const viewH = this.renderer?.height ?? 1;
        this.shaders.update(this.time.elapsedTime, tick.deltaTime, viewW, viewH, activeCam);
        this.debug.update(tick.unscaledDeltaTime);

        if (this.renderer) {
            const activeScenes = this.sceneManager.getActiveScenes();
            if (activeScenes.length > 0) {
                this.renderer.renderScenes(activeScenes, this.activeScene, activeCam);
            } else {
                this.renderer.render(null, activeCam);
            }
        }

        this.inputManager.lateUpdate();
        return tick;
    }

    gameLoop(currentTime = performance.now()) {
        if (!this.isRunning) return;

        if (typeof requestAnimationFrame === 'function') {
            this._rafId = requestAnimationFrame(this._boundGameLoop);
        }

        const rawDelta = (currentTime - this.lastTime) / 1000;
        this.lastTime = currentTime;

        this.step(rawDelta);
    }

    dispose() {
        this.stop();
        this.events.emit('engine:dispose', this);
        this.sceneManager.dispose();
        this.shaders.dispose();
        this.postProcessing.dispose();
        this.environment.dispose();
        this.audio.dispose();
        this.liveLink.dispose();
        this.debug.dispose();
        this.ui.dispose();
        this.assets.dispose();
        this.inputManager.dispose();
        this.renderer?.dispose();
        this.events.clear();
    }
}

export default Engine;
