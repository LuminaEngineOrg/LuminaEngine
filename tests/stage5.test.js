import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
    Engine,
    Scene,
    GameObject,
    BoxCollider,
    SphereCollider,
    CapsuleCollider,
    RigidBody,
    CameraComponent,
    DebugSystem,
    LiveLinkClient,
    LODComponent,
    InstanceBatcher,
    CullHintComponent
} from '../lumina/index.js';

// --- DebugOverlay & DebugGizmos tests ---

test('DebugSystem collects stats and builds collider/axes/timed gizmos cleanly', () => {
    const engine = new Engine(null, {
        headless: true,
        debug: { showColliders: true, showAxes: true, updateIntervalMs: 50 }
    });

    assert.ok(engine.debug instanceof DebugSystem);

    const box = new GameObject('Crate');
    box.transform.position.set(1, 2, 3);
    box.addComponent(BoxCollider, new THREE.Vector3(1, 1, 1));
    box.addComponent(RigidBody, { bodyType: 'static' });
    engine.addGameObject(box);

    const hero = new GameObject('Hero');
    hero.addComponent(CapsuleCollider, 0.4, 1.8);
    hero.addComponent(RigidBody, { bodyType: 'dynamic' });
    engine.addGameObject(hero);

    engine.debug.drawRay(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 10, 0x22c55e, 0.1);
    engine.debug.drawSphere(new THREE.Vector3(2, 1, 0), 0.5, 0x38bdf8, 0.05);

    // Step 0.06s -> stats updated, 2 colliders & 2 axes drawn, sphere gizmo expired while ray remains
    for (let i = 0; i < 4; i++) engine.step(0.016);

    const stats = engine.debug.getStats();
    assert.equal(stats.gameObjects, 2);
    assert.equal(stats.rigidBodies, 2);
    assert.ok(stats.fps > 0);
    assert.equal(engine.debug.gizmos._colliderGroup.children.length, 2);
    assert.equal(engine.debug.gizmos._axesGroup.children.length, 2);
    assert.equal(engine.debug.gizmos._transientGroup.children.length, 1);

    // Step past remaining 0.04s -> ray gizmo expires cleanly too
    for (let i = 0; i < 4; i++) engine.step(0.016);
    assert.equal(engine.debug.gizmos._transientGroup.children.length, 0);

    engine.dispose();
});

// --- LiveLinkClient tests ---

test('LiveLinkClient hot-reloads shaders, materials, transforms, assets, and environments via WebSocket messages', () => {
    let fakeWs = null;
    const sent = [];

    const engine = new Engine(null, {
        headless: true,
        liveLink: {
            url: 'ws://127.0.0.1:4820',
            autoReconnect: false,
            webSocketFactory: (url) => {
                fakeWs = {
                    url,
                    readyState: 1,
                    send: (data) => sent.push(JSON.parse(data)),
                    close() { this.readyState = 3; this.onclose?.(); }
                };
                return fakeWs;
            }
        }
    });

    assert.ok(engine.liveLink instanceof LiveLinkClient);
    assert.equal(engine.liveLink.connect(), true);
    fakeWs.onopen();
    assert.equal(engine.liveLink.isConnected, true);
    assert.equal(sent[0].type, 'client:hello');

    // 1. Live shader:update hotReloads CustomMaterial
    const customMat = engine.shaders.createFromPreset('Hologram_Scan');
    customMat.name = 'HeroHolo';
    const shaderRes = engine.liveLink.handleMessage({
        type: 'shader:update',
        payload: {
            materialId: 'HeroHolo',
            uniforms: { uIntensity: 2.2 }
        }
    });
    assert.equal(shaderRes.ok, true);
    assert.equal(customMat.getUniform('uIntensity'), 2.2);

    // 2. Live material:update + transform:update on bound GameObject
    const prop = new GameObject('CrateAsset');
    const stdMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    prop.transform.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stdMat));
    engine.addGameObject(prop);
    engine.liveLink.bindAsset('crate_01', prop);

    const matRes = engine.liveLink.handleMessage({
        type: 'material:update',
        payload: { assetId: 'crate_01', color: '#ff0055', roughness: 0.2, metalness: 0.9 }
    });
    assert.equal(matRes.ok, true);
    assert.equal(`#${stdMat.color.getHexString()}`, '#ff0055');
    assert.equal(stdMat.roughness, 0.2);
    assert.equal(stdMat.metalness, 0.9);

    const trRes = engine.liveLink.handleMessage({
        type: 'transform:update',
        payload: { assetId: 'crate_01', position: [4, 2, -3], scale: [2, 2, 2] }
    });
    assert.equal(trRes.ok, true);
    assert.equal(prop.transform.position.x, 4);
    assert.equal(prop.transform.scale.y, 2);

    // 3. Live asset:update hot-swaps a LuBench .luasset / prefab while preserving transform
    const assetRes = engine.liveLink.handleMessage({
        type: 'asset:update',
        payload: {
            assetId: 'crate_01',
            asset: {
                format: 'lumina-prefab',
                version: '1.0',
                name: 'CrateAssetV2',
                root: {
                    name: 'CrateAssetV2',
                    tag: 'default',
                    active: true,
                    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                    meshes: [{ geometry: { type: 'sphere', radius: 0.8 }, material: { type: 'standard', color: '#22c55e' } }],
                    components: [],
                    children: []
                }
            }
        }
    });
    assert.equal(assetRes.ok, true);
    const replaced = engine.findByName('CrateAsset');
    assert.ok(replaced && replaced !== prop);
    assert.equal(replaced.transform.position.x, 4);
    assert.equal(replaced.transform.scale.y, 2);

    // 4. Live environment:update
    const envRes = engine.liveLink.handleMessage({
        type: 'environment:update',
        payload: { preset: 'sunset_golden' }
    });
    assert.equal(envRes.ok, true);
    assert.equal(engine.liveLink.stats.updatesApplied, 5);

    engine.liveLink.disconnect();
    assert.equal(engine.liveLink.isConnected, false);
    engine.dispose();
});

