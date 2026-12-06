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

    render() {
        this.renderer.render(this.scene, this.camera);
    }

    dispose() {
        if (this.autoResize) {
            window.removeEventListener('resize', this._boundOnResize, false);
        }
        this.renderer.dispose();
    }
}

export default Renderer;
