// lumina/terrain/AdaptiveTerrain.js
// Crack-free curvature-adaptive Quadtree Terrain Mesh & LOD subsystem for LuminaEngine
// Flat regions collapse into large triangles (up to maxCellSize); curved regions subdivide down to minCellSize.
// Supports both discrete LOD chains (LODComponent-ready) and continuous camera-distance quadtree LOD.
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

function nearestPowerOfTwo(value, minPow = 1, maxPow = 256) {
    const clamped = Math.max(minPow, Math.min(maxPow, Math.round(value)));
    let p = 1;
    while (p * 2 <= clamped) p *= 2;
    if (p * 2 <= maxPow && (p * 2 - clamped) < (clamped - p)) {
        p *= 2;
    }
    return Math.max(minPow, Math.min(maxPow, p));
}

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

/**
 * Compute maximum vertical curvature deviation inside a quad [x0..x0+size, z0..z0+size]
 * compared to bilinear interpolation of its 4 corner heights.
 */
function computeQuadCurvatureError(heights, cols, x0, z0, size) {
    const h00 = heights[z0 * cols + x0] ?? 0;
    const h10 = heights[z0 * cols + (x0 + size)] ?? 0;
    const h01 = heights[(z0 + size) * cols + x0] ?? 0;
    const h11 = heights[(z0 + size) * cols + (x0 + size)] ?? 0;

    // Twist / saddle error across the diagonal
    let maxErr = Math.abs(h00 + h11 - h10 - h01) * 0.25;
    const inv = 1 / size;

    // Sample stride keeps large quads super fast while still catching local peaks
    const stride = size > 16 ? 2 : 1;
    for (let dz = 0; dz <= size; dz += stride) {
        const v = dz * inv;
        const rowOffset = (z0 + dz) * cols;
        for (let dx = 0; dx <= size; dx += stride) {
            if ((dx === 0 || dx === size) && (dz === 0 || dz === size)) continue;
            const u = dx * inv;
            const interp =
                h00 * (1 - u) * (1 - v) +
                h10 * u * (1 - v) +
                h01 * (1 - u) * v +
                h11 * u * v;
            const actual = heights[rowOffset + x0 + dx] ?? 0;
            const err = Math.abs(actual - interp);
            if (err > maxErr) maxErr = err;
        }
    }

    // Always also check exact center & 4 edge midpoints
    const half = size >> 1;
    if (half >= 1) {
        const checks = [
            [x0 + half, z0 + half, (h00 + h10 + h01 + h11) * 0.25],
            [x0 + half, z0, (h00 + h10) * 0.5],
            [x0 + half, z0 + size, (h01 + h11) * 0.5],
            [x0, z0 + half, (h00 + h01) * 0.5],
            [x0 + size, z0 + half, (h10 + h11) * 0.5]
        ];
        for (const [gx, gz, expected] of checks) {
            const err = Math.abs((heights[gz * cols + gx] ?? 0) - expected);
            if (err > maxErr) maxErr = err;
        }
    }

    return maxErr;
}

/**
 * Build a crack-free curvature-adaptive quadtree mesh from a heightfield.
 *
 * @param {Object} config
 * @param {number} config.width - World width in meters
 * @param {number} config.depth - World depth in meters
 * @param {number} config.gridSize - Power-of-two heightfield cells per side (e.g. 32, 64, 128)
 * @param {number[]|Float32Array} config.heights - (gridSize + 1)^2 height samples
 * @param {number} [config.minCellSize] - Smallest allowed quad size in meters (curved areas)
 * @param {number} [config.maxCellSize] - Largest allowed quad size in meters (flat areas)
 * @param {number} [config.curvatureThreshold=0.06] - Max vertical error (meters) before subdividing
 * @param {Object} [lodOptions]
 * @param {number} [lodOptions.lodLevel=0] - Discrete LOD level (0 = highest detail)
 * @param {{ x: number, y: number, z: number } | [number, number, number] | null} [lodOptions.cameraPosition=null]
 * @param {number} [lodOptions.lodDistanceScale=45] - Distance (meters) where error tolerance doubles
 * @param {number} [lodOptions.lodNearDistance=10] - Distance within which full curvature detail is kept
 * @param {[number, number, number]} [lodOptions.terrainOrigin=[0, 0, 0]]
 */
