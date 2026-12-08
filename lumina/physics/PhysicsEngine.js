// lumina/physics/PhysicsEngine.js
// Physics 2.0 solver:
// - Spatial Broadphase (SpatialHashGrid & Octree)
// - Oriented rigid-body contact manifolds (OBB SAT, Sphere, Capsule, Heightfield, Static BVH MeshCollider)
// - Collision layers & bitmasks + Trigger lifecycle (onTriggerEnter / onTriggerStay / onTriggerExit)
// - Unified spatial queries: raycast, raycastAll, sphereCast, overlapSphere, overlapBox
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { SpatialHashGrid, Octree } from './Broadphase.js';
import { closestPointOnTriangle } from './BVH.js';
import { CollisionLayers } from './Colliders.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_FACE_AXES = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1)
];

function closestPointOnSegment(p, a, b, out = new THREE.Vector3()) {
    const ab = b.clone().sub(a);
    const lenSq = ab.lengthSq();
    if (lenSq < 1e-10) return out.copy(a);
    const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / lenSq));
    return out.copy(a).addScaledVector(ab, t);
}

/**
 * Closest points between two 3D line segments [p1, q1] and [p2, q2] (Ericson).
 */
function closestPointsBetweenSegments(p1, q1, p2, q2) {
    const d1 = q1.clone().sub(p1);
    const d2 = q2.clone().sub(p2);
    const r = p1.clone().sub(p2);
    const a = d1.lengthSq();
    const e = d2.lengthSq();
    const f = d2.dot(r);

    let s = 0;
    let t = 0;

    if (a <= 1e-10 && e <= 1e-10) {
        return { c1: p1.clone(), c2: p2.clone() };
    }
    if (a <= 1e-10) {
        t = Math.max(0, Math.min(1, f / e));
    } else {
        const c = d1.dot(r);
        if (e <= 1e-10) {
            s = Math.max(0, Math.min(1, -c / a));
        } else {
            const b = d1.dot(d2);
            const denom = a * e - b * b;
            if (denom > 1e-10) {
                s = Math.max(0, Math.min(1, (b * f - c * e) / denom));
            } else {
                s = 0;
            }
            t = (b * s + f) / e;
            if (t < 0) {
                t = 0;
                s = Math.max(0, Math.min(1, -c / a));
            } else if (t > 1) {
                t = 1;
                s = Math.max(0, Math.min(1, (b - c) / a));
            }
        }
    }

    return {
        c1: p1.clone().addScaledVector(d1, s),
        c2: p2.clone().addScaledVector(d2, t)
    };
}

function normalizeQueryOptions(layerMaskOrOptions) {
    if (typeof layerMaskOrOptions === 'number') {
        return {
            layerMask: layerMaskOrOptions,
            includeTriggers: false,
            ignoreBodies: null
        };
    }
    const opts = layerMaskOrOptions ?? {};
    return {
        layerMask: opts.layerMask ?? CollisionLayers.ALL,
        includeTriggers: Boolean(opts.includeTriggers ?? false),
        ignoreBodies: opts.ignoreBodies ?? null
    };
}

export class PhysicsEngine {
    /**
     * @param {Object} [options]
     * @param {number} [options.gravity=-20.0]
     * @param {number} [options.skinWidth=0.005]
     * @param {number} [options.solverIterations=5]
     * @param {number} [options.restitutionThreshold=0.8]
     * @param {number} [options.maxAngularSpeed=22.0]
     * @param {'hash'|'octree'|'none'} [options.broadphase='hash']
     * @param {Object} [options.broadphaseOptions]
     */
    constructor(options = {}) {
        this.rigidBodies = [];
        this.gravity = options.gravity ?? -20.0;
        this.skinWidth = options.skinWidth ?? 0.005;
        this.solverIterations = Math.max(Math.floor(options.solverIterations ?? 5), 1);
        this.restitutionThreshold = options.restitutionThreshold ?? 0.8;
        this.maxAngularSpeed = options.maxAngularSpeed ?? 22.0;

        this.broadphaseType = options.broadphase ?? 'hash';
        this.broadphase = this._createBroadphase(this.broadphaseType, options.broadphaseOptions);

        /** @type {Map<string, { bodyA: any, bodyB: any }>} */
        this._activeTriggers = new Map();
        this._broadphaseDirty = true;
    }

    _createBroadphase(type, opts = {}) {
        if (type === 'octree') return new Octree(opts);
        if (type === 'none') return null;
        return new SpatialHashGrid(opts);
    }

    setBroadphase(type, options = {}) {
        this.broadphaseType = type;
        this.broadphase = this._createBroadphase(type, options);
        this._broadphaseDirty = true;
        return this;
    }

    addRigidBody(body) {
        if (!this.rigidBodies.includes(body)) {
            this.rigidBodies.push(body);
            this._broadphaseDirty = true;
        }
    }

    removeRigidBody(body) {
        const index = this.rigidBodies.indexOf(body);
        if (index > -1) {
            this.rigidBodies.splice(index, 1);
            this._broadphaseDirty = true;

            // Emit trigger exit for any active trigger pairs involving this body
            for (const [key, pair] of [...this._activeTriggers.entries()]) {
                if (pair.bodyA === body || pair.bodyB === body) {
                    this._activeTriggers.delete(key);
                    pair.bodyA.handleTrigger?.('exit', pair.bodyB);
                    pair.bodyB.handleTrigger?.('exit', pair.bodyA);
                }
            }
        }
    }

    _isBodyActive(body) {
        if (!body || !body.enabled) return false;
        if (body.gameObject) {
            if (!body.gameObject.active) return false;
            if (body.gameObject.scene && (!body.gameObject.scene.active || !body.gameObject.scene.loaded)) {
                return false;
            }
        }
        return true;
    }

    _getBodyWorldAABB(body) {
        return body.collider.getWorldAABB(
            body.position,
            body.transform.quaternion,
            body.transform.scale
        );
    }

    _triggerPairKey(bodyA, bodyB) {
        const idA = bodyA.gameObject?.id ?? 0;
        const idB = bodyB.gameObject?.id ?? 0;
        return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
    }

    _rebuildBroadphaseForBodies(activeBodies) {
        if (!this.broadphase) return;
        const items = [];
        for (const body of activeBodies) {
            if (!body.collider || !body.collider.enabled) continue;
            items.push({ body, box: this._getBodyWorldAABB(body) });
        }
        this.broadphase.rebuild(items);
        this._broadphaseDirty = false;
    }

    _ensureBroadphaseReady() {
        if (!this.broadphase || !this._broadphaseDirty) return;
        const activeBodies = this.rigidBodies.filter(b => this._isBodyActive(b));
        this._rebuildBroadphaseForBodies(activeBodies);
    }

