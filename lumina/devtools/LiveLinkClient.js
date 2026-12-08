// lumina/devtools/LiveLinkClient.js
// Real-time WebSocket Live Link bridge between LuBench desktop studio and a running LuminaEngine app.
// Hot-reloads GLSL shaders, PBR materials, textures, .luasset models, transforms, and environments without reload.
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { compileLuBenchShaderGraph } from '../graphics/ShaderSystem.js';
import { parseLuAssetManifest } from '../assets/LuAssetLoader.js';

export class LiveLinkClient {
    /**
     * @param {import('../core/Engine.js').Engine} engine
     * @param {Object} [options]
     * @param {string} [options.url='ws://127.0.0.1:4820']
     * @param {boolean} [options.autoConnect=false]
     * @param {boolean} [options.autoReconnect=true]
     * @param {number} [options.reconnectDelayMs=2000]
     * @param {Function} [options.webSocketFactory] - Optional custom WebSocket constructor (useful for tests/Node)
     */
    constructor(engine, options = {}) {
        this.engine = engine;
        this.url = options.url ?? 'ws://127.0.0.1:4820';
        this.autoReconnect = options.autoReconnect ?? true;
        this.reconnectDelayMs = Math.max(options.reconnectDelayMs ?? 2000, 250);
        this._webSocketFactory = options.webSocketFactory ?? (typeof WebSocket !== 'undefined' ? (u) => new WebSocket(u) : null);

        /** @type {WebSocket|null} */
        this._ws = null;
        this._connected = false;
        this._manualDisconnect = false;
        this._reconnectTimer = null;

        /** @type {Map<string, Set<import('../core/GameObject.js').GameObject>>} */
        this._boundAssets = new Map();
        /** @type {Map<string, Set<THREE.Material>>} */
        this._boundMaterials = new Map();
        /** @type {Map<string, Function>} */
        this._customHandlers = new Map();

        this.stats = {
            messagesReceived: 0,
            updatesApplied: 0,
            lastUpdateType: null,
            lastUpdateTime: null
        };

        if (options.autoConnect) {
            this.connect();
        }
    }

    get isConnected() {
        return this._connected;
    }

    /**
     * Bind a GameObject to a LuBench assetId so `asset:update` / `material:update` patches it automatically.
     */
    bindAsset(assetId, gameObject) {
        if (!assetId || !gameObject) return this;
        let set = this._boundAssets.get(assetId);
        if (!set) {
            set = new Set();
            this._boundAssets.set(assetId, set);
        }
        set.add(gameObject);
        return this;
    }

    unbindAsset(assetId, gameObject = null) {
        if (!gameObject) {
            this._boundAssets.delete(assetId);
            return this;
        }
        this._boundAssets.get(assetId)?.delete(gameObject);
        return this;
    }

    /**
     * Bind a Material or CustomMaterial to an identifier for live shader/material updates.
     */
    bindMaterial(materialId, material) {
        if (!materialId || !material) return this;
        let set = this._boundMaterials.get(materialId);
        if (!set) {
            set = new Set();
            this._boundMaterials.set(materialId, set);
        }
        set.add(material);
        return this;
    }

    /**
     * Register a custom Live Link message handler for user-defined editor messages.
     */
    registerHandler(messageType, handler) {
        this._customHandlers.set(messageType, handler);
        return this;
    }

    connect(url = null) {
        if (url) this.url = url;
        this._manualDisconnect = false;
        this._clearReconnectTimer();

        if (!this._webSocketFactory) {
            return false;
        }
        if (this._ws && (this._ws.readyState === 0 || this._ws.readyState === 1)) {
            return true;
        }

        try {
            const ws = this._webSocketFactory(this.url);
            this._ws = ws;

            ws.onopen = () => {
                this._connected = true;
                this.send('client:hello', {
                    engine: 'LuminaEngine',
                    scene: this.engine?.activeScene?.name ?? null
                });
                this.engine?.events.emit('livelink:connected', { url: this.url });
            };

            ws.onmessage = (event) => {
                this.handleMessage(event?.data ?? event);
            };

            ws.onerror = (err) => {
                this.engine?.events.emit('livelink:error', { url: this.url, error: err });
            };

            ws.onclose = () => {
                const wasConnected = this._connected;
                this._connected = false;
                this._ws = null;
                if (wasConnected) {
                    this.engine?.events.emit('livelink:disconnected', { url: this.url });
                }
                if (this.autoReconnect && !this._manualDisconnect) {
                    this._scheduleReconnect();
                }
            };
            return true;
        } catch (err) {
            this.engine?.events.emit('livelink:error', { url: this.url, error: err });
            if (this.autoReconnect && !this._manualDisconnect) {
                this._scheduleReconnect();
            }
            return false;
        }
    }

