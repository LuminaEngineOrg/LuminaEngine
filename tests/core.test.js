import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
    VERSION,
    GameObject,
    Component,
    PhysicsEngine,
    RigidBody,
    Joint,
    BoxCollider,
    SphereCollider,
    HeightfieldCollider
} from '../lumina/index.js';

class CounterComponent extends Component {
    constructor(gameObject) {
        super(gameObject);
        this.started = false;
        this.updates = 0;
        this.destroyed = false;
    }

    start() { this.started = true; }
    update() { this.updates++; }
    onDestroy() { this.destroyed = true; }
}

test('VERSION is exported', () => {
    assert.equal(VERSION, '1.7.0');
});

test('GameObject lifecycle: addComponent, start, update, removeComponent, destroy', () => {
    const go = new GameObject('Hero', 'player');
    const comp = go.addComponent(CounterComponent);

    go.engine = { physicsEngine: new PhysicsEngine() };
    go.start();
    assert.equal(comp.started, true);

    go.update(0.016);
    assert.equal(comp.updates, 1);

    // Runtime addComponent after start automatically starts
    const runtimeComp = go.addComponent(CounterComponent);
    assert.equal(runtimeComp.started, true);
    assert.equal(go.getComponents(CounterComponent).length, 2);

    go.removeComponent(runtimeComp);
    assert.equal(runtimeComp.destroyed, true);
    assert.equal(go.getComponents(CounterComponent).length, 1);

    go.destroy();
    assert.equal(comp.destroyed, true);
    assert.equal(go.components.length, 0);
});

test('RigidBody automatically registers on start and unregisters on destroy', () => {
    const physicsEngine = new PhysicsEngine();
    const fakeEngine = { physicsEngine };

    const go = new GameObject('Cube');
    go.addComponent(BoxCollider, new THREE.Vector3(1, 1, 1));
    const rb = go.addComponent(RigidBody, { bodyType: 'dynamic' });

    go.engine = fakeEngine;
    go.start();
    assert.equal(physicsEngine.rigidBodies.length, 1);
    assert.equal(physicsEngine.rigidBodies[0], rb);

    go.destroy();
    assert.equal(physicsEngine.rigidBodies.length, 0);
});

test('PhysicsEngine resolves dynamic box landing on static floor', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    const floor = new GameObject('Floor');
    floor.transform.position.set(0, -0.5, 0);
    floor.addComponent(BoxCollider, new THREE.Vector3(10, 1, 10));
    floor.addComponent(RigidBody, { bodyType: 'static' });
    floor.engine = fakeEngine;
    floor.start();

    const box = new GameObject('Box');
    box.transform.position.set(0, 2, 0);
    box.addComponent(BoxCollider, new THREE.Vector3(1, 1, 1));
    const rb = box.addComponent(RigidBody, { bodyType: 'dynamic', restitution: 0 });
    box.engine = fakeEngine;
    box.start();

    for (let i = 0; i < 120; i++) {
        physicsEngine.update(1 / 60);
    }

    assert.equal(rb.isGrounded, true);
    assert.ok(box.transform.position.y >= 0.4 && box.transform.position.y <= 0.65);
});

test('PhysicsEngine detects sphere-to-box collisions', () => {
    const physicsEngine = new PhysicsEngine({ gravity: 0 });
    const fakeEngine = { physicsEngine };

    const wall = new GameObject('Wall');
    wall.transform.position.set(2, 0, 0);
    wall.addComponent(BoxCollider, new THREE.Vector3(1, 2, 2));
    wall.addComponent(RigidBody, { bodyType: 'static' });
    wall.engine = fakeEngine;
    wall.start();

    const ball = new GameObject('Ball');
    ball.transform.position.set(0, 0, 0);
    ball.addComponent(SphereCollider, 0.5);
    const rb = ball.addComponent(RigidBody, { bodyType: 'dynamic', useGravity: false });
    rb.velocity.set(5, 0, 0);
    ball.engine = fakeEngine;
    ball.start();

    for (let i = 0; i < 60; i++) {
        physicsEngine.update(1 / 60);
    }

    assert.ok(ball.transform.position.x < 1.15);
    assert.equal(rb.velocity.x, 0);
});

