# Дорожная карта LuminaEngine (Roadmap)

Цель **LuminaEngine** — оставаться быстрым, понятным и модульным 3D-движком на базе Three.js, который идеально работает в связке с десктопной студией **LuBench** (создание 3D-моделей, текстур, шейдеров и ассетов).

---

## Этап 0 — Стабилизация ядра и чистка (v1.5.0–v1.5.1 — выполнено)

- [x] Удалены все демонстрационные проекты (`exmpl/`), демо-сцена (`lumina/main.js`) и служебный мусор (`.hintrc`).
- [x] Добавлены `package.json` (`@lumina-engine/core`), `.gitignore` и юнит-тесты (`npm test`).
- [x] Исправлена утечка слушателей `mousemove` в `InputManager`, убраны захардкоженные игровые селекторы.
- [x] `TouchControls` переписан в универсальный настраиваемый модуль без привязки к конкретной игре.
- [x] Исправлен жизненный цикл `GameObject` / `Component` (`onDestroy`, `removeComponent`, `dispose`) и автоматическая отписка `RigidBody`.
- [x] Добавлен `SphereCollider` и подключена обработка `HeightfieldCollider` в `PhysicsEngine`.
- [x] Добавлен компонент `Joint` (`weld`, `hinge`, `wheel`, `lever`, `slider`, `spring`) с поддержкой иерархии `parent-child` (`v1.5.1`).

---

## Этап 1 — Архитектура сцен, событий и ресурсов (v1.6.0 — выполнено)

Фундамент для масштабируемых игр и бесшовной загрузки ассетов из **LuBench**.

- [x] **Scene & SceneManager**
  - Изолированные сцены (`Scene`) с собственной иерархией `GameObject`, освещением, скайбоксом и туманом.
  - Бесшовное переключение и аддитивная загрузка сцен (`loadScene`, `unloadScene`).
- [x] **EventBus / Signals**
  - Легковесная шина событий (`on`, `off`, `once`, `emit`) на уровне `Engine`, `Scene` и `GameObject` для слабой связанности компонентов.
- [x] **Fixed Timestep & TimeManager**
  - Фиксированный шаг симуляции (`fixedUpdate(fixedDeltaTime)`) с аккумулятором для детерминированной физики и `timeScale` (пауза / slow-motion).
- [x] **AssetManager & Загрузчики**
  - Централизованный кэш текстур, геометрий, материалов, аудио и моделей (`glTF/GLB`).
  - Поддержка единого формата пакетов **LuBench Asset Format (`.luasset` / `manifest.json`)**: автоматическая загрузка меша, PBR-карт (albedo, normal, roughness, metalness, AO, emissive) и кастомных GLSL-шейдеров с описанием uniform-параметров.
- [x] **TypeScript-декларации (`.d.ts`)**
  - Полные декларации типов для автодополнения в IDE и строгой интеграции с LuBench.

---

## Этап 2 — Графика, материалы и шейдерный пайплайн (v1.7.0 — выполнено)

Прямое сопряжение с редактором материалов, текстур и шейдеров из **LuBench**.

- [x] **ShaderSystem & CustomMaterial**
  - Обёртка над `THREE.ShaderMaterial` с горячей заменой кода, валидацией компиляции и стандартными системными uniforms (`uTime`, `uDeltaTime`, `uResolution`, `uCameraPos`).
  - Загрузка графов/пресетов шейдеров, экспортированных из LuBench.
- [x] **PostProcessing Pipeline**
  - Встроенный модульный стек пост-обработки (`EffectComposer`): Bloom, Tone Mapping (ACES Filmic / AgX / Neutral / Reinhard), SSAO, FXAA/SMAA, Color Grading, Vignette.
- [x] **Система камер (`CameraComponent`)**
  - Несколько камер в сцене, переключение активной камеры, базовые контроллеры (`OrbitCamera`, `FirstPersonCamera`, `FollowCamera`).
- [x] **Environment & Lighting Presets**
  - Поддержка HDRI / PMREM environment maps, процедурное небо и преднастройки освещения, совместимые с viewport-пресетами LuBench.

---

## Этап 3 — Физика 2.0 и пространственные запросы (v1.8.0 — выполнено)

