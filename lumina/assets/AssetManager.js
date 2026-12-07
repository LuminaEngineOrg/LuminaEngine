// lumina/assets/AssetManager.js
// Centralized asset cache & loader for textures, geometries, materials, audio, glTF/GLB, and LuBench .luasset packages
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { EventBus } from '../core/EventBus.js';
import { parseLuAssetManifest } from './LuAssetLoader.js';

export class AssetManager {
    /**
     * @param {Object} [options]
     * @param {string} [options.basePath=''] - Optional base URL/path prefix for relative URLs
     * @param {Function} [options.fetcher] - Custom fetch implementation (defaults to globalThis.fetch)
     * @param {Object} [options.textureLoader] - Custom texture loader with loadAsync(url) or load(url, onLoad, onProgress, onError)
     * @param {Object} [options.gltfLoader] - Custom GLTFLoader instance
     * @param {Object} [options.audioLoader] - Custom AudioLoader instance
     * @param {EventBus} [options.events] - Optional EventBus (defaults to internal bus)
     */
    constructor(options = {}) {
        this.basePath = options.basePath ?? '';
        this._fetcher = options.fetcher ?? ((url, init) => globalThis.fetch(url, init));
        this._textureLoader = options.textureLoader ?? null;
        this._gltfLoader = options.gltfLoader ?? null;
        this._audioLoader = options.audioLoader ?? null;
        this.events = options.events ?? new EventBus();

        /** @type {Map<string, { type: string, key: string, asset: any, loadedAt: number }>} */
        this._cache = new Map();
        /** @type {Map<string, Promise<any>>} */
        this._pending = new Map();
        /** @type {Map<string, (url: string, options?: Object) => Promise<any>>} */
        this._customLoaders = new Map();
    }

    _cacheId(type, key) {
        return `${type}:${key}`;
    }

