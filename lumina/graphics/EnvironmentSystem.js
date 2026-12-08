// lumina/graphics/EnvironmentSystem.js
// HDRI / PMREM environment maps, procedural atmospheric sky, and LuBench-compatible lighting presets
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

export const ENVIRONMENT_PRESETS = {
    studio_softbox: {
        id: 'studio_softbox',
        label: 'Studio Softbox',
        bgColor: '#1b202b',
        fog: { type: 'linear', color: '#1b202b', near: 35, far: 120 },
        toneMapping: 'aces',
        exposure: 1.0,
        envIntensity: 1.0,
        lights: {
            hemi: { skyColor: '#e2e8f0', groundColor: '#262d3d', intensity: 0.5 },
            key: { color: '#fff7ed', intensity: 1.35, position: [14, 22, 12], shadows: true },
            fill: { color: '#bfdbfe', intensity: 0.45, position: [-14, 10, 6] }
        }
    },
    daylight_sky: {
        id: 'daylight_sky',
        label: 'Outdoor Daylight',
        bgColor: '#7eb6e6',
        fog: { type: 'linear', color: '#a8d1f0', near: 35, far: 140 },
        toneMapping: 'aces',
        exposure: 1.05,
        envIntensity: 1.15,
        sky: { topColor: '#1d6fd6', horizonColor: '#bae6fd', bottomColor: '#6f6759', sunColor: '#fff6dc', elevation: 48, azimuth: 35 },
        lights: {
            hemi: { skyColor: '#93c5fd', groundColor: '#5c5848', intensity: 0.65 },
            key: { color: '#fff8e7', intensity: 1.55, position: [18, 28, 14], shadows: true }
        }
    },
    sunset_golden: {
        id: 'sunset_golden',
        label: 'Golden Sunset',
        bgColor: '#2d1c2e',
        fog: { type: 'linear', color: '#4c2a3a', near: 28, far: 115 },
        toneMapping: 'aces',
        exposure: 1.05,
        envIntensity: 1.1,
        sky: { topColor: '#261d4a', horizonColor: '#f97316', bottomColor: '#241522', sunColor: '#ffad4d', elevation: 11, azimuth: 62 },
        lights: {
            hemi: { skyColor: '#c084fc', groundColor: '#3b1d2a', intensity: 0.48 },
            key: { color: '#ff9a44', intensity: 1.65, position: [24, 9, 12], shadows: true },
            fill: { color: '#7c3aed', intensity: 0.35, position: [-14, 10, -10] }
        }
    },
    neon_garage: {
        id: 'neon_garage',
        label: 'Cyber Neon Garage',
        bgColor: '#0e111b',
        fog: { type: 'exp2', color: '#0b0f1a', density: 0.015 },
        toneMapping: 'aces',
        exposure: 1.1,
        envIntensity: 1.25,
        lights: {
            hemi: { skyColor: '#22d3ee', groundColor: '#1e1028', intensity: 0.38 },
            key: { color: '#38f2ff', intensity: 1.2, position: [10, 18, 10], shadows: true },
            fill: { color: '#ff28b8', intensity: 0.95, position: [-15, 8, 4] }
        }
    },
    warehouse: {
        id: 'warehouse',
        label: 'Industrial Loft',
        bgColor: '#232730',
        fog: { type: 'linear', color: '#232730', near: 32, far: 110 },
        toneMapping: 'neutral',
        exposure: 1.0,
        envIntensity: 1.0,
        lights: {
            hemi: { skyColor: '#fde68a', groundColor: '#1f2937', intensity: 0.45 },
            key: { color: '#fff1d6', intensity: 1.4, position: [8, 24, 6], shadows: true },
            fill: { color: '#93c5fd', intensity: 0.5, position: [-12, 10, 12] }
        }
    },
    night_moon: {
        id: 'night_moon',
        label: 'Moonlit Night',
        bgColor: '#0b101d',
        fog: { type: 'exp2', color: '#090e1a', density: 0.014 },
        toneMapping: 'aces',
        exposure: 0.95,
        envIntensity: 0.85,
        sky: { topColor: '#060c1a', horizonColor: '#182b4d', bottomColor: '#06080f', sunColor: '#dbeafe', elevation: 38, azimuth: -130, sunIntensity: 0.65 },
        lights: {
            hemi: { skyColor: '#3b609e', groundColor: '#090d16', intensity: 0.35 },
            key: { color: '#b8d9ff', intensity: 0.95, position: [-14, 22, -16], shadows: true }
        }
    },
    none: {
        id: 'none',
        label: 'None (Lights Only)',
        bgColor: '#151821',
        fog: null,
        toneMapping: 'aces',
        exposure: 1.0,
        envIntensity: 0.0,
        lights: {
            hemi: { skyColor: '#ffffff', groundColor: '#222222', intensity: 0.45 },
            key: { color: '#ffffff', intensity: 1.0, position: [12, 20, 12], shadows: true }
        }
    }
};

