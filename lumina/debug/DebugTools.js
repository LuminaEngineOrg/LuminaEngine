// lumina/debug/DebugTools.js
// Built-in developer diagnostics:
// - DebugOverlay (FPS, frame time, draw calls, triangles, GPU memory, GameObjects, RigidBodies)
// - DebugGizmos (live collider wireframes, local axes, timed rays/lines/boxes/spheres)
// - DebugSystem facade attached to engine.debug
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

const COLLIDER_COLORS = {
    static: 0x22c55e,
    dynamic: 0xf59e0b,
    kinematic: 0xa855f7,
    trigger: 0x38bdf8
};

/**
 * Built-in performance stats collector + optional floating DOM overlay.
 */
export class DebugOverlay {
    /**
     * @param {import('../core/Engine.js').Engine} engine
     * @param {Object} [options]
     * @param {boolean} [options.visible=false]
     * @param {'top-left'|'top-right'|'bottom-left'|'bottom-right'} [options.position='bottom-left']
     * @param {number} [options.updateIntervalMs=250]
     */
    constructor(engine, options = {}) {
        this.engine = engine;
        this.position = options.position ?? 'bottom-left';
        this.updateIntervalMs = Math.max(options.updateIntervalMs ?? 250, 50);
        this.visible = false;

        this._el = null;
        this._frames = 0;
        this._accumMs = 0;
        this._lastTimestamp = 0;
        this._stats = {
            fps: 0,
            frameTimeMs: 0,
            drawCalls: 0,
            triangles: 0,
            geometries: 0,
            textures: 0,
            memoryMB: null,
            gameObjects: 0,
            rigidBodies: 0,
            activeScene: ''
        };

        if (options.visible) {
            this.show();
        }
    }

    show() {
        this.visible = true;
        this._ensureDom();
        if (this._el) this._el.style.display = 'block';
        return this;
    }

    hide() {
        this.visible = false;
        if (this._el) this._el.style.display = 'none';
        return this;
    }

    toggle() {
        return this.visible ? this.hide() : this.show();
    }

    _ensureDom() {
        if (this._el || typeof document === 'undefined' || !document.body) return;
        const el = document.createElement('div');
        el.dataset.luminaUi = 'debug-overlay';
        const posStyle = {
            'top-left': 'top:12px;left:12px;',
            'top-right': 'top:12px;right:12px;',
            'bottom-left': 'bottom:12px;left:12px;',
            'bottom-right': 'bottom:12px;right:12px;'
        }[this.position] ?? 'bottom:12px;left:12px;';

        el.style.cssText = [
            'position:fixed',
            posStyle,
            'z-index:9999',
            'pointer-events:none',
            'background:rgba(10,14,23,0.86)',
            'color:#e2e8f0',
            'border:1px solid rgba(56,189,248,0.35)',
            'border-radius:8px',
            'padding:8px 12px',
            'font:12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace',
            'min-width:190px',
            'backdrop-filter:blur(6px)',
            'box-shadow:0 6px 20px rgba(0,0,0,0.45)'
        ].join(';');
        document.body.appendChild(el);
        this._el = el;
    }

    /**
     * Collect current frame metrics (works in both browser and headless Node environments).
     */
    getStats() {
        const rendererInfo = this.engine?.renderer?.renderer?.info;
        const activeScene = this.engine?.activeScene;
        const mem = typeof performance !== 'undefined' && performance.memory
            ? +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1)
            : null;

