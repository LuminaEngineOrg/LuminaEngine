// lumina/physics/PhysicsEngine.js
// Oriented rigid-body contact-manifold impulse solver:
// - 15-axis OBB vs OBB SAT with support-patch CoM overhang/ledge tipping
// - Exact Sphere vs OBB and Sphere vs Sphere
// - Multi-corner OBB vs Heightfield terrain with real slope tilting & tumbling
// - Full rigid-body linear + angular impulses (normal + Coulomb friction + wheel rim velocity)
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_FACE_AXES = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1)
];

export class PhysicsEngine {
    constructor(options = {}) {
        this.rigidBodies = [];
        this.gravity = options.gravity ?? -20.0;
        this.skinWidth = options.skinWidth ?? 0.005;
        this.solverIterations = Math.max(Math.floor(options.solverIterations ?? 5), 1);
        this.restitutionThreshold = options.restitutionThreshold ?? 0.8;
        this.maxAngularSpeed = options.maxAngularSpeed ?? 22.0;
    }

    addRigidBody(body) {
        if (!this.rigidBodies.includes(body)) {
            this.rigidBodies.push(body);
        }
    }

    removeRigidBody(body) {
        const index = this.rigidBodies.indexOf(body);
        if (index > -1) {
            this.rigidBodies.splice(index, 1);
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

            // Integrate angular velocity into transform quaternion before contact detection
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

        // 2. Iterative contact manifold resolution (depenetration + linear/angular impulses)
        /** @type {Map<string, { bodyA: any, bodyB: any, axis: 'X'|'Y'|'Z' }>} */
        const collidedPairs = new Map();

        const count = activeBodies.length;
        for (let iter = 0; iter < this.solverIterations; iter++) {
            for (let i = 0; i < count; i++) {
                const bodyA = activeBodies[i];
                if (!bodyA.collider || !bodyA.collider.enabled) continue;

                for (let j = i + 1; j < count; j++) {
                    const bodyB = activeBodies[j];
                    if (!bodyB.collider || !bodyB.collider.enabled) continue;

                    const isDynA = bodyA.bodyType === 'dynamic';
                    const isDynB = bodyB.bodyType === 'dynamic';
                    if (!isDynA && !isDynB) continue;

                    const contacts = this._computeContacts(bodyA, bodyB);
                    if (!contacts || contacts.length === 0) continue;

                    const pairKey = `${i}:${j}`;
                    if (!collidedPairs.has(pairKey)) {
                        collidedPairs.set(pairKey, {
                            bodyA,
                            bodyB,
                            axis: this._dominantAxis(contacts[0].normal)
                        });
                    }

                    if (bodyA.collider.isTrigger || bodyB.collider.isTrigger) {
                        continue;
                    }

                    const weight = 1 / contacts.length;
                    for (const contact of contacts) {
                        this._resolveContact(bodyA, bodyB, contact, deltaTime, weight, iter === 0);
                    }
                }
            }
        }

        // 3. Post-solve ground damping & resting stability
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

                    // Resting angular damping & face settling for stably supported boxes (never while overhanging a ledge!)
                    if (!body._isOverhanging && !body.lockRotation && body.collider?.type === 'box') {
                        const restAngDamp = Math.pow(0.76, deltaTime * 60);
                        body.angularVelocity.multiplyScalar(restAngDamp);

                        // Gently settle nearest local face normal flush with groundNormal when resting & slow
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

                // Settle tiny micro-velocities on flat static ground when not overhanging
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

        // 4. Dispatch collision callbacks once per collided pair
        for (const { bodyA, bodyB, axis } of collidedPairs.values()) {
            bodyA.handleCollisions([bodyB], axis);
            bodyB.handleCollisions([bodyA], axis);
        }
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

        // 1. Positional separation (depenetration)
        const correction = Math.max(depth, 0) * posWeight;
        if (correction > 0) {
            if (invMassA > 0) {
                bodyA.position.addScaledVector(normal, correction * (invMassA / totalInvMass));
            }
            if (invMassB > 0) {
                bodyB.position.addScaledVector(normal, -correction * (invMassB / totalInvMass));
            }
        }

        // 2. Grounded detection & supporting surface velocity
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

        // 3. Relative velocity at contact point (includes angular velocity w x r)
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

        // 4. Overhang / ledge tipping torque: if a box's CoM hangs past the supporting edge,
        // apply true gravity-induced fulcrum torque even when resting at zero vertical speed
        if (isFirstIter && contact.overhangA && invMassA > 0 && invIA > 0 && bodyA.useGravity) {
            bodyA._isOverhanging = true;
            const gSupport = bodyA.mass * Math.abs(this.gravity) * deltaTime * posWeight;
            bodyA.angularVelocity.addScaledVector(rACrossN, gSupport * invIA);
            // Slight horizontal roll-off acceleration as the CoM falls past the fulcrum edge
            bodyA.velocity.addScaledVector(contact.overhangA, Math.abs(this.gravity) * deltaTime * 0.45);
        }
        if (isFirstIter && contact.overhangB && invMassB > 0 && invIB > 0 && bodyB.useGravity) {
            bodyB._isOverhanging = true;
            const gSupport = bodyB.mass * Math.abs(this.gravity) * deltaTime * posWeight;
            bodyB.angularVelocity.addScaledVector(rBCrossN, -gSupport * invIB);
            bodyB.velocity.addScaledVector(contact.overhangB, Math.abs(this.gravity) * deltaTime * 0.45);
        }

        // 5. Tangential Coulomb friction impulse & rotational coupling
        const mu = Math.max(bodyA.friction, bodyB.friction);
        const hasSpin = bodyA.angularVelocity.lengthSq() > 1e-6 || bodyB.angularVelocity.lengthSq() > 1e-6;
        const effectiveMu = mu > 0 ? mu : (hasSpin ? 0.45 : 0);

        const normalImpulseForFriction = j > 0 ? j : (correction > 0 ? (0.35 * posWeight) / totalInvMass : 0);

        if (effectiveMu > 0 && normalImpulseForFriction > 0) {
            // Re-evaluate contact velocity after normal impulse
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

    /**
     * Compute one or more contact manifolds between bodyA and bodyB.
     * Returned normals ALWAYS point from bodyB toward bodyA (direction to separate A from B).
     * @returns {Array<{ normal: THREE.Vector3, depth: number, point: THREE.Vector3, overhangA?: THREE.Vector3, overhangB?: THREE.Vector3 }> | null}
     */
    _computeContacts(bodyA, bodyB) {
        const colA = bodyA.collider;
        const colB = bodyB.collider;

        // Heightfield collisions (multi-corner for OBBs!)
        if (colB.type === 'heightfield' && colA.type === 'box') {
            return this._contactsBoxHeightfield(bodyA, colB);
        }
        if (colA.type === 'heightfield' && colB.type === 'box') {
            const list = this._contactsBoxHeightfield(bodyB, colA);
            if (!list) return null;
            for (const c of list) c.normal.negate();
            return list;
        }
        if (colB.type === 'heightfield' && colA.type === 'sphere') {
            const c = this._contactSphereHeightfield(colA, bodyA.position, colB);
            return c ? [c] : null;
        }
        if (colA.type === 'heightfield' && colB.type === 'sphere') {
            const c = this._contactSphereHeightfield(colB, bodyB.position, colA);
            if (!c) return null;
            c.normal.negate();
            return [c];
        }

        // Sphere vs Sphere
        if (colA.type === 'sphere' && colB.type === 'sphere') {
            const c = this._contactSphereSphere(colA, bodyA.position, colB, bodyB.position);
            return c ? [c] : null;
        }

        // Sphere vs OBB
        if (colA.type === 'sphere' && colB.type === 'box') {
            const c = this._contactSphereOBB(colA, bodyA.position, colB, bodyB.position, bodyB.transform.quaternion);
            return c ? [c] : null;
        }

        // OBB vs Sphere
        if (colA.type === 'box' && colB.type === 'sphere') {
            const c = this._contactSphereOBB(colB, bodyB.position, colA, bodyA.position, bodyA.transform.quaternion);
            if (!c) return null;
            c.normal.negate();
            return [c];
        }

        // OBB vs OBB (15-axis SAT + support-patch overhang detection)
        if (colA.type === 'box' && colB.type === 'box') {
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

    _contactSphereOBB(sphereCol, spherePos, boxCol, boxPos, boxQuat) {
        const sphereCenter = spherePos.clone().add(sphereCol.offset);
        const boxCenter = boxPos.clone().add(boxCol.offset);
        const invBoxQuat = boxQuat.clone().conjugate();

        // Transform sphere center into box local coordinates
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

        // Sphere center strictly inside OBB: push out through nearest local face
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

            // Slight preference for face axes over edge-edge axes for stable flat stacking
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

        // Check if both boxes have a face closely aligned with bestAxis (face-on-face contact)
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

        // Case 1: Face-to-face contact -> compute symmetric support-patch overlap & check CoM overhang!
        if (bestDotA > 0.94 && bestDotB > 0.94) {
            // Identify upper (supported) vs lower (supporting) body symmetrically so bodyA/bodyB order never biases contact point!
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

                // Clamp upper body's CoM onto the support patch (inside -> balanced; outside -> fulcrum edge!)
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

            // Side-to-side face contact (e.g., wall collision): center of the 2D overlap rectangle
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

        // Case 2: Tilted corner / edge contact -> average deepest penetrating corners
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

        // Find corners of A that lie inside or on the boundary of B, preferring deepest along -normal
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

        // Fallback: check B's corners inside A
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

        // Edge-edge fallback: midpoint of support corners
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

    /**
     * Multi-corner OBB vs Heightfield: tests all 8 world-space corners of the oriented box
     * so boxes tilt naturally onto arbitrary slopes, ridges, and cliffs without corner clipping!
     */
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

        // Sort deepest first and keep up to 4 contacts
        contacts.sort((a, b) => b.depth - a.depth);
        return contacts.slice(0, 4);
    }

    /**
     * Query all active rigidBodies overlapping `body` if it were placed at `testPos`.
     */
    getCollisions(body, testPos = body.position) {
        const collisions = [];
        if (!body.collider || !body.collider.enabled) return collisions;

        const savedPos = body.position.clone();
        body.position.copy(testPos);

        for (const otherBody of this.rigidBodies) {
            if (otherBody === body || !this._isBodyActive(otherBody) || !otherBody.collider || !otherBody.collider.enabled) {
                continue;
            }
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
