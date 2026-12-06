// lumina/physics/RigidBody.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import { Component } from '../core/Component.js';
import { Collider } from './Colliders.js';
import * as THREE from 'three';

export class RigidBody extends Component {
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.bodyType = options.bodyType || 'dynamic';
        this.mass = Math.max(options.mass ?? 1, 0.0001);
        this.velocity = new THREE.Vector3();
        this.isGrounded = false;

        this.useGravity = options.useGravity !== undefined ? options.useGravity : true;
        this.friction = options.friction ?? 0;       // 0 = frictionless, 1 = full stop
        this.restitution = options.restitution ?? 0; // 0 = inelastic, 1 = full bounce

        // Directly bound to GameObject transform position
        this.position = this.transform.position;
        this.collider = null;
    }

    start() {
        this.collider = this.gameObject.getComponent(Collider) ?? null;
        this.engine?.physicsEngine.addRigidBody(this);
    }

    onDestroy() {
        this.engine?.physicsEngine.removeRigidBody(this);
        this.collider = null;
    }

    applyImpulse(impulse) {
        if (this.bodyType !== 'dynamic') return;
        this.velocity.addScaledVector(impulse, 1 / this.mass);
    }

    applyForce(force, deltaTime) {
        if (this.bodyType !== 'dynamic') return;
        this.velocity.addScaledVector(force, deltaTime / this.mass);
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
}

export default RigidBody;