        this._stats.drawCalls = rendererInfo?.render?.calls ?? 0;
        this._stats.triangles = rendererInfo?.render?.triangles ?? 0;
        this._stats.geometries = rendererInfo?.memory?.geometries ?? 0;
        this._stats.textures = rendererInfo?.memory?.textures ?? 0;
        this._stats.memoryMB = mem;
        this._stats.gameObjects = activeScene?.gameObjects?.length ?? 0;
        this._stats.rigidBodies = this.engine?.physicsEngine?.rigidBodies?.length ?? 0;
        this._stats.activeScene = activeScene?.name ?? 'None';
        return { ...this._stats };
    }

    update(deltaTimeSeconds) {
        const dtMs = Math.max(0, (deltaTimeSeconds ?? 0) * 1000);
        this._frames++;
        this._accumMs += dtMs;

        if (this._accumMs >= this.updateIntervalMs) {
            const avgMs = this._accumMs / Math.max(this._frames, 1);
            this._stats.frameTimeMs = +avgMs.toFixed(2);
            this._stats.fps = avgMs > 0 ? Math.round(1000 / avgMs) : 0;
            this._frames = 0;
            this._accumMs = 0;

            const s = this.getStats();
            if (this.visible && this._el) {
                const memLine = s.memoryMB !== null ? `<div>JS Heap: <b>${s.memoryMB} MB</b></div>` : '';
                this._el.innerHTML = [
                    `<div style="color:#38bdf8;font-weight:700;margin-bottom:3px">Lumina Debug</div>`,
                    `<div>FPS: <b>${s.fps}</b> (${s.frameTimeMs} ms)</div>`,
                    `<div>Draw Calls: <b>${s.drawCalls}</b></div>`,
                    `<div>Triangles: <b>${s.triangles.toLocaleString()}</b></div>`,
                    `<div>GPU Geo/Tex: <b>${s.geometries} / ${s.textures}</b></div>`,
                    `<div>Objects / Bodies: <b>${s.gameObjects} / ${s.rigidBodies}</b></div>`,
                    memLine
                ].join('');
            }
        }
    }

    dispose() {
        if (this._el?.parentNode) {
            this._el.parentNode.removeChild(this._el);
        }
        this._el = null;
        this.visible = false;
    }
}

/**
 * 3D Debug Gizmos renderer for colliders, coordinate axes, rays, lines, boxes, and spheres.
 */
