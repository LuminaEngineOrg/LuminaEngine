// lumina/graphics/CameraControllers.js
// Ready-to-use camera controller components: OrbitCamera, FirstPersonCamera, FollowCamera
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { Component } from '../core/Component.js';

function resolveTargetPosition(target, out = new THREE.Vector3()) {
    if (!target) return out;
    if (target.transform?.getWorldPosition) {
        target.transform.updateWorldMatrix(true, false);
        return target.transform.getWorldPosition(out);
    }
    if (target.getWorldPosition) {
        target.updateWorldMatrix(true, false);
        return target.getWorldPosition(out);
    }
    return out.set(target.x ?? 0, target.y ?? 0, target.z ?? 0);
}

/**
 * Smooth spherical OrbitCamera controller (drag to orbit, right-drag to pan, wheel to zoom).
 * Can orbit a fixed THREE.Vector3 point or dynamically track a GameObject.
 */
export class OrbitCamera extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {THREE.Vector3|import('../core/GameObject.js').GameObject} [options.target]
     * @param {number} [options.distance=12]
     * @param {number} [options.minDistance=2]
     * @param {number} [options.maxDistance=80]
     * @param {number} [options.yaw=0.6] - Azimuth angle in radians
     * @param {number} [options.pitch=0.45] - Elevation angle above horizon in radians
     * @param {number} [options.minPitch=-1.4]
     * @param {number} [options.maxPitch=1.45]
     * @param {number} [options.rotateSpeed=0.007]
     * @param {number} [options.panSpeed=0.0016]
     * @param {number} [options.zoomSpeed=0.12]
     * @param {number} [options.damping=10] - 0 disables damping (instant)
     * @param {boolean} [options.autoRotate=false]
     * @param {number} [options.autoRotateSpeed=0.35] - Radians per second
     * @param {boolean} [options.enableInput=true]
     * @param {string[]} [options.ignoreSelectors=['[data-lumina-ui]']]
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.targetObject = options.target?.transform ? options.target : null;
        this.target = this.targetObject
            ? resolveTargetPosition(this.targetObject)
            : (options.target ? new THREE.Vector3(options.target.x ?? 0, options.target.y ?? 0, options.target.z ?? 0) : new THREE.Vector3());

        this.minDistance = options.minDistance ?? 2;
        this.maxDistance = options.maxDistance ?? 80;
        this.minPitch = options.minPitch ?? -1.4;
        this.maxPitch = options.maxPitch ?? 1.45;

        this.distance = THREE.MathUtils.clamp(options.distance ?? 12, this.minDistance, this.maxDistance);
        this.yaw = options.yaw ?? 0.6;
        this.pitch = THREE.MathUtils.clamp(options.pitch ?? 0.45, this.minPitch, this.maxPitch);

        this._curDistance = this.distance;
        this._curYaw = this.yaw;
        this._curPitch = this.pitch;
        this._curTarget = this.target.clone();

        this.rotateSpeed = options.rotateSpeed ?? 0.007;
        this.panSpeed = options.panSpeed ?? 0.0016;
        this.zoomSpeed = options.zoomSpeed ?? 0.12;
        this.damping = options.damping ?? 10;
        this.autoRotate = options.autoRotate ?? false;
        this.autoRotateSpeed = options.autoRotateSpeed ?? 0.35;
        this.enableInput = options.enableInput ?? true;
        this.ignoreSelectors = options.ignoreSelectors ?? ['[data-lumina-ui]'];

        this._isOrbiting = false;
        this._isPanning = false;
        this._lastX = 0;
        this._lastY = 0;
        this._cleanups = [];
        this._lookMatrix = new THREE.Matrix4();
        this._up = new THREE.Vector3(0, 1, 0);
    }

    start() {
        this.snap();
        if (this.enableInput && typeof window !== 'undefined' && this.engine?.renderer?.domElement) {
            this._attachDomInput(this.engine.renderer.domElement);
        }
    }

    _shouldIgnore(target) {
        if (!target || typeof target.closest !== 'function') return false;
        return this.ignoreSelectors.some(sel => target.closest(sel) !== null);
    }

    _attachDomInput(dom) {
        const onDown = (e) => {
            if (!this.enabled || this._shouldIgnore(e.target)) return;
            if (e.button === 0) this._isOrbiting = true;
            if (e.button === 1 || e.button === 2) this._isPanning = true;
            this._lastX = e.clientX;
            this._lastY = e.clientY;
        };
        const onMove = (e) => {
            if (!this.enabled || (!this._isOrbiting && !this._isPanning)) return;
            const dx = e.clientX - this._lastX;
            const dy = e.clientY - this._lastY;
            this._lastX = e.clientX;
            this._lastY = e.clientY;
            if (this._isOrbiting) {
                this.orbit(-dx * this.rotateSpeed, dy * this.rotateSpeed);
            } else if (this._isPanning) {
                this.pan(dx, dy);
            }
        };
        const onUp = () => {
            this._isOrbiting = false;
            this._isPanning = false;
        };
        const onWheel = (e) => {
            if (!this.enabled || this._shouldIgnore(e.target)) return;
            this.zoom(Math.sign(e.deltaY));
        };

        dom.addEventListener('mousedown', onDown);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        dom.addEventListener('wheel', onWheel, { passive: true });

        this._cleanups.push(
            () => dom.removeEventListener('mousedown', onDown),
            () => window.removeEventListener('mousemove', onMove),
            () => window.removeEventListener('mouseup', onUp),
            () => dom.removeEventListener('wheel', onWheel)
        );
    }

    setTarget(target) {
        if (target?.transform) {
            this.targetObject = target;
            resolveTargetPosition(target, this.target);
        } else if (target) {
            this.targetObject = null;
            this.target.set(target.x ?? 0, target.y ?? 0, target.z ?? 0);
        }
        return this;
    }

    orbit(deltaYaw, deltaPitch) {
        this.yaw += deltaYaw;
        this.pitch = THREE.MathUtils.clamp(this.pitch + deltaPitch, this.minPitch, this.maxPitch);
        return this;
    }

    zoom(scrollSteps) {
        const factor = 1 + scrollSteps * this.zoomSpeed;
        this.distance = THREE.MathUtils.clamp(this.distance * factor, this.minDistance, this.maxDistance);
        return this;
    }

    pan(deltaX, deltaY) {
        if (this.targetObject) return this; // locked to tracked object
        const scale = this._curDistance * this.panSpeed;
        const right = new THREE.Vector3(Math.cos(this._curYaw), 0, -Math.sin(this._curYaw));
        this.target.addScaledVector(right, -deltaX * scale);
        this.target.y += deltaY * scale;
        return this;
    }

    snap() {
        if (this.targetObject) {
            resolveTargetPosition(this.targetObject, this.target);
        }
        this._curTarget.copy(this.target);
        this._curDistance = this.distance;
        this._curYaw = this.yaw;
        this._curPitch = this.pitch;
        this._applyTransform();
        return this;
    }

    _applyTransform() {
        const cosPitch = Math.cos(this._curPitch);
        const x = this._curTarget.x + this._curDistance * cosPitch * Math.sin(this._curYaw);
        const y = this._curTarget.y + this._curDistance * Math.sin(this._curPitch);
        const z = this._curTarget.z + this._curDistance * cosPitch * Math.cos(this._curYaw);
        this.transform.position.set(x, y, z);
        this._lookMatrix.lookAt(this.transform.position, this._curTarget, this._up);
        this.transform.quaternion.setFromRotationMatrix(this._lookMatrix);
    }

    lateUpdate(deltaTime) {
        if (this.targetObject) {
            resolveTargetPosition(this.targetObject, this.target);
        }
        if (this.autoRotate && !this._isOrbiting) {
            this.yaw += this.autoRotateSpeed * deltaTime;
        }

        if (this.damping > 0 && deltaTime > 0) {
            const t = 1 - Math.exp(-this.damping * deltaTime);
            this._curTarget.lerp(this.target, t);
            this._curDistance += (this.distance - this._curDistance) * t;
            this._curYaw += (this.yaw - this._curYaw) * t;
            this._curPitch += (this.pitch - this._curPitch) * t;
        } else {
            this._curTarget.copy(this.target);
            this._curDistance = this.distance;
            this._curYaw = this.yaw;
            this._curPitch = this.pitch;
        }

        this._applyTransform();
    }

    onDestroy() {
        for (const fn of this._cleanups) fn();
        this._cleanups.length = 0;
    }
}