test('HeightfieldCollider integrates with PhysicsEngine', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    const planeGeo = new THREE.PlaneGeometry(10, 10, 4, 4);
    const terrain = new GameObject('Terrain');
    terrain.transform.position.set(0, 0, 0);
    terrain.addComponent(HeightfieldCollider, planeGeo, 4, 4);
    terrain.addComponent(RigidBody, { bodyType: 'static' });
    terrain.engine = fakeEngine;
    terrain.start();

    const player = new GameObject('Player');
    player.transform.position.set(0, 2, 0);
    player.addComponent(BoxCollider, new THREE.Vector3(1, 2, 1));
    const rb = player.addComponent(RigidBody, { bodyType: 'dynamic' });
    player.engine = fakeEngine;
    player.start();

    for (let i = 0; i < 120; i++) {
        physicsEngine.update(1 / 60);
    }

    assert.equal(rb.isGrounded, true);
    assert.ok(player.transform.position.y >= 0.9 && player.transform.position.y <= 1.2);
});

test('Joint keeps welded child locked to moving parent and rotates hinge around pivot', () => {
    const physicsEngine = new PhysicsEngine();
    const fakeEngine = { physicsEngine };

    const door = new GameObject('Door');
    door.transform.position.set(1, 0, 0);
    const doorHinge = door.addComponent(Joint, {
        type: 'hinge',
        anchor: new THREE.Vector3(0, 0, 0),
        axis: new THREE.Vector3(0, 1, 0),
        minLimit: 0,
        maxLimit: 90,
        value: 0
    });

    const handle = new GameObject('Handle');
    handle.transform.position.set(1.5, 0, 0);
    handle.addComponent(Joint, { type: 'weld', parent: door });

    door.engine = fakeEngine;
    handle.engine = fakeEngine;
    door.start();
    handle.start();

    doorHinge.setValue(90);
    door.update(0.016);
    handle.update(0.016);

    // After 90 deg rotation around Y at origin, (1,0,0) -> (0,0,-1) and welded handle (1.5,0,0) -> (0,0,-1.5)
    assert.ok(Math.abs(door.transform.position.x) < 1e-4);
    assert.ok(Math.abs(door.transform.position.z + 1) < 1e-4);
    assert.ok(Math.abs(handle.transform.position.x) < 1e-4);
    assert.ok(Math.abs(handle.transform.position.z + 1.5) < 1e-4);
});

test('PhysicsEngine separates overlapping spheres in mid-air so they never freeze', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    const floor = new GameObject('Floor');
    floor.transform.position.set(0, -0.5, 0);
    floor.addComponent(BoxCollider, new THREE.Vector3(20, 1, 20));
    floor.addComponent(RigidBody, { bodyType: 'static' });
    floor.engine = fakeEngine;
    floor.start();

    // Spawn two overlapping spheres in mid-air
    const s1 = new GameObject('S1');
    s1.transform.position.set(0, 6, 0);
    s1.addComponent(SphereCollider, 0.5);
    const rb1 = s1.addComponent(RigidBody, { bodyType: 'dynamic', restitution: 0.2 });
    s1.engine = fakeEngine;
    s1.start();

    const s2 = new GameObject('S2');
    s2.transform.position.set(0.2, 6.1, 0);
    s2.addComponent(SphereCollider, 0.5);
    const rb2 = s2.addComponent(RigidBody, { bodyType: 'dynamic', restitution: 0.2 });
    s2.engine = fakeEngine;
    s2.start();

    for (let i = 0; i < 180; i++) {
        physicsEngine.update(1 / 60);
    }

    // Both must have separated and fallen all the way to the floor (y ~ 0.5)
    assert.ok(s1.transform.position.y < 1.0, `s1 stayed stuck at y=${s1.transform.position.y}`);
    assert.ok(s2.transform.position.y < 1.0, `s2 stayed stuck at y=${s2.transform.position.y}`);
    assert.equal(rb1.isGrounded, true);
    assert.equal(rb2.isGrounded, true);
    assert.ok(s1.transform.position.distanceTo(s2.transform.position) >= 0.98);
});

