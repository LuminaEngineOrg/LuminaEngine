import type * as THREE from 'three';

export interface BVHOptions {
    maxLeafTriangles?: number;
    maxDepth?: number;
}

export interface BVHRaycastHit {
    distance: number;
    point: THREE.Vector3;
    normal: THREE.Vector3;
    triangleIndex: number;
}

export function closestPointOnTriangle(
    p: THREE.Vector3,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    out?: THREE.Vector3
): THREE.Vector3;

export function intersectRayTriangle(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    doubleSided?: boolean
): number;

export class TriangleBVH {
    maxLeafTriangles: number;
    maxDepth: number;
    triangleCount: number;
    positions: Float32Array;
    bounds: THREE.Box3;
    root: any;

    constructor(geometry: THREE.BufferGeometry, options?: BVHOptions);

    getTriangle(
        triIdx: number,
        a?: THREE.Vector3,
        b?: THREE.Vector3,
        c?: THREE.Vector3
    ): { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3 };
    queryAABB(localBox: THREE.Box3, out?: number[]): number[];
    raycast(localRay: THREE.Ray, maxDist?: number, doubleSided?: boolean): BVHRaycastHit | null;
}

export default TriangleBVH;

