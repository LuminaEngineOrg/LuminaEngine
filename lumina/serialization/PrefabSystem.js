// lumina/serialization/PrefabSystem.js
// Prefab & Scene JSON serialization (.luprefab / .luscene)
// Supports full GameObject hierarchy, transforms, primitive meshes + PBR materials,
// built-in physics/camera/audio/particle/animation components, and extensible user component registry.
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { GameObject } from '../core/GameObject.js';
import { Scene } from '../core/Scene.js';
import { BoxCollider, SphereCollider, CapsuleCollider } from '../physics/Colliders.js';
import { RigidBody } from '../physics/RigidBody.js';
import { CameraComponent } from '../graphics/CameraComponent.js';
import { AudioSourceComponent } from '../audio/AudioEngine.js';
import { ParticleSystem } from '../effects/ParticleSystem.js';
import { AnimationComponent } from '../animation/AnimationComponent.js';

function vec3ToArray(v) {
    return [v.x, v.y, v.z];
}

function eulerToArray(e) {
    return [e.x, e.y, e.z];
}

function applyVec3(target, arrOrVec) {
    if (!arrOrVec) return;
    if (Array.isArray(arrOrVec)) {
        target.set(arrOrVec[0] ?? 0, arrOrVec[1] ?? 0, arrOrVec[2] ?? 0);
    } else if (typeof arrOrVec === 'object') {
        target.set(arrOrVec.x ?? 0, arrOrVec.y ?? 0, arrOrVec.z ?? 0);
    }
}

function serializeGeometry(geo) {
    if (!geo) return null;
    const p = geo.parameters ?? {};
    switch (geo.type) {
        case 'BoxGeometry':
            return { type: 'box', width: p.width ?? 1, height: p.height ?? 1, depth: p.depth ?? 1 };
        case 'SphereGeometry':
            return { type: 'sphere', radius: p.radius ?? 0.5, widthSegments: p.widthSegments ?? 20, heightSegments: p.heightSegments ?? 14 };
        case 'CapsuleGeometry':
            return { type: 'capsule', radius: p.radius ?? 0.4, length: p.length ?? 1.0, capSegments: p.capSegments ?? 8, radialSegments: p.radialSegments ?? 16 };
        case 'CylinderGeometry':
            return { type: 'cylinder', radiusTop: p.radiusTop ?? 0.5, radiusBottom: p.radiusBottom ?? 0.5, height: p.height ?? 1, radialSegments: p.radialSegments ?? 18 };
        case 'ConeGeometry':
            return { type: 'cone', radius: p.radius ?? 0.5, height: p.height ?? 1, radialSegments: p.radialSegments ?? 18 };
        case 'PlaneGeometry':
            return { type: 'plane', width: p.width ?? 1, height: p.height ?? 1 };
        case 'TorusGeometry':
            return { type: 'torus', radius: p.radius ?? 0.5, tube: p.tube ?? 0.15, radialSegments: p.radialSegments ?? 12, tubularSegments: p.tubularSegments ?? 24 };
        default:
            return null;
    }
}

function deserializeGeometry(data) {
    if (!data) return null;
    switch (data.type) {
        case 'box':
            return new THREE.BoxGeometry(data.width ?? 1, data.height ?? 1, data.depth ?? 1);
        case 'sphere':
            return new THREE.SphereGeometry(data.radius ?? 0.5, data.widthSegments ?? 20, data.heightSegments ?? 14);
        case 'capsule':
            return new THREE.CapsuleGeometry(data.radius ?? 0.4, data.length ?? 1.0, data.capSegments ?? 8, data.radialSegments ?? 16);
        case 'cylinder':
            return new THREE.CylinderGeometry(data.radiusTop ?? 0.5, data.radiusBottom ?? 0.5, data.height ?? 1, data.radialSegments ?? 18);
        case 'cone':
            return new THREE.ConeGeometry(data.radius ?? 0.5, data.height ?? 1, data.radialSegments ?? 18);
        case 'plane':
            return new THREE.PlaneGeometry(data.width ?? 1, data.height ?? 1);
        case 'torus':
            return new THREE.TorusGeometry(data.radius ?? 0.5, data.tube ?? 0.15, data.radialSegments ?? 12, data.tubularSegments ?? 24);
        default:
            return new THREE.BoxGeometry(1, 1, 1);
    }
}

