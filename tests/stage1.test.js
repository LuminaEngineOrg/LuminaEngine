import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
    Engine,
    Scene,
    EventBus,
    TimeManager,
    GameObject,
    Component,
    AssetManager,
    LuAssetBundle,
    BoxCollider,
    SphereCollider,
    RigidBody,
    Joint
} from '../lumina/index.js';

// --- EventBus tests ---

test('EventBus: on, once, off, unsubscribe fn, wildcard *, and clear', () => {
    const bus = new EventBus();
    const log = [];

    const unsub = bus.on('damage', (amount) => log.push(`hit:${amount}`));
    bus.once('damage', (amount) => log.push(`once:${amount}`));
    bus.on('*', (event, amount) => log.push(`any:${event}:${amount}`));

    assert.equal(bus.hasListeners('damage'), true);
    assert.equal(bus.listenerCount('damage'), 2);

    bus.emit('damage', 25);
    bus.emit('damage', 10);

    assert.deepEqual(log, [
        'hit:25',
        'once:25',
        'any:damage:25',
        'hit:10',
        'any:damage:10'
    ]);

    unsub();
    assert.equal(bus.listenerCount('damage'), 0);

    bus.clear();
    assert.equal(bus.listenerCount(), 0);
    assert.equal(bus.emit('damage', 5), false);
});

test('GameObject and Engine EventBus shortcuts work and clean up on destroy/dispose', () => {
    const engine = new Engine(null, { headless: true });
    const received = [];

    engine.on('gameObject:added', (go) => received.push(`added:${go.name}`));
    engine.on('gameObject:removed', (go) => received.push(`removed:${go.name}`));

    const hero = new GameObject('Hero');
    hero.on('ping', (msg) => received.push(`hero:${msg}`));
    engine.addGameObject(hero);

    hero.emit('ping', 'hello');
    engine.removeGameObject(hero);
    hero.emit('ping', 'afterDestroy');

    assert.deepEqual(received, ['added:Hero', 'hero:hello', 'removed:Hero']);
    assert.equal(hero.events.listenerCount(), 0);

    engine.dispose();
    assert.equal(engine.events.listenerCount(), 0);
});

// --- TimeManager & Fixed Timestep tests ---

test('TimeManager: fixed timestep accumulator, timeScale slow-motion, pause/resume, spiral cap', () => {
    const events = new EventBus();
    const eventLog = [];
    events.on('time:paused', () => eventLog.push('paused'));
    events.on('time:resumed', () => eventLog.push('resumed'));
    events.on('time:scaleChanged', (val) => eventLog.push(`scale:${val}`));

    const tm = new TimeManager({
        fixedDeltaTime: 1 / 60,
        maxDeltaTime: 0.2,
        maxFixedSteps: 4,
        events
    });

    // 1/30s = 2 fixed steps of 1/60s
    const t1 = tm.advance(1 / 30);
    assert.equal(t1.fixedSteps, 2);
    assert.ok(Math.abs(tm.elapsedTime - 1 / 30) < 1e-6);

    // Slow motion 0.5x: 1/30s raw -> 1/60s scaled -> 1 fixed step
    tm.setTimeScale(0.5);
    const t2 = tm.advance(1 / 30);
    assert.equal(t2.fixedSteps, 1);
    assert.ok(Math.abs(t2.deltaTime - 1 / 60) < 1e-6);
    assert.ok(Math.abs(t2.unscaledDeltaTime - 1 / 30) < 1e-6);

    // Pause: 0 fixed steps, 0 scaled delta, unscaled delta still advances
    tm.pause();
    const t3 = tm.advance(0.05);
    assert.equal(t3.fixedSteps, 0);
    assert.equal(t3.deltaTime, 0);
    assert.ok(Math.abs(t3.unscaledDeltaTime - 0.05) < 1e-6);

    // Resume restores 0.5 timeScale
    tm.resume();
    assert.equal(tm.effectiveTimeScale, 0.5);

    // Spiral-of-death cap (maxFixedSteps = 4)
    tm.setTimeScale(1.0);
    const t4 = tm.advance(0.2); // 0.2s = 12 steps at 60Hz, clamped to 4
    assert.equal(t4.fixedSteps, 4);

    assert.deepEqual(eventLog, ['scale:0.5', 'paused', 'resumed', 'scale:1']);
});