// --- Render Optimization tests (LODComponent, InstanceBatcher, CullHintComponent) ---

test('LODComponent switches detail levels by camera distance with hysteresis and cullDistance', () => {
    const engine = new Engine(null, { headless: true });

    const camGo = new GameObject('Cam');
    camGo.transform.position.set(0, 0, 5);
    camGo.addComponent(CameraComponent, { isMain: true });
    engine.addGameObject(camGo);

    const tree = new GameObject('LODTree');
    tree.transform.position.set(0, 0, 0);
    const high = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial());
    const med = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial());
    const low = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), new THREE.MeshBasicMaterial());

    const changes = [];
    tree.on('lod:change', (e) => changes.push(`${e.from}->${e.to}`));

    const lod = tree.addComponent(LODComponent, {
        levels: [
            { distance: 0, object: high },
            { distance: 15, object: med },
            { distance: 35, object: low }
        ],
        cullDistance: 60
    });
    engine.addGameObject(tree);

    engine.step(0.016);
    assert.equal(lod.currentLevel, 0);
    assert.equal(high.visible, true);
    assert.equal(med.visible, false);

    // Move camera to 20m -> switches to medium (level 1)
    camGo.transform.position.set(0, 0, 20);
    engine.step(0.016);
    assert.equal(lod.currentLevel, 1);
    assert.equal(high.visible, false);
    assert.equal(med.visible, true);

    // Move camera to 45m -> switches to low (level 2)
    camGo.transform.position.set(0, 0, 45);
    engine.step(0.016);
    assert.equal(lod.currentLevel, 2);
    assert.equal(low.visible, true);

    // Move camera beyond cullDistance (70m) -> hides all levels (-1)
    camGo.transform.position.set(0, 0, 70);
    engine.step(0.016);
    assert.equal(lod.currentLevel, -1);
    assert.equal(high.visible, false);
    assert.equal(med.visible, false);
    assert.equal(low.visible, false);
    assert.deepEqual(changes, ['0->1', '1->2', '2->-1']);

    engine.dispose();
});

test('InstanceBatcher merges static repeated meshes into InstancedMesh and unbatches cleanly', () => {
    const scene = new Scene('ForestBatchTest');
    const sharedGeo = new THREE.BoxGeometry(1, 2, 1);
    const sharedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e });
    const originals = [];

    for (let i = 0; i < 20; i++) {
        const pillar = new GameObject(`Pillar_${i}`, 'prop');
        pillar.transform.position.set(i * 2, 1, 0);
        const mesh = new THREE.Mesh(sharedGeo, sharedMat);
        pillar.transform.add(mesh);
        originals.push(mesh);
        scene.addGameObject(pillar);
    }

    const batcher = new InstanceBatcher();
    const report = batcher.batchScene(scene, { minCount: 2 });

    assert.equal(report.batchesCreated, 1);
    assert.equal(report.meshesMerged, 20);
    assert.equal(report.drawCallsSaved, 19);
    assert.equal(report.batches[0].count, 20);
    assert.ok(originals.every(m => m.visible === false));

    batcher.unbatch();
    assert.equal(batcher.batchCount, 0);
    assert.ok(originals.every(m => m.visible === true));

    sharedGeo.dispose();
    sharedMat.dispose();
    scene.dispose();
});

test('CullHintComponent hides objects by maxDistance, frustum, and manual occlusion flag', () => {
    const engine = new Engine(null, { headless: true });

    const camGo = new GameObject('MainCam');
    camGo.transform.position.set(0, 0, 0);
    const cam = camGo.addComponent(CameraComponent, { fov: 60, isMain: true });
    cam.lookAt(new THREE.Vector3(0, 0, -10));
    engine.addGameObject(camGo);

    const detail = new GameObject('DetailProp');
    detail.transform.position.set(0, 0, -10);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    detail.transform.add(mesh);
    const hint = detail.addComponent(CullHintComponent, {
        maxDistance: 30,
        boundingRadius: 1.0,
        frustumCulled: true
    });
    engine.addGameObject(detail);

    // Visible directly in front at 10m
    engine.step(0.016);
    assert.equal(hint.isCulled, false);
    assert.equal(detail.transform.visible, true);

    // Behind camera -> frustum culled
    detail.transform.position.set(0, 0, 10);
    engine.step(0.016);
    assert.equal(hint.isCulled, true);
    assert.equal(detail.transform.visible, false);

    // Back in front but beyond maxDistance (50m > 30m) -> distance culled
    detail.transform.position.set(0, 0, -50);
    engine.step(0.016);
    assert.equal(hint.isCulled, true);

    // Within range (10m) and manually occluded -> culled until un-occluded
    detail.transform.position.set(0, 0, -10);
    hint.setOccluded(true);
    engine.step(0.016);
    assert.equal(hint.isCulled, true);

    hint.setOccluded(false);
    engine.step(0.016);
    assert.equal(hint.isCulled, false);
    assert.equal(detail.transform.visible, true);

    engine.dispose();
});
