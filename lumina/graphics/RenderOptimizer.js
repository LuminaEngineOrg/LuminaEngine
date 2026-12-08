// lumina/graphics/RenderOptimizer.js
// Rendering optimization toolkit for LuminaEngine v2.0:
// - LODComponent (distance-based Level of Detail switching with hysteresis & cullDistance)
// - InstanceBatcher (automatic InstancedMesh merging to cut draw calls)
// - CullHintComponent (frustum culling toggle, distance culling, screen-size & occlusion hints)
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { Component } from '../core/Component.js';
import { RigidBody } from '../physics/RigidBody.js';

/**
 * Distance-based Level of Detail component.
 * Automatically switches visible child meshes according to distance from the active camera.
 */
export class LODComponent extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {Array<{ distance: number, object: THREE.Object3D }>} [options.levels]
     * @param {number} [options.cullDistance=Infinity] - Hide all levels beyond this distance
     * @param {number} [options.hysteresis=0.05] - Fractional hysteresis margin to prevent boundary flicker
     * @param {boolean} [options.autoAttach=true] - Automatically attach level Object3Ds to gameObject.transform
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        /** @type {Array<{ distance: number, object: THREE.Object3D }>} */
        this.levels = [];
        this.cullDistance = options.cullDistance ?? Infinity;
        this.hysteresis = Math.max(0, Math.min(0.4, options.hysteresis ?? 0.05));
        this.autoAttach = options.autoAttach ?? true;
        /** @type {number|null} */
        this.forcedLevel = null;

        this._currentLevel = -1;
        this._worldPos = new THREE.Vector3();
        this._camPos = new THREE.Vector3();

        if (Array.isArray(options.levels)) {
            for (const lvl of options.levels) {
                this.addLevel(lvl.distance, lvl.object);
            }
        }
    }

    get currentLevel() {
        return this._currentLevel;
    }

    /**
     * Register a LOD level active starting at `distance` (meters from camera).
     * @param {number} distance
     * @param {THREE.Object3D} object
     */
    addLevel(distance, object) {
        if (!object) throw new TypeError('LODComponent.addLevel: object is required.');
        const entry = { distance: Math.max(0, distance), object };
        this.levels.push(entry);
        this.levels.sort((a, b) => a.distance - b.distance);

        if (this.autoAttach && this.gameObject && object.parent !== this.gameObject.transform) {
            this.gameObject.transform.add(object);
        }
        if (this._currentLevel === -1) {
            this._applyLevel(0);
        } else {
            this._applyLevel(this._currentLevel);
        }
        return this;
    }

    setForcedLevel(levelIndex) {
        this.forcedLevel = levelIndex === null || levelIndex === undefined ? null : Math.floor(levelIndex);
        if (this.forcedLevel !== null) {
            const clamped = Math.max(-1, Math.min(this.levels.length - 1, this.forcedLevel));
            this._applyLevel(clamped);
        }
        return this;
    }

    _applyLevel(nextLevel) {
        const prev = this._currentLevel;
        this._currentLevel = nextLevel;
        for (let i = 0; i < this.levels.length; i++) {
            this.levels[i].object.visible = (i === nextLevel);
        }
        if (prev !== nextLevel && prev !== -1) {
            this.gameObject?.emit('lod:change', {
                from: prev,
                to: nextLevel,
                gameObject: this.gameObject,
                component: this
            });
        }
    }

    /**
     * Evaluate LOD level against a specific world camera position.
     * @param {THREE.Vector3} cameraWorldPos
     */
    evaluateForCamera(cameraWorldPos) {
        if (this.levels.length === 0) return -1;
        if (this.forcedLevel !== null) {
            const clamped = Math.max(-1, Math.min(this.levels.length - 1, this.forcedLevel));
            if (clamped !== this._currentLevel) this._applyLevel(clamped);
            return this._currentLevel;
        }

        this.gameObject.transform.updateWorldMatrix(true, false);
        this.gameObject.transform.getWorldPosition(this._worldPos);
        const dist = this._worldPos.distanceTo(cameraWorldPos);

        if (dist > this.cullDistance) {
            this._applyLevel(-1);
            return -1;
        }

        let target = 0;
        for (let i = 0; i < this.levels.length; i++) {
            let threshold = this.levels[i].distance;
            if (this._currentLevel === i && threshold > 0) {
                // Apply slight hysteresis when stepping back up to a higher-detail level
                threshold *= (1 - this.hysteresis);
            }
            if (dist >= threshold) {
                target = i;
            }
        }

        if (target !== this._currentLevel) {
            this._applyLevel(target);
        }
        return this._currentLevel;
    }

    lateUpdate() {
        const cam = this.engine?.getActiveThreeCamera();
        if (!cam) return;
        cam.updateWorldMatrix(true, false);
        cam.getWorldPosition(this._camPos);
        this.evaluateForCamera(this._camPos);
    }
}

