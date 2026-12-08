// lumina/graphics/PostProcessing.js
// Modular EffectComposer post-processing stack:
// SSAO, Circular Dual-Filter HDR Bloom (Jimenez 13-tap downsample / 9-tap tent upsample),
// Tone Mapping (ACES/AgX/Neutral/Reinhard), Color Grading, Vignette, FXAA/SMAA
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';

export const TONE_MAPPING_MODES = {
    aces: THREE.ACESFilmicToneMapping,
    agx: THREE.AgXToneMapping,
    neutral: THREE.NeutralToneMapping,
    reinhard: THREE.ReinhardToneMapping,
    none: THREE.NoToneMapping
};

export function resolveToneMapping(mode) {
    if (typeof mode === 'number') return mode;
    return TONE_MAPPING_MODES[String(mode ?? 'aces').toLowerCase()] ?? THREE.ACESFilmicToneMapping;
}

const FULLSCREEN_VERTEX = `varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * Physically-based circular HDR Bloom pass using Jorge Jimenez's
 * 13-tap downsample + aspect-corrected 9-tap tent upsample pyramid.
 * Eliminates the blocky/square halo artifacts of Three.js UnrealBloomPass.
 */
export class LuminaBloomPass extends Pass {
    constructor(resolution = new THREE.Vector2(512, 512), strength = 0.55, radius = 0.45, threshold = 0.85) {
        super();
        this.strength = strength;
        this.radius = radius;
        this.threshold = threshold;
        this.mipCount = 6;
        this.needsSwap = false;

        this._width = Math.max(resolution.x || 512, 2);
        this._height = Math.max(resolution.y || 512, 2);
        this._mips = [];
        this._oldClearColor = new THREE.Color();
        this._oldClearAlpha = 1;

        this._createMips();

        this._prefilterMat = new THREE.ShaderMaterial({
            uniforms: {
                tDiffuse: { value: null },
                uThreshold: { value: threshold },
                uTexelSize: { value: new THREE.Vector2(1 / this._width, 1 / this._height) }
            },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: `uniform sampler2D tDiffuse;
uniform float uThreshold;
uniform vec2 uTexelSize;
varying vec2 vUv;

vec3 softThreshold(vec3 col) {
    float br = max(col.r, max(col.g, col.b));
    float knee = uThreshold * 0.5 + 0.0001;
    float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / (4.0 * knee + 0.00001);
    float contrib = max(soft, br - uThreshold) / max(br, 0.00001);
    return min(col * max(contrib, 0.0), vec3(16.0));
}

void main() {
    // 4-tap box prefilter with Karis weighting to suppress specular fireflies
    vec2 d = uTexelSize * 0.5;
    vec3 c0 = softThreshold(texture2D(tDiffuse, vUv + vec2(-d.x, -d.y)).rgb);
    vec3 c1 = softThreshold(texture2D(tDiffuse, vUv + vec2( d.x, -d.y)).rgb);
    vec3 c2 = softThreshold(texture2D(tDiffuse, vUv + vec2(-d.x,  d.y)).rgb);
    vec3 c3 = softThreshold(texture2D(tDiffuse, vUv + vec2( d.x,  d.y)).rgb);

    float w0 = 1.0 / (1.0 + max(c0.r, max(c0.g, c0.b)));
    float w1 = 1.0 / (1.0 + max(c1.r, max(c1.g, c1.b)));
    float w2 = 1.0 / (1.0 + max(c2.r, max(c2.g, c2.b)));
    float w3 = 1.0 / (1.0 + max(c3.r, max(c3.g, c3.b)));

    vec3 outCol = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 0.0001);
    gl_FragColor = vec4(outCol, 1.0);
}`
        });

        this._downsampleMat = new THREE.ShaderMaterial({
            uniforms: {
                tDiffuse: { value: null },
                uTexelSize: { value: new THREE.Vector2(1, 1) }
            },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: `uniform sampler2D tDiffuse;