export function buildAdaptiveTerrainMesh(config, lodOptions = {}) {
    const gridSize = nearestPowerOfTwo(config.gridSize ?? 64, 4, 256);
    const cols = gridSize + 1;
    const width = Math.max(1, Number(config.width) || 64);
    const depth = Math.max(1, Number(config.depth) || 64);
    const heights = config.heights;

    const baseCellSize = Math.min(width, depth) / gridSize;
    const lodLevel = Math.max(0, Math.floor(lodOptions.lodLevel ?? 0));

    const requestedMinCells = nearestPowerOfTwo(
        (config.minCellSize ?? baseCellSize) / baseCellSize,
        1,
        gridSize
    );
    const requestedMaxCells = nearestPowerOfTwo(
        (config.maxCellSize ?? Math.max(baseCellSize * 8, width / 4)) / baseCellSize,
        requestedMinCells,
        gridSize
    );

    // Discrete LOD raises minimum cell size and error threshold cleanly
    const minCells = Math.min(requestedMaxCells, requestedMinCells * (1 << lodLevel));
    const maxCells = Math.max(minCells, requestedMaxCells);
    const baseThreshold = Math.max(0.001, Number(config.curvatureThreshold ?? 0.06));
    const lodThreshold = baseThreshold * (1 + lodLevel * 1.5);

    let camX = 0, camY = 0, camZ = 0;
    let hasCam = false;
    if (lodOptions.cameraPosition) {
        hasCam = true;
        if (Array.isArray(lodOptions.cameraPosition)) {
            [camX, camY, camZ] = lodOptions.cameraPosition;
        } else {
            camX = lodOptions.cameraPosition.x ?? 0;
            camY = lodOptions.cameraPosition.y ?? 0;
            camZ = lodOptions.cameraPosition.z ?? 0;
        }
    }
    const origin = lodOptions.terrainOrigin ?? [0, 0, 0];
    const lodDistanceScale = Math.max(5, Number(lodOptions.lodDistanceScale ?? 45));
    const lodNearDistance = Math.max(0, Number(lodOptions.lodNearDistance ?? 10));

    // 1. Recursive curvature + distance quadtree subdivision
    /** @type {Array<{ x: number, z: number, size: number }>} */
    let leaves = [];

    const subdivide = (x0, z0, size) => {
        if (size > maxCells) {
            const half = size >> 1;
            subdivide(x0, z0, half);
            subdivide(x0 + half, z0, half);
            subdivide(x0, z0 + half, half);
            subdivide(x0 + half, z0 + half, half);
            return;
        }

        if (size <= minCells) {
            leaves.push({ x: x0, z: z0, size });
            return;
        }

        let effectiveMinCells = minCells;
        let effectiveThreshold = lodThreshold;

        if (hasCam) {
            const cx = x0 + (size >> 1);
            const cz = z0 + (size >> 1);
            const wx = origin[0] + (cx / gridSize - 0.5) * width;
            const wz = origin[2] + (cz / gridSize - 0.5) * depth;
            const wy = origin[1] + (heights[cz * cols + cx] ?? 0);
            const dist = Math.hypot(wx - camX, wy - camY, wz - camZ);
            const excess = Math.max(0, dist - lodNearDistance);
            const distFactor = 1 + excess / lodDistanceScale;
            effectiveThreshold = lodThreshold * distFactor;
            if (distFactor > 2.2) {
                const extraShift = Math.min(4, Math.floor(Math.log2(distFactor)));
                effectiveMinCells = Math.min(maxCells, minCells * (1 << extraShift));
            }
        }

        if (size <= effectiveMinCells) {
            leaves.push({ x: x0, z: z0, size });
            return;
        }

        const err = computeQuadCurvatureError(heights, cols, x0, z0, size);
        if (err > effectiveThreshold) {
            const half = size >> 1;
            subdivide(x0, z0, half);
            subdivide(x0 + half, z0, half);
            subdivide(x0, z0 + half, half);
            subdivide(x0 + half, z0 + half, half);
        } else {
            leaves.push({ x: x0, z: z0, size });
        }
    };

    subdivide(0, 0, gridSize);

    // 2. Enforce 2:1 restricted quadtree balance so adjacent leaves differ by at most 1 level
    const cellSizeGrid = new Uint16Array(gridSize * gridSize);
    const fillGrid = () => {
        for (let i = 0; i < leaves.length; i++) {
            const l = leaves[i];
            for (let dz = 0; dz < l.size; dz++) {
                const row = (l.z + dz) * gridSize + l.x;
                for (let dx = 0; dx < l.size; dx++) {
                    cellSizeGrid[row + dx] = l.size;
                }
            }
        }
    };

    for (let pass = 0; pass < 8; pass++) {
        fillGrid();
        let splitAny = false;
        const nextLeaves = [];

        for (let i = 0; i < leaves.length; i++) {
            const l = leaves[i];
            let mustSplit = false;
            if (l.size > 1) {
                const limit = l.size >> 1;
                // Check North edge
                if (!mustSplit && l.z > 0) {
                    const row = (l.z - 1) * gridSize;
                    for (let dx = 0; dx < l.size; dx++) {
                        if (cellSizeGrid[row + l.x + dx] < limit) { mustSplit = true; break; }
                    }
                }
                // Check South edge
                if (!mustSplit && l.z + l.size < gridSize) {
                    const row = (l.z + l.size) * gridSize;
                    for (let dx = 0; dx < l.size; dx++) {
                        if (cellSizeGrid[row + l.x + dx] < limit) { mustSplit = true; break; }
                    }
                }
                // Check West edge
                if (!mustSplit && l.x > 0) {
                    for (let dz = 0; dz < l.size; dz++) {
                        if (cellSizeGrid[(l.z + dz) * gridSize + (l.x - 1)] < limit) { mustSplit = true; break; }
                    }
                }
                // Check East edge
                if (!mustSplit && l.x + l.size < gridSize) {
                    for (let dz = 0; dz < l.size; dz++) {
                        if (cellSizeGrid[(l.z + dz) * gridSize + (l.x + l.size)] < limit) { mustSplit = true; break; }
                    }
                }
            }

            if (mustSplit) {
                splitAny = true;
                const half = l.size >> 1;
                nextLeaves.push(
                    { x: l.x, z: l.z, size: half },
                    { x: l.x + half, z: l.z, size: half },
                    { x: l.x, z: l.z + half, size: half },
                    { x: l.x + half, z: l.z + half, size: half }
                );
            } else {
                nextLeaves.push(l);
            }
        }

        leaves = nextLeaves;
        if (!splitAny) break;
    }

    fillGrid();

    // 3. Emit shared vertices + crack-free stitched triangles
    const vertIndexMap = new Int32Array(cols * cols).fill(-1);
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const stepX = width / gridSize;
    const stepZ = depth / gridSize;

    const getOrAddVertex = (gx, gz) => {
        const key = gz * cols + gx;
        const existing = vertIndexMap[key];
        if (existing !== -1) return existing;

        const u = gx / gridSize;
        const v = gz / gridSize;
        const wx = (u - 0.5) * width;
        const wz = (v - 0.5) * depth;
        const wy = heights[key] ?? 0;

        // Smooth heightfield normal via central differences
        const hL = heights[gz * cols + Math.max(0, gx - 1)] ?? wy;
        const hR = heights[gz * cols + Math.min(gridSize, gx + 1)] ?? wy;
        const hU = heights[Math.max(0, gz - 1) * cols + gx] ?? wy;
        const hD = heights[Math.min(gridSize, gz + 1) * cols + gx] ?? wy;
        const dxSpan = (Math.min(gridSize, gx + 1) - Math.max(0, gx - 1)) * stepX || stepX;
        const dzSpan = (Math.min(gridSize, gz + 1) - Math.max(0, gz - 1)) * stepZ || stepZ;

        const nx = (hL - hR) / dxSpan;
        const ny = 1.0;
        const nz = (hU - hD) / dzSpan;
        const nLen = Math.hypot(nx, ny, nz) || 1;

        const idx = positions.length / 3;
        positions.push(wx, wy, wz);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        uvs.push(u, v);
        vertIndexMap[key] = idx;
        return idx;
    };

    let minLeafSize = gridSize;
    let maxLeafSize = 1;

    for (let i = 0; i < leaves.length; i++) {
        const l = leaves[i];
        const s = l.size;
        if (s < minLeafSize) minLeafSize = s;
        if (s > maxLeafSize) maxLeafSize = s;

        const x0 = l.x;
        const z0 = l.z;
        const x1 = x0 + s;
        const z1 = z0 + s;
        const half = s >> 1;

        const splitN = s > 1 && z0 > 0 && cellSizeGrid[(z0 - 1) * gridSize + x0] < s;
        const splitS = s > 1 && z1 < gridSize && cellSizeGrid[z1 * gridSize + x0] < s;
        const splitW = s > 1 && x0 > 0 && cellSizeGrid[z0 * gridSize + (x0 - 1)] < s;
        const splitE = s > 1 && x1 < gridSize && cellSizeGrid[z0 * gridSize + x1] < s;

        const tl = getOrAddVertex(x0, z0);
        const tr = getOrAddVertex(x1, z0);
        const bl = getOrAddVertex(x0, z1);
        const br = getOrAddVertex(x1, z1);

        if (!splitN && !splitS && !splitW && !splitE) {
            // Simple 2-triangle quad (CCW facing +Y)
            indices.push(tl, bl, tr, tr, bl, br);
        } else {
            // Crack-free fan from quad center to corners + active edge midpoints
            const center = getOrAddVertex(x0 + half, z0 + half);
            const ring = [tl];
            if (splitW) ring.push(getOrAddVertex(x0, z0 + half));
            ring.push(bl);
            if (splitS) ring.push(getOrAddVertex(x0 + half, z1));
            ring.push(br);
            if (splitE) ring.push(getOrAddVertex(x1, z0 + half));
            ring.push(tr);
            if (splitN) ring.push(getOrAddVertex(x0 + half, z0));

            for (let r = 0; r < ring.length; r++) {
                const a = ring[r];
                const b = ring[(r + 1) % ring.length];
                indices.push(center, a, b);
            }
        }
    }

    const triangleCount = indices.length / 3;
    const uniformTriangleCount = gridSize * gridSize * 2;
    const reductionPercent = Math.max(
        0,
        Math.round((1 - triangleCount / Math.max(1, uniformTriangleCount)) * 1000) / 10
    );

    return {
        positions,
        normals,
        uvs,
        indices,
        stats: {
            leafCount: leaves.length,
            vertexCount: positions.length / 3,
            triangleCount,
            uniformTriangleCount,
            reductionPercent,
            minLeafCellSize: minLeafSize * baseCellSize,
            maxLeafCellSize: maxLeafSize * baseCellSize,
            lodLevel
        }
    };
}

