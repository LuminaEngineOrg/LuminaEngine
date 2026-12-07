import type * as THREE from 'three';
import type { Engine } from '../core/Engine.js';
import type { GameObject } from '../core/GameObject.js';
import type { Scene } from '../core/Scene.js';
import type { JointType } from '../physics/Joint.js';
import type { RigidBodyOptions } from '../physics/RigidBody.js';
import type { AssetManager } from './AssetManager.js';

export interface Vec3Like {
    x: number;
    y: number;
    z: number;
}

export interface LuMeshData {
    positions: number[] | Float32Array;
    normals?: number[] | Float32Array;
    uvs?: number[] | Float32Array;
    indices?: number[] | Uint32Array;
}

export interface LuPBRMapsSpec {
    albedo?: string | THREE.Texture | null;
    map?: string | THREE.Texture | null;
    normal?: string | THREE.Texture | null;
    normalMap?: string | THREE.Texture | null;
    roughness?: string | THREE.Texture | null;
    roughnessMap?: string | THREE.Texture | null;
    metalness?: string | THREE.Texture | null;
    metalnessMap?: string | THREE.Texture | null;
    ao?: string | THREE.Texture | null;
    aoMap?: string | THREE.Texture | null;
    height?: string | THREE.Texture | null;
    bump?: string | THREE.Texture | null;
    emissive?: string | THREE.Texture | null;
    emissiveMap?: string | THREE.Texture | null;
}

export interface LuTextureEntrySpec {
    id?: string;
    name?: string;
    pattern?: string;
    size?: number;
    maps?: LuPBRMapsSpec;
}

export interface LuUniformDescriptor {
    type: 'float' | 'int' | 'bool' | 'number' | 'vec2' | 'vec3' | 'vec4' | 'color' | 'texture' | 'sampler2D';
    value: any;
}

export interface LuShaderSpec {
    id?: string;
    name?: string;
    vertexShader?: string;
    fragmentShader?: string;
    vertex?: string;
    fragment?: string;
    vertexShaderUrl?: string;
    fragmentShaderUrl?: string;
    uniforms?: Record<string, LuUniformDescriptor | { value: any } | string | number | boolean | number[]>;
    transparent?: boolean;
    doubleSide?: boolean;
    wireframe?: boolean;
}

export interface LuMaterialSpec {
    name?: string;
    color?: string | number;
    roughness?: number;
    metalness?: number;
    emissive?: string | number;
    emissiveIntensity?: number;
    opacity?: number;
    transparent?: boolean;
    wireframe?: boolean;
    flatShading?: boolean;
    doubleSide?: boolean;
    aoMapIntensity?: number;
    bumpScale?: number;
    textureId?: string | null;
    shaderId?: string | null;
}

export interface LuPhysicsSpec {
    colliderType: 'none' | 'box' | 'sphere' | 'capsule' | 'convex_hull';
    isTrigger?: boolean;
    offset?: Vec3Like;
    bounds?: {
        size?: Vec3Like;
        center?: Vec3Like;
        boundingSphereRadius?: number;
        capsuleRadius?: number;
        capsuleHeight?: number;
    };
    rigidBody?: RigidBodyOptions;
}

export interface LuJointSpec {
    type: 'none' | JointType;
    parentId?: string | null;
    anchor?: Vec3Like;
    axis?: Vec3Like;
    steerAxis?: Vec3Like;
    minLimit?: number;
    maxLimit?: number;
    value?: number;
    spinSpeed?: number;
    steerAngle?: number;
    linkRatio?: number;
}

export interface LuAssetObjectSpec {
    id?: string;
    name?: string;
    visible?: boolean;
    position?: Vec3Like;
    rotation?: Vec3Like;
    rotationInRadians?: boolean;
    scale?: Vec3Like;
    mesh?: string;
    evaluatedMesh?: LuMeshData;
    customMesh?: LuMeshData;
    lods?: Array<{ level?: number; distance?: number; triangles?: number; mesh: LuMeshData }>;
    material?: LuMaterialSpec;
    physics?: LuPhysicsSpec;
    joint?: LuJointSpec;
    tags?: string[];
    customProps?: Record<string, any>;
}

export interface LuAssetManifest {
    format?: 'luasset' | 'luprefab' | string;
    version?: string;
    engineTarget?: string;
    name?: string;
    id?: string;
    metadata?: Record<string, any>;
    lodConfig?: {
        enabled?: boolean;
        lod1Ratio?: number;
        lod2Ratio?: number;
        lod1Distance?: number;
        lod2Distance?: number;
    };
    mesh?: string | LuMeshData;
    model?: string;
    position?: Vec3Like;
    rotation?: Vec3Like;
    rotationInRadians?: boolean;
    scale?: Vec3Like;
    material?: LuMaterialSpec;
    shader?: LuShaderSpec;
    physics?: LuPhysicsSpec;
    joint?: LuJointSpec;
    tags?: string[];
    customProps?: Record<string, any>;
    objects?: LuAssetObjectSpec[];
    textures?: LuTextureEntrySpec[] | LuPBRMapsSpec;
    shaders?: LuShaderSpec[];
}

export interface LuAssetInstantiateOptions {
    target?: Engine | Scene | null;
    attachPhysics?: boolean;
    attachJoints?: boolean;
    cloneMaterials?: boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
}

export interface LuAssetInstantiateResult {
    gameObjects: GameObject[];
    byId: Map<string, GameObject>;
}

export class LuAssetBundle {
    name: string;
    format: string;
    version: string;
    metadata: Record<string, any>;
    lodConfig: Record<string, any>;
    baseUrl: string | null;
    manifest: LuAssetManifest | null;
    textures: Map<string, { id: string; name: string; maps: Record<string, THREE.Texture> }>;
    materials: Map<string, THREE.Material>;
    shaders: Map<string, { spec: LuShaderSpec; material: THREE.ShaderMaterial }>;
    geometries: Map<string, THREE.BufferGeometry>;
    objects: Array<Record<string, any>>;

    constructor(data: Record<string, any>);

    instantiate(options?: LuAssetInstantiateOptions): LuAssetInstantiateResult;
    dispose(): void;
}

export function resolveAssetPath(baseUrl: string | null, relativePath: string | null | undefined): string | null;
export function buildGeometryFromMeshData(meshData: LuMeshData): THREE.BufferGeometry;
export function parseShaderUniforms(
    uniformSpec?: Record<string, any>,
    assetManager?: AssetManager | null,
    baseUrl?: string | null
): Promise<Record<string, THREE.IUniform>>;
export function loadPBRTextureSet(
    mapSpecs?: LuPBRMapsSpec,
    assetManager?: AssetManager | null,
    baseUrl?: string | null
): Promise<Record<string, THREE.Texture>>;
export function createPBRMaterial(
    materialSpec?: LuMaterialSpec,
    pbrMaps?: Record<string, THREE.Texture>
): THREE.MeshStandardMaterial;
export function createLuShaderMaterial(
    shaderSpec: LuShaderSpec,
    assetManager?: AssetManager | null,
    baseUrl?: string | null
): Promise<THREE.ShaderMaterial>;
export function parseLuAssetManifest(
    manifest: LuAssetManifest,
    assetManager?: AssetManager | null,
    baseUrl?: string | null
): Promise<LuAssetBundle>;