/**
 * Automatic static mesh batcher that merges repeated meshes sharing the same Geometry + Material
 * into GPU-friendly THREE.InstancedMesh objects (reducing draw calls from N to 1).
 */
export class InstanceBatcher {
    constructor() {
        /** @type {Array<{ instancedMesh: THREE.InstancedMesh, originals: THREE.Mesh[], threeScene: THREE.Scene }>} */
        this._batches = [];
    }

    get batchCount() {
        return this._batches.length;
    }

    /**
     * Scan a Lumina Scene and merge eligible static meshes into InstancedMeshes.
     * @param {import('../core/Scene.js').Scene} scene
     * @param {Object} [options]
     * @param {number} [options.minCount=2] - Minimum identical meshes required to form a batch
     * @param {boolean} [options.includeDynamic=false] - Whether to include GameObjects with dynamic RigidBodies
     * @param {string|null} [options.tagFilter=null] - Restrict batching to GameObjects with this tag
     */
    batchScene(scene, options = {}) {
        if (!scene?.threeScene) {
            throw new TypeError('InstanceBatcher.batchScene: Valid Scene is required.');
        }

        const minCount = Math.max(Math.floor(options.minCount ?? 2), 2);
        const includeDynamic = Boolean(options.includeDynamic ?? false);
        const tagFilter = options.tagFilter ?? null;

        /** @type {Map<string, { geometry: THREE.BufferGeometry, material: THREE.Material, meshes: THREE.Mesh[] }>} */
        const groups = new Map();

        for (const go of scene.gameObjects) {
            if (!go.active) continue;
            if (tagFilter && go.tag !== tagFilter) continue;

            if (!includeDynamic) {
                const rb = go.getComponent(RigidBody);
                if (rb && rb.bodyType !== 'static') continue;
                // Skip LOD objects because they toggle visibility dynamically
                if (go.getComponent(LODComponent)) continue;
            }

            go.transform.updateWorldMatrix(true, true);
            go.transform.traverse((obj) => {
                if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
                if (!obj.visible || obj.userData?.noBatch) return;
                if (!obj.geometry || !obj.material || Array.isArray(obj.material)) return;

                const key = `${obj.geometry.uuid}::${obj.material.uuid}`;
                let bucket = groups.get(key);
                if (!bucket) {
                    bucket = { geometry: obj.geometry, material: obj.material, meshes: [] };
                    groups.set(key, bucket);
                }
                bucket.meshes.push(obj);
            });
        }

        let batchesCreated = 0;
        let meshesMerged = 0;
        const created = [];

        for (const bucket of groups.values()) {
            const count = bucket.meshes.length;
            if (count < minCount) continue;

            const instanced = new THREE.InstancedMesh(bucket.geometry, bucket.material, count);
            instanced.name = `InstancedBatch_${this._batches.length}`;
            instanced.castShadow = bucket.meshes.some(m => m.castShadow);
            instanced.receiveShadow = bucket.meshes.some(m => m.receiveShadow);

            for (let i = 0; i < count; i++) {
                const mesh = bucket.meshes[i];
                mesh.updateWorldMatrix(true, false);
                instanced.setMatrixAt(i, mesh.matrixWorld);
                mesh.visible = false;
            }
            instanced.instanceMatrix.needsUpdate = true;
            instanced.computeBoundingSphere();

            scene.threeScene.add(instanced);
            const record = { instancedMesh: instanced, originals: bucket.meshes, threeScene: scene.threeScene };
            this._batches.push(record);
            created.push(instanced);

            batchesCreated++;
            meshesMerged += count;
        }

        return {
            batchesCreated,
            meshesMerged,
            drawCallsSaved: Math.max(0, meshesMerged - batchesCreated),
            batches: created
        };
    }