/**
 * Runtime AdaptiveTerrain controller with sculpting, height/normal queries,
 * discrete LOD generation (for LODComponent), and continuous camera-driven LOD updates.
 */
export class AdaptiveTerrain {
    constructor(options = {}) {
        this.width = Math.max(1, Number(options.width ?? 64));
        this.depth = Math.max(1, Number(options.depth ?? 64));
        this.gridSize = nearestPowerOfTwo(options.gridSize ?? 64, 4, 256);
        const expected = (this.gridSize + 1) * (this.gridSize + 1);
        this.heights = options.heights && options.heights.length === expected
            ? Float32Array.from(options.heights)
            : new Float32Array(expected);

        const baseCell = Math.min(this.width, this.depth) / this.gridSize;
        this.minCellSize = Number(options.minCellSize ?? baseCell);
        this.maxCellSize = Number(options.maxCellSize ?? Math.max(baseCell * 8, this.width / 4));
        this.curvatureThreshold = Number(options.curvatureThreshold ?? 0.06);
        this.lodDistanceScale = Number(options.lodDistanceScale ?? 45);
        this.lodNearDistance = Number(options.lodNearDistance ?? 10);
        this.origin = Array.isArray(options.origin) ? [...options.origin] : [0, 0, 0];

        this._lastCamPos = null;
        this._lastStats = null;
        this._dirty = true;
    }