    update(deltaTime) {
        if (deltaTime <= 0) return;
        if (deltaTime > 0.1) deltaTime = 0.1;

        const activeBodies = [];
        for (const body of this.rigidBodies) {
            if (this._isBodyActive(body)) {
                activeBodies.push(body);
            }
        }

        // 1. Reset grounded state & integrate dynamic linear + angular positions (semi-implicit Euler)
        for (const body of activeBodies) {
            body.isGrounded = false;
            body.groundNormal.copy(WORLD_UP);
            body.groundVelocity.set(0, 0, 0);
            body._isOverhanging = false;

            if (body.bodyType !== 'dynamic') continue;

            if (body.useGravity) {
                body.velocity.y += this.gravity * deltaTime;
            }

            if (body.linearDamping > 0) {
                const damp = Math.max(0, 1 - body.linearDamping * deltaTime);
                body.velocity.multiplyScalar(damp);
            }

            body.position.addScaledVector(body.velocity, deltaTime);

            if (body.hasRotationalDynamics()) {
                if (body.angularDamping > 0) {
                    body.angularVelocity.multiplyScalar(Math.max(0, 1 - body.angularDamping * deltaTime));
                }

                if (body.wheelAxis) {
                    const worldAxle = body.wheelAxis.clone().applyQuaternion(body.transform.quaternion).normalize();
                    const spinMag = body.angularVelocity.dot(worldAxle);
                    body.angularVelocity.copy(worldAxle).multiplyScalar(spinMag);
                }

                const angSpeed = body.angularVelocity.length();
                if (angSpeed > this.maxAngularSpeed) {
                    body.angularVelocity.multiplyScalar(this.maxAngularSpeed / angSpeed);
                }
                const clampedSpeed = Math.min(angSpeed, this.maxAngularSpeed);
                if (clampedSpeed > 1e-4) {
                    const axis = body.angularVelocity.clone().divideScalar(clampedSpeed);
                    const dq = new THREE.Quaternion().setFromAxisAngle(axis, clampedSpeed * deltaTime);
                    body.transform.quaternion.premultiply(dq).normalize();
                }
            }
        }

        // 2. Spatial Broadphase candidate pair generation (O(n) instead of O(n^2))
        let candidatePairs;
        if (this.broadphase) {
            this._rebuildBroadphaseForBodies(activeBodies);
            candidatePairs = this.broadphase.getCandidatePairs();
        } else {
            candidatePairs = [];
            for (let i = 0; i < activeBodies.length; i++) {
                const a = activeBodies[i];
                if (!a.collider || !a.collider.enabled) continue;
                for (let j = i + 1; j < activeBodies.length; j++) {
                    const b = activeBodies[j];
                    if (!b.collider || !b.collider.enabled) continue;
                    candidatePairs.push([a, b, i, j]);
                }
            }
        }

        // Filter candidate pairs by motion type and collision layer bitmasks
        const activePairs = [];
        for (const pair of candidatePairs) {
            const bodyA = pair[0];
            const bodyB = pair[1];
            const isTriggerPair = bodyA.collider.isTrigger || bodyB.collider.isTrigger;
            const isDynA = bodyA.bodyType === 'dynamic';
            const isDynB = bodyB.bodyType === 'dynamic';
            if (!isDynA && !isDynB && !isTriggerPair) continue;
            if (!bodyA.collider.canCollideWith(bodyB.collider)) continue;
            activePairs.push(pair);
        }

        // 3. Iterative narrowphase & impulse resolution + trigger overlap detection
        /** @type {Map<string, { bodyA: any, bodyB: any, axis: 'X'|'Y'|'Z' }>} */
        const collidedPairs = new Map();
        /** @type {Map<string, { bodyA: any, bodyB: any }>} */
        const currentTriggers = new Map();

        for (let iter = 0; iter < this.solverIterations; iter++) {
            for (const [bodyA, bodyB, idxA, idxB] of activePairs) {
                const isTriggerPair = bodyA.collider.isTrigger || bodyB.collider.isTrigger;
                if (isTriggerPair && iter > 0) continue; // triggers only need 1 overlap check per step

                const contacts = this._computeContacts(bodyA, bodyB);
                if (!contacts || contacts.length === 0) continue;

                if (isTriggerPair) {
                    const tKey = this._triggerPairKey(bodyA, bodyB);
                    if (!currentTriggers.has(tKey)) {
                        currentTriggers.set(tKey, { bodyA, bodyB });
                    }
                    continue;
                }

                const pairKey = `${idxA}:${idxB}`;
                if (!collidedPairs.has(pairKey)) {
                    collidedPairs.set(pairKey, {
                        bodyA,
                        bodyB,
                        axis: this._dominantAxis(contacts[0].normal)
                    });
                }

                const weight = 1 / contacts.length;
                for (const contact of contacts) {
                    this._resolveContact(bodyA, bodyB, contact, deltaTime, weight, iter === 0);
                }
            }
        }

        // 4. Post-solve ground damping & resting stability
        for (const body of activeBodies) {
            if (body.bodyType !== 'dynamic') continue;

            const isRolling = body.isRollingBody();

            if (body.isGrounded) {
                if (isRolling) {
                    if (body.rollingResistance > 0) {
                        const rollDamp = Math.max(0, 1 - body.rollingResistance * deltaTime);
                        body.velocity.x *= rollDamp;
                        body.velocity.z *= rollDamp;
                        body.angularVelocity.multiplyScalar(rollDamp);
                    }
                } else {
                    if (body.friction > 0) {
                        const frictionFactor = Math.pow(1 - Math.min(body.friction, 0.99), deltaTime * 60);
                        const relV = body.velocity.clone().sub(body.groundVelocity);
                        const vDotN = relV.dot(body.groundNormal);
                        const normalPart = body.groundNormal.clone().multiplyScalar(vDotN);
                        const tangentPart = relV.sub(normalPart);
                        tangentPart.multiplyScalar(frictionFactor);
                        body.velocity.copy(body.groundVelocity).add(normalPart).add(tangentPart);
                    }

                    if (!body._isOverhanging && !body.lockRotation && body.collider?.type === 'box') {
                        const restAngDamp = Math.pow(0.76, deltaTime * 60);
                        body.angularVelocity.multiplyScalar(restAngDamp);

                        if (body.alignToSurface && body.angularVelocity.lengthSq() < 2.5) {
                            const nearestFace = this._findNearestFaceNormal(body.transform.quaternion, body.groundNormal);
                            const cosAngle = nearestFace.dot(body.groundNormal);
                            if (cosAngle > 0.92) {
                                const alignQuat = new THREE.Quaternion().setFromUnitVectors(nearestFace, body.groundNormal);
                                const targetQuat = alignQuat.multiply(body.transform.quaternion.clone()).normalize();
                                if (cosAngle > 0.9995 && body.angularVelocity.lengthSq() < 0.05) {
                                    body.transform.quaternion.copy(targetQuat);
                                    body.angularVelocity.set(0, 0, 0);
                                } else {
                                    body.transform.quaternion.slerp(targetQuat, Math.min(1, deltaTime * 14));
                                }
                            }
                        }
                    }
                }

                if (!body._isOverhanging && body.groundNormal.y > 0.98 && body.groundVelocity.lengthSq() < 1e-6) {
                    if (Math.abs(body.velocity.x) < 0.03) body.velocity.x = 0;
                    if (Math.abs(body.velocity.z) < 0.03) body.velocity.z = 0;
                    if (Math.abs(body.velocity.y) < 0.03) body.velocity.y = 0;
                    if (!isRolling && body.angularVelocity.lengthSq() < 0.01) {
                        body.angularVelocity.set(0, 0, 0);
                    }
                }
            }
        }

        // 5. Dispatch collision callbacks
        for (const { bodyA, bodyB, axis } of collidedPairs.values()) {
            bodyA.handleCollisions([bodyB], axis);
            bodyB.handleCollisions([bodyA], axis);
        }

        // 6. Dispatch trigger lifecycle events (Enter / Stay / Exit)
        for (const [key, pair] of currentTriggers.entries()) {
            if (!this._activeTriggers.has(key)) {
                this._activeTriggers.set(key, pair);
                pair.bodyA.handleTrigger('enter', pair.bodyB);
                pair.bodyB.handleTrigger('enter', pair.bodyA);
            } else {
                pair.bodyA.handleTrigger('stay', pair.bodyB);
                pair.bodyB.handleTrigger('stay', pair.bodyA);
            }
        }
        for (const [key, pair] of [...this._activeTriggers.entries()]) {
            if (!currentTriggers.has(key)) {
                this._activeTriggers.delete(key);
                pair.bodyA.handleTrigger('exit', pair.bodyB);
                pair.bodyB.handleTrigger('exit', pair.bodyA);
            }
        }

        // Keep broadphase fresh for post-step spatial queries
        this._broadphaseDirty = true;
    }

    _findNearestFaceNormal(quaternion, targetNormal) {
        let best = WORLD_UP.clone();
        let bestDot = -Infinity;
        for (const localAxis of LOCAL_FACE_AXES) {
            const worldAxis = localAxis.clone().applyQuaternion(quaternion).normalize();
            const d = worldAxis.dot(targetNormal);
            if (d > bestDot) {
                bestDot = d;
                best = worldAxis;
            }
        }
        return best;
    }

    _dominantAxis(normal) {
        const ax = Math.abs(normal.x);
        const ay = Math.abs(normal.y);
        const az = Math.abs(normal.z);
        if (ay >= ax && ay >= az) return 'Y';
        if (ax >= az) return 'X';
        return 'Z';
    }

