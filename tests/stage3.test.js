import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
    Engine,
    GameObject,
    Component,
    PhysicsEngine,
    RigidBody,
    CollisionLayers,
    BoxCollider,
    SphereCollider,
    CapsuleCollider,
    MeshCollider,
    SpatialHashGrid,
    Octree,
    TriangleBVH
} from '../lumina/index.js';

// --- Spatial Broadphase tests ---

test('SpatialHashGrid and Octree scale cleanly and return accurate overlapping candidate pairs', () => {
    const items = [];
    // Create 300 spaced bodies + 2 deliberately overlapping bodies
    for (let i = 0; i < 300; i++) {
        const x = (i % 20) * 10;
        const z = Math.floor(i / 20) * 10;
        items.push({
            body: { id: i },
            box: new THREE.Box3(new THREE.Vector3(x - 0.5, 0, z - 0.5), new THREE.Vector3(x + 0.5, 1, z + 0.5))
        });
    }
    // Overlapping pair at (0.3, 0.5, 0)
    items.push({
        body: { id: 999 },
        box: new THREE.Box3(new THREE.Vector3(-0.2, 0, -0.2), new THREE.Vector3(0.8, 1, 0.8))
    });

    const hash = new SpatialHashGrid({ cellSize: 4 });
    hash.rebuild(items);
    const hashPairs = hash.getCandidatePairs();
    assert.equal(hashPairs.length, 1);
    assert.equal(hashPairs[0][0].id, 0);
    assert.equal(hashPairs[0][1].id, 999);

    const octree = new Octree({ maxDepth: 5, maxItemsPerNode: 6 });
    octree.rebuild(items);
    const octPairs = octree.getCandidatePairs();
    assert.equal(octPairs.length, 1);
    assert.equal(octPairs[0][0].id, 0);
    assert.equal(octPairs[0][1].id, 999);
});

// --- Collision Layers & Trigger Lifecycle tests ---

test('CollisionLayers masks isolate non-matching bodies from colliding', () => {
    const physicsEngine = new PhysicsEngine({ gravity: 0 });
    const fakeEngine = { physicsEngine };

    const wall = new GameObject('EnemyOnlyWall');
    wall.transform.position.set(2, 0, 0);
    wall.addComponent(BoxCollider, new THREE.Vector3(1, 4, 4), new THREE.Vector3(), {
        layer: CollisionLayers.ENVIRONMENT,
        collisionMask: CollisionLayers.ENEMY
    });
    wall.addComponent(RigidBody, { bodyType: 'static' });
    wall.engine = fakeEngine;
    wall.start();

    // Player sphere should pass straight through EnemyOnlyWall
    const player = new GameObject('Player');
    player.transform.position.set(0, 0, 0);
    player.addComponent(SphereCollider, 0.5, new THREE.Vector3(), {
        layer: CollisionLayers.PLAYER,
        collisionMask: CollisionLayers.ALL
    });
    const rb = player.addComponent(RigidBody, { bodyType: 'dynamic', useGravity: false });
    rb.velocity.set(10, 0, 0);
    player.engine = fakeEngine;
    player.start();

    for (let i = 0; i < 30; i++) physicsEngine.update(1 / 60);

    // Moved past x = 2 wall uninterrupted (to x ~ 5)
    assert.ok(player.transform.position.x > 4.0);
});

test('Triggers fire onTriggerEnter, onTriggerStay, and onTriggerExit without blocking motion', () => {
    const engine = new Engine(null, { headless: true, physics: { gravity: 0 } });
    const log = [];

    class ZoneWatcher extends Component {
        onTriggerEnter(other) { log.push(`enter:${other.gameObject.name}`); }
        onTriggerStay(other) { log.push(`stay:${other.gameObject.name}`); }
        onTriggerExit(other) { log.push(`exit:${other.gameObject.name}`); }
    }

    const zone = new GameObject('GoalZone');
    zone.transform.position.set(2, 0, 0);
    zone.addComponent(BoxCollider, new THREE.Vector3(2, 2, 2), new THREE.Vector3(), { isTrigger: true });
    zone.addComponent(RigidBody, { bodyType: 'static' });
    zone.addComponent(ZoneWatcher);
    engine.addGameObject(zone);

    const runner = new GameObject('Runner');
    runner.transform.position.set(0, 0, 0);
    runner.addComponent(SphereCollider, 0.4);
    const rb = runner.addComponent(RigidBody, { bodyType: 'dynamic', useGravity: false });
    rb.velocity.set(6, 0, 0);
    engine.addGameObject(runner);

    // Step across trigger zone (0 -> 5m over 50 fixed steps)
    for (let i = 0; i < 50; i++) {
        engine.physicsEngine.update(1 / 60);
    }

    assert.ok(runner.transform.position.x > 4.5, 'Trigger should not block runner motion');
    assert.equal(log[0], 'enter:Runner');
    assert.ok(log.includes('stay:Runner'));
    assert.equal(log[log.length - 1], 'exit:Runner');

    engine.dispose();
});

