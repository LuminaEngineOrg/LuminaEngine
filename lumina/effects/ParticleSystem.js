// lumina/effects/ParticleSystem.js
// GPU-friendly instanced particle system (THREE.InstancedMesh, 1 draw call per emitter)
// Supports emission shapes (point/sphere/cone/box), bursts, gravity/drag,
// sizeOverLifetime & colorOverLifetime curves, world/local space, and ready presets (fire/smoke/sparks/trail/magic).
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { Component } from '../core/Component.js';

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function randomRange(range, fallback = 1) {
    if (Array.isArray(range)) {
        const min = range[0] ?? fallback;
        const max = range[1] ?? min;
        return min + Math.random() * (max - min);
    }
    return Number.isFinite(range) ? range : fallback;
}

/**
 * Evaluate a scalar curve specified as:
 * - number (constant)
 * - function(t) => number
 * - keyframe array [{ t: 0, value: 0.2 }, { t: 0.5, value: 1.0 }, { t: 1, value: 0 }]
 */
export function evaluateScalarCurve(curve, t, fallback = 1) {
    if (typeof curve === 'function') return curve(t);
    if (typeof curve === 'number') return curve;
    if (!Array.isArray(curve) || curve.length === 0) return fallback;
    if (curve.length === 1 || t <= curve[0].t) return curve[0].value;
    const last = curve[curve.length - 1];
    if (t >= last.t) return last.value;

    for (let i = 0; i < curve.length - 1; i++) {
        const k0 = curve[i];
        const k1 = curve[i + 1];
        if (t >= k0.t && t <= k1.t) {
            const span = Math.max(k1.t - k0.t, 1e-6);
            return lerp(k0.value, k1.value, (t - k0.t) / span);
        }
    }
    return last.value;
}

/**
 * Evaluate a color/alpha gradient specified as [{ t: 0, color: 0xffaa00, alpha: 1 }, ...].
 */
export function evaluateColorGradient(stops, t, outColor = new THREE.Color()) {
    if (!Array.isArray(stops) || stops.length === 0) {
        outColor.setHex(0xffffff);
        return { color: outColor, alpha: 1 };
    }
    if (stops.length === 1 || t <= stops[0].t) {
        outColor.copy(stops[0]._color);
        return { color: outColor, alpha: stops[0].alpha ?? 1 };
    }
    const last = stops[stops.length - 1];
    if (t >= last.t) {
        outColor.copy(last._color);
        return { color: outColor, alpha: last.alpha ?? 1 };
    }

    for (let i = 0; i < stops.length - 1; i++) {
        const k0 = stops[i];
        const k1 = stops[i + 1];
        if (t >= k0.t && t <= k1.t) {
            const span = Math.max(k1.t - k0.t, 1e-6);
            const f = (t - k0.t) / span;
            outColor.copy(k0._color).lerp(k1._color, f);
            const alpha = lerp(k0.alpha ?? 1, k1.alpha ?? 1, f);
            return { color: outColor, alpha };
        }
    }
    outColor.copy(last._color);
    return { color: outColor, alpha: last.alpha ?? 1 };
}

/**
 * Built-in ready-to-use particle effect presets.
 */