test('Engine.step runs fixedUpdate, physics, update, and lateUpdate in deterministic order', () => {
    const engine = new Engine(null, {
        headless: true,
        time: { fixedDeltaTime: 1 / 50 }
    });

    const calls = [];
    class LifecycleTracker extends Component {
        fixedUpdate(dt) { calls.push(`fixed:${dt.toFixed(2)}`); }
        update(dt) { calls.push(`update:${dt.toFixed(2)}`); }
        lateUpdate(dt) { calls.push(`late:${dt.toFixed(2)}`); }
    }

    const go = new GameObject('Tracker');
    go.addComponent(LifecycleTracker);
    engine.addGameObject(go);

    // 0.04s -> 2 fixed updates of 0.02s, then 1 update, then 1 lateUpdate
    engine.step(0.04);

    assert.deepEqual(calls, [
        'fixed:0.02',
        'fixed:0.02',
        'update:0.04',
        'late:0.04'
    ]);

    engine.dispose();
});

// --- Scene & SceneManager tests ---

test('Scene supports isolated lighting, fog, background, skybox, and parent-child GameObject hierarchy', () => {
    const scene = new Scene('Forest', {
        background: '#1a2b3c',
        fog: { type: 'linear', color: '#cccccc', near: 5, far: 80 }
    });

    assert.ok(scene.threeScene.background instanceof THREE.Color);
    assert.ok(scene.threeScene.fog instanceof THREE.Fog);
    assert.equal(scene.threeScene.fog.near, 5);
    assert.equal(scene.threeScene.fog.far, 80);

    scene.setFog({ type: 'exp2', color: '#222222', density: 0.02 });
    assert.ok(scene.threeScene.fog instanceof THREE.FogExp2);

    const tex = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
    scene.setSkybox(tex, { setEnvironment: true });
    assert.equal(scene.threeScene.background, tex);
    assert.equal(scene.threeScene.environment, tex);
    assert.equal(tex.mapping, THREE.EquirectangularReflectionMapping);

    const { ambient, directional } = scene.addDefaultLighting();
    assert.equal(scene.lights.length, 2);
    assert.ok(ambient.isAmbientLight);
    assert.ok(directional.isDirectionalLight);

    const parent = new GameObject('Ship');
    const turret = new GameObject('Turret');
    parent.addChild(turret);
    scene.addGameObject(parent);

    assert.equal(scene.gameObjects.length, 2);
    assert.equal(turret.parent, parent);
    assert.equal(turret.transform.parent, parent.transform);

    // Removing parent also removes child cleanly
    scene.removeGameObject(parent);
    assert.equal(scene.gameObjects.length, 0);

    scene.dispose();
    tex.dispose();
});

test('SceneManager supports single-scene switching, additive loading, unloading, and physics isolation', async () => {
    const engine = new Engine(null, {
        headless: true,
        physics: { gravity: -20 },
        time: { fixedDeltaTime: 1 / 60 }
    });

    const lifecycle = [];

    class LevelScene extends Scene {
        onLoad() { lifecycle.push(`load:${this.name}`); }
        onUnload() { lifecycle.push(`unload:${this.name}`); }
        onActivate() { lifecycle.push(`activate:${this.name}`); }
        onDeactivate() { lifecycle.push(`deactivate:${this.name}`); }
    }

    engine.sceneManager.register('Level1', () => {
        const s = new LevelScene('Level1');
        const box = new GameObject('PlayerBox', 'player');
        box.transform.position.set(0, 5, 0);
        box.addComponent(BoxCollider, new THREE.Vector3(1, 1, 1));
        box.addComponent(RigidBody, { bodyType: 'dynamic' });
        s.addGameObject(box);
        return s;
    });

    engine.sceneManager.register('HUDChunk', () => {
        const s = new LevelScene('HUDChunk', { clearDepthOnAdditive: true });
        const marker = new GameObject('Waypoint', 'ui');
        s.addGameObject(marker);
        return s;
    });

    // Single load replaces DefaultScene
    const level1 = await engine.loadScene('Level1');
    assert.equal(engine.activeScene, level1);
    assert.equal(engine.scenes.length, 1);
    assert.equal(engine.physicsEngine.rigidBodies.length, 1);

    // Step simulation -> dynamic box falls
    engine.step(1 / 30);
    const box = engine.findByName('PlayerBox');
    assert.ok(box.transform.position.y < 5);

    // Additive load keeps Level1 active and adds HUDChunk
    const hud = await engine.loadScene('HUDChunk', { mode: 'additive' });
    assert.equal(engine.scenes.length, 2);
    assert.equal(engine.activeScene, level1);
    assert.equal(engine.findByName('Waypoint')?.name, 'Waypoint');
    assert.equal(engine.findByTag('ui').length, 1);

    // Unload additive scene cleanly
    const unloaded = await engine.unloadScene(hud);
    assert.equal(unloaded, true);
    assert.equal(engine.scenes.length, 1);
    assert.equal(engine.findByName('Waypoint'), null);

    // Switch to a brand new single scene -> Level1 disposed & RigidBody unregistered
    const level2 = new LevelScene('Level2');
    await engine.loadScene(level2, { mode: 'single' });
    assert.equal(engine.activeScene, level2);
    assert.equal(engine.physicsEngine.rigidBodies.length, 0);

    assert.ok(lifecycle.includes('load:Level1'));
    assert.ok(lifecycle.includes('load:HUDChunk'));
    assert.ok(lifecycle.includes('unload:HUDChunk'));
    assert.ok(lifecycle.includes('unload:Level1'));
    assert.ok(lifecycle.includes('activate:Level2'));

    engine.dispose();
});