function buildProceduralEnvScene(presetId) {
    const envScene = new THREE.Scene();

    const addPanel = (w, h, pos, lookAt, colorHex, intensity) => {
        const col = new THREE.Color(colorHex).multiplyScalar(intensity);
        const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
        envScene.add(mesh);
    };

    const addSkyDome = (topHex, horizonHex, bottomHex, brightness = 1.0) => {
        const skyGeo = new THREE.SphereGeometry(40, 32, 24);
        const skyMat = new THREE.ShaderMaterial({
            side: THREE.BackSide,
            uniforms: {
                uTop: { value: new THREE.Color(topHex).multiplyScalar(brightness) },
                uHorizon: { value: new THREE.Color(horizonHex).multiplyScalar(brightness) },
                uBottom: { value: new THREE.Color(bottomHex).multiplyScalar(brightness) }
            },
            vertexShader: `varying vec3 vWorldDir;
void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
            fragmentShader: `uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
varying vec3 vWorldDir;
void main() {
    float y = vWorldDir.y;
    vec3 col = y >= 0.0
        ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.65))
        : mix(uHorizon, uBottom, pow(clamp(-y, 0.0, 1.0), 0.7));
    gl_FragColor = vec4(col, 1.0);
}`
        });
        envScene.add(new THREE.Mesh(skyGeo, skyMat));
    };

    const addSunDisc = (dir, radius, colorHex, intensity) => {
        const v = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize().multiplyScalar(28);
        const col = new THREE.Color(colorHex).multiplyScalar(intensity);
        const mesh = new THREE.Mesh(
            new THREE.SphereGeometry(radius, 16, 12),
            new THREE.MeshBasicMaterial({ color: col })
        );
        mesh.position.copy(v);
        envScene.add(mesh);
    };

    if (presetId === 'studio_softbox') {
        addSkyDome(0x2d3544, 0x1b212c, 0x11141b, 1.0);
        addPanel(14, 14, [0, 14, 0], [0, 0, 0], 0xffffff, 3.6);
        addPanel(10, 8, [13, 6, 10], [0, 0, 0], 0xfff5e8, 4.4);
        addPanel(12, 8, [-14, 4, 4], [0, 0, 0], 0xd4e8ff, 2.5);
        addPanel(16, 3.5, [-2, 8, -14], [0, 0, 0], 0x8cc8ff, 3.2);
        addPanel(20, 20, [0, -10, 0], [0, 0, 0], 0x2f3747, 0.9);
    } else if (presetId === 'daylight_sky') {
        addSkyDome(0x2878d8, 0xbfe2ff, 0x6f6759, 1.35);
        addSunDisc([0.55, 0.72, 0.42], 3.2, 0xfff6dc, 12.0);
        addPanel(18, 7, [-12, 13, -6], [0, 0, 0], 0xeef7ff, 2.2);
        addPanel(14, 6, [8, 12, -14], [0, 0, 0], 0xf5faff, 1.9);
    } else if (presetId === 'sunset_golden') {
        addSkyDome(0x261d4a, 0xf27b35, 0x261a24, 1.15);
        addSunDisc([0.88, 0.16, 0.44], 3.6, 0xff9a3c, 11.5);
        addPanel(18, 6, [15, 2.5, 8], [0, 0, 0], 0xff7636, 3.2);
        addPanel(16, 8, [-14, 7, -10], [0, 0, 0], 0x8a64d6, 1.8);
    } else if (presetId === 'neon_garage') {
        addSkyDome(0x0b0e18, 0x101423, 0x070910, 0.9);
        addPanel(18, 1.3, [0, 12, 4], [0, 0, 0], 0x00f0ff, 6.5);
        addPanel(18, 1.3, [0, 12, -4], [0, 0, 0], 0x00d4ff, 5.5);
        addPanel(16, 2.0, [-14, 4, 2], [0, 0, 0], 0xff28b8, 6.0);
        addPanel(14, 1.6, [14, 3.5, -5], [0, 0, 0], 0xffb347, 4.2);
        addPanel(8, 5, [6, 9, 12], [0, 0, 0], 0xcbe8ff, 2.2);
    } else if (presetId === 'warehouse') {
        addSkyDome(0x232832, 0x2c3038, 0x181b20, 1.0);
        addPanel(7, 14, [-7, 14, 0], [-7, 0, 0], 0xfff1d6, 4.8);
        addPanel(7, 14, [7, 14, 0], [7, 0, 0], 0xfff1d6, 4.8);
        addPanel(10, 5, [0, 6, 16], [0, 0, 0], 0x9ec5ff, 3.0);
        addPanel(12, 4, [15, 5, -8], [0, 0, 0], 0xffcf96, 2.4);
    } else if (presetId === 'night_moon') {
        addSkyDome(0x091021, 0x162542, 0x070a12, 1.0);
        addSunDisc([-0.45, 0.65, -0.6], 2.2, 0xb8d9ff, 7.5);
        addPanel(14, 6, [12, 5, 10], [0, 0, 0], 0x3b609e, 1.8);
        addPanel(10, 4, [-12, 2, 10], [0, 0, 0], 0x2a4575, 1.4);
    }

    return envScene;
}

function disposeEnvScene(envScene) {
    envScene.traverse((obj) => {
        if (obj.isMesh) {
            obj.geometry?.dispose?.();
            if (Array.isArray(obj.material)) obj.material.forEach(m => m?.dispose?.());
            else obj.material?.dispose?.();
        }
    });
}

/**
 * Create a procedural atmospheric sky dome mesh with sun disc & horizon glow.
 */
export function createProceduralSky(options = {}) {
    const radius = options.radius ?? 300;
    const sunDir = new THREE.Vector3(0.5, 0.6, 0.4).normalize();

    const material = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
            uTopColor: { value: new THREE.Color(options.topColor ?? '#1d6fd6') },
            uHorizonColor: { value: new THREE.Color(options.horizonColor ?? '#bae6fd') },
            uBottomColor: { value: new THREE.Color(options.bottomColor ?? '#4b5563') },
            uSunColor: { value: new THREE.Color(options.sunColor ?? '#fff6dc') },
            uSunDirection: { value: sunDir },
            uSunSize: { value: options.sunSize ?? 0.015 },
            uSunIntensity: { value: options.sunIntensity ?? 1.5 }
        },
        vertexShader: `varying vec3 vWorldDir;
void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
        fragmentShader: `uniform vec3 uTopColor;
uniform vec3 uHorizonColor;
uniform vec3 uBottomColor;
uniform vec3 uSunColor;
uniform vec3 uSunDirection;
uniform float uSunSize;
uniform float uSunIntensity;
varying vec3 vWorldDir;

void main() {
    vec3 dir = normalize(vWorldDir);
    float y = dir.y;
    vec3 sky = y >= 0.0
        ? mix(uHorizonColor, uTopColor, pow(clamp(y, 0.0, 1.0), 0.55))
        : mix(uHorizonColor, uBottomColor, pow(clamp(-y, 0.0, 1.0), 0.7));

    float sunDot = max(dot(dir, normalize(uSunDirection)), 0.0);
    float halo = pow(sunDot, 16.0) * 0.35 * uSunIntensity;
    float disc = smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.25, sunDot) * uSunIntensity * 1.8;

    vec3 col = sky + uSunColor * (halo + disc);
    gl_FragColor = vec4(col, 1.0);
}`
    });

    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), material);
    mesh.name = 'LuminaProceduralSky';
    mesh.frustumCulled = false;
    mesh.userData.isProceduralSky = true;

    mesh.setSunAngles = (elevationDeg, azimuthDeg = 0) => {
        const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
        const theta = THREE.MathUtils.degToRad(azimuthDeg);
        material.uniforms.uSunDirection.value.setFromSphericalCoords(1, phi, theta).normalize();
        return mesh;
    };

    if (options.elevation !== undefined || options.azimuth !== undefined) {
        mesh.setSunAngles(options.elevation ?? 40, options.azimuth ?? 30);
    }

    return mesh;
}

