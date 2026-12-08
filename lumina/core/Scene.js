// lumina/core/Scene.js
// Isolated scene with its own GameObject hierarchy, lighting, skybox, fog, and events
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { EventBus } from './EventBus.js';

let nextSceneId = 1;

export class Scene {
    /**
     * @param {string} [name='Scene']
     * @param {Object} [options]
     * @param {THREE.Scene} [options.threeScene] - Optional pre-existing THREE.Scene
     * @param {number|string|THREE.Color|THREE.Texture|null} [options.background]
     * @param {THREE.Fog|THREE.FogExp2|Object|null} [options.fog]
     * @param {THREE.Texture|null} [options.environment]
     * @param {boolean} [options.clearDepthOnAdditive=false] - Clear depth buffer before rendering when loaded additively
     */
    constructor(name = 'Scene', options = {}) {
        this.id = nextSceneId++;
        this.name = name;
        this.threeScene = options.threeScene ?? new THREE.Scene();
        this.threeScene.name = name;

        /** @type {import('./GameObject.js').GameObject[]} */
        this.gameObjects = [];
        /** @type {THREE.Light[]} */
        this.lights = [];
        /** @type {import('../graphics/CameraComponent.js').CameraComponent[]} */
        this.cameras = [];
        /** @type {import('../graphics/CameraComponent.js').CameraComponent|null} */
        this.activeCamera = null;

        this.active = true;
        this.loaded = false;
        this.engine = null;
        this.clearDepthOnAdditive = options.clearDepthOnAdditive ?? false;
        this.events = new EventBus();
        this.userData = {};

        if (options.background !== undefined) {
            this.setBackground(options.background);
        }
        if (options.fog !== undefined) {
            this.setFog(options.fog);
        }
        if (options.environment !== undefined) {
            this.setEnvironment(options.environment);
        }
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

    // --- Environment, Skybox, Fog, Lighting ---

    /**
     * Set scene background color, texture, cubemap, or null.
     * @param {number|string|THREE.Color|THREE.Texture|null} background
     */
    setBackground(background) {
        if (background === null || background === undefined) {
            this.threeScene.background = null;
            return this;
        }
        if (typeof background === 'number' || typeof background === 'string') {
            this.threeScene.background = new THREE.Color(background);
        } else {
            this.threeScene.background = background;
        }
        return this;
    }

    /**
     * Configure a skybox from a CubeTexture, equirectangular Texture, or 6 cubemap URLs.
     * @param {THREE.CubeTexture|THREE.Texture|string[]|null} skybox
     * @param {Object} [options]
     * @param {boolean} [options.setEnvironment=false] - Also assign as scene.environment
     * @param {boolean} [options.equirectangular=true] - Apply EquirectangularReflectionMapping for 2D textures
     */
    setSkybox(skybox, options = {}) {
        if (skybox === null || skybox === undefined) {
            this.threeScene.background = null;
            if (options.setEnvironment) {
                this.threeScene.environment = null;
            }
            return this;
        }

        let texture = skybox;
        if (Array.isArray(skybox)) {
            if (skybox.length !== 6) {
                throw new Error('Scene.setSkybox: CubeTexture URL array must contain exactly 6 image URLs.');
            }
            texture = new THREE.CubeTextureLoader().load(skybox);
        } else if (texture.isTexture && !texture.isCubeTexture && (options.equirectangular ?? true)) {
            texture.mapping = THREE.EquirectangularReflectionMapping;
        }

        this.threeScene.background = texture;
        if (options.setEnvironment) {
            this.threeScene.environment = texture;
        }
        return this;
    }

    /**
     * Set scene IBL / reflection environment map.
     * @param {THREE.Texture|null} texture
     */
    setEnvironment(texture) {
        this.threeScene.environment = texture ?? null;
        return this;
    }

    /**
     * Configure linear or exponential-squared fog, or pass null to clear.
     * @param {THREE.Fog|THREE.FogExp2|{type?: 'linear'|'exp2', color?: number|string|THREE.Color, near?: number, far?: number, density?: number}|null} fogOrOptions
     */
    setFog(fogOrOptions) {
        if (!fogOrOptions) {
            this.threeScene.fog = null;
            return this;
        }
        if (fogOrOptions.isFog || fogOrOptions.isFogExp2) {
            this.threeScene.fog = fogOrOptions;
            return this;
        }

        const color = fogOrOptions.color ?? 0xddeeff;
        if (fogOrOptions.type === 'exp2' || (fogOrOptions.density !== undefined && fogOrOptions.type !== 'linear')) {
            this.threeScene.fog = new THREE.FogExp2(color, fogOrOptions.density ?? 0.015);
        } else {
            this.threeScene.fog = new THREE.Fog(
                color,
                fogOrOptions.near ?? 10,
                fogOrOptions.far ?? 150
            );
        }
        return this;
    }

    clearFog() {
        this.threeScene.fog = null;
        return this;
    }

    /**
     * Add a Three.js light to this scene and track it.
     * @param {THREE.Light} light
     */
    addLight(light) {
        if (!this.lights.includes(light)) {
            this.lights.push(light);
            this.threeScene.add(light);
        }
        return light;
    }

    /**
     * Remove a light from this scene.
     * @param {THREE.Light} light
     */
    removeLight(light) {
        const index = this.lights.indexOf(light);
        if (index !== -1) {
            this.lights.splice(index, 1);
        }
        this.threeScene.remove(light);
        return this;
    }

    /**
     * Add a balanced Ambient + Directional light pair to quickly light a scene.
     * @param {Object} [options]
     */
    addDefaultLighting(options = {}) {
        const ambient = new THREE.AmbientLight(
            options.ambientColor ?? 0xffffff,
            options.ambientIntensity ?? 0.55
        );
        const directional = new THREE.DirectionalLight(
            options.sunColor ?? 0xffffff,
            options.sunIntensity ?? 0.9
        );
        const pos = options.sunPosition ?? { x: 14, y: 26, z: 14 };
        directional.position.set(pos.x, pos.y, pos.z);
        directional.castShadow = options.shadows ?? true;

        const extent = options.shadowExtent ?? 28;
        const mapSize = options.shadowMapSize ?? 2048;
        directional.shadow.mapSize.set(mapSize, mapSize);
        directional.shadow.camera.near = options.shadowNear ?? 0.5;
        directional.shadow.camera.far = options.shadowFar ?? 120;
        directional.shadow.camera.left = -extent;
        directional.shadow.camera.right = extent;
        directional.shadow.camera.top = extent;
        directional.shadow.camera.bottom = -extent;
        directional.shadow.bias = options.shadowBias ?? -0.0005;
        directional.shadow.normalBias = options.shadowNormalBias ?? 0.02;
        directional.shadow.camera.updateProjectionMatrix();

        this.addLight(ambient);
        this.addLight(directional);
        return { ambient, directional };
    }

    // --- GameObject Hierarchy ---

    /**
     * Register a GameObject in this scene (optionally parented under another GameObject).
     * @param {import('./GameObject.js').GameObject} gameObject
     * @param {import('./GameObject.js').GameObject|null} [parent=null]
     */
    addGameObject(gameObject, parent = null) {
        if (this.gameObjects.includes(gameObject)) {
            return gameObject;
        }

        gameObject.scene = this;
        gameObject.engine = this.engine;
        this.gameObjects.push(gameObject);

        if (parent) {
            if (!this.gameObjects.includes(parent)) {
                this.addGameObject(parent);
            }
            gameObject.parent = parent;
            if (!parent.children.includes(gameObject)) {
                parent.children.push(gameObject);
            }
            if (gameObject.transform && parent.transform) {
                parent.transform.add(gameObject.transform);
            }
        } else if (gameObject.transform) {
            this.threeScene.add(gameObject.transform);
        }

        if (this.loaded && this.engine) {
            gameObject.start();
        }

        // Also register any pre-attached child GameObjects
        for (const child of [...gameObject.children]) {
            if (!this.gameObjects.includes(child)) {
                this.addGameObject(child, gameObject);
            }
        }

        this.events.emit('gameObject:added', gameObject, this);
        this.engine?.events?.emit('gameObject:added', gameObject, this);
        return gameObject;
    }

    /**
     * Remove a GameObject (and its child GameObjects) from this scene and destroy them.
     * @param {import('./GameObject.js').GameObject} gameObject
     * @returns {boolean}
     */
    removeGameObject(gameObject) {
        const index = this.gameObjects.indexOf(gameObject);
        if (index === -1) return false;

        // Destroy children first
        for (const child of [...gameObject.children]) {
            this.removeGameObject(child);
        }

        const currentIndex = this.gameObjects.indexOf(gameObject);
        if (currentIndex !== -1) {
            this.gameObjects.splice(currentIndex, 1);
        }

        if (gameObject.parent) {
            const cIdx = gameObject.parent.children.indexOf(gameObject);
            if (cIdx !== -1) gameObject.parent.children.splice(cIdx, 1);
            if (gameObject.transform) {
                gameObject.parent.transform?.remove(gameObject.transform);
            }
            gameObject.parent = null;
        } else if (gameObject.transform) {
            this.threeScene.remove(gameObject.transform);
        }

        const engine = this.engine;
        gameObject.destroy();

        this.events.emit('gameObject:removed', gameObject, this);
        engine?.events?.emit('gameObject:removed', gameObject, this);
        return true;
    }

    findByName(name) {
        return this.gameObjects.find(obj => obj.name === name) ?? null;
    }

    findByTag(tag) {
        return this.gameObjects.filter(obj => obj.tag === tag);
    }

    findById(id) {
        return this.gameObjects.find(obj => obj.id === id) ?? null;
    }

    // --- Camera Management ---

    registerCamera(cameraComponent) {
        if (!this.cameras.includes(cameraComponent)) {
            this.cameras.push(cameraComponent);
            this.events.emit('camera:registered', cameraComponent, this);
        }
        return cameraComponent;
    }

    unregisterCamera(cameraComponent) {
        const idx = this.cameras.indexOf(cameraComponent);
        if (idx === -1) return false;
        this.cameras.splice(idx, 1);

        if (this.activeCamera === cameraComponent) {
            const next = [...this.cameras].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))[0] ?? null;
            this.activeCamera = next;
            if (this.engine?.activeScene === this && this.engine.renderer) {
                if (next) this.engine.renderer.camera = next.threeCamera;
                else this.engine.renderer.resetToDefaultCamera?.();
            }
            this.events.emit('camera:changed', next, cameraComponent);
            this.engine?.events?.emit('camera:changed', next, cameraComponent);
        }
        return true;
    }

    getCameras() {
        return [...this.cameras];
    }

    /**
     * Switch active camera in this scene by CameraComponent, GameObject, or GameObject name.
     * Pass null to revert to Renderer's default camera.
     */
    setActiveCamera(cameraOrName) {
        if (cameraOrName === null) {
            const prev = this.activeCamera;
            this.activeCamera = null;
            if (this.engine?.activeScene === this && this.engine.renderer) {
                this.engine.renderer.resetToDefaultCamera?.();
            }
            this.events.emit('camera:changed', null, prev);
            this.engine?.events?.emit('camera:changed', null, prev);
            return null;
        }

        let target = null;
        if (typeof cameraOrName === 'string') {
            target = this.cameras.find(c => c.gameObject?.name === cameraOrName) ?? null;
        } else if (cameraOrName?.threeCamera) {
            target = cameraOrName;
        } else if (cameraOrName?.components) {
            target = this.cameras.find(c => c.gameObject === cameraOrName) ?? null;
        }

        if (!target) {
            throw new Error(`Scene.setActiveCamera: Camera "${typeof cameraOrName === 'string' ? cameraOrName : cameraOrName?.name}" not found in scene "${this.name}".`);
        }

        if (!this.cameras.includes(target)) {
            this.registerCamera(target);
        }

        const prev = this.activeCamera;
        this.activeCamera = target;

        if (this.engine?.activeScene === this && this.engine.renderer) {
            this.engine.renderer.camera = target.threeCamera;
            if (this.engine.renderer.width && this.engine.renderer.height) {
                target.setAspect(this.engine.renderer.width / Math.max(this.engine.renderer.height, 1));
            }
        }

        this.events.emit('camera:changed', target, prev);
        this.engine?.events?.emit('camera:changed', target, prev);
        return target;
    }

    setWireframe(wireframeEnabled) {
        this.threeScene.traverse((child) => {
            if (!child.isMesh || !child.material) return;
            if (Array.isArray(child.material)) {
                child.material.forEach(mat => { mat.wireframe = wireframeEnabled; });
            } else {
                child.material.wireframe = wireframeEnabled;
            }
        });
    }

    // --- Lifecycle ---

    /**
     * Internal attach invoked by SceneManager when scene is loaded into an engine.
     * @param {import('./Engine.js').Engine} engine
     */
    async _attachToEngine(engine) {
        this.engine = engine;
        this.loaded = true;

        for (const obj of [...this.gameObjects]) {
            obj.engine = engine;
            obj.scene = this;
            obj.start();
        }

        await this.onLoad(engine);
    }

    /** Override in subclasses for async/sync scene initialization. */
    onLoad(_engine) {}

    /** Override in subclasses for cleanup prior to unloading. */
    onUnload() {}

    /** Override in subclasses when this scene becomes the active primary scene. */
    onActivate() {}

    /** Override in subclasses when another scene becomes the active primary scene. */
    onDeactivate() {}

    fixedUpdate(fixedDeltaTime) {
        if (!this.active) return;
        for (const obj of [...this.gameObjects]) {
            obj.fixedUpdate(fixedDeltaTime);
        }
    }

    update(deltaTime) {
        if (!this.active) return;
        for (const obj of [...this.gameObjects]) {
            obj.update(deltaTime);
        }
    }

    lateUpdate(deltaTime) {
        if (!this.active) return;
        for (const obj of [...this.gameObjects]) {
            obj.lateUpdate(deltaTime);
        }
    }

    dispose() {
        for (const obj of [...this.gameObjects]) {
            this.removeGameObject(obj);
        }
        for (const light of [...this.lights]) {
            this.threeScene.remove(light);
            light.dispose?.();
        }
        this.lights.length = 0;
        this.cameras.length = 0;
        this.activeCamera = null;
        this.threeScene.fog = null;
        this.threeScene.background = null;
        this.threeScene.environment = null;
        this.events.clear();
        this.loaded = false;
        this.active = false;
        this.engine = null;
    }
}

export default Scene;
