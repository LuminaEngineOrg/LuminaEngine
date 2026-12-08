# Техническая документация LuminaEngine (v1.8.0)

Данный документ описывает архитектуру и публичное API веб-движка **LuminaEngine**.

---

## 1. Архитектурный обзор

LuminaEngine построен поверх Three.js и реализует компонентную архитектуру (Entity-Component) с менеджером сцен, шиной событий, фиксированным шагом симуляции, кэширующим загрузчиком ресурсов (включая пакеты **LuBench**), физической подсистемой и диспетчером ввода.

### Порядок выполнения игрового цикла (`Engine.gameLoop` / `Engine.step`)

```text
[ requestAnimationFrame ]
          │
          ▼
[ TimeManager.advance(rawDelta) ]
  ├── Ограничение maxDeltaTime (по умолчанию 0.1 с)
  ├── Применение timeScale / paused (scaled deltaTime)
  └── Накопление аккумулятора и расчёт числа шагов fixedSteps (cap: maxFixedSteps)
          │
          ▼ (повторяется fixedSteps раз с шагом fixedDeltaTime)
[ PhysicsEngine.update(fixedDeltaTime) ]
  ├── Гравитация для активных dynamic-тел активных сцен
  ├── Перемещение и коллизии по осям Y → X → Z (Box / Sphere / Heightfield)
  └── Поверхностное трение X/Z при isGrounded
[ SceneManager.fixedUpdate(fixedDeltaTime) ]
  └── Вызов Component.fixedUpdate(fixedDeltaTime) для всех активных сцен
          │
          ▼
[ SceneManager.update(deltaTime) ]
  └── Вызов Component.update(deltaTime) для всех активных сущностей
[ SceneManager.lateUpdate(deltaTime) ]
  └── Вызов Component.lateUpdate(deltaTime)
          │
          ▼
[ Renderer.renderScenes(activeScenes, activeScene) ]
          │
          ▼
[ InputManager.lateUpdate() ]
  ├── Обновление lastKeys / lastMouseButtons
  └── Сброс дельт мыши, скролла и тач-ввода
```

---

## 2. Подсистема ядра (`lumina/core`)

### 2.1 `Engine` (`lumina/core/Engine.js`)

**Конструктор:** `new Engine(canvasOrId, options = {})`
- `canvasOrId` — ID элемента `<canvas>` или прямая ссылка на `HTMLCanvasElement`.
- `options.renderer` — настройки для `Renderer`.
- `options.physics` — настройки для `PhysicsEngine`.
- `options.input` — настройки для `InputManager`.
- `options.maxDeltaTime` — максимальный шаг кадра в секундах (по умолчанию `0.1`).

**Методы:**
| Метод | Описание |
| :--- | :--- |
| `addGameObject(gameObject)` | Регистрирует объект (с защитой от дублирования), добавляет `transform` в сцену, вызывает `gameObject.start()`. |
| `removeGameObject(gameObject)` | Удаляет объект из списка и сцены, вызывает `gameObject.destroy()` (включая `onDestroy()` всех компонентов и отписку `RigidBody`). |
| `findByName(name)` | Возвращает первый `GameObject` с указанным именем или `null`. |
| `findByTag(tag)` | Возвращает массив `GameObject` с указанным тегом. |
| `setRenderMode(wireframeEnabled)` | Переключает режим `wireframe` для всех мешей сцены (поддерживает массивы материалов). |
| `start()` / `stop()` | Запуск и корректная остановка цикла (`cancelAnimationFrame`). |
| `dispose()` | Останавливает цикл, уничтожает все объекты, отписывает слушатели `InputManager` и освобождает `Renderer`. |

---

### 2.2 `GameObject` (`lumina/core/GameObject.js`)

**Конструктор:** `new GameObject(name = 'GameObject', tag = 'default')`

**Свойства:** `id`, `name`, `tag`, `active`, `transform` (`THREE.Object3D`), `components`, `engine`.