function serializeMaterial(mat) {
    if (!mat) return null;
    const out = {
        type: mat.type === 'MeshBasicMaterial' ? 'basic' : 'standard',
        color: mat.color ? `#${mat.color.getHexString()}` : '#ffffff',
        transparent: Boolean(mat.transparent),
        opacity: mat.opacity ?? 1,
        wireframe: Boolean(mat.wireframe)
    };
    if (mat.type !== 'MeshBasicMaterial') {
        out.roughness = mat.roughness ?? 0.5;
        out.metalness = mat.metalness ?? 0.0;
        if (mat.emissive) {
            out.emissive = `#${mat.emissive.getHexString()}`;
            out.emissiveIntensity = mat.emissiveIntensity ?? 1.0;
        }
    }
    return out;
}

function deserializeMaterial(data) {
    if (!data) return new THREE.MeshStandardMaterial({ color: 0xffffff });
    if (data.type === 'basic') {
        return new THREE.MeshBasicMaterial({
            color: data.color ?? '#ffffff',
            transparent: Boolean(data.transparent),
            opacity: data.opacity ?? 1,
            wireframe: Boolean(data.wireframe)
        });
    }
    return new THREE.MeshStandardMaterial({
        color: data.color ?? '#ffffff',
        roughness: data.roughness ?? 0.5,
        metalness: data.metalness ?? 0.0,
        emissive: data.emissive ?? '#000000',
        emissiveIntensity: data.emissiveIntensity ?? 1.0,
        transparent: Boolean(data.transparent),
        opacity: data.opacity ?? 1,
        wireframe: Boolean(data.wireframe)
    });
}