/**
 * First-person camera controller using InputManager mouse delta + optional WASD movement.
 */
export class FirstPersonCamera extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {number} [options.sensitivity=0.0025]
     * @param {number} [options.yaw=0]
     * @param {number} [options.pitch=0]
     * @param {number} [options.minPitch=-1.48]
     * @param {number} [options.maxPitch=1.48]
     * @param {boolean} [options.enableMovement=true]
     * @param {boolean} [options.flyMode=false] - Allow vertical movement along camera pitch & Space/Ctrl
     * @param {number} [options.moveSpeed=6.0]
     * @param {number} [options.sprintMultiplier=1.8]
     * @param {boolean} [options.requirePointerLock=false]
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.sensitivity = options.sensitivity ?? 0.0025;
        this.yaw = options.yaw ?? 0;
        this.pitch = options.pitch ?? 0;
        this.minPitch = options.minPitch ?? -THREE.MathUtils.degToRad(85);
        this.maxPitch = options.maxPitch ?? THREE.MathUtils.degToRad(85);
        this.enableMovement = options.enableMovement ?? true;
        this.flyMode = options.flyMode ?? false;
        this.moveSpeed = options.moveSpeed ?? 6.0;
        this.sprintMultiplier = options.sprintMultiplier ?? 1.8;
        this.requirePointerLock = options.requirePointerLock ?? false;

        this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
        this._forward = new THREE.Vector3();
        this._right = new THREE.Vector3();
    }

    start() {
        this._applyRotation();
    }

    look(deltaX, deltaY) {
        this.yaw -= deltaX * this.sensitivity;
        this.pitch = THREE.MathUtils.clamp(
            this.pitch - deltaY * this.sensitivity,
            this.minPitch,
            this.maxPitch
        );
        this._applyRotation();
        return this;
    }

    _applyRotation() {
        this._euler.set(this.pitch, this.yaw, 0, 'YXZ');
        this.transform.quaternion.setFromEuler(this._euler);
    }

    update(deltaTime) {
        const input = this.engine?.inputManager;
        if (!input) return;

        const canLook = !this.requirePointerLock || input.isPointerLocked();
        if (canLook) {
            const delta = input.getMouseDelta();
            if (delta.x !== 0 || delta.y !== 0) {
                this.look(delta.x, delta.y);
            }
        }

        if (!this.enableMovement || deltaTime <= 0) return;

        let moveForward = 0;
        let moveRight = 0;
        let moveUp = 0;

        if (input.isKeyDown('KeyW') || input.isKeyDown('ArrowUp')) moveForward += 1;
        if (input.isKeyDown('KeyS') || input.isKeyDown('ArrowDown')) moveForward -= 1;
        if (input.isKeyDown('KeyD') || input.isKeyDown('ArrowRight')) moveRight += 1;
        if (input.isKeyDown('KeyA') || input.isKeyDown('ArrowLeft')) moveRight -= 1;
        if (this.flyMode) {
            if (input.isKeyDown('Space') || input.isKeyDown('KeyE')) moveUp += 1;
            if (input.isKeyDown('ControlLeft') || input.isKeyDown('KeyQ')) moveUp -= 1;
        }

        if (moveForward === 0 && moveRight === 0 && moveUp === 0) return;

        const speed = this.moveSpeed * (input.isKeyDown('ShiftLeft') ? this.sprintMultiplier : 1);

        if (this.flyMode) {
            this._forward.set(0, 0, -1).applyQuaternion(this.transform.quaternion).normalize();
        } else {
            this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
        }
        this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();

        const move = new THREE.Vector3()
            .addScaledVector(this._forward, moveForward)
            .addScaledVector(this._right, moveRight);
        if (moveUp !== 0) move.y += moveUp;
        if (move.lengthSq() > 1e-6) {
            move.normalize().multiplyScalar(speed * deltaTime);
            this.transform.position.add(move);
        }
    }
}

