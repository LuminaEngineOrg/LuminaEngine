import type * as THREE from 'three';

export declare const DEFAULT_VERTEX_SHADER: string;
export declare const DEFAULT_FRAGMENT_SHADER: string;

export interface GLSLValidationError {
    stage: 'vertex' | 'fragment' | 'link' | string;
    line: number | null;
    message: string;
}

export interface GLSLValidationResult {
    valid: boolean;
    errors: GLSLValidationError[];
    warnings: string[];
}

export interface CustomMaterialOptions {
    name?: string;
    vertexShader?: string;
    fragmentShader?: string;
    uniforms?: Record<string, any>;
    transparent?: boolean;
    side?: THREE.Side;
    wireframe?: boolean;
    depthWrite?: boolean;
    depthTest?: boolean;
    blending?: THREE.Blending;
    validate?: boolean;
    gl?: WebGLRenderingContext | WebGL2RenderingContext | null;
}

export interface HotReloadPatch {
    vertexShader?: string;
    fragmentShader?: string;
    uniforms?: Record<string, any>;
    transparent?: boolean;
    validate?: boolean;
    gl?: WebGLRenderingContext | WebGL2RenderingContext | null;
}

export interface HotReloadResult {
    ok: boolean;
    version: number;
    errors: GLSLValidationError[];
    warnings: string[];
}

export function validateGLSL(
    vertexShader: string,
    fragmentShader: string,
    gl?: WebGLRenderingContext | WebGL2RenderingContext | null
): GLSLValidationResult;

export class CustomMaterial extends THREE.ShaderMaterial {
    isCustomMaterial: true;
    shaderVersion: number;
    lastValidation: GLSLValidationResult;

    constructor(options?: CustomMaterialOptions);

    setUniform(name: string, value: any): this;
    getUniform<T = any>(name: string): T;
    setUniforms(map: Record<string, any>): this;
    updateSystemUniforms(
        time: number,
        deltaTime: number,
        resolution?: THREE.Vector2 | { width: number; height: number },
        cameraPos?: THREE.Vector3
    ): void;
    hotReload(patch?: HotReloadPatch): HotReloadResult;
}

export default CustomMaterial;