    setConfig(patch = {}) {
        if (patch.minCellSize !== undefined) this.minCellSize = Math.max(0.1, Number(patch.minCellSize));
        if (patch.maxCellSize !== undefined) this.maxCellSize = Math.max(this.minCellSize, Number(patch.maxCellSize));
        if (patch.curvatureThreshold !== undefined) this.curvatureThreshold = Math.max(0.001, Number(patch.curvatureThreshold));
        if (patch.lodDistanceScale !== undefined) this.lodDistanceScale = Math.max(5, Number(patch.lodDistanceScale));
        if (patch.lodNearDistance !== undefined) this.lodNearDistance = Math.max(0, Number(patch.lodNearDistance));
        if (Array.isArray(patch.origin)) this.origin = [...patch.origin];
        this._dirty = true;
        return this;
    }

    setHeights(heights) {
        const expected = (this.gridSize + 1) * (this.gridSize + 1);
        if (heights.length === expected) {
            this.heights = Float32Array.from(heights);
            this._dirty = true;
        }
        return this;
    }

    /**
     * Exact bilinear height query at world (worldX, worldZ).
     */
    getHeightAt(worldX, worldZ) {
        const cols = this.gridSize + 1;
        const u = clamp((worldX - this.origin[0]) / this.width + 0.5, 0, 1);
        const v = clamp((worldZ - this.origin[2]) / this.depth + 0.5, 0, 1);
        const fx = u * this.gridSize;
        const fz = v * this.gridSize;
        const x0 = Math.min(this.gridSize - 1, Math.floor(fx));
        const z0 = Math.min(this.gridSize - 1, Math.floor(fz));
        const tx = fx - x0;
        const tz = fz - z0;

        const h00 = this.heights[z0 * cols + x0];
        const h10 = this.heights[z0 * cols + x0 + 1];
        const h01 = this.heights[(z0 + 1) * cols + x0];
        const h11 = this.heights[(z0 + 1) * cols + x0 + 1];

        const hTop = h00 + (h10 - h00) * tx;
        const hBot = h01 + (h11 - h01) * tx;
        return this.origin[1] + hTop + (hBot - hTop) * tz;
    }