**Методы:**
- `addComponent(ComponentClass, ...args)` — добавляет компонент; если объект уже запущен в движке, сразу инициализирует `engine` и вызывает `start()`.
- `getComponent(ComponentClass)` — возвращает первый компонент данного класса.
- `getComponents(ComponentClass)` — возвращает все компоненты данного класса.
- `removeComponent(componentOrClass)` — удаляет компонент и вызывает его `onDestroy()`.
- `start()` / `update(deltaTime)` / `destroy()`.

---

### 2.3 `Component` (`lumina/core/Component.js`)

**Свойства:** `gameObject`, `transform`, `engine`, `enabled` (`true`).

**Методы жизненного цикла:**
- `start()` — однократно при регистрации объекта в движке.
- `update(deltaTime)` — каждый кадр (если `gameObject.active && component.enabled`).
- `onDestroy()` — при удалении компонента или уничтожении `GameObject`.

---

### 2.4 `Renderer` (`lumina/core/Renderer.js`)

**Конструктор:** `new Renderer(canvasOrId, options = {})`
- Опции: `width`, `height`, `antialias`, `alpha`, `powerPreference`, `maxPixelRatio` (2), `shadows` (`true`), `shadowMapType` (`THREE.PCFSoftShadowMap`), `fov` (75), `near` (0.1), `far` (1000), `autoResize` (`true`).
- Методы: `setSize(width, height)`, `onWindowResize()`, `render()`, `dispose()`.

---

### 2.5 `InputManager` (`lumina/core/InputManager.js`)

**Конструктор:** `new InputManager(targetElement, options = {})`
- Опции: `enablePointerLock` (`true`), `preventContextMenu` (`true`), `ignoreLockSelectors` (по умолчанию `['button', 'input', 'textarea', 'select', 'a', '[data-lumina-ui]']`), `onPauseToggle`.
- Клавиатура и мышь: `isKeyDown(code)`, `wasKeyJustPressed(code)`, `isMouseButtonDown(btn)`, `wasMouseButtonJustPressed(btn)`, `getMouseDelta()`, `getScrollDelta()`, `mousePos`.
- Pointer Lock и пауза: `lock()`, `setPaused(paused)`, `isPointerLocked()`.
- Виртуальный ввод: `setJoystickInput(x, y)`, `addTouchDelta(dx, dy)`, `emulateKey(code, pressed)`, `emulateMouseClick(btn)`, `emulateMouseHold(btn, isDown)`, `setMobileSprint(active)`.
- Жизненный цикл: `lateUpdate()`, `dispose()` (снимает все DOM-слушатели без утечек).

---

### 2.6 `TouchControls` (`lumina/core/TouchControls.js`)

Независимый настраиваемый сенсорный контроллер без жестких привязок к конкретной игре.

```javascript
const touch = new TouchControls(engine.inputManager, {
    joystickZone: '#joystick-zone',
    joystickKnob: '#joystick-knob',
    ignoreSelectors: ['[data-lumina-ui]'],
    buttons: [
        { selector: '#btn-jump', key: 'Space' }
    ],
    onTap: () => engine.inputManager.emulateMouseClick(2),
    onHoldChange: (active) => engine.inputManager.emulateMouseHold(0, active)
});
```

Методы: `bindButton(selectorOrElement, keyCode)`, `dispose()`.

---

## 3. Подсистема физики (`lumina/physics`)

### 3.1 Коллайдеры (`lumina/physics/Colliders.js`)
- `Collider(gameObject, offset)` — базовый компонент с `offset` и `isTrigger`.
- `BoxCollider(gameObject, size, offset)` — AABB-коллайдер (`getBox(position)`, `setSize(size)`).
- `SphereCollider(gameObject, radius, offset)` — сферический коллайдер (`getSphere(position)`, `getBox(position)`).
- `HeightfieldCollider(gameObject, geometry, segmentsX, segmentsZ)` — карта высот террейна (`getHeightAt(worldX, worldZ)`).
- `MeshCollider(gameObject, geometry)` — заготовка для будущей поддержки BVH/треугольных коллизий.

### 3.2 `RigidBody` (`lumina/physics/RigidBody.js`)
- Опции: `bodyType` (`'dynamic' | 'static'`), `mass` (1), `useGravity` (`true`), `friction` (0..1), `restitution` (0..1).
- Автоматически ищет любой компонент-наследник `Collider` в `start()`, регистрируется в `PhysicsEngine` и отписывается в `onDestroy()`.
- Методы: `applyImpulse(vec3)`, `applyForce(vec3, deltaTime)`, `handleCollisions(others, axis)`.

