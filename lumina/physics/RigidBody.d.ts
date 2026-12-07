import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';
import type { Collider } from './Colliders.js';

export type BodyType = 'dynamic' | 'static' | 'kinematic';

export interface RigidBodyOptions {
    bodyType?: BodyType;
    mass?: number;
    useGravity?: boolean;
    friction?: number;
    restitution?: number;
    linearDamping?: number;
}

export class RigidBody extends Component {
    bodyType: BodyType;
    mass: number;
    velocity: THREE.Vector3;
    isGrounded: boolean;
    useGravity: boolean;
    friction: number;
    restitution: number;
    position: THREE.Vector3;
    collider: Collider | null;

    constructor(gameObject: GameObject, options?: RigidBodyOptions);

    applyImpulse(impulse: THREE.Vector3): void;
    applyForce(force: THREE.Vector3, deltaTime: number): void;
    handleCollisions(others: RigidBody[], axis: 'X' | 'Y' | 'Z'): void;
}

export default RigidBody;

