import type * as THREE from 'three';
import type { RigidBody } from './RigidBody.js';

export interface PhysicsEngineOptions {
    gravity?: number;
    skinWidth?: number;
    solverIterations?: number;
    restitutionThreshold?: number;
}

export class PhysicsEngine {
    rigidBodies: RigidBody[];
    gravity: number;
    skinWidth: number;
    solverIterations: number;
    restitutionThreshold: number;

    constructor(options?: PhysicsEngineOptions);

    addRigidBody(body: RigidBody): void;
    removeRigidBody(body: RigidBody): void;
    update(deltaTime: number): void;
    getCollisions(body: RigidBody, nextPos: THREE.Vector3): RigidBody[];
}

export default PhysicsEngine;

