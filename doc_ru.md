# Техническая документация LuminaEngine (v1.5.0)

Данный документ описывает архитектуру и публичное API веб-движка **LuminaEngine**.

---

## 1. Архитектурный обзор

LuminaEngine построен поверх Three.js и реализует компонентную архитектуру (Entity-Component) с дискретным физическим симулятором и диспетчером ввода.

### Порядок выполнения игрового цикла (`Engine.gameLoop`)

```text
[ requestAnimationFrame ]
          │
          ▼
[ Расчет deltaTime с ограничением maxDeltaTime (по умолчанию 0.1 с) ]
          │
          ▼
[ PhysicsEngine.update(deltaTime) ]
  ├── Гравитация для dynamic-тел
  ├── Перемещение и коллизии по осям Y → X → Z (Box / Sphere / Heightfield)
  └── Поверхностное трение X/Z при isGrounded
          │
          ▼
[ GameObject.update(deltaTime) для всех активных сущностей ]
  └── Вызов Component.update(deltaTime) для всех enabled-компонентов
          │
          ▼
[ Renderer.render() ]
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