uniform vec2 uTexelSize;
varying vec2 vUv;

void main() {
    float x = uTexelSize.x;
    float y = uTexelSize.y;

    vec3 a = texture2D(tDiffuse, vec2(vUv.x - 2.0*x, vUv.y + 2.0*y)).rgb;
    vec3 b = texture2D(tDiffuse, vec2(vUv.x,         vUv.y + 2.0*y)).rgb;
    vec3 c = texture2D(tDiffuse, vec2(vUv.x + 2.0*x, vUv.y + 2.0*y)).rgb;

    vec3 d = texture2D(tDiffuse, vec2(vUv.x - 2.0*x, vUv.y)).rgb;
    vec3 e = texture2D(tDiffuse, vec2(vUv.x,         vUv.y)).rgb;
    vec3 f = texture2D(tDiffuse, vec2(vUv.x + 2.0*x, vUv.y)).rgb;

    vec3 g = texture2D(tDiffuse, vec2(vUv.x - 2.0*x, vUv.y - 2.0*y)).rgb;
    vec3 h = texture2D(tDiffuse, vec2(vUv.x,         vUv.y - 2.0*y)).rgb;
    vec3 i = texture2D(tDiffuse, vec2(vUv.x + 2.0*x, vUv.y - 2.0*y)).rgb;

    vec3 j = texture2D(tDiffuse, vec2(vUv.x - x, vUv.y + y)).rgb;
    vec3 k = texture2D(tDiffuse, vec2(vUv.x + x, vUv.y + y)).rgb;
    vec3 l = texture2D(tDiffuse, vec2(vUv.x - x, vUv.y - y)).rgb;
    vec3 m = texture2D(tDiffuse, vec2(vUv.x + x, vUv.y - y)).rgb;

    vec3 col = e * 0.125;
    col += (a + c + g + i) * 0.03125;
    col += (b + d + f + h) * 0.0625;
    col += (j + k + l + m) * 0.125;
    gl_FragColor = vec4(col, 1.0);
}`
        });

        this._upsampleMat = new THREE.ShaderMaterial({
            uniforms: {
                tDiffuse: { value: null },
                uFilterRadius: { value: new THREE.Vector2(0.005, 0.005) }
            },
            blending: THREE.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: `uniform sampler2D tDiffuse;
uniform vec2 uFilterRadius;
varying vec2 vUv;

void main() {
    float x = uFilterRadius.x;
    float y = uFilterRadius.y;

    vec3 a = texture2D(tDiffuse, vec2(vUv.x - x, vUv.y + y)).rgb;
    vec3 b = texture2D(tDiffuse, vec2(vUv.x,     vUv.y + y)).rgb;
    vec3 c = texture2D(tDiffuse, vec2(vUv.x + x, vUv.y + y)).rgb;

    vec3 d = texture2D(tDiffuse, vec2(vUv.x - x, vUv.y)).rgb;
    vec3 e = texture2D(tDiffuse, vec2(vUv.x,     vUv.y)).rgb;
    vec3 f = texture2D(tDiffuse, vec2(vUv.x + x, vUv.y)).rgb;

    vec3 g = texture2D(tDiffuse, vec2(vUv.x - x, vUv.y - y)).rgb;
    vec3 h = texture2D(tDiffuse, vec2(vUv.x,     vUv.y - y)).rgb;
    vec3 i = texture2D(tDiffuse, vec2(vUv.x + x, vUv.y - y)).rgb;

    vec3 col = e * 4.0;
    col += (b + d + f + h) * 2.0;
    col += (a + c + g + i);
    col *= (1.0 / 16.0);
    gl_FragColor = vec4(col, 1.0);
}`
        });

        this._blendMat = new THREE.ShaderMaterial({
            uniforms: {
                tBloom: { value: null },
                uStrength: { value: strength }
            },
            blending: THREE.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: `uniform sampler2D tBloom;
uniform float uStrength;
varying vec2 vUv;

