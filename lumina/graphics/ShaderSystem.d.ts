import type * as THREE from 'three';
import type { Engine } from '../core/Engine.js';
import type {
    CustomMaterial,
    CustomMaterialOptions,
    GLSLValidationResult,
    HotReloadPatch,
    HotReloadResult
} from './CustomMaterial.js';

export interface LuBenchShaderPreset {
    name: string;
    transparent?: boolean;
    vertexShader: string;
    fragmentShader: string;
    uniforms: Record<string, any>;
}

export interface LuBenchShaderGraphNode {
    id: string;
    type: string;
    label?: string;
    x?: number;
    y?: number;
    params?: Record<string, any>;
}

export interface LuBenchShaderGraphEdge {
    id?: string;
    fromNode: string;
    fromPort: string;
    toNode: string;
    toPort: string;
}

export interface LuBenchShaderGraph {
    nodes: LuBenchShaderGraphNode[];
    edges: LuBenchShaderGraphEdge[];
}

export interface CompiledShaderGraphResult {
    vertexShader: string;
    fragmentShader: string;
    outputMode: 'pbr' | 'unlit';
    transparent: boolean;
    warnings: string[];
}

export declare const LUBENCH_SHADER_PRESETS: Record<string, LuBenchShaderPreset>;

export function compileLuBenchShaderGraph(graph: LuBenchShaderGraph): CompiledShaderGraphResult;

export class ShaderSystem {
    engine: Engine | null;

    constructor(engine?: Engine | null);

    registerPreset(name: string, preset: Partial<LuBenchShaderPreset>): this;
    getPreset(name: string): LuBenchShaderPreset | null;
    listPresets(): string[];

    register(material: CustomMaterial, name?: string | null): CustomMaterial;
    unregister(nameOrMaterial: string | CustomMaterial): boolean;
    get(name: string): CustomMaterial | null;
    getAll(): CustomMaterial[];

    validate(vertexShader: string, fragmentShader: string): GLSLValidationResult;
    createMaterial(options?: CustomMaterialOptions, registerName?: string | null): CustomMaterial;
    createFromPreset(presetName: string, overrides?: CustomMaterialOptions & { registerName?: string }): CustomMaterial;
    createFromLuBenchShader(
        shaderAsset: Record<string, any>,
        overrides?: CustomMaterialOptions & { preferGraph?: boolean; registerName?: string }
    ): CustomMaterial;
    hotReload(nameOrMaterial: string | CustomMaterial, patch?: HotReloadPatch): HotReloadResult;
    update(elapsedTime: number, deltaTime: number, width?: number, height?: number, camera?: THREE.Camera | null): void;
    dispose(): void;
}

export default ShaderSystem;