function createDefaultRegistry() {
    /** @type {Map<string, { cls: Function, serialize: Function, deserialize: Function }>} */
    const byName = new Map();
    /** @type {Map<Function, string>} */
    const byClass = new Map();

    const register = (typeName, cls, handlers) => {
        byName.set(typeName, { cls, ...handlers });
        byClass.set(cls, typeName);
    };

    register('BoxCollider', BoxCollider, {
        serialize: (c) => ({
            size: vec3ToArray(c.size),
            offset: vec3ToArray(c.offset),
            isTrigger: c.isTrigger,
            layer: c.layer,
            collisionMask: c.collisionMask
        }),
        deserialize: (go, d) => go.addComponent(
            BoxCollider,
            new THREE.Vector3(...(d.size ?? [1, 1, 1])),
            new THREE.Vector3(...(d.offset ?? [0, 0, 0])),
            { isTrigger: d.isTrigger, layer: d.layer, collisionMask: d.collisionMask }
        )
    });

    register('SphereCollider', SphereCollider, {
        serialize: (c) => ({
            radius: c.radius,
            offset: vec3ToArray(c.offset),
            isTrigger: c.isTrigger,
            layer: c.layer,
            collisionMask: c.collisionMask
        }),
        deserialize: (go, d) => go.addComponent(
            SphereCollider,
            d.radius ?? 0.5,
            new THREE.Vector3(...(d.offset ?? [0, 0, 0])),
            { isTrigger: d.isTrigger, layer: d.layer, collisionMask: d.collisionMask }
        )
    });

    register('CapsuleCollider', CapsuleCollider, {
        serialize: (c) => ({
            radius: c.radius,
            height: c.height,
            offset: vec3ToArray(c.offset),
            stepHeight: c.stepHeight,
            isTrigger: c.isTrigger,
            layer: c.layer,
            collisionMask: c.collisionMask
        }),
        deserialize: (go, d) => go.addComponent(
            CapsuleCollider,
            d.radius ?? 0.4,
            d.height ?? 1.8,
            new THREE.Vector3(...(d.offset ?? [0, 0, 0])),
            { stepHeight: d.stepHeight, isTrigger: d.isTrigger, layer: d.layer, collisionMask: d.collisionMask }
        )
    });

    register('RigidBody', RigidBody, {
        serialize: (c) => ({
            bodyType: c.bodyType,
            mass: c.mass,
            useGravity: c.useGravity,
            restitution: c.restitution,
            friction: c.friction,
            linearDamping: c.linearDamping,
            angularDamping: c.angularDamping,
            lockRotation: c.lockRotation
        }),
        deserialize: (go, d) => go.addComponent(RigidBody, d)
    });

    register('CameraComponent', CameraComponent, {
        serialize: (c) => ({
            projection: c.projection,
            fov: c.fov,
            near: c.near,
            far: c.far,
            orthoSize: c.orthoSize,
            isMain: c.isMain
        }),
        deserialize: (go, d) => go.addComponent(CameraComponent, d)
    });

    register('AudioSourceComponent', AudioSourceComponent, {
        serialize: (c) => ({
            sound: typeof c.sound === 'string' ? c.sound : null,
            bus: c.bus,
            spatial: c.spatial,
            volume: c.volume,
            loop: c.loop,
            autoPlay: c.autoPlay,
            playbackRate: c.playbackRate,
            refDistance: c.refDistance,
            maxDistance: c.maxDistance,
            rolloffFactor: c.rolloffFactor,
            distanceModel: c.distanceModel
        }),
        deserialize: (go, d) => go.addComponent(AudioSourceComponent, d)
    });

    register('ParticleSystem', ParticleSystem, {
        serialize: (c) => ({
            preset: c.presetName ?? undefined,
            maxParticles: c.maxParticles,
            rate: c.rate,
            lifetime: c.lifetime,
            speed: c.speed,
            startSize: c.startSize,
            sizeOverLifetime: Array.isArray(c.sizeOverLifetime) ? c.sizeOverLifetime : undefined,
            colorOverLifetime: c.colorOverLifetime.map(s => ({
                t: s.t,
                color: `#${s._color.getHexString()}`,
                alpha: s.alpha
            })),
            shape: c.shape,
            shapeRadius: c.shapeRadius,
            coneAngle: c.coneAngle,
            gravity: vec3ToArray(c.gravity),
            drag: c.drag,
            worldSpace: c.worldSpace,
            blending: c.blendingMode,
            geometryType: c.geometryType,
            autoStart: c.emitting
        }),
        deserialize: (go, d) => go.addComponent(ParticleSystem, d)
    });

    register('AnimationComponent', AnimationComponent, {
        serialize: (c) => ({
            autoPlay: c.autoPlay,
            timeScale: c.timeScale,
            useUnscaledTime: c.useUnscaledTime
        }),
        deserialize: (go, d) => go.addComponent(AnimationComponent, d)
    });

    return { byName, byClass, register };
}

/**
 * Reusable Prefab asset (.luprefab / .luprefab.json) holding a serialized GameObject tree.
 */
export class Prefab {
    /**
     * @param {Object} data - Serialized prefab document
     * @param {Object} [registry]
     */
    constructor(data, registry = null) {
        if (!data || !data.root) {
            throw new Error('Prefab: invalid prefab definition (missing root).');
        }
        this.format = data.format ?? 'lumina-prefab';
        this.version = data.version ?? '1.0';
        this.name = data.name ?? data.root.name ?? 'Prefab';
        this.root = structuredClone(data.root);
        this._registry = registry ?? createDefaultRegistry();
    }

