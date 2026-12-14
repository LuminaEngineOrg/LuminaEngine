import type * as THREE from 'three';

export type TerrainBrushKind = 'raise' | 'lower' | 'smooth' | 'flatten';
export type TerrainBrushFalloff = 'smooth' | 'linear' | 'sharp';

export interface AdaptiveTerrainConfig {
    width: number;
    depth: number;
    gridSize: number;
    heights: number[] | Float32Array;
    minCellSize?: number;
    maxCellSize?: number;
    curvatureThreshold?: number;
    lodDistanceScale?: number;
    lodNearDistance?: number;
    origin?: [number, number, number];
}

export interface AdaptiveTerrainLodOptions {
    lodLevel?: number;
    cameraPosition?: { x: number; y: number; z: number } | [number, number, number] | null;
    lodDistanceScale?: number;
    lodNearDistance?: number;
    terrainOrigin?: [number, number, number];
}

export interface AdaptiveTerrainStats {
    leafCount: number;
    vertexCount: number;
    triangleCount: number;
    uniformTriangleCount: number;
    reductionPercent: number;
    minLeafCellSize: number;
    maxLeafCellSize: number;
    lodLevel: number;
}

export interface AdaptiveTerrainMeshData {
    positions: number[];
    normals: number[];
    uvs: number[];
    indices: number[];
    stats: AdaptiveTerrainStats;
}

export interface TerrainLodEntry {
    level: number;
    maxDistance: number;
    meshData: AdaptiveTerrainMeshData;
    stats: AdaptiveTerrainStats;
}

export interface TerrainSculptBrush {
    mode?: TerrainBrushKind;
    radius?: number;
    strength?: number;
    falloff?: TerrainBrushFalloff;
    targetHeight?: number;
}

export declare function buildAdaptiveTerrainMesh(
    config: AdaptiveTerrainConfig,
    lodOptions?: AdaptiveTerrainLodOptions
): AdaptiveTerrainMeshData;

export class AdaptiveTerrain {
    width: number;
    depth: number;
    gridSize: number;
    heights: Float32Array;
    minCellSize: number;
    maxCellSize: number;
    curvatureThreshold: number;
    lodDistanceScale: number;
    lodNearDistance: number;
    origin: [number, number, number];

    constructor(options?: Partial<AdaptiveTerrainConfig>);

    setConfig(patch?: Partial<AdaptiveTerrainConfig>): this;
    setHeights(heights: number[] | Float32Array): this;
    getHeightAt(worldX: number, worldZ: number): number;
    getNormalAt(worldX: number, worldZ: number): THREE.Vector3;
    sculptAtWorld(worldX: number, worldZ: number, brush?: TerrainSculptBrush): boolean;
    buildLOD(lodLevel?: number): AdaptiveTerrainMeshData;
    buildAllLODs(levels?: number, baseDistance?: number): TerrainLodEntry[];
    buildMeshForCamera(cameraPosition: { x: number; y: number; z: number } | [number, number, number]): AdaptiveTerrainMeshData;
    static toBufferGeometry(meshData: AdaptiveTerrainMeshData, targetGeometry?: THREE.BufferGeometry | null): THREE.BufferGeometry;
    createGeometry(lodLevel?: number): THREE.BufferGeometry;
    updateGeometryForCamera(
        geometry: THREE.BufferGeometry,
        cameraPosition: { x: number; y: number; z: number } | [number, number, number],
        moveThreshold?: number
    ): boolean;
    getLastStats(): AdaptiveTerrainStats | null;
}

export default AdaptiveTerrain;