    _resolveContact(bodyA, bodyB, contact, deltaTime, posWeight = 1, isFirstIter = true) {
        const { normal, depth, point } = contact;
        const invMassA = bodyA.bodyType === 'dynamic' ? 1 / bodyA.mass : 0;
        const invMassB = bodyB.bodyType === 'dynamic' ? 1 / bodyB.mass : 0;
        const totalInvMass = invMassA + invMassB;
        if (totalInvMass <= 0) return;

        // Smooth step-up for character CapsuleCollider hitting a low vertical step edge
        if (
            isFirstIter &&
            bodyA.collider.type === 'capsule' &&
            invMassA > 0 &&
            Math.abs(normal.y) < 0.35 &&
            bodyA.collider.stepHeight > 0
        ) {
            const capBottomY = bodyA.position.y + bodyA.collider.offset.y - bodyA.collider.height * 0.5;
            const otherTopY = this._getBodyWorldAABB(bodyB).max.y;
            const stepDelta = otherTopY - capBottomY;
            if (stepDelta > 0.01 && stepDelta <= bodyA.collider.stepHeight) {
                bodyA.position.y += stepDelta + 0.005;
                bodyA.isGrounded = true;
                return;
            }
        }

        const correction = Math.max(depth, 0) * posWeight;
        if (correction > 0) {
            if (invMassA > 0) {
                bodyA.position.addScaledVector(normal, correction * (invMassA / totalInvMass));
            }
            if (invMassB > 0) {
                bodyB.position.addScaledVector(normal, -correction * (invMassB / totalInvMass));
            }
        }

        const vRimA = bodyA.getSurfaceVelocityAt(point);
        const vRimB = bodyB.getSurfaceVelocityAt(point);

        if (normal.y > 0.45 && invMassA > 0) {
            bodyA.isGrounded = true;
            bodyA.groundNormal.copy(normal);
            bodyA.groundVelocity.copy(bodyB.velocity).add(vRimB);
        }
        if (-normal.y > 0.45 && invMassB > 0) {
            bodyB.isGrounded = true;
            bodyB.groundNormal.copy(normal).negate();
            bodyB.groundVelocity.copy(bodyA.velocity).add(vRimA);
        }

        const centerA = bodyA.position.clone().add(bodyA.collider.offset);
        const centerB = bodyB.position.clone().add(bodyB.collider.offset);
        const rA = point.clone().sub(centerA);
        const rB = point.clone().sub(centerB);

        const invIA = bodyA.getInverseInertia();
        const invIB = bodyB.getInverseInertia();

        const relVel = bodyA.velocity.clone().add(vRimA).sub(bodyB.velocity).sub(vRimB);
        const velAlongNormal = relVel.dot(normal);

        const rACrossN = rA.clone().cross(normal);
        const rBCrossN = rB.clone().cross(normal);
        const denomN = totalInvMass
            + (invIA > 0 ? rACrossN.lengthSq() * invIA : 0)
            + (invIB > 0 ? rBCrossN.lengthSq() * invIB : 0);

        let j = 0;
        if (velAlongNormal < 0 && denomN > 1e-8) {
            let restitution = Math.max(bodyA.restitution, bodyB.restitution);
            if (-velAlongNormal < this.restitutionThreshold) {
                restitution = 0;
            }

            j = (-(1 + restitution) * velAlongNormal) / denomN;

            if (invMassA > 0) bodyA.velocity.addScaledVector(normal, j * invMassA);
            if (invMassB > 0) bodyB.velocity.addScaledVector(normal, -j * invMassB);

            if (invIA > 0) bodyA.angularVelocity.addScaledVector(rACrossN, j * invIA);
            if (invIB > 0) bodyB.angularVelocity.addScaledVector(rBCrossN, -j * invIB);
        }

        if (isFirstIter && contact.overhangA && invMassA > 0 && invIA > 0 && bodyA.useGravity) {
            bodyA._isOverhanging = true;
            const gSupport = bodyA.mass * Math.abs(this.gravity) * deltaTime * posWeight;
            bodyA.angularVelocity.addScaledVector(rACrossN, gSupport * invIA);
            bodyA.velocity.addScaledVector(contact.overhangA, Math.abs(this.gravity) * deltaTime * 0.45);
        }
        if (isFirstIter && contact.overhangB && invMassB > 0 && invIB > 0 && bodyB.useGravity) {
            bodyB._isOverhanging = true;
            const gSupport = bodyB.mass * Math.abs(this.gravity) * deltaTime * posWeight;
            bodyB.angularVelocity.addScaledVector(rBCrossN, -gSupport * invIB);
            bodyB.velocity.addScaledVector(contact.overhangB, Math.abs(this.gravity) * deltaTime * 0.45);
        }

        const mu = Math.max(bodyA.friction, bodyB.friction);
        const hasSpin = bodyA.angularVelocity.lengthSq() > 1e-6 || bodyB.angularVelocity.lengthSq() > 1e-6;
        const effectiveMu = mu > 0 ? mu : (hasSpin ? 0.45 : 0);

        const normalImpulseForFriction = j > 0 ? j : (correction > 0 ? (0.35 * posWeight) / totalInvMass : 0);

        if (effectiveMu > 0 && normalImpulseForFriction > 0) {
            const postRimA = bodyA.getSurfaceVelocityAt(point);
            const postRimB = bodyB.getSurfaceVelocityAt(point);
            const postRelVel = bodyA.velocity.clone().add(postRimA).sub(bodyB.velocity).sub(postRimB);
            const postVn = postRelVel.dot(normal);

            const tangent = postRelVel.sub(normal.clone().multiplyScalar(postVn));
            const tangentLen = tangent.length();
            if (tangentLen > 1e-6) {
                tangent.divideScalar(tangentLen);

                const rACrossT = rA.clone().cross(tangent);
                const rBCrossT = rB.clone().cross(tangent);

                const denomT = totalInvMass
                    + (invIA > 0 ? rACrossT.lengthSq() * invIA : 0)
                    + (invIB > 0 ? rBCrossT.lengthSq() * invIB : 0);

                if (denomT > 1e-8) {
                    let jt = -tangentLen / denomT;
                    const maxFriction = normalImpulseForFriction * effectiveMu;
                    jt = Math.max(-maxFriction, Math.min(maxFriction, jt));

                    if (invMassA > 0) bodyA.velocity.addScaledVector(tangent, jt * invMassA);
                    if (invMassB > 0) bodyB.velocity.addScaledVector(tangent, -jt * invMassB);

                    if (invIA > 0) bodyA.angularVelocity.addScaledVector(rACrossT, jt * invIA);
                    if (invIB > 0) bodyB.angularVelocity.addScaledVector(rBCrossT, -jt * invIB);
                }
            }
        }
    }

    // =========================================================================
    // NARROWPHASE CONTACT MANIFOLDS
    // =========================================================================

    _computeContacts(bodyA, bodyB) {
        const tA = bodyA.collider.type;
        const tB = bodyB.collider.type;

        // Static BVH MeshCollider pairs
        if (tB === 'mesh' && (tA === 'sphere' || tA === 'capsule' || tA === 'box')) {
            return this._contactsVsMesh(bodyA, bodyB);
        }
        if (tA === 'mesh' && (tB === 'sphere' || tB === 'capsule' || tB === 'box')) {
            const list = this._contactsVsMesh(bodyB, bodyA);
            if (!list) return null;
            for (const c of list) c.normal.negate();
            return list;
        }

        // Heightfield pairs
        if (tB === 'heightfield') {
            if (tA === 'box') return this._contactsBoxHeightfield(bodyA, bodyB.collider);
            if (tA === 'sphere') {
                const c = this._contactSphereHeightfield(bodyA.collider, bodyA.position, bodyB.collider);
                return c ? [c] : null;
            }
            if (tA === 'capsule') {
                const c = this._contactCapsuleHeightfield(bodyA, bodyB.collider);
                return c ? [c] : null;
            }
        }
        if (tA === 'heightfield') {
            let list = null;
            if (tB === 'box') list = this._contactsBoxHeightfield(bodyB, bodyA.collider);
            else if (tB === 'sphere') {
                const c = this._contactSphereHeightfield(bodyB.collider, bodyB.position, bodyA.collider);
                if (c) list = [c];
            } else if (tB === 'capsule') {
                const c = this._contactCapsuleHeightfield(bodyB, bodyA.collider);
                if (c) list = [c];
            }
            if (!list) return null;
            for (const c of list) c.normal.negate();
            return list;
        }

        // Capsule pairs
        if (tA === 'capsule' && tB === 'capsule') {
            const c = this._contactCapsuleCapsule(bodyA, bodyB);
            return c ? [c] : null;
        }
        if (tA === 'capsule' && tB === 'sphere') {
            const c = this._contactCapsuleSphere(bodyA, bodyB);
            return c ? [c] : null;
        }
        if (tA === 'sphere' && tB === 'capsule') {
            const c = this._contactCapsuleSphere(bodyB, bodyA);
            if (!c) return null;
            c.normal.negate();
            return [c];
        }
        if (tA === 'capsule' && tB === 'box') {
            const c = this._contactCapsuleOBB(bodyA, bodyB);
            return c ? [c] : null;
        }
        if (tA === 'box' && tB === 'capsule') {
            const c = this._contactCapsuleOBB(bodyB, bodyA);
            if (!c) return null;
            c.normal.negate();
            return [c];
        }

        // Sphere & Box pairs
        if (tA === 'sphere' && tB === 'sphere') {
            const c = this._contactSphereSphere(bodyA.collider, bodyA.position, bodyB.collider, bodyB.position);
            return c ? [c] : null;
        }
        if (tA === 'sphere' && tB === 'box') {
            const c = this._contactSphereOBB(bodyA.collider, bodyA.position, bodyB.collider, bodyB.position, bodyB.transform.quaternion);
            return c ? [c] : null;
        }
        if (tA === 'box' && tB === 'sphere') {
            const c = this._contactSphereOBB(bodyB.collider, bodyB.position, bodyA.collider, bodyA.position, bodyA.transform.quaternion);
            if (!c) return null;
            c.normal.negate();
            return [c];
        }
        if (tA === 'box' && tB === 'box') {
            const c = this._contactOBBOBB(bodyA, bodyB);
            return c ? [c] : null;
        }

        return null;
    }