void main() {
    vec3 bloom = texture2D(tBloom, vUv).rgb * uStrength;
    gl_FragColor = vec4(bloom, 1.0);
}`
        });

        this._fsQuad = new FullScreenQuad(null);
    }

    _createMips() {
        for (const rt of this._mips) rt.dispose();
        this._mips.length = 0;

        let w = Math.max(Math.floor(this._width / 2), 2);
        let h = Math.max(Math.floor(this._height / 2), 2);

        for (let i = 0; i < this.mipCount; i++) {
            const rt = new THREE.WebGLRenderTarget(w, h, {
                type: THREE.HalfFloatType,
                minFilter: THREE.LinearFilter,
                magFilter: THREE.LinearFilter,
                wrapS: THREE.ClampToEdgeWrapping,
                wrapT: THREE.ClampToEdgeWrapping,
                depthBuffer: false,
                stencilBuffer: false
            });
            rt.texture.generateMipmaps = false;
            this._mips.push(rt);
            w = Math.max(Math.floor(w / 2), 2);
            h = Math.max(Math.floor(h / 2), 2);
        }
    }

    setSize(width, height) {
        const safeW = Math.max(Math.floor(width), 2);
        const safeH = Math.max(Math.floor(height), 2);
        if (safeW === this._width && safeH === this._height) return;
        this._width = safeW;
        this._height = safeH;

        let w = Math.max(Math.floor(safeW / 2), 2);
        let h = Math.max(Math.floor(safeH / 2), 2);
        for (let i = 0; i < this._mips.length; i++) {
            this._mips[i].setSize(w, h);
            w = Math.max(Math.floor(w / 2), 2);
            h = Math.max(Math.floor(h / 2), 2);
        }
    }

    render(renderer, writeBuffer, readBuffer) {
        if (this.strength <= 0.0001 || this._mips.length === 0) return;

        renderer.getClearColor(this._oldClearColor);
        this._oldClearAlpha = renderer.getClearAlpha();
        const oldAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.setClearColor(0x000000, 0);

        // 1. Prefilter + soft-knee threshold into mip 0
        this._prefilterMat.uniforms.tDiffuse.value = readBuffer.texture;
        this._prefilterMat.uniforms.uThreshold.value = this.threshold;
        this._prefilterMat.uniforms.uTexelSize.value.set(1 / readBuffer.width, 1 / readBuffer.height);
        this._fsQuad.material = this._prefilterMat;
        renderer.setRenderTarget(this._mips[0]);
        renderer.clear();
        this._fsQuad.render(renderer);

        // 2. Progressive 13-tap Jimenez downsample chain
        this._fsQuad.material = this._downsampleMat;
        for (let i = 1; i < this._mips.length; i++) {
            const src = this._mips[i - 1];
            const dst = this._mips[i];
            this._downsampleMat.uniforms.tDiffuse.value = src.texture;
            this._downsampleMat.uniforms.uTexelSize.value.set(1 / src.width, 1 / src.height);
            renderer.setRenderTarget(dst);
            renderer.clear();
            this._fsQuad.render(renderer);
        }

        // 3. Progressive aspect-corrected 9-tap circular tent upsample chain (additive)
        const aspect = this._width / Math.max(this._height, 1);
        const baseRadius = 0.003 + Math.max(this.radius, 0) * 0.012;
        this._upsampleMat.uniforms.uFilterRadius.value.set(baseRadius / aspect, baseRadius);
        this._fsQuad.material = this._upsampleMat;

        for (let i = this._mips.length - 1; i > 0; i--) {
            const src = this._mips[i];
            const dst = this._mips[i - 1];
            this._upsampleMat.uniforms.tDiffuse.value = src.texture;
            renderer.setRenderTarget(dst);
            this._fsQuad.render(renderer);
        }

        // 4. Additively composite blurred bloom onto readBuffer (scaled down by mipCount for clean HDR energy)
        this._blendMat.uniforms.tBloom.value = this._mips[0].texture;
        this._blendMat.uniforms.uStrength.value = this.strength * 0.28;
        this._fsQuad.material = this._blendMat;
        renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
        this._fsQuad.render(renderer);

        renderer.setClearColor(this._oldClearColor, this._oldClearAlpha);
        renderer.autoClear = oldAutoClear;
    }

    dispose() {
        for (const rt of this._mips) rt.dispose();
        this._mips.length = 0;
        this._prefilterMat.dispose();
        this._downsampleMat.dispose();
        this._upsampleMat.dispose();
        this._blendMat.dispose();
        this._fsQuad.dispose();
    }
}

export const ColorGradingShader = {
    name: 'LuminaColorGradingShader',
    uniforms: {
        tDiffuse: { value: null },
        uBrightness: { value: 0.0 },
        uContrast: { value: 1.0 },
        uSaturation: { value: 1.0 },
        uTemperature: { value: 0.0 }, // -1 cool .. +1 warm
        uTint: { value: 0.0 }         // -1 green .. +1 magenta
    },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: `uniform sampler2D tDiffuse;
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
uniform float uTemperature;
uniform float uTint;
varying vec2 vUv;

