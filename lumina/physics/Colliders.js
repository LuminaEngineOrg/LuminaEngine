// lumina/physics/Colliders.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import { Component } from '../core/Component.js';
import * as THREE from 'three';

export class Collider extends Component {
    constructor(gameObject, offset = new THREE.Vector3()) {
        super(gameObject);
        this.type = 'collider';
        this.offset = offset.clone();
        this.isTrigger = false;
    }
}

export class BoxCollider extends Collider {
    constructor(gameObject, size = new THREE.Vector3(1, 1, 1), offset = new THREE.Vector3()) {
        super(gameObject, offset);
        this.type = 'box';
        this.size = size.clone();
        this.halfSize = this.size.clone().multiplyScalar(0.5);
    }

    setSize(size) {
        this.size.copy(size);
        this.halfSize.copy(size).multiplyScalar(0.5);
    }

    getBox(position) {
        const center = position.clone().add(this.offset);
        const box = new THREE.Box3();
        box.min.copy(center).sub(this.halfSize);
        box.max.copy(center).add(this.halfSize);
        return box;
    }

    /**
     * Extract the 3 orthonormal world axes [uX, uY, uZ] for this OBB given a quaternion.
     * @param {THREE.Quaternion} quaternion
     * @returns {[THREE.Vector3, THREE.Vector3, THREE.Vector3]}
     */
    getWorldAxes(quaternion) {
        const uX = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion).normalize();
        const uY = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
        const uZ = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
        return [uX, uY, uZ];
    }

    /**
     * Projected half-extent of this OBB onto a unit direction vector.
     * @param {[THREE.Vector3, THREE.Vector3, THREE.Vector3]} axes
     * @param {THREE.Vector3} dir
     * @returns {number}
     */
    getProjectedHalfExtent(axes, dir) {
        return (
            this.halfSize.x * Math.abs(axes[0].dot(dir)) +
            this.halfSize.y * Math.abs(axes[1].dot(dir)) +
            this.halfSize.z * Math.abs(axes[2].dot(dir))
        );
    }

    /**
     * Return all 8 world-space corner positions of this OBB.
     * @param {THREE.Vector3} position
     * @param {THREE.Quaternion} quaternion
     * @returns {THREE.Vector3[]}
     */
    getCorners(position, quaternion) {
        const center = position.clone().add(this.offset);
        const [uX, uY, uZ] = this.getWorldAxes(quaternion);
        const hx = this.halfSize.x;
        const hy = this.halfSize.y;
        const hz = this.halfSize.z;

        const corners = [];
        for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
                for (const sz of [-1, 1]) {
                    corners.push(
                        center.clone()
                            .addScaledVector(uX, sx * hx)
                            .addScaledVector(uY, sy * hy)
                            .addScaledVector(uZ, sz * hz)
                    );
                }
            }
        }
        return corners;
    }

    /**
     * World-space corner furthest along `direction`.
     * @param {THREE.Vector3} position
     * @param {THREE.Quaternion} quaternion
     * @param {THREE.Vector3} direction
     * @returns {THREE.Vector3}
     */
    getSupportPoint(position, quaternion, direction) {
        const center = position.clone().add(this.offset);
        const [uX, uY, uZ] = this.getWorldAxes(quaternion);
        return center
            .addScaledVector(uX, (uX.dot(direction) >= 0 ? 1 : -1) * this.halfSize.x)
            .addScaledVector(uY, (uY.dot(direction) >= 0 ? 1 : -1) * this.halfSize.y)
            .addScaledVector(uZ, (uZ.dot(direction) >= 0 ? 1 : -1) * this.halfSize.z);
    }
}

export class SphereCollider extends Collider {
    constructor(gameObject, radius = 0.5, offset = new THREE.Vector3()) {
        super(gameObject, offset);
        this.type = 'sphere';
        this.radius = radius;
    }

    getSphere(position) {
        return new THREE.Sphere(position.clone().add(this.offset), this.radius);
    }