    /**
     * Surface normal at world (worldX, worldZ).
     */
    getNormalAt(worldX, worldZ) {
        const eps = Math.min(this.width, this.depth) / this.gridSize;
        const hL = this.getHeightAt(worldX - eps, worldZ);
        const hR = this.getHeightAt(worldX + eps, worldZ);
        const hU = this.getHeightAt(worldX, worldZ - eps);
        const hD = this.getHeightAt(worldX, worldZ + eps);
        return new THREE.Vector3(hL - hR, 2 * eps, hU - hD).normalize();
    }

    /**
     * Sculpt the terrain heightfield at world (worldX, worldZ).
     * @param {number} worldX
     * @param {number} worldZ
     * @param {{ mode?: 'raise'|'lower'|'smooth'|'flatten', radius?: number, strength?: number, falloff?: 'smooth'|'linear'|'sharp', targetHeight?: number }} [brush]
     */
    sculptAtWorld(worldX, worldZ, brush = {}) {
        const mode = brush.mode ?? 'raise';
        const radius = Math.max(0.25, Number(brush.radius ?? 5));
        const strength = Number(brush.strength ?? 0.4);
        const falloffKind = brush.falloff ?? 'smooth';

        const cols = this.gridSize + 1;
        const u = (worldX - this.origin[0]) / this.width + 0.5;
        const v = (worldZ - this.origin[2]) / this.depth + 0.5;
        const cx = u * this.gridSize;
        const cz = v * this.gridSize;
        const radiusX = (radius / this.width) * this.gridSize;
        const radiusZ = (radius / this.depth) * this.gridSize;

        const minX = Math.max(0, Math.floor(cx - radiusX));
        const maxX = Math.min(this.gridSize, Math.ceil(cx + radiusX));
        const minZ = Math.max(0, Math.floor(cz - radiusZ));
        const maxZ = Math.min(this.gridSize, Math.ceil(cz + radiusZ));
        if (minX > maxX || minZ > maxZ) return false;

        const centerIdx =
            clamp(Math.round(cz), 0, this.gridSize) * cols +
            clamp(Math.round(cx), 0, this.gridSize);
        const flattenTarget = brush.targetHeight ?? this.heights[centerIdx] ?? 0;

        const snapshot = mode === 'smooth' ? Float32Array.from(this.heights) : this.heights;
        let modified = false;

        for (let gz = minZ; gz <= maxZ; gz++) {
            const dzNorm = (gz - cz) / Math.max(0.001, radiusZ);
            for (let gx = minX; gx <= maxX; gx++) {
                const dxNorm = (gx - cx) / Math.max(0.001, radiusX);
                const d = Math.hypot(dxNorm, dzNorm);
                if (d > 1) continue;

                let weight = 1 - d;
                if (falloffKind === 'smooth') {
                    weight = Math.cos(d * Math.PI * 0.5);
                    weight = weight * weight;
                } else if (falloffKind === 'sharp') {
                    weight = Math.pow(1 - d, 0.45);
                }

                const idx = gz * cols + gx;
                if (mode === 'raise') {
                    this.heights[idx] += strength * weight;
                } else if (mode === 'lower') {
                    this.heights[idx] -= strength * weight;
                } else if (mode === 'flatten') {
                    this.heights[idx] += (flattenTarget - this.heights[idx]) * Math.min(1, weight * Math.max(0.2, strength));
                } else if (mode === 'smooth') {
                    let sum = 0;
                    let cnt = 0;
                    for (let oz = -1; oz <= 1; oz++) {
                        for (let ox = -1; ox <= 1; ox++) {
                            const nx = gx + ox;
                            const nz = gz + oz;
                            if (nx >= 0 && nx < cols && nz >= 0 && nz < cols) {
                                sum += snapshot[nz * cols + nx];
                                cnt += 1;
                            }
                        }
                    }
                    const avg = cnt > 0 ? sum / cnt : snapshot[idx];
                    this.heights[idx] = snapshot[idx] + (avg - snapshot[idx]) * Math.min(1, weight * Math.max(0.25, strength));
                }
                modified = true;
            }
        }

        if (modified) this._dirty = true;
        return modified;
    }