Переход от простого AABB-цикла к полноценной игровой физике.

- [x] **Spatial Broadphase (Octree / Spatial Hash Grid)**
  - Уход от перебора $O(n^2)$ для сцен с сотнями и тысячами коллайдеров (`SpatialHashGrid` и `Octree`).
- [x] **Raycasting & Shape Casting**
  - Единый API `physics.raycast(origin, dir, maxDist, layerMask)`, `raycastAll`, `sphereCast`, `overlapSphere`, `overlapBox` для стрельбы, кликов по объектам, проверки земли и ИИ.
- [x] **Слои коллизий и триггеры**
  - Маски слоёв (`CollisionLayers`, `layer` / `collisionMask`) и события `onTriggerEnter`, `onTriggerStay`, `onTriggerExit`.
- [x] **CapsuleCollider и MeshCollider (BVH)**
  - Капсульный коллайдер для персонажей (`CapsuleCollider` с плавным подъёмом по ступеням `stepHeight` и склонам).
  - Статический `MeshCollider` на базе `TriangleBVH` для произвольной геометрии из LuBench.

---

## Этап 4 — Анимация, аудио и префабы (v1.9.0 — выполнено)

- [x] **AnimationComponent**
  - Обёртка над `THREE.AnimationMixer` с блендингом состояний (`defineState` / `setState`), кроссфейдами (`crossFadeTo`) и событиями на ключевых кадрах (`addKeyframeEvent`, `onKeyframe`, `EventBus`), совместимая со скелетными glTF-ассетами.
- [x] **AudioEngine**
  - Web Audio API / `THREE.AudioListener`: 2D-звуки (`play2D` / `playOneShot` / `playMusic`), 3D-позиционный звук (`AudioSourceComponent`), процедурный синтез буферов (`createProceduralSound`) и микшерные шины (`master` / `music` / `sfx` / `ui` + кастомные шины).
- [x] **Prefabs & Сериализация сцен**
  - `Prefab`, `PrefabSystem` (`engine.prefabs`) и `SceneSerializer`: сохранение и инстанцирование `GameObject`-префабов с оверрайдами в JSON (`.luprefab`) и полная сериализация/загрузка сцен (`.luscene`), включая реестр пользовательских компонентов.
- [x] **Система частиц (ParticleSystem)**
  - GPU-friendly инстансированные частицы (`THREE.InstancedMesh`, 1 draw call на эмиттер) с формами эмиттера (`point`/`sphere`/`cone`/`box`), `burst()`, кривыми размера и градиентом цвета (`sizeOverLifetime` / `colorOverLifetime`) и готовыми пресетами (`fire`, `smoke`, `sparks`, `trail`, `magic`).

---

## Этап 5 — Инструменты разработчика и v2.0 (Ecosystem — выполнено)

- [x] **Debug Overlay & Gizmos**
  - `DebugOverlay`, `DebugGizmos` и `DebugSystem` (`engine.debug`): встроенный оверлей (FPS, frame time, draw calls, triangles, GPU геометрии/текстуры, память) и 3D-визуализация коллайдеров (`showColliders`), осей (`showAxes`), лучей (`drawRay`), линий, сфер и боксов.
- [x] **Live Link с LuBench**
  - `LiveLinkClient` (`engine.liveLink`): локальный WebSocket-мост (`ws://127.0.0.1:4820`) для мгновенного обновления GLSL-шейдеров (`shader:update`), PBR-материалов (`material:update`), `.luasset`-моделей (`asset:update`), трансформов, префабов и окружения без перезагрузки страницы.
- [x] **Оптимизация рендера**
  - `InstanceBatcher` (автоматический инстансинг статических мешей в `THREE.InstancedMesh`), `LODComponent` (переключение уровней детализации с гистерезисом и `cullDistance`) и `CullHintComponent` (Frustum / Distance / Screen-size / Occlusion-подсказки).
- [x] **Публикация в npm & Документация**
  - GitHub Actions CI/CD (`.github/workflows/ci.yml` и `.github/workflows/release.yml`: автотесты, проверка `.d.ts` типов, проверка сборки и релиз в npm), интерактивный сайт документации `docs/index.html`.