/**
 * Smooth 3rd-person / chase FollowCamera that tracks a target GameObject in lateUpdate().
 */
export class FollowCamera extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {import('../core/GameObject.js').GameObject|THREE.Object3D|null} [options.target=null]
     * @param {THREE.Vector3} [options.offset] - Camera offset from target (default (0, 4, 8))
     * @param {THREE.Vector3} [options.lookOffset] - Look-at offset from target (default (0, 1, 0))
     * @param {'world'|'local'} [options.followMode='world'] - 'local' rotates offset with target orientation
     * @param {number} [options.positionDamping=6] - Higher = tighter tracking, 0 = instant
     * @param {number} [options.rotationDamping=8] - Higher = tighter look tracking, 0 = instant
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.target = options.target ?? null;
        this.offset = options.offset ? options.offset.clone() : new THREE.Vector3(0, 4, 8);
        this.lookOffset = options.lookOffset ? options.lookOffset.clone() : new THREE.Vector3(0, 1, 0);
        this.followMode = options.followMode ?? 'world';
        this.positionDamping = options.positionDamping ?? 6;
        this.rotationDamping = options.rotationDamping ?? 8;

        this._desiredPos = new THREE.Vector3();
        this._lookPoint = new THREE.Vector3();
        this._targetQuat = new THREE.Quaternion();
        this._lookMatrix = new THREE.Matrix4();
        this._up = new THREE.Vector3(0, 1, 0);
    }

    start() {
        if (this.target) {
            this.snapToTarget();
        }
    }

    setTarget(target) {
        this.target = target;
        return this;
    }

    _computeDesired() {
        const targetPos = resolveTargetPosition(this.target);
        const offsetVec = this.offset.clone();

        if (this.followMode === 'local') {
            const targetObj = this.target.transform ?? this.target;
            if (targetObj?.getWorldQuaternion) {
                const q = new THREE.Quaternion();
                targetObj.getWorldQuaternion(q);
                offsetVec.applyQuaternion(q);
            }
        }

        this._desiredPos.copy(targetPos).add(offsetVec);
        this._lookPoint.copy(targetPos).add(this.lookOffset);
    }

    snapToTarget() {
        if (!this.target) return this;
        this._computeDesired();
        this.transform.position.copy(this._desiredPos);
        this._lookMatrix.lookAt(this.transform.position, this._lookPoint, this._up);
        this.transform.quaternion.setFromRotationMatrix(this._lookMatrix);
        return this;
    }

    lateUpdate(deltaTime) {
        if (!this.target) return;
        this._computeDesired();

        if (this.positionDamping > 0 && deltaTime > 0) {
            const tPos = 1 - Math.exp(-this.positionDamping * deltaTime);
            this.transform.position.lerp(this._desiredPos, tPos);
        } else {
            this.transform.position.copy(this._desiredPos);
        }

        this._lookMatrix.lookAt(this.transform.position, this._lookPoint, this._up);
        this._targetQuat.setFromRotationMatrix(this._lookMatrix);

        if (this.rotationDamping > 0 && deltaTime > 0) {
            const tRot = 1 - Math.exp(-this.rotationDamping * deltaTime);
            this.transform.quaternion.slerp(this._targetQuat, tRot);
        } else {
            this.transform.quaternion.copy(this._targetQuat);
        }
    }
}
