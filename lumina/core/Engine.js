// lumina/core/Engine.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import { Renderer } from './Renderer.js';
import { PhysicsEngine } from '../physics/PhysicsEngine.js';
import { InputManager } from './InputManager.js';

export class Engine {
    constructor(canvasOrId, options = {}) {
        this.renderer = new Renderer(canvasOrId, options.renderer);
        this.physicsEngine = new PhysicsEngine(options.physics);
        this.inputManager = new InputManager(this.renderer.domElement, options.input);

        this.gameObjects = [];
        this.lastTime = performance.now();
        this.maxDeltaTime = options.maxDeltaTime ?? 0.1;
        this.isRunning = false;
        this._rafId = null;
        this._boundGameLoop = this.gameLoop.bind(this);
    }

    addGameObject(gameObject) {
        if (this.gameObjects.includes(gameObject)) {
            return gameObject;
        }

        gameObject.engine = this;
        this.gameObjects.push(gameObject);

        if (gameObject.transform) {
            this.renderer.scene.add(gameObject.transform);
        }

        gameObject.start();
        return gameObject;
    }

    removeGameObject(gameObject) {
        const index = this.gameObjects.indexOf(gameObject);
        if (index === -1) return false;

        this.gameObjects.splice(index, 1);

        if (gameObject.transform) {
            this.renderer.scene.remove(gameObject.transform);
        }

        gameObject.destroy();
        return true;
    }

    findByName(name) {
        return this.gameObjects.find(obj => obj.name === name) ?? null;
    }

    findByTag(tag) {
        return this.gameObjects.filter(obj => obj.tag === tag);
    }

    setRenderMode(wireframeEnabled) {
        this.renderer.scene.traverse((child) => {
            if (!child.isMesh || !child.material) return;
            if (Array.isArray(child.material)) {
                child.material.forEach(mat => { mat.wireframe = wireframeEnabled; });
            } else {
                child.material.wireframe = wireframeEnabled;
            }
        });
    }

    start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.lastTime = performance.now();
        this._rafId = requestAnimationFrame(this._boundGameLoop);
    }

    stop() {
        this.isRunning = false;
        if (this._rafId !== null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
    }

    gameLoop(currentTime = performance.now()) {
        if (!this.isRunning) return;

        this._rafId = requestAnimationFrame(this._boundGameLoop);

        let deltaTime = (currentTime - this.lastTime) / 1000;
        this.lastTime = currentTime;

        if (deltaTime < 0) deltaTime = 0;
        if (deltaTime > this.maxDeltaTime) deltaTime = this.maxDeltaTime;

        this.physicsEngine.update(deltaTime);

        for (const obj of [...this.gameObjects]) {
            obj.update(deltaTime);
        }

        this.renderer.render();
        this.inputManager.lateUpdate();
    }

    dispose() {
        this.stop();
        for (const obj of [...this.gameObjects]) {
            this.removeGameObject(obj);
        }
        this.inputManager.dispose();
        this.renderer.dispose();
    }
}

export default Engine;
