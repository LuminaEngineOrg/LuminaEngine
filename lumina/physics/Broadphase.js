// lumina/physics/Broadphase.js
// Spatial broadphase acceleration structures (SpatialHashGrid & Octree)
// Eliminates O(n^2) all-pairs checks for scenes with hundreds/thousands of colliders
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

/**
 * Uniform 3D Spatial Hash Grid for O(n) broadphase candidate pair generation and AABB queries.
 * Very large colliders (e.g., terrains or giant floors spanning many cells) are automatically
 * placed in a dedicated `globals` list so they never bloat the hash table.
 */
export class SpatialHashGrid {
    /**
     * @param {Object} [options]
     * @param {number} [options.cellSize=4.0] - World size of each cubic hash cell
     * @param {number} [options.maxCellsPerBody=64] - Bodies spanning more cells go into globals
     */
    constructor(options = {}) {
        this.cellSize = Math.max(options.cellSize ?? 4.0, 0.25);
        this.invCellSize = 1 / this.cellSize;
        this.maxCellsPerBody = Math.max(Math.floor(options.maxCellsPerBody ?? 64), 8);

        /** @type {Map<string, Array<{ index: number, body: any, box: THREE.Box3 }>>} */
        this._cells = new Map();
        /** @type {Array<{ index: number, body: any, box: THREE.Box3 }>} */
        this._globals = [];
        /** @type {Array<{ index: number, body: any, box: THREE.Box3 }>} */
        this._entries = [];
    }

    clear() {
        this._cells.clear();
        this._globals.length = 0;
        this._entries.length = 0;
    }

    _key(cx, cy, cz) {
        return `${cx},${cy},${cz}`;
    }

    /**
     * Rebuild the spatial hash from an array of active bodies and their world AABBs.
     * @param {Array<{ body: any, box: THREE.Box3 }>} items
     */
    rebuild(items) {
        this.clear();

        for (let i = 0; i < items.length; i++) {
            const { body, box } = items[i];
            const entry = { index: i, body, box };
            this._entries.push(entry);

            if (!box || box.isEmpty()) {
                this._globals.push(entry);
                continue;
            }

            const minX = Math.floor(box.min.x * this.invCellSize);
            const minY = Math.floor(box.min.y * this.invCellSize);
            const minZ = Math.floor(box.min.z * this.invCellSize);
            const maxX = Math.floor(box.max.x * this.invCellSize);
            const maxY = Math.floor(box.max.y * this.invCellSize);
            const maxZ = Math.floor(box.max.z * this.invCellSize);

            const span = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
            if (!Number.isFinite(span) || span > this.maxCellsPerBody) {
                this._globals.push(entry);
                continue;
            }

            for (let cx = minX; cx <= maxX; cx++) {
                for (let cy = minY; cy <= maxY; cy++) {
                    for (let cz = minZ; cz <= maxZ; cz++) {
                        const k = this._key(cx, cy, cz);
                        let bucket = this._cells.get(k);
                        if (!bucket) {
                            bucket = [];
                            this._cells.set(k, bucket);
                        }
                        bucket.push(entry);
                    }
                }
            }
        }
    }

    /**
     * Generate deduplicated candidate collision pairs whose world AABBs overlap.
     * @returns {Array<[any, any, number, number]>} Tuples of [bodyA, bodyB, idxA, idxB]
     */
    getCandidatePairs() {
        const pairs = [];
        const seen = new Set();

        const emitPair = (eA, eB) => {
            const lo = eA.index < eB.index ? eA : eB;
            const hi = eA.index < eB.index ? eB : eA;
            if (lo.index === hi.index) return;
            const pairId = lo.index * 1000003 + hi.index;
            if (seen.has(pairId)) return;
            seen.add(pairId);

            if (lo.box.intersectsBox(hi.box)) {
                pairs.push([lo.body, hi.body, lo.index, hi.index]);
            }
        };

        // Cell-local pairs
        for (const bucket of this._cells.values()) {
            const len = bucket.length;
            if (len < 2) continue;
            for (let i = 0; i < len; i++) {
                for (let j = i + 1; j < len; j++) {
                    emitPair(bucket[i], bucket[j]);
                }
            }
        }

        // Global (large/terrain) entries against all entries
        for (let g = 0; g < this._globals.length; g++) {
            const ge = this._globals[g];
            for (let i = 0; i < this._entries.length; i++) {
                const other = this._entries[i];
                if (ge.index === other.index) continue;
                emitPair(ge, other);
            }
        }

        return pairs;
    }

