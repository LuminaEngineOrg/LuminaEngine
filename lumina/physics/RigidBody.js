// lumina/physics/RigidBody.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import { Component } from '../core/Component.js';
import { Collider, CollisionLayers } from './Colliders.js';
import * as THREE from 'three';

export class RigidBody extends Component {
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.bodyType = options.bodyType || 'dynamic';
        this.mass = Math.max(options.mass ?? 1, 0.0001);
        this.velocity = new THREE.Vector3();
        this.angularVelocity = new THREE.Vector3();
        this.isGrounded = false;
        this.groundNormal = new THREE.Vector3(0, 1, 0);
        this.groundVelocity = new THREE.Vector3();

        this.useGravity = options.useGravity !== undefined ? options.useGravity : true;
        this.friction = options.friction ?? 0;             // 0 = frictionless, 1 = high grip
        this.restitution = options.restitution ?? 0;       // 0 = inelastic, 1 = full bounce
        this.linearDamping = options.linearDamping ?? 0.01;
        this.angularDamping = options.angularDamping ?? 0.08;
        this.rollingResistance = options.rollingResistance ?? 0.25;
        this.lockRotation = options.lockRotation ?? false;
        this.alignToSurface = options.alignToSurface ?? true;
        this.rollingRadius = options.rollingRadius ?? null;
        this.wheelAxis = options.wheelAxis ? options.wheelAxis.clone().normalize() : null;
        this.layer = options.layer;
        this.collisionMask = options.collisionMask;

        // Directly bound to GameObject transform position
        this.position = this.transform.position;
        this.collider = null;
    }

    start() {
        this.collider = this.gameObject.getComponent(Collider) ?? null;
        if (this.collider) {
            if (this.layer !== undefined) this.collider.layer = this.layer;
            if (this.collisionMask !== undefined) this.collider.collisionMask = this.collisionMask;
            if (this.collider.type === 'capsule' && this.lockRotation === false) {
                // Capsules default to upright character orientation unless explicitly unlocked
                this.lockRotation = true;
            }
        }
        this.engine?.physicsEngine.addRigidBody(this);
    }

    getLayer() {
        return this.collider?.layer ?? this.layer ?? CollisionLayers.DEFAULT;
    }

    getCollisionMask() {
        return this.collider?.collisionMask ?? this.collisionMask ?? CollisionLayers.ALL;
    }

    onDestroy() {
        this.engine?.physicsEngine.removeRigidBody(this);
        this.collider = null;
    }

    getRollingRadius() {
        if (this.rollingRadius !== null && this.rollingRadius > 0) return this.rollingRadius;
        if (this.collider?.type === 'sphere') return this.collider.radius;
        return 0;
    }

    isRollingBody() {
        return !this.lockRotation && this.getRollingRadius() > 0;
    }

    getInverseInertia() {
        if (this.bodyType !== 'dynamic' || this.lockRotation) return 0;
        const r = this.getRollingRadius();
        if (r > 0) {
            // Solid sphere: 2/5 m r^2; cylinder/wheel: 1/2 m r^2
            const factor = this.wheelAxis ? 0.5 : 0.4;
            const inertia = factor * this.mass * r * r;
            return inertia > 1e-6 ? 1 / inertia : 0;
        }
        if (this.collider?.type === 'box') {
            const s = this.collider.size;
            // Solid cuboid average principal moment of inertia: 1/6 * m * ((w^2 + h^2 + d^2) / 3)
            const inertia = (this.mass * (s.x * s.x + s.y * s.y + s.z * s.z)) / 18;
            return inertia > 1e-6 ? 1 / inertia : 0;
        }
        return 0;
    }

    hasRotationalDynamics() {
        return this.bodyType === 'dynamic' && !this.lockRotation && this.getInverseInertia() > 0;
    }

    /**
     * Compute tangential surface velocity at a world-space contact point due to angularVelocity (w x r).
     * @param {THREE.Vector3} contactPoint
     * @returns {THREE.Vector3}
     */
    getSurfaceVelocityAt(contactPoint) {
        if (this.angularVelocity.lengthSq() < 1e-10) {
            return new THREE.Vector3();
        }
        const center = this.position.clone();
        if (this.collider?.offset) center.add(this.collider.offset);
        const r = contactPoint.clone().sub(center);
        return this.angularVelocity.clone().cross(r);
    }

    applyImpulse(impulse) {
        if (this.bodyType !== 'dynamic') return;
        this.velocity.addScaledVector(impulse, 1 / this.mass);
    }

    applyForce(force, deltaTime) {
        if (this.bodyType !== 'dynamic') return;
        this.velocity.addScaledVector(force, deltaTime / this.mass);
    }

    applyAngularImpulse(angularImpulse) {
        if (this.bodyType !== 'dynamic' || this.lockRotation) return;
        const invI = this.getInverseInertia();
        if (invI > 0) {
            this.angularVelocity.addScaledVector(angularImpulse, invI);
        }
    }

    handleCollisions(others, axis) {
        for (const comp of this.gameObject.components) {
            if (typeof comp.onCollision === 'function') {
                for (const other of others) {
                    comp.onCollision(other, axis);
                }
            }
        }
    }

    handleTrigger(phase, other) {
        const methodName = phase === 'enter'
            ? 'onTriggerEnter'
            : (phase === 'stay' ? 'onTriggerStay' : 'onTriggerExit');
        for (const comp of this.gameObject.components) {
            if (typeof comp[methodName] === 'function') {
                comp[methodName](other);
            }
        }
        if (phase === 'enter' || phase === 'exit') {
            this.gameObject?.events?.emit(`trigger:${phase}`, other, this);
            this.engine?.events?.emit(`trigger:${phase}`, this, other);
        }
    }
}

export default RigidBody;
