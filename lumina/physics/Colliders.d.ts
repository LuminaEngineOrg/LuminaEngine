import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';

export type ColliderType = 'collider' | 'box' | 'sphere' | 'heightfield' | 'mesh';

export class Collider extends Component {
    type: ColliderType;
    offset: THREE.Vector3;
    isTrigger: boolean;

    constructor(gameObject: GameObject, offset?: THREE.Vector3);
}

export class BoxCollider extends Collider {
    type: 'box';
    size: THREE.Vector3;
    halfSize: THREE.Vector3;

    constructor(gameObject: GameObject, size?: THREE.Vector3, offset?: THREE.Vector3);

    setSize(size: THREE.Vector3): void;
    getBox(position: THREE.Vector3): THREE.Box3;
    getWorldAxes(quaternion: THREE.Quaternion): [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    getProjectedHalfExtent(axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3], dir: THREE.Vector3): number;
    getCorners(position: THREE.Vector3, quaternion: THREE.Quaternion): THREE.Vector3[];
    getSupportPoint(position: THREE.Vector3, quaternion: THREE.Quaternion, direction: THREE.Vector3): THREE.Vector3;
}

export class SphereCollider extends Collider {
    type: 'sphere';
    radius: number;

    constructor(gameObject: GameObject, radius?: number, offset?: THREE.Vector3);

    getSphere(position: THREE.Vector3): THREE.Sphere;
    getBox(position: THREE.Vector3): THREE.Box3;
}

export class HeightfieldCollider extends Collider {
    type: 'heightfield';
    geometry: THREE.PlaneGeometry;
    segmentsX: number;
    segmentsZ: number;
    heights: number[][];
    width: number;
    depth: number;

    constructor(gameObject: GameObject, geometry: THREE.PlaneGeometry, segmentsX: number, segmentsZ: number);

    createHeightGrid(): number[][];
    getHeightAt(worldX: number, worldZ: number): number;
    getNormalAt(worldX: number, worldZ: number): THREE.Vector3;
}

export class MeshCollider extends Collider {
    type: 'mesh';
    geometry: THREE.BufferGeometry;

    constructor(gameObject: GameObject, geometry: THREE.BufferGeometry);
}

