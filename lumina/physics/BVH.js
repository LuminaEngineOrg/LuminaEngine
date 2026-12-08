// lumina/physics/BVH.js
// Fast Axis-Aligned Bounding Volume Hierarchy (BVH) for static MeshCollider triangle queries & raycasting
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _h = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Vector3();

/**
 * Closest point on triangle (a, b, c) to point p (Ericson, Real-Time Collision Detection).
 * @param {THREE.Vector3} p
 * @param {THREE.Vector3} a
 * @param {THREE.Vector3} b
 * @param {THREE.Vector3} c
 * @param {THREE.Vector3} [out]
 * @returns {THREE.Vector3}
 */
export function closestPointOnTriangle(p, a, b, c, out = new THREE.Vector3()) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
    const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;

    const d1 = abx * apx + aby * apy + abz * apz;
    const d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return out.copy(a);

    const bpx = p.x - b.x, bpy = p.y - b.y, bpz = p.z - b.z;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return out.copy(b);

    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        return out.set(a.x + abx * v, a.y + aby * v, a.z + abz * v);
    }

    const cpx = p.x - c.x, cpy = p.y - c.y, cpz = p.z - c.z;
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return out.copy(c);

    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
        const w = d2 / (d2 - d6);
        return out.set(a.x + acx * w, a.y + acy * w, a.z + acz * w);
    }

    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
        const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
        return out.set(b.x + (c.x - b.x) * w, b.y + (c.y - b.y) * w, b.z + (c.z - b.z) * w);
    }

    const denom = 1 / (va + vb + vc);
    const v = vb * denom;
    const w = vc * denom;
    return out.set(
        a.x + abx * v + acx * w,
        a.y + aby * v + acy * w,
        a.z + abz * v + acz * w
    );
}

/**
 * Möller–Trumbore ray-triangle intersection (returns distance t >= 0 or -1 on miss).
 */
export function intersectRayTriangle(origin, dir, a, b, c, doubleSided = true) {
    _e1.subVectors(b, a);
    _e2.subVectors(c, a);
    _h.crossVectors(dir, _e2);
    const det = _e1.dot(_h);

    if (doubleSided) {
        if (Math.abs(det) < 1e-8) return -1;
    } else if (det < 1e-8) {
        return -1;
    }

    const invDet = 1 / det;
    _s.subVectors(origin, a);
    const u = invDet * _s.dot(_h);
    if (u < 0 || u > 1) return -1;

    _q.crossVectors(_s, _e1);
    const v = invDet * dir.dot(_q);
    if (v < 0 || u + v > 1) return -1;

    const t = invDet * _e2.dot(_q);
    return t >= 0 ? t : -1;
}

/**
 * Triangle Bounding Volume Hierarchy for arbitrary Three.js BufferGeometry.
 */
export class TriangleBVH {
    /**
     * @param {THREE.BufferGeometry} geometry
     * @param {Object} [options]
     * @param {number} [options.maxLeafTriangles=6]
     * @param {number} [options.maxDepth=24]
     */
    constructor(geometry, options = {}) {
        this.maxLeafTriangles = Math.max(Math.floor(options.maxLeafTriangles ?? 6), 1);
        this.maxDepth = Math.max(Math.floor(options.maxDepth ?? 24), 4);

        const posAttr = geometry?.attributes?.position;
        if (!posAttr || posAttr.count < 3) {
            this.positions = new Float32Array(0);
            this.triangleCount = 0;
            this.bounds = new THREE.Box3();
            this.root = null;
            return;
        }

        // Flatten triangles into packed Float32Array (9 floats per triangle) for cache-friendly traversal
        const indexAttr = geometry.index;
        const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
        this.triangleCount = triCount;
        this.positions = new Float32Array(triCount * 9);
        const centroids = new Float32Array(triCount * 3);
        const triIndices = new Int32Array(triCount);

        for (let t = 0; t < triCount; t++) {
            triIndices[t] = t;
            const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
            const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
            const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

            const base = t * 9;
            const x0 = posAttr.getX(i0), y0 = posAttr.getY(i0), z0 = posAttr.getZ(i0);
            const x1 = posAttr.getX(i1), y1 = posAttr.getY(i1), z1 = posAttr.getZ(i1);
            const x2 = posAttr.getX(i2), y2 = posAttr.getY(i2), z2 = posAttr.getZ(i2);

            this.positions[base] = x0;     this.positions[base + 1] = y0; this.positions[base + 2] = z0;
            this.positions[base + 3] = x1; this.positions[base + 4] = y1; this.positions[base + 5] = z1;
            this.positions[base + 6] = x2; this.positions[base + 7] = y2; this.positions[base + 8] = z2;

            centroids[t * 3] = (x0 + x1 + x2) / 3;
            centroids[t * 3 + 1] = (y0 + y1 + y2) / 3;
            centroids[t * 3 + 2] = (z0 + z1 + z2) / 3;
        }

        this._triOrder = triIndices;
        this.root = this._buildNode(0, triCount, centroids, 0);
        this.bounds = this.root ? this.root.bounds.clone() : new THREE.Box3();
    }