    disconnect() {
        this._manualDisconnect = true;
        this._clearReconnectTimer();
        if (this._ws) {
            try {
                this._ws.close();
            } catch {
                // Ignore close error
            }
            this._ws = null;
        }
        this._connected = false;
        return this;
    }

    send(type, payload = {}) {
        if (!this._ws || this._ws.readyState !== 1) return false;
        try {
            this._ws.send(JSON.stringify({ type, payload, timestamp: Date.now() }));
            return true;
        } catch {
            return false;
        }
    }

    _scheduleReconnect() {
        this._clearReconnectTimer();
        this._reconnectTimer = setTimeout(() => {
            this._reconnectTimer = null;
            if (!this._manualDisconnect) {
                this.connect();
            }
        }, this.reconnectDelayMs);
    }

    _clearReconnectTimer() {
        if (this._reconnectTimer !== null) {
            clearTimeout(this._reconnectTimer);
            this._reconnectTimer = null;
        }
    }

    /**
     * Process an incoming Live Link message (JSON string or parsed object).
     * Can also be invoked directly for local simulations or automated testing.
     * @param {string|Object} rawMessage
     */
    handleMessage(rawMessage) {
        let msg;
        try {
            msg = typeof rawMessage === 'string' ? JSON.parse(rawMessage) : rawMessage;
        } catch (err) {
            this.engine?.events.emit('livelink:error', { error: err, rawMessage });
            return { ok: false, error: 'Invalid JSON message' };
        }

        if (!msg || typeof msg.type !== 'string') {
            return { ok: false, error: 'Missing message type' };
        }

        this.stats.messagesReceived++;
        const payload = msg.payload ?? {};
        this.engine?.events.emit('livelink:message', msg);

        let result = { ok: false, type: msg.type, affected: 0 };

        try {
            if (this._customHandlers.has(msg.type)) {
                const customRes = this._customHandlers.get(msg.type)(payload, this.engine);
                result = { ok: true, type: msg.type, affected: 1, result: customRes };
            } else {
                switch (msg.type) {
                    case 'shader:update':
                        result = this._applyShaderUpdate(payload);
                        break;
                    case 'material:update':
                        result = this._applyMaterialUpdate(payload);
                        break;
                    case 'transform:update':
                        result = this._applyTransformUpdate(payload);
                        break;
                    case 'asset:update':
                        result = this._applyAssetUpdate(payload);
                        break;
                    case 'environment:update':
                        result = this._applyEnvironmentUpdate(payload);
                        break;
                    case 'prefab:spawn':
                        result = this._applyPrefabSpawn(payload);
                        break;
                    default:
                        result = { ok: false, type: msg.type, error: `Unhandled LiveLink message "${msg.type}"` };
                        break;
                }
            }
        } catch (err) {
            result = { ok: false, type: msg.type, error: err?.message ?? String(err) };
            this.engine?.events.emit('livelink:error', { type: msg.type, error: err });
        }

        if (result.ok) {
            this.stats.updatesApplied++;
            this.stats.lastUpdateType = msg.type;
            this.stats.lastUpdateTime = Date.now();
            this.engine?.events.emit('livelink:applied', result);
        }

        return result;
    }

    _resolveTargetObjects(targetId) {
        const targets = new Set();
        if (targetId && this._boundAssets.has(targetId)) {
            for (const go of this._boundAssets.get(targetId)) {
                if (go && !go.destroyed) targets.add(go);
            }
        }
        if (targetId && this.engine) {
            const byName = this.engine.findByName(targetId);
            if (byName) targets.add(byName);
        }
        return [...targets];
    }