export const ParticlePresets = Object.freeze({
    fire: {
        maxParticles: 160,
        rate: 55,
        lifetime: [0.5, 1.05],
        speed: [1.2, 2.8],
        shape: 'cone',
        shapeRadius: 0.35,
        coneAngle: 18,
        gravity: [0, 2.4, 0],
        drag: 0.4,
        startSize: [0.22, 0.42],
        sizeOverLifetime: [
            { t: 0.0, value: 0.5 },
            { t: 0.25, value: 1.1 },
            { t: 1.0, value: 0.05 }
        ],
        colorOverLifetime: [
            { t: 0.0, color: 0xfff3b0, alpha: 1.0 },
            { t: 0.3, color: 0xf97316, alpha: 0.95 },
            { t: 0.75, color: 0xdc2626, alpha: 0.5 },
            { t: 1.0, color: 0x1f2937, alpha: 0.0 }
        ],
        blending: 'additive',
        geometryType: 'sphere'
    },
    smoke: {
        maxParticles: 120,
        rate: 22,
        lifetime: [1.4, 2.6],
        speed: [0.5, 1.3],
        shape: 'cone',
        shapeRadius: 0.35,
        coneAngle: 26,
        gravity: [0, 0.85, 0],
        drag: 0.6,
        startSize: [0.25, 0.45],
        sizeOverLifetime: [
            { t: 0.0, value: 0.5 },
            { t: 0.5, value: 1.4 },
            { t: 1.0, value: 2.2 }
        ],
        colorOverLifetime: [
            { t: 0.0, color: 0x64748b, alpha: 0.55 },
            { t: 0.5, color: 0x475569, alpha: 0.35 },
            { t: 1.0, color: 0x1e293b, alpha: 0.0 }
        ],
        blending: 'normal',
        geometryType: 'icosahedron'
    },
    sparks: {
        maxParticles: 180,
        rate: 60,
        lifetime: [0.35, 0.85],
        speed: [3.5, 7.2],
        shape: 'cone',
        shapeRadius: 0.1,
        coneAngle: 35,
        gravity: [0, -14.0, 0],
        drag: 0.2,
        startSize: [0.06, 0.12],
        sizeOverLifetime: [
            { t: 0.0, value: 1.0 },
            { t: 0.7, value: 0.7 },
            { t: 1.0, value: 0.0 }
        ],
        colorOverLifetime: [
            { t: 0.0, color: 0xffffff, alpha: 1.0 },
            { t: 0.35, color: 0xfef08a, alpha: 1.0 },
            { t: 0.8, color: 0xf97316, alpha: 0.8 },
            { t: 1.0, color: 0x991b1b, alpha: 0.0 }
        ],
        blending: 'additive',
        geometryType: 'box'
    },
    trail: {
        maxParticles: 140,
        rate: 48,
        lifetime: [0.45, 0.75],
        speed: [0.05, 0.2],
        shape: 'point',
        shapeRadius: 0.05,
        gravity: [0, 0.15, 0],
        drag: 1.5,
        startSize: [0.16, 0.24],
        sizeOverLifetime: [
            { t: 0.0, value: 1.0 },
            { t: 1.0, value: 0.05 }
        ],
        colorOverLifetime: [
            { t: 0.0, color: 0x38bdf8, alpha: 0.95 },
            { t: 0.5, color: 0x818cf8, alpha: 0.6 },
            { t: 1.0, color: 0x312e81, alpha: 0.0 }
        ],
        blending: 'additive',
        worldSpace: true,
        geometryType: 'sphere'
    },
    magic: {
        maxParticles: 150,
        rate: 40,
        lifetime: [0.8, 1.5],
        speed: [0.6, 1.6],
        shape: 'sphere',
        shapeRadius: 0.8,
        gravity: [0, 0.7, 0],
        drag: 0.5,
        startSize: [0.1, 0.2],
        sizeOverLifetime: [
            { t: 0.0, value: 0.0 },
            { t: 0.25, value: 1.2 },
            { t: 0.8, value: 0.8 },
            { t: 1.0, value: 0.0 }
        ],
        colorOverLifetime: [
            { t: 0.0, color: 0xe879f9, alpha: 1.0 },
            { t: 0.5, color: 0x38bdf8, alpha: 0.9 },
            { t: 1.0, color: 0x4f46e5, alpha: 0.0 }
        ],
        blending: 'additive',
        geometryType: 'octahedron'
    }
});

function createParticleGeometry(type) {
    switch (type) {
        case 'box': return new THREE.BoxGeometry(1, 1, 1);
        case 'octahedron': return new THREE.OctahedronGeometry(0.5, 0);
        case 'icosahedron': return new THREE.IcosahedronGeometry(0.5, 0);
        case 'plane': return new THREE.PlaneGeometry(1, 1);
        case 'sphere':
        default:
            return new THREE.SphereGeometry(0.5, 8, 6);
    }
}