### 3.3 `PhysicsEngine` (`lumina/physics/PhysicsEngine.js`)
- Опции: `gravity` (`-20.0`), `skinWidth` (`0.02`).
- Поддерживает пары столкновений: Box–Box, Sphere–Sphere, Sphere–Box, а также Box/Sphere против `HeightfieldCollider`.
- Автоматически пропускает неактивные `GameObject` и тела из неактивных/выгруженных сцен.

### 3.4 `Joint` (`lumina/physics/Joint.js`)
- Механические соединения и риги: `'weld' | 'hinge' | 'wheel' | 'lever' | 'slider' | 'spring'` с поддержкой `parent`, `anchor`, `axis`, `steerAxis`, `minLimit`/`maxLimit` и `linkedSource`.

---

## 4. Сцены, события и время (v1.6.0)

### 4.1 `Scene` (`lumina/core/Scene.js`) и `SceneManager` (`lumina/core/SceneManager.js`)
- `new Scene(name, options)` — изолированная сцена со своим `threeScene`, иерархией `GameObject`, освещением (`addLight`, `removeLight`, `addDefaultLighting`), фоном (`setBackground`), скайбоксом (`setSkybox`), картой окружения (`setEnvironment`) и туманом (`setFog`, `clearFog`).
- `engine.sceneManager.register(name, sceneOrFactory)` — регистрация сцены или фабрики.
- `await engine.loadScene(sceneOrName, { mode: 'single' | 'additive', setActive, disposePrevious })` — переключение или аддитивная загрузка сцены.
- `await engine.unloadScene(sceneOrName, { dispose: true })` — выгрузка сцены с освобождением ресурсов и отпиской физических тел.

### 4.2 `EventBus` (`lumina/core/EventBus.js`)
- Доступен отдельно, а также встроен в `Engine`, `Scene` и `GameObject` (`on`, `once`, `off`, `emit`).
- `on` и `once` возвращают функцию отписки `unsubscribe()`. Поддерживается wildcard-подписка `'*'`.

### 4.3 `TimeManager` (`lumina/core/TimeManager.js`)
- Доступен через `engine.time`.
- Параметры: `fixedDeltaTime` (`1 / 60`), `maxDeltaTime` (`0.1`), `maxFixedSteps` (`8`), `timeScale` (`1.0`).
- Методы: `setTimeScale(scale)`, `pause()`, `resume()`, `togglePause()`, `advance(rawDeltaSeconds)`, `reset()`.
- Свойства: `deltaTime`, `unscaledDeltaTime`, `elapsedTime`, `unscaledElapsedTime`, `fixedTime`, `alpha`, `fps`.

---

## 5. Подсистема ресурсов (`lumina/assets`)

### 5.1 `AssetManager` (`lumina/assets/AssetManager.js`)
- Доступен через `engine.assets`.
- Кэширует и дедуплицирует параллельные загрузки: `loadTexture`, `loadModel` / `instantiateModel` (`glTF/GLB`), `loadAudio`, `loadJSON`, `loadText`, `loadLuAsset`, а также ручную регистрацию `registerGeometry`, `registerMaterial`, `registerLoader`.
- Пакетная предзагрузка `preload(items, onProgress)` и очистка памяти `unload(type, key)` / `clear(type?)` / `dispose()`.

### 5.2 `LuAssetLoader` (`lumina/assets/LuAssetLoader.js`)
- Поддерживает оба формата пакетов **LuBench**:
  1. Нативный экспорт LuBench (`.luasset.json` / `.luprefab.json` с `objects`, `evaluatedMesh`, `lods`, `textures`, `shaders`, `physics`, `joint`).
  2. Пакетный `manifest.json` со ссылками на внешние меши (`.glb`/`.gltf`), PBR-карты (`albedo`, `normal`, `roughness`, `metalness`, `ao`, `height`, `emissive`) и внешние/встроенные GLSL-шейдеры с описанием uniform-параметров (`float`, `int`, `bool`, `vec2`, `vec3`, `vec4`, `color`, `texture`).