    _contactSphereSphere(colA, posA, colB, posB) {
        const cA = posA.clone().add(colA.offset);
        const cB = posB.clone().add(colB.offset);
        const delta = cA.clone().sub(cB);
        const distSq = delta.lengthSq();
        const rSum = colA.radius + colB.radius;

        if (distSq >= rSum * rSum) return null;

        let normal;
        let dist;
        if (distSq > 1e-10) {
            dist = Math.sqrt(distSq);
            normal = delta.divideScalar(dist);
        } else {
            dist = 0;
            normal = new THREE.Vector3(0.01, 1, 0).normalize();
        }

        const depth = rSum - dist;
        const point = cB.clone().addScaledVector(normal, colB.radius - depth * 0.5);
        return { normal, depth, point };
    }

    _contactCapsuleCapsule(bodyA, bodyB) {
        const segA = bodyA.collider.getSegment(bodyA.position, bodyA.transform.quaternion);
        const segB = bodyB.collider.getSegment(bodyB.position, bodyB.transform.quaternion);
        const { c1, c2 } = closestPointsBetweenSegments(segA.a, segA.b, segB.a, segB.b);

        const delta = c1.clone().sub(c2);
        const distSq = delta.lengthSq();
        const rSum = bodyA.collider.radius + bodyB.collider.radius;
        if (distSq >= rSum * rSum) return null;

        const dist = distSq > 1e-10 ? Math.sqrt(distSq) : 0;
        const normal = dist > 1e-10 ? delta.divideScalar(dist) : new THREE.Vector3(0.01, 1, 0).normalize();
        const depth = rSum - dist;
        const point = c2.clone().addScaledVector(normal, bodyB.collider.radius - depth * 0.5);
        return { normal, depth, point };
    }

    _contactCapsuleSphere(capBody, sphereBody) {
        const seg = capBody.collider.getSegment(capBody.position, capBody.transform.quaternion);
        const sCenter = sphereBody.position.clone().add(sphereBody.collider.offset);
        const closest = closestPointOnSegment(sCenter, seg.a, seg.b);

        const delta = closest.clone().sub(sCenter);
        const distSq = delta.lengthSq();
        const rSum = capBody.collider.radius + sphereBody.collider.radius;
        if (distSq >= rSum * rSum) return null;

        const dist = distSq > 1e-10 ? Math.sqrt(distSq) : 0;
        const normal = dist > 1e-10 ? delta.divideScalar(dist) : new THREE.Vector3(0, 1, 0);
        const depth = rSum - dist;
        const point = sCenter.clone().addScaledVector(normal, sphereBody.collider.radius - depth * 0.5);
        return { normal, depth, point };
    }

    _contactCapsuleOBB(capBody, boxBody) {
        const seg = capBody.collider.getSegment(capBody.position, capBody.transform.quaternion);
        const boxCol = boxBody.collider;
        const boxCenter = boxBody.position.clone().add(boxCol.offset);
        const boxQuat = boxBody.transform.quaternion;
        const invBoxQuat = boxQuat.clone().conjugate();

        const localA = seg.a.clone().sub(boxCenter).applyQuaternion(invBoxQuat);
        const localB = seg.b.clone().sub(boxCenter).applyQuaternion(invBoxQuat);

        // Find point on segment closest to box (sample endpoints + 3 interior + iterative clamp refinement)
        const clampBox = (v) => new THREE.Vector3(
            Math.max(-boxCol.halfSize.x, Math.min(boxCol.halfSize.x, v.x)),
            Math.max(-boxCol.halfSize.y, Math.min(boxCol.halfSize.y, v.y)),
            Math.max(-boxCol.halfSize.z, Math.min(boxCol.halfSize.z, v.z))
        );

        let bestSegPt = localA.clone();
        let bestBoxPt = clampBox(localA);
        let bestDistSq = bestSegPt.distanceToSquared(bestBoxPt);

        for (let k = 0; k <= 4; k++) {
            const cand = localA.clone().lerp(localB, k / 4);
            const clamped = clampBox(cand);
            const refinedSeg = closestPointOnSegment(clamped, localA, localB);
            const refinedBox = clampBox(refinedSeg);
            const dSq = refinedSeg.distanceToSquared(refinedBox);
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestSegPt = refinedSeg;
                bestBoxPt = refinedBox;
            }
        }

        const r = capBody.collider.radius;
        if (bestDistSq >= r * r) return null;

        const worldClosest = bestBoxPt.clone().applyQuaternion(boxQuat).add(boxCenter);

        if (bestDistSq > 1e-10) {
            const dist = Math.sqrt(bestDistSq);
            const normal = bestSegPt.clone().sub(bestBoxPt).divideScalar(dist).applyQuaternion(boxQuat).normalize();
            return { normal, depth: r - dist, point: worldClosest };
        }

        // Segment point inside OBB: push out through nearest box face
        const dx = boxCol.halfSize.x - Math.abs(bestSegPt.x);
        const dy = boxCol.halfSize.y - Math.abs(bestSegPt.y);
        const dz = boxCol.halfSize.z - Math.abs(bestSegPt.z);

        const localNormal = new THREE.Vector3();
        let minPen;
        if (dy <= dx && dy <= dz) {
            minPen = dy;
            localNormal.set(0, bestSegPt.y >= 0 ? 1 : -1, 0);
        } else if (dx <= dz) {
            minPen = dx;
            localNormal.set(bestSegPt.x >= 0 ? 1 : -1, 0, 0);
        } else {
            minPen = dz;
            localNormal.set(0, 0, bestSegPt.z >= 0 ? 1 : -1);
        }