export class ParticleSystem extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     */
    constructor(gameObject, options = {}) {
        super(gameObject);

        const preset = typeof options.preset === 'string' && ParticlePresets[options.preset]
            ? ParticlePresets[options.preset]
            : null;
        const cfg = { ...(preset ?? {}), ...options };

        this.presetName = typeof options.preset === 'string' ? options.preset : null;
        this.maxParticles = Math.max(Math.floor(cfg.maxParticles ?? 150), 1);
        this.rate = Math.max(cfg.rate ?? 30, 0);
        this.lifetime = cfg.lifetime ?? [0.6, 1.2];
        this.speed = cfg.speed ?? [1.0, 2.5];
        this.startSize = cfg.startSize ?? [0.15, 0.3];
        this.sizeOverLifetime = cfg.sizeOverLifetime ?? [{ t: 0, value: 1 }, { t: 1, value: 0 }];
        this.colorOverLifetime = this._prepareGradient(
            cfg.colorOverLifetime ?? [
                { t: 0, color: 0xffffff, alpha: 1 },
                { t: 1, color: 0x38bdf8, alpha: 0 }
            ]
        );
        this.shape = cfg.shape ?? 'cone';
        this.shapeRadius = cfg.shapeRadius ?? 0.3;
        this.shapeBoxSize = cfg.shapeBoxSize instanceof THREE.Vector3
            ? cfg.shapeBoxSize.clone()
            : new THREE.Vector3(...(Array.isArray(cfg.shapeBoxSize) ? cfg.shapeBoxSize : [1, 1, 1]));
        this.coneAngle = cfg.coneAngle ?? 25;
        this.gravity = cfg.gravity instanceof THREE.Vector3
            ? cfg.gravity.clone()
            : new THREE.Vector3(...(Array.isArray(cfg.gravity) ? cfg.gravity : [0, -2, 0]));
        this.drag = Math.max(cfg.drag ?? 0.25, 0);
        this.angularSpeed = cfg.angularSpeed ?? 2.5;
        this.worldSpace = cfg.worldSpace ?? true;
        this.blendingMode = cfg.blending ?? 'additive';
        this.geometryType = cfg.geometryType ?? 'sphere';
        this.emitting = cfg.autoStart ?? true;
        this.loop = cfg.loop ?? true;
        this.duration = cfg.duration ?? 0; // 0 = infinite when looping

        // Structure-of-Arrays pool for zero-GC updates
        const N = this.maxParticles;
        this._alive = new Uint8Array(N);
        this._age = new Float32Array(N);
        this._life = new Float32Array(N);
        this._px = new Float32Array(N);
        this._py = new Float32Array(N);
        this._pz = new Float32Array(N);
        this._vx = new Float32Array(N);
        this._vy = new Float32Array(N);
        this._vz = new Float32Array(N);
        this._baseSize = new Float32Array(N);
        this._rot = new Float32Array(N);
        this._rotSpeed = new Float32Array(N);

        this._activeCount = 0;
        this._emitAccumulator = 0;
        this._elapsed = 0;

        this._geometry = cfg.geometry ?? createParticleGeometry(this.geometryType);
        this._ownsGeometry = !cfg.geometry;

        const isAdditive = this.blendingMode === 'additive';
        this._material = cfg.material ?? new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: cfg.opacity ?? (isAdditive ? 0.9 : 0.7),
            depthWrite: !isAdditive,
            blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending
        });
        this._ownsMaterial = !cfg.material;

        this.instancedMesh = new THREE.InstancedMesh(this._geometry, this._material, N);
        this.instancedMesh.frustumCulled = false;
        this.instancedMesh.count = 0;
        this.instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

        // Allocate instanceColor buffer upfront
        const initColor = new THREE.Color(0xffffff);
        for (let i = 0; i < N; i++) {
            this.instancedMesh.setColorAt(i, initColor);
        }
        if (this.instancedMesh.instanceColor) {
            this.instancedMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        }

        // Scratch objects
        this._dummy = new THREE.Object3D();
        this._tmpColor = new THREE.Color();
        this._tmpWorldPos = new THREE.Vector3();
        this._tmpWorldQuat = new THREE.Quaternion();
        this._tmpDir = new THREE.Vector3();
        this._tmpOffset = new THREE.Vector3();
        this._attachedToScene = false;
    }

    get activeCount() {
        return this._activeCount;
    }

    _prepareGradient(stops) {
        return stops
            .map(s => ({
                t: s.t ?? 0,
                color: s.color ?? 0xffffff,
                alpha: s.alpha ?? 1,
                _color: new THREE.Color(s.color ?? 0xffffff)
            }))
            .sort((a, b) => a.t - b.t);
    }

    setColorGradient(stops) {
        this.colorOverLifetime = this._prepareGradient(stops);
        return this;
    }

    setSizeCurve(curve) {
        this.sizeOverLifetime = curve;
        return this;
    }

    applyPreset(presetName) {
        const preset = ParticlePresets[presetName];
        if (!preset) {
            throw new Error(`ParticleSystem.applyPreset: Unknown preset "${presetName}".`);
        }
        this.presetName = presetName;
        this.rate = preset.rate ?? this.rate;
        this.lifetime = preset.lifetime ?? this.lifetime;
        this.speed = preset.speed ?? this.speed;
        this.shape = preset.shape ?? this.shape;
        this.shapeRadius = preset.shapeRadius ?? this.shapeRadius;
        this.coneAngle = preset.coneAngle ?? this.coneAngle;
        if (preset.gravity) this.gravity.set(...preset.gravity);
        this.drag = preset.drag ?? this.drag;
        this.startSize = preset.startSize ?? this.startSize;
        this.sizeOverLifetime = preset.sizeOverLifetime ?? this.sizeOverLifetime;
        if (preset.colorOverLifetime) {
            this.colorOverLifetime = this._prepareGradient(preset.colorOverLifetime);
        }
        const isAdditive = (preset.blending ?? 'additive') === 'additive';
        this.blendingMode = isAdditive ? 'additive' : 'normal';
        this._material.blending = isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending;
        this._material.depthWrite = !isAdditive;
        this._material.needsUpdate = true;
        return this;
    }

    start() {
        this._attachMesh();
    }

    _attachMesh() {
        if (this._attachedToScene) return;
        if (this.worldSpace && this.scene?.threeScene) {
            this.scene.threeScene.add(this.instancedMesh);
            this._attachedToScene = true;
        } else if (this.gameObject?.transform) {
            this.gameObject.transform.add(this.instancedMesh);
            this._attachedToScene = true;
        }
    }

    play() {
        this.emitting = true;
        this._elapsed = 0;
        return this;
    }

    stop(clearExisting = false) {
        this.emitting = false;
        if (clearExisting) this.clear();
        return this;
    }

    clear() {
        this._alive.fill(0);
        this._activeCount = 0;
        this.instancedMesh.count = 0;
        return this;
    }

    /**
     * Immediately emit `count` particles in a single burst.
     * @param {number} count
     */
    burst(count = 20) {
        this._attachMesh();
        const n = Math.max(0, Math.floor(count));
        for (let i = 0; i < n; i++) {
            this._spawnOne();
        }
        this._syncInstances();
        return this;
    }

    _findDeadSlot() {
        for (let i = 0; i < this.maxParticles; i++) {
            if (!this._alive[i]) return i;
        }
        return -1;
    }

    _spawnOne() {
        const slot = this._findDeadSlot();
        if (slot === -1) return false;

        this._offsetAndDirection(this._tmpOffset, this._tmpDir);

        if (this.worldSpace && this.gameObject) {
            this.gameObject.transform.updateWorldMatrix(true, false);
            this.gameObject.transform.getWorldPosition(this._tmpWorldPos);
            this.gameObject.transform.getWorldQuaternion(this._tmpWorldQuat);

            this._tmpOffset.applyQuaternion(this._tmpWorldQuat).add(this._tmpWorldPos);
            this._tmpDir.applyQuaternion(this._tmpWorldQuat).normalize();
        }

        const spd = randomRange(this.speed, 1.5);
        this._alive[slot] = 1;
        this._age[slot] = 0;
        this._life[slot] = Math.max(randomRange(this.lifetime, 1.0), 0.05);
        this._px[slot] = this._tmpOffset.x;
        this._py[slot] = this._tmpOffset.y;
        this._pz[slot] = this._tmpOffset.z;
        this._vx[slot] = this._tmpDir.x * spd;
        this._vy[slot] = this._tmpDir.y * spd;
        this._vz[slot] = this._tmpDir.z * spd;
        this._baseSize[slot] = Math.max(randomRange(this.startSize, 0.2), 0.01);
        this._rot[slot] = Math.random() * Math.PI * 2;
        this._rotSpeed[slot] = (Math.random() - 0.5) * 2 * this.angularSpeed;
        return true;
    }

    _offsetAndDirection(outOffset, outDir) {
        if (this.shape === 'sphere') {
            const u = Math.random();
            const v = Math.random();
            const theta = 2 * Math.PI * u;
            const phi = Math.acos(2 * v - 1);
            outDir.set(
                Math.sin(phi) * Math.cos(theta),
                Math.cos(phi),
                Math.sin(phi) * Math.sin(theta)
            );
            const r = this.shapeRadius * Math.cbrt(Math.random());
            outOffset.copy(outDir).multiplyScalar(r);
            return;
        }

        if (this.shape === 'box') {
            outOffset.set(
                (Math.random() - 0.5) * this.shapeBoxSize.x,
                (Math.random() - 0.5) * this.shapeBoxSize.y,
                (Math.random() - 0.5) * this.shapeBoxSize.z
            );
            outDir.set(0, 1, 0);
            return;
        }

        if (this.shape === 'cone') {
            const angle = Math.random() * Math.PI * 2;
            const radius = this.shapeRadius * Math.sqrt(Math.random());
            outOffset.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);

            const maxRad = THREE.MathUtils.degToRad(Math.max(0, Math.min(89, this.coneAngle)));
            const spread = Math.random() * maxRad;
            const dirAngle = Math.random() * Math.PI * 2;
            outDir.set(
                Math.sin(spread) * Math.cos(dirAngle),
                Math.cos(spread),
                Math.sin(spread) * Math.sin(dirAngle)
            ).normalize();
            return;
        }

        // 'point'
        outOffset.set(0, 0, 0);
        outDir.set(
            (Math.random() - 0.5) * 0.4,
            1,
            (Math.random() - 0.5) * 0.4
        ).normalize();
    }

    update(deltaTime) {
        if (!deltaTime || deltaTime <= 0) return;
        this._attachMesh();

        const dt = Math.min(deltaTime, 0.1);

        // Emit new particles according to emission rate
        if (this.emitting && this.rate > 0) {
            this._elapsed += dt;
            if (!this.loop && this.duration > 0 && this._elapsed >= this.duration) {
                this.emitting = false;
            } else {
                this._emitAccumulator += this.rate * dt;
                const toSpawn = Math.floor(this._emitAccumulator);
                if (toSpawn > 0) {
                    this._emitAccumulator -= toSpawn;
                    const cap = Math.min(toSpawn, this.maxParticles);
                    for (let i = 0; i < cap; i++) {
                        if (!this._spawnOne()) break;
                    }
                }
            }
        }

        // Integrate live particles
        const gx = this.gravity.x;
        const gy = this.gravity.y;
        const gz = this.gravity.z;
        const damp = Math.max(0, 1 - this.drag * dt);

        for (let i = 0; i < this.maxParticles; i++) {
            if (!this._alive[i]) continue;

            this._age[i] += dt;
            if (this._age[i] >= this._life[i]) {
                this._alive[i] = 0;
                continue;
            }

            this._vx[i] = (this._vx[i] + gx * dt) * damp;
            this._vy[i] = (this._vy[i] + gy * dt) * damp;
            this._vz[i] = (this._vz[i] + gz * dt) * damp;

            this._px[i] += this._vx[i] * dt;
            this._py[i] += this._vy[i] * dt;
            this._pz[i] += this._vz[i] * dt;
            this._rot[i] += this._rotSpeed[i] * dt;
        }

        this._syncInstances();
    }

    _syncInstances() {
        let writeIdx = 0;
        const isAdditive = this.blendingMode === 'additive';

        for (let i = 0; i < this.maxParticles; i++) {
            if (!this._alive[i]) continue;

            const t = Math.min(1, this._age[i] / this._life[i]);
            const scaleMul = Math.max(0.001, evaluateScalarCurve(this.sizeOverLifetime, t, 1));
            const size = this._baseSize[i] * scaleMul;

            const { color, alpha } = evaluateColorGradient(this.colorOverLifetime, t, this._tmpColor);
            if (isAdditive) {
                // Fade additive particles smoothly via RGB attenuation
                color.multiplyScalar(Math.max(0, alpha));
            }

            this._dummy.position.set(this._px[i], this._py[i], this._pz[i]);
            this._dummy.rotation.set(this._rot[i], this._rot[i] * 0.7, 0);
            this._dummy.scale.setScalar(size);
            this._dummy.updateMatrix();

            this.instancedMesh.setMatrixAt(writeIdx, this._dummy.matrix);
            this.instancedMesh.setColorAt(writeIdx, color);
            writeIdx++;
        }

        this._activeCount = writeIdx;
        this.instancedMesh.count = writeIdx;
        this.instancedMesh.instanceMatrix.needsUpdate = true;
        if (this.instancedMesh.instanceColor) {
            this.instancedMesh.instanceColor.needsUpdate = true;
        }
    }

    onDestroy() {
        if (this.instancedMesh.parent) {
            this.instancedMesh.parent.remove(this.instancedMesh);
        }
        if (this._ownsGeometry) this._geometry.dispose();
        if (this._ownsMaterial) this._material.dispose();
        this.instancedMesh.dispose();
        this._attachedToScene = false;
    }
}

export default ParticleSystem;