- Возвращает `LuAssetBundle` с методом `bundle.instantiate({ target: engineOrScene })`, создающим готовые `GameObject` с материалами, коллайдерами, `RigidBody` и связанными `Joint`.

---

## 6. Графика, шейдеры, камеры и окружение (`lumina/graphics`, v1.7.0)

### 6.1 `CustomMaterial` и `ShaderSystem` (`lumina/graphics/CustomMaterial.js`, `ShaderSystem.js`)
- Доступен через `engine.shaders`.
- `CustomMaterial` — обёртка над `THREE.ShaderMaterial` со стандартными системными uniforms (`uTime`, `uDeltaTime`, `uResolution`, `uCameraPos`), обновляемыми каждый кадр автоматически.
- `validateGLSL(vert, frag, gl?)` — статическая + WebGL-валидация компиляции.
- `mat.hotReload({ vertexShader, fragmentShader, uniforms })` / `engine.shaders.hotReload(nameOrMat, patch)` — безопасная горячая замена кода без поломки материала при ошибке.
- `engine.shaders.createFromPreset('Hologram_Scan' | 'Plasma_Wave' | 'Toon_Rim')` и `engine.shaders.createFromLuBenchShader(shaderAsset)` (включая компилятор графов `compileLuBenchShaderGraph`).

### 6.2 `PostProcessingPipeline` (`lumina/graphics/PostProcessing.js`)
- Доступен через `engine.postProcessing`.
- Модульный стек на базе `EffectComposer`: `setEnabled`, `setBloom`, `setSSAO`, `setToneMapping('aces' | 'agx' | 'neutral' | 'reinhard' | 'none', exposure)`, `setColorGrading`, `setVignette`, `setAntiAliasing('fxaa' | 'smaa' | 'none')`, `addPass` / `removePass`.

### 6.3 Система камер (`CameraComponent.js`, `CameraControllers.js`)
- `CameraComponent` (`type: 'perspective' | 'orthographic'`, `fov`, `orthoSize`, `isMain`, `setActive()`, `screenToWorldRay(ndcX, ndcY)`).
- Переключение активной камеры через `engine.setActiveCamera(camOrName)` / `scene.setActiveCamera(camOrName)`.
- Встроенные контроллеры: `OrbitCamera`, `FirstPersonCamera`, `FollowCamera`.

### 6.4 `EnvironmentSystem` (`lumina/graphics/EnvironmentSystem.js`)
- Доступен через `engine.environment`.
- Пресеты LuBench (`applyPreset(scene, presetId)`): `'studio_softbox'`, `'daylight_sky'`, `'sunset_golden'`, `'neon_garage'`, `'warehouse'`, `'night_moon'`, `'none'` (офлайн PMREM HDRI-кубмапа, свет, фон, туман и Tone Mapping).
- Загрузка внешних HDRI: `await engine.environment.loadHDRI('env.hdr', { setBackground: true })`.
- Процедурное небо: `createProceduralSky(options)` / `engine.environment.setProceduralSky(scene, options)` с методом `sky.setSunAngles(elevationDeg, azimuthDeg)`.

---

## 7. Физика 2.0 и пространственные запросы (`lumina/physics`, v1.8.0)

### 7.1 Spatial Broadphase (`Broadphase.js`)
- `SpatialHashGrid` (по умолчанию, `broadphase: 'hash'`) и `Octree` (`broadphase: 'octree'`) устраняют $O(n^2)$ перебор коллайдеров и ускоряют пространственные запросы (`queryAABB`).

### 7.2 Слои коллизий и триггеры
- Битовые маски `CollisionLayers` (`DEFAULT`, `PLAYER`, `ENEMY`, `ENVIRONMENT`, `PROJECTILE`, `TRIGGER`, `ALL`), настраиваемые через `layer` и `collisionMask` на `Collider` / `RigidBody`.
- Полный цикл триггеров (`isTrigger: true`): методы компонентов `onTriggerEnter(other)`, `onTriggerStay(other)`, `onTriggerExit(other)` и события `trigger:enter` / `trigger:exit` в `EventBus`.

