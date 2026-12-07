// lumina/physics/PhysicsEngine.js
// author: Nazaryan A.K.
// github: @Sl1dee36

export class PhysicsEngine {
    constructor(options = {}) {
        this.rigidBodies = [];
        this.gravity = options.gravity ?? -20.0;
        this.skinWidth = options.skinWidth ?? 0.02;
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
        if (deltaTime > 0.1) deltaTime = 0.1;

        for (const body of this.rigidBodies) {
            if (!this._isBodyActive(body) || body.bodyType === 'static') continue;

            if (body.bodyType === 'dynamic' && body.useGravity) {
                body.velocity.y += this.gravity * deltaTime;
            }

            // Y axis
            const nextPosY = body.position.clone();
            nextPosY.y += body.velocity.y * deltaTime;

            const colsY = this.getCollisions(body, nextPosY);
            if (colsY.length > 0) {
                if (body.velocity.y < 0) body.isGrounded = true;

                if (body.restitution > 0) body.velocity.y *= -body.restitution;
                else body.velocity.y = 0;

                body.handleCollisions(colsY, 'Y');
            } else {
                body.position.y = nextPosY.y;
                if (body.velocity.y !== 0) body.isGrounded = false;
            }

            // X axis
            const nextPosX = body.position.clone();
            nextPosX.x += body.velocity.x * deltaTime;

            const colsX = this.getCollisions(body, nextPosX);
            if (colsX.length > 0) {
                if (body.restitution > 0) body.velocity.x *= -body.restitution;
                else body.velocity.x = 0;

                body.handleCollisions(colsX, 'X');
            } else {
                body.position.x = nextPosX.x;
            }

            // Z axis
            const nextPosZ = body.position.clone();
            nextPosZ.z += body.velocity.z * deltaTime;

            const colsZ = this.getCollisions(body, nextPosZ);
            if (colsZ.length > 0) {
                if (body.restitution > 0) body.velocity.z *= -body.restitution;
                else body.velocity.z = 0;

                body.handleCollisions(colsZ, 'Z');
            } else {
                body.position.z = nextPosZ.z;
            }

            // Surface friction along X and Z when grounded
            if (body.isGrounded && body.friction > 0) {
                const frictionFactor = Math.pow(1 - body.friction, deltaTime * 60);
                body.velocity.x *= frictionFactor;
                body.velocity.z *= frictionFactor;
                if (Math.abs(body.velocity.x) < 0.05) body.velocity.x = 0;
                if (Math.abs(body.velocity.z) < 0.05) body.velocity.z = 0;
            }
        }
    }

    getCollisions(body, nextPos) {
        const collisions = [];
        if (!body.collider || !body.collider.enabled) return collisions;

        for (const otherBody of this.rigidBodies) {
            if (otherBody === body || !this._isBodyActive(otherBody) || !otherBody.collider || !otherBody.collider.enabled) {
                continue;
            }

            if (this._checkPair(body.collider, nextPos, otherBody.collider, otherBody.position)) {
                collisions.push(otherBody);
            }
        }

        return collisions;
    }

    _checkPair(colA, posA, colB, posB) {
        // Heightfield terrain check
        if (colB.type === 'heightfield' && (colA.type === 'box' || colA.type === 'sphere')) {
            const terrainY = colB.getHeightAt(posA.x + colA.offset.x, posA.z + colA.offset.z);
            if (terrainY === -Infinity) return false;
            const bottomY = colA.type === 'sphere'
                ? posA.y + colA.offset.y - colA.radius
                : posA.y + colA.offset.y - colA.halfSize.y;
            return bottomY <= terrainY;
        }

        // Sphere vs Sphere
        if (colA.type === 'sphere' && colB.type === 'sphere') {
            const sphereA = colA.getSphere(posA);
            const sphereB = colB.getSphere(posB);
            sphereA.radius = Math.max(0, sphereA.radius - this.skinWidth);
            return sphereA.intersectsSphere(sphereB);
        }

        // Sphere vs Box
        if (colA.type === 'sphere' && colB.type === 'box') {
            const sphereA = colA.getSphere(posA);
            sphereA.radius = Math.max(0, sphereA.radius - this.skinWidth);
            return colB.getBox(posB).intersectsSphere(sphereA);
        }

        // Box vs Sphere
        if (colA.type === 'box' && colB.type === 'sphere') {
            const boxA = colA.getBox(posA);
            boxA.expandByScalar(-this.skinWidth);
            return boxA.intersectsSphere(colB.getSphere(posB));
        }

        // Box vs Box (default AABB)
        if (colA.type === 'box' && colB.type === 'box') {
            const boxA = colA.getBox(posA);
            boxA.expandByScalar(-this.skinWidth);
            return boxA.intersectsBox(colB.getBox(posB));
        }

        return false;
    }
}

export default PhysicsEngine;
