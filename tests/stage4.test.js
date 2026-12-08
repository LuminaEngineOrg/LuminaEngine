import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
    Engine,
    Scene,
    GameObject,
    Component,
    BoxCollider,
    SphereCollider,
    RigidBody,
    CameraComponent,
    AnimationComponent,
    AudioEngine,
    AudioSourceComponent,
    ParticleSystem,
    ParticlePresets,
    evaluateScalarCurve,
    evaluateColorGradient,
    Prefab,
    PrefabSystem,
    SceneSerializer
} from '../lumina/index.js';

// --- AnimationComponent tests ---

test('AnimationComponent plays clips, blends states via crossfade, and fires keyframe events', () => {
    const engine = new Engine(null, { headless: true });
    const go = new GameObject('AnimatedHero');

    // Create two procedural AnimationClips (position.y bounce & scale pulse)
    const idleTrack = new THREE.VectorKeyframeTrack('.position', [0, 0.5, 1.0], [0, 0, 0, 0, 1, 0, 0, 0, 0]);
    const idleClip = new THREE.AnimationClip('Idle', 1.0, [idleTrack]);

    const runTrack = new THREE.VectorKeyframeTrack('.position', [0, 0.25, 0.5], [0, 0, 0, 2, 0.5, 0, 0, 0, 0]);
    const runClip = new THREE.AnimationClip('Run', 0.5, [runTrack]);

    const keyframeLog = [];
    class FootstepListener extends Component {
        onKeyframe(ev) {
            keyframeLog.push(`${ev.clip}:${ev.eventName}`);
        }
    }

    const anim = go.addComponent(AnimationComponent, { clips: [idleClip, runClip] });
    anim.defineState('idle', { clip: 'Idle', fadeDuration: 0.2 });
    anim.defineState('run', { clip: 'Run', fadeDuration: 0.15, speed: 1.0 });
    anim.addKeyframeEvent('Idle', 0.4, 'breath');
    anim.addKeyframeEvent('Run', 0.2, 'footstep_left', { foot: 'L' });
    anim.addKeyframeEvent('Run', 0.45, 'footstep_right', { foot: 'R' });
    go.addComponent(FootstepListener);

    const busEvents = [];
    go.on('animation:keyframe', (e) => busEvents.push(e.eventName));

    engine.addGameObject(go);
    anim.setState('idle', 0);
    assert.equal(anim.currentState, 'idle');
    assert.equal(anim.currentClip, 'Idle');

    // Advance 0.5s -> position.y reaches 1.0 and 'breath' keyframe triggers
    for (let i = 0; i < 30; i++) engine.step(1 / 60);
    assert.ok(go.transform.position.y > 0.85, `Expected animated Y near 1, got ${go.transform.position.y}`);
    assert.ok(keyframeLog.includes('Idle:breath'));
    assert.ok(busEvents.includes('breath'));

    // Crossfade to 'run' state and step 0.6s -> both footstep keyframes fire
    anim.setState('run');
    assert.equal(anim.currentState, 'run');
    assert.equal(anim.currentClip, 'Run');
    for (let i = 0; i < 36; i++) engine.step(1 / 60);
    assert.ok(keyframeLog.includes('Run:footstep_left'));
    assert.ok(keyframeLog.includes('Run:footstep_right'));

    // Pause halts animation advance
    anim.pause();
    const frozenX = go.transform.position.x;
    engine.step(0.1);
    assert.equal(go.transform.position.x, frozenX);

    engine.dispose();
});

// --- AudioEngine & AudioSourceComponent tests ---

