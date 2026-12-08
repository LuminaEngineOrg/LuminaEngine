import type * as THREE from 'three';
import type { GameObject } from '../core/GameObject.js';
import type { Octree, OctreeOptions, SpatialHashGrid, SpatialHashGridOptions } from './Broadphase.js';
import type { Collider } from './Colliders.js';
import type { RigidBody } from './RigidBody.js';

export type BroadphaseType = 'hash' | 'octree' | 'none';

export interface PhysicsEngineOptions {
    gravity?: number;
    skinWidth?: number;
    solverIterations?: number;
    restitutionThreshold?: number;
    maxAngularSpeed?: number;
    broadphase?: BroadphaseType;
    broadphaseOptions?: SpatialHashGridOptions | OctreeOptions;
}

export interface SpatialQueryOptions {
    layerMask?: number;
    includeTriggers?: boolean;
    ignoreBodies?: RigidBody[] | null;
}

export interface RaycastHit {
    body: RigidBody | null;
    collider: Collider | null;
    gameObject: GameObject | null;
    distance: number;
    point: THREE.Vector3;
    normal: THREE.Vector3;
    triangleIndex?: number;
}

export class PhysicsEngine {
    rigidBodies: RigidBody[];
    gravity: number;
    skinWidth: number;
    solverIterations: number;
    restitutionThreshold: number;
    maxAngularSpeed: number;
    broadphaseType: BroadphaseType;
    broadphase: SpatialHashGrid | Octree | null;

    constructor(options?: PhysicsEngineOptions);

    setBroadphase(type: BroadphaseType, options?: SpatialHashGridOptions | OctreeOptions): this;
    addRigidBody(body: RigidBody): void;
    removeRigidBody(body: RigidBody): void;
    update(deltaTime: number): void;
    getCollisions(body: RigidBody, testPos?: THREE.Vector3): RigidBody[];

    raycast(
        origin: THREE.Vector3,
        direction: THREE.Vector3,
        maxDist?: number,
        layerMaskOrOptions?: number | SpatialQueryOptions
    ): RaycastHit | null;
    raycastAll(
        origin: THREE.Vector3,
        direction: THREE.Vector3,
        maxDist?: number,
        layerMaskOrOptions?: number | SpatialQueryOptions
    ): RaycastHit[];
    sphereCast(
        origin: THREE.Vector3,
        direction: THREE.Vector3,
        radius: number,
        maxDist?: number,
        layerMaskOrOptions?: number | SpatialQueryOptions
    ): RaycastHit | null;
    overlapSphere(
        center: THREE.Vector3,
        radius: number,
        layerMaskOrOptions?: number | SpatialQueryOptions
    ): RigidBody[];
    overlapBox(
        center: THREE.Vector3,
        size: THREE.Vector3,
        layerMaskOrOptions?: number | SpatialQueryOptions
    ): RigidBody[];
}

export default PhysicsEngine;