    _applyShaderUpdate(payload) {
        const materialId = payload.materialId ?? payload.shaderId ?? payload.target;
        let vertexShader = payload.vertexShader;
        let fragmentShader = payload.fragmentShader;
        let uniforms = payload.uniforms ?? null;

        if (payload.shaderGraph) {
            const compiled = compileLuBenchShaderGraph(payload.shaderGraph);
            vertexShader = vertexShader ?? compiled.vertexShader;
            fragmentShader = fragmentShader ?? compiled.fragmentShader;
            uniforms = { ...(compiled.uniforms ?? {}), ...(uniforms ?? {}) };
        }

        const matched = new Set();
        if (materialId && this._boundMaterials.has(materialId)) {
            for (const m of this._boundMaterials.get(materialId)) matched.add(m);
        }
        const namedMat = materialId ? this.engine?.shaders?._named?.get(materialId) : null;
        if (namedMat) matched.add(namedMat);
        for (const m of this.engine?.shaders?._materials ?? []) {
            if (!materialId || m.name === materialId) {
                matched.add(m);
            }
        }

        let affected = 0;
        for (const mat of matched) {
            if (typeof mat.hotReload === 'function') {
                const res = this.engine.shaders.hotReload(mat, { vertexShader, fragmentShader, uniforms });
                if (res.ok) affected++;
            }
        }
        return { ok: affected > 0, type: 'shader:update', affected };
    }

    _applyMaterialUpdate(payload) {
        const targetId = payload.target ?? payload.assetId ?? payload.materialId;
        const props = payload.properties ?? payload;
        const mats = new Set();

        if (targetId && this._boundMaterials.has(targetId)) {
            for (const m of this._boundMaterials.get(targetId)) mats.add(m);
        }
        for (const go of this._resolveTargetObjects(targetId)) {
            go.transform.traverse((obj) => {
                if (obj.isMesh && obj.material) {
                    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
                    for (const m of list) mats.add(m);
                }
            });
        }

        let affected = 0;
        for (const mat of mats) {
            if (props.color !== undefined && mat.color) mat.color.set(props.color);
            if (props.emissive !== undefined && mat.emissive) mat.emissive.set(props.emissive);
            if (props.emissiveIntensity !== undefined && 'emissiveIntensity' in mat) mat.emissiveIntensity = props.emissiveIntensity;
            if (props.roughness !== undefined && 'roughness' in mat) mat.roughness = props.roughness;
            if (props.metalness !== undefined && 'metalness' in mat) mat.metalness = props.metalness;
            if (props.opacity !== undefined) {
                mat.opacity = props.opacity;
                if (props.opacity < 1) mat.transparent = true;
            }
            if (props.wireframe !== undefined) mat.wireframe = Boolean(props.wireframe);
            mat.needsUpdate = true;
            affected++;
        }

        return { ok: affected > 0, type: 'material:update', affected };
    }

    _applyTransformUpdate(payload) {
        const targetId = payload.target ?? payload.assetId ?? payload.name;
        const objects = this._resolveTargetObjects(targetId);
        let affected = 0;

        for (const go of objects) {
            if (Array.isArray(payload.position)) {
                go.transform.position.set(payload.position[0], payload.position[1], payload.position[2]);
            }
            if (Array.isArray(payload.rotation)) {
                go.transform.rotation.set(payload.rotation[0], payload.rotation[1], payload.rotation[2]);
            }
            if (Array.isArray(payload.scale)) {
                go.transform.scale.set(payload.scale[0], payload.scale[1], payload.scale[2]);
            }
            affected++;
        }
        return { ok: affected > 0, type: 'transform:update', affected };
    }