    /**
     * Query all bodies whose world AABB intersects `queryBox`.
     * @param {THREE.Box3} queryBox
     * @returns {any[]}
     */
    queryAABB(queryBox) {
        const results = [];
        const seen = new Set();

        const minX = Math.floor(queryBox.min.x * this.invCellSize);
        const minY = Math.floor(queryBox.min.y * this.invCellSize);
        const minZ = Math.floor(queryBox.min.z * this.invCellSize);
        const maxX = Math.floor(queryBox.max.x * this.invCellSize);
        const maxY = Math.floor(queryBox.max.y * this.invCellSize);
        const maxZ = Math.floor(queryBox.max.z * this.invCellSize);

        const span = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
        if (!Number.isFinite(span) || span > this.maxCellsPerBody * 4) {
            for (const entry of this._entries) {
                if (entry.box.intersectsBox(queryBox)) results.push(entry.body);
            }
            return results;
        }

        for (let cx = minX; cx <= maxX; cx++) {
            for (let cy = minY; cy <= maxY; cy++) {
                for (let cz = minZ; cz <= maxZ; cz++) {
                    const bucket = this._cells.get(this._key(cx, cy, cz));
                    if (!bucket) continue;
                    for (const entry of bucket) {
                        if (seen.has(entry.index)) continue;
                        seen.add(entry.index);
                        if (entry.box.intersectsBox(queryBox)) {
                            results.push(entry.body);
                        }
                    }
                }
            }
        }

        for (const entry of this._globals) {
            if (seen.has(entry.index)) continue;
            seen.add(entry.index);
            if (entry.box.intersectsBox(queryBox)) {
                results.push(entry.body);
            }
        }

        return results;
    }

    getStats() {
        return {
            type: 'hash',
            cellSize: this.cellSize,
            cells: this._cells.size,
            globals: this._globals.length,
            entries: this._entries.length
        };
    }
}

class OctreeNode {
    constructor(bounds, depth) {
        this.bounds = bounds;
        this.depth = depth;
        this.items = [];
        this.children = null;
    }
}

/**
 * Dynamic 3D Octree broadphase alternative for large open worlds with uneven collider density.
 */
export class Octree {
    /**
     * @param {Object} [options]
     * @param {number} [options.maxDepth=5]
     * @param {number} [options.maxItemsPerNode=8]
     * @param {number} [options.minNodeSize=2.0]
     */
    constructor(options = {}) {
        this.maxDepth = Math.max(Math.floor(options.maxDepth ?? 5), 1);
        this.maxItemsPerNode = Math.max(Math.floor(options.maxItemsPerNode ?? 8), 2);
        this.minNodeSize = Math.max(options.minNodeSize ?? 2.0, 0.5);
        this._root = null;
        this._entries = [];
    }

    clear() {
        this._root = null;
        this._entries.length = 0;
    }

    rebuild(items) {
        this.clear();
        if (!items || items.length === 0) return;

        const worldBounds = new THREE.Box3();
        for (let i = 0; i < items.length; i++) {
            const entry = { index: i, body: items[i].body, box: items[i].box };
            this._entries.push(entry);
            worldBounds.union(entry.box);
        }

        // Make cubic root slightly padded
        const center = worldBounds.getCenter(new THREE.Vector3());
        const size = worldBounds.getSize(new THREE.Vector3());
        const halfExtent = Math.max(size.x, size.y, size.z, this.minNodeSize) * 0.5 + 1;
        const rootBox = new THREE.Box3(
            new THREE.Vector3(center.x - halfExtent, center.y - halfExtent, center.z - halfExtent),
            new THREE.Vector3(center.x + halfExtent, center.y + halfExtent, center.z + halfExtent)
        );

        this._root = new OctreeNode(rootBox, 0);
        for (const entry of this._entries) {
            this._insert(this._root, entry);
        }
    }

