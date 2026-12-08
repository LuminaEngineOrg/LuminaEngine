import type * as THREE from 'three';
import type { Renderer } from '../core/Renderer.js';
import type { Scene } from '../core/Scene.js';

export type ToneMappingMode = 'aces' | 'agx' | 'neutral' | 'reinhard' | 'none';
export type AntiAliasingMode = 'fxaa' | 'smaa' | 'none';

export interface BloomOptions {
    enabled?: boolean;
    strength?: number;
    radius?: number;
    threshold?: number;
}

export interface SSAOOptions {
    enabled?: boolean;
    kernelRadius?: number;
    minDistance?: number;
    maxDistance?: number;
}

export interface ColorGradingOptions {
    enabled?: boolean;
    brightness?: number;
    contrast?: number;
    saturation?: number;
    temperature?: number;
    tint?: number;
}

export interface VignetteOptions {
    enabled?: boolean;
    offset?: number;
    darkness?: number;
}

export interface PostProcessingOptions {
    enabled?: boolean;
    toneMapping?: ToneMappingMode;
    exposure?: number;
    antialias?: AntiAliasingMode;
    bloom?: BloomOptions;
    ssao?: SSAOOptions;
    colorGrading?: ColorGradingOptions;
    vignette?: VignetteOptions;
    width?: number;
    height?: number;
}

export declare const TONE_MAPPING_MODES: Record<ToneMappingMode, THREE.ToneMapping>;
export declare const ColorGradingShader: {
    name: string;
    uniforms: Record<string, THREE.IUniform>;
    vertexShader: string;
    fragmentShader: string;
};

export function resolveToneMapping(mode: ToneMappingMode | THREE.ToneMapping): THREE.ToneMapping;

export class LuminaBloomPass {
    strength: number;
    radius: number;
    threshold: number;
    mipCount: number;
    enabled: boolean;

    constructor(resolution?: THREE.Vector2, strength?: number, radius?: number, threshold?: number);

    setSize(width: number, height: number): void;
    render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void;
    dispose(): void;
}

export class PostProcessingPipeline {
    enabled: boolean;
    composer: any;
    config: {
        toneMapping: ToneMappingMode;
        exposure: number;
        antialias: AntiAliasingMode;
        bloom: Required<BloomOptions>;
        ssao: Required<SSAOOptions>;
        colorGrading: Required<ColorGradingOptions>;
        vignette: Required<VignetteOptions>;
    };

    constructor(rendererWrapper?: Renderer | null, options?: PostProcessingOptions);

    setEnabled(enabled: boolean): this;
    setToneMapping(mode?: ToneMappingMode, exposure?: number): this;
    setBloom(options?: BloomOptions): this;
    setSSAO(options?: SSAOOptions): this;
    setColorGrading(options?: ColorGradingOptions): this;
    setVignette(options?: VignetteOptions): this;
    setAntiAliasing(mode: AntiAliasingMode): this;
    configure(options?: PostProcessingOptions): this;
    getConfig(): PostProcessingOptions & { customPasses: string[] };
    addPass(name: string, pass: any): this;
    removePass(name: string): boolean;
    setSize(width: number, height: number): void;
    render(scene: THREE.Scene, camera: THREE.Camera, additiveScenes?: Scene[]): boolean;
    dispose(): void;
}

export default PostProcessingPipeline;