test('AudioEngine manages mixer buses (master/music/sfx/ui), 2D sounds, and 3D AudioSourceComponent', () => {
    const engine = new Engine(null, { headless: true, audio: { masterVolume: 0.8 } });
    const audio = engine.audio;

    assert.ok(audio instanceof AudioEngine);
    assert.deepEqual(audio.getBusNames().sort(), ['master', 'music', 'sfx', 'ui']);

    audio.setBusVolume('music', 0.5);
    assert.ok(Math.abs(audio.getEffectiveBusVolume('music') - 0.4) < 1e-6);

    audio.muteBus('music');
    assert.equal(audio.getEffectiveBusVolume('music'), 0);
    audio.unmuteBus('music');
    assert.ok(Math.abs(audio.getEffectiveBusVolume('music') - 0.4) < 1e-6);

    // Custom mixer bus
    audio.createBus('voice', 0.9);
    assert.ok(Math.abs(audio.getEffectiveBusVolume('voice') - 0.72) < 1e-6);

    // Procedural sound registration & 2D playback handle
    audio.createProceduralSound('laser', { frequency: 880, endFrequency: 220, duration: 0.2, type: 'sawtooth' });
    assert.equal(audio.hasBuffer('laser'), true);

    const handle = audio.play2D('laser', { bus: 'sfx', volume: 0.5 });
    assert.equal(handle.isPlaying, true);
    assert.ok(Math.abs(handle.effectiveVolume - 0.4) < 1e-6);
    handle.stop();
    assert.equal(handle.isPlaying, false);

    // 3D Positional AudioSourceComponent
    const speaker = new GameObject('Radio');
    speaker.transform.position.set(5, 1, -3);
    const src = speaker.addComponent(AudioSourceComponent, {
        sound: 'laser',
        bus: 'sfx',
        spatial: true,
        volume: 0.75,
        loop: true,
        autoPlay: true
    });
    engine.addGameObject(speaker);

    assert.equal(src.isPlaying, true);
    assert.ok(Math.abs(src.effectiveVolume - 0.6) < 1e-6);

    audio.mute();
    assert.equal(src.effectiveVolume, 0);
    audio.unmute();

    audio.stopBus('sfx');
    assert.equal(src.isPlaying, false);

    engine.dispose();
});

// --- ParticleSystem tests ---

test('ParticleSystem spawns instanced particles, evaluates curves, supports presets and bursts', () => {
    const engine = new Engine(null, { headless: true });

    // Curve helpers
    const curve = [{ t: 0, value: 0.2 }, { t: 0.5, value: 1.0 }, { t: 1.0, value: 0.0 }];
    assert.ok(Math.abs(evaluateScalarCurve(curve, 0.25) - 0.6) < 1e-6);
    assert.ok(Math.abs(evaluateScalarCurve(curve, 0.75) - 0.5) < 1e-6);

    const stops = [
        { t: 0, color: 0xff0000, alpha: 1, _color: new THREE.Color(0xff0000) },
        { t: 1, color: 0x0000ff, alpha: 0, _color: new THREE.Color(0x0000ff) }
    ];
    const mid = evaluateColorGradient(stops, 0.5);
    assert.ok(Math.abs(mid.color.r - 0.5) < 1e-5 && Math.abs(mid.color.b - 0.5) < 1e-5);
    assert.ok(Math.abs(mid.alpha - 0.5) < 1e-5);

    // Preset fire emitter
    assert.ok(ParticlePresets.fire && ParticlePresets.smoke && ParticlePresets.sparks && ParticlePresets.trail);

    const emitterGo = new GameObject('Campfire');
    emitterGo.transform.position.set(1, 0, -2);
    const ps = emitterGo.addComponent(ParticleSystem, { preset: 'fire', maxParticles: 80, rate: 50 });
    engine.addGameObject(emitterGo);

    assert.ok(ps.instancedMesh instanceof THREE.InstancedMesh);
    for (let i = 0; i < 20; i++) engine.step(1 / 60);
    assert.ok(ps.activeCount > 5, `Expected live particles > 5, got ${ps.activeCount}`);
    assert.equal(ps.instancedMesh.count, ps.activeCount);

    // Burst mode
    ps.stop(true);
    assert.equal(ps.activeCount, 0);
    ps.burst(25);
    assert.equal(ps.activeCount, 25);

    // Particles eventually expire after lifetime
    for (let i = 0; i < 120; i++) engine.step(1 / 60);
    assert.equal(ps.activeCount, 0);

    engine.dispose();
});

// --- Prefab & SceneSerializer (.luprefab / .luscene) tests ---

