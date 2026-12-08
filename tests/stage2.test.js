import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
    Engine,
    Scene,
    GameObject,
    CustomMaterial,
    validateGLSL,
    ShaderSystem,
    LUBENCH_SHADER_PRESETS,
    compileLuBenchShaderGraph,
    PostProcessingPipeline,
    resolveToneMapping,
    CameraComponent,
    OrbitCamera,
    FirstPersonCamera,
    FollowCamera,
    EnvironmentSystem,
    ENVIRONMENT_PRESETS,
    createProceduralSky
} from '../lumina/index.js';

// --- CustomMaterial & ShaderSystem tests ---

test('CustomMaterial: system uniforms, GLSL validation, and safe hotReload rollback on invalid code', () => {
    const mat = new CustomMaterial({
        name: 'TestMat',
        uniforms: { colorA: '#ff0055', intensity: 1.5 }
    });

    assert.equal(mat.lastValidation.valid, true);
    assert.ok(mat.uniforms.uTime);
    assert.ok(mat.uniforms.uDeltaTime);
    assert.ok(mat.uniforms.uResolution.value instanceof THREE.Vector2);
    assert.ok(mat.uniforms.uCameraPos.value instanceof THREE.Vector3);
    assert.ok(mat.uniforms.uColorA.value instanceof THREE.Color);
    assert.equal(mat.getUniform('uIntensity'), 1.5);

    // Invalid GLSL must be rejected and preserve previous shader
    const prevFrag = mat.fragmentShader;
    const badResult = mat.hotReload({
        fragmentShader: 'void main() { gl_FragColor = vec4(1.0);' // missing closing brace
    });
    assert.equal(badResult.ok, false);
    assert.ok(badResult.errors.length > 0);
    assert.equal(mat.fragmentShader, prevFrag);
    assert.equal(mat.shaderVersion, 1);

    // Valid GLSL succeeds and increments shaderVersion
    const goodResult = mat.hotReload({
        fragmentShader: 'uniform float uTime; void main() { gl_FragColor = vec4(sin(uTime), 0.5, 1.0, 1.0); }',
        uniforms: { uIntensity: 2.2 }
    });
    assert.equal(goodResult.ok, true);
    assert.equal(mat.shaderVersion, 2);
    assert.equal(mat.getUniform('uIntensity'), 2.2);

    mat.dispose();
});

test('ShaderSystem: LuBench presets, automatic system uniforms on Engine.step, and hotReload events', () => {
    const engine = new Engine(null, { headless: true });
    const events = [];
    engine.on('shader:reloaded', (m) => events.push(`reloaded:${m.name}`));
    engine.on('shader:error', (m) => events.push(`error:${m.name}`));

    assert.ok(engine.shaders instanceof ShaderSystem);
    assert.ok(Object.keys(LUBENCH_SHADER_PRESETS).includes('Hologram_Scan'));
    assert.ok(engine.shaders.listPresets().includes('Plasma_Wave'));

    const holo = engine.shaders.createFromPreset('Hologram_Scan', { registerName: 'myHolo' });
    assert.equal(engine.shaders.get('myHolo'), holo);

    // Add a camera so uCameraPos updates from active camera
    const camGo = new GameObject('MainCam');
    camGo.transform.position.set(3, 5, 7);
    camGo.addComponent(CameraComponent, { isMain: true });
    engine.addGameObject(camGo);

    engine.step(0.05);
    assert.ok(Math.abs(holo.uniforms.uTime.value - 0.05) < 1e-6);
    assert.ok(Math.abs(holo.uniforms.uDeltaTime.value - 0.05) < 1e-6);
    assert.equal(holo.uniforms.uCameraPos.value.x, 3);
    assert.equal(holo.uniforms.uCameraPos.value.y, 5);
    assert.equal(holo.uniforms.uCameraPos.value.z, 7);

    // Hot-reload via ShaderSystem emits events
    const bad = engine.shaders.hotReload('myHolo', { fragmentShader: '' });
    assert.equal(bad.ok, false);
    const ok = engine.shaders.hotReload('myHolo', {
        fragmentShader: 'uniform vec3 uColorA; void main() { gl_FragColor = vec4(uColorA, 1.0); }'
    });
    assert.equal(ok.ok, true);
    assert.deepEqual(events, ['error:Hologram_Scan', 'reloaded:Hologram_Scan']);

    engine.dispose();
});