    /**
     * Instantiate a live GameObject subtree from this prefab with optional overrides.
     * @param {Object} [overrides]
     * @param {string} [overrides.name]
     * @param {string} [overrides.tag]
     * @param {number[]|THREE.Vector3} [overrides.position]
     * @param {number[]|THREE.Euler} [overrides.rotation]
     * @param {number[]|THREE.Vector3} [overrides.scale]
     * @param {Record<string, Object>} [overrides.components] - Per-component property patches keyed by component type name
     */
    instantiate(overrides = {}) {
        return SceneSerializer.deserializeGameObject(this.root, overrides, this._registry);
    }

    toJSON() {
        return {
            format: this.format,
            version: this.version,
            name: this.name,
            root: structuredClone(this.root)
        };
    }

    stringify(indent = 2) {
        return JSON.stringify(this.toJSON(), null, indent);
    }

    static fromGameObject(gameObject, name = null, registry = null) {
        const reg = registry ?? createDefaultRegistry();
        const root = SceneSerializer.serializeGameObject(gameObject, reg);
        return new Prefab({
            format: 'lumina-prefab',
            version: '1.0',
            name: name ?? gameObject.name,
            root
        }, reg);
    }

    static parse(jsonOrString, registry = null) {
        const raw = typeof jsonOrString === 'string' ? JSON.parse(jsonOrString) : jsonOrString;
        // Accept raw serialized GameObject as shorthand
        if (raw && !raw.root && raw.transform) {
            return new Prefab({ format: 'lumina-prefab', version: '1.0', name: raw.name ?? 'Prefab', root: raw }, registry);
        }
        return new Prefab(raw, registry);
    }
}

/**
 * Stateless serializer for GameObjects (.luprefab) and full Scenes (.luscene).
 */