test('PrefabSystem and SceneSerializer round-trip GameObject hierarchies, custom components, and full Scenes', () => {
    const engine = new Engine(null, { headless: true });

    // Custom user component registered for serialization
    class HealthComponent extends Component {
        constructor(gameObject, options = {}) {
            super(gameObject);
            this.maxHp = options.maxHp ?? 100;
            this.hp = options.hp ?? this.maxHp;
        }
    }

    engine.prefabs.registerComponent('Health', HealthComponent, {
        serialize: (c) => ({ maxHp: c.maxHp, hp: c.hp }),
        deserialize: (go, d) => go.addComponent(HealthComponent, d)
    });

    // Build a rich prototype GameObject with mesh, child, physics, particles, audio & custom Health
    const turret = new GameObject('LaserTurret', 'enemy');
    turret.transform.position.set(2, 1, -4);
    const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.8, 1.4),
        new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4, metalness: 0.3 })
    );
    baseMesh.castShadow = true;
    turret.transform.add(baseMesh);
    turret.addComponent(BoxCollider, new THREE.Vector3(1.4, 0.8, 1.4));
    turret.addComponent(RigidBody, { bodyType: 'static', friction: 0.6 });
    turret.addComponent(AudioSourceComponent, { sound: 'laser', bus: 'sfx', spatial: true, volume: 0.8 });
    turret.addComponent(ParticleSystem, { preset: 'sparks', autoStart: false, maxParticles: 40 });
    turret.addComponent(HealthComponent, { maxHp: 250, hp: 180 });

    const barrel = new GameObject('Barrel', 'part');
    barrel.transform.position.set(0, 0.6, 0.5);
    barrel.transform.add(new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.15, 1.2, 12),
        new THREE.MeshStandardMaterial({ color: '#94a3b8' })
    ));
    turret.addChild(barrel);

    // Save as .luprefab JSON string and parse back
    const prefab = engine.prefabs.createPrefab(turret, 'TurretPrefab');
    const jsonText = prefab.stringify();
    const parsedPrefab = Prefab.parse(jsonText);
    assert.equal(parsedPrefab.format, 'lumina-prefab');
    assert.equal(parsedPrefab.name, 'TurretPrefab');

    // Instantiate with position and component overrides into active scene
    const clone = engine.prefabs.instantiate('TurretPrefab', {
        name: 'Turret_Alpha',
        position: [10, 2, -5],
        components: { Health: { hp: 99 } }
    });

    assert.equal(clone.name, 'Turret_Alpha');
    assert.equal(clone.tag, 'enemy');
    assert.equal(clone.transform.position.x, 10);
    assert.equal(clone.transform.position.y, 2);
    assert.equal(clone.children.length, 1);
    assert.equal(clone.children[0].name, 'Barrel');
    assert.ok(clone.getComponent(BoxCollider));
    assert.ok(clone.getComponent(RigidBody));
    assert.ok(clone.getComponent(AudioSourceComponent));
    assert.ok(clone.getComponent(ParticleSystem));
    assert.equal(clone.getComponent(HealthComponent).maxHp, 250);
    assert.equal(clone.getComponent(HealthComponent).hp, 99);

    // Full Scene serialization (.luscene) round-trip
    const srcScene = new Scene('DungeonLevel');
    srcScene.setBackground('#0b1120');
    srcScene.setFog({ type: 'linear', color: '#0b1120', near: 8, far: 45 });
    const camGo = new GameObject('MainCamera');
    camGo.addComponent(CameraComponent, { fov: 65, isMain: true });
    srcScene.addGameObject(camGo);
    srcScene.addGameObject(turret);

    const sceneJson = engine.prefabs.stringifyScene(srcScene);
    const restoredScene = engine.prefabs.deserializeScene(sceneJson);

    assert.equal(restoredScene.name, 'DungeonLevel');
    assert.equal(`#${restoredScene.threeScene.background.getHexString()}`, '#0b1120');
    assert.equal(restoredScene.threeScene.fog.near, 8);
    assert.equal(restoredScene.threeScene.fog.far, 45);

    const restoredTurret = restoredScene.findByName('LaserTurret');
    assert.ok(restoredTurret);
    assert.equal(restoredTurret.children.length, 1);
    assert.equal(restoredTurret.getComponent(HealthComponent).hp, 180);
    assert.ok(restoredScene.findByName('MainCamera')?.getComponent(CameraComponent)?.fov === 65);

    // Verify SceneSerializer standalone call works too
    const plain = SceneSerializer.serializeScene(restoredScene);
    assert.equal(plain.format, 'lumina-scene');
    assert.equal(plain.gameObjects.length, 2);

    engine.dispose();
});