export class EnvironmentSystem {
    /**
     * @param {import('../core/Engine.js').Engine|null} [engine=null]
     */
    constructor(engine = null) {
        this.engine = engine;
        /** @type {THREE.PMREMGenerator|null} */
        this._pmrem = null;
        /** @type {Map<string, THREE.WebGLRenderTarget>} */
        this._pmremCache = new Map();
        /** @type {Map<string, Object>} */
        this._presets = new Map(Object.entries(ENVIRONMENT_PRESETS));
        /** @type {WeakMap<object, { lights: THREE.Light[], sky: THREE.Mesh|null, presetId: string|null }>} */
        this._sceneState = new WeakMap();
    }

    _ensurePMREM() {
        const glRenderer = this.engine?.renderer?.renderer;
        if (!glRenderer) return null;
        if (!this._pmrem) {
            this._pmrem = new THREE.PMREMGenerator(glRenderer);
            this._pmrem.compileEquirectangularShader();
        }
        return this._pmrem;
    }

    registerPreset(id, presetConfig) {
        this._presets.set(id, { id, ...presetConfig });
        return this;
    }

    getPreset(id) {
        return this._presets.get(id) ?? null;
    }

    listPresets() {
        return [...this._presets.keys()];
    }

    /**
     * Bake (or retrieve cached) PMREM cubemap texture for a built-in LuBench environment preset.
     * Returns null in headless mode or for 'none'.
     * @param {string} presetId
     * @returns {THREE.Texture|null}
     */
    getPresetEnvironmentTexture(presetId) {
        if (!presetId || presetId === 'none') return null;
        if (this._pmremCache.has(presetId)) {
            return this._pmremCache.get(presetId).texture;
        }

        const pmrem = this._ensurePMREM();
        if (!pmrem) return null;

        const envScene = buildProceduralEnvScene(presetId);
        const rt = pmrem.fromScene(envScene, 0.025);
        disposeEnvScene(envScene);
        this._pmremCache.set(presetId, rt);
        return rt.texture;
    }

