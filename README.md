# LuminaEngine

Легковесный 3D игровой движок на базе JavaScript (ESM) и Three.js, построенный вокруг модульной архитектуры **Entity-Component** с собственной физической подсистемой и унифицированным вводом.

Разрабатывается в единой экосистеме с **[LuBench](https://github.com/LuminaEngineOrg/LuBench)** — десктопной студией для моделирования 3D-объектов, создания PBR-текстур, шейдеров и игровых ассетов.

---

## Возможности (v1.8.0)

- **Ядро Entity-Component:** `Engine`, `GameObject`, `Component` с полным жизненным циклом (`start`, `fixedUpdate`, `update`, `lateUpdate`, `onDestroy`, `dispose`), иерархией parent/child, тегами, поиском и динамическим добавлением/удалением компонентов.
- **Сцены и управление мирами:** `Scene` (изолированная иерархия `GameObject`, камеры, освещение, скайбокс, туман, фон) и `SceneManager` (переключение сцен `single`, аддитивная загрузка `additive`, `loadScene` / `unloadScene`).
- **События и время:** легковесная шина `EventBus` (`on`, `once`, `off`, `emit`, wildcard `*`) на `Engine`, `Scene` и `GameObject`, а также `TimeManager` с фиксированным шагом симуляции (`fixedDeltaTime`, аккумулятор, защита от спирали смерти) и `timeScale` (пауза / slow-motion).
- **Шейдеры и пост-обработка:** `CustomMaterial` и `ShaderSystem` (горячая замена GLSL с валидацией, системные uniforms `uTime`/`uDeltaTime`/`uResolution`/`uCameraPos`, пресеты и компилятор графов шейдеров LuBench), `PostProcessingPipeline` (`EffectComposer`: Bloom, Tone Mapping ACES/AgX/Neutral/Reinhard, SSAO, FXAA/SMAA, Color Grading, Vignette).
- **Камеры и окружение:** `CameraComponent` (перспективная/ортографическая, несколько камер в сцене, переключение активной), контроллеры `OrbitCamera`, `FirstPersonCamera`, `FollowCamera`, а также `EnvironmentSystem` (PMREM HDRI, `.hdr` загрузчик, процедурное небо и viewport-пресеты LuBench).
- **Ресурсы и LuBench:** `AssetManager` (кэш и дедупликация текстур, геометрий, материалов, аудио, glTF/GLB, пакетная предзагрузка `preload`) и `LuAssetLoader` для формата **LuBench Asset Format** (`.luasset.json`, `.luprefab.json`, `manifest.json` с PBR-картами, кастомными GLSL-шейдерами, коллайдерами и джоинтами).
- **Рендеринг (Three.js r160+):** `Renderer` с `PCFSoftShadowMap`, `SRGBColorSpace`, ACES Filmic Tone Mapping, аддитивной композицией сцен, управлением `pixelRatio` и автоматическим ресайзом.
- **Физика 2.0 (собственный солвер):** `PhysicsEngine` (Spatial Broadphase `SpatialHashGrid` / `Octree`, 15-осевой OBB SAT, контактные манифольды, опрокидывание на уступах, вращение и трение обода колёс, слои коллизий `CollisionLayers`, триггеры `onTriggerEnter`/`Stay`/`Exit`, `raycast`/`raycastAll`/`sphereCast`/`overlapSphere`/`overlapBox`), `RigidBody`, механические `Joint`, коллайдеры `BoxCollider`, `SphereCollider`, `CapsuleCollider`, `HeightfieldCollider` и статический `MeshCollider` (`TriangleBVH`).
- **Анимация, аудио, частицы и префабы:** `AnimationComponent` (`THREE.AnimationMixer`, состояния, кроссфейды, keyframe-события), `AudioEngine` + `AudioSourceComponent` (2D/3D Web Audio, микшерные шины `master`/`music`/`sfx`/`ui`, процедурные SFX), GPU-инстансированный `ParticleSystem` (кривые размера/цвета и пресеты `fire`/`smoke`/`sparks`/`trail`/`magic`), а также `Prefab`, `PrefabSystem` и `SceneSerializer` (`.luprefab` / `.luscene`).
- **Инструменты разработчика и оптимизация (v2.0):** `DebugSystem` (`DebugOverlay` + `DebugGizmos` для коллайдеров, лучей и осей), `LiveLinkClient` (WebSocket-мост с **LuBench** для hot-reload шейдеров, материалов и `.luasset`), `LODComponent`, `InstanceBatcher` (авто-инстансинг), `CullHintComponent`, CI/CD GitHub Actions и интерактивная документация (`docs/index.html`).
- **Ввод:** `InputManager` (клавиатура, мышь, Pointer Lock, колёсико, виртуальный ввод) и независимый настраиваемый `TouchControls` для мобильных устройств.
- **Чистая ESM-библиотека с TypeScript-типами (`.d.ts`):** строгая типизация всего публичного API, `package.json` и юнит-тесты (`npm test`).

---

## Структура репозитория

```text
LuminaEngine/
├── lumina/
│   ├── index.js / index.d.ts     Точка входа библиотеки (экспорт API, VERSION и типы)
│   ├── lu.version                Файл текущей версии ядра
│   ├── core/
│   │   ├── Component.js/.d.ts    Базовый класс компонентов
│   │   ├── Engine.js/.d.ts       Главный игровой цикл и координатор подсистем
│   │   ├── EventBus.js/.d.ts     Шина событий / сигналов (on, once, off, emit)
│   │   ├── GameObject.js/.d.ts   Сущность сцены, иерархия и контейнер компонентов
│   │   ├── InputManager.js/.d.ts Диспетчер ввода (клавиатура, мышь, Pointer Lock)
│   │   ├── Renderer.js/.d.ts     Обертка WebGLRenderer, Camera и композиция сцен
│   │   ├── Scene.js/.d.ts        Изолированная сцена (объекты, свет, скайбокс, туман)
│   │   ├── SceneManager.js/.d.ts Менеджер одиночной и аддитивной загрузки сцен
│   │   ├── TimeManager.js/.d.ts  Фиксированный шаг (fixedUpdate), timeScale и пауза
│   │   └── TouchControls.js/.d.ts Настраиваемый сенсорный контроллер и джойстик
│   ├── assets/
│   │   ├── AssetManager.js/.d.ts Централизованный кэш и загрузчик ресурсов
│   │   └── LuAssetLoader.js/.d.ts Загрузчик пакетов LuBench (.luasset / manifest.json)
│   └── physics/
│       ├── Colliders.js/.d.ts    BoxCollider, SphereCollider, HeightfieldCollider, MeshCollider
│       ├── Joint.js/.d.ts        Механические соединения (weld, hinge, wheel, lever, slider, spring)
│       ├── PhysicsEngine.js/.d.ts Дискретный симулятор физики и столкновений
│       └── RigidBody.js/.d.ts    Компонент твердого тела
├── tests/
│   ├── core.test.js              Юнит-тесты ядра, физики и джоинтов
│   └── stage1.test.js            Юнит-тесты сцен, событий, времени и загрузчика ассетов
├── package.json                  Конфигурация ESM-пакета (@lumina-engine/core)
├── README.md                     Описание проекта
├── doc_ru.md                     Техническая спецификация API
└── ROADMAP.md                    Дорожная карта развития движка
```

---

## Быстрый старт

### Установка / подключение

```bash
npm install
npm test
```

В проекте с бандлером (Vite / Webpack / Rollup):

```javascript
import * as THREE from 'three';
import { Engine, GameObject, Component, BoxCollider, RigidBody } from '@lumina-engine/core';

const engine = new Engine('gameCanvas');

const ambient = new THREE.AmbientLight(0xffffff, 0.6);
engine.renderer.scene.add(ambient);

const sun = new THREE.DirectionalLight(0xffffff, 0.9);
sun.position.set(10, 20, 10);
sun.castShadow = true;
engine.renderer.scene.add(sun);

const floor = new GameObject('Floor', 'environment');
const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(20, 1, 20),
    new THREE.MeshStandardMaterial({ color: 0x444444 })
);
floorMesh.receiveShadow = true;
floor.transform.add(floorMesh);
floor.transform.position.set(0, -0.5, 0);
floor.addComponent(BoxCollider, new THREE.Vector3(20, 1, 20));
floor.addComponent(RigidBody, { bodyType: 'static' });
engine.addGameObject(floor);

const cube = new GameObject('Cube', 'dynamic');
const cubeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.5, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x2980b9 })
);
cubeMesh.castShadow = true;
cube.transform.add(cubeMesh);
cube.transform.position.set(0, 8, 0);
cube.addComponent(BoxCollider, new THREE.Vector3(1.5, 1.5, 1.5));
cube.addComponent(RigidBody, { bodyType: 'dynamic', friction: 0.2, restitution: 0.3 });
engine.addGameObject(cube);

engine.renderer.camera.position.set(0, 6, 12);
engine.renderer.camera.lookAt(0, 1, 0);
engine.start();
```

### Пользовательский компонент

```javascript
class MoverComponent extends Component {
    constructor(gameObject, speed = 5.0) {
        super(gameObject);
        this.speed = speed;
    }

    start() {
        this.body = this.gameObject.getComponent(RigidBody);
    }

    update(deltaTime) {
        const input = this.engine.inputManager;
        if (input.isKeyDown('KeyW')) this.transform.position.z -= this.speed * deltaTime;
        if (input.isKeyDown('KeyS')) this.transform.position.z += this.speed * deltaTime;
    }

    onDestroy() {
        this.body = null;
    }
}
```

---

## Документация и планы

- **[doc_ru.md](doc_ru.md)** — подробная спецификация архитектуры и API.
- **[ROADMAP.md](ROADMAP.md)** — дорожная карта развития LuminaEngine (от v1.5 до v2.x и интеграции с LuBench).