void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    vec3 col = texel.rgb;

    // Brightness & Contrast
    col += uBrightness;
    col = (col - 0.5) * uContrast + 0.5;

    // White balance (temperature & tint)
    col.r *= 1.0 + uTemperature * 0.14 + uTint * 0.06;
    col.g *= 1.0 - uTint * 0.08;
    col.b *= 1.0 - uTemperature * 0.14 + uTint * 0.06;

    // Saturation
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, uSaturation);

    gl_FragColor = vec4(max(col, 0.0), texel.a);
}`
};

export class PostProcessingPipeline {
    /**
     * @param {import('../core/Renderer.js').Renderer|null} rendererWrapper
     * @param {Object} [options]
     */
    constructor(rendererWrapper = null, options = {}) {
        this._rendererWrapper = rendererWrapper;
        this.enabled = options.enabled ?? false;

        this.config = {
            toneMapping: options.toneMapping ?? 'aces',
            exposure: options.exposure ?? 1.0,
            antialias: options.antialias ?? 'fxaa', // 'fxaa' | 'smaa' | 'none'
            bloom: {
                enabled: options.bloom?.enabled ?? false,
                strength: options.bloom?.strength ?? 0.55,
                radius: options.bloom?.radius ?? 0.45,
                threshold: options.bloom?.threshold ?? 0.85
            },
            ssao: {
                enabled: options.ssao?.enabled ?? false,
                kernelRadius: options.ssao?.kernelRadius ?? 12,
                minDistance: options.ssao?.minDistance ?? 0.004,
                maxDistance: options.ssao?.maxDistance ?? 0.12
            },
            colorGrading: {
                enabled: options.colorGrading?.enabled ?? false,
                brightness: options.colorGrading?.brightness ?? 0.0,
                contrast: options.colorGrading?.contrast ?? 1.0,
                saturation: options.colorGrading?.saturation ?? 1.0,
                temperature: options.colorGrading?.temperature ?? 0.0,
                tint: options.colorGrading?.tint ?? 0.0
            },
            vignette: {
                enabled: options.vignette?.enabled ?? false,
                offset: options.vignette?.offset ?? 1.0,
                darkness: options.vignette?.darkness ?? 1.1
            }
        };

        /** @type {EffectComposer|null} */
        this.composer = null;
        this._passes = {
            render: null,
            ssao: null,
            bloom: null,
            output: null,
            colorGrading: null,
            vignette: null,
            fxaa: null,
            smaa: null
        };
        /** @type {Map<string, any>} */
        this._customPasses = new Map();
        this._width = options.width ?? 1;
        this._height = options.height ?? 1;
        this._pixelRatio = 1;
        this._dirty = true;

        this._applyToneMappingToRenderer();
    }

    _getWebGLRenderer() {
        return this._rendererWrapper?.renderer ?? null;
    }

    _applyToneMappingToRenderer() {
        const glRenderer = this._getWebGLRenderer();
        if (!glRenderer) return;
        glRenderer.toneMapping = resolveToneMapping(this.config.toneMapping);
        glRenderer.toneMappingExposure = this.config.exposure;
    }

    setEnabled(enabled) {
        this.enabled = Boolean(enabled);
        if (this.enabled && !this.composer && this._getWebGLRenderer()) {
            this._rebuildComposer();
        }
        return this;
    }

    setToneMapping(mode, exposure) {
        if (mode !== undefined) this.config.toneMapping = mode;
        if (exposure !== undefined) this.config.exposure = exposure;
        this._applyToneMappingToRenderer();
        return this;
    }

    setBloom(options = {}) {
        Object.assign(this.config.bloom, options);
        if (this._passes.bloom) {
            this._passes.bloom.enabled = this.config.bloom.enabled;
            this._passes.bloom.strength = this.config.bloom.strength;
            this._passes.bloom.radius = this.config.bloom.radius;
            this._passes.bloom.threshold = this.config.bloom.threshold;
        }
        return this;
    }

    setSSAO(options = {}) {
        const wasEnabled = this.config.ssao.enabled;
        Object.assign(this.config.ssao, options);
        if (this.config.ssao.enabled !== wasEnabled && this.composer && !this._passes.ssao) {
            this._dirty = true;
        }
        if (this._passes.ssao) {
            this._passes.ssao.enabled = this.config.ssao.enabled;
            this._passes.ssao.kernelRadius = this.config.ssao.kernelRadius;
            this._passes.ssao.minDistance = this.config.ssao.minDistance;
            this._passes.ssao.maxDistance = this.config.ssao.maxDistance;
        }
        return this;
    }

    setColorGrading(options = {}) {
        Object.assign(this.config.colorGrading, options);
        if (this._passes.colorGrading) {
            const cg = this.config.colorGrading;
            this._passes.colorGrading.enabled = cg.enabled;
            this._passes.colorGrading.uniforms.uBrightness.value = cg.brightness;
            this._passes.colorGrading.uniforms.uContrast.value = cg.contrast;
            this._passes.colorGrading.uniforms.uSaturation.value = cg.saturation;
            this._passes.colorGrading.uniforms.uTemperature.value = cg.temperature;
            this._passes.colorGrading.uniforms.uTint.value = cg.tint;
        }
        return this;
    }

    setVignette(options = {}) {
        Object.assign(this.config.vignette, options);
        if (this._passes.vignette) {
            this._passes.vignette.enabled = this.config.vignette.enabled;
            this._passes.vignette.uniforms.offset.value = this.config.vignette.offset;
            this._passes.vignette.uniforms.darkness.value = this.config.vignette.darkness;
        }
        return this;
    }

    /**
     * Set post-processing anti-aliasing mode: 'fxaa' | 'smaa' | 'none'.
     * @param {'fxaa'|'smaa'|'none'} mode
     */
    setAntiAliasing(mode) {
        this.config.antialias = mode;
        if (this._passes.fxaa) this._passes.fxaa.enabled = mode === 'fxaa';
        if (this._passes.smaa) this._passes.smaa.enabled = mode === 'smaa';
        if (mode === 'smaa' && this.composer && !this._passes.smaa) {
            this._dirty = true;
        }
        return this;
    }

    configure(options = {}) {
        if (options.enabled !== undefined) this.setEnabled(options.enabled);
        if (options.toneMapping !== undefined || options.exposure !== undefined) {
            this.setToneMapping(options.toneMapping, options.exposure);
        }
        if (options.bloom) this.setBloom(options.bloom);
        if (options.ssao) this.setSSAO(options.ssao);
        if (options.colorGrading) this.setColorGrading(options.colorGrading);
        if (options.vignette) this.setVignette(options.vignette);
        if (options.antialias !== undefined) this.setAntiAliasing(options.antialias);
        return this;
    }

    getConfig() {
        return {
            enabled: this.enabled,
            toneMapping: this.config.toneMapping,
            exposure: this.config.exposure,
            antialias: this.config.antialias,
            bloom: { ...this.config.bloom },
            ssao: { ...this.config.ssao },
            colorGrading: { ...this.config.colorGrading },
            vignette: { ...this.config.vignette },
            customPasses: [...this._customPasses.keys()]
        };
    }

    addPass(name, pass) {
        this._customPasses.set(name, pass);
        this._dirty = true;
        return this;
    }

    removePass(name) {
        const pass = this._customPasses.get(name);
        if (!pass) return false;
        pass.dispose?.();
        this._customPasses.delete(name);
        this._dirty = true;
        return true;
    }

    _rebuildComposer(scene = null, camera = null) {
        const glRenderer = this._getWebGLRenderer();
        if (!glRenderer) return;

        const size = new THREE.Vector2();
        glRenderer.getSize(size);
        this._width = Math.max(size.x || this._width, 1);
        this._height = Math.max(size.y || this._height, 1);
        this._pixelRatio = glRenderer.getPixelRatio ? glRenderer.getPixelRatio() : 1;

        this._disposeComposerOnly();

        const targetScene = scene ?? this._rendererWrapper?.scene ?? new THREE.Scene();
        const targetCamera = camera ?? this._rendererWrapper?.camera ?? new THREE.PerspectiveCamera();

        const pixelW = Math.max(Math.floor(this._width * this._pixelRatio), 1);
        const pixelH = Math.max(Math.floor(this._height * this._pixelRatio), 1);

        // Half-float HDR render target for crisp Bloom & Tone Mapping
        const renderTarget = new THREE.WebGLRenderTarget(pixelW, pixelH, {
            type: THREE.HalfFloatType,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter
        });

        const composer = new EffectComposer(glRenderer, renderTarget);
        composer.setPixelRatio(this._pixelRatio);
        composer.setSize(this._width, this._height);

        // 1. Base scene render pass
        const renderPass = new RenderPass(targetScene, targetCamera);
        composer.addPass(renderPass);
        this._passes.render = renderPass;

        // 2. SSAO (only instantiated when enabled so zero extra depth/normal pass cost when off)
        if (this.config.ssao.enabled) {
            const ssaoPass = new SSAOPass(targetScene, targetCamera, this._width, this._height);
            ssaoPass.kernelRadius = this.config.ssao.kernelRadius;
            ssaoPass.minDistance = this.config.ssao.minDistance;
            ssaoPass.maxDistance = this.config.ssao.maxDistance;
            ssaoPass.enabled = true;
            composer.addPass(ssaoPass);
            this._passes.ssao = ssaoPass;
        } else {
            this._passes.ssao = null;
        }

        // 3. Circular Dual-Filter HDR Bloom
        const bloomPass = new LuminaBloomPass(
            new THREE.Vector2(pixelW, pixelH),
            this.config.bloom.strength,
            this.config.bloom.radius,
            this.config.bloom.threshold
        );
        bloomPass.enabled = this.config.bloom.enabled;
        composer.addPass(bloomPass);
        this._passes.bloom = bloomPass;

        // 4. Custom user passes (before tone mapping/output)
        for (const pass of this._customPasses.values()) {
            composer.addPass(pass);
        }

        // 5. Tone Mapping + sRGB OutputPass
        const outputPass = new OutputPass();
        composer.addPass(outputPass);
        this._passes.output = outputPass;

        // 6. Color Grading
        const cgPass = new ShaderPass(ColorGradingShader);
        cgPass.enabled = this.config.colorGrading.enabled;
        cgPass.uniforms.uBrightness.value = this.config.colorGrading.brightness;
        cgPass.uniforms.uContrast.value = this.config.colorGrading.contrast;
        cgPass.uniforms.uSaturation.value = this.config.colorGrading.saturation;
        cgPass.uniforms.uTemperature.value = this.config.colorGrading.temperature;
        cgPass.uniforms.uTint.value = this.config.colorGrading.tint;
        composer.addPass(cgPass);
        this._passes.colorGrading = cgPass;

        // 7. Vignette
        const vignettePass = new ShaderPass(VignetteShader);
        vignettePass.enabled = this.config.vignette.enabled;
        vignettePass.uniforms.offset.value = this.config.vignette.offset;
        vignettePass.uniforms.darkness.value = this.config.vignette.darkness;
        composer.addPass(vignettePass);
        this._passes.vignette = vignettePass;

        // 8. Anti-Aliasing (FXAA or SMAA)
        const fxaaPass = new ShaderPass(FXAAShader);
        fxaaPass.enabled = this.config.antialias === 'fxaa';
        this._updateFXAAResolution(fxaaPass);
        composer.addPass(fxaaPass);
        this._passes.fxaa = fxaaPass;

        if (this.config.antialias === 'smaa') {
            const smaaPass = new SMAAPass(pixelW, pixelH);
            smaaPass.enabled = true;
            composer.addPass(smaaPass);
            this._passes.smaa = smaaPass;
        } else {
            this._passes.smaa = null;
        }

        this.composer = composer;
        this._dirty = false;
        this._applyToneMappingToRenderer();
    }

    _updateFXAAResolution(fxaaPass = this._passes.fxaa) {
        if (!fxaaPass?.material?.uniforms?.resolution) return;
        const w = Math.max(this._width * this._pixelRatio, 1);
        const h = Math.max(this._height * this._pixelRatio, 1);
        fxaaPass.material.uniforms.resolution.value.set(1 / w, 1 / h);
    }

    setSize(width, height) {
        this._width = Math.max(width, 1);
        this._height = Math.max(height, 1);
        const glRenderer = this._getWebGLRenderer();
        if (glRenderer?.getPixelRatio) {
            this._pixelRatio = glRenderer.getPixelRatio();
        }
        if (this.composer) {
            this.composer.setPixelRatio(this._pixelRatio);
            this.composer.setSize(this._width, this._height);
            this._updateFXAAResolution();
        }
    }

    /**
     * Render the scene(s) through the post-processing pipeline.
     * @param {THREE.Scene} scene
     * @param {THREE.Camera} camera
     * @param {import('../core/Scene.js').Scene[]} [additiveScenes=[]]
     */
    render(scene, camera, additiveScenes = []) {
        if (!this.enabled || !scene || !camera) return false;
        const glRenderer = this._getWebGLRenderer();
        if (!glRenderer) return false;

        if (!this.composer || this._dirty) {
            this._rebuildComposer(scene, camera);
        }

        if (this._passes.render) {
            this._passes.render.scene = scene;
            this._passes.render.camera = camera;
        }
        if (this._passes.ssao) {
            this._passes.ssao.scene = scene;
            this._passes.ssao.camera = camera;
        }

        this.composer.render();

        // Render any additive overlay scenes on top after primary post-processed scene
        if (additiveScenes && additiveScenes.length > 0) {
            const prevAutoClear = glRenderer.autoClear;
            glRenderer.autoClear = false;
            for (const extra of additiveScenes) {
                if (extra.clearDepthOnAdditive) {
                    glRenderer.clearDepth();
                }
                glRenderer.render(extra.threeScene, camera);
            }
            glRenderer.autoClear = prevAutoClear;
        }

        return true;
    }

    _disposeComposerOnly() {
        if (!this.composer) return;
        for (const pass of Object.values(this._passes)) {
            pass?.dispose?.();
        }
        this.composer.dispose();
        this.composer = null;
        this._passes = {
            render: null,
            ssao: null,
            bloom: null,
            output: null,
            colorGrading: null,
            vignette: null,
            fxaa: null,
            smaa: null
        };
    }

    dispose() {
        this._disposeComposerOnly();
        for (const pass of this._customPasses.values()) {
            pass?.dispose?.();
        }
        this._customPasses.clear();
    }
}

export default PostProcessingPipeline;