// --- AssetManager & LuAssetLoader tests ---

test('AssetManager caches assets, deduplicates concurrent requests, preloads, and disposes cleanly', async () => {
    let fetchCalls = 0;
    let texLoads = 0;

    const assets = new AssetManager({
        basePath: 'assets/',
        fetcher: async (url) => {
            fetchCalls++;
            return {
                ok: true,
                status: 200,
                json: async () => ({ url, answer: 42 }),
                text: async () => `// shader from ${url}`,
                arrayBuffer: async () => new ArrayBuffer(16)
            };
        },
        textureLoader: {
            loadAsync: async (url) => {
                texLoads++;
                const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
                tex.name = url;
                return tex;
            }
        }
    });

    // Deduplicate concurrent JSON loads
    const [j1, j2] = await Promise.all([
        assets.loadJSON('data/config.json'),
        assets.loadJSON('data/config.json')
    ]);
    assert.equal(j1, j2);
    assert.equal(fetchCalls, 1);
    assert.equal(j1.url, 'assets/data/config.json');

    // Manual geometry & material registration
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff0000 });
    assets.registerGeometry('unitBox', geo);
    assets.registerMaterial('redMat', mat);
    assert.equal(assets.getGeometry('unitBox'), geo);
    assert.equal(assets.getMaterial('redMat'), mat);

    // Preload batch with progress reporting
    const progressSteps = [];
    const preloaded = await assets.preload([
        { type: 'texture', url: 'tex/albedo.png', key: 'albedo', options: { colorSpace: THREE.SRGBColorSpace } },
        { type: 'text', url: 'shaders/fx.frag', key: 'fxFrag' },
        { type: 'audio', url: 'sfx/click.wav', key: 'click' }
    ], (loaded, total) => progressSteps.push(`${loaded}/${total}`));

    assert.equal(texLoads, 1);
    assert.equal(preloaded.get('albedo').colorSpace, THREE.SRGBColorSpace);
    assert.equal(preloaded.get('fxFrag'), '// shader from assets/shaders/fx.frag');
    assert.equal(preloaded.get('click').byteLength, 16);
    assert.equal(progressSteps.length, 3);
    assert.equal(assets.getStats().total, 6);

    assert.equal(assets.unload('texture', 'albedo'), true);
    assert.equal(assets.has('texture', 'albedo'), false);

    assets.dispose();
    assert.equal(assets.getStats().total, 0);
});

