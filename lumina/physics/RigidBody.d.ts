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
    angularDamping?: number;
    rollingResistance?: number;
    lockRotation?: boolean;
    alignToSurface?: boolean;
    rollingRadius?: number | null;
    wheelAxis?: THREE.Vector3 | null;
    layer?: number;
    collisionMask?: number;
}

export class RigidBody extends Component {
    bodyType: BodyType;
    mass: number;
    velocity: THREE.Vector3;
    angularVelocity: THREE.Vector3;
    isGrounded: boolean;
    groundNormal: THREE.Vector3;
    groundVelocity: THREE.Vector3;
    useGravity: boolean;
    friction: number;
    restitution: number;
    linearDamping: number;
    angularDamping: number;
    rollingResistance: number;
    lockRotation: boolean;
    alignToSurface: boolean;
    rollingRadius: number | null;
    wheelAxis: THREE.Vector3 | null;
    position: THREE.Vector3;
    collider: Collider | null;

    constructor(gameObject: GameObject, options?: RigidBodyOptions);

    getRollingRadius(): number;
    isRollingBody(): boolean;
    hasRotationalDynamics(): boolean;
    getInverseInertia(): number;
    getSurfaceVelocityAt(contactPoint: THREE.Vector3): THREE.Vector3;
    applyImpulse(impulse: THREE.Vector3): void;
    applyForce(force: THREE.Vector3, deltaTime: number): void;
    applyAngularImpulse(angularImpulse: THREE.Vector3): void;
    handleCollisions(others: RigidBody[], axis: 'X' | 'Y' | 'Z'): void;
    handleTrigger(phase: 'enter' | 'stay' | 'exit', other: RigidBody): void;
    getLayer(): number;
    getCollisionMask(): number;
}

export default RigidBody;