    _applyAssetUpdate(payload) {
        const assetId = payload.assetId ?? payload.target;
        const assetData = payload.asset ?? payload.data;
        if (!assetData || !this.engine?.activeScene) {
            return { ok: false, type: 'asset:update', affected: 0, error: 'Missing asset data or active scene' };
        }

        const targets = this._resolveTargetObjects(assetId);
        const buildReplacement = (desiredName) => {
            // Fast synchronous path for Lumina .luprefab / serialized GameObject payloads
            if (assetData.format === 'lumina-prefab' || assetData.root || Array.isArray(assetData.meshes)) {
                const go = this.engine.prefabs.deserializeGameObject(assetData.root ?? assetData, { name: desiredName });
                return Promise.resolve(go);
            }
            // Native LuBench .luasset.json bundle path
            return parseLuAssetManifest(assetData, this.engine?.assets ?? null).then((bundle) => {
                const inst = bundle.instantiate({ target: null });
                const root = inst.gameObjects[0] ?? null;
                if (root && desiredName) root.name = desiredName;
                return root;
            });
        };

        const applySwap = (replacement, oldGo) => {
            if (!replacement) return 0;
            const scene = oldGo?.scene ?? this.engine.activeScene;
            if (oldGo) {
                replacement.transform.position.copy(oldGo.transform.position);
                replacement.transform.rotation.copy(oldGo.transform.rotation);
                replacement.transform.scale.copy(oldGo.transform.scale);
                scene.removeGameObject(oldGo);
                if (assetId) this.unbindAsset(assetId, oldGo);
            }
            scene.addGameObject(replacement);
            if (assetId) this.bindAsset(assetId, replacement);
            return 1;
        };

        // Synchronous fast-path for .luprefab / serialized objects so handleMessage returns immediately
        if (assetData.format === 'lumina-prefab' || assetData.root || Array.isArray(assetData.meshes)) {
            if (targets.length === 0) {
                const go = this.engine.prefabs.deserializeGameObject(assetData.root ?? assetData, {
                    name: assetId ?? assetData.name ?? 'LiveAsset'
                });
                applySwap(go, null);
                return { ok: true, type: 'asset:update', affected: 1 };
            }
            let affected = 0;
            for (const oldGo of targets) {
                const replacement = this.engine.prefabs.deserializeGameObject(assetData.root ?? assetData, {
                    name: oldGo.name
                });
                affected += applySwap(replacement, oldGo);
            }
            return { ok: affected > 0, type: 'asset:update', affected };
        }

        // Async LuBench .luasset bundle swap
        const promise = (async () => {
            let affected = 0;
            if (targets.length === 0) {
                const go = await buildReplacement(assetId ?? assetData.name ?? 'LuAsset');
                affected += applySwap(go, null);
            } else {
                for (const oldGo of targets) {
                    const go = await buildReplacement(oldGo.name);
                    affected += applySwap(go, oldGo);
                }
            }
            return affected;
        })();

        return { ok: true, type: 'asset:update', affected: Math.max(targets.length, 1), promise };
    }

    _applyEnvironmentUpdate(payload) {
        const scene = this.engine?.activeScene;
        if (!scene) return { ok: false, type: 'environment:update', affected: 0 };

        if (payload.preset) {
            this.engine.environment.applyPreset(scene, payload.preset);
        }
        if (payload.exposure !== undefined && this.engine.renderer?.renderer) {
            this.engine.renderer.renderer.toneMappingExposure = payload.exposure;
        }
        if (payload.background !== undefined) {
            scene.setBackground(payload.background);
        }
        if (payload.fog !== undefined) {
            scene.setFog(payload.fog);
        }
        return { ok: true, type: 'environment:update', affected: 1 };
    }

    _applyPrefabSpawn(payload) {
        if (!this.engine?.prefabs) {
            return { ok: false, type: 'prefab:spawn', affected: 0 };
        }
        const source = payload.prefab ?? payload.name;
        const go = this.engine.prefabs.instantiate(source, payload.overrides ?? {}, this.engine.activeScene);
        if (payload.assetId) this.bindAsset(payload.assetId, go);
        return { ok: true, type: 'prefab:spawn', affected: 1, name: go.name };
    }

    dispose() {
        this.disconnect();
        this._boundAssets.clear();
        this._boundMaterials.clear();
        this._customHandlers.clear();
    }
}

export default LiveLinkClient;