export class DebugGizmos {
    /**
     * @param {import('../core/Engine.js').Engine} engine
     * @param {Object} [options]
     */
    constructor(engine, options = {}) {
        this.engine = engine;
        this.showColliders = Boolean(options.showColliders ?? false);
        this.showAxes = Boolean(options.showAxes ?? false);
        this.axesSize = options.axesSize ?? 1.0;

        this.root = new THREE.Group();
        this.root.name = '__LuminaDebugGizmos__';
        this.root.renderOrder = 999;

        this._colliderGroup = new THREE.Group();
        this._axesGroup = new THREE.Group();
        this._transientGroup = new THREE.Group();
        this.root.add(this._colliderGroup, this._axesGroup, this._transientGroup);

        /** @type {Array<{ object: THREE.Object3D, remaining: number }>} */
        this._transients = [];
        /** @type {THREE.Scene|null} */
        this._attachedThreeScene = null;

        // Shared unit wireframe geometries for fast collider drawing
        this._unitBoxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
        this._unitSphereWire = new THREE.WireframeGeometry(new THREE.SphereGeometry(1, 12, 8));
        this._unitCylinderWire = new THREE.WireframeGeometry(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true));
        this._matCache = new Map();
    }

    _getLineMaterial(colorHex) {
        const key = typeof colorHex === 'number' ? colorHex : new THREE.Color(colorHex).getHex();
        let mat = this._matCache.get(key);
        if (!mat) {
            mat = new THREE.LineBasicMaterial({ color: key, depthTest: true, transparent: true, opacity: 0.9 });
            this._matCache.set(key, mat);
        }
        return mat;
    }

    _ensureAttached() {
        const target = this.engine?.activeScene?.threeScene ?? null;
        if (this._attachedThreeScene === target) return;
        if (this._attachedThreeScene) {
            this._attachedThreeScene.remove(this.root);
        }
        this._attachedThreeScene = target;
        if (target) {
            target.add(this.root);
        }
    }

    _clearGroup(group, disposeGeo = false) {
        while (group.children.length > 0) {
            const child = group.children[group.children.length - 1];
            group.remove(child);
            if (disposeGeo && child.geometry) {
                child.geometry.dispose();
            }
        }
    }

    // --- Immediate / Timed Gizmo Primitives ---

    drawLine(from, to, color = 0x22c55e, duration = 0) {
        this._ensureAttached();
        const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
        const line = new THREE.Line(geo, this._getLineMaterial(color));
        this._transientGroup.add(line);
        this._transients.push({ object: line, remaining: Math.max(0, duration), disposeGeo: true });
        return line;
    }

    drawRay(origin, direction, length = 10, color = 0x38bdf8, duration = 0) {
        const end = origin.clone().addScaledVector(direction.clone().normalize(), length);
        return this.drawLine(origin, end, color, duration);
    }

    drawBox(center, size, color = 0xf59e0b, duration = 0) {
        this._ensureAttached();
        const mesh = new THREE.LineSegments(this._unitBoxEdges, this._getLineMaterial(color));
        mesh.position.copy(center);
        mesh.scale.copy(size);
        this._transientGroup.add(mesh);
        this._transients.push({ object: mesh, remaining: Math.max(0, duration), disposeGeo: false });
        return mesh;
    }

    drawSphere(center, radius = 0.5, color = 0x38bdf8, duration = 0) {
        this._ensureAttached();
        const mesh = new THREE.LineSegments(this._unitSphereWire, this._getLineMaterial(color));
        mesh.position.copy(center);
        mesh.scale.setScalar(Math.max(radius, 0.01));
        this._transientGroup.add(mesh);
        this._transients.push({ object: mesh, remaining: Math.max(0, duration), disposeGeo: false });
        return mesh;
    }

    drawAxes(position, size = 1.0, duration = 0) {
        this._ensureAttached();
        const helper = new THREE.AxesHelper(size);
        helper.position.copy(position);
        this._transientGroup.add(helper);
        this._transients.push({ object: helper, remaining: Math.max(0, duration), disposeGeo: true });
        return helper;
    }

    clearTransients() {
        for (const item of this._transients) {
            this._transientGroup.remove(item.object);
            if (item.disposeGeo && item.object.geometry) {
                item.object.geometry.dispose();
            }
        }
        this._transients.length = 0;
    }

    _rebuildColliders() {
        this._clearGroup(this._colliderGroup, false);
        if (!this.showColliders) return;

        const bodies = this.engine?.physicsEngine?.rigidBodies ?? [];
        for (const body of bodies) {
            const col = body.collider;
            if (!col || !col.enabled || !body.gameObject?.active) continue;

            const color = col.isTrigger
                ? COLLIDER_COLORS.trigger
                : (COLLIDER_COLORS[body.bodyType] ?? COLLIDER_COLORS.static);
            const mat = this._getLineMaterial(color);

            if (col.type === 'box') {
                const seg = new THREE.LineSegments(this._unitBoxEdges, mat);
                seg.position.copy(body.position).add(col.offset);
                seg.quaternion.copy(body.transform.quaternion);
                seg.scale.copy(col.size);
                this._colliderGroup.add(seg);
            } else if (col.type === 'sphere') {
                const seg = new THREE.LineSegments(this._unitSphereWire, mat);
                seg.position.copy(body.position).add(col.offset);
                seg.scale.setScalar(col.radius);
                this._colliderGroup.add(seg);
            } else if (col.type === 'capsule') {
                const group = new THREE.Group();
                group.position.copy(body.position).add(col.offset);
                group.quaternion.copy(body.transform.quaternion);

                const cylLen = Math.max(0.01, col.height - 2 * col.radius);
                const cyl = new THREE.LineSegments(this._unitCylinderWire, mat);
                cyl.scale.set(col.radius, cylLen, col.radius);
                const topCap = new THREE.LineSegments(this._unitSphereWire, mat);
                topCap.position.y = col.halfSegment;
                topCap.scale.setScalar(col.radius);
                const botCap = new THREE.LineSegments(this._unitSphereWire, mat);
                botCap.position.y = -col.halfSegment;
                botCap.scale.setScalar(col.radius);
                group.add(cyl, topCap, botCap);
                this._colliderGroup.add(group);
            } else if (col.type === 'mesh' || col.type === 'heightfield') {
                const aabb = col.getWorldAABB(body.position, body.transform.quaternion, body.transform.scale);
                if (!aabb.isEmpty()) {
                    const center = aabb.getCenter(new THREE.Vector3());
                    const size = aabb.getSize(new THREE.Vector3());
                    const seg = new THREE.LineSegments(this._unitBoxEdges, mat);
                    seg.position.copy(center);
                    seg.scale.copy(size);
                    this._colliderGroup.add(seg);
                }
            }
        }
    }

    _rebuildAxes() {
        this._clearGroup(this._axesGroup, true);
        if (!this.showAxes) return;

        const objects = this.engine?.activeScene?.gameObjects ?? [];
        for (const go of objects) {
            if (!go.active) continue;
            const helper = new THREE.AxesHelper(this.axesSize);
            go.transform.updateWorldMatrix(true, false);
            go.transform.getWorldPosition(helper.position);
            go.transform.getWorldQuaternion(helper.quaternion);
            this._axesGroup.add(helper);
        }
    }

    update(deltaTime) {
        this._ensureAttached();

        // Age transient gizmos
        for (let i = this._transients.length - 1; i >= 0; i--) {
            const item = this._transients[i];
            item.remaining -= deltaTime;
            if (item.remaining <= 0) {
                this._transientGroup.remove(item.object);
                if (item.disposeGeo && item.object.geometry) {
                    item.object.geometry.dispose();
                }
                this._transients.splice(i, 1);
            }
        }

        this._rebuildColliders();
        this._rebuildAxes();
    }

    dispose() {
        this.clearTransients();
        this._clearGroup(this._colliderGroup, false);
        this._clearGroup(this._axesGroup, true);
        if (this._attachedThreeScene) {
            this._attachedThreeScene.remove(this.root);
            this._attachedThreeScene = null;
        }
        this._unitBoxEdges.dispose();
        this._unitSphereWire.dispose();
        this._unitCylinderWire.dispose();
        for (const mat of this._matCache.values()) {
            mat.dispose();
        }
        this._matCache.clear();
    }
}