    _subdivide(node) {
        const min = node.bounds.min;
        const max = node.bounds.max;
        const mid = new THREE.Vector3(
            (min.x + max.x) * 0.5,
            (min.y + max.y) * 0.5,
            (min.z + max.z) * 0.5
        );

        node.children = [];
        for (let ix = 0; ix < 2; ix++) {
            for (let iy = 0; iy < 2; iy++) {
                for (let iz = 0; iz < 2; iz++) {
                    const cMin = new THREE.Vector3(
                        ix === 0 ? min.x : mid.x,
                        iy === 0 ? min.y : mid.y,
                        iz === 0 ? min.z : mid.z
                    );
                    const cMax = new THREE.Vector3(
                        ix === 0 ? mid.x : max.x,
                        iy === 0 ? mid.y : max.y,
                        iz === 0 ? mid.z : max.z
                    );
                    node.children.push(new OctreeNode(new THREE.Box3(cMin, cMax), node.depth + 1));
                }
            }
        }
    }

    _findContainingChild(node, box) {
        if (!node.children) return null;
        for (const child of node.children) {
            if (child.bounds.containsBox(box)) {
                return child;
            }
        }
        return null;
    }

    _insert(node, entry) {
        if (node.children) {
            const child = this._findContainingChild(node, entry.box);
            if (child) {
                this._insert(child, entry);
                return;
            }
        }

        node.items.push(entry);

        if (
            !node.children &&
            node.items.length > this.maxItemsPerNode &&
            node.depth < this.maxDepth &&
            (node.bounds.max.x - node.bounds.min.x) > this.minNodeSize * 2
        ) {
            this._subdivide(node);
            const remaining = [];
            for (const item of node.items) {
                const child = this._findContainingChild(node, item.box);
                if (child) this._insert(child, item);
                else remaining.push(item);
            }
            node.items = remaining;
        }
    }

    getCandidatePairs() {
        const pairs = [];
        if (!this._root) return pairs;

        const collectNode = (node, ancestors) => {
            const items = node.items;
            // Pairs within this node
            for (let i = 0; i < items.length; i++) {
                const a = items[i];
                for (let j = i + 1; j < items.length; j++) {
                    const b = items[j];
                    if (a.box.intersectsBox(b.box)) {
                        const lo = a.index < b.index ? a : b;
                        const hi = a.index < b.index ? b : a;
                        pairs.push([lo.body, hi.body, lo.index, hi.index]);
                    }
                }
                // Pairs against ancestor items spanning multiple octants
                for (let k = 0; k < ancestors.length; k++) {
                    const b = ancestors[k];
                    if (a.box.intersectsBox(b.box)) {
                        const lo = a.index < b.index ? a : b;
                        const hi = a.index < b.index ? b : a;
                        pairs.push([lo.body, hi.body, lo.index, hi.index]);
                    }
                }
            }

            if (node.children) {
                const nextAncestors = items.length > 0 ? ancestors.concat(items) : ancestors;
                for (const child of node.children) {
                    collectNode(child, nextAncestors);
                }
            }
        };

        collectNode(this._root, []);
        return pairs;
    }

    queryAABB(queryBox) {
        const results = [];
        if (!this._root) return results;

        const visit = (node) => {
            if (!node.bounds.intersectsBox(queryBox)) return;
            for (const entry of node.items) {
                if (entry.box.intersectsBox(queryBox)) {
                    results.push(entry.body);
                }
            }
            if (node.children) {
                for (const child of node.children) visit(child);
            }
        };

        visit(this._root);
        return results;
    }

    getStats() {
        return {
            type: 'octree',
            maxDepth: this.maxDepth,
            entries: this._entries.length
        };
    }
}

