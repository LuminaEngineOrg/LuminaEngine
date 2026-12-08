// lumina/graphics/CameraComponent.js
// Multi-camera component supporting Perspective & Orthographic cameras in a Scene
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { Component } from '../core/Component.js';

export class CameraComponent extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {'perspective'|'orthographic'} [options.type='perspective']
     * @param {number} [options.fov=75]
     * @param {number} [options.aspect=16/9]
     * @param {number} [options.near=0.1]
     * @param {number} [options.far=1000]
     * @param {number} [options.orthoSize=10] - Half-height in world units for orthographic cameras
     * @param {number} [options.zoom=1]
     * @param {number} [options.priority=0]
     * @param {boolean} [options.isMain=false] - Automatically set as active camera on start()
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.type = options.type ?? 'perspective';
        this.fov = options.fov ?? 75;
        this.aspect = options.aspect ?? (16 / 9);
        this.near = options.near ?? 0.1;
        this.far = options.far ?? 1000;
        this.orthoSize = options.orthoSize ?? 10;
        this.priority = options.priority ?? 0;
        this.isMain = Boolean(options.isMain ?? options.active ?? false);

        if (this.type === 'orthographic') {
            const halfH = this.orthoSize;
            const halfW = halfH * this.aspect;
            this.threeCamera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, this.near, this.far);
        } else {
            this.threeCamera = new THREE.PerspectiveCamera(this.fov, this.aspect, this.near, this.far);
        }

        this.threeCamera.zoom = options.zoom ?? 1;
        this.threeCamera.name = `${gameObject.name}_Camera`;
        this.threeCamera.updateProjectionMatrix();

        // Mount camera directly under GameObject transform
        this.transform.add(this.threeCamera);
        this._raycaster = new THREE.Raycaster();
        this._lookMatrix = new THREE.Matrix4();
        this._up = new THREE.Vector3(0, 1, 0);
    }

    start() {
        const renderer = this.engine?.renderer;
        if (renderer?.domElement) {
            const w = renderer.domElement.width || renderer.domElement.clientWidth || 16;
            const h = renderer.domElement.height || renderer.domElement.clientHeight || 9;
            if (w > 0 && h > 0) {
                this.setAspect(w / h);
            }
        }

        if (this.scene && typeof this.scene.registerCamera === 'function') {
            this.scene.registerCamera(this);
        }

        if (this.isMain) {
            this.setActive();
        }
    }

    onDestroy() {
        if (this.scene && typeof this.scene.unregisterCamera === 'function') {
            this.scene.unregisterCamera(this);
        }
        this.transform.remove(this.threeCamera);
    }

    setActive() {
        if (this.scene && typeof this.scene.setActiveCamera === 'function') {
            this.scene.setActiveCamera(this);
        } else if (this.engine && typeof this.engine.setActiveCamera === 'function') {
            this.engine.setActiveCamera(this);
        }
        return this;
    }

    setAspect(aspect) {
        const safeAspect = Math.max(aspect || 1, 0.01);
        this.aspect = safeAspect;
        if (this.type === 'orthographic') {
            const halfH = this.orthoSize;
            const halfW = halfH * safeAspect;
            this.threeCamera.left = -halfW;
            this.threeCamera.right = halfW;
            this.threeCamera.top = halfH;
            this.threeCamera.bottom = -halfH;
        } else {
            this.threeCamera.aspect = safeAspect;
        }
        this.threeCamera.updateProjectionMatrix();
        return this;
    }

    setFov(fov) {
        this.fov = fov;
        if (this.type === 'perspective') {
            this.threeCamera.fov = fov;
            this.threeCamera.updateProjectionMatrix();
        }
        return this;
    }

    setOrthoSize(size) {
        this.orthoSize = Math.max(size, 0.01);
        if (this.type === 'orthographic') {
            this.setAspect(this.aspect);
        }
        return this;
    }

    setClipPlanes(near, far) {
        this.near = near;
        this.far = far;
        this.threeCamera.near = near;
        this.threeCamera.far = far;
        this.threeCamera.updateProjectionMatrix();
        return this;
    }

    lookAt(targetOrX, y, z) {
        const target = (targetOrX && typeof targetOrX === 'object')
            ? (targetOrX.transform ? targetOrX.transform.position : targetOrX)
            : new THREE.Vector3(targetOrX, y ?? 0, z ?? 0);

        // Use Matrix4.lookAt(eye, target, up) so camera's -Z axis faces the target
        this._lookMatrix.lookAt(this.transform.position, target, this._up);
        this.transform.quaternion.setFromRotationMatrix(this._lookMatrix);
        return this;
    }

    getWorldPosition(out = new THREE.Vector3()) {
        this.transform.updateWorldMatrix(true, true);
        return this.threeCamera.getWorldPosition(out);
    }

    getForward(out = new THREE.Vector3()) {
        this.transform.updateWorldMatrix(true, true);
        return this.threeCamera.getWorldDirection(out);
    }

    /**
     * Build a world-space THREE.Ray from normalized device coordinates (-1..1).
     * @param {number} ndcX
     * @param {number} ndcY
     * @returns {THREE.Ray}
     */
    screenToWorldRay(ndcX, ndcY) {
        this.transform.updateWorldMatrix(true, true);
        this._raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.threeCamera);
        return this._raycaster.ray.clone();
    }
}

export default CameraComponent;
