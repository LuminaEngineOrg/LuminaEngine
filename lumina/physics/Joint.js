// lumina/physics/Joint.js
// Mechanical joint / weld / hinge / wheel / slider / lever / spring component
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { Component } from '../core/Component.js';
import { RigidBody } from './RigidBody.js';

export class Joint extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {'weld'|'hinge'|'wheel'|'lever'|'slider'|'spring'} [options.type='weld']
     * @param {import('../core/GameObject.js').GameObject|null} [options.parent=null]
     * @param {THREE.Vector3} [options.anchor] - Pivot position in parent/world space
     * @param {THREE.Vector3} [options.axis] - Rotation or slide axis
     * @param {THREE.Vector3} [options.steerAxis] - Steering axis for wheels
     * @param {number} [options.minLimit=-60]
     * @param {number} [options.maxLimit=60]
     * @param {number} [options.value=0] - Angle (degrees) or distance (meters)
     * @param {number} [options.spinSpeed=0] - Degrees per second for wheels
     * @param {number} [options.steerAngle=0] - Steering angle (degrees) for wheels
     * @param {Joint|null} [options.linkedSource=null] - Optional driving Joint
     * @param {number} [options.linkRatio=1]
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.type = options.type ?? 'weld';
        this.parent = options.parent ?? null;
        this.anchor = (options.anchor ?? new THREE.Vector3()).clone();
        this.axis = (options.axis ?? new THREE.Vector3(0, 1, 0)).clone().normalize();
        this.steerAxis = (options.steerAxis ?? new THREE.Vector3(0, 1, 0)).clone().normalize();
        this.minLimit = options.minLimit ?? -60;
        this.maxLimit = options.maxLimit ?? 60;
        this.value = options.value ?? 0;
        this.spinSpeed = options.spinSpeed ?? 0;
        this.steerAngle = options.steerAngle ?? 0;
        this.linkedSource = options.linkedSource ?? null;
        this.linkRatio = options.linkRatio ?? 1;

        this._spinAccum = 0;
        this._baseMatrix = new THREE.Matrix4();
        this._parentBaseInv = new THREE.Matrix4();
        this._capturedBase = false;
    }

    start() {
        this.captureRestPose();
    }

    captureRestPose() {
        this.transform.updateMatrix();
        this._baseMatrix.copy(this.transform.matrix);
        if (this.parent) {
            this.parent.transform.updateMatrix();
            this._parentBaseInv.copy(this.parent.transform.matrix).invert();
        } else {
            this._parentBaseInv.identity();
        }
        this._capturedBase = true;
    }

    setValue(val) {
        this.value = Math.max(this.minLimit, Math.min(this.maxLimit, val));
    }

    setSteer(deg) {
        this.steerAngle = Math.max(this.minLimit, Math.min(this.maxLimit, deg));
    }

    setSpinSpeed(degPerSec) {
        this.spinSpeed = degPerSec;
    }

    _makePivotRot(axis, angleRad) {
        const t1 = new THREE.Matrix4().makeTranslation(this.anchor.x, this.anchor.y, this.anchor.z);
        const r = new THREE.Matrix4().makeRotationAxis(axis, angleRad);
        const t2 = new THREE.Matrix4().makeTranslation(-this.anchor.x, -this.anchor.y, -this.anchor.z);
        return t1.multiply(r).multiply(t2);
    }

    update(deltaTime) {
        if (!this._capturedBase) this.captureRestPose();

        const driverVal = this.linkedSource ? this.linkedSource.value * this.linkRatio : 0;
        const localDelta = new THREE.Matrix4();

        if (this.type === 'hinge' || this.type === 'lever') {
            const deg = Math.max(this.minLimit, Math.min(this.maxLimit, this.value + driverVal));
            localDelta.copy(this._makePivotRot(this.axis, THREE.MathUtils.degToRad(deg)));
        } else if (this.type === 'wheel') {
            this._spinAccum += this.spinSpeed * deltaTime;
            const steer = Math.max(this.minLimit, Math.min(this.maxLimit, this.steerAngle + driverVal));
            const spinMat = this._makePivotRot(this.axis, THREE.MathUtils.degToRad(this._spinAccum));
            const steerMat = this._makePivotRot(this.steerAxis, THREE.MathUtils.degToRad(steer));
            localDelta.copy(steerMat.multiply(spinMat));
        } else if (this.type === 'slider' || this.type === 'spring') {
            const dist = Math.max(this.minLimit, Math.min(this.maxLimit, this.value + driverVal));
            localDelta.makeTranslation(this.axis.x * dist, this.axis.y * dist, this.axis.z * dist);
        }

        const parentDelta = new THREE.Matrix4();
        if (this.parent) {
            this.parent.transform.updateMatrix();
            parentDelta.copy(this.parent.transform.matrix).multiply(this._parentBaseInv);
        }

        const finalMat = parentDelta.multiply(localDelta).multiply(this._baseMatrix);
        finalMat.decompose(this.transform.position, this.transform.quaternion, this.transform.scale);

        // Sync kinematic wheel angularVelocity into RigidBody so colliding objects get realistic rim fling
        if (this.type === 'wheel') {
            const rb = this.gameObject.getComponent(RigidBody);
            if (rb && rb.bodyType !== 'dynamic') {
                const steer = Math.max(this.minLimit, Math.min(this.maxLimit, this.steerAngle + driverVal));
                const steerQuat = new THREE.Quaternion().setFromAxisAngle(this.steerAxis, THREE.MathUtils.degToRad(steer));
                const worldSpinAxis = this.axis.clone().applyQuaternion(steerQuat);
                if (this.parent) {
                    const parentQuat = new THREE.Quaternion();
                    this.parent.transform.getWorldQuaternion(parentQuat);
                    worldSpinAxis.applyQuaternion(parentQuat);
                }
                worldSpinAxis.normalize();
                rb.angularVelocity.copy(worldSpinAxis).multiplyScalar(THREE.MathUtils.degToRad(this.spinSpeed));
            }
        }
    }
}

export default Joint;