test('compileLuBenchShaderGraph compiles exported LuBench node graph (Dissolve_Burn) into valid GLSL', () => {
    const dissolveGraph = {
        nodes: [
            { id: 'n_noise', type: 'noise', params: { mode: 'fbm', scale: 5.5, contrast: 1.25 } },
            { id: 'n_time', type: 'time', params: { scale: 0.7, useSpeed: true } },
            { id: 'n_sub', type: 'math', params: { op: 'sub' } },
            { id: 'n_edge', type: 'smoothstep', params: { edge0: 0.0, edge1: 0.14 } },
            { id: 'n_ramp', type: 'gradient', params: { colorA: '#ffdd00', colorB: '#ff4800', colorC: '#242429', midPoint: 0.4 } },
            { id: 'n_alpha', type: 'smoothstep', params: { edge0: 0.0, edge1: 0.03 } },
            { id: 'n_out', type: 'unlit_output', params: { color: '#ff6b00', alpha: 1.0, alphaClip: 0.05 } }
        ],
        edges: [
            { fromNode: 'n_noise', fromPort: 'out', toNode: 'n_sub', toPort: 'a' },
            { fromNode: 'n_time', fromPort: 'sin', toNode: 'n_sub', toPort: 'b' },
            { fromNode: 'n_sub', fromPort: 'out', toNode: 'n_edge', toPort: 'x' },
            { fromNode: 'n_edge', fromPort: 'out', toNode: 'n_ramp', toPort: 't' },
            { fromNode: 'n_sub', fromPort: 'out', toNode: 'n_alpha', toPort: 'x' },
            { fromNode: 'n_ramp', fromPort: 'color', toNode: 'n_out', toPort: 'color' },
            { fromNode: 'n_alpha', fromPort: 'out', toNode: 'n_out', toPort: 'alpha' }
        ]
    };

    const compiled = compileLuBenchShaderGraph(dissolveGraph);
    assert.equal(compiled.outputMode, 'unlit');
    assert.equal(compiled.transparent, true);
    assert.ok(compiled.fragmentShader.includes('luFbm'));
    assert.ok(compiled.fragmentShader.includes('discard;'));

    const check = validateGLSL(compiled.vertexShader, compiled.fragmentShader);
    assert.equal(check.valid, true);

    const sys = new ShaderSystem();
    const mat = sys.createFromLuBenchShader({
        id: 'sg_dissolve',
        name: 'Dissolve_Burn',
        graph: dissolveGraph,
        uniforms: { colorA: '#1c1917', colorB: '#ff6b00', speed: 0.8, intensity: 1.8 }
    });
    assert.ok(mat instanceof CustomMaterial);
    assert.equal(mat.lastValidation.valid, true);
    sys.dispose();
});

// --- PostProcessingPipeline tests ---