export const SceneSerializer = {
    serializeGameObject(gameObject, registry = null) {
        const reg = registry ?? createDefaultRegistry();

        // Collect direct primitive THREE.Mesh children (not belonging to child GameObjects or InstancedMesh)
        const childTransforms = new Set(gameObject.children.map(c => c.transform));
        const meshes = [];
        for (const obj of gameObject.transform.children) {
            if (childTransforms.has(obj)) continue;
            if (obj.isMesh && !obj.isInstancedMesh) {
                const geoData = serializeGeometry(obj.geometry);
                if (!geoData) continue;
                meshes.push({
                    name: obj.name || undefined,
                    geometry: geoData,
                    material: serializeMaterial(obj.material),
                    position: vec3ToArray(obj.position),
                    rotation: eulerToArray(obj.rotation),
                    scale: vec3ToArray(obj.scale),
                    castShadow: Boolean(obj.castShadow),
                    receiveShadow: Boolean(obj.receiveShadow)
                });
            }
        }

        // Collect registered components
        const components = [];
        for (const comp of gameObject.components) {
            const typeName = reg.byClass.get(comp.constructor);
            if (!typeName) continue;
            const entry = reg.byName.get(typeName);
            const data = entry.serialize ? entry.serialize(comp) : {};
            components.push({
                type: typeName,
                enabled: comp.enabled,
                data
            });
        }

        return {
            name: gameObject.name,
            tag: gameObject.tag,
            active: gameObject.active,
            transform: {
                position: vec3ToArray(gameObject.transform.position),
                rotation: eulerToArray(gameObject.transform.rotation),
                scale: vec3ToArray(gameObject.transform.scale)
            },
            meshes,
            components,
            children: gameObject.children.map(child => SceneSerializer.serializeGameObject(child, reg))
        };
    },

    deserializeGameObject(data, overrides = {}, registry = null) {
        const reg = registry ?? createDefaultRegistry();
        const go = new GameObject(
            overrides.name ?? data.name ?? 'GameObject',
            overrides.tag ?? data.tag ?? 'default'
        );
        if (data.active === false) {
            go.setActive(false);
        }

        if (data.transform) {
            applyVec3(go.transform.position, data.transform.position);
            if (Array.isArray(data.transform.rotation)) {
                go.transform.rotation.set(
                    data.transform.rotation[0] ?? 0,
                    data.transform.rotation[1] ?? 0,
                    data.transform.rotation[2] ?? 0
                );
            }
            applyVec3(go.transform.scale, data.transform.scale);
        }

        if (overrides.position) applyVec3(go.transform.position, overrides.position);
        if (overrides.rotation) {
            if (Array.isArray(overrides.rotation)) {
                go.transform.rotation.set(overrides.rotation[0] ?? 0, overrides.rotation[1] ?? 0, overrides.rotation[2] ?? 0);
            } else {
                go.transform.rotation.copy(overrides.rotation);
            }
        }
        if (overrides.scale) applyVec3(go.transform.scale, overrides.scale);

        // Recreate primitive meshes
        if (Array.isArray(data.meshes)) {
            for (const m of data.meshes) {
                const geo = deserializeGeometry(m.geometry);
                const mat = deserializeMaterial(m.material);
                const mesh = new THREE.Mesh(geo, mat);
                if (m.name) mesh.name = m.name;
                if (m.position) applyVec3(mesh.position, m.position);
                if (Array.isArray(m.rotation)) mesh.rotation.set(m.rotation[0] ?? 0, m.rotation[1] ?? 0, m.rotation[2] ?? 0);
                if (m.scale) applyVec3(mesh.scale, m.scale);
                mesh.castShadow = Boolean(m.castShadow);
                mesh.receiveShadow = Boolean(m.receiveShadow);
                go.transform.add(mesh);
            }
        }

        // Recreate components (colliders before RigidBody for clean auto-wiring)
        if (Array.isArray(data.components)) {
            const ordered = [...data.components].sort((a, b) => {
                const pa = a.type === 'RigidBody' ? 1 : 0;
                const pb = b.type === 'RigidBody' ? 1 : 0;
                return pa - pb;
            });
            for (const c of ordered) {
                const entry = reg.byName.get(c.type);
                if (!entry) continue;
                const patch = overrides.components?.[c.type] ?? null;
                const mergedData = patch ? { ...(c.data ?? {}), ...patch } : (c.data ?? {});
                const instance = entry.deserialize
                    ? entry.deserialize(go, mergedData)
                    : go.addComponent(entry.cls, mergedData);
                if (instance && c.enabled === false) {
                    instance.enabled = false;
                }
            }
        }

        // Recursively attach child GameObjects
        if (Array.isArray(data.children)) {
            for (const childData of data.children) {
                const childGo = SceneSerializer.deserializeGameObject(childData, {}, reg);
                go.addChild(childGo);
            }
        }

        return go;
    },

    /**
     * Serialize a complete Scene into a `.luscene` JSON object.
     * @param {Scene} scene
     * @param {Object} [registry]
     */
    serializeScene(scene, registry = null) {
        const reg = registry ?? createDefaultRegistry();
        const roots = scene.gameObjects.filter(go => !go.parent);

        let background = null;
        if (scene.threeScene?.background?.isColor) {
            background = `#${scene.threeScene.background.getHexString()}`;
        }

        let fog = null;
        const f = scene.threeScene?.fog;
        if (f?.isFog) {
            fog = { type: 'linear', color: `#${f.color.getHexString()}`, near: f.near, far: f.far };
        } else if (f?.isFogExp2) {
            fog = { type: 'exp2', color: `#${f.color.getHexString()}`, density: f.density };
        }

        return {
            format: 'lumina-scene',
            version: '1.0',
            name: scene.name,
            background,
            fog,
            gameObjects: roots.map(go => SceneSerializer.serializeGameObject(go, reg))
        };
    },

    /**
     * Deserialize a `.luscene` JSON object or string into a new Scene instance.
     * @param {Object|string} jsonOrString
     * @param {Object} [options]
     * @param {Object} [registry]
     */
    deserializeScene(jsonOrString, options = {}, registry = null) {
        const reg = registry ?? createDefaultRegistry();
        const data = typeof jsonOrString === 'string' ? JSON.parse(jsonOrString) : jsonOrString;
        if (!data || !Array.isArray(data.gameObjects)) {
            throw new Error('SceneSerializer.deserializeScene: Invalid .luscene document.');
        }

        const scene = new Scene(options.name ?? data.name ?? 'DeserializedScene');

        if (data.background) {
            scene.setBackground(data.background);
        }
        if (data.fog) {
            scene.setFog(data.fog);
        }

        for (const rootData of data.gameObjects) {
            const go = SceneSerializer.deserializeGameObject(rootData, {}, reg);
            scene.addGameObject(go);
        }

        return scene;
    }
};