    /**
     * Load an external .hdr (RGBE) or equirectangular image and bake it into a PMREM environment map.
     * @param {string} url
     * @param {Object} [options]
     * @param {boolean} [options.isHdr] - Auto-detected from .hdr extension if omitted
     * @param {import('../core/Scene.js').Scene|null} [options.scene=null]
     * @param {boolean} [options.setBackground=false]
     * @returns {Promise<THREE.Texture|null>}
     */
    async loadHDRI(url, options = {}) {
        const cacheKey = `hdri:${url}`;
        let texture = this._pmremCache.get(cacheKey)?.texture ?? null;

        if (!texture) {
            const isHdr = options.isHdr ?? /\.hdr(\?.*)?$/i.test(url);
            let rawTex;
            if (isHdr) {
                const { RGBELoader } = await import('three/examples/jsm/loaders/RGBELoader.js');
                const loader = new RGBELoader();
                rawTex = await loader.loadAsync(url);
                rawTex.mapping = THREE.EquirectangularReflectionMapping;
            } else {
                const loader = new THREE.TextureLoader();
                rawTex = await loader.loadAsync(url);
                rawTex.mapping = THREE.EquirectangularReflectionMapping;
                rawTex.colorSpace = THREE.SRGBColorSpace;
            }

            const pmrem = this._ensurePMREM();
            if (pmrem) {
                const rt = pmrem.fromEquirectangular(rawTex);
                rawTex.dispose();
                this._pmremCache.set(cacheKey, rt);
                texture = rt.texture;
            } else {
                texture = rawTex;
            }
        }

        const targetScene = options.scene ?? this.engine?.activeScene;
        if (targetScene && texture) {
            targetScene.setEnvironment(texture);
            if (options.setBackground) {
                targetScene.setBackground(texture);
            }
        }

        return texture;
    }

    /**
     * Attach or replace a procedural atmospheric sky dome on a Scene.
     */
    setProceduralSky(scene, options = {}) {
        if (!scene) return null;
        let state = this._sceneState.get(scene);
        if (!state) {
            state = { lights: [], sky: null, presetId: null };
            this._sceneState.set(scene, state);
        }

        if (state.sky) {
            scene.threeScene.remove(state.sky);
            state.sky.geometry?.dispose?.();
            state.sky.material?.dispose?.();
            state.sky = null;
        }

        const sky = createProceduralSky(options);
        scene.threeScene.add(sky);
        state.sky = sky;
        return sky;
    }

    clearPreset(scene) {
        if (!scene) return;
        const state = this._sceneState.get(scene);
        if (!state) return;

        for (const light of state.lights) {
            scene.removeLight(light);
            light.dispose?.();
        }
        state.lights.length = 0;

        if (state.sky) {
            scene.threeScene.remove(state.sky);
            state.sky.geometry?.dispose?.();
            state.sky.material?.dispose?.();
            state.sky = null;
        }
        state.presetId = null;
    }