test('PostProcessingPipeline manages modular effect configuration and tone mapping modes', () => {
    const pp = new PostProcessingPipeline(null, {
        enabled: true,
        toneMapping: 'aces',
        exposure: 1.2,
        bloom: { enabled: true, strength: 0.7, threshold: 0.8 },
        ssao: { enabled: true, kernelRadius: 14 },
        colorGrading: { enabled: true, contrast: 1.15, saturation: 1.1, temperature: 0.2 },
        vignette: { enabled: true, darkness: 1.3 },
        antialias: 'smaa'
    });

    const cfg = pp.getConfig();
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.toneMapping, 'aces');
    assert.equal(cfg.exposure, 1.2);
    assert.equal(cfg.bloom.enabled, true);
    assert.equal(cfg.bloom.strength, 0.7);
    assert.equal(cfg.ssao.enabled, true);
    assert.equal(cfg.colorGrading.contrast, 1.15);
    assert.equal(cfg.vignette.darkness, 1.3);
    assert.equal(cfg.antialias, 'smaa');

    assert.equal(resolveToneMapping('aces'), THREE.ACESFilmicToneMapping);
    assert.equal(resolveToneMapping('agx'), THREE.AgXToneMapping);
    assert.equal(resolveToneMapping('neutral'), THREE.NeutralToneMapping);
    assert.equal(resolveToneMapping('reinhard'), THREE.ReinhardToneMapping);
    assert.equal(resolveToneMapping('none'), THREE.NoToneMapping);

    pp.setBloom({ strength: 0.9 }).setAntiAliasing('fxaa').setToneMapping('agx', 1.4);
    assert.equal(pp.getConfig().bloom.strength, 0.9);
    assert.equal(pp.getConfig().antialias, 'fxaa');
    assert.equal(pp.getConfig().toneMapping, 'agx');
    assert.equal(pp.getConfig().exposure, 1.4);

    pp.dispose();
});

// --- CameraComponent & Controllers tests ---

test('Scene & Engine support multiple CameraComponents and switching active camera', () => {
    const engine = new Engine(null, { headless: true });
    const camLog = [];
    engine.on('camera:changed', (cam) => camLog.push(cam?.gameObject?.name ?? 'default'));

    const camAObj = new GameObject('CamA');
    const camA = camAObj.addComponent(CameraComponent, { fov: 60, isMain: true });
    engine.addGameObject(camAObj);

    const camBObj = new GameObject('CamB');
    const camB = camBObj.addComponent(CameraComponent, { type: 'orthographic', orthoSize: 8 });
    engine.addGameObject(camBObj);

    assert.equal(engine.activeScene.getCameras().length, 2);
    assert.equal(engine.activeCamera, camA);
    assert.equal(camB.threeCamera.isOrthographicCamera, true);

    engine.setActiveCamera('CamB');
    assert.equal(engine.activeCamera, camB);

    // Destroying active camera automatically falls back to remaining camera
    engine.removeGameObject(camBObj);
    assert.equal(engine.activeCamera, camA);
    assert.deepEqual(camLog, ['CamA', 'CamB', 'CamA']);

    // Ray generation works cleanly
    camAObj.transform.position.set(0, 0, 10);
    camA.lookAt(0, 0, 0);
    const ray = camA.screenToWorldRay(0, 0);
    assert.ok(ray.direction.z < -0.99);

    engine.dispose();
});

test('Scene with pre-added isMain CameraComponent loads cleanly via loadScene(mode: single)', async () => {
    const engine = new Engine(null, { headless: true });

    const scene = new Scene('CameraScene');
    const camGo = new GameObject('OrbitCam');
    const cam = camGo.addComponent(CameraComponent, { fov: 55, isMain: true });
    scene.addGameObject(camGo);

    await engine.loadScene(scene, { mode: 'single', disposePrevious: true });
    assert.equal(engine.activeScene, scene);
    assert.equal(engine.activeCamera, cam);
    assert.equal(engine.getActiveThreeCamera(), cam.threeCamera);

    engine.dispose();
});