    _resolveUrl(url) {
        if (!url || typeof url !== 'string') return url;
        if (
            !this.basePath ||
            url.startsWith('data:') ||
            url.startsWith('blob:') ||
            url.startsWith('http://') ||
            url.startsWith('https://') ||
            url.startsWith('/')
        ) {
            return url;
        }
        const prefix = this.basePath.endsWith('/') ? this.basePath : `${this.basePath}/`;
        return prefix + url.replace(/^\.\//, '');
    }

    /**
     * Register a custom async loader function for a custom asset type.
     * @param {string} type
     * @param {(url: string, options?: Object) => Promise<any>} loaderFn
     */
    registerLoader(type, loaderFn) {
        if (typeof loaderFn !== 'function') {
            throw new TypeError('AssetManager.registerLoader: loaderFn must be a function.');
        }
        this._customLoaders.set(type, loaderFn);
        return this;
    }

    /**
     * Supply a preconfigured GLTFLoader (e.g., with DRACOLoader or MeshoptDecoder).
     * @param {Object} gltfLoader
     */
    setGLTFLoader(gltfLoader) {
        this._gltfLoader = gltfLoader;
        return this;
    }

    /**
     * Store an already-created asset in the cache (e.g., procedural geometry or material).
     * @param {string} type
     * @param {string} key
     * @param {any} asset
     */
    register(type, key, asset) {
        const id = this._cacheId(type, key);
        this._cache.set(id, { type, key, asset, loadedAt: Date.now() });
        this.events.emit('asset:registered', type, key, asset);
        return asset;
    }

    registerGeometry(key, geometry) {
        return this.register('geometry', key, geometry);
    }

    getGeometry(key) {
        return this.get('geometry', key);
    }

    registerMaterial(key, material) {
        return this.register('material', key, material);
    }

    getMaterial(key) {
        return this.get('material', key);
    }

    get(type, key) {
        return this._cache.get(this._cacheId(type, key))?.asset ?? null;
    }

    has(type, key) {
        return this._cache.has(this._cacheId(type, key));
    }

    async _loadCached(type, key, loaderFn, forceReload = false) {
        const id = this._cacheId(type, key);
        if (!forceReload && this._cache.has(id)) {
            return this._cache.get(id).asset;
        }
        if (!forceReload && this._pending.has(id)) {
            return this._pending.get(id);
        }

        const promise = Promise.resolve()
            .then(loaderFn)
            .then((asset) => {
                this._cache.set(id, { type, key, asset, loadedAt: Date.now() });
                this._pending.delete(id);
                this.events.emit('asset:loaded', type, key, asset);
                return asset;
            })
            .catch((err) => {
                this._pending.delete(id);
                this.events.emit('asset:error', type, key, err);
                throw err;
            });

        this._pending.set(id, promise);
        return promise;
    }

    /**
     * Load & cache a texture via THREE.TextureLoader.
     * @param {string} url
     * @param {Object} [options]
     * @param {string} [options.key]
     * @param {string} [options.colorSpace]
     * @param {number} [options.wrapS]
     * @param {number} [options.wrapT]
     * @param {[number, number]} [options.repeat]
     * @param {boolean} [options.flipY]
     * @param {boolean} [options.forceReload=false]
     * @returns {Promise<THREE.Texture>}
     */
    async loadTexture(url, options = {}) {
        const resolvedUrl = this._resolveUrl(url);
        const key = options.key ?? resolvedUrl;

        return this._loadCached('texture', key, async () => {
            const loader = this._textureLoader ?? (this._textureLoader = new THREE.TextureLoader());
            const texture = typeof loader.loadAsync === 'function'
                ? await loader.loadAsync(resolvedUrl)
                : await new Promise((resolve, reject) => {
                    loader.load(resolvedUrl, resolve, undefined, reject);
                });

            if (options.colorSpace !== undefined) texture.colorSpace = options.colorSpace;
            if (options.wrapS !== undefined) texture.wrapS = options.wrapS;
            if (options.wrapT !== undefined) texture.wrapT = options.wrapT;
            if (options.repeat) texture.repeat.set(options.repeat[0], options.repeat[1]);
            if (options.flipY !== undefined) texture.flipY = options.flipY;
            texture.needsUpdate = true;
            return texture;
        }, options.forceReload);
    }

    /**
     * Load & cache plain text (e.g., GLSL shaders).
     * @param {string} url
     * @param {Object} [options]
     * @returns {Promise<string>}
     */
    async loadText(url, options = {}) {
        const resolvedUrl = this._resolveUrl(url);
        const key = options.key ?? resolvedUrl;

        return this._loadCached('text', key, async () => {
            const res = await this._fetcher(resolvedUrl);
            if (!res.ok) {
                throw new Error(`AssetManager.loadText: Failed to fetch "${resolvedUrl}" (${res.status}).`);
            }
            return await res.text();
        }, options.forceReload);
    }

    /**
     * Load & cache JSON data.
     * @param {string} url
     * @param {Object} [options]
     * @returns {Promise<any>}
     */
    async loadJSON(url, options = {}) {
        const resolvedUrl = this._resolveUrl(url);
        const key = options.key ?? resolvedUrl;

        return this._loadCached('json', key, async () => {
            const res = await this._fetcher(resolvedUrl);
            if (!res.ok) {
                throw new Error(`AssetManager.loadJSON: Failed to fetch "${resolvedUrl}" (${res.status}).`);
            }
            return await res.json();
        }, options.forceReload);
    }

    /**
     * Load & cache audio (AudioBuffer via THREE.AudioLoader, or ArrayBuffer fallback in headless environments).
     * @param {string} url
     * @param {Object} [options]
     * @returns {Promise<AudioBuffer|ArrayBuffer>}
     */
    async loadAudio(url, options = {}) {
        const resolvedUrl = this._resolveUrl(url);
        const key = options.key ?? resolvedUrl;

        return this._loadCached('audio', key, async () => {
            if (this._audioLoader) {
                return typeof this._audioLoader.loadAsync === 'function'
                    ? await this._audioLoader.loadAsync(resolvedUrl)
                    : await new Promise((resolve, reject) => {
                        this._audioLoader.load(resolvedUrl, resolve, undefined, reject);
                    });
            }

            if (typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined') {
                this._audioLoader = new THREE.AudioLoader();
                return await this._audioLoader.loadAsync(resolvedUrl);
            }

            const res = await this._fetcher(resolvedUrl);
            if (!res.ok) {
                throw new Error(`AssetManager.loadAudio: Failed to fetch "${resolvedUrl}" (${res.status}).`);
            }
            return await res.arrayBuffer();
        }, options.forceReload);
    }

    /**
     * Load & cache a glTF / GLB model using Three.js GLTFLoader (lazy-imported).
     * @param {string} url
     * @param {Object} [options]
     * @returns {Promise<Object>} GLTF result ({ scene, scenes, animations, cameras, asset })
     */
    async loadModel(url, options = {}) {
        const resolvedUrl = this._resolveUrl(url);
        const key = options.key ?? resolvedUrl;

        return this._loadCached('model', key, async () => {
            if (!this._gltfLoader) {
                const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
                this._gltfLoader = new GLTFLoader();
            }
            const loader = this._gltfLoader;
            return typeof loader.loadAsync === 'function'
                ? await loader.loadAsync(resolvedUrl)
                : await new Promise((resolve, reject) => {
                    loader.load(resolvedUrl, resolve, undefined, reject);
                });
        }, options.forceReload);
    }

    /**
     * Load a glTF/GLB model and return a freshly cloned THREE.Object3D ready to add to a scene.
     * @param {string} url
     * @param {Object} [options]
     * @returns {Promise<THREE.Object3D>}
     */
    async instantiateModel(url, options = {}) {
        const gltf = await this.loadModel(url, options);
        return gltf.scene.clone(true);
    }

    /**
     * Load & cache a LuBench asset package (.luasset / .luasset.json / .luprefab.json / manifest.json).
     * Accepts either a URL string or an already-parsed manifest object.
     * @param {string|Object} urlOrManifest
     * @param {Object} [options]
     * @param {string} [options.key]
     * @param {string} [options.baseUrl]
     * @param {boolean} [options.forceReload=false]
     * @returns {Promise<import('./LuAssetLoader.js').LuAssetBundle>}
     */
    async loadLuAsset(urlOrManifest, options = {}) {
        if (typeof urlOrManifest === 'string') {
            const resolvedUrl = this._resolveUrl(urlOrManifest);
            const key = options.key ?? resolvedUrl;
            return this._loadCached('luasset', key, async () => {
                const manifest = await this.loadJSON(resolvedUrl, { forceReload: options.forceReload });
                return await parseLuAssetManifest(manifest, this, options.baseUrl ?? resolvedUrl);
            }, options.forceReload);
        }

        if (urlOrManifest && typeof urlOrManifest === 'object') {
            const key = options.key ?? urlOrManifest.name ?? `luasset_${this._cache.size + 1}`;
            return this._loadCached('luasset', key, async () => {
                return await parseLuAssetManifest(urlOrManifest, this, options.baseUrl ?? null);
            }, options.forceReload);
        }

        throw new TypeError('AssetManager.loadLuAsset: Expected a URL string or manifest object.');
    }

    /**
     * Generic load dispatcher by type ('texture'|'model'|'audio'|'json'|'text'|'luasset'|custom).
     * @param {string} type
     * @param {string|Object} urlOrData
     * @param {Object} [options]
     */
    async load(type, urlOrData, options = {}) {
        switch (type) {
            case 'texture': return this.loadTexture(urlOrData, options);
            case 'model':
            case 'gltf':
            case 'glb': return this.loadModel(urlOrData, options);
            case 'audio': return this.loadAudio(urlOrData, options);
            case 'json': return this.loadJSON(urlOrData, options);
            case 'text':
            case 'shader': return this.loadText(urlOrData, options);
            case 'luasset':
            case 'luprefab': return this.loadLuAsset(urlOrData, options);
            default: {
                const custom = this._customLoaders.get(type);
                if (!custom) {
                    throw new Error(`AssetManager.load: Unknown asset type "${type}".`);
                }
                const resolved = typeof urlOrData === 'string' ? this._resolveUrl(urlOrData) : urlOrData;
                const key = options.key ?? (typeof resolved === 'string' ? resolved : `${type}_${this._cache.size}`);
                return this._loadCached(type, key, () => custom(resolved, options), options.forceReload);
            }
        }
    }

    /**
     * Batch-preload an array of asset descriptors with progress callback & events.
     * @param {Array<{ type: string, url?: string, data?: any, key?: string, options?: Object }>} items
     * @param {(loaded: number, total: number, item: Object) => void} [onProgress]
     * @returns {Promise<Map<string, any>>}
     */
    async preload(items = [], onProgress = null) {
        const results = new Map();
        const total = items.length;
        let loaded = 0;

        await Promise.all(
            items.map(async (item) => {
                const source = item.url ?? item.data;
                const opts = { ...(item.options ?? {}), key: item.key ?? item.options?.key };
                const asset = await this.load(item.type, source, opts);
                const resultKey = item.key ?? (typeof source === 'string' ? source : item.type);
                results.set(resultKey, asset);
                loaded++;
                if (typeof onProgress === 'function') {
                    onProgress(loaded, total, item);
                }
                this.events.emit('asset:progress', loaded, total, item);
            })
        );

        return results;
    }

    _disposeAsset(asset) {
        if (!asset) return;
        if (typeof asset.dispose === 'function') {
            asset.dispose();
            return;
        }
        // Handle GLTF result object { scene }
        if (asset.scene && typeof asset.scene.traverse === 'function') {
            asset.scene.traverse((child) => {
                if (child.isMesh) {
                    child.geometry?.dispose?.();
                    if (Array.isArray(child.material)) {
                        child.material.forEach(m => m?.dispose?.());
                    } else {
                        child.material?.dispose?.();
                    }
                }
            });
        }
    }

    /**
     * Unload and dispose a single cached asset.
     * @param {string} type
     * @param {string} key
     * @returns {boolean}
     */
    unload(type, key) {
        const id = this._cacheId(type, key);
        const entry = this._cache.get(id);
        if (!entry) return false;

        this._disposeAsset(entry.asset);
        this._cache.delete(id);
        this.events.emit('asset:unloaded', type, key);
        return true;
    }

    /**
     * Clear cached assets (optionally filtered by type) and dispose GPU resources.
     * @param {string} [type]
     */
    clear(type) {
        for (const [id, entry] of [...this._cache.entries()]) {
            if (type !== undefined && entry.type !== type) continue;
            this._disposeAsset(entry.asset);
            this._cache.delete(id);
        }
    }

    getStats() {
        const byType = {};
        for (const entry of this._cache.values()) {
            byType[entry.type] = (byType[entry.type] ?? 0) + 1;
        }
        return {
            total: this._cache.size,
            pending: this._pending.size,
            byType
        };
    }

    dispose() {
        this.clear();
        this._pending.clear();
        this._customLoaders.clear();
        this.events.clear();
    }
}

export default AssetManager;