    getBox(position) {
        const center = position.clone().add(this.offset);
        const r = new THREE.Vector3(this.radius, this.radius, this.radius);
        return new THREE.Box3(center.clone().sub(r), center.clone().add(r));
    }
}

export class HeightfieldCollider extends Collider {
    constructor(gameObject, geometry, segmentsX, segmentsZ) {
        super(gameObject);
        this.type = 'heightfield';
        this.geometry = geometry;
        this.segmentsX = segmentsX;
        this.segmentsZ = segmentsZ;
        this.heights = this.createHeightGrid();
        this.width = geometry.parameters.width;
        this.depth = geometry.parameters.height;
    }

    createHeightGrid() {
        const positions = this.geometry.attributes.position.array;
        const grid = [];
        for (let i = 0; i <= this.segmentsZ; i++) {
            const row = [];
            for (let j = 0; j <= this.segmentsX; j++) {
                const height = positions[(i * (this.segmentsX + 1) + j) * 3 + 2];
                row.push(height);
            }
            grid.push(row);
        }
        return grid;
    }

    getHeightAt(worldX, worldZ) {
        const origin = this.gameObject.transform.position;
        const localX = worldX - origin.x;
        const localZ = worldZ - origin.z;

        const u = (localX + this.width / 2) / this.width;
        const v = (localZ + this.depth / 2) / this.depth;

        if (u < 0 || u > 1 || v < 0 || v > 1) {
            return -Infinity;
        }

        const gridX = u * this.segmentsX;
        const gridZ = v * this.segmentsZ;

        const x1 = Math.min(Math.floor(gridX), this.segmentsX - 1);
        const z1 = Math.min(Math.floor(gridZ), this.segmentsZ - 1);

        if (x1 < 0 || z1 < 0) {
            return -Infinity;
        }

        const x2 = Math.min(x1 + 1, this.segmentsX);
        const z2 = Math.min(z1 + 1, this.segmentsZ);

        const fracX = gridX - x1;
        const fracZ = gridZ - z1;

        const h11 = this.heights[z1][x1];
        const h21 = this.heights[z1][x2];
        const h12 = this.heights[z2][x1];
        const h22 = this.heights[z2][x2];

        const ix1 = h11 * (1 - fracX) + h21 * fracX;
        const ix2 = h12 * (1 - fracX) + h22 * fracX;
        const interpolatedHeight = ix1 * (1 - fracZ) + ix2 * fracZ;

        return interpolatedHeight + origin.y;
    }

    /**
     * Compute unit surface normal at (worldX, worldZ) via central finite differences.
     * @param {number} worldX
     * @param {number} worldZ
     * @returns {THREE.Vector3}
     */
    getNormalAt(worldX, worldZ) {
        const epsX = Math.max(this.width / Math.max(this.segmentsX, 1) * 0.5, 0.05);
        const epsZ = Math.max(this.depth / Math.max(this.segmentsZ, 1) * 0.5, 0.05);

        const hC = this.getHeightAt(worldX, worldZ);
        if (hC === -Infinity) return new THREE.Vector3(0, 1, 0);

        let hL = this.getHeightAt(worldX - epsX, worldZ);
        let hR = this.getHeightAt(worldX + epsX, worldZ);
        let hD = this.getHeightAt(worldX, worldZ - epsZ);
        let hU = this.getHeightAt(worldX, worldZ + epsZ);

        if (hL === -Infinity) hL = hC;
        if (hR === -Infinity) hR = hC;
        if (hD === -Infinity) hD = hC;
        if (hU === -Infinity) hU = hC;

        const dHdX = (hR - hL) / (2 * epsX);
        const dHdZ = (hU - hD) / (2 * epsZ);

        return new THREE.Vector3(-dHdX, 1, -dHdZ).normalize();
    }
}

export class MeshCollider extends Collider {
    constructor(gameObject, geometry) {
        super(gameObject);
        this.type = 'mesh';
        this.geometry = geometry;
        console.warn('MeshCollider is not implemented yet. Collision checks will be skipped.');
    }
}