    /**
     * Apply a LuBench-compatible environment & lighting preset to a Scene.
     *
     * @param {import('../core/Scene.js').Scene} scene
     * @param {string} presetId - 'studio_softbox' | 'daylight_sky' | 'sunset_golden' | 'neon_garage' | 'warehouse' | 'night_moon' | 'none'
     * @param {Object} [options]
     * @param {boolean} [options.applyLights=true]
     * @param {boolean} [options.applyBackground=true]
     * @param {boolean} [options.useProceduralSky=true] - Render procedural sky dome when preset defines one
     * @param {boolean} [options.useEnvironmentAsBackground=false] - Use baked PMREM cubemap directly as scene background
     * @param {boolean} [options.applyFog=true]
     * @param {boolean} [options.applyToneMapping=true]
     * @param {number} [options.shadowExtent=28]
     */
    applyPreset(scene, presetId, options = {}) {
        const targetScene = scene ?? this.engine?.activeScene;
        if (!targetScene) {
            throw new Error('EnvironmentSystem.applyPreset: Target scene is required.');
        }

        const preset = this._presets.get(presetId);
        if (!preset) {
            throw new Error(`EnvironmentSystem.applyPreset: Unknown preset "${presetId}".`);
        }

        this.clearPreset(targetScene);

        let state = this._sceneState.get(targetScene);
        if (!state) {
            state = { lights: [], sky: null, presetId: null };
            this._sceneState.set(targetScene, state);
        }
        state.presetId = presetId;

        // 1. PMREM Environment Map
        const envTex = this.getPresetEnvironmentTexture(presetId);
        targetScene.setEnvironment(envTex);
        if ('environmentIntensity' in targetScene.threeScene && preset.envIntensity !== undefined) {
            targetScene.threeScene.environmentIntensity = preset.envIntensity;
        }

        // 2. Background & Procedural Sky
        if (options.applyBackground !== false) {
            if (options.useEnvironmentAsBackground && envTex) {
                targetScene.setBackground(envTex);
            } else {
                targetScene.setBackground(preset.bgColor ?? '#151821');
            }
            if ((options.useProceduralSky ?? true) && preset.sky && !options.useEnvironmentAsBackground) {
                this.setProceduralSky(targetScene, preset.sky);
            }
        }

        // 3. Fog
        if (options.applyFog !== false) {
            if (preset.fog) targetScene.setFog(preset.fog);
            else targetScene.clearFog();
        }

        // 4. Lights
        if (options.applyLights !== false && preset.lights) {
            const { hemi, key, fill } = preset.lights;
            if (hemi) {
                const l = new THREE.HemisphereLight(hemi.skyColor, hemi.groundColor, hemi.intensity);
                targetScene.addLight(l);
                state.lights.push(l);
            }
            if (key) {
                const l = new THREE.DirectionalLight(key.color, key.intensity);
                l.position.set(key.position[0], key.position[1], key.position[2]);
                l.castShadow = key.shadows ?? true;
                const ext = options.shadowExtent ?? 28;
                l.shadow.mapSize.set(2048, 2048);
                l.shadow.camera.near = 0.5;
                l.shadow.camera.far = 120;
                l.shadow.camera.left = -ext;
                l.shadow.camera.right = ext;
                l.shadow.camera.top = ext;
                l.shadow.camera.bottom = -ext;
                l.shadow.bias = -0.0005;
                l.shadow.normalBias = 0.02;
                l.shadow.camera.updateProjectionMatrix();
                targetScene.addLight(l);
                state.lights.push(l);
            }
            if (fill) {
                const l = new THREE.DirectionalLight(fill.color, fill.intensity);
                l.position.set(fill.position[0], fill.position[1], fill.position[2]);
                targetScene.addLight(l);
                state.lights.push(l);
            }
        }

        // 5. Tone Mapping
        if (options.applyToneMapping !== false && this.engine?.postProcessing) {
            this.engine.postProcessing.setToneMapping(preset.toneMapping, preset.exposure);
        }

        this.engine?.events?.emit('environment:changed', presetId, targetScene);
        return { preset, environment: envTex, lights: [...state.lights], sky: state.sky };
    }

    getActivePresetId(scene = null) {
        const target = scene ?? this.engine?.activeScene;
        return target ? (this._sceneState.get(target)?.presetId ?? null) : null;
    }

    dispose() {
        for (const rt of this._pmremCache.values()) {
            rt.dispose();
        }
        this._pmremCache.clear();
        if (this._pmrem) {
            this._pmrem.dispose();
            this._pmrem = null;
        }
    }
}

export default EnvironmentSystem;

