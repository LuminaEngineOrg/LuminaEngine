import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
    VERSION,
    GameObject,
    Component,
    PhysicsEngine,
    RigidBody,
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
    assert.equal(VERSION, '1.5.0');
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