// --- CapsuleCollider & Stair Climbing tests ---

test('CapsuleCollider collides with floors, spheres, and smoothly climbs low stairs', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    const floor = new GameObject('Floor');
    floor.transform.position.set(0, -0.5, 0);
    floor.addComponent(BoxCollider, new THREE.Vector3(20, 1, 20));
    floor.addComponent(RigidBody, { bodyType: 'static' });
    floor.engine = fakeEngine;
    floor.start();

    // Low stair step of height 0.28m (below capsule stepHeight 0.35m)
    const step = new GameObject('Stair1');
    step.transform.position.set(2, 0.14, 0);
    step.addComponent(BoxCollider, new THREE.Vector3(2, 0.28, 4));
    step.addComponent(RigidBody, { bodyType: 'static' });
    step.engine = fakeEngine;
    step.start();

    const charGo = new GameObject('Character');
    charGo.transform.position.set(0, 1.2, 0);
    charGo.addComponent(CapsuleCollider, 0.4, 1.8, new THREE.Vector3(), { stepHeight: 0.35 });
    const rb = charGo.addComponent(RigidBody, { bodyType: 'dynamic', friction: 0.1 });
    charGo.engine = fakeEngine;
    charGo.start();

    // Land on floor first
    for (let i = 0; i < 30; i++) physicsEngine.update(1 / 60);
    assert.equal(rb.isGrounded, true);
    assert.ok(Math.abs(charGo.transform.position.y - 0.9) < 0.05);

    // Walk right onto the stair step
    for (let i = 0; i < 50; i++) {
        rb.velocity.x = 4.0;
        physicsEngine.update(1 / 60);
    }

    assert.ok(charGo.transform.position.x > 1.5, `Character should climb step, got x=${charGo.transform.position.x}`);
    assert.ok(charGo.transform.position.y > 1.1, `Character should be elevated on step, got y=${charGo.transform.position.y}`);
});

// --- MeshCollider (BVH) tests ---

test('MeshCollider builds TriangleBVH and resolves sphere/capsule collisions & raycasts against arbitrary geometry', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    // Static slanted ramp built as arbitrary BufferGeometry (rotated BoxGeometry baked into vertices)
    const rampGeo = new THREE.BoxGeometry(10, 0.5, 10);
    rampGeo.rotateZ(THREE.MathUtils.degToRad(20));

    const meshGo = new GameObject('RampMesh');
    meshGo.transform.position.set(0, 0, 0);
    const mc = meshGo.addComponent(MeshCollider, rampGeo);
    meshGo.addComponent(RigidBody, { bodyType: 'static', friction: 0.2 });
    meshGo.engine = fakeEngine;
    meshGo.start();

    assert.ok(mc.bvh instanceof TriangleBVH);
    assert.equal(mc.bvh.triangleCount, 12);

    // Drop a dynamic sphere onto the BVH ramp -> should land on ramp and roll down toward -X!
    const ball = new GameObject('Ball');
    ball.transform.position.set(0, 3, 0);
    ball.addComponent(SphereCollider, 0.5);
    const rb = ball.addComponent(RigidBody, { bodyType: 'dynamic', restitution: 0.1, friction: 0.2 });
    ball.engine = fakeEngine;
    ball.start();

    for (let i = 0; i < 90; i++) {
        physicsEngine.update(1 / 60);
    }

    assert.ok(ball.transform.position.y > -2.0, 'Ball should not fall through BVH MeshCollider');
    assert.ok(ball.transform.position.x < -0.5, `Ball should roll downhill on BVH ramp, got x=${ball.transform.position.x}`);

    // BVH Raycast from above straight down hits the slanted ramp cleanly
    const hit = physicsEngine.raycast(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0), 20);
    assert.ok(hit !== null);
    assert.equal(hit.gameObject, meshGo);
    assert.ok(hit.normal.y > 0.85);
    assert.ok(hit.triangleIndex !== undefined);

    rampGeo.dispose();
});

