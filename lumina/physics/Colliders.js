// lumina/physics/Colliders.js
// Collision shapes (Box OBB, Sphere, Capsule, Heightfield, Static BVH Mesh) & CollisionLayers bitmasks
// author: Nazaryan A.K.
// github: @Sl1dee36

import { Component } from '../core/Component.js';
import { TriangleBVH } from './BVH.js';
import * as THREE from 'three';

export const CollisionLayers = Object.freeze({
    NONE: 0,
    DEFAULT: 1 << 0,
    PLAYER: 1 << 1,
    ENEMY: 1 << 2,
    ENVIRONMENT: 1 << 3,
    PROJECTILE: 1 << 4,
    TRIGGER: 1 << 5,
    CUSTOM_1: 1 << 6,
    CUSTOM_2: 1 << 7,
    ALL: 0xffffffff
});

const IDENTITY_QUAT = new THREE.Quaternion();
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);

export class Collider extends Component {
    constructor(gameObject, offset = new THREE.Vector3(), options = {}) {
        super(gameObject);
        this.type = 'collider';
        this.offset = offset ? offset.clone() : new THREE.Vector3();
        this.isTrigger = Boolean(options.isTrigger ?? false);
        this.layer = options.layer ?? CollisionLayers.DEFAULT;
        this.collisionMask = options.collisionMask ?? CollisionLayers.ALL;
    }

    setLayer(layer, collisionMask) {
        this.layer = layer;
        if (collisionMask !== undefined) {
            this.collisionMask = collisionMask;
        }
        return this;
    }

    canCollideWith(otherCollider) {
        if (!otherCollider) return false;
        return ((this.layer & otherCollider.collisionMask) !== 0) &&
            ((otherCollider.layer & this.collisionMask) !== 0);
    }

    getWorldAABB(position, _quaternion = IDENTITY_QUAT, _scale = UNIT_SCALE) {
        const c = position.clone().add(this.offset);
        return new THREE.Box3(c.clone(), c.clone());
    }
}

export class BoxCollider extends Collider {
    constructor(gameObject, size = new THREE.Vector3(1, 1, 1), offset = new THREE.Vector3(), options = {}) {
        super(gameObject, offset, options);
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

    getWorldAABB(position, quaternion = IDENTITY_QUAT) {
        const center = position.clone().add(this.offset);
        const [uX, uY, uZ] = this.getWorldAxes(quaternion);
        const hx = this.halfSize.x;
        const hy = this.halfSize.y;
        const hz = this.halfSize.z;

        const ex = Math.abs(uX.x) * hx + Math.abs(uY.x) * hy + Math.abs(uZ.x) * hz;
        const ey = Math.abs(uX.y) * hx + Math.abs(uY.y) * hy + Math.abs(uZ.y) * hz;
        const ez = Math.abs(uX.z) * hx + Math.abs(uY.z) * hy + Math.abs(uZ.z) * hz;

        return new THREE.Box3(
            new THREE.Vector3(center.x - ex, center.y - ey, center.z - ez),
            new THREE.Vector3(center.x + ex, center.y + ey, center.z + ez)
        );
    }

    getWorldAxes(quaternion = IDENTITY_QUAT) {
        const uX = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion).normalize();
        const uY = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
        const uZ = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
        return [uX, uY, uZ];
    }

    getProjectedHalfExtent(axes, dir) {
        return (
            this.halfSize.x * Math.abs(axes[0].dot(dir)) +
            this.halfSize.y * Math.abs(axes[1].dot(dir)) +
            this.halfSize.z * Math.abs(axes[2].dot(dir))
        );
    }

    getCorners(position, quaternion = IDENTITY_QUAT) {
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

    getSupportPoint(position, quaternion, direction) {
        const center = position.clone().add(this.offset);
        const [uX, uY, uZ] = this.getWorldAxes(quaternion ?? IDENTITY_QUAT);
        return center
            .addScaledVector(uX, (uX.dot(direction) >= 0 ? 1 : -1) * this.halfSize.x)
            .addScaledVector(uY, (uY.dot(direction) >= 0 ? 1 : -1) * this.halfSize.y)
            .addScaledVector(uZ, (uZ.dot(direction) >= 0 ? 1 : -1) * this.halfSize.z);
    }
}

export class SphereCollider extends Collider {
    constructor(gameObject, radius = 0.5, offset = new THREE.Vector3(), options = {}) {
        super(gameObject, offset, options);
        this.type = 'sphere';
        this.radius = Math.max(radius, 0.001);
    }

    getSphere(position) {
        return new THREE.Sphere(position.clone().add(this.offset), this.radius);
    }

    getBox(position) {
        const center = position.clone().add(this.offset);
        const r = new THREE.Vector3(this.radius, this.radius, this.radius);
        return new THREE.Box3(center.clone().sub(r), center.clone().add(r));
    }