test('LuAssetLoader parses LuBench .luasset.json (meshes, PBR maps, GLSL shaders, physics, joints) and instantiates', async () => {
    const loadedUrls = [];
    const assets = new AssetManager({
        textureLoader: {
            loadAsync: async (url) => {
                loadedUrls.push(url);
                const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
                t.name = url;
                return t;
            }
        }
    });

    const luBenchManifest = {
        format: 'luasset',
        version: '2.0',
        name: 'DoorAssembly',
        textures: [
            {
                id: 'tex_wood',
                name: 'OakWood',
                maps: {
                    albedo: 'data:image/png;base64,AAA',
                    normal: 'data:image/png;base64,BBB',
                    roughness: 'data:image/png;base64,CCC',
                    metalness: 'data:image/png;base64,DDD',
                    ao: 'data:image/png;base64,EEE',
                    emissive: 'data:image/png;base64,FFF'
                }
            }
        ],
        shaders: [
            {
                id: 'sh_holo',
                name: 'Hologram_Scan',
                vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
                fragmentShader: 'uniform float uTime; uniform vec3 uColorA; void main() { gl_FragColor = vec4(uColorA, 1.0); }',
                uniforms: {
                    colorA: '#0a2540',
                    colorB: '#38e8ff',
                    speed: 1.5,
                    intensity: 2.0
                }
            }
        ],
        objects: [
            {
                id: 'frame_1',
                name: 'DoorFrame',
                visible: true,
                position: { x: 0, y: 1, z: 0 },
                rotation: { x: 0, y: 90, z: 0 },
                scale: { x: 1, y: 2, z: 0.2 },
                evaluatedMesh: {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    uvs: [0, 0, 1, 0, 0, 1]
                },
                material: {
                    color: '#ffffff',
                    roughness: 0.7,
                    metalness: 0.0,
                    emissive: '#000000',
                    emissiveIntensity: 0,
                    opacity: 1,
                    textureId: 'tex_wood',
                    shaderId: null
                },
                physics: {
                    colliderType: 'box',
                    isTrigger: false,
                    offset: { x: 0, y: 0, z: 0 },
                    bounds: { size: { x: 1, y: 1, z: 1 }, boundingSphereRadius: 0.86 },
                    rigidBody: { bodyType: 'static', mass: 1, useGravity: false }
                },
                tags: ['architecture', 'door'],
                customProps: { lockable: true }
            },
            {
                id: 'panel_1',
                name: 'HoloPanel',
                visible: true,
                position: { x: 0.5, y: 1, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                scale: { x: 1, y: 1, z: 1 },
                evaluatedMesh: {
                    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    uvs: [0, 0, 1, 0, 0, 1]
                },
                material: {
                    color: '#ffffff',
                    shaderId: 'sh_holo'
                },
                joint: {
                    type: 'hinge',
                    parentId: 'frame_1',
                    anchor: { x: 0, y: 0, z: 0 },
                    axis: { x: 0, y: 1, z: 0 },
                    minLimit: 0,
                    maxLimit: 110,
                    value: 0
                },
                tags: ['interactive']
            }
        ]
    };

    const bundle = await assets.loadLuAsset(luBenchManifest);
    assert.ok(bundle instanceof LuAssetBundle);
    assert.equal(loadedUrls.length, 6); // albedo, normal, roughness, metalness, ao, emissive

    // Check PBR material on frame_1
    const frameMat = bundle.materials.get('frame_1');
    assert.ok(frameMat instanceof THREE.MeshStandardMaterial);
    assert.ok(frameMat.map);
    assert.equal(frameMat.map.colorSpace, THREE.SRGBColorSpace);
    assert.ok(frameMat.normalMap);
    assert.equal(frameMat.normalMap.colorSpace, THREE.NoColorSpace);
    assert.ok(frameMat.roughnessMap);
    assert.ok(frameMat.metalnessMap);
    assert.ok(frameMat.aoMap);
    assert.ok(frameMat.emissiveMap);
    assert.equal(frameMat.emissiveMap.colorSpace, THREE.SRGBColorSpace);

    // Check custom GLSL ShaderMaterial uniforms on sh_holo
    const holoMat = bundle.shaders.get('sh_holo').material;
    assert.ok(holoMat instanceof THREE.ShaderMaterial);
    assert.ok(holoMat.uniforms.uTime);
    assert.ok(holoMat.uniforms.uColorA.value instanceof THREE.Color);
    assert.equal(holoMat.uniforms.uSpeed.value, 1.5);
    assert.equal(holoMat.uniforms.uIntensity.value, 2.0);

    // Instantiate directly into a headless Engine
    const engine = new Engine(null, { headless: true });
    const { gameObjects, byId } = bundle.instantiate({ target: engine });

    assert.equal(gameObjects.length, 2);
    assert.equal(engine.gameObjects.length, 2);

    const frameGo = byId.get('frame_1');
    const panelGo = byId.get('panel_1');

    assert.equal(frameGo.tag, 'architecture');
    assert.equal(frameGo.userData.customProps.lockable, true);
    assert.ok(Math.abs(frameGo.transform.rotation.y - Math.PI / 2) < 1e-5);
    assert.ok(frameGo.getComponent(BoxCollider));
    assert.ok(frameGo.getComponent(RigidBody));

    const hinge = panelGo.getComponent(Joint);
    assert.ok(hinge);
    assert.equal(hinge.type, 'hinge');
    assert.equal(hinge.parent, frameGo);
    assert.equal(hinge.maxLimit, 110);

    engine.dispose();
    assets.dispose();
});

test('LuAssetLoader supports package manifest.json with external GLB mesh, PBR maps, and external GLSL shader', async () => {
    const fakeGltfScene = new THREE.Group();
    fakeGltfScene.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial()));

    const manifestJson = {
        format: 'luasset',
        name: 'SciFiCrate',
        mesh: 'crate.glb',
        textures: {
            albedo: 'textures/albedo.png',
            normal: 'textures/normal.png'
        },
        shader: {
            vertex: 'shaders/crate.vert',
            fragment: 'shaders/crate.frag',
            uniforms: {
                uGlow: { type: 'float', value: 2.5 },
                uTint: { type: 'color', value: '#ff6600' },
                uNoise: { type: 'texture', value: 'textures/noise.png' },
                uOffset: { type: 'vec2', value: [0.25, 0.75] }
            }
        },
        physics: {
            colliderType: 'sphere',
            bounds: { boundingSphereRadius: 1.0 },
            rigidBody: { bodyType: 'dynamic', mass: 4 }
        }
    };

    const fetched = [];
    const assets = new AssetManager({
        fetcher: async (url) => {
            fetched.push(url);
            if (url.endsWith('manifest.json')) {
                return { ok: true, status: 200, json: async () => manifestJson };
            }
            if (url.endsWith('.vert')) {
                return { ok: true, status: 200, text: async () => 'void main() { gl_Position = vec4(0.0); }' };
            }
            if (url.endsWith('.frag')) {
                return { ok: true, status: 200, text: async () => 'uniform float uGlow; void main() { gl_FragColor = vec4(uGlow); }' };
            }
            return { ok: false, status: 404 };
        },
        textureLoader: {
            loadAsync: async (url) => {
                fetched.push(url);
                const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
                t.name = url;
                return t;
            }
        },
        gltfLoader: {
            loadAsync: async (url) => {
                fetched.push(url);
                return { scene: fakeGltfScene, animations: [] };
            }
        }
    });

    const bundle = await assets.loadLuAsset('packs/crate/manifest.json');
    assert.ok(fetched.includes('packs/crate/manifest.json'));
    assert.ok(fetched.includes('packs/crate/crate.glb'));
    assert.ok(fetched.includes('packs/crate/textures/albedo.png'));
    assert.ok(fetched.includes('packs/crate/textures/normal.png'));
    assert.ok(fetched.includes('packs/crate/textures/noise.png'));
    assert.ok(fetched.includes('packs/crate/shaders/crate.vert'));
    assert.ok(fetched.includes('packs/crate/shaders/crate.frag'));

    const shaderMat = bundle.shaders.get('default').material;
    assert.equal(shaderMat.uniforms.uGlow.value, 2.5);
    assert.ok(shaderMat.uniforms.uTint.value instanceof THREE.Color);
    assert.ok(shaderMat.uniforms.uNoise.value.isTexture);
    assert.ok(shaderMat.uniforms.uOffset.value instanceof THREE.Vector2);
    assert.equal(shaderMat.uniforms.uOffset.value.x, 0.25);

    const { gameObjects } = bundle.instantiate();
    assert.equal(gameObjects.length, 1);
    assert.ok(gameObjects[0].getComponent(SphereCollider));
    assert.equal(gameObjects[0].getComponent(RigidBody).mass, 4);

    assets.dispose();
});