### 7.3 `CapsuleCollider` и `MeshCollider` (`BVH.js`, `Colliders.js`)
- `CapsuleCollider(go, radius, height, offset, { stepHeight })` — капсула для персонажей с плавным подъёмом по ступенькам и склонам.
- `MeshCollider(go, geometry, options)` — статический треугольный коллайдер на базе `TriangleBVH` для произвольных мешей (в т.ч. из LuBench).

### 7.4 Пространственные запросы (`PhysicsEngine`)
- `raycast(origin, dir, maxDist, layerMaskOrOptions)` и `raycastAll(...)` — аналитические пересечения для Sphere, OBB, Capsule, Heightfield и BVH MeshCollider.
- `sphereCast(origin, dir, radius, maxDist, layerMaskOrOptions)`, `overlapSphere(center, radius, ...)`, `overlapBox(center, size, ...)`.

---

## 8. Анимация, аудио, частицы и префабы (v1.9.0)

### 8.1 `AnimationComponent` (`lumina/animation/AnimationComponent.js`)
- Обёртка над `THREE.AnimationMixer`: `addClip` / `addClips`, `play`, `crossFadeTo`, `defineState` / `setState`, `setWeight`, `pause` / `resume`, `seek`.
- Ключевые события `addKeyframeEvent(clipName, timeSec, eventName, payload)` вызывают `onKeyframe(ev)` на компонентах и публикуют `animation:keyframe` в `EventBus`.

### 8.2 `AudioEngine` и `AudioSourceComponent` (`lumina/audio/AudioEngine.js`)
- Доступен на `engine.audio`. Поддерживает микшерные шины `master`, `music`, `sfx`, `ui` (+ `createBus`), управление громкостью/мутом, `play2D` / `playOneShot` / `playMusic`, процедурный генератор `createProceduralSound` и 3D-позиционный звук через `AudioSourceComponent`.

### 8.3 `ParticleSystem` (`lumina/effects/ParticleSystem.js`)
- Инстансированная система частиц (`THREE.InstancedMesh`, 1 draw call), формы `point` / `sphere` / `cone` / `box`, `burst(count)`, кривые `sizeOverLifetime` и градиент `colorOverLifetime`, а также готовые пресеты `ParticlePresets` (`fire`, `smoke`, `sparks`, `trail`, `magic`).

### 8.4 Префабы и сериализация сцен (`lumina/serialization/PrefabSystem.js`)
- `engine.prefabs` (`PrefabSystem`), `Prefab` и `SceneSerializer`: сериализация `GameObject` в `.luprefab` JSON (`createPrefab` / `instantiate` с `overrides`), полная сериализация и восстановление сцен `.luscene` (`serializeScene` / `deserializeScene`) и регистрация кастомных компонентов (`registerComponent`).

---

## 9. Инструменты разработчика, Live Link и оптимизация (v2.0.0)

### 9.1 Debug Overlay & Gizmos (`lumina/debug/DebugTools.js`)
- `engine.debug` (`DebugSystem`): `showOverlay()` / `hideOverlay()` / `getStats()`, флаги `showColliders` и `showAxes`, а также временные гизмо-примитивы `drawRay`, `drawLine`, `drawBox`, `drawSphere`, `drawAxes`.

### 9.2 Live Link с LuBench (`lumina/devtools/LiveLinkClient.js`)
- `engine.liveLink` (`LiveLinkClient`): подключение по WebSocket (`connect('ws://127.0.0.1:4820')`), привязка объектов (`bindAsset`, `bindMaterial`) и горячее применение сообщений `shader:update`, `material:update`, `transform:update`, `asset:update`, `environment:update`, `prefab:spawn`.

### 9.3 Оптимизация рендера (`lumina/graphics/RenderOptimizer.js`)
- `LODComponent` — переключение уровней детализации по расстоянию с гистерезисом и `cullDistance`.
- `InstanceBatcher` — автоматическое объединение одинаковых статических мешей сцены в `THREE.InstancedMesh` (`batchScene` / `unbatch`).
- `CullHintComponent` — отсечение по frustum, `maxDistance`, `minScreenSize` и флагу `occluded`.