test('HeightfieldCollider computes slope normal and tilts grounded boxes to match terrain', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    // Build a sloped plane: height rises linearly along +X (slope = 0.5)
    const planeGeo = new THREE.PlaneGeometry(10, 10, 8, 8);
    const pos = planeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        pos.setZ(i, pos.getX(i) * 0.5);
    }

    const terrain = new GameObject('Slope');
    const hf = terrain.addComponent(HeightfieldCollider, planeGeo, 8, 8);
    terrain.addComponent(RigidBody, { bodyType: 'static', friction: 0.95 });
    terrain.engine = fakeEngine;
    terrain.start();

    const normal = hf.getNormalAt(0, 0);
    // For h(x) = 0.5*x, normal is proportional to (-0.5, 1, 0)
    assert.ok(normal.x < -0.4 && normal.x > -0.5);
    assert.ok(normal.y > 0.85);

    const box = new GameObject('SlopeBox');
    box.transform.position.set(0, 2, 0);
    box.addComponent(BoxCollider, new THREE.Vector3(1, 1, 1));
    box.addComponent(RigidBody, { bodyType: 'dynamic', friction: 0.95, alignToSurface: true });
    box.engine = fakeEngine;
    box.start();

    for (let i = 0; i < 120; i++) {
        physicsEngine.update(1 / 60);
    }

    const boxUp = new THREE.Vector3(0, 1, 0).applyQuaternion(box.transform.quaternion);
    assert.ok(boxUp.x < -0.35, `Expected box to tilt with slope, got up=${boxUp.toArray()}`);
});

test('Spinning kinematic wheel flings falling object tangentially and free spinning wheel accelerates on floor', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    // 1. Mounted spinning wheel around +X (top rim moves toward +Z)
    const wheel = new GameObject('Wheel');
    wheel.transform.position.set(0, 1, 0);
    wheel.addComponent(SphereCollider, 1.0);
    wheel.addComponent(RigidBody, { bodyType: 'kinematic', friction: 0.9, restitution: 0.2 });
    wheel.addComponent(Joint, {
        type: 'wheel',
        anchor: new THREE.Vector3(0, 1, 0),
        axis: new THREE.Vector3(1, 0, 0),
        spinSpeed: 360
    });
    wheel.engine = fakeEngine;
    wheel.start();

    const box = new GameObject('DroppedBox');
    box.transform.position.set(0, 3.0, 0);
    box.addComponent(BoxCollider, new THREE.Vector3(0.6, 0.6, 0.6));
    const boxRb = box.addComponent(RigidBody, { bodyType: 'dynamic', friction: 0.9, restitution: 0.2 });
    box.engine = fakeEngine;
    box.start();

    for (let i = 0; i < 45; i++) {
        wheel.update(1 / 60);
        physicsEngine.update(1 / 60);
    }

    // Object dropped on top of wheel spinning +X must be flung in +Z!
    assert.ok(boxRb.velocity.z > 1.0, `Expected +Z fling velocity, got vz=${boxRb.velocity.z}`);

    // 2. Free-falling spinning wheel lands on static floor and drives itself in +Z
    const floor = new GameObject('Floor');
    floor.transform.position.set(10, -0.5, 0);
    floor.addComponent(BoxCollider, new THREE.Vector3(10, 1, 30));
    floor.addComponent(RigidBody, { bodyType: 'static', friction: 0.8 });
    floor.engine = fakeEngine;
    floor.start();

    const freeWheel = new GameObject('FreeWheel');
    freeWheel.transform.position.set(10, 2.0, 0);
    freeWheel.addComponent(SphereCollider, 1.0);
    const fwRb = freeWheel.addComponent(RigidBody, {
        bodyType: 'dynamic',
        mass: 2.0,
        friction: 0.85,
        rollingRadius: 1.0,
        wheelAxis: new THREE.Vector3(1, 0, 0)
    });
    fwRb.angularVelocity.set(8, 0, 0); // positive X spin -> drives +Z
    freeWheel.engine = fakeEngine;
    freeWheel.start();

    for (let i = 0; i < 60; i++) {
        physicsEngine.update(1 / 60);
    }

    assert.ok(freeWheel.transform.position.z > 1.0, `Expected free wheel to roll +Z, got z=${freeWheel.transform.position.z}`);
});