    _computeRangeBounds(start, end) {
        const minX = { v: Infinity }, minY = { v: Infinity }, minZ = { v: Infinity };
        const maxX = { v: -Infinity }, maxY = { v: -Infinity }, maxZ = { v: -Infinity };
        const pos = this.positions;
        const order = this._triOrder;

        for (let i = start; i < end; i++) {
            const base = order[i] * 9;
            for (let k = 0; k < 9; k += 3) {
                const x = pos[base + k];
                const y = pos[base + k + 1];
                const z = pos[base + k + 2];
                if (x < minX.v) minX.v = x;
                if (y < minY.v) minY.v = y;
                if (z < minZ.v) minZ.v = z;
                if (x > maxX.v) maxX.v = x;
                if (y > maxY.v) maxY.v = y;
                if (z > maxZ.v) maxZ.v = z;
            }
        }

        return new THREE.Box3(
            new THREE.Vector3(minX.v, minY.v, minZ.v),
            new THREE.Vector3(maxX.v, maxY.v, maxZ.v)
        );
    }

    _buildNode(start, end, centroids, depth) {
        const count = end - start;
        const bounds = this._computeRangeBounds(start, end);

        if (count <= this.maxLeafTriangles || depth >= this.maxDepth) {
            return { bounds, start, end, left: null, right: null };
        }

        const extX = bounds.max.x - bounds.min.x;
        const extY = bounds.max.y - bounds.min.y;
        const extZ = bounds.max.z - bounds.min.z;
        const axis = extX >= extY && extX >= extZ ? 0 : (extY >= extZ ? 1 : 2);
        const splitPos = (
            axis === 0 ? (bounds.min.x + bounds.max.x)
                : axis === 1 ? (bounds.min.y + bounds.max.y)
                    : (bounds.min.z + bounds.max.z)
        ) * 0.5;

        // Partition in-place around midpoint
        const order = this._triOrder;
        let i = start;
        let j = end - 1;
        while (i <= j) {
            if (centroids[order[i] * 3 + axis] < splitPos) {
                i++;
            } else {
                const tmp = order[i];
                order[i] = order[j];
                order[j] = tmp;
                j--;
            }
        }

        let mid = i;
        if (mid === start || mid === end) {
            mid = start + (count >> 1);
        }

        return {
            bounds,
            start,
            end,
            left: this._buildNode(start, mid, centroids, depth + 1),
            right: this._buildNode(mid, end, centroids, depth + 1)
        };
    }

    /**
     * Read vertices (a, b, c) of triangle index `triIdx` into provided Vector3 targets.
     */
    getTriangle(triIdx, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()) {
        const base = triIdx * 9;
        const p = this.positions;
        a.set(p[base], p[base + 1], p[base + 2]);
        b.set(p[base + 3], p[base + 4], p[base + 5]);
        c.set(p[base + 6], p[base + 7], p[base + 8]);
        return { a, b, c };
    }

    /**
     * Query all triangle indices whose leaf BVH bounds intersect `localBox`.
     * @param {THREE.Box3} localBox
     * @param {number[]} [out=[]]
     * @returns {number[]}
     */
    queryAABB(localBox, out = []) {
        if (!this.root) return out;
        const stack = [this.root];
        const order = this._triOrder;

        while (stack.length > 0) {
            const node = stack.pop();
            if (!node.bounds.intersectsBox(localBox)) continue;

            if (!node.left && !node.right) {
                for (let i = node.start; i < node.end; i++) {
                    out.push(order[i]);
                }
            } else {
                if (node.left) stack.push(node.left);
                if (node.right) stack.push(node.right);
            }
        }

        return out;
    }

    /**
     * Raycast in local mesh space against BVH triangles.
     * @param {THREE.Ray} localRay
     * @param {number} [maxDist=Infinity]
     * @param {boolean} [doubleSided=true]
     * @returns {{ distance: number, point: THREE.Vector3, normal: THREE.Vector3, triangleIndex: number } | null}
     */
    raycast(localRay, maxDist = Infinity, doubleSided = true) {
        if (!this.root) return null;

        let closestDist = maxDist;
        let hitTri = -1;
        const hitBoxPt = new THREE.Vector3();
        const stack = [this.root];
        const order = this._triOrder;

        while (stack.length > 0) {
            const node = stack.pop();
            const boxHit = localRay.intersectBox(node.bounds, hitBoxPt);
            if (!boxHit) continue;
            if (boxHit.distanceTo(localRay.origin) > closestDist) continue;

            if (!node.left && !node.right) {
                for (let i = node.start; i < node.end; i++) {
                    const triIdx = order[i];
                    this.getTriangle(triIdx, _v0, _v1, _v2);
                    const t = intersectRayTriangle(localRay.origin, localRay.direction, _v0, _v1, _v2, doubleSided);
                    if (t >= 0 && t < closestDist) {
                        closestDist = t;
                        hitTri = triIdx;
                    }
                }
            } else {
                if (node.left) stack.push(node.left);
                if (node.right) stack.push(node.right);
            }
        }

        if (hitTri === -1) return null;

        this.getTriangle(hitTri, _v0, _v1, _v2);
        const normal = _e1.subVectors(_v1, _v0).cross(_e2.subVectors(_v2, _v0)).normalize();
        if (normal.dot(localRay.direction) > 0) {
            normal.negate();
        }
        const point = localRay.origin.clone().addScaledVector(localRay.direction, closestDist);

        return {
            distance: closestDist,
            point,
            normal,
            triangleIndex: hitTri
        };
    }
}

export default TriangleBVH;