// --- Raycasting & Shape Casting tests ---

test('PhysicsEngine raycast, raycastAll, sphereCast, overlapSphere, and overlapBox respect layerMask', () => {
    const physicsEngine = new PhysicsEngine({ gravity: 0 });
    const fakeEngine = { physicsEngine };

    const nearBox = new GameObject('NearBox');
    nearBox.transform.position.set(0, 0, -4);
    nearBox.addComponent(BoxCollider, new THREE.Vector3(2, 2, 2), new THREE.Vector3(), { layer: CollisionLayers.ENEMY });
    nearBox.addComponent(RigidBody, { bodyType: 'static' });
    nearBox.engine = fakeEngine;
    nearBox.start();

    const farSphere = new GameObject('FarSphere');
    farSphere.transform.position.set(0, 0, -10);
    farSphere.addComponent(SphereCollider, 1.0, new THREE.Vector3(), { layer: CollisionLayers.ENVIRONMENT });
    farSphere.addComponent(RigidBody, { bodyType: 'static' });
    farSphere.engine = fakeEngine;
    farSphere.start();

    const cap = new GameObject('CapsuleTarget');
    cap.transform.position.set(5, 0, -6);
    cap.addComponent(CapsuleCollider, 0.5, 2.0, new THREE.Vector3(), { layer: CollisionLayers.PLAYER });
    cap.addComponent(RigidBody, { bodyType: 'static' });
    cap.engine = fakeEngine;
    cap.start();

    const origin = new THREE.Vector3(0, 0, 0);
    const dir = new THREE.Vector3(0, 0, -1);

    // Closest hit across all layers is NearBox at z = -3 (distance = 3)
    const hitAll = physicsEngine.raycast(origin, dir, 50);
    assert.equal(hitAll.gameObject, nearBox);
    assert.ok(Math.abs(hitAll.distance - 3.0) < 1e-4);

    // Filtering by ENVIRONMENT layer skips NearBox and hits FarSphere at z = -9 (distance = 9)
    const hitEnv = physicsEngine.raycast(origin, dir, 50, CollisionLayers.ENVIRONMENT);
    assert.equal(hitEnv.gameObject, farSphere);
    assert.ok(Math.abs(hitEnv.distance - 9.0) < 1e-4);

    // raycastAll returns both sorted by distance
    const allHits = physicsEngine.raycastAll(origin, dir, 50);
    assert.equal(allHits.length, 2);
    assert.equal(allHits[0].gameObject, nearBox);
    assert.equal(allHits[1].gameObject, farSphere);

    // Raycast against CapsuleCollider
    const hitCap = physicsEngine.raycast(new THREE.Vector3(5, 0.2, 0), dir, 20);
    assert.equal(hitCap?.gameObject, cap);
    assert.ok(Math.abs(hitCap.distance - 5.5) < 1e-3);

    // SphereCast sweeping a 0.5m sphere slightly off-center still clips FarSphere
    const sHit = physicsEngine.sphereCast(new THREE.Vector3(1.2, 0, 0), dir, 0.5, 50, CollisionLayers.ENVIRONMENT);
    assert.equal(sHit?.gameObject, farSphere);

    // OverlapSphere & OverlapBox
    const inSphere = physicsEngine.overlapSphere(new THREE.Vector3(0, 0, -4), 1.5);
    assert.equal(inSphere.length, 1);
    assert.equal(inSphere[0].gameObject, nearBox);

    const inBox = physicsEngine.overlapBox(new THREE.Vector3(5, 0, -6), new THREE.Vector3(2, 2, 2));
    assert.equal(inBox.length, 1);
    assert.equal(inBox[0].gameObject, cap);
});