    getWorldAABB(position) {
        return this.getBox(position);
    }
}

/**
 * Capsule collider (cylinder with hemispherical end caps) ideal for character controllers,
 * smooth stair climbing, and slope traversal.
 */
export class CapsuleCollider extends Collider {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {number} [radius=0.4]
     * @param {number} [height=1.8] - Total capsule height including both hemispherical caps
     * @param {THREE.Vector3} [offset]
     * @param {Object} [options]
     */
    constructor(gameObject, radius = 0.4, height = 1.8, offset = new THREE.Vector3(), options = {}) {
        super(gameObject, offset, options);
        this.type = 'capsule';
        this.radius = Math.max(radius, 0.001);
        this.height = Math.max(height, this.radius * 2);
        this.halfSegment = Math.max(0, this.height * 0.5 - this.radius);
        this.stepHeight = options.stepHeight ?? 0.35;
    }

    setDimensions(radius, height) {
        this.radius = Math.max(radius, 0.001);
        this.height = Math.max(height, this.radius * 2);
        this.halfSegment = Math.max(0, this.height * 0.5 - this.radius);
        return this;
    }

    /**
     * Compute world-space inner line segment endpoints { a (bottom), b (top), axis, halfSegment }.
     * @param {THREE.Vector3} position
     * @param {THREE.Quaternion} [quaternion]
     */
    getSegment(position, quaternion = IDENTITY_QUAT) {
        const center = position.clone().add(this.offset);
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
        const a = center.clone().addScaledVector(axis, -this.halfSegment);
        const b = center.clone().addScaledVector(axis, this.halfSegment);
        return { a, b, axis, halfSegment: this.halfSegment, center };
    }

    getWorldAABB(position, quaternion = IDENTITY_QUAT) {
        const { a, b } = this.getSegment(position, quaternion);
        const min = new THREE.Vector3(
            Math.min(a.x, b.x) - this.radius,
            Math.min(a.y, b.y) - this.radius,
            Math.min(a.z, b.z) - this.radius
        );
        const max = new THREE.Vector3(
            Math.max(a.x, b.x) + this.radius,
            Math.max(a.y, b.y) + this.radius,
            Math.max(a.z, b.z) + this.radius
        );
        return new THREE.Box3(min, max);
    }
}

export class HeightfieldCollider extends Collider {
    constructor(gameObject, geometry, segmentsX, segmentsZ, options = {}) {
        super(gameObject, new THREE.Vector3(), options);
        this.type = 'heightfield';
        this.geometry = geometry;
        this.segmentsX = segmentsX;
        this.segmentsZ = segmentsZ;
        this.heights = this.createHeightGrid();
        this.width = geometry.parameters.width;
        this.depth = geometry.parameters.height;

        this._minH = Infinity;
        this._maxH = -Infinity;
        for (const row of this.heights) {
            for (const h of row) {
                if (h < this._minH) this._minH = h;
                if (h > this._maxH) this._maxH = h;
            }
        }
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

    getWorldAABB(position) {
        const hw = this.width * 0.5;
        const hd = this.depth * 0.5;
        return new THREE.Box3(
            new THREE.Vector3(position.x - hw, position.y + this._minH - 2, position.z - hd),
            new THREE.Vector3(position.x + hw, position.y + this._maxH + 2, position.z + hd)
        );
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

/**
 * Static triangle MeshCollider backed by a fast TriangleBVH for arbitrary geometry (e.g., from LuBench).
 */
export class MeshCollider extends Collider {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {THREE.BufferGeometry} geometry
     * @param {Object} [options]
     * @param {boolean} [options.doubleSided=true]
     * @param {number} [options.maxLeafTriangles=6]
     * @param {number} [options.maxDepth=24]
     * @param {boolean} [options.isTrigger=false]
     * @param {number} [options.layer]
     * @param {number} [options.collisionMask]
     */
    constructor(gameObject, geometry, options = {}) {
        super(gameObject, options.offset ?? new THREE.Vector3(), options);
        this.type = 'mesh';
        this.geometry = geometry;
        this.doubleSided = options.doubleSided ?? true;
        this._bvhOptions = {
            maxLeafTriangles: options.maxLeafTriangles,
            maxDepth: options.maxDepth
        };
        this.bvh = new TriangleBVH(geometry, this._bvhOptions);
    }

    rebuildBVH(geometry = this.geometry) {
        this.geometry = geometry;
        this.bvh = new TriangleBVH(geometry, this._bvhOptions);
        return this;
    }

    getWorldMatrix(position, quaternion = IDENTITY_QUAT, scale = UNIT_SCALE) {
        const pos = position.clone().add(this.offset);
        return new THREE.Matrix4().compose(pos, quaternion, scale);
    }

    getWorldAABB(position, quaternion = IDENTITY_QUAT, scale = UNIT_SCALE) {
        if (!this.bvh || this.bvh.bounds.isEmpty()) {
            const c = position.clone().add(this.offset);
            return new THREE.Box3(c.clone(), c.clone());
        }
        const mat = this.getWorldMatrix(position, quaternion, scale);
        return this.bvh.bounds.clone().applyMatrix4(mat);
    }
}