    /**
     * Build adaptive mesh data for a specific discrete LOD level (0 = highest detail).
     */
    buildLOD(lodLevel = 0) {
        const res = buildAdaptiveTerrainMesh(this, {
            lodLevel,
            terrainOrigin: this.origin
        });
        this._lastStats = res.stats;
        return res;
    }

    /**
     * Build a complete discrete LOD chain (usable directly with LuminaEngine LODComponent).
     * @param {number} [levels=4]
     * @param {number} [baseDistance=35]
     */
    buildAllLODs(levels = 4, baseDistance = 35) {
        const count = Math.max(1, Math.min(6, Math.floor(levels)));
        const chain = [];
        for (let level = 0; level < count; level++) {
            const meshData = this.buildLOD(level);
            const maxDistance = level === count - 1 ? Infinity : baseDistance * (1 << level);
            chain.push({
                level,
                maxDistance,
                meshData,
                stats: meshData.stats
            });
        }
        return chain;
    }

    /**
     * Build continuous camera-dependent quadtree LOD mesh data.
     */
    buildMeshForCamera(cameraPosition) {
        const res = buildAdaptiveTerrainMesh(this, {
            lodLevel: 0,
            cameraPosition,
            lodDistanceScale: this.lodDistanceScale,
            lodNearDistance: this.lodNearDistance,
            terrainOrigin: this.origin
        });
        this._lastStats = res.stats;
        return res;
    }

    /**
     * Convert adaptive mesh data into a Three.js BufferGeometry.
     */
    static toBufferGeometry(meshData, targetGeometry = null) {
        const geo = targetGeometry || new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(meshData.positions, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(meshData.normals, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(meshData.uvs, 2));
        geo.setIndex(meshData.indices);
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        return geo;
    }

    createGeometry(lodLevel = 0) {
        return AdaptiveTerrain.toBufferGeometry(this.buildLOD(lodLevel));
    }

    /**
     * Update an existing THREE.BufferGeometry for camera-dependent LOD with movement hysteresis.
     * Returns true if geometry was rebuilt.
     */
    updateGeometryForCamera(geometry, cameraPosition, moveThreshold = 2.5) {
        if (!geometry || !cameraPosition) return false;
        const cx = Array.isArray(cameraPosition) ? cameraPosition[0] : cameraPosition.x;
        const cy = Array.isArray(cameraPosition) ? cameraPosition[1] : cameraPosition.y;
        const cz = Array.isArray(cameraPosition) ? cameraPosition[2] : cameraPosition.z;

        if (!this._dirty && this._lastCamPos) {
            const moved = Math.hypot(cx - this._lastCamPos[0], cy - this._lastCamPos[1], cz - this._lastCamPos[2]);
            if (moved < moveThreshold) return false;
        }

        const meshData = this.buildMeshForCamera([cx, cy, cz]);
        AdaptiveTerrain.toBufferGeometry(meshData, geometry);
        this._lastCamPos = [cx, cy, cz];
        this._dirty = false;
        return true;
    }

    getLastStats() {
        return this._lastStats;
    }
}

export default AdaptiveTerrain;
