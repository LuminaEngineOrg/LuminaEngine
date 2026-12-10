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
        this.width = width;
        this.height = height;

        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: options.antialias ?? true,
            alpha: options.alpha ?? false,
            powerPreference: options.powerPreference ?? 'high-performance'
        });

        this.renderer.setSize(width, height, false);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.maxPixelRatio ?? 2));
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = options.toneMapping ?? THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = options.exposure ?? 1.0;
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
        this._defaultCamera = this.camera;
        this.postProcessing = null;
        this.uiOverlay = null;
        this._resizeListeners = new Set();

        this.autoResize = options.autoResize ?? true;
        this._boundOnResize = this.onWindowResize.bind(this);
        if (this.autoResize) {
            window.addEventListener('resize', this._boundOnResize, false);
        }
    }

    resetToDefaultCamera() {
        this.camera = this._defaultCamera;
        return this.camera;
    }

    onResize(listener) {
        this._resizeListeners.add(listener);
        return () => this._resizeListeners.delete(listener);
    }

    setSize(width, height) {
        const safeWidth = Math.max(width, 1);
        const safeHeight = Math.max(height, 1);
        this.width = safeWidth;
        this.height = safeHeight;

        const aspect = safeWidth / safeHeight;
        if (this.camera?.isPerspectiveCamera) {
            this.camera.aspect = aspect;
            this.camera.updateProjectionMatrix();
        }
        if (this._defaultCamera && this._defaultCamera !== this.camera && this._defaultCamera.isPerspectiveCamera) {
            this._defaultCamera.aspect = aspect;
            this._defaultCamera.updateProjectionMatrix();
        }
        this.renderer.setSize(safeWidth, safeHeight, false);

        for (const listener of this._resizeListeners) {
            listener(safeWidth, safeHeight);
        }
    }

    onWindowResize() {
        this.setSize(window.innerWidth, window.innerHeight);
    }

    render(sceneOverride = null, cameraOverride = null) {
        const targetScene = sceneOverride ?? this.scene;
        const targetCamera = cameraOverride ?? this.camera;
        if (!targetScene || !targetCamera) return;
        if (this.postProcessing?.enabled) {
            this.postProcessing.render(targetScene, targetCamera);
        } else {
            this.renderer.render(targetScene, targetCamera);
        }
        if (this.uiOverlay?.enabled) {
            this.uiOverlay.renderWebGL(this.renderer);
        }
    }

    /**
     * Render one or more Lumina Scene instances (supporting additive scene composition & post-processing).
     * @param {import('./Scene.js').Scene[]} scenes
     * @param {import('./Scene.js').Scene|null} [primaryScene=null]
     * @param {THREE.Camera|null} [cameraOverride=null]
     */
    renderScenes(scenes, primaryScene = null, cameraOverride = null) {
        const targetCamera = cameraOverride ?? this.camera;
        if (!targetCamera || !scenes || scenes.length === 0) return;

        const ordered = primaryScene && scenes.includes(primaryScene)
            ? [primaryScene, ...scenes.filter(s => s !== primaryScene)]
            : scenes;

        if (this.postProcessing?.enabled) {
            this.postProcessing.render(ordered[0].threeScene, targetCamera, ordered.slice(1));
        } else if (ordered.length === 1) {
            this.renderer.render(ordered[0].threeScene, targetCamera);
        } else {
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

        if (this.uiOverlay?.enabled) {
            this.uiOverlay.renderWebGL(this.renderer);
        }
    }

    dispose() {
        if (this.autoResize) {
            window.removeEventListener('resize', this._boundOnResize, false);
        }
        this._resizeListeners.clear();
        this.renderer.dispose();
    }
}

export default Renderer;
