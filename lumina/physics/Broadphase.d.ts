import type * as THREE from 'three';

export interface SpatialHashGridOptions {
    cellSize?: number;
    maxCellsPerBody?: number;
}

export class SpatialHashGrid {
    cellSize: number;
    invCellSize: number;
    maxCellsPerBody: number;

    constructor(options?: SpatialHashGridOptions);

    clear(): void;
    rebuild(items: Array<{ body: any; box: THREE.Box3 }>): void;
    getCandidatePairs(): Array<[any, any, number, number]>;
    queryAABB(queryBox: THREE.Box3): any[];
    getStats(): { type: 'hash'; cellSize: number; cells: number; globals: number; entries: number };
}

export interface OctreeOptions {
    maxDepth?: number;
    maxItemsPerNode?: number;
    minNodeSize?: number;
}

export class Octree {
    maxDepth: number;
    maxItemsPerNode: number;
    minNodeSize: number;

    constructor(options?: OctreeOptions);

    clear(): void;
    rebuild(items: Array<{ body: any; box: THREE.Box3 }>): void;
    getCandidatePairs(): Array<[any, any, number, number]>;
    queryAABB(queryBox: THREE.Box3): any[];
    getStats(): { type: 'octree'; maxDepth: number; entries: number };
}