/**
 * Unified debug facade mounted on `engine.debug`.
 */
export class DebugSystem {
    /**
     * @param {import('../core/Engine.js').Engine} engine
     * @param {Object} [options]
     */
    constructor(engine, options = {}) {
        this.engine = engine;
        this.overlay = new DebugOverlay(engine, {
            visible: Boolean(options.overlay ?? false),
            position: options.position,
            updateIntervalMs: options.updateIntervalMs
        });
        this.gizmos = new DebugGizmos(engine, {
            showColliders: Boolean(options.showColliders ?? false),
            showAxes: Boolean(options.showAxes ?? false),
            axesSize: options.axesSize
        });
    }

    get showColliders() { return this.gizmos.showColliders; }
    set showColliders(v) { this.gizmos.showColliders = Boolean(v); }

    get showAxes() { return this.gizmos.showAxes; }
    set showAxes(v) { this.gizmos.showAxes = Boolean(v); }

    showOverlay() { this.overlay.show(); return this; }
    hideOverlay() { this.overlay.hide(); return this; }
    toggleOverlay() { this.overlay.toggle(); return this; }
    getStats() { return this.overlay.getStats(); }

    drawLine(from, to, color, duration) { return this.gizmos.drawLine(from, to, color, duration); }
    drawRay(origin, direction, length, color, duration) { return this.gizmos.drawRay(origin, direction, length, color, duration); }
    drawBox(center, size, color, duration) { return this.gizmos.drawBox(center, size, color, duration); }
    drawSphere(center, radius, color, duration) { return this.gizmos.drawSphere(center, radius, color, duration); }
    drawAxes(position, size, duration) { return this.gizmos.drawAxes(position, size, duration); }

    update(deltaTime) {
        this.overlay.update(deltaTime);
        this.gizmos.update(deltaTime);
    }

    dispose() {
        this.overlay.dispose();
        this.gizmos.dispose();
    }
}

export default DebugSystem;

