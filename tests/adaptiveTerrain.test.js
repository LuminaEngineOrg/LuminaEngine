import test from 'node:test';
import assert from 'node:assert/strict';

import { AdaptiveTerrain, buildAdaptiveTerrainMesh } from '../lumina/index.js';

test('AdaptiveTerrain collapses flat regions into large maxCellSize triangles and subdivides curved sculpted hills down to minCellSize', () => {
    const terrain = new AdaptiveTerrain({
        width: 64,
        depth: 64,
        gridSize: 64,
        minCellSize: 1,
        maxCellSize: 16,
        curvatureThreshold: 0.05
    });

    // Completely flat terrain -> huge 16m quads -> 4x4 quads = 32 triangles (vs 8192 uniform = 99.6% savings!)
    const flatMesh = terrain.buildLOD(0);
    assert.equal(flatMesh.stats.uniformTriangleCount, 64 * 64 * 2);
    assert.equal(flatMesh.stats.triangleCount, 32);
    assert.ok(flatMesh.stats.reductionPercent > 99);
    assert.equal(flatMesh.stats.maxLeafCellSize, 16);

    // Sculpt a sharp hill right in the center -> curved area subdivides down to minCellSize (1m)
    terrain.sculptAtWorld(0, 0, { mode: 'raise', radius: 8, strength: 4.5, falloff: 'smooth' });
    assert.ok(terrain.getHeightAt(0, 0) > 4.0);

    const hillMesh = terrain.buildLOD(0);
    assert.ok(hillMesh.stats.triangleCount > flatMesh.stats.triangleCount * 4);
    assert.ok(hillMesh.stats.triangleCount < hillMesh.stats.uniformTriangleCount * 0.5);
    assert.equal(hillMesh.stats.minLeafCellSize, 1);
    assert.equal(hillMesh.stats.maxLeafCellSize, 16);

    // Sculpting lower pushes terrain down below 0
    terrain.sculptAtWorld(18, 18, { mode: 'lower', radius: 6, strength: 3.0 });
    assert.ok(terrain.getHeightAt(18, 18) < -2.5);

    // Normal at peak points straight up (+Y)
    const peakNormal = terrain.getNormalAt(0, 0);
    assert.ok(peakNormal.y > 0.95);
});

test('AdaptiveTerrain respects user minCellSize / maxCellSize bounds and exposes discrete & camera-based LOD API', () => {
    const terrain = new AdaptiveTerrain({
        width: 64,
        depth: 64,
        gridSize: 64,
        minCellSize: 1,
        maxCellSize: 16,
        curvatureThreshold: 0.04,
        lodDistanceScale: 30,
        lodNearDistance: 8
    });

    terrain.sculptAtWorld(-10, -10, { mode: 'raise', radius: 10, strength: 5.0 });
    terrain.sculptAtWorld(12, 8, { mode: 'lower', radius: 9, strength: 4.0 });

    // Tightening minCellSize from 4 -> 1 increases triangle count; lowering maxCellSize from 16 -> 4 also increases triangles
    const coarseMin = buildAdaptiveTerrainMesh({ ...terrain, minCellSize: 4, maxCellSize: 16 });
    const fineMin = buildAdaptiveTerrainMesh({ ...terrain, minCellSize: 1, maxCellSize: 16 });
    assert.ok(fineMin.stats.triangleCount > coarseMin.stats.triangleCount);

    // Discrete LOD chain API (for LODComponent integration)
    const lodChain = terrain.buildAllLODs(4, 30);
    assert.equal(lodChain.length, 4);
    assert.ok(lodChain[0].stats.triangleCount >= lodChain[1].stats.triangleCount);
    assert.ok(lodChain[1].stats.triangleCount >= lodChain[2].stats.triangleCount);
    assert.ok(lodChain[2].stats.triangleCount >= lodChain[3].stats.triangleCount);

    // Continuous camera-dependent LOD: near camera has significantly higher detail than distant camera
    const nearMesh = terrain.buildMeshForCamera([-10, 6, -10]);
    const farMesh = terrain.buildMeshForCamera([180, 120, 180]);
    assert.ok(nearMesh.stats.triangleCount > farMesh.stats.triangleCount);

    // BufferGeometry update with hysteresis
    const geo = terrain.createGeometry(0);
    const rebuilt1 = terrain.updateGeometryForCamera(geo, [-10, 6, -10], 2.0);
    assert.equal(rebuilt1, true);
    const rebuilt2 = terrain.updateGeometryForCamera(geo, [-9.5, 6, -10], 2.0);
    assert.equal(rebuilt2, false); // Within hysteresis threshold
    const rebuilt3 = terrain.updateGeometryForCamera(geo, [150, 90, 150], 2.0);
    assert.equal(rebuilt3, true);
    geo.dispose();
});