        const normal = localNormal.applyQuaternion(boxQuat).normalize();
        return { normal, depth: minPen + r, point: worldClosest };
    }

    _contactCapsuleHeightfield(capBody, hfCol) {
        const seg = capBody.collider.getSegment(capBody.position, capBody.transform.quaternion);
        const lowPt = seg.a.y <= seg.b.y ? seg.a : seg.b;
        const terrainY = hfCol.getHeightAt(lowPt.x, lowPt.z);
        if (terrainY === -Infinity) return null;

        const normal = hfCol.getNormalAt(lowPt.x, lowPt.z);
        const distAlongNormal = (lowPt.y - terrainY) * normal.y;
        const depth = capBody.collider.radius - distAlongNormal;
        if (depth <= 0) return null;

        return {
            normal,
            depth,
            point: new THREE.Vector3(lowPt.x, terrainY, lowPt.z)
        };
    }

    _contactsVsMesh(dynBody, meshBody) {
        const meshCol = meshBody.collider;
        if (!meshCol.bvh || !meshCol.bvh.root) return null;

        const meshMat = meshCol.getWorldMatrix(
            meshBody.position,
            meshBody.transform.quaternion,
            meshBody.transform.scale
        );
        const invMeshMat = meshMat.clone().invert();
        const normalMat = new THREE.Matrix3().getNormalMatrix(meshMat);

        const worldAABB = this._getBodyWorldAABB(dynBody);
        const localAABB = worldAABB.clone().applyMatrix4(invMeshMat);
        const triIndices = meshCol.bvh.queryAABB(localAABB);
        if (triIndices.length === 0) return null;

        const contacts = [];
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        const closest = new THREE.Vector3();
        const scale = meshBody.transform.scale;
        const approxScale = (Math.abs(scale.x) + Math.abs(scale.y) + Math.abs(scale.z)) / 3 || 1;

        if (dynBody.collider.type === 'sphere') {
            const worldCenter = dynBody.position.clone().add(dynBody.collider.offset);
            const localCenter = worldCenter.clone().applyMatrix4(invMeshMat);
            const rWorld = dynBody.collider.radius;

            for (const triIdx of triIndices) {
                meshCol.bvh.getTriangle(triIdx, a, b, c);
                closestPointOnTriangle(localCenter, a, b, c, closest);
                const worldPt = closest.clone().applyMatrix4(meshMat);
                const delta = worldCenter.clone().sub(worldPt);
                const distSq = delta.lengthSq();
                if (distSq >= rWorld * rWorld) continue;

                let normal;
                let dist;
                if (distSq > 1e-10) {
                    dist = Math.sqrt(distSq);
                    normal = delta.divideScalar(dist);
                } else {
                    dist = 0;
                    normal = b.clone().sub(a).cross(c.clone().sub(a)).applyMatrix3(normalMat).normalize();
                }
                contacts.push({ normal, depth: rWorld - dist, point: worldPt });
            }
        } else if (dynBody.collider.type === 'capsule') {
            const seg = dynBody.collider.getSegment(dynBody.position, dynBody.transform.quaternion);
            const localA = seg.a.clone().applyMatrix4(invMeshMat);
            const localB = seg.b.clone().applyMatrix4(invMeshMat);
            const rWorld = dynBody.collider.radius;

            for (const triIdx of triIndices) {
                meshCol.bvh.getTriangle(triIdx, a, b, c);
                // Sample 3 points along capsule segment & refine closest point to triangle
                let bestDistSq = Infinity;
                let bestSegWorld = null;
                let bestTriWorld = null;

                for (let s = 0; s <= 2; s++) {
                    const pLocal = localA.clone().lerp(localB, s / 2);
                    closestPointOnTriangle(pLocal, a, b, c, closest);
                    const refinedSegLocal = closestPointOnSegment(closest, localA, localB);
                    closestPointOnTriangle(refinedSegLocal, a, b, c, closest);

                    const segW = refinedSegLocal.clone().applyMatrix4(meshMat);
                    const triW = closest.clone().applyMatrix4(meshMat);
                    const dSq = segW.distanceToSquared(triW);
                    if (dSq < bestDistSq) {
                        bestDistSq = dSq;
                        bestSegWorld = segW;
                        bestTriWorld = triW;
                    }
                }

                if (bestDistSq >= rWorld * rWorld) continue;
                const dist = bestDistSq > 1e-10 ? Math.sqrt(bestDistSq) : 0;
                const normal = dist > 1e-10
                    ? bestSegWorld.clone().sub(bestTriWorld).divideScalar(dist)
                    : b.clone().sub(a).cross(c.clone().sub(a)).applyMatrix3(normalMat).normalize();
                contacts.push({ normal, depth: rWorld - dist, point: bestTriWorld });
            }
        } else if (dynBody.collider.type === 'box') {
            const corners = dynBody.collider.getCorners(dynBody.position, dynBody.transform.quaternion);
            const worldCenter = dynBody.position.clone().add(dynBody.collider.offset);
            const localCenter = worldCenter.clone().applyMatrix4(invMeshMat);
            const localCorners = corners.map(p => p.clone().applyMatrix4(invMeshMat));
            const axes = dynBody.collider.getWorldAxes(dynBody.transform.quaternion);

            for (const triIdx of triIndices) {
                meshCol.bvh.getTriangle(triIdx, a, b, c);
                const triNormalLocal = b.clone().sub(a).cross(c.clone().sub(a));
                if (triNormalLocal.lengthSq() < 1e-10) continue;
                triNormalLocal.normalize();

                // Orient normal toward box center (for double-sided meshes)
                const worldTriNormal = triNormalLocal.clone().applyMatrix3(normalMat).normalize();
                const triCenterWorld = a.clone().add(b).add(c).multiplyScalar(1 / 3).applyMatrix4(meshMat);
                if (meshCol.doubleSided && worldCenter.clone().sub(triCenterWorld).dot(worldTriNormal) < 0) {
                    worldTriNormal.negate();
                }

                // Quick plane separation check
                const boxExtent = dynBody.collider.getProjectedHalfExtent(axes, worldTriNormal);
                const centerDist = worldCenter.clone().sub(triCenterWorld).dot(worldTriNormal);
                if (centerDist >= boxExtent || centerDist < -boxExtent) continue;

                // Check deepest corners projecting onto triangle
                let deepestPen = 0;
                let deepestPt = null;
                for (let k = 0; k < localCorners.length; k++) {
                    const lc = localCorners[k];
                    closestPointOnTriangle(lc, a, b, c, closest);
                    const closestW = closest.clone().applyMatrix4(meshMat);
                    const cornerW = corners[k];
                    // Corner must be close horizontally to triangle and slightly behind its plane
                    const planeDist = cornerW.clone().sub(closestW).dot(worldTriNormal);
                    const lateralSq = cornerW.distanceToSquared(closestW) - planeDist * planeDist;
                    if (planeDist < 0 && lateralSq < 0.08 * approxScale && -planeDist < boxExtent) {
                        const pen = -planeDist;
                        if (pen > deepestPen) {
                            deepestPen = pen;
                            deepestPt = closestW;
                        }
                    }
                }

                // Also test box center closest point for thin triangles stabbing a box face
                if (!deepestPt) {
                    closestPointOnTriangle(localCenter, a, b, c, closest);
                    const closestW = closest.clone().applyMatrix4(meshMat);
                    const toCenter = worldCenter.clone().sub(closestW);
                    const dist = toCenter.dot(worldTriNormal);
                    const pen = boxExtent - Math.abs(dist);
                    if (pen > 0 && toCenter.lengthSq() < boxExtent * boxExtent * 1.5) {
                        deepestPen = pen;
                        deepestPt = closestW;
                    }
                }

                if (deepestPt && deepestPen > 0) {
                    contacts.push({ normal: worldTriNormal, depth: deepestPen, point: deepestPt });
                }
            }
        }

        if (contacts.length === 0) return null;
        contacts.sort((x, y) => y.depth - x.depth);
        return contacts.slice(0, 4);
    }

    _contactSphereOBB(sphereCol, spherePos, boxCol, boxPos, boxQuat) {
        const sphereCenter = spherePos.clone().add(sphereCol.offset);
        const boxCenter = boxPos.clone().add(boxCol.offset);
        const invBoxQuat = boxQuat.clone().conjugate();

        const localCenter = sphereCenter.clone().sub(boxCenter).applyQuaternion(invBoxQuat);
        const hx = boxCol.halfSize.x;
        const hy = boxCol.halfSize.y;
        const hz = boxCol.halfSize.z;

        const localClosest = new THREE.Vector3(
            Math.max(-hx, Math.min(hx, localCenter.x)),
            Math.max(-hy, Math.min(hy, localCenter.y)),
            Math.max(-hz, Math.min(hz, localCenter.z))
        );

        const localDelta = localCenter.clone().sub(localClosest);
        const distSq = localDelta.lengthSq();
        const r = sphereCol.radius;

        if (distSq >= r * r) return null;

        const worldClosest = localClosest.clone().applyQuaternion(boxQuat).add(boxCenter);

        if (distSq > 1e-10) {
            const dist = Math.sqrt(distSq);
            const normal = localDelta.divideScalar(dist).applyQuaternion(boxQuat).normalize();
            return { normal, depth: r - dist, point: worldClosest };
        }

        const dx = hx - Math.abs(localCenter.x);
        const dy = hy - Math.abs(localCenter.y);
        const dz = hz - Math.abs(localCenter.z);

        const localNormal = new THREE.Vector3();
        let minPen;
        if (dy <= dx && dy <= dz) {
            minPen = dy;
            localNormal.set(0, localCenter.y >= 0 ? 1 : -1, 0);
        } else if (dx <= dz) {
            minPen = dx;
            localNormal.set(localCenter.x >= 0 ? 1 : -1, 0, 0);
        } else {
            minPen = dz;
            localNormal.set(0, 0, localCenter.z >= 0 ? 1 : -1);
        }

        const normal = localNormal.applyQuaternion(boxQuat).normalize();
        return { normal, depth: minPen + r, point: worldClosest };
    }

    _contactOBBOBB(bodyA, bodyB) {
        const colA = bodyA.collider;
        const colB = bodyB.collider;
        const quatA = bodyA.transform.quaternion;
        const quatB = bodyB.transform.quaternion;
        const cA = bodyA.position.clone().add(colA.offset);
        const cB = bodyB.position.clone().add(colB.offset);
        const delta = cA.clone().sub(cB);

        const axesA = colA.getWorldAxes(quatA);
        const axesB = colB.getWorldAxes(quatB);

        let minOverlap = Infinity;
        let bestAxis = null;
        let bestScore = Infinity;

        const testAxis = (rawAxis, isEdge) => {
            const lenSq = rawAxis.lengthSq();
            if (lenSq < 1e-6) return true;
            const axis = rawAxis.clone().divideScalar(Math.sqrt(lenSq));

            const projA = colA.getProjectedHalfExtent(axesA, axis);
            const projB = colB.getProjectedHalfExtent(axesB, axis);
            const dist = Math.abs(delta.dot(axis));
            const overlap = projA + projB - dist;

            if (overlap <= 0) return false;

            const score = isEdge ? overlap * 1.03 : overlap;
            if (score < bestScore) {
                bestScore = score;
                minOverlap = overlap;
                bestAxis = axis;
                if (delta.dot(bestAxis) < 0) {
                    bestAxis.negate();
                }
            }
            return true;
        };

        for (let i = 0; i < 3; i++) {
            if (!testAxis(axesA[i], false)) return null;
        }
        for (let i = 0; i < 3; i++) {
            if (!testAxis(axesB[i], false)) return null;
        }
        for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
                if (!testAxis(axesA[i].clone().cross(axesB[j]), true)) return null;
            }
        }

        if (!bestAxis || minOverlap <= 0) return null;

        let bestDotA = 0;
        let faceIdxA = 0;
        for (let i = 0; i < 3; i++) {
            const d = Math.abs(axesA[i].dot(bestAxis));
            if (d > bestDotA) { bestDotA = d; faceIdxA = i; }
        }
        let bestDotB = 0;
        let faceIdxB = 0;
        for (let i = 0; i < 3; i++) {
            const d = Math.abs(axesB[i].dot(bestAxis));
            if (d > bestDotB) { bestDotB = d; faceIdxB = i; }
        }

        if (bestDotA > 0.94 && bestDotB > 0.94) {
            const aIsUpper = bestAxis.y > 0.7;
            const bIsUpper = bestAxis.y < -0.7;

            if (aIsUpper || bIsUpper) {
                const upperCol = aIsUpper ? colA : colB;
                const lowerCol = aIsUpper ? colB : colA;
                const upperAxes = aIsUpper ? axesA : axesB;
                const lowerAxes = aIsUpper ? axesB : axesA;
                const upperCenter = aIsUpper ? cA : cB;
                const lowerCenter = aIsUpper ? cB : cA;
                const lowerFaceIdx = aIsUpper ? faceIdxB : faceIdxA;
                const upNormal = aIsUpper ? bestAxis : bestAxis.clone().negate();

                const tangentIdx = [0, 1, 2].filter(i => i !== lowerFaceIdx);
                const tU = lowerAxes[tangentIdx[0]];
                const tV = lowerAxes[tangentIdx[1]];
                const lowerHalf = [lowerCol.halfSize.x, lowerCol.halfSize.y, lowerCol.halfSize.z];
                const lHalfU = lowerHalf[tangentIdx[0]];
                const lHalfV = lowerHalf[tangentIdx[1]];

                const uHalfU = upperCol.getProjectedHalfExtent(upperAxes, tU);
                const uHalfV = upperCol.getProjectedHalfExtent(upperAxes, tV);

                const relUpper = upperCenter.clone().sub(lowerCenter);
                const relU = relUpper.dot(tU);
                const relV = relUpper.dot(tV);

                const minU = Math.max(-lHalfU, relU - uHalfU);
                const maxU = Math.min(lHalfU, relU + uHalfU);
                const minV = Math.max(-lHalfV, relV - uHalfV);
                const maxV = Math.min(lHalfV, relV + uHalfV);

                const cpU = Math.max(minU, Math.min(maxU, relU));
                const cpV = Math.max(minV, Math.min(maxV, relV));

                const faceDistLower = lowerHalf[lowerFaceIdx];
                const point = lowerCenter.clone()
                    .addScaledVector(upNormal, faceDistLower)
                    .addScaledVector(tU, cpU)
                    .addScaledVector(tV, cpV);

                let overhangA = null;
                let overhangB = null;
                const overU = relU - cpU;
                const overV = relV - cpV;
                if (overU * overU + overV * overV > 1e-4) {
                    const overhangDir = tU.clone().multiplyScalar(overU).addScaledVector(tV, overV).normalize();
                    if (aIsUpper) overhangA = overhangDir;
                    else overhangB = overhangDir;
                }

                return { normal: bestAxis, depth: minOverlap, point, overhangA, overhangB };
            }

            const tangentIdxB = [0, 1, 2].filter(i => i !== faceIdxB);
            const tU = axesB[tangentIdxB[0]];
            const tV = axesB[tangentIdxB[1]];
            const halfB = [colB.halfSize.x, colB.halfSize.y, colB.halfSize.z];
            const bHalfU = halfB[tangentIdxB[0]];
            const bHalfV = halfB[tangentIdxB[1]];
            const aHalfU = colA.getProjectedHalfExtent(axesA, tU);
            const aHalfV = colA.getProjectedHalfExtent(axesA, tV);
            const relU = delta.dot(tU);
            const relV = delta.dot(tV);
            const midU = (Math.max(-bHalfU, relU - aHalfU) + Math.min(bHalfU, relU + aHalfU)) * 0.5;
            const midV = (Math.max(-bHalfV, relV - aHalfV) + Math.min(bHalfV, relV + aHalfV)) * 0.5;
            const faceDistB = halfB[faceIdxB];
            const point = cB.clone()
                .addScaledVector(bestAxis, faceDistB)
                .addScaledVector(tU, midU)
                .addScaledVector(tV, midV);

            return { normal: bestAxis, depth: minOverlap, point };
        }

        const point = this._computeTiltedOBBContactPoint(
            colA, bodyA.position, quatA,
            colB, bodyB.position, quatB,
            bestAxis
        );
        return { normal: bestAxis, depth: minOverlap, point };
    }

    _computeTiltedOBBContactPoint(colA, posA, quatA, colB, posB, quatB, normal) {
        const cB = posB.clone().add(colB.offset);
        const invQuatB = quatB.clone().conjugate();
        const eps = 0.04;

        const cornersA = colA.getCorners(posA, quatA);
        let minProj = Infinity;
        const candidates = [];

        for (const p of cornersA) {
            const localP = p.clone().sub(cB).applyQuaternion(invQuatB);
            if (
                Math.abs(localP.x) <= colB.halfSize.x + eps &&
                Math.abs(localP.y) <= colB.halfSize.y + eps &&
                Math.abs(localP.z) <= colB.halfSize.z + eps
            ) {
                const proj = p.dot(normal);
                if (proj < minProj) minProj = proj;
                candidates.push({ p, proj });
            }
        }

        const deepest = candidates.filter(c => c.proj <= minProj + 0.035);
        if (deepest.length > 0) {
            const avg = new THREE.Vector3();
            for (const c of deepest) avg.add(c.p);
            return avg.divideScalar(deepest.length);
        }

        const cA = posA.clone().add(colA.offset);
        const invQuatA = quatA.clone().conjugate();
        const cornersB = colB.getCorners(posB, quatB);
        let maxProj = -Infinity;
        const candidatesB = [];

        for (const p of cornersB) {
            const localP = p.clone().sub(cA).applyQuaternion(invQuatA);
            if (
                Math.abs(localP.x) <= colA.halfSize.x + eps &&
                Math.abs(localP.y) <= colA.halfSize.y + eps &&
                Math.abs(localP.z) <= colA.halfSize.z + eps
            ) {
                const proj = p.dot(normal);
                if (proj > maxProj) maxProj = proj;
                candidatesB.push({ p, proj });
            }
        }

        const deepestB = candidatesB.filter(c => c.proj >= maxProj - 0.035);
        if (deepestB.length > 0) {
            const avg = new THREE.Vector3();
            for (const c of deepestB) avg.add(c.p);
            return avg.divideScalar(deepestB.length);
        }

        const supA = colA.getSupportPoint(posA, quatA, normal.clone().negate());
        const supB = colB.getSupportPoint(posB, quatB, normal);
        return supA.add(supB).multiplyScalar(0.5);
    }

    _contactSphereHeightfield(colA, posA, hfCol) {
        const cx = posA.x + colA.offset.x;
        const cy = posA.y + colA.offset.y;
        const cz = posA.z + colA.offset.z;

        const terrainY = hfCol.getHeightAt(cx, cz);
        if (terrainY === -Infinity) return null;

        const normal = hfCol.getNormalAt(cx, cz);
        const distAlongNormal = (cy - terrainY) * normal.y;
        const depth = colA.radius - distAlongNormal;

        if (depth <= 0) return null;

        const point = new THREE.Vector3(cx, terrainY, cz);
        return { normal, depth, point };
    }

    _contactsBoxHeightfield(bodyA, hfCol) {
        const corners = bodyA.collider.getCorners(bodyA.position, bodyA.transform.quaternion);
        const contacts = [];

        for (const p of corners) {
            const terrainY = hfCol.getHeightAt(p.x, p.z);
            if (terrainY === -Infinity) continue;

            const normal = hfCol.getNormalAt(p.x, p.z);
            const depth = (terrainY - p.y) * normal.y;
            if (depth > 0) {
                contacts.push({
                    normal,
                    depth,
                    point: new THREE.Vector3(p.x, terrainY, p.z)
                });
            }
        }

        if (contacts.length === 0) return null;
        contacts.sort((a, b) => b.depth - a.depth);
        return contacts.slice(0, 4);
    }

    // =========================================================================
    // SPATIAL QUERIES: RAYCAST, SPHERECAST, OVERLAP SPHERE & OVERLAP BOX
    // =========================================================================

    _matchesQueryFilter(body, opts) {
        if (!this._isBodyActive(body) || !body.collider || !body.collider.enabled) return false;
        if (!opts.includeTriggers && body.collider.isTrigger) return false;
        if ((body.collider.layer & opts.layerMask) === 0) return false;
        if (opts.ignoreBodies && opts.ignoreBodies.includes(body)) return false;
        return true;
    }

    _raycastBody(ray, body, maxDist) {
        const col = body.collider;

        if (col.type === 'sphere') {
            const center = body.position.clone().add(col.offset);
            const oc = ray.origin.clone().sub(center);
            const b = oc.dot(ray.direction);
            const c = oc.lengthSq() - col.radius * col.radius;
            const disc = b * b - c;
            if (disc < 0) return null;
            const sqrtD = Math.sqrt(disc);
            let t = -b - sqrtD;
            if (t < 0) t = -b + sqrtD;
            if (t < 0 || t > maxDist) return null;
            const point = ray.origin.clone().addScaledVector(ray.direction, t);
            const normal = point.clone().sub(center).normalize();
            return { distance: t, point, normal };
        }

        if (col.type === 'box') {
            const center = body.position.clone().add(col.offset);
            const quat = body.transform.quaternion;
            const invQuat = quat.clone().conjugate();
            const localOrigin = ray.origin.clone().sub(center).applyQuaternion(invQuat);
            const localDir = ray.direction.clone().applyQuaternion(invQuat).normalize();
            const hx = col.halfSize.x, hy = col.halfSize.y, hz = col.halfSize.z;

            let tMin = 0;
            let tMax = maxDist;
            let hitAxis = -1;
            let hitSign = 1;

            const axes = [
                [localOrigin.x, localDir.x, hx, 0],
                [localOrigin.y, localDir.y, hy, 1],
                [localOrigin.z, localDir.z, hz, 2]
            ];

            for (const [o, d, h, idx] of axes) {
                if (Math.abs(d) < 1e-8) {
                    if (o < -h || o > h) return null;
                } else {
                    const invD = 1 / d;
                    let t1 = (-h - o) * invD;
                    let t2 = (h - o) * invD;
                    let sign = -1;
                    if (t1 > t2) {
                        const tmp = t1; t1 = t2; t2 = tmp;
                        sign = 1;
                    }
                    if (t1 > tMin) {
                        tMin = t1;
                        hitAxis = idx;
                        hitSign = sign;
                    }
                    tMax = Math.min(tMax, t2);
                    if (tMin > tMax) return null;
                }
            }

            if (tMin < 0 || tMin > maxDist) return null;
            const point = ray.origin.clone().addScaledVector(ray.direction, tMin);
            const localNormal = new THREE.Vector3();
            if (hitAxis === 0) localNormal.set(hitSign, 0, 0);
            else if (hitAxis === 1) localNormal.set(0, hitSign, 0);
            else if (hitAxis === 2) localNormal.set(0, 0, hitSign);
            else localNormal.copy(localDir).negate();
            const normal = localNormal.applyQuaternion(quat).normalize();
            return { distance: tMin, point, normal };
        }

        if (col.type === 'capsule') {
            const seg = col.getSegment(body.position, body.transform.quaternion);
            const r = col.radius;
            const rSq = r * r;
            let bestT = Infinity;
            let bestNormal = null;

            // Infinite cylinder intersection along segment axis
            const ba = seg.b.clone().sub(seg.a);
            const oa = ray.origin.clone().sub(seg.a);
            const baba = ba.lengthSq();
            const bard = ba.dot(ray.direction);
            const baoa = ba.dot(oa);
            const rdoa = ray.direction.dot(oa);
            const oaoa = oa.lengthSq();

            const aCoeff = baba - bard * bard;
            const bCoeff = baba * rdoa - baoa * bard;
            const cCoeff = baba * oaoa - baoa * baoa - rSq * baba;
            const disc = bCoeff * bCoeff - aCoeff * cCoeff;

            if (disc >= 0 && Math.abs(aCoeff) > 1e-8) {
                const t = (-bCoeff - Math.sqrt(disc)) / aCoeff;
                if (t >= 0 && t <= maxDist) {
                    const y = baoa + t * bard;
                    if (y >= 0 && y <= baba) {
                        bestT = t;
                        const hitPt = ray.origin.clone().addScaledVector(ray.direction, t);
                        const axisPt = seg.a.clone().addScaledVector(ba, y / baba);
                        bestNormal = hitPt.sub(axisPt).normalize();
                    }
                }
            }

            // Hemispherical end-caps
            for (const capCenter of [seg.a, seg.b]) {
                const oc = ray.origin.clone().sub(capCenter);
                const b = oc.dot(ray.direction);
                const c = oc.lengthSq() - rSq;
                const d = b * b - c;
                if (d < 0) continue;
                const t = -b - Math.sqrt(d);
                if (t >= 0 && t <= maxDist && t < bestT) {
                    bestT = t;
                    const hitPt = ray.origin.clone().addScaledVector(ray.direction, t);
                    bestNormal = hitPt.sub(capCenter).normalize();
                }
            }

            if (bestT > maxDist || !bestNormal) return null;
            return {
                distance: bestT,
                point: ray.origin.clone().addScaledVector(ray.direction, bestT),
                normal: bestNormal
            };
        }

        if (col.type === 'mesh' && col.bvh?.root) {
            const worldMat = col.getWorldMatrix(body.position, body.transform.quaternion, body.transform.scale);
            const invMat = worldMat.clone().invert();
            const localOrigin = ray.origin.clone().applyMatrix4(invMat);
            const localEnd = ray.origin.clone().add(ray.direction).applyMatrix4(invMat);
            const localDir = localEnd.sub(localOrigin);
            const dirScale = localDir.length();
            if (dirScale < 1e-8) return null;
            localDir.divideScalar(dirScale);

            const localHit = col.bvh.raycast(new THREE.Ray(localOrigin, localDir), maxDist * dirScale, col.doubleSided);
            if (!localHit) return null;

            const worldPoint = localHit.point.clone().applyMatrix4(worldMat);
            const worldDist = ray.origin.distanceTo(worldPoint);
            if (worldDist > maxDist) return null;

            const normalMat = new THREE.Matrix3().getNormalMatrix(worldMat);
            const worldNormal = localHit.normal.clone().applyMatrix3(normalMat).normalize();
            return {
                distance: worldDist,
                point: worldPoint,
                normal: worldNormal,
                triangleIndex: localHit.triangleIndex
            };
        }

        if (col.type === 'heightfield') {
            const worldAABB = this._getBodyWorldAABB(body);
            const entryPt = new THREE.Vector3();
            if (!worldAABB.containsPoint(ray.origin) && !ray.intersectBox(worldAABB, entryPt)) {
                return null;
            }
            const tStart = worldAABB.containsPoint(ray.origin) ? 0 : ray.origin.distanceTo(entryPt);
            const limit = Math.min(maxDist, tStart + worldAABB.getSize(new THREE.Vector3()).length());
            const stepSize = Math.max(col.width / Math.max(col.segmentsX, 1) * 0.4, 0.2);

            let prevT = tStart;
            let prevAbove = true;
            for (let t = tStart; t <= limit; t += stepSize) {
                const pt = ray.origin.clone().addScaledVector(ray.direction, t);
                const h = col.getHeightAt(pt.x, pt.z);
                if (h === -Infinity) {
                    prevT = t;
                    continue;
                }
                const above = pt.y >= h;
                if (!above && (prevAbove || t === tStart)) {
                    // Binary refine intersection
                    let lo = prevT;
                    let hi = t;
                    for (let k = 0; k < 8; k++) {
                        const mid = (lo + hi) * 0.5;
                        const mp = ray.origin.clone().addScaledVector(ray.direction, mid);
                        const mh = col.getHeightAt(mp.x, mp.z);
                        if (mh !== -Infinity && mp.y < mh) hi = mid;
                        else lo = mid;
                    }
                    const hitDist = (lo + hi) * 0.5;
                    if (hitDist > maxDist) return null;
                    const hitPt = ray.origin.clone().addScaledVector(ray.direction, hitDist);
                    return {
                        distance: hitDist,
                        point: hitPt,
                        normal: col.getNormalAt(hitPt.x, hitPt.z)
                    };
                }
                prevAbove = above;
                prevT = t;
            }
            return null;
        }

        return null;
    }

    /**
     * Cast a ray and return the closest hit matching `layerMaskOrOptions` (or null).
     * @param {THREE.Vector3} origin
     * @param {THREE.Vector3} direction
     * @param {number} [maxDist=Infinity]
     * @param {number|Object} [layerMaskOrOptions=CollisionLayers.ALL]
     */
    raycast(origin, direction, maxDist = Infinity, layerMaskOrOptions = CollisionLayers.ALL) {
        const hits = this.raycastAll(origin, direction, maxDist, layerMaskOrOptions);
        return hits.length > 0 ? hits[0] : null;
    }

    /**
     * Cast a ray and return all hits sorted by ascending distance.
     */
    raycastAll(origin, direction, maxDist = Infinity, layerMaskOrOptions = CollisionLayers.ALL) {
        const opts = normalizeQueryOptions(layerMaskOrOptions);

        const dir = direction.clone().normalize();
        const ray = new THREE.Ray(origin.clone(), dir);
        const hits = [];
        const tmpPt = new THREE.Vector3();

        for (const body of this.rigidBodies) {
            if (!this._matchesQueryFilter(body, opts)) continue;

            // Fast AABB reject
            const aabb = this._getBodyWorldAABB(body);
            if (!aabb.containsPoint(ray.origin)) {
                const boxHit = ray.intersectBox(aabb, tmpPt);
                if (!boxHit || boxHit.distanceTo(ray.origin) > maxDist) continue;
            }

            const hit = this._raycastBody(ray, body, maxDist);
            if (hit) {
                hits.push({
                    body,
                    collider: body.collider,
                    gameObject: body.gameObject,
                    distance: hit.distance,
                    point: hit.point,
                    normal: hit.normal,
                    triangleIndex: hit.triangleIndex
                });
            }
        }

        hits.sort((a, b) => a.distance - b.distance);
        return hits;
    }

    /**
     * Sweep a sphere of `radius` along `direction` up to `maxDist` and return the closest hit.
     */
    sphereCast(origin, direction, radius, maxDist = Infinity, layerMaskOrOptions = CollisionLayers.ALL) {
        const opts = normalizeQueryOptions(layerMaskOrOptions);

        const dir = direction.clone().normalize();
        const ray = new THREE.Ray(origin.clone(), dir);
        const r = Math.max(radius, 0.001);
        let bestHit = null;
        const tmpPt = new THREE.Vector3();

        for (const body of this.rigidBodies) {
            if (!this._matchesQueryFilter(body, opts)) continue;

            const expandedAABB = this._getBodyWorldAABB(body).expandByScalar(r);
            if (!expandedAABB.containsPoint(ray.origin)) {
                const boxHit = ray.intersectBox(expandedAABB, tmpPt);
                if (!boxHit || boxHit.distanceTo(ray.origin) > maxDist) continue;
            }

            const col = body.collider;
            let candidate = null;

            if (col.type === 'sphere') {
                // Minkowski sum: sphere of radius (col.radius + r)
                const savedR = col.radius;
                col.radius = savedR + r;
                candidate = this._raycastBody(ray, body, maxDist);
                col.radius = savedR;
                if (candidate) {
                    candidate.point = candidate.point.clone().addScaledVector(candidate.normal, -r);
                }
            } else if (col.type === 'box') {
                // Approximate swept sphere against OBB by raycasting expanded OBB
                const savedH = col.halfSize.clone();
                col.halfSize.addScalar(r);
                candidate = this._raycastBody(ray, body, maxDist);
                col.halfSize.copy(savedH);
                if (candidate) {
                    candidate.point = candidate.point.clone().addScaledVector(candidate.normal, -r);
                }
            } else {
                // General shape march along ray for capsules / meshes / heightfields
                const step = Math.max(r * 0.5, 0.15);
                const limit = Math.min(maxDist, 100);
                const probeGo = { transform: new THREE.Object3D(), active: true };
                const probeCol = { type: 'sphere', radius: r, offset: new THREE.Vector3(), enabled: true };
                const probeBody = { collider: probeCol, position: probeGo.transform.position, transform: probeGo.transform };

                for (let t = 0; t <= limit; t += step) {
                    probeBody.position.copy(origin).addScaledVector(dir, t);
                    const contacts = this._computeContacts(probeBody, body);
                    if (contacts && contacts.length > 0) {
                        candidate = {
                            distance: Math.max(0, t - contacts[0].depth),
                            point: contacts[0].point,
                            normal: contacts[0].normal
                        };
                        break;
                    }
                }
            }

            if (candidate && (!bestHit || candidate.distance < bestHit.distance)) {
                bestHit = {
                    body,
                    collider: col,
                    gameObject: body.gameObject,
                    distance: candidate.distance,
                    point: candidate.point,
                    normal: candidate.normal
                };
            }
        }

        return bestHit;
    }

    /**
     * Find all active RigidBodies overlapping a world-space sphere.
     */
    overlapSphere(center, radius, layerMaskOrOptions = CollisionLayers.ALL) {
        const opts = normalizeQueryOptions(layerMaskOrOptions);

        const r = Math.max(radius, 0.001);
        const queryBox = new THREE.Box3(
            new THREE.Vector3(center.x - r, center.y - r, center.z - r),
            new THREE.Vector3(center.x + r, center.y + r, center.z + r)
        );

        this._ensureBroadphaseReady();
        const candidates = this.broadphase ? this.broadphase.queryAABB(queryBox) : this.rigidBodies;

        const probeTransform = new THREE.Object3D();
        probeTransform.position.copy(center);
        const probeBody = {
            collider: { type: 'sphere', radius: r, offset: new THREE.Vector3(), enabled: true, getWorldAABB: () => queryBox },
            position: probeTransform.position,
            transform: probeTransform
        };

        const results = [];
        for (const body of candidates) {
            if (!this._matchesQueryFilter(body, opts)) continue;
            const contacts = this._computeContacts(probeBody, body);
            if (contacts && contacts.length > 0) {
                results.push(body);
            }
        }
        return results;
    }

    /**
     * Find all active RigidBodies overlapping a world-space axis-aligned box.
     */
    overlapBox(center, size, layerMaskOrOptions = CollisionLayers.ALL) {
        const opts = normalizeQueryOptions(layerMaskOrOptions);

        const half = size.clone().multiplyScalar(0.5);
        const queryBox = new THREE.Box3(
            center.clone().sub(half),
            center.clone().add(half)
        );

        this._ensureBroadphaseReady();
        const candidates = this.broadphase ? this.broadphase.queryAABB(queryBox) : this.rigidBodies;

        const probeTransform = new THREE.Object3D();
        probeTransform.position.copy(center);
        const probeBody = {
            collider: {
                type: 'box',
                size: size.clone(),
                halfSize: half,
                offset: new THREE.Vector3(),
                enabled: true,
                getWorldAxes: () => [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
                getProjectedHalfExtent: (axes, dir) =>
                    half.x * Math.abs(axes[0].dot(dir)) +
                    half.y * Math.abs(axes[1].dot(dir)) +
                    half.z * Math.abs(axes[2].dot(dir)),
                getCorners: () => {
                    const arr = [];
                    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
                        arr.push(new THREE.Vector3(center.x + sx * half.x, center.y + sy * half.y, center.z + sz * half.z));
                    }
                    return arr;
                },
                getSupportPoint: (_p, _q, dir) => new THREE.Vector3(
                    center.x + (dir.x >= 0 ? half.x : -half.x),
                    center.y + (dir.y >= 0 ? half.y : -half.y),
                    center.z + (dir.z >= 0 ? half.z : -half.z)
                ),
                getWorldAABB: () => queryBox
            },
            position: probeTransform.position,
            transform: probeTransform
        };

        const results = [];
        for (const body of candidates) {
            if (!this._matchesQueryFilter(body, opts)) continue;
            const contacts = this._computeContacts(probeBody, body);
            if (contacts && contacts.length > 0) {
                results.push(body);
            }
        }
        return results;
    }

    /**
     * Query all active rigidBodies overlapping `body` if it were placed at `testPos`.
     */
    getCollisions(body, testPos = body.position) {
        const collisions = [];
        if (!body.collider || !body.collider.enabled) return collisions;

        const savedPos = body.position.clone();
        body.position.copy(testPos);

        const queryBox = this._getBodyWorldAABB(body);
        this._ensureBroadphaseReady();
        const candidates = this.broadphase ? this.broadphase.queryAABB(queryBox) : this.rigidBodies;

        for (const otherBody of candidates) {
            if (otherBody === body || !this._isBodyActive(otherBody) || !otherBody.collider || !otherBody.collider.enabled) {
                continue;
            }
            if (!body.collider.canCollideWith(otherBody.collider)) continue;
            const contacts = this._computeContacts(body, otherBody);
            if (contacts && contacts.some(c => c.depth > this.skinWidth)) {
                collisions.push(otherBody);
            }
        }

        body.position.copy(savedPos);
        return collisions;
    }
}

export default PhysicsEngine;