    /**
     * Restore original meshes to visible and remove all created InstancedMeshes.
     */
    unbatch() {
        for (const batch of this._batches) {
            if (batch.instancedMesh.parent) {
                batch.instancedMesh.parent.remove(batch.instancedMesh);
            }
            batch.instancedMesh.dispose();
            for (const mesh of batch.originals) {
                mesh.visible = true;
            }
        }
        this._batches.length = 0;
        return this;
    }

    dispose() {
        this.unbatch();
    }
}

/**
 * Per-GameObject frustum, distance, screen-size, and occlusion culling hint component.
 */
export class CullHintComponent extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {boolean} [options.frustumCulled=true]
     * @param {number} [options.maxDistance=Infinity] - Distance beyond which object is hidden
     * @param {number} [options.minScreenSize=0] - Minimum projected vertical screen ratio [0..1]
     * @param {number} [options.boundingRadius=1.0] - Approximate world bounding radius for screen-size test
     * @param {boolean} [options.occluded=false] - Manual occlusion hint flag
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.frustumCulled = options.frustumCulled ?? true;
        this.maxDistance = options.maxDistance ?? Infinity;
        this.minScreenSize = Math.max(0, options.minScreenSize ?? 0);
        this.boundingRadius = Math.max(0.01, options.boundingRadius ?? 1.0);
        this.occluded = Boolean(options.occluded ?? false);

        this._isCulled = false;
        this._worldPos = new THREE.Vector3();
        this._camPos = new THREE.Vector3();
        this._frustum = new THREE.Frustum();
        this._projScreenMatrix = new THREE.Matrix4();
        this._sphere = new THREE.Sphere();
    }

    get isCulled() {
        return this._isCulled;
    }

    start() {
        this.applyFrustumHint(this.frustumCulled);
    }

    applyFrustumHint(enabled) {
        this.frustumCulled = Boolean(enabled);
        this.gameObject?.transform.traverse((obj) => {
            if (obj.isMesh || obj.isPoints || obj.isLine) {
                obj.frustumCulled = this.frustumCulled;
            }
        });
        return this;
    }

    setOccluded(occluded) {
        this.occluded = Boolean(occluded);
        if (this.occluded) {
            this._setCulled(true);
        }
        return this;
    }

    _setCulled(culled) {
        if (this._isCulled === culled) return;
        this._isCulled = culled;
        if (this.gameObject) {
            this.gameObject.transform.visible = !culled;
        }
    }

    /**
     * Evaluate culling against a given Three.js camera.
     * @param {THREE.Camera} threeCamera
     */
    evaluateForCamera(threeCamera) {
        if (!threeCamera || !this.gameObject) return false;
        if (this.occluded) {
            this._setCulled(true);
            return true;
        }

        this.gameObject.transform.updateWorldMatrix(true, false);
        this.gameObject.transform.getWorldPosition(this._worldPos);
        threeCamera.updateWorldMatrix(true, false);
        threeCamera.getWorldPosition(this._camPos);

        const dist = this._worldPos.distanceTo(this._camPos);
        if (dist > this.maxDistance) {
            this._setCulled(true);
            return true;
        }

        if (this.minScreenSize > 0 && threeCamera.isPerspectiveCamera && dist > 1e-4) {
            const halfFovRad = THREE.MathUtils.degToRad((threeCamera.fov ?? 60) * 0.5);
            const screenFraction = this.boundingRadius / (dist * Math.tan(halfFovRad));
            if (screenFraction < this.minScreenSize) {
                this._setCulled(true);
                return true;
            }
        }

        if (this.frustumCulled && threeCamera.projectionMatrix) {
            threeCamera.updateMatrixWorld();
            this._projScreenMatrix.multiplyMatrices(threeCamera.projectionMatrix, threeCamera.matrixWorldInverse);
            this._frustum.setFromProjectionMatrix(this._projScreenMatrix);
            this._sphere.set(this._worldPos, this.boundingRadius);
            if (!this._frustum.intersectsSphere(this._sphere)) {
                this._setCulled(true);
                return true;
            }
        }

        this._setCulled(false);
        return false;
    }

    lateUpdate() {
        const cam = this.engine?.getActiveThreeCamera();
        if (cam) {
            this.evaluateForCamera(cam);
        }
    }

    onDestroy() {
        if (this.gameObject) {
            this.gameObject.transform.visible = true;
        }
    }
}

export default { LODComponent, InstanceBatcher, CullHintComponent };

