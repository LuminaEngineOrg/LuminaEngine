// lumina/core/Renderer.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

export class Renderer {
    constructor(canvasOrId, options = {}) {
        const canvas = typeof canvasOrId === 'string'
            ? document.getElementById(canvasOrId)
            : canvasOrId;

        if (!canvas) {
            throw new Error(`Renderer: Canvas element "${canvasOrId}" not found in DOM.`);
        }

        const width = options.width ?? window.innerWidth;
        const height = options.height ?? window.innerHeight;

        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: options.antialias ?? true,
            alpha: options.alpha ?? false,
            powerPreference: options.powerPreference ?? 'high-performance'
        });

        this.renderer.setSize(width, height, false);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.maxPixelRatio ?? 2));
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.shadowMap.enabled = options.shadows ?? true;
        this.renderer.shadowMap.type = options.shadowMapType ?? THREE.PCFSoftShadowMap;
        this.domElement = this.renderer.domElement;

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(
            options.fov ?? 75,
            width / Math.max(height, 1),
            options.near ?? 0.1,
            options.far ?? 1000
        );

        this.autoResize = options.autoResize ?? true;
        this._boundOnResize = this.onWindowResize.bind(this);
        if (this.autoResize) {
            window.addEventListener('resize', this._boundOnResize, false);
        }
    }

    setSize(width, height) {
        const safeHeight = Math.max(height, 1);
        this.camera.aspect = width / safeHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, safeHeight, false);
    }

    onWindowResize() {
        this.setSize(window.innerWidth, window.innerHeight);
    }

    render(sceneOverride = null, cameraOverride = null) {
        const targetScene = sceneOverride ?? this.scene;
        const targetCamera = cameraOverride ?? this.camera;
        if (!targetScene || !targetCamera) return;
        this.renderer.render(targetScene, targetCamera);
    }

    /**
     * Render one or more Lumina Scene instances (supporting additive scene composition).
     * @param {import('./Scene.js').Scene[]} scenes
     * @param {import('./Scene.js').Scene|null} [primaryScene=null]
     * @param {THREE.Camera|null} [cameraOverride=null]
     */
    renderScenes(scenes, primaryScene = null, cameraOverride = null) {
        const targetCamera = cameraOverride ?? this.camera;
        if (!targetCamera || !scenes || scenes.length === 0) return;

        if (scenes.length === 1) {
            this.renderer.render(scenes[0].threeScene, targetCamera);
            return;
        }

        const ordered = primaryScene && scenes.includes(primaryScene)
            ? [primaryScene, ...scenes.filter(s => s !== primaryScene)]
            : scenes;

        const prevAutoClear = this.renderer.autoClear;
        this.renderer.autoClear = false;
        this.renderer.clear();

        for (let i = 0; i < ordered.length; i++) {
            const scene = ordered[i];
            if (i > 0 && scene.clearDepthOnAdditive) {
                this.renderer.clearDepth();
            }
            this.renderer.render(scene.threeScene, targetCamera);
        }

        this.renderer.autoClear = prevAutoClear;
    }

    dispose() {
        if (this.autoResize) {
            window.removeEventListener('resize', this._boundOnResize, false);
        }
        this.renderer.dispose();
    }
}

export default Renderer;