test('OrbitCamera, FirstPersonCamera, and FollowCamera update transforms accurately', () => {
    const engine = new Engine(null, { headless: true });

    // 1. OrbitCamera
    const orbitGo = new GameObject('OrbitCam');
    orbitGo.addComponent(CameraComponent);
    const orbit = orbitGo.addComponent(OrbitCamera, {
        target: new THREE.Vector3(0, 0, 0),
        distance: 10,
        yaw: 0,
        pitch: 0,
        damping: 0,
        enableInput: false
    });
    engine.addGameObject(orbitGo);
    assert.ok(Math.abs(orbitGo.transform.position.z - 10) < 1e-4);

    orbit.orbit(Math.PI / 2, 0);
    engine.step(0.016);
    assert.ok(Math.abs(orbitGo.transform.position.x - 10) < 1e-4);
    assert.ok(Math.abs(orbitGo.transform.position.z) < 1e-4);

    // 2. FirstPersonCamera
    const fpsGo = new GameObject('FPSCam');
    fpsGo.addComponent(CameraComponent);
    const fps = fpsGo.addComponent(FirstPersonCamera, {
        moveSpeed: 10,
        sensitivity: 0.01,
        requirePointerLock: false
    });
    engine.addGameObject(fpsGo);

    engine.inputManager.emulateKey('KeyW', true);
    engine.step(0.1);
    // Facing -Z at yaw=0 -> pressing W moves along -Z
    assert.ok(fpsGo.transform.position.z < -0.5);
    engine.inputManager.emulateKey('KeyW', false);

    fps.look(100, 50);
    assert.ok(fps.yaw < 0 && fps.pitch < 0);

    // 3. FollowCamera
    const targetGo = new GameObject('Car');
    targetGo.transform.position.set(5, 0, 0);
    engine.addGameObject(targetGo);

    const followGo = new GameObject('ChaseCam');
    followGo.addComponent(CameraComponent);
    followGo.addComponent(FollowCamera, {
        target: targetGo,
        offset: new THREE.Vector3(0, 3, 6),
        positionDamping: 0,
        rotationDamping: 0
    });
    engine.addGameObject(followGo);

    targetGo.transform.position.set(15, 2, -4);
    engine.step(0.016);
    assert.ok(Math.abs(followGo.transform.position.x - 15) < 1e-4);
    assert.ok(Math.abs(followGo.transform.position.y - 5) < 1e-4);
    assert.ok(Math.abs(followGo.transform.position.z - 2) < 1e-4);

    engine.dispose();
});

// --- EnvironmentSystem & Procedural Sky tests ---

test('EnvironmentSystem applies LuBench presets, procedural sky, fog, lights, and tone mapping', () => {
    const engine = new Engine(null, { headless: true });
    const scene = new Scene('Gallery');
    const changed = [];
    engine.on('environment:changed', (id) => changed.push(id));

    assert.ok(engine.environment instanceof EnvironmentSystem);
    assert.ok(ENVIRONMENT_PRESETS.studio_softbox);
    assert.ok(ENVIRONMENT_PRESETS.neon_garage);
    assert.ok(engine.environment.listPresets().includes('sunset_golden'));

    const res1 = engine.environment.applyPreset(scene, 'sunset_golden');
    assert.equal(engine.environment.getActivePresetId(scene), 'sunset_golden');
    assert.ok(res1.lights.length >= 2);
    assert.ok(res1.sky !== null);
    assert.ok(scene.threeScene.fog instanceof THREE.Fog);
    assert.equal(engine.postProcessing.getConfig().toneMapping, 'aces');

    // Switching presets replaces previous lights & sky cleanly without leaking duplicates
    const res2 = engine.environment.applyPreset(scene, 'neon_garage');
    assert.equal(engine.environment.getActivePresetId(scene), 'neon_garage');
    assert.equal(scene.lights.length, res2.lights.length);
    assert.ok(scene.threeScene.fog instanceof THREE.FogExp2);

    // Standalone procedural sky helper
    const sky = createProceduralSky({ elevation: 30, azimuth: 45 });
    sky.setSunAngles(15, 90);
    assert.ok(sky.material.uniforms.uSunDirection.value.length() > 0.99);
    assert.deepEqual(changed, ['sunset_golden', 'neon_garage']);

    sky.geometry.dispose();
    sky.material.dispose();
    scene.dispose();
    engine.dispose();
});