/**
 * Engine-level manager for registering custom serializable components,
 * storing named Prefabs (.luprefab), and serializing/loading Scenes (.luscene).
 */
export class PrefabSystem {
    /**
     * @param {import('../core/Engine.js').Engine|null} [engine=null]
     */
    constructor(engine = null) {
        this.engine = engine;
        this._registry = createDefaultRegistry();
        /** @type {Map<string, Prefab>} */
        this._prefabs = new Map();
    }

    /**
     * Register a custom user Component class so it is preserved in .luprefab and .luscene files.
     */
    registerComponent(typeName, ComponentClass, handlers = {}) {
        this._registry.register(typeName, ComponentClass, handlers);
        return this;
    }

    /**
     * Create and register a named Prefab from a GameObject, Prefab instance, or JSON (.luprefab).
     */
    registerPrefab(name, source) {
        let prefab;
        if (source instanceof Prefab) {
            prefab = source;
        } else if (source instanceof GameObject) {
            prefab = Prefab.fromGameObject(source, name, this._registry);
        } else {
            prefab = Prefab.parse(source, this._registry);
            if (name) prefab.name = name;
        }
        const key = name || prefab.name;
        this._prefabs.set(key, prefab);
        return prefab;
    }

    getPrefab(name) {
        return this._prefabs.get(name) ?? null;
    }

    hasPrefab(name) {
        return this._prefabs.has(name);
    }

    getPrefabNames() {
        return [...this._prefabs.keys()];
    }

    removePrefab(name) {
        return this._prefabs.delete(name);
    }

    /**
     * Save a live GameObject as a Prefab (and register it under `name`).
     */
    createPrefab(gameObject, name = null) {
        const prefab = Prefab.fromGameObject(gameObject, name, this._registry);
        this._prefabs.set(prefab.name, prefab);
        return prefab;
    }

    /**
     * Instantiate a registered prefab by name (or a Prefab/JSON directly) and optionally add it to a Scene.
     */
    instantiate(nameOrPrefab, overrides = {}, targetScene = null) {
        const prefab = typeof nameOrPrefab === 'string'
            ? this._prefabs.get(nameOrPrefab)
            : (nameOrPrefab instanceof Prefab ? nameOrPrefab : Prefab.parse(nameOrPrefab, this._registry));

        if (!prefab) {
            throw new Error(`PrefabSystem.instantiate: Prefab "${nameOrPrefab}" is not registered.`);
        }

        const go = prefab.instantiate(overrides);
        const scene = targetScene === false ? null : (targetScene ?? this.engine?.activeScene ?? null);
        if (scene) {
            scene.addGameObject(go);
        }
        return go;
    }

    serializeGameObject(gameObject) {
        return SceneSerializer.serializeGameObject(gameObject, this._registry);
    }

    deserializeGameObject(data, overrides = {}) {
        return SceneSerializer.deserializeGameObject(data, overrides, this._registry);
    }

    serializeScene(scene = null) {
        const target = scene ?? this.engine?.activeScene;
        if (!target) throw new Error('PrefabSystem.serializeScene: No scene provided or active.');
        return SceneSerializer.serializeScene(target, this._registry);
    }

    stringifyScene(scene = null, indent = 2) {
        return JSON.stringify(this.serializeScene(scene), null, indent);
    }

    deserializeScene(jsonOrString, options = {}) {
        return SceneSerializer.deserializeScene(jsonOrString, options, this._registry);
    }
}

export default PrefabSystem;