test('Overhanging box tips over a vertical ledge and falls off instead of hovering', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    const floor = new GameObject('Floor');
    floor.transform.position.set(0, -0.5, 0);
    floor.addComponent(BoxCollider, new THREE.Vector3(20, 1, 20));
    floor.addComponent(RigidBody, { bodyType: 'static', friction: 0.5 });
    floor.engine = fakeEngine;
    floor.start();

    // Tall pedestal top at y = 2.0, right edge at x = 1.0
    const ledge = new GameObject('Ledge');
    ledge.transform.position.set(0, 1.0, 0);
    ledge.addComponent(BoxCollider, new THREE.Vector3(2, 2, 2));
    ledge.addComponent(RigidBody, { bodyType: 'static', friction: 0.5 });
    ledge.engine = fakeEngine;
    ledge.start();

    // Box overhanging 70% past right edge x=1.0 (center at x=1.2, so 0.7m hangs in empty air!)
    const box = new GameObject('OverhangBox');
    box.transform.position.set(1.2, 2.5, 0);
    box.addComponent(BoxCollider, new THREE.Vector3(1, 1, 1));
    box.addComponent(RigidBody, { bodyType: 'dynamic', friction: 0.4, restitution: 0.1 });
    box.engine = fakeEngine;
    box.start();

    for (let i = 0; i < 180; i++) {
        physicsEngine.update(1 / 60);
    }

    // Must have tipped over the edge and fallen down to the floor (y ~ 0.5, x > 1.5)!
    assert.ok(box.transform.position.y < 1.2, `Expected box to fall off ledge, stayed at y=${box.transform.position.y}`);
    assert.ok(box.transform.position.x > 1.4, `Expected box to tumble past x=1.4, got x=${box.transform.position.x}`);
});

test('Tilted box dropped off-origin on a flat floor settles completely flat with zero jitter', () => {
    const physicsEngine = new PhysicsEngine({ gravity: -20 });
    const fakeEngine = { physicsEngine };

    const floor = new GameObject('Floor');
    floor.transform.position.set(0, -0.5, 0);
    floor.addComponent(BoxCollider, new THREE.Vector3(32, 1, 24));
    floor.addComponent(RigidBody, { bodyType: 'static' });
    floor.engine = fakeEngine;
    floor.start();

    const cube = new GameObject('OffOriginCube');
    cube.transform.position.set(6.5, 4, -4.2);
    cube.transform.rotation.set(0.2, 0.3, 0.35);
    cube.addComponent(BoxCollider, new THREE.Vector3(1.1, 1.1, 1.1));
    const rb = cube.addComponent(RigidBody, { bodyType: 'dynamic', restitution: 0.35, friction: 0.2 });
    cube.engine = fakeEngine;
    cube.start();

    for (let i = 0; i < 180; i++) {
        physicsEngine.update(1 / 60);
    }

    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cube.transform.quaternion);
    const tiltDeg = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, up.y))));

    assert.equal(rb.isGrounded, true);
    assert.ok(Math.abs(cube.transform.position.y - 0.55) < 0.01, `Expected y=0.55, got ${cube.transform.position.y}`);
    assert.ok(tiltDeg < 0.1, `Expected flat rest (<0.1 deg), got ${tiltDeg} deg`);
    assert.ok(rb.angularVelocity.length() < 0.01, `Expected zero angular velocity, got ${rb.angularVelocity.length()}`);
});
