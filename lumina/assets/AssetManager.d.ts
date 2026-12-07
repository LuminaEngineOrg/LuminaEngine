import type * as THREE from 'three';
import type { EventBus } from '../core/EventBus.js';
import type { LuAssetBundle, LuAssetManifest } from './LuAssetLoader.js';

export interface AssetManagerOptions {
    basePath?: string;
    fetcher?: typeof fetch;
    textureLoader?: {
        loadAsync?: (url: string) => Promise<THREE.Texture>;
        load?: (
            url: string,
            onLoad: (tex: THREE.Texture) => void,
            onProgress?: unknown,
            onError?: (err: unknown) => void
        ) => void;
    };
    gltfLoader?: {
        loadAsync?: (url: string) => Promise<any>;
        load?: (
            url: string,
            onLoad: (gltf: any) => void,
            onProgress?: unknown,
            onError?: (err: unknown) => void
        ) => void;
    };
    audioLoader?: {
        loadAsync?: (url: string) => Promise<AudioBuffer>;
        load?: (
            url: string,
            onLoad: (buf: AudioBuffer) => void,
            onProgress?: unknown,
            onError?: (err: unknown) => void
        ) => void;
    };
    events?: EventBus;
}

export interface LoadAssetOptions {
    key?: string;
    forceReload?: boolean;
}

export interface LoadTextureOptions extends LoadAssetOptions {
    colorSpace?: THREE.ColorSpace;
    wrapS?: THREE.Wrapping;
    wrapT?: THREE.Wrapping;
    repeat?: [number, number];
    flipY?: boolean;
}

export interface LoadLuAssetOptions extends LoadAssetOptions {
    baseUrl?: string;
}

export interface PreloadItem {
    type: string;
    url?: string;
    data?: any;
    key?: string;
    options?: Record<string, any>;
}

export interface AssetStats {
    total: number;
    pending: number;
    byType: Record<string, number>;
}

export class AssetManager {
    basePath: string;
    events: EventBus;

    constructor(options?: AssetManagerOptions);

    registerLoader<T = any>(type: string, loaderFn: (url: string, options?: Record<string, any>) => Promise<T>): this;
    setGLTFLoader(gltfLoader: NonNullable<AssetManagerOptions['gltfLoader']>): this;

    register<T>(type: string, key: string, asset: T): T;
    registerGeometry<T extends THREE.BufferGeometry>(key: string, geometry: T): T;
    getGeometry(key: string): THREE.BufferGeometry | null;
    registerMaterial<T extends THREE.Material>(key: string, material: T): T;
    getMaterial(key: string): THREE.Material | null;

    get<T = any>(type: string, key: string): T | null;
    has(type: string, key: string): boolean;

    loadTexture(url: string, options?: LoadTextureOptions): Promise<THREE.Texture>;
    loadText(url: string, options?: LoadAssetOptions): Promise<string>;
    loadJSON<T = any>(url: string, options?: LoadAssetOptions): Promise<T>;
    loadAudio(url: string, options?: LoadAssetOptions): Promise<AudioBuffer | ArrayBuffer>;
    loadModel(url: string, options?: LoadAssetOptions): Promise<any>;
    instantiateModel(url: string, options?: LoadAssetOptions): Promise<THREE.Object3D>;
    loadLuAsset(urlOrManifest: string | LuAssetManifest, options?: LoadLuAssetOptions): Promise<LuAssetBundle>;
    load<T = any>(type: string, urlOrData: string | Record<string, any>, options?: Record<string, any>): Promise<T>;

    preload(
        items: PreloadItem[],
        onProgress?: ((loaded: number, total: number, item: PreloadItem) => void) | null
    ): Promise<Map<string, any>>;

    unload(type: string, key: string): boolean;
    clear(type?: string): void;
    getStats(): AssetStats;
    dispose(): void;
}

export default AssetManager;

