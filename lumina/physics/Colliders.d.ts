import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';
import type { BVHOptions, TriangleBVH } from './BVH.js';

export type ColliderType = 'collider' | 'box' | 'sphere' | 'capsule' | 'heightfield' | 'mesh';

export declare const CollisionLayers: Readonly<{
    NONE: 0;
    DEFAULT: number;
    PLAYER: number;
    ENEMY: number;
    ENVIRONMENT: number;
    PROJECTILE: number;
    TRIGGER: number;
    CUSTOM_1: number;
    CUSTOM_2: number;
    ALL: number;
}>;

export interface ColliderOptions {
    isTrigger?: boolean;
    layer?: number;
    collisionMask?: number;
}

export interface CapsuleColliderOptions extends ColliderOptions {
    stepHeight?: number;
}

export interface MeshColliderOptions extends ColliderOptions, BVHOptions {
    offset?: THREE.Vector3;
    doubleSided?: boolean;
}

export class Collider extends Component {
    type: ColliderType;
    offset: THREE.Vector3;
    isTrigger: boolean;
    layer: number;
    collisionMask: number;

    constructor(gameObject: GameObject, offset?: THREE.Vector3, options?: ColliderOptions);

    setLayer(layer: number, collisionMask?: number): this;
    canCollideWith(otherCollider: Collider): boolean;
    getWorldAABB(position: THREE.Vector3, quaternion?: THREE.Quaternion, scale?: THREE.Vector3): THREE.Box3;
}

export class BoxCollider extends Collider {
    type: 'box';
    size: THREE.Vector3;
    halfSize: THREE.Vector3;

    constructor(gameObject: GameObject, size?: THREE.Vector3, offset?: THREE.Vector3, options?: ColliderOptions);

    setSize(size: THREE.Vector3): void;
    getBox(position: THREE.Vector3): THREE.Box3;
    getWorldAxes(quaternion?: THREE.Quaternion): [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    getProjectedHalfExtent(axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3], dir: THREE.Vector3): number;
    getCorners(position: THREE.Vector3, quaternion?: THREE.Quaternion): THREE.Vector3[];
    getSupportPoint(position: THREE.Vector3, quaternion: THREE.Quaternion, direction: THREE.Vector3): THREE.Vector3;
}

export class SphereCollider extends Collider {
    type: 'sphere';
    radius: number;

    constructor(gameObject: GameObject, radius?: number, offset?: THREE.Vector3, options?: ColliderOptions);

    getSphere(position: THREE.Vector3): THREE.Sphere;
    getBox(position: THREE.Vector3): THREE.Box3;
}

export class CapsuleCollider extends Collider {
    type: 'capsule';
    radius: number;
    height: number;
    halfSegment: number;
    stepHeight: number;

    constructor(
        gameObject: GameObject,
        radius?: number,
        height?: number,
        offset?: THREE.Vector3,
        options?: CapsuleColliderOptions
    );

    setDimensions(radius: number, height: number): this;
    getSegment(position: THREE.Vector3, quaternion?: THREE.Quaternion): {
        a: THREE.Vector3;
        b: THREE.Vector3;
        axis: THREE.Vector3;
        halfSegment: number;
        center: THREE.Vector3;
    };
}

export class HeightfieldCollider extends Collider {
    type: 'heightfield';
    geometry: THREE.PlaneGeometry;
    segmentsX: number;
    segmentsZ: number;
    heights: number[][];
    width: number;
    depth: number;

    constructor(
        gameObject: GameObject,
        geometry: THREE.PlaneGeometry,
        segmentsX: number,
        segmentsZ: number,
        options?: ColliderOptions
    );

    createHeightGrid(): number[][];
    getHeightAt(worldX: number, worldZ: number): number;
    getNormalAt(worldX: number, worldZ: number): THREE.Vector3;
}

export class MeshCollider extends Collider {
    type: 'mesh';
    geometry: THREE.BufferGeometry;
    doubleSided: boolean;
    bvh: TriangleBVH;

    constructor(gameObject: GameObject, geometry: THREE.BufferGeometry, options?: MeshColliderOptions);

    rebuildBVH(geometry?: THREE.BufferGeometry): this;
    getWorldMatrix(position: THREE.Vector3, quaternion?: THREE.Quaternion, scale?: THREE.Vector3): THREE.Matrix4;
}
